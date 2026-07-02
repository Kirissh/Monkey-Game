// Enemies: snakes & frogs scaled by level, zone spawners, bosses, pickups.
import * as THREE from 'three';
import { mulberry32, angleLerp, clamp, dist2D } from './utils.js';
import { ZONES, zoneAt } from './world.js';

const _v = new THREE.Vector3();
const TIER_TINTS = [null, 0xd7c530, 0xe08a2d, 0xd8402e, 0x9c3ce0]; // lv1-3 natural, then yellow/orange/red/purple

// --- cached "Lv N" label sprites ---
const labelCache = new Map();
function makeLabelMaterial(text, color = '#ffffff') {
  const key = text + color;
  if (labelCache.has(key)) return labelCache.get(key);
  // high-res canvas (4x) so labels stay crisp up close
  const c = document.createElement('canvas');
  c.width = 512; c.height = 160;
  const ctx = c.getContext('2d');
  ctx.font = 'bold 96px Trebuchet MS, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.9)'; ctx.shadowBlur = 14;
  ctx.strokeStyle = 'rgba(0,0,0,0.9)'; ctx.lineWidth = 16;
  ctx.strokeText(text, 256, 84);
  ctx.shadowBlur = 0;
  ctx.fillStyle = color;
  ctx.fillText(text, 256, 84);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  const mat = new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true });
  labelCache.set(key, mat);
  return mat;
}

export class Enemy {
  constructor(game, type, level, x, z, boss = null) {
    this.type = type;              // 'snake' | 'frog'
    this.level = level;
    this.boss = boss;              // null | 'baron' | 'king'
    const { root, animator } = game.assets.createCharacter(type);
    this.root = root;
    this.animator = animator;
    const lvlScale = 1 + (level - 1) * 0.045;
    this.scale = (boss === 'king' ? 4.4 : boss === 'baron' ? 3.1 : 1) * lvlScale;
    root.scale.multiplyScalar(this.scale);
    root.position.set(x, game.world.groundY(x, z), z);
    game.scene.add(root);

    // stats
    const base = type === 'snake' ? { hp: 45, dmg: 12, spd: 6.1 } : { hp: 62, dmg: 15, spd: 5.2 };
    const mult = 1 + (level - 1) * 0.46;
    this.maxHp = Math.round(base.hp * mult * (boss ? 9 : 1));
    this.hp = this.maxHp;
    this.damage = Math.round(base.dmg * (1 + (level - 1) * 0.26) * (boss ? 1.7 : 1));
    this.speed = base.spd * (1 + (level - 1) * 0.045) * (boss ? 1.25 : 1);
    this.xp = Math.round((16 + level * 12) * (boss ? 8 : 1));
    this.aggroR = (boss ? 34 : 15 + level * 0.8);
    this.attackR = (type === 'snake' ? 1.9 : 2.1) * this.scale;
    this.hitRadius = (type === 'snake' ? 0.9 : 0.85) * this.scale + 0.25;
    this.hitHeight = 0.45 * this.scale;
    this.canSpit = type === 'frog' && (level >= 6 || boss);

    this.home = new THREE.Vector3(x, 0, z);
    this.state = 'idle';
    this.dead = false;
    this.deathT = 0;
    this.attackT = 0; this.attackCd = 0; this.attackHit = false;
    this.spitCd = 2;
    this.wanderT = 0; this.wanderDir = Math.random() * Math.PI * 2;
    this.stun = 0; this.slow = 1;
    this.kb = new THREE.Vector3();
    this.hopPhase = Math.random() * 10;
    this.flashT = 0;
    this.specialCd = 5;

    // clone materials so tint/flash is per-enemy
    this.mats = [];
    root.traverse((o) => {
      if (o.isMesh) { o.material = o.material.clone(); this.mats.push(o.material); }
    });
    const tier = clamp(Math.floor((level - 1) / 3), 0, 4);
    if (TIER_TINTS[tier]) {
      const tint = new THREE.Color(TIER_TINTS[tier]);
      for (const m of this.mats) { m.color.lerp(tint, 0.45); }
    }
    for (const m of this.mats) { m.emissive = new THREE.Color(0x000000); }

    // hp bar + label
    const barW = boss ? 0 : 1.3;
    if (!boss) {
      this.barBg = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0x111111, depthTest: false, transparent: true, opacity: 0.75 }));
      this.barBg.scale.set(barW, 0.13, 1);
      this.barFg = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0x4bd444, depthTest: false }));
      this.barFg.scale.set(barW - 0.06, 0.08, 1);
      const labelColor = tier >= 3 ? '#ff8a80' : tier >= 1 ? '#ffe082' : '#ffffff';
      this.label = new THREE.Sprite(makeLabelMaterial(`Lv ${level} ${type === 'snake' ? 'Snake' : 'Frog'}`, labelColor));
      this.label.scale.set(1.7, 0.53, 1);
      const y = root.userData.height * this.scale + 0.7;
      this.barBg.position.y = y; this.barFg.position.y = y;
      this.label.position.y = y + 0.42;
      this.barBg.renderOrder = this.barFg.renderOrder = this.label.renderOrder = 10;
      root.add(this.barBg, this.barFg, this.label);
      this.barsVisible = true;
      this._setBarsVisible(false);
    }
  }

  _setBarsVisible(v) {
    if (this.boss || this.barsVisible === v) return;
    this.barsVisible = v;
    this.barBg.visible = this.barFg.visible = this.label.visible = v;
  }

  takeDamage(dmg, game, hitPos, crit = false) {
    if (this.dead) return;
    dmg = Math.round(dmg);
    this.hp -= dmg;
    this.flashT = 0.12;
    for (const m of this.mats) m.emissive.setHex(0xff2222);
    game.ui.damageNumber(hitPos || this.root.position, dmg, crit);
    game.effects.burst(hitPos || this.root.position, crit ? 0xff5252 : 0xffe14d, crit ? 12 : 7, 4, 0.4);
    game.audio.play(crit ? 'crit' : 'hit');
    if (game.player.stats.lifesteal > 0) game.player.heal(dmg * game.player.stats.lifesteal);
    // aggro on hit
    if (this.state === 'idle' || this.state === 'wander') this.state = 'chase';
    if (this.hp <= 0) this._die(game);
  }

  _die(game) {
    this.dead = true;
    this.deathT = 0;
    this.animator.set('death', 0.1, true);
    game.audio.play(this.type === 'snake' ? 'snakeDeath' : 'frogDeath');
    game.effects.burst(this.root.position, 0x9ccc65, 18, 6, 0.7);
    // XP with diminishing returns for farming far below your level
    const diff = game.player.level - this.level;
    const xpMult = diff > 4 ? Math.max(0.15, 1 - (diff - 4) * 0.2) : 1;
    game.player.gainXP(Math.round(this.xp * xpMult * game.player.stats.xpGain));
    game.emit('enemyKilled', this);
    if (!this.boss && Math.random() < 0.18) game.pickups.spawnHeal(this.root.position);
    if (this.barBg) this._setBarsVisible(false);
  }

  update(dt, game) {
    const player = game.player;
    if (this.dead) {
      this.deathT += dt;
      this.animator.update(dt);
      if (this.deathT > 1.6) {
        this.root.position.y -= dt * 0.8; // sink
        const fade = Math.max(0, 1 - (this.deathT - 1.6));
        for (const m of this.mats) { m.transparent = true; m.opacity = fade; }
      }
      return this.deathT > 2.8; // true => remove
    }

    if (this.flashT > 0) {
      this.flashT -= dt;
      if (this.flashT <= 0) for (const m of this.mats) m.emissive.setHex(0x000000);
    }

    const pos = this.root.position;
    const dPlayer = dist2D(pos.x, pos.z, player.pos.x, player.pos.z);
    this._setBarsVisible(dPlayer < 40);

    if (this.stun > 0) {
      this.stun -= dt;
      this.animator.set('idle');
      this.animator.update(dt, { speed: 0 });
      this._applyKb(dt, game);
      return false;
    }

    this.attackCd -= dt;
    this.spitCd -= dt;
    this.specialCd -= dt;
    let moveSpeed = 0;

    switch (this.state) {
      case 'idle':
        this.wanderT -= dt;
        if (this.wanderT <= 0) { this.state = 'wander'; this.wanderT = 1.5 + Math.random() * 2.5; this.wanderDir = Math.random() * Math.PI * 2; }
        if (dPlayer < this.aggroR && !player.dead) this.state = 'chase';
        this.animator.set('idle');
        break;
      case 'wander': {
        this.wanderT -= dt;
        if (this.wanderT <= 0) { this.state = 'idle'; this.wanderT = 1 + Math.random() * 3; }
        moveSpeed = this.speed * 0.35;
        this._moveDir(Math.sin(this.wanderDir), Math.cos(this.wanderDir), moveSpeed * this.slow, dt, game);
        if (dist2D(pos.x, pos.z, this.home.x, this.home.z) > 26) {
          this.wanderDir = Math.atan2(this.home.x - pos.x, this.home.z - pos.z);
        }
        if (dPlayer < this.aggroR && !player.dead) this.state = 'chase';
        this.animator.set('move');
        break;
      }
      case 'chase': {
        if (player.dead || (dPlayer > this.aggroR * 2.2 && !this.boss)) { this.state = 'idle'; break; }
        const dx = player.pos.x - pos.x, dz = player.pos.z - pos.z;
        // frog ranged spit
        if (this.canSpit && dPlayer > 5 && dPlayer < 20 && this.spitCd <= 0) {
          this.spitCd = this.boss ? 1.8 : 2.8;
          this.animator.set('attack', 0.1, true);
          setTimeout(() => this.animator.set('move'), 400);
          _v.set(player.pos.x, player.pos.y + 1, player.pos.z).sub(pos).normalize();
          _v.y += dPlayer * 0.012;
          const spitPos = pos.clone(); spitPos.y += this.hitHeight + 0.3;
          if (this.boss) {
            for (let i = -1; i <= 1; i++) {
              const dir = _v.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), i * 0.14);
              game.projectiles.spawnSpit(spitPos, dir, 20, this.damage * 0.7);
            }
          } else {
            game.projectiles.spawnSpit(spitPos, _v.clone(), 18, this.damage * 0.8);
          }
          game.audio.play('spit');
        }
        if (dPlayer > this.attackR) {
          moveSpeed = this.speed;
          this._moveDir(dx / dPlayer, dz / dPlayer, moveSpeed * this.slow, dt, game);
          this.animator.set('move');
        } else if (this.attackCd <= 0) {
          this.state = 'attack';
          this.attackT = 0;
          this.attackHit = false;
          this.animator.set('attack', 0.08, true);
          game.audio.play(this.type === 'snake' ? 'hiss' : 'croak');
        } else {
          this.animator.set('idle');
        }
        // boss specials
        if (this.boss && this.specialCd <= 0 && dPlayer < 26) this._bossSpecial(game, dPlayer);
        // face player
        this.root.rotation.y = angleLerp(this.root.rotation.y, Math.atan2(dx, dz), Math.min(1, dt * 8));
        break;
      }
      case 'attack': {
        this.attackT += dt;
        const dx = player.pos.x - pos.x, dz = player.pos.z - pos.z;
        const windup = this.boss ? 0.55 : 0.45;
        if (!this.attackHit) {
          // wind-up: track the player and glow hotter until the strike — the dodge window
          this.root.rotation.y = angleLerp(this.root.rotation.y, Math.atan2(dx, dz), Math.min(1, dt * 6));
          if (this.flashT <= 0) {
            const k = Math.min(1, this.attackT / windup);
            for (const m of this.mats) m.emissive.setRGB(k * 0.9, k * 0.1, 0);
          }
          if (this.attackT > windup) {
            this.attackHit = true;
            if (this.flashT <= 0) for (const m of this.mats) m.emissive.setHex(0x000000);
            // lunge into the strike
            _v.set(dx, 0, dz).normalize().multiplyScalar(this.type === 'snake' ? 13 : 9);
            this.kb.add(_v);
            if (dPlayer < this.attackR * 1.6) player.takeDamage(this.damage, game, this);
          }
        }
        if (this.attackT > 0.8) {
          this.state = 'chase';
          this.attackCd = this.boss ? 0.8 : 1.15 - Math.min(0.45, this.level * 0.035);
        }
        break;
      }
    }

    this._applyKb(dt, game);
    // stick to ground (frogs hop)
    const gy = game.world.groundY(pos.x, pos.z);
    if (this.type === 'frog' && (this.state === 'chase' || this.state === 'wander') && moveSpeed > 0) {
      this.hopPhase += dt * 6;
      pos.y = gy + Math.abs(Math.sin(this.hopPhase)) * 0.55 * this.scale;
    } else {
      pos.y += (gy - pos.y) * Math.min(1, dt * 10);
    }
    this.animator.update(dt, { speed: moveSpeed });
    return false;
  }

  _bossSpecial(game, dPlayer) {
    this.specialCd = this.boss === 'king' ? 6 : 7;
    if (this.boss === 'baron') {
      // slam: big hop, AoE on landing
      game.ui.notify('The Baron leaps!', 'warn');
      const target = game.player.pos.clone();
      const start = this.root.position.clone();
      let t = 0;
      const slam = (dt) => {
        t += dt * 1.1;
        const k = Math.min(t, 1);
        this.root.position.lerpVectors(start, target, k);
        this.root.position.y = game.world.groundY(this.root.position.x, this.root.position.z) + Math.sin(k * Math.PI) * 7;
        if (k >= 1) {
          game.effects.ring(this.root.position, 0x8ee63a, 8, 0.6);
          game.shake(0.5);
          game.audio.play('slam');
          if (dist2D(this.root.position.x, this.root.position.z, game.player.pos.x, game.player.pos.z) < 6.5) {
            game.player.takeDamage(this.damage * 1.5, game, this);
          }
          return true;
        }
        return false;
      };
      game.addTicker(slam);
    } else if (this.boss === 'king') {
      if (this.hp < this.maxHp * 0.67 && !this._adds1) {
        this._adds1 = true;
        game.ui.notify('The Serpent King calls his brood!', 'warn');
        game.enemies.spawn('snake', 13, this.root.position.x + 5, this.root.position.z + 3);
        game.enemies.spawn('snake', 13, this.root.position.x - 5, this.root.position.z - 3);
      } else if (this.hp < this.maxHp * 0.34 && !this._adds2) {
        this._adds2 = true;
        game.enemies.spawn('snake', 14, this.root.position.x + 6, this.root.position.z);
        game.enemies.spawn('snake', 14, this.root.position.x - 6, this.root.position.z);
      } else {
        // venom spray
        game.audio.play('spit');
        const fwd = new THREE.Vector3(Math.sin(this.root.rotation.y), 0, Math.cos(this.root.rotation.y));
        const spitPos = this.root.position.clone(); spitPos.y += 1.6;
        for (let i = -2; i <= 2; i++) {
          const dir = fwd.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), i * 0.18);
          dir.y = 0.18;
          game.projectiles.spawnSpit(spitPos, dir.normalize(), 22, this.damage * 0.6);
        }
      }
    }
  }

  _moveDir(nx, nz, speed, dt, game) {
    const pos = this.root.position;
    pos.x += nx * speed * dt;
    pos.z += nz * speed * dt;
    game.world.collide(pos, 0.5 * this.scale);
    if (this.state === 'wander') this.root.rotation.y = angleLerp(this.root.rotation.y, Math.atan2(nx, nz), Math.min(1, dt * 5));
  }

  _applyKb(dt, game) {
    if (this.kb.lengthSq() > 0.01) {
      this.root.position.addScaledVector(this.kb, dt);
      this.kb.multiplyScalar(Math.max(0, 1 - dt * 5));
      game.world.collide(this.root.position, 0.5 * this.scale);
    }
  }

  updateBars() {
    if (this.boss || !this.barsVisible) return;
    const frac = clamp(this.hp / this.maxHp, 0, 1);
    const w = (1.3 - 0.06) * frac;
    this.barFg.scale.x = Math.max(w, 0.001);
    this.barFg.position.x = -(1.3 - 0.06) * (1 - frac) / 2;
    this.barFg.material.color.setHSL(frac * 0.33, 0.75, 0.5);
  }

  dispose(game) {
    game.scene.remove(this.root);
    this.root.traverse((o) => { if (o.isMesh && o.geometry && !o.isSprite) { /* geometries shared via clone — don't dispose */ } });
  }
}

// ---------------- manager ----------------
export class Enemies {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.points = [];
    const rng = mulberry32(777);
    const counts = { grove: 15, deepJungle: 22, swamp: 24, hollow: 24, temple: 15 };
    for (const zone of ZONES) {
      if (zone.safe) continue;
      const n = counts[zone.id] || 12;
      for (let i = 0; i < n; i++) {
        const a = rng() * Math.PI * 2;
        const r = 12 + rng() * (zone.r - 22);
        const x = zone.cx + Math.cos(a) * r, z = zone.cz + Math.sin(a) * r;
        if (this.game.world.groundY(x, z) < 1.0 && zone.id !== 'swamp') continue;
        this.points.push({
          x, z, zone,
          type: zone.id === 'swamp' ? (rng() < 0.75 ? 'snake' : 'frog')
            : zone.id === 'hollow' ? (rng() < 0.75 ? 'frog' : 'snake')
              : rng() < 0.5 ? 'snake' : 'frog',
          level: zone.minLvl + Math.floor(rng() * (zone.maxLvl - zone.minLvl + 1)),
          enemy: null, timer: 0,
        });
      }
    }
  }

  spawn(type, level, x, z, boss = null) {
    const e = new Enemy(this.game, type, level, x, z, boss);
    this.list.push(e);
    return e;
  }

  update(dt) {
    const p = this.game.player.pos;
    // spawners
    for (const pt of this.points) {
      if (pt.enemy) {
        if (pt.enemy.dead) { pt.enemy = null; pt.timer = 14; }
        continue;
      }
      pt.timer -= dt;
      const d = dist2D(pt.x, pt.z, p.x, p.z);
      if (pt.timer <= 0 && !pt.enemy && d < 170 && d > 20) {
        pt.enemy = this.spawn(pt.type, pt.level, pt.x, pt.z);
      }
    }
    // enemies
    for (let i = this.list.length - 1; i >= 0; i--) {
      const e = this.list[i];
      const d = dist2D(e.root.position.x, e.root.position.z, p.x, p.z);
      if (d > 190 && !e.boss) { // despawn far
        e.dispose(this.game);
        this.list.splice(i, 1);
        continue;
      }
      if (d > 130) continue; // freeze far enemies
      const remove = e.update(dt, this.game);
      e.updateBars();
      if (remove) {
        e.dispose(this.game);
        this.list.splice(i, 1);
      }
    }
  }

  countAliveInZone(zoneId) {
    return this.list.filter((e) => !e.dead && zoneAt(e.root.position.x, e.root.position.z)?.id === zoneId).length;
  }
}

// ---------------- pickups (heal bananas + quest items) ----------------
export class Pickups {
  constructor(game) {
    this.game = game;
    this.list = [];
    const part = game.assets.bananaPart(false);
    this.bananaGeo = part.geometry;
    this.bananaMat = part.material;
  }

  spawnHeal(pos) {
    const mesh = new THREE.Mesh(this.bananaGeo, this.bananaMat);
    mesh.position.copy(pos);
    mesh.position.y = this.game.world.groundY(pos.x, pos.z) + 0.6;
    mesh.scale.setScalar(1.6);
    this.game.scene.add(mesh);
    this.list.push({ mesh, type: 'heal', t: Math.random() * 6, baseY: mesh.position.y, ttl: 45 });
  }

  // lost XP echo: dropped where you died, glows green until you win it back
  spawnSoul(pos, xp) {
    const p = pos.clone();
    p.y = this.game.world.groundY(p.x, p.z) + 0.7;
    const mesh = new THREE.Mesh(this.bananaGeo, new THREE.MeshStandardMaterial({
      color: 0x9dff6a, emissive: 0x55e040, emissiveIntensity: 0.9,
      transparent: true, opacity: 0.85, metalness: 0.1, roughness: 0.4, flatShading: true,
    }));
    mesh.position.copy(p);
    mesh.scale.setScalar(2.0);
    const light = new THREE.PointLight(0x7dff5e, 16, 12, 2);
    light.position.copy(p).y += 1;
    this.game.scene.add(mesh, light);
    const item = { mesh, light, type: 'soul', t: 0, baseY: p.y, xp, ttl: Infinity };
    this.list.push(item);
    return item;
  }

  spawnQuest(pos, color, onCollect, scale = 2.4) {
    const mesh = new THREE.Mesh(this.bananaGeo, new THREE.MeshStandardMaterial({
      color, emissive: color, emissiveIntensity: 0.55, metalness: 0.4, roughness: 0.3, flatShading: true,
    }));
    mesh.position.copy(pos);
    mesh.scale.setScalar(scale);
    const light = new THREE.PointLight(color, 22, 14, 2);
    light.position.copy(pos).y += 1.2;
    this.game.scene.add(mesh, light);
    const item = { mesh, light, type: 'quest', t: 0, baseY: pos.y, onCollect, ttl: Infinity };
    this.list.push(item);
    return item;
  }

  remove(item) {
    this.game.scene.remove(item.mesh);
    if (item.light) this.game.scene.remove(item.light);
    const i = this.list.indexOf(item);
    if (i >= 0) this.list.splice(i, 1);
  }

  update(dt) {
    const p = this.game.player;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const it = this.list[i];
      it.t += dt;
      it.ttl -= dt;
      it.mesh.rotation.y += dt * 2.2;
      it.mesh.position.y = it.baseY + Math.sin(it.t * 2.4) * 0.18 + 0.1;
      if (it.ttl <= 0) { this.remove(it); continue; }
      if (!p.dead && it.mesh.position.distanceTo(p.pos) < 1.9) {
        if (it.type === 'heal') {
          p.heal(12 * p.stats.pickupHeal);
          this.game.audio.play('pickup');
          this.game.effects.burst(it.mesh.position, 0xffe14d, 10, 4, 0.5);
        } else if (it.type === 'soul') {
          p.gainXP(it.xp);
          this.game.ui.notify(`🌀 Recovered ${it.xp} lost XP`, 'unlock');
          this.game.audio.play('levelup');
          this.game.effects.burst(it.mesh.position, 0x7dff5e, 24, 7, 0.9);
          if (this.game._soulItem === it) this.game._soulItem = null;
        } else {
          this.game.audio.play('quest');
          this.game.effects.burst(it.mesh.position, 0xffd700, 24, 7, 0.9);
          it.onCollect?.();
        }
        this.remove(it);
      }
    }
  }
}
