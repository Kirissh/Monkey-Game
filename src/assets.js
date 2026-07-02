// Asset manager: loads Quaternius GLB models from ./assets/models/ and provides
// stylized low-poly procedural fallbacks for anything missing, so the game always runs.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from './utils.js';

const MODEL_DIR = './assets/models/';
const MODEL_NAMES = [
  'monkey', 'snake', 'frog', 'banana',
  'tree1', 'tree2', 'tree3', 'tree4',
  'bush1', 'bush2', 'rock1', 'rock2', 'flower1',
  'ruin1', 'ruin2',
];

// Target real-world sizes (meters) used to normalize whatever scale the GLBs come in at.
const TARGET_HEIGHT = {
  monkey: 1.25, snake: 0.6, frog: 0.7, banana: 0.35,
  tree1: 11, tree2: 13, tree3: 9, tree4: 15,
  bush1: 1.4, bush2: 1.1, rock1: 1.6, rock2: 1.0, flower1: 0.55,
  ruin1: 5, ruin2: 4,
};

function pickClip(clips, patterns) {
  for (const p of patterns) {
    const c = clips.find((c) => p.test(c.name));
    if (c) return c;
  }
  return null;
}

export class Assets {
  constructor() {
    this.gltf = {};          // name -> {scene, animations, scale, yOffset}
    this.loader = new GLTFLoader();
  }

  async load(onProgress, maxAnisotropy = 4) {
    let done = 0;
    await Promise.all(MODEL_NAMES.map(async (name) => {
      try {
        const g = await this.loader.loadAsync(MODEL_DIR + name + '.glb');
        g.scene.traverse((o) => {
          if (o.isMesh && o.material?.map) o.material.map.anisotropy = maxAnisotropy;
        });
        // Normalize: compute uniform scale + ground offset once per model.
        const box = new THREE.Box3().setFromObject(g.scene);
        const size = box.getSize(new THREE.Vector3());
        const h = Math.max(size.y, 0.001);
        const scale = (TARGET_HEIGHT[name] || 1) / h;
        this.gltf[name] = { scene: g.scene, animations: g.animations || [], scale, minY: box.min.y };
        g.scene.traverse((o) => {
          if (o.isMesh) o.castShadow = true;
          if (o.isSkinnedMesh) o.frustumCulled = false; // skinned bounds don't track bones
        });
      } catch (e) { /* missing model -> procedural fallback */ }
      done++; onProgress?.(done / MODEL_NAMES.length);
    }));
  }

  has(name) { return !!this.gltf[name]; }

  // ---------- Vegetation / props: array of {geometry, material} in normalized local space ----------
  // (ground at y=0). World builds one InstancedMesh per part.
  vegetationParts(name) {
    const entry = this.gltf[name];
    if (entry) {
      const parts = [];
      const norm = new THREE.Matrix4()
        .makeScale(entry.scale, entry.scale, entry.scale)
        .multiply(new THREE.Matrix4().makeTranslation(0, -entry.minY, 0));
      entry.scene.updateMatrixWorld(true);
      entry.scene.traverse((o) => {
        if (o.isMesh && parts.length < 6) {
          const geo = o.geometry.clone();
          geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(norm, o.matrixWorld));
          const mat = o.material.clone();
          mat.side = THREE.FrontSide;
          parts.push({ geometry: geo, material: mat });
        }
      });
      if (parts.length) return parts;
    }
    return PROC_VEG[name] ? PROC_VEG[name]() : PROC_VEG.bush1();
  }

  // ---------- Banana projectile geometry/material ----------
  bananaPart(golden = false) {
    const entry = this.gltf.banana;
    let geometry, material;
    if (entry) {
      const parts = this.vegetationParts('banana');
      geometry = parts[0].geometry;
      material = golden ? goldMaterial() : parts[0].material;
      geometry = geometry.clone();
      geometry.center();
    } else {
      geometry = new THREE.TorusGeometry(0.16, 0.055, 5, 9, Math.PI * 1.05);
      material = golden ? goldMaterial() : new THREE.MeshStandardMaterial({ color: 0xf7d117, roughness: 0.6, flatShading: true });
    }
    return { geometry, material };
  }

  // ---------- Characters: monkey / snake / frog ----------
  // Returns {root, animator}. root.userData.height is approx model height.
  createCharacter(type) {
    const entry = this.gltf[type];
    if (entry && entry.scene) {
      const clone = SkeletonUtils.clone(entry.scene);
      const wrapper = new THREE.Group();
      clone.scale.setScalar(entry.scale);
      clone.position.y = -entry.minY * entry.scale;
      wrapper.add(clone);
      wrapper.userData.height = TARGET_HEIGHT[type];
      let animator = null;
      if (entry.animations.length) {
        const mixer = new THREE.AnimationMixer(clone);
        const clips = entry.animations;
        const actions = {
          idle: pickClip(clips, [/\|Idle$/, /(?:^|_)idle$/i, /idle/i, /breath/i]),
          move: pickClip(clips, [/run$/i, /walk$/i, /move/i, /slither/i, /(?:^|_)jump$/i, /hop/i]),
          attack: pickClip(clips, [/attack/i, /punch/i, /bite/i, /strike/i]),
          death: pickClip(clips, [/death/i, /die$/i, /dead/i]),
          jump: pickClip(clips, [/\|Jump$/, /(?:^|_)jump$/i, /jump/i, /leap/i]),
        };
        for (const k in actions) if (actions[k]) actions[k] = mixer.clipAction(actions[k]);
        if (!actions.idle) actions.idle = mixer.clipAction(clips[0]);
        animator = new Animator({ mixer, actions });
      } else {
        animator = new Animator({ proc: PROC_ANIM[type] || null, root: wrapper });
      }
      clone.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
      return { root: wrapper, animator };
    }
    // Procedural character
    const root = PROC_CHAR[type]();
    return { root, animator: new Animator({ proc: PROC_ANIM[type], root }) };
  }
}

// ---------- Animator: unifies GLTF clips and procedural animation ----------
export class Animator {
  constructor({ mixer = null, actions = null, proc = null, root = null }) {
    this.mixer = mixer; this.actions = actions; this.proc = proc; this.root = root;
    this.current = null; this.currentName = '';
    this.t = 0; this.speed = 1;
  }
  set(name, fade = 0.22, once = false) {
    if (this.currentName === name) return;
    this.currentName = name;
    this.t = 0;
    if (this.actions) {
      const next = this.actions[name] || this.actions.idle;
      if (!next || next === this.current) return;
      next.reset();
      next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
      if (once) next.clampWhenFinished = true;
      if (this.current) next.crossFadeFrom(this.current, fade, false);
      next.play();
      this.current = next;
    }
  }
  update(dt, ctx = {}) {
    this.t += dt;
    if (this.mixer) this.mixer.update(dt * this.speed);
    else if (this.proc && this.root) this.proc(this.root, this.t, this.currentName || 'idle', ctx);
  }
}

// =====================================================================================
// Procedural fallbacks — flat-shaded low-poly, Quaternius-inspired palette
// =====================================================================================

function flatMat(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.85, metalness: 0.0, ...extra });
}
function goldMaterial() {
  return new THREE.MeshStandardMaterial({
    color: 0xffc832, emissive: 0xa87400, emissiveIntensity: 0.65,
    metalness: 0.85, roughness: 0.25, flatShading: true,
  });
}

// Bake a group of simple meshes into merged {geometry (vertex-colored), material} for instancing.
function bakeGroup(group) {
  group.updateMatrixWorld(true);
  const geos = [];
  group.traverse((o) => {
    if (o.isMesh) {
      const g = o.geometry.clone().toNonIndexed();
      g.applyMatrix4(o.matrixWorld);
      const count = g.attributes.position.count;
      const colors = new Float32Array(count * 3);
      const c = o.material.color;
      for (let i = 0; i < count; i++) { colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b; }
      const clean = new THREE.BufferGeometry();
      clean.setAttribute('position', g.attributes.position);
      clean.setAttribute('normal', g.attributes.normal);
      clean.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geos.push(clean);
    }
  });
  const merged = BufferGeometryUtils.mergeGeometries(geos, false);
  return [{ geometry: merged, material: new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 }) }];
}

function displaceGeo(geo, amount, seed = 1) {
  const rng = mulberry32(seed);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(i,
      pos.getX(i) + (rng() - 0.5) * amount,
      pos.getY(i) + (rng() - 0.5) * amount,
      pos.getZ(i) + (rng() - 0.5) * amount);
  }
  geo.computeVertexNormals();
  return geo;
}

const GREENS = [0x3d8f43, 0x2f7a38, 0x51a24b, 0x69b054];

function procTree(seed, height, canopyCount, palm = false) {
  return () => {
    const g = new THREE.Group();
    const rng = mulberry32(seed);
    const trunkH = height * (palm ? 0.72 : 0.45);
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(height * 0.02 + 0.1, height * 0.045 + 0.16, trunkH, 6),
      flatMat(0x7a5230));
    trunk.position.y = trunkH / 2;
    trunk.rotation.z = (rng() - 0.5) * 0.12;
    g.add(trunk);
    if (palm) {
      for (let i = 0; i < 7; i++) {
        const frond = new THREE.Mesh(new THREE.ConeGeometry(0.5, height * 0.5, 4), flatMat(GREENS[i % 4]));
        frond.scale.set(0.35, 1, 1);
        const a = (i / 7) * Math.PI * 2;
        frond.position.set(Math.cos(a) * height * 0.16, trunkH + height * 0.06, Math.sin(a) * height * 0.16);
        frond.rotation.set(Math.sin(a) * 1.25, 0, -Math.cos(a) * 1.25);
        g.add(frond);
      }
    } else {
      for (let i = 0; i < canopyCount; i++) {
        const r = height * (0.16 + rng() * 0.12);
        const blob = new THREE.Mesh(displaceGeo(new THREE.IcosahedronGeometry(r, 1), r * 0.3, seed + i), flatMat(GREENS[Math.floor(rng() * 4)]));
        blob.position.set((rng() - 0.5) * height * 0.3, trunkH + i * height * 0.13 + r * 0.5, (rng() - 0.5) * height * 0.3);
        g.add(blob);
      }
    }
    return bakeGroup(g);
  };
}

const PROC_VEG = {
  tree1: procTree(11, TARGET_HEIGHT.tree1, 3),
  tree2: procTree(22, TARGET_HEIGHT.tree2, 4),
  tree3: procTree(33, TARGET_HEIGHT.tree3, 2, true),
  tree4: procTree(44, TARGET_HEIGHT.tree4, 5),
  bush1: () => {
    const g = new THREE.Group();
    const m = new THREE.Mesh(displaceGeo(new THREE.IcosahedronGeometry(0.8, 1), 0.25, 7), flatMat(0x3f8a3f));
    m.scale.y = 0.7; m.position.y = 0.45; g.add(m);
    return bakeGroup(g);
  },
  bush2: () => {
    const g = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(displaceGeo(new THREE.IcosahedronGeometry(0.42, 1), 0.15, 8 + i), flatMat(0x55a04a));
      m.position.set((i - 1) * 0.4, 0.32, (i % 2) * 0.3); g.add(m);
    }
    return bakeGroup(g);
  },
  rock1: () => bakeGroup(new THREE.Group().add(Object.assign(
    new THREE.Mesh(displaceGeo(new THREE.IcosahedronGeometry(0.9, 1), 0.35, 5), flatMat(0x8d8d94)), { position: new THREE.Vector3(0, 0.55, 0) }))),
  rock2: () => bakeGroup(new THREE.Group().add(Object.assign(
    new THREE.Mesh(displaceGeo(new THREE.IcosahedronGeometry(0.55, 1), 0.2, 6), flatMat(0x77787f)), { position: new THREE.Vector3(0, 0.35, 0) }))),
  flower1: () => {
    const g = new THREE.Group();
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.35, 4), flatMat(0x3f8a3f));
    stem.position.y = 0.18; g.add(stem);
    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.1, 0), flatMat([0xe85d75, 0xf2b950, 0xb375f2][Math.floor(Math.random() * 3)]));
    head.position.y = 0.42; g.add(head);
    return bakeGroup(g);
  },
  ruin1: () => {
    const g = new THREE.Group();
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 4.4, 7), flatMat(0xb8b2a0));
    col.position.y = 2.2; g.add(col);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.5, 1.7), flatMat(0xa8a290));
    cap.position.y = 4.6; cap.rotation.y = 0.3; g.add(cap);
    return bakeGroup(g);
  },
  ruin2: () => {
    const g = new THREE.Group();
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.7, 2.1, 7), flatMat(0xb0aa98));
    col.position.y = 1.05; col.rotation.x = 0.12; g.add(col);
    const rubble = new THREE.Mesh(displaceGeo(new THREE.IcosahedronGeometry(0.7, 1), 0.3, 9), flatMat(0x9c968a));
    rubble.position.set(1.1, 0.4, 0.4); g.add(rubble);
    return bakeGroup(g);
  },
};

// ---------- Procedural characters (named parts drive code animation) ----------

function limb(len, r, color) {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 3, 6), flatMat(color));
  m.geometry.translate(0, -len / 2, 0); // pivot at top
  m.castShadow = true;
  return m;
}

const PROC_CHAR = {
  monkey: () => {
    const g = new THREE.Group();
    const fur = 0x8a5a33, skin = 0xd9b38c;
    const parts = {};
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.34, 4, 8), flatMat(fur));
    body.position.y = 0.72; body.castShadow = true; g.add(body); parts.body = body;
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.21, 8, 6), flatMat(skin));
    belly.position.set(0, -0.02, 0.13); belly.scale.set(1, 1.2, 0.7); body.add(belly);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 8, 7), flatMat(fur));
    head.position.set(0, 0.42, 0.03); body.add(head); parts.head = head;
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), flatMat(skin));
    face.position.set(0, -0.02, 0.13); face.scale.set(1, 0.92, 0.72); head.add(face);
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 5), flatMat(skin));
      ear.position.set(0.2 * s, 0.05, -0.02); head.add(ear);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 5), flatMat(0x1a1a1a));
      eye.position.set(0.07 * s, 0.06, 0.19); head.add(eye);
      const arm = limb(0.42, 0.07, fur);
      arm.position.set(0.3 * s, 0.9, 0.02); g.add(arm); parts['arm' + (s > 0 ? 'R' : 'L')] = arm;
      const leg = limb(0.4, 0.08, fur);
      leg.position.set(0.14 * s, 0.5, 0); g.add(leg); parts['leg' + (s > 0 ? 'R' : 'L')] = leg;
    }
    const tail = new THREE.Group(); tail.position.set(0, 0.62, -0.24);
    let prev = tail;
    for (let i = 0; i < 5; i++) {
      const seg = new THREE.Mesh(new THREE.SphereGeometry(0.06 - i * 0.007, 6, 5), flatMat(fur));
      seg.position.set(0, i ? 0.11 : 0, i ? -0.05 : 0); prev.add(seg); prev = seg;
    }
    g.add(tail); parts.tail = tail;
    g.userData.parts = parts; g.userData.height = 1.35;
    return g;
  },
  snake: () => {
    const g = new THREE.Group();
    const c1 = 0x4caf50, c2 = 0x2e7d32;
    const parts = { segs: [] };
    for (let i = 0; i < 8; i++) {
      const r = 0.16 - i * 0.012;
      const seg = new THREE.Mesh(new THREE.SphereGeometry(Math.max(r, 0.05), 7, 6), flatMat(i % 2 ? c1 : c2));
      seg.position.set(0, Math.max(r, 0.05), -i * 0.24);
      seg.castShadow = true; g.add(seg); parts.segs.push(seg);
    }
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 8, 6), flatMat(c2));
    head.position.set(0, 0.19, 0.2); head.scale.set(1, 0.85, 1.25); head.castShadow = true;
    g.add(head); parts.head = head;
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 5), flatMat(0xffd54f, { emissive: 0x664400 }));
      eye.position.set(0.1 * s, 0.08, 0.1); head.add(eye);
    }
    const tongue = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.22), flatMat(0xe53935));
    tongue.position.set(0, -0.02, 0.28); head.add(tongue); parts.tongue = tongue;
    g.userData.parts = parts; g.userData.height = 0.45;
    return g;
  },
  frog: () => {
    const g = new THREE.Group();
    const skin = 0x66bb4a, dark = 0x458a30;
    const parts = {};
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 7), flatMat(skin));
    body.position.y = 0.3; body.scale.set(1, 0.82, 1.15); body.castShadow = true;
    g.add(body); parts.body = body;
    const bellyF = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), flatMat(0xd8e8b0));
    bellyF.position.set(0, -0.08, 0.1); bellyF.scale.set(0.95, 0.8, 0.95); body.add(bellyF);
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.11, 7, 6), flatMat(0xf3f6e9));
      eye.position.set(0.17 * s, 0.28, 0.16); body.add(eye);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 5), flatMat(0x111111));
      pupil.position.set(0, 0.02, 0.09); eye.add(pupil);
      const legB = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 5), flatMat(dark));
      legB.position.set(0.28 * s, 0.14, -0.18); legB.scale.set(0.8, 0.9, 1.3); legB.castShadow = true;
      g.add(legB); parts['legB' + s] = legB;
      const legF = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.16, 3, 5), flatMat(dark));
      legF.position.set(0.18 * s, 0.16, 0.22); g.add(legF);
    }
    g.userData.parts = parts; g.userData.height = 0.62;
    return g;
  },
};

// ---------- Procedural animations (used when model has no clips) ----------
const PROC_ANIM = {
  monkey: (root, t, state, ctx = {}) => {
    const p = root.userData.parts; if (!p) return;
    const sp = ctx.speed ?? 0;
    if (state === 'move') {
      const f = t * (8 + sp * 0.6);
      p.armL.rotation.x = Math.sin(f) * 0.9; p.armR.rotation.x = -Math.sin(f) * 0.9;
      p.legL.rotation.x = -Math.sin(f) * 0.8; p.legR.rotation.x = Math.sin(f) * 0.8;
      p.body.position.y = 0.72 + Math.abs(Math.sin(f)) * 0.06;
      p.tail.rotation.x = 0.4 + Math.sin(f * 0.5) * 0.2;
    } else if (state === 'jump') {
      p.armL.rotation.x = -2.4; p.armR.rotation.x = -2.4;
      p.legL.rotation.x = 0.5; p.legR.rotation.x = 0.5;
    } else if (state === 'attack') {
      p.armR.rotation.x = -1.6 + Math.sin(t * 20) * 0.5;
    } else { // idle
      const b = Math.sin(t * 2) * 0.03;
      p.body.position.y = 0.72 + b;
      p.armL.rotation.x = b * 2; p.armR.rotation.x = b * 2;
      p.legL.rotation.x = 0; p.legR.rotation.x = 0;
      p.tail.rotation.x = 0.3 + Math.sin(t * 1.5) * 0.25;
      p.head.rotation.y = Math.sin(t * 0.7) * 0.25;
    }
  },
  snake: (root, t, state) => {
    const p = root.userData.parts; if (!p) return;
    const speed = state === 'move' ? 7 : 2.5;
    for (let i = 0; i < p.segs.length; i++) {
      p.segs[i].position.x = Math.sin(t * speed - i * 0.7) * 0.14 * (state === 'move' ? 1 : 0.4);
    }
    p.head.position.x = Math.sin(t * speed + 0.7) * 0.1;
    if (state === 'attack') {
      p.head.position.z = 0.2 + Math.max(0, Math.sin(t * 12)) * 0.45;
      p.head.scale.y = 0.85 + Math.max(0, Math.sin(t * 12)) * 0.3;
    } else {
      p.head.position.z = 0.2; p.head.scale.y = 0.85;
    }
    p.tongue.visible = Math.sin(t * 3) > 0.55;
  },
  frog: (root, t, state) => {
    const p = root.userData.parts; if (!p) return;
    if (state === 'move' || state === 'jump') {
      const hop = Math.abs(Math.sin(t * 6));
      p.body.position.y = 0.3 + hop * 0.12;
      p.body.scale.y = 0.82 - hop * 0.1;
    } else if (state === 'attack') {
      p.body.scale.setScalar(1 + Math.max(0, Math.sin(t * 14)) * 0.15);
      p.body.scale.y *= 0.82;
    } else {
      const b = Math.sin(t * 3.5) * 0.04;
      p.body.scale.y = 0.82 + b; p.body.position.y = 0.3;
    }
  },
};
