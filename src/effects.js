// Lightweight pooled effects: particle bursts and expanding shockwave rings.
import * as THREE from 'three';

const MAX_PARTICLES = 700;

export class Effects {
  constructor(scene) {
    this.scene = scene;
    // --- particles: one Points object, JS-side simulation ---
    this.positions = new Float32Array(MAX_PARTICLES * 3);
    this.colors = new Float32Array(MAX_PARTICLES * 3);
    this.vel = new Float32Array(MAX_PARTICLES * 3);
    this.life = new Float32Array(MAX_PARTICLES);      // <=0 means free
    this.maxLife = new Float32Array(MAX_PARTICLES);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    // soft round particle texture (crisper than default square points)
    const pc = document.createElement('canvas');
    pc.width = pc.height = 64;
    const pctx = pc.getContext('2d');
    const grad = pctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.55, 'rgba(255,255,255,0.85)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    pctx.fillStyle = grad;
    pctx.fillRect(0, 0, 64, 64);
    const mat = new THREE.PointsMaterial({
      size: 0.26, map: new THREE.CanvasTexture(pc), vertexColors: true, transparent: true,
      opacity: 0.95, depthWrite: false, sizeAttenuation: true, alphaTest: 0.02,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.cursor = 0;

    // --- rings ---
    this.rings = [];
    for (let i = 0; i < 10; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1, 0.08, 6, 28),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.visible = false;
      scene.add(ring);
      this.rings.push({ mesh: ring, t: 1, dur: 1, maxR: 1 });
    }
    this._c = new THREE.Color();
  }

  burst(pos, color = 0xffe14d, count = 14, speed = 5, life = 0.6, spread = 1) {
    this._c.set(color);
    for (let n = 0; n < count; n++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % MAX_PARTICLES;
      this.positions[i * 3] = pos.x; this.positions[i * 3 + 1] = pos.y; this.positions[i * 3 + 2] = pos.z;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const s = speed * (0.4 + Math.random() * 0.8);
      this.vel[i * 3] = Math.sin(phi) * Math.cos(theta) * s * spread;
      this.vel[i * 3 + 1] = Math.abs(Math.cos(phi)) * s;
      this.vel[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * s * spread;
      const v = 0.75 + Math.random() * 0.25;
      this.colors[i * 3] = this._c.r * v; this.colors[i * 3 + 1] = this._c.g * v; this.colors[i * 3 + 2] = this._c.b * v;
      this.life[i] = this.maxLife[i] = life * (0.6 + Math.random() * 0.6);
    }
  }

  ring(pos, color = 0xffffff, maxR = 5, dur = 0.45) {
    const r = this.rings.find((r) => r.t >= r.dur) || this.rings[0];
    r.t = 0; r.dur = dur; r.maxR = maxR;
    r.mesh.visible = true;
    r.mesh.position.copy(pos); r.mesh.position.y += 0.25;
    r.mesh.material.color.set(color);
  }

  update(dt) {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      this.vel[i * 3 + 1] -= 12 * dt;
      this.positions[i * 3] += this.vel[i * 3] * dt;
      this.positions[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.positions[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      if (this.life[i] <= 0) { this.positions[i * 3 + 1] = -9999; }
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
    for (const r of this.rings) {
      if (r.t >= r.dur) { r.mesh.visible = false; continue; }
      r.t += dt;
      const k = Math.min(r.t / r.dur, 1);
      const rad = 0.3 + k * r.maxR;
      r.mesh.scale.set(rad, rad, rad * 0.4);
      r.mesh.material.opacity = (1 - k) * 0.8;
    }
  }
}
