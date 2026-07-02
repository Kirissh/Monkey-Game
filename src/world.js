// World: terrain, dense instanced jungle, water, sky, lighting, zones, collision.
import * as THREE from 'three';
import { fbm2, mulberry32, SpatialHash, clamp, lerp, dist2D } from './utils.js';

export const WORLD_SIZE = 900;
export const WATER_Y = 1.05;

const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// Zone definitions — the story path runs west (village) to east (temple).
export const ZONES = [
  { id: 'village', name: 'Mossvine Village', cx: -280, cz: 0, r: 60, minLvl: 0, maxLvl: 0, safe: true },
  { id: 'grove', name: 'Sunny Grove', cx: -160, cz: 70, r: 85, minLvl: 1, maxLvl: 2 },
  { id: 'deepJungle', name: 'Deep Jungle', cx: -20, cz: -80, r: 105, minLvl: 3, maxLvl: 5 },
  { id: 'swamp', name: 'Serpent Swamp', cx: 110, cz: 95, r: 95, minLvl: 6, maxLvl: 8 },
  { id: 'hollow', name: 'Croaking Hollow', cx: 235, cz: -75, r: 95, minLvl: 9, maxLvl: 12 },
  { id: 'temple', name: 'Temple of the Golden Banana', cx: 350, cz: 30, r: 80, minLvl: 13, maxLvl: 15 },
];
export const zoneById = (id) => ZONES.find((z) => z.id === id);

export function getHeight(x, z) {
  let h = fbm2(x * 0.008 + 100, z * 0.008 + 100, 4) * 14 + fbm2(x * 0.0022 + 7, z * 0.0022 + 7, 2) * 9;
  const sw = zoneById('swamp');
  h -= (1 - smoothstep(55, 115, dist2D(x, z, sw.cx, sw.cz))) * 10;         // swamp basin
  const vg = zoneById('village');
  h = lerp(4.5, h, smoothstep(32, 70, dist2D(x, z, vg.cx, vg.cz)));         // village plateau
  const tp = zoneById('temple');
  const dT = dist2D(x, z, tp.cx, tp.cz);
  h = lerp(6, h, smoothstep(40, 80, dT));                                   // temple plaza
  h += (1 - smoothstep(0, 38, dT)) * 9;                                     // temple mound
  return Math.max(h, -2.5);
}

export function zoneAt(x, z) {
  let best = null, bestD = Infinity;
  for (const zn of ZONES) {
    const d = dist2D(x, z, zn.cx, zn.cz);
    if (d < zn.r && d < bestD) { best = zn; bestD = d; }
  }
  return best;
}

export class World {
  constructor(scene, assets) {
    this.scene = scene;
    this.assets = assets;
    this.obstacles = new SpatialHash(10);
    this.trees = [];        // {x, z, top} — swing anchors
    this._queryBuf = [];
    this.time = 0;

    this._buildLights();
    this._buildSky();
    this._buildTerrain();
    this._buildWater();
    this._buildVegetation();
    this._buildVillage();
    this._buildTemple();
  }

  // ---------------- lighting / sky ----------------
  _buildLights() {
    this.scene.add(new THREE.HemisphereLight(0xcfe8ff, 0x3e6b34, 1.05));
    const sun = new THREE.DirectionalLight(0xfff1d0, 2.2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -60; sun.shadow.camera.right = 60;
    sun.shadow.camera.top = 60; sun.shadow.camera.bottom = -60;
    sun.shadow.camera.near = 10; sun.shadow.camera.far = 260;
    sun.shadow.bias = -0.0006;
    this.sun = sun;
    this.scene.add(sun, sun.target);
  }

  _buildSky() {
    this.scene.background = new THREE.Color(0x8ec8e8);
    this.scene.fog = new THREE.Fog(0x9ed4b8, 110, 420);
    // drifting low-poly clouds
    const geo = new THREE.IcosahedronGeometry(1, 0);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, fog: false });
    this.clouds = new THREE.InstancedMesh(geo, mat, 26);
    const rng = mulberry32(99);
    this.cloudData = [];
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    for (let i = 0; i < 26; i++) {
      p.set((rng() - 0.5) * WORLD_SIZE * 1.4, 75 + rng() * 45, (rng() - 0.5) * WORLD_SIZE * 1.4);
      s.set(10 + rng() * 22, 3 + rng() * 4, 8 + rng() * 14);
      m.compose(p, q, s);
      this.clouds.setMatrixAt(i, m);
      this.cloudData.push({ x: p.x, y: p.y, z: p.z, sx: s.x, sy: s.y, sz: s.z, v: 1.2 + rng() * 1.6 });
    }
    this.scene.add(this.clouds);
  }

  // ---------------- terrain ----------------
  _buildTerrain() {
    const seg = 230;
    const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cGrass = new THREE.Color(0x4d9e45), cGrass2 = new THREE.Color(0x3c8a3c);
    const cSand = new THREE.Color(0xc9bd7f), cMud = new THREE.Color(0x6f6242), cStone = new THREE.Color(0xa9a294);
    const c = new THREE.Color();
    const tp = zoneById('temple');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const h = getHeight(x, z);
      pos.setY(i, h);
      const n = fbm2(x * 0.05, z * 0.05, 2);
      c.copy(cGrass).lerp(cGrass2, n);
      if (h < WATER_Y + 0.9) c.copy(cMud).lerp(cSand, n * 0.7);
      if (dist2D(x, z, tp.cx, tp.cz) < 42) c.copy(cStone).lerp(cGrass, n * 0.4);
      colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
    this.terrain = new THREE.Mesh(geo, mat);
    this.terrain.receiveShadow = true;
    this.scene.add(this.terrain);
  }

  _buildWater() {
    const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, 1, 1);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x2f8f7a, transparent: true, opacity: 0.72, roughness: 0.15, metalness: 0.1,
    });
    this.water = new THREE.Mesh(geo, mat);
    this.water.position.y = WATER_Y;
    this.scene.add(this.water);
  }

  // ---------------- vegetation (instanced) ----------------
  _placeInstances(name, count, rng, opts = {}) {
    const parts = this.assets.vegetationParts(name);
    const placed = [];
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    const p = new THREE.Vector3(), s = new THREE.Vector3();
    const tp = zoneById('temple'), vg = zoneById('village');
    let tries = 0;
    while (placed.length < count && tries++ < count * 5) {
      const x = (rng() - 0.5) * (WORLD_SIZE - 40);
      const z = (rng() - 0.5) * (WORLD_SIZE - 40);
      const h = getHeight(x, z);
      if (h < WATER_Y + (opts.nearWater ? -0.6 : 0.35)) continue;
      const dV = dist2D(x, z, vg.cx, vg.cz), dT = dist2D(x, z, tp.cx, tp.cz);
      if (opts.big && (dV < 34 || dT < 40)) continue;
      if (!opts.big && dT < 36) continue;
      if (opts.clearings && fbm2(x * 0.02 + 50, z * 0.02 + 50, 2) < 0.34) continue; // natural clearings
      const scale = (opts.minS ?? 0.8) + rng() * ((opts.maxS ?? 1.3) - (opts.minS ?? 0.8));
      e.set(0, rng() * Math.PI * 2, 0);
      q.setFromEuler(e);
      p.set(x, h - 0.15, z); s.setScalar(scale);
      m.compose(p, q, s);
      placed.push({ m: m.clone(), x, z, h, scale });
    }
    for (const part of parts) {
      const im = new THREE.InstancedMesh(part.geometry, part.material, placed.length);
      for (let i = 0; i < placed.length; i++) im.setMatrixAt(i, placed[i].m);
      im.castShadow = !!opts.shadow;
      im.receiveShadow = true;
      im.instanceMatrix.needsUpdate = true;
      this.scene.add(im);
    }
    return placed;
  }

  _buildVegetation() {
    const rng = mulberry32(1234);
    // Trees — the jungle. Four variants, ~1300 total.
    const treeDefs = [
      { name: 'tree1', count: 380, h: 11 }, { name: 'tree2', count: 330, h: 13 },
      { name: 'tree3', count: 260, h: 9 }, { name: 'tree4', count: 330, h: 15 },
    ];
    for (const def of treeDefs) {
      const placed = this._placeInstances(def.name, def.count, rng, { big: true, clearings: true, shadow: true, minS: 0.75, maxS: 1.45 });
      for (const t of placed) {
        this.obstacles.insert({ x: t.x, z: t.z, r: 0.6 * t.scale }, t.x, t.z);
        this.trees.push({ x: t.x, z: t.z, top: t.h + def.h * t.scale * 0.8 });
      }
    }
    this._placeInstances('bush1', 260, rng, { clearings: false, minS: 0.7, maxS: 1.5 });
    this._placeInstances('bush2', 240, rng, { minS: 0.7, maxS: 1.4 });
    const rocks = this._placeInstances('rock1', 150, rng, { shadow: true, minS: 0.6, maxS: 1.8 });
    for (const r of rocks) this.obstacles.insert({ x: r.x, z: r.z, r: 1.1 * r.scale }, r.x, r.z);
    this._placeInstances('rock2', 160, rng, { minS: 0.5, maxS: 1.4 });
    this._placeInstances('flower1', 600, rng, { minS: 0.8, maxS: 1.6 });
  }

  // ---------------- village ----------------
  _buildVillage() {
    const vg = zoneById('village');
    const g = new THREE.Group();
    const rng = mulberry32(55);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.4;
      const hx = vg.cx + Math.cos(a) * 26, hz = vg.cz + Math.sin(a) * 26;
      const hut = this._makeHut(rng);
      hut.position.set(hx, getHeight(hx, hz) - 0.1, hz);
      hut.rotation.y = -a + Math.PI / 2;
      g.add(hut);
      this.obstacles.insert({ x: hx, z: hz, r: 3.4 }, hx, hz);
    }
    // campfire
    const fx = vg.cx, fz = vg.cz + 6;
    const fire = new THREE.Group();
    fire.position.set(fx, getHeight(fx, fz), fz);
    for (let i = 0; i < 5; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.1, 5),
        new THREE.MeshStandardMaterial({ color: 0x5d4023, flatShading: true }));
      log.rotation.set(Math.PI / 2.3, (i / 5) * Math.PI * 2, 0);
      log.position.y = 0.18;
      fire.add(log);
    }
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.9, 6),
      new THREE.MeshBasicMaterial({ color: 0xff8c1a }));
    flame.position.y = 0.65; fire.add(flame);
    this.flame = flame;
    this.fireLight = new THREE.PointLight(0xff9030, 12, 18, 2);
    this.fireLight.position.y = 1.2;
    fire.add(this.fireLight);
    g.add(fire);
    this.scene.add(g);
  }

  _makeHut(rng) {
    const g = new THREE.Group();
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.6, 2.6, 8, 1, false),
      new THREE.MeshStandardMaterial({ color: 0x9c7040, flatShading: true }));
    wall.position.y = 1.3; wall.castShadow = true; g.add(wall);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(3.4, 2.4, 8),
      new THREE.MeshStandardMaterial({ color: 0x5f8a37, flatShading: true }));
    roof.position.y = 3.7; roof.castShadow = true; g.add(roof);
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.7, 0.2),
      new THREE.MeshStandardMaterial({ color: 0x4a3018 }));
    door.position.set(0, 0.85, 2.45); g.add(door);
    return g;
  }

  // ---------------- temple ----------------
  _buildTemple() {
    const tp = zoneById('temple');
    const g = new THREE.Group();
    const stone = new THREE.MeshStandardMaterial({ color: 0xb5ad98, flatShading: true, roughness: 0.9 });
    const mossStone = new THREE.MeshStandardMaterial({ color: 0x8a9a72, flatShading: true, roughness: 0.9 });
    const peak = getHeight(tp.cx, tp.cz);
    // terraced rings on the mound (visual — the mound itself is walkable terrain)
    for (let i = 0; i < 4; i++) {
      const r = 30 - i * 7.5;
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(r, r + 1.6, 1.1, 24, 1, true), i % 2 ? stone : mossStone);
      const rh = getHeight(tp.cx + r, tp.cz);
      ring.position.set(tp.cx, rh + 0.2, tp.cz);
      g.add(ring);
    }
    // columns around the plaza
    const colParts = this.assets.vegetationParts(this.assets.has('ruin1') ? 'ruin1' : 'ruin1');
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const cx = tp.cx + Math.cos(a) * 14, cz = tp.cz + Math.sin(a) * 14;
      for (const part of colParts) {
        const col = new THREE.Mesh(part.geometry, part.material);
        col.position.set(cx, getHeight(cx, cz) - 0.2, cz);
        col.rotation.y = a;
        col.castShadow = true;
        g.add(col);
      }
      this.obstacles.insert({ x: cx, z: cz, r: 0.9 }, cx, cz);
    }
    // pedestal at the peak
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.3, 1.5, 8), stone);
    ped.position.set(tp.cx, peak + 0.7, tp.cz);
    ped.castShadow = true;
    g.add(ped);
    this.pedestalTop = new THREE.Vector3(tp.cx, peak + 1.75, tp.cz);
    // gate statues at the mound base (west approach)
    for (const s of [-1, 1]) {
      const gx = tp.cx - 40, gz = tp.cz + s * 7;
      const ob = new THREE.Mesh(new THREE.BoxGeometry(2.2, 9, 2.2), mossStone);
      ob.position.set(gx, getHeight(gx, gz) + 4.5, gz);
      ob.castShadow = true;
      g.add(ob);
      const topper = new THREE.Mesh(new THREE.IcosahedronGeometry(1.5, 0), stone);
      topper.position.set(gx, getHeight(gx, gz) + 9.8, gz);
      g.add(topper);
      this.obstacles.insert({ x: gx, z: gz, r: 1.8 }, gx, gz);
    }
    this.scene.add(g);
  }

  // ---------------- queries ----------------
  groundY(x, z) { return getHeight(x, z); }

  // Push a circle (x,z,radius) out of obstacles. Mutates and returns pos.
  collide(pos, radius) {
    const list = this.obstacles.query(pos.x, pos.z, radius + 2.5, this._queryBuf);
    for (let i = 0; i < list.length; i++) {
      const o = list[i];
      const dx = pos.x - o.x, dz = pos.z - o.z;
      const d = Math.hypot(dx, dz), minD = radius + o.r;
      if (d < minD && d > 0.0001) {
        const push = (minD - d) / d;
        pos.x += dx * push; pos.z += dz * push;
      }
    }
    // world bounds
    const B = WORLD_SIZE / 2 - 12;
    pos.x = clamp(pos.x, -B, B); pos.z = clamp(pos.z, -B, B);
    return pos;
  }

  // Find best swing anchor: tree top in front, above, within range.
  findSwingAnchor(pos, forward, range = 30) {
    let best = null, bestScore = 0;
    for (const t of this.trees) {
      const dx = t.x - pos.x, dz = t.z - pos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq > range * range || dSq < 4) continue;
      if (t.top < pos.y + 3.5) continue;
      const d = Math.sqrt(dSq);
      const dot = (dx / d) * forward.x + (dz / d) * forward.z;
      if (dot < 0.25) continue;
      const score = dot * (1 - d / range) + 0.4 * dot;
      if (score > bestScore) { bestScore = score; best = t; }
    }
    return best ? new THREE.Vector3(best.x, best.top, best.z) : null;
  }

  update(dt, playerPos) {
    this.time += dt;
    // sun follows player so shadows stay crisp everywhere
    this.sun.position.set(playerPos.x + 60, 110, playerPos.z + 40);
    this.sun.target.position.set(playerPos.x, 0, playerPos.z);
    // water bob
    this.water.position.y = WATER_Y + Math.sin(this.time * 0.7) * 0.05;
    // clouds drift
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    for (let i = 0; i < this.cloudData.length; i++) {
      const c = this.cloudData[i];
      c.x += c.v * dt;
      if (c.x > WORLD_SIZE * 0.8) c.x = -WORLD_SIZE * 0.8;
      p.set(c.x, c.y, c.z); s.set(c.sx, c.sy, c.sz);
      m.compose(p, q, s);
      this.clouds.setMatrixAt(i, m);
    }
    this.clouds.instanceMatrix.needsUpdate = true;
    // campfire flicker
    if (this.fireLight) {
      this.fireLight.intensity = 10 + Math.sin(this.time * 11) * 2 + Math.sin(this.time * 23) * 1.5;
      this.flame.scale.setScalar(1 + Math.sin(this.time * 9) * 0.12);
    }
  }
}
