// Player: third-person monkey controller — movement, camera, shooting, abilities, progression.
import * as THREE from 'three';
import { clamp, lerp, damp, angleLerp } from './utils.js';
import { computeStats, xpForLevel, pointsForLevel, MAX_LEVEL } from './skills.js';
import { WATER_Y } from './world.js';

const GRAV = 24;
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _fwd = new THREE.Vector3();

export class Player {
  constructor(game, spawn) {
    this.game = game;
    const { root, animator } = game.assets.createCharacter('monkey');
    this.root = root;
    this.visual = root.children[0] || root;
    this.animator = animator;
    game.scene.add(root);

    this.pos = root.position;
    this.pos.copy(spawn);
    this.vel = new THREE.Vector3();
    this.onGround = true;
    this.yaw = Math.PI / 2;          // camera yaw (start looking east, toward adventure)
    this.pitch = -0.18;
    this.faceYaw = this.yaw;
    this.jumpsLeft = 1;
    this.coyote = 0;
    this.fallPeak = 0;

    // progression
    this.level = 1;
    this.xp = 0;
    this.skillPoints = 1;
    this.owned = new Set();
    this.recomputeStats();
    this.hp = this.stats.maxHp;
    this.dead = false;

    // stamina: fuels sprinting, jumping, rolling, dashing and throwing
    this.stamMax = 100;
    this.stam = this.stamMax;
    this.stamDelay = 0;

    // combat / ability state
    this.fireCd = 0;
    this.aiming = false;
    this.cd = { frenzy: 0, roar: 0, explosive: 0, boomerang: 0, shield: 0, roll: 0, dash: 0, pound: 0, swing: 0, secondWind: 0 };
    this.frenzyT = 0;
    this.shieldHp = 0; this.shieldT = 0;
    this.rollT = 0; this.invuln = 0;
    this.adrenalineT = 0;
    this.pounding = false;
    this.swinging = false;
    this.swingAnchor = new THREE.Vector3();
    this.swingLen = 0;

    // rope visual
    const ropeGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    this.rope = new THREE.Line(ropeGeo, new THREE.LineBasicMaterial({ color: 0x6d8f4a, linewidth: 2 }));
    this.rope.visible = false;
    this.rope.frustumCulled = false;
    game.scene.add(this.rope);

    // shield visual
    this.shieldMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1.2, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0x7ec8ff, transparent: true, opacity: 0.22, depthWrite: false }));
    this.shieldMesh.visible = false;
    game.scene.add(this.shieldMesh);

    // golden aura light
    this.auraLight = new THREE.PointLight(0xffd700, 0, 10, 2);
    game.scene.add(this.auraLight);

    // camera state
    this.camDist = 4.8;
    this.camPos = new THREE.Vector3().copy(spawn).add(new THREE.Vector3(0, 3, -5));
    this.camTarget = new THREE.Vector3();
    this.fov = 70;
  }

  // ---------------- progression ----------------
  gainXP(amount) {
    if (this.level >= MAX_LEVEL) return;
    this.xp += amount;
    this.game.ui.xpPop(amount);
    let leveled = false;
    while (this.level < MAX_LEVEL && this.xp >= xpForLevel(this.level)) {
      this.xp -= xpForLevel(this.level);
      this.level++;
      this.skillPoints += pointsForLevel();
      leveled = true;
    }
    if (leveled) {
      this.recomputeStats();
      this.heal(this.stats.maxHp * 0.22);
      this.game.audio.play('levelup');
      this.game.effects.ring(this.pos, 0xffd700, 6, 0.8);
      this.game.effects.burst(_v.copy(this.pos).setY(this.pos.y + 1), 0xffd700, 30, 8, 1);
      this.game.ui.notify(`Level ${this.level}!  +${pointsForLevel()} skill points — press J`, 'levelup');
      this.game.save();
    }
  }

  buySkill(skill) {
    if (this.owned.has(skill.id)) return false;
    if (this.skillPoints < skill.cost || this.level < skill.minLevel) return false;
    if (skill.prereq && !this.owned.has(skill.prereq)) return false;
    this.skillPoints -= skill.cost;
    this.owned.add(skill.id);
    const oldMax = this.stats.maxHp;
    this.recomputeStats();
    this.hp += Math.max(0, this.stats.maxHp - oldMax);
    this.game.audio.play('unlock');
    this.game.ui.notify(`${skill.icon} ${skill.name} unlocked!`, 'unlock');
    this.game.save();
    return true;
  }

  heal(amount) { this.hp = Math.min(this.stats.maxHp, this.hp + amount); }

  // souls rule: any action is allowed while stamina remains, but hitting empty hurts
  spendStam(cost) {
    if (this.stam <= 0) { this.game.ui.stamFlash(); return false; }
    this.stam = Math.max(0, this.stam - cost);
    this.stamDelay = this.stam <= 0 ? 1.1 : 0.6;
    return true;
  }

  // ---------------- level-tier growth: every 3 levels Kimo evolves ----------------
  cosmeticTier() { return Math.min(6, Math.floor((this.level - 1) / 3)); }

  recomputeStats() {
    const tier = this.cosmeticTier();
    const s = computeStats(this.owned);
    s.damage *= 1 + tier * 0.08;   // stronger…
    s.speed *= 1 + tier * 0.05;    // …and faster with every tier
    s.maxHp += tier * 12;
    this.stats = s;
    this.applyCosmetics(tier);
    return s;
  }

  applyCosmetics(tier) {
    if (this._cosTier === tier) return;
    const first = this._cosTier === undefined;
    this._cosTier = tier;
    this.root.scale.setScalar(1 + tier * 0.055);  // bigger
    // furrier: coat deepens toward a rich dark brown
    if (!this._baseCols) {
      this._baseCols = new Map();
      this.visual.traverse((o) => {
        if (o.isMesh) { o.material = o.material.clone(); this._baseCols.set(o, o.material.color.clone()); }
      });
    }
    const fur = new THREE.Color(0x6b4118);
    for (const [mesh, base] of this._baseCols) mesh.material.color.copy(base).lerp(fur, Math.min(0.6, tier * 0.11));
    this._buildTierAccessories(tier);
    if (!first && this.game.ui) {
      this.game.ui.notify(`💪 Kimo evolves! Bigger, furrier, stronger, faster`, 'levelup');
      this.game.effects.ring(this.pos, 0xffb300, 6, 0.9);
      this.game.effects.burst(_v.copy(this.pos).setY(this.pos.y + 1), 0xffb300, 26, 7, 0.9);
      this.game.audio.play('roar');
    }
  }

  _findBone(re) {
    let found = null;
    this.visual.traverse((o) => { if (!found && o.isBone && re.test(o.name)) found = o; });
    return found;
  }

  _tuft(len, r, color) {
    return new THREE.Mesh(new THREE.ConeGeometry(r, len, 5),
      new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 1 }));
  }

  _buildTierAccessories(tier) {
    for (const a of this._acc || []) a.parent?.remove(a);
    this._acc = [];
    this._aura = null;
    // offsets are world-meters; divide by the parent's world scale so they land right on any rig
    const add = (parent, mesh, px, py, pz, rx = 0, rz = 0) => {
      parent.updateWorldMatrix(true, false);
      const ws = parent.getWorldScale(_v2).x || 1;
      const inv = 1 / ws;
      mesh.scale.multiplyScalar(inv);
      mesh.position.set(px * inv, py * inv, pz * inv);
      mesh.rotation.set(rx, 0, rz);
      parent.add(mesh);
      this._acc.push(mesh);
    };
    const head = this._findBone(/head/i) || this.root.userData.parts?.head;
    const spine = this._findBone(/spine|chest|torso/i) || this.root.userData.parts?.body;
    const brown = 0x4e2e10, gold = 0xffc832;
    if (tier >= 1 && head) { // mohawk fur tufts, more + longer each tier
      for (let i = 0; i < 2 + tier; i++) {
        const t = this._tuft(0.15 + tier * 0.02, 0.045, brown);
        add(head, t, 0, 0.1 + 0.015 * i, 0.09 - i * 0.06, -0.4 + i * 0.2, (Math.random() - 0.5) * 0.25);
      }
    }
    if (tier >= 2 && spine) { // shoulder & back mane
      const n = 3 + tier;
      for (let i = 0; i < n; i++) {
        const t = this._tuft(0.14 + tier * 0.02, 0.05, brown);
        const a = (i / (n - 1)) * Math.PI - Math.PI / 2;
        add(spine, t, Math.sin(a) * 0.18, 0.08, -0.1, -0.7, Math.sin(a) * 0.9);
      }
    }
    if (tier >= 4 && head) { // golden circlet — a champion in the making
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.024, 6, 16),
        new THREE.MeshStandardMaterial({ color: gold, metalness: 0.85, roughness: 0.25, emissive: 0x8a6400, emissiveIntensity: 0.4 }));
      add(head, ring, 0, 0.12, 0, Math.PI / 2, 0);
    }
    if (tier >= 6) { // apex: golden aura ring at the feet
      const aura = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.05, 6, 32),
        new THREE.MeshBasicMaterial({ color: gold, transparent: true, opacity: 0.45, depthWrite: false }));
      aura.rotation.x = Math.PI / 2;
      aura.position.y = 0.12;
      this.root.add(aura);
      this._acc.push(aura);
      this._aura = aura;
    }
  }

  takeDamage(amount, game) {
    if (this.dead || this.invuln > 0) return;
    if (this.shieldHp > 0) {
      const absorbed = Math.min(this.shieldHp, amount);
      this.shieldHp -= absorbed;
      amount -= absorbed;
      if (this.shieldHp <= 0) this.shieldMesh.visible = false;
      if (amount <= 0) { game.audio.play('shieldHit'); return; }
    }
    amount *= (1 - this.stats.dr);
    this.hp -= amount;
    game.ui.hurtFlash();
    game.shake(0.25);
    game.audio.play('hurt');
    if (this.hp <= 0) {
      if (this.stats.secondWind && this.cd.secondWind <= 0) {
        this.cd.secondWind = 60;
        this.hp = this.stats.maxHp * 0.4;
        game.effects.ring(this.pos, 0xffffff, 7, 0.9);
        game.ui.notify('🕊️ Second Wind! You refuse to fall!', 'unlock');
        game.audio.play('levelup');
        return;
      }
      this.hp = 0;
      this.dead = true;
      game.onPlayerDeath();
    }
  }

  respawn(spawn) {
    this.pos.copy(spawn);
    this.vel.set(0, 0, 0);
    this.hp = this.stats.maxHp;
    this.stam = this.stamMax;
    this.stamDelay = 0;
    this.dead = false;
    this.swinging = false;
    this.rope.visible = false;
    this.frenzyT = 0;
  }

  // ---------------- per-frame ----------------
  update(dt, rawDt) {
    const game = this.game;
    const input = game.input;
    const world = game.world;
    const active = game.state === 'play' && !this.dead;

    // timers
    for (const k in this.cd) this.cd[k] = Math.max(0, this.cd[k] - dt);
    this.fireCd -= dt;
    this.invuln = Math.max(0, this.invuln - dt);
    this.adrenalineT = Math.max(0, this.adrenalineT - dt);
    if (this.frenzyT > 0) this.frenzyT -= dt;
    if (this.shieldT > 0) { this.shieldT -= dt; if (this.shieldT <= 0) { this.shieldHp = 0; this.shieldMesh.visible = false; } }
    if (this.stats.regen > 0 && !this.dead) this.heal(this.stats.regen * dt);

    // ---------- camera orbit ----------
    if (active && input.pointerLocked) {
      const d = input.consumeDelta();
      const sens = 0.0021;
      this.yaw -= d.x * sens;
      this.pitch = clamp(this.pitch - d.y * sens, -1.15, 0.7);
    } else input.consumeDelta();

    this.aiming = active && input.mouseDown[2];

    // slow-mo: monkey reflexes while aiming airborne
    const wantSlow = this.stats.slowmoAim && this.aiming && !this.onGround && !this.swinging;
    game.targetTimeScale = wantSlow ? 0.35 : 1;

    // ---------- movement input ----------
    let ix = 0, iz = 0;
    if (active) {
      if (input.key('KeyW')) iz += 1;
      if (input.key('KeyS')) iz -= 1;
      if (input.key('KeyA')) ix += 1;
      if (input.key('KeyD')) ix -= 1;
    }
    const moving = (ix !== 0 || iz !== 0);
    const sinY = Math.sin(this.yaw), cosY = Math.cos(this.yaw);
    // camera-relative move dir
    const mx = (sinY * iz + cosY * ix), mz = (cosY * iz - sinY * ix);

    const inWater = world.groundY(this.pos.x, this.pos.z) < WATER_Y - 0.15;
    const sprinting = active && input.key('ShiftLeft') && this.onGround && moving && !this.aiming && !inWater && this.stam > 0;
    if (sprinting) {
      this.stam = Math.max(0, this.stam - 13 * dt);
      this.stamDelay = Math.max(this.stamDelay, 0.35);
    }
    this.stamDelay = Math.max(0, this.stamDelay - dt);
    if (this.stamDelay <= 0 && !this.dead) this.stam = Math.min(this.stamMax, this.stam + 26 * dt);
    let speed = 6.2 * this.stats.speed * (sprinting ? 1.5 : 1) * (this.aiming && this.onGround ? 0.55 : 1) * (inWater ? 0.55 : 1);
    if (this.adrenalineT > 0) speed *= 1.4;

    // ---------- swinging ----------
    if (this.swinging) {
      this._updateSwing(dt, input, mx, mz);
    } else {
      // ground / air physics
      const ctrl = this.onGround ? 14 : 4.5;
      this.vel.x = lerp(this.vel.x, mx * speed, damp(ctrl, dt));
      this.vel.z = lerp(this.vel.z, mz * speed, damp(ctrl, dt));
      this.vel.y -= GRAV * dt;
    }

    // roll motion override
    if (this.rollT > 0) {
      this.rollT -= dt;
      const rollDir = this.rollDir;
      this.vel.x = rollDir.x * 13;
      this.vel.z = rollDir.z * 13;
      this.visual.rotation.x = (1 - this.rollT / 0.45) * Math.PI * 2;
      if (this.rollT <= 0) this.visual.rotation.x = 0;
    }

    // ---------- abilities ----------
    if (active) this._handleAbilities(input, mx, mz, moving);

    // ---------- integrate ----------
    this.pos.addScaledVector(this.vel, dt);
    world.collide(this.pos, 0.45);

    const gy = world.groundY(this.pos.x, this.pos.z);
    if (!this.onGround) this.fallPeak = Math.max(this.fallPeak, -this.vel.y);
    if (this.pos.y <= gy) {
      this.pos.y = gy;
      if (!this.onGround) this._land(game);
      this.onGround = true;
      this.vel.y = Math.max(0, this.vel.y);
      this.jumpsLeft = this.stats.doubleJump ? 2 : 1;
      this.coyote = 0.12;
      this.fallPeak = 0;
    } else if (this.pos.y > gy + 0.05) {
      this.coyote -= dt;
      if (this.coyote <= 0) this.onGround = false;
    }

    // jump
    if (active && input.justPressed('Space') && !this.swinging) {
      if ((this.onGround || this.coyote > 0) && this.spendStam(10)) {
        this.vel.y = 10.2 * (1 + (this.stats.jump - 1) * 0.45);
        this.onGround = false;
        this.coyote = 0;
        this.jumpsLeft = this.stats.doubleJump ? 1 : 0;
        game.audio.play('jump');
      } else if (!this.onGround && this.coyote <= 0 && this.jumpsLeft > 0 && this.spendStam(10)) {
        this.jumpsLeft--;
        this.vel.y = 9.4 * (1 + (this.stats.jump - 1) * 0.45);
        game.effects.burst(this.pos, 0xd7ffd7, 8, 3, 0.4);
        game.audio.play('jump2');
      }
    }

    // ---------- facing + animation ----------
    if (this.aiming || this.swinging) {
      this.faceYaw = angleLerp(this.faceYaw, this.yaw, Math.min(1, dt * 12));
    } else if (moving) {
      this.faceYaw = angleLerp(this.faceYaw, Math.atan2(mx, mz), Math.min(1, dt * 10));
    }
    this.root.rotation.y = this.faceYaw;

    if (this.swinging) this.animator.set('jump');
    else if (!this.onGround) this.animator.set(this.vel.y > 1 ? 'jump' : 'jump');
    else if (moving) this.animator.set('move');
    else this.animator.set('idle');
    this.animator.speed = sprinting ? 1.35 : 1;
    this.animator.update(dt, { speed: moving ? speed : 0 });

    // ---------- shooting ----------
    if (active && input.mouseDown[0] && input.pointerLocked) this._shoot(game);

    // ---------- passive auras ----------
    if (this.stats.goldenAura) {
      this.auraLight.position.copy(this.pos).y += 1.2;
      this.auraLight.intensity = 6 + Math.sin(game.elapsed * 3) * 1.5;
      for (const e of game.enemies.list) {
        if (!e.dead && e.root.position.distanceToSquared(this.pos) < 64) e.slow = 0.65;
        else e.slow = 1;
      }
      if (Math.random() < dt * 4) game.effects.burst(_v.copy(this.pos).setY(this.pos.y + 1), 0xffd700, 1, 1.5, 0.7, 0.6);
    }
    if (this.shieldMesh.visible) this.shieldMesh.position.copy(this.pos).y += 0.9;
    if (this._aura) this._aura.material.opacity = 0.35 + Math.sin(game.elapsed * 4) * 0.14;

    // ---------- camera ----------
    this._updateCamera(rawDt, world, game);
  }

  _land(game) {
    if (this.pounding) {
      this.pounding = false;
      const dmg = 35 + this.level * 4;
      game.effects.ring(this.pos, 0xffe14d, 7, 0.5);
      game.shake(0.4);
      game.audio.play('slam');
      for (const e of game.enemies.list) {
        if (!e.dead && e.root.position.distanceToSquared(this.pos) < 42) {
          e.takeDamage(dmg, game, e.root.position);
          _v.copy(e.root.position).sub(this.pos).setY(0).normalize().multiplyScalar(10);
          e.kb.add(_v);
        }
      }
      return;
    }
    if (this.fallPeak > 17 && !this.stats.fallImmune) {
      this.takeDamage((this.fallPeak - 17) * 2.5, game);
    }
    if (this.fallPeak > 8) {
      game.effects.burst(this.pos, 0xa8905e, 8, 3, 0.4);
      game.audio.play('land');
    }
  }

  _handleAbilities(input, mx, mz, moving) {
    const game = this.game, s = this.stats;
    // F — vine swing
    if (s.swing) {
      if (input.key('KeyF') && !this.swinging && this.cd.swing <= 0) {
        _fwd.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
        const anchor = game.world.findSwingAnchor(this.pos, _fwd, s.swingRange);
        if (anchor) {
          this.swinging = true;
          this.swingAnchor.copy(anchor);
          this.swingLen = Math.max(4, this.pos.distanceTo(anchor) * 0.92);
          this.rope.visible = true;
          game.audio.play('swing');
          if (this.onGround) { this.vel.y = 6; this.onGround = false; }
        }
      }
      if (this.swinging && !input.key('KeyF')) this._releaseSwing();
    }
    // Q — banana frenzy
    if (s.frenzy && input.justPressed('KeyQ') && this.cd.frenzy <= 0) {
      this.cd.frenzy = 25;
      this.frenzyT = 6;
      game.ui.notify('🔥 BANANA FRENZY!', 'ability');
      game.audio.play('frenzy');
      game.effects.ring(this.pos, 0xffb300, 4, 0.5);
    }
    // E — primal roar
    if (s.roar && input.justPressed('KeyE') && this.cd.roar <= 0 && !game.interactTarget) {
      this.cd.roar = 18;
      game.audio.play('roar');
      game.effects.ring(this.pos, 0xff7043, 9, 0.7);
      game.shake(0.3);
      for (const e of game.enemies.list) {
        if (e.dead) continue;
        const d2 = e.root.position.distanceToSquared(this.pos);
        if (d2 < 81) {
          e.stun = 2.2;
          e.takeDamage(10, game, e.root.position);
          _v.copy(e.root.position).sub(this.pos).setY(0).normalize().multiplyScalar(16);
          e.kb.add(_v);
        }
      }
    }
    // R — explosive banana
    if (s.explosiveShot && input.justPressed('KeyR') && this.cd.explosive <= 0) {
      this.cd.explosive = 10;
      const dir = this._aimDir();
      dir.y += 0.18;
      game.projectiles.spawnBanana(this._muzzle(), dir.normalize(), {
        speed: 30, damage: 60 * s.damage, explosive: true, gravity: 18, scale: 2.2,
      });
      game.audio.play('lob');
    }
    // V — boomerang
    if (s.boomerang && input.justPressed('KeyV') && this.cd.boomerang <= 0) {
      this.cd.boomerang = 8;
      game.projectiles.spawnBanana(this._muzzle(), this._aimDir(), {
        speed: 34, damage: 30 * s.damage, boomerang: true, gravity: 0, scale: 1.8, pierce: 99,
      });
      game.audio.play('throw');
    }
    // T — spirit shield
    if (s.shield && input.justPressed('KeyT') && this.cd.shield <= 0) {
      this.cd.shield = 30;
      this.shieldHp = 50; this.shieldT = 6;
      this.shieldMesh.visible = true;
      game.audio.play('shield');
    }
    // C — evasive roll
    if (s.roll && input.justPressed('KeyC') && this.cd.roll <= 0 && this.onGround && this.spendStam(25)) {
      this.cd.roll = 3;
      this.rollT = 0.45;
      this.invuln = 0.5;
      this.rollDir = new THREE.Vector3(moving ? mx : Math.sin(this.faceYaw), 0, moving ? mz : Math.cos(this.faceYaw)).normalize();
      game.audio.play('roll');
    }
    // Shift in air — air dash
    if (s.airDash && input.justPressed('ShiftLeft') && !this.onGround && this.cd.dash <= 0 && !this.swinging && this.spendStam(20)) {
      this.cd.dash = s.dashCd;
      const dir = moving ? _v.set(mx, 0, mz).normalize() : _v.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
      this.vel.x = dir.x * 22; this.vel.z = dir.z * 22;
      this.vel.y = Math.max(this.vel.y, 1);
      game.effects.burst(this.pos, 0xb3e5fc, 12, 4, 0.5);
      game.audio.play('dash');
    }
    // X — ground pound
    if (s.groundPound && input.justPressed('KeyX') && !this.onGround && !this.pounding && this.cd.pound <= 0 && this.spendStam(20)) {
      this.cd.pound = 6;
      this.pounding = true;
      this.vel.set(0, -34, 0);
      game.audio.play('poundStart');
    }
  }

  _updateSwing(dt, input, mx, mz) {
    // pendulum: gravity + input steering, constrained to rope length
    this.vel.y -= GRAV * dt;
    this.vel.x += mx * 10 * dt;
    this.vel.z += mz * 10 * dt;
    // next position
    _v.copy(this.pos).addScaledVector(this.vel, dt);
    _v2.copy(_v).sub(this.swingAnchor);
    const d = _v2.length();
    if (d > this.swingLen) {
      _v2.multiplyScalar(this.swingLen / d);
      _v.copy(this.swingAnchor).add(_v2);
      // remove radial velocity (project onto tangent plane)
      _v2.normalize();
      const radial = this.vel.dot(_v2);
      this.vel.addScaledVector(_v2, -radial);
      // energy pump for satisfying swings
      this.vel.multiplyScalar(1 + dt * 0.12);
    }
    // rope visual
    const pts = this.rope.geometry.attributes.position;
    pts.setXYZ(0, this.swingAnchor.x, this.swingAnchor.y, this.swingAnchor.z);
    pts.setXYZ(1, this.pos.x, this.pos.y + 0.9, this.pos.z);
    pts.needsUpdate = true;
    // ground / anchor break
    if (this.pos.distanceTo(this.swingAnchor) < 2.5) this._releaseSwing();
  }

  _releaseSwing() {
    if (!this.swinging) return;
    this.swinging = false;
    this.rope.visible = false;
    this.cd.swing = 0.4;
    if (this.stats.swingBoost) {
      this.vel.x *= 1.35; this.vel.z *= 1.35;
      this.vel.y = Math.max(this.vel.y, 4) + 3;
      this.game.effects.burst(this.pos, 0xa5d6a7, 10, 4, 0.5);
    }
    this.game.audio.play('swingRelease');
  }

  _muzzle() {
    return _v2.set(
      this.pos.x + Math.sin(this.faceYaw) * 0.5,
      this.pos.y + 1.15,
      this.pos.z + Math.cos(this.faceYaw) * 0.5).clone();
  }

  _aimDir() {
    // shoot where the crosshair looks
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.game.camera.quaternion);
    dir.y += 0.02; // tiny arc assist
    return dir.normalize();
  }

  _shoot(game) {
    if (this.fireCd > 0 || this.swinging) return;
    const s = this.stats;
    const frenzied = this.frenzyT > 0;
    if (!frenzied && !this.spendStam(4)) { this.fireCd = 0.2; return; }
    const interval = (0.38 / s.fireRate) / (frenzied ? 3.5 : 1);
    this.fireCd = interval;
    const crit = Math.random() < s.crit;
    const dmg = 20 * s.damage * (this.aiming ? s.aimDamage : 1) * (crit ? s.critMult : 1);
    const dir = this._aimDir();
    const opts = {
      speed: 46, damage: dmg, crit,
      pierce: s.pierce, ricochet: s.ricochet,
      explosive: frenzied && s.frenzyExplosive,
      gravity: 12,
    };
    if (s.splitShot) {
      for (let i = -1; i <= 1; i++) {
        const d2 = dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), i * 0.09);
        game.projectiles.spawnBanana(this._muzzle(), d2, { ...opts, damage: dmg * (i === 0 ? 1 : 0.6) });
      }
    } else {
      game.projectiles.spawnBanana(this._muzzle(), dir, opts);
    }
    game.audio.play(frenzied ? 'shootFast' : 'shoot');
    game.shake(0.04);
  }

  _updateCamera(dt, world, game) {
    const cam = game.camera;
    const wantDist = this.aiming ? 2.4 : 4.8 + (this.swinging ? 1.4 : 0);
    this.camDist = lerp(this.camDist, wantDist, damp(8, dt));
    const wantFov = this.aiming ? 50 : 70;
    this.fov = lerp(this.fov, wantFov, damp(10, dt));
    cam.fov = this.fov;
    cam.updateProjectionMatrix();

    const pivotY = this.pos.y + 1.55;
    const shoulder = this.aiming ? 0.75 : 0.25;
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const bx = Math.sin(this.yaw) * cp, by = sp, bz = Math.cos(this.yaw) * cp;
    _v.set(
      this.pos.x - bx * this.camDist + Math.cos(this.yaw) * shoulder,
      pivotY - by * this.camDist,
      this.pos.z - bz * this.camDist - Math.sin(this.yaw) * shoulder);
    // keep camera above terrain
    const camGround = world.groundY(_v.x, _v.z) + 0.35;
    if (_v.y < camGround) _v.y = camGround;
    this.camPos.lerp(_v, damp(this.aiming ? 22 : 12, dt));
    cam.position.copy(this.camPos);
    // shake
    if (game.shakeAmt > 0.001) {
      cam.position.x += (Math.random() - 0.5) * game.shakeAmt;
      cam.position.y += (Math.random() - 0.5) * game.shakeAmt;
      cam.position.z += (Math.random() - 0.5) * game.shakeAmt;
    }
    this.camTarget.set(this.pos.x + bx * 6, pivotY + by * 6, this.pos.z + bz * 6);
    cam.lookAt(this.camTarget);
  }
}
