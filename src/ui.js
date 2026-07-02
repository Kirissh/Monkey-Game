// HUD & menus: bars, quest tracker, hotbar, damage numbers, boss bar, toasts, screens.
import * as THREE from 'three';
import { SKILLS } from './skills.js';
import { xpForLevel, MAX_LEVEL } from './skills.js';
import { projectToScreen } from './utils.js';

const ACTIVE_CD_MAP = {
  bananaFrenzy: 'frenzy', primalRoar: 'roar', explosiveBananas: 'explosive',
  boomerang: 'boomerang', spiritShield: 'shield', evasiveRoll: 'roll',
  airDash: 'dash', groundPound: 'pound', vineSwing: 'swing',
};
const CD_MAX = { frenzy: 25, roar: 18, explosive: 10, boomerang: 8, shield: 30, roll: 3, dash: 4, pound: 6, swing: 0.4 };

const _sp = { x: 0, y: 0, behind: false };
const _v = new THREE.Vector3();

export class UI {
  constructor(game) {
    this.game = game;
    this.el = {};
    for (const id of ['hud', 'hp-fill', 'hp-text', 'xp-fill', 'level-badge', 'sp-badge', 'quest-title', 'quest-objective',
      'hotbar', 'crosshair', 'notify-stack', 'prompt', 'boss-bar', 'boss-name', 'boss-fill',
      'hurt-vignette', 'death-overlay', 'victory-overlay', 'victory-stats', 'zone-label', 'xp-pop']) {
      this.el[id] = document.getElementById(id);
    }
    // damage number pool
    this.dmgPool = [];
    for (let i = 0; i < 26; i++) {
      const d = document.createElement('div');
      d.className = 'dmg-num';
      d.style.display = 'none';
      document.body.appendChild(d);
      this.dmgPool.push({ el: d, t: 1, wx: 0, wy: 0, wz: 0 });
    }
    this.boss = null;
    this.zoneShown = '';
    this.xpPopT = 0; this.xpPopSum = 0;
    this._notifyCount = 0;
  }

  // ---------------- hotbar ----------------
  rebuildHotbar() {
    const owned = this.game.player.owned;
    this.el.hotbar.innerHTML = '';
    this.slots = [];
    for (const s of SKILLS) {
      if (!s.key || !owned.has(s.id)) continue;
      const div = document.createElement('div');
      div.className = 'slot';
      div.innerHTML = `<span class="slot-icon">${s.icon}</span><span class="slot-key">${s.key}</span><div class="slot-cd"></div>`;
      this.el.hotbar.appendChild(div);
      this.slots.push({ skill: s, cd: div.querySelector('.slot-cd') });
    }
  }

  // ---------------- feedback ----------------
  damageNumber(pos, dmg, crit) {
    const d = this.dmgPool.reduce((a, b) => (a.t > b.t ? b : a));
    d.t = 0;
    d.wx = pos.x + (Math.random() - 0.5) * 0.6;
    d.wy = pos.y + 0.8;
    d.wz = pos.z + (Math.random() - 0.5) * 0.6;
    d.el.textContent = crit ? `${dmg}!` : dmg;
    d.el.className = 'dmg-num' + (crit ? ' crit' : '');
    d.el.style.display = 'block';
  }

  notify(text, kind = 'info') {
    const div = document.createElement('div');
    div.className = `toast toast-${kind}`;
    div.textContent = text;
    this.el['notify-stack'].appendChild(div);
    requestAnimationFrame(() => div.classList.add('show'));
    setTimeout(() => { div.classList.remove('show'); setTimeout(() => div.remove(), 500); }, 3200);
    if (this.el['notify-stack'].children.length > 4) this.el['notify-stack'].firstChild.remove();
  }

  xpPop(amount) {
    this.xpPopSum += amount;
    this.xpPopT = 1.4;
    this.el['xp-pop'].textContent = `+${this.xpPopSum} XP`;
    this.el['xp-pop'].classList.add('show');
  }

  hurtFlash() {
    this.el['hurt-vignette'].classList.remove('flash');
    void this.el['hurt-vignette'].offsetWidth;
    this.el['hurt-vignette'].classList.add('flash');
  }

  showPrompt(text) { this.el.prompt.textContent = text; this.el.prompt.classList.add('show'); }
  hidePrompt() { this.el.prompt.classList.remove('show'); }

  setQuest(title, objective) {
    this.el['quest-title'].textContent = title;
    this.el['quest-objective'].textContent = objective;
  }

  showBossBar(name, enemy) {
    this.boss = enemy;
    this.el['boss-name'].textContent = name;
    this.el['boss-bar'].classList.add('show');
  }
  hideBossBar() { this.boss = null; this.el['boss-bar'].classList.remove('show'); }

  showDeath() { this.el['death-overlay'].classList.add('show'); }
  hideDeath() { this.el['death-overlay'].classList.remove('show'); }

  showVictory(level) {
    this.el['victory-stats'].textContent = `Level ${level} • The jungle is saved`;
    this.el['victory-overlay'].classList.add('show');
    this.game.input.unlock();
  }
  hideVictory() { this.el['victory-overlay'].classList.remove('show'); }

  // ---------------- per-frame ----------------
  update(dt) {
    const p = this.game.player;
    const cam = this.game.camera;
    const w = window.innerWidth, h = window.innerHeight;

    // bars
    const hpFrac = Math.max(0, p.hp / p.stats.maxHp);
    this.el['hp-fill'].style.width = `${hpFrac * 100}%`;
    this.el['hp-fill'].style.background = hpFrac > 0.5 ? 'linear-gradient(90deg,#43d456,#7dff8a)'
      : hpFrac > 0.25 ? 'linear-gradient(90deg,#d4a943,#ffd77d)' : 'linear-gradient(90deg,#d44343,#ff7d7d)';
    this.el['hp-text'].textContent = `${Math.ceil(p.hp)} / ${p.stats.maxHp}`;
    const need = p.level >= MAX_LEVEL ? 1 : xpForLevel(p.level);
    this.el['xp-fill'].style.width = `${Math.min(1, p.xp / need) * 100}%`;
    this.el['level-badge'].textContent = p.level;
    this.el['sp-badge'].textContent = p.skillPoints > 0 ? `${p.skillPoints} pts — press J` : '';
    this.el['sp-badge'].classList.toggle('pulse', p.skillPoints > 0);

    // crosshair
    const showCross = this.game.state === 'play' && this.game.input.pointerLocked;
    this.el.crosshair.classList.toggle('show', showCross);
    this.el.crosshair.classList.toggle('aim', p.aiming);

    // zone label
    const zone = this.game.zoneName || '';
    if (zone !== this.zoneShown) {
      this.zoneShown = zone;
      if (zone) {
        this.el['zone-label'].textContent = zone;
        this.el['zone-label'].classList.remove('show');
        void this.el['zone-label'].offsetWidth;
        this.el['zone-label'].classList.add('show');
      }
    }

    // hotbar cooldowns
    if (this.slots) {
      for (const s of this.slots) {
        const key = ACTIVE_CD_MAP[s.skill.id];
        const frac = CD_MAX[key] ? p.cd[key] / CD_MAX[key] : 0;
        s.cd.style.height = `${Math.min(1, frac) * 100}%`;
      }
    }

    // boss bar
    if (this.boss) {
      this.el['boss-fill'].style.width = `${Math.max(0, this.boss.hp / this.boss.maxHp) * 100}%`;
      if (this.boss.dead) this.hideBossBar();
    }

    // xp pop fade
    if (this.xpPopT > 0) {
      this.xpPopT -= dt;
      if (this.xpPopT <= 0) { this.el['xp-pop'].classList.remove('show'); this.xpPopSum = 0; }
    }

    // damage numbers
    for (const d of this.dmgPool) {
      if (d.t >= 1) continue;
      d.t += dt * 1.1;
      if (d.t >= 1) { d.el.style.display = 'none'; continue; }
      _v.set(d.wx, d.wy + d.t * 1.4, d.wz);
      projectToScreen(_v, cam, w, h, _sp);
      if (_sp.behind) { d.el.style.display = 'none'; d.t = 1; continue; }
      d.el.style.transform = `translate(${_sp.x}px, ${_sp.y}px)`;
      d.el.style.opacity = 1 - d.t * d.t;
    }
  }
}
