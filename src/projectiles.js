// Pooled projectiles: player bananas (with skill variants) and enemy spit globs.
import * as THREE from 'three';

const POOL = 80;
const _v = new THREE.Vector3();

export class Projectiles {
  constructor(scene, assets) {
    this.scene = scene;
    const banana = assets.bananaPart(false);
    this.pool = [];
    for (let i = 0; i < POOL; i++) {
      const mesh = new THREE.Mesh(banana.geometry, banana.material);
      mesh.visible = false;
      mesh.castShadow = true;
      scene.add(mesh);
      this.pool.push({
        mesh, active: false, vel: new THREE.Vector3(), age: 0,
        damage: 0, crit: false, fromPlayer: true, gravity: 14,
        pierce: 0, ricochet: 0, explosive: false, boomerang: 0, // 0 none, 1 outbound, 2 returning
        hitSet: null, spin: new THREE.Vector3(),
      });
    }
    // enemy spit pool
    const spitGeo = new THREE.SphereGeometry(0.16, 6, 5);
    const spitMat = new THREE.MeshStandardMaterial({ color: 0x8ee63a, emissive: 0x3a6b12, flatShading: true });
    this.spits = [];
    for (let i = 0; i < 30; i++) {
      const mesh = new THREE.Mesh(spitGeo, spitMat);
      mesh.visible = false;
      scene.add(mesh);
      this.spits.push({ mesh, active: false, vel: new THREE.Vector3(), age: 0, damage: 10 });
    }
  }

  _get() { return this.pool.find((p) => !p.active); }

  spawnBanana(pos, dir, opts = {}) {
    const p = this._get();
    if (!p) return null;
    p.active = true;
    p.mesh.visible = true;
    p.mesh.position.copy(pos);
    p.mesh.scale.setScalar(opts.scale ?? 1);
    p.vel.copy(dir).multiplyScalar(opts.speed ?? 42);
    p.age = 0;
    p.damage = opts.damage ?? 20;
    p.crit = !!opts.crit;
    p.gravity = opts.gravity ?? 14;
    p.pierce = opts.pierce ?? 0;
    p.ricochet = opts.ricochet ?? 0;
    p.explosive = !!opts.explosive;
    p.boomerang = opts.boomerang ? 1 : 0;
    p.fromPlayer = true;
    p.hitSet = (p.pierce > 0 || p.boomerang) ? new Set() : null;
    p.spin.set(Math.random() * 6 + 8, Math.random() * 6 + 6, 4);
    return p;
  }

  spawnSpit(pos, dir, speed, damage) {
    const s = this.spits.find((s) => !s.active);
    if (!s) return;
    s.active = true;
    s.mesh.visible = true;
    s.mesh.position.copy(pos);
    s.vel.copy(dir).multiplyScalar(speed);
    s.age = 0;
    s.damage = damage;
  }

  _explode(game, pos, damage) {
    game.effects.burst(pos, 0xffa726, 26, 9, 0.7);
    game.effects.burst(pos, 0xfff176, 14, 6, 0.5);
    game.effects.ring(pos, 0xffb74d, 5, 0.4);
    game.audio.play('explode');
    game.shake(0.35);
    const R = 5;
    for (const e of game.enemies.list) {
      if (e.dead) continue;
      const d = e.root.position.distanceTo(pos);
      if (d < R) e.takeDamage(damage * (1 - d / R * 0.6), game, pos);
    }
  }

  update(dt, game) {
    const enemies = game.enemies.list;
    const player = game.player;
    for (const p of this.pool) {
      if (!p.active) continue;
      p.age += dt;
      if (p.age > 5) { p.active = false; p.mesh.visible = false; continue; }

      if (p.boomerang === 1 && p.age > 0.55) p.boomerang = 2;
      if (p.boomerang === 2) {
        _v.copy(player.pos).setY(player.pos.y + 1.1).sub(p.mesh.position).normalize().multiplyScalar(46);
        p.vel.lerp(_v, Math.min(1, dt * 6));
        if (p.mesh.position.distanceTo(player.pos) < 1.4) { p.active = false; p.mesh.visible = false; continue; }
      } else {
        p.vel.y -= p.gravity * dt;
      }
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += p.spin.x * dt;
      p.mesh.rotation.y += p.spin.y * dt;

      // terrain hit
      const gy = game.world.groundY(p.mesh.position.x, p.mesh.position.z);
      if (p.mesh.position.y < gy + 0.1) {
        if (p.explosive) { this._explode(game, p.mesh.position, p.damage); p.active = false; p.mesh.visible = false; continue; }
        if (p.ricochet > 0) {
          p.ricochet--;
          p.mesh.position.y = gy + 0.12;
          p.vel.y = Math.abs(p.vel.y) * 0.7;
          p.vel.x *= 0.85; p.vel.z *= 0.85;
          game.effects.burst(p.mesh.position, 0xcdb44c, 4, 2, 0.3);
        } else if (p.boomerang) {
          p.vel.y = Math.abs(p.vel.y) * 0.4; p.mesh.position.y = gy + 0.12;
        } else {
          game.effects.burst(p.mesh.position, 0xcdb44c, 5, 2.5, 0.35);
          p.active = false; p.mesh.visible = false; continue;
        }
      }

      // enemy hits
      for (const e of enemies) {
        if (e.dead) continue;
        const r = e.hitRadius;
        _v.copy(e.root.position); _v.y += e.hitHeight;
        if (p.mesh.position.distanceToSquared(_v) < r * r) {
          if (p.hitSet && p.hitSet.has(e)) continue;
          if (p.explosive) { this._explode(game, p.mesh.position, p.damage); }
          else e.takeDamage(p.damage, game, p.mesh.position, p.crit);
          if (p.hitSet) p.hitSet.add(e);
          if (p.ricochet > 0 && !p.boomerang) {
            // redirect to nearest other living enemy
            let best = null, bestD = 144;
            for (const o of enemies) {
              if (o === e || o.dead || (p.hitSet && p.hitSet.has(o))) continue;
              const d = o.root.position.distanceToSquared(e.root.position);
              if (d < bestD) { bestD = d; best = o; }
            }
            if (best) {
              p.ricochet--;
              if (!p.hitSet) p.hitSet = new Set([e]);
              _v.copy(best.root.position); _v.y += best.hitHeight;
              p.vel.copy(_v.sub(p.mesh.position).normalize().multiplyScalar(46));
              continue;
            }
          }
          if (p.pierce > 0) { p.pierce--; continue; }
          if (p.boomerang) continue;
          p.active = false; p.mesh.visible = false;
          break;
        }
      }
    }

    // enemy spit
    for (const s of this.spits) {
      if (!s.active) continue;
      s.age += dt;
      s.vel.y -= 10 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      const gy = game.world.groundY(s.mesh.position.x, s.mesh.position.z);
      if (s.age > 4 || s.mesh.position.y < gy + 0.05) {
        game.effects.burst(s.mesh.position, 0x8ee63a, 5, 2, 0.3);
        s.active = false; s.mesh.visible = false; continue;
      }
      _v.copy(player.pos); _v.y += 0.9;
      if (s.mesh.position.distanceToSquared(_v) < 1.0) {
        player.takeDamage(s.damage, game);
        game.effects.burst(s.mesh.position, 0x8ee63a, 8, 3, 0.4);
        s.active = false; s.mesh.visible = false;
      }
    }
  }
}
