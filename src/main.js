// Jungle Fury: Quest for the Golden Banana — boot, game loop, state machine.
import * as THREE from 'three';
import { Assets } from './assets.js';
import { World, zoneAt, getHeight } from './world.js';
import { Effects } from './effects.js';
import { Projectiles } from './projectiles.js';
import { Enemies, Pickups } from './enemies.js';
import { Player } from './player.js';
import { UI } from './ui.js';
import { SkillTree } from './skilltree.js';
import { CutscenePlayer } from './cutscene.js';
import { Story } from './story.js';
import { AudioSys } from './audio.js';
import { Input, lerp, damp } from './utils.js';

const SAVE_KEY = 'jungleFurySave_v1';
const SPAWN = new THREE.Vector3(-280, 0, -6);

class Game {
  constructor() {
    this.state = 'loading';
    this.elapsed = 0;
    this.timeScale = 1;
    this.targetTimeScale = 1;
    this.shakeAmt = 0;
    this.interactTarget = null;
    this.zoneName = '';
    this._listeners = {};
    this._tickers = [];
  }

  on(evt, fn) { (this._listeners[evt] ??= []).push(fn); }
  emit(evt, data) { for (const fn of this._listeners[evt] || []) fn(data); }
  addTicker(fn) { this._tickers.push(fn); }
  shake(amt) { this.shakeAmt = Math.min(0.8, this.shakeAmt + amt); }

  setState(s) { this.state = s; }

  async init() {
    // renderer
    const canvas = document.getElementById('game');
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 700);
    this.camera.position.set(-240, 40, -60);

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    // assets with progress bar
    const barEl = document.getElementById('load-fill');
    this.assets = new Assets();
    await this.assets.load((f) => { barEl.style.width = `${f * 100}%`; },
      this.renderer.capabilities.getMaxAnisotropy());

    // systems
    this.input = new Input(canvas);
    this.audio = new AudioSys();
    this.world = new World(this.scene, this.assets);
    this.effects = new Effects(this.scene);
    this.projectiles = new Projectiles(this.scene, this.assets);
    SPAWN.y = getHeight(SPAWN.x, SPAWN.z);
    this.player = new Player(this, SPAWN);
    this.enemies = new Enemies(this);
    this.pickups = new Pickups(this);
    this.ui = new UI(this);
    this.skilltree = new SkillTree(this);
    this.cutscene = new CutscenePlayer(this);
    this.story = new Story(this);

    this._bindMenus();
    this._loop();

    // done loading → title
    document.getElementById('loading').classList.add('hidden');
    document.getElementById('title-screen').classList.remove('hidden');
    if (localStorage.getItem(SAVE_KEY)) document.getElementById('btn-continue').classList.remove('hidden');
    this.setState('title');
  }

  _bindMenus() {
    const title = document.getElementById('title-screen');
    document.getElementById('btn-new').addEventListener('click', () => {
      localStorage.removeItem(SAVE_KEY);
      this.audio.start();
      title.classList.add('hidden');
      this.input.lock();
      this.ui.rebuildHotbar();
      this.story.startNewGame();
    });
    document.getElementById('btn-continue').addEventListener('click', () => {
      this.audio.start();
      title.classList.add('hidden');
      this.load();
      this.input.lock();
      this.setState('play');
    });
    document.getElementById('btn-resume').addEventListener('click', () => this._resume());
    document.getElementById('btn-quit').addEventListener('click', () => {
      this.save();
      location.reload();
    });
    document.getElementById('btn-victory-continue').addEventListener('click', () => {
      this.ui.hideVictory();
      this._resume();
    });
    // click canvas to (re)lock pointer during play
    document.getElementById('game').addEventListener('click', () => {
      if (this.state === 'play') this.input.lock();
    });
    // auto-pause when pointer lock is lost mid-play
    document.addEventListener('pointerlockchange', () => {
      if (!this.input.pointerLocked && this.state === 'play' && this.elapsed > 1) this._pause();
    });
  }

  _pause() {
    if (this.state !== 'play') return;
    this.setState('paused');
    document.getElementById('pause-screen').classList.remove('hidden');
    this.input.unlock();
  }
  _resume() {
    document.getElementById('pause-screen').classList.add('hidden');
    this.setState('play');
    this.input.lock();
  }

  onPlayerDeath() {
    this.setState('dead');
    // souls rules: unspent XP stays where you fell — one corpse run to win it back
    const lostXp = this.player.xp;
    if (this._soulItem) { this.pickups.remove(this._soulItem); this._soulItem = null; }
    if (lostXp > 0) {
      this._soulItem = this.pickups.spawnSoul(this.player.pos, lostXp);
      this.player.xp = 0;
    }
    this.ui.showDeath(lostXp);
    this.audio.play('hurt');
    setTimeout(() => {
      // the jungle recovers while you're out
      for (const e of this.enemies.list) {
        if (e.dead) continue;
        e.hp = e.maxHp;
        e.state = 'idle';
        e.kb.set(0, 0, 0);
      }
      this.player.respawn(SPAWN);
      this.ui.hideDeath();
      this.setState('play');
      this.input.lock();
    }, 3200);
  }

  save() {
    const p = this.player;
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      player: {
        level: p.level, xp: p.xp, skillPoints: p.skillPoints,
        owned: [...p.owned], pos: [p.pos.x, p.pos.y, p.pos.z], hp: p.hp,
      },
      story: this.story.serialize(),
    }));
  }

  load() {
    try {
      const data = JSON.parse(localStorage.getItem(SAVE_KEY));
      if (!data) return;
      const p = this.player;
      p.level = data.player.level; p.xp = data.player.xp;
      p.skillPoints = data.player.skillPoints;
      p.owned = new Set(data.player.owned);
      p.recomputeStats();
      p.pos.set(...data.player.pos);
      p.hp = data.player.hp ?? 100;
      this.story.restore(data.story || {});
      this.ui.rebuildHotbar();
      this.skilltree.refresh();
    } catch (e) { console.warn('Save load failed', e); }
  }

  _loop() {
    const clock = new THREE.Clock();
    let fpsAcc = 0, fpsN = 0, fpsT = 0;
    const fpsEl = document.getElementById('fps');
    const tick = () => {
      requestAnimationFrame(tick);
      const rawDt = Math.min(clock.getDelta(), 0.05);
      this.timeScale = lerp(this.timeScale, this.targetTimeScale, damp(8, rawDt));
      const dt = rawDt * this.timeScale;
      this.elapsed += dt;
      this.shakeAmt = Math.max(0, this.shakeAmt - rawDt * 2.2);

      // fps meter
      fpsAcc += 1 / Math.max(rawDt, 0.0001); fpsN++; fpsT += rawDt;
      if (fpsT > 0.5) { fpsEl.textContent = `${Math.round(fpsAcc / fpsN)} FPS`; fpsAcc = 0; fpsN = 0; fpsT = 0; }

      const st = this.state;
      if (st === 'play' || st === 'skilltree' || st === 'dead') {
        if (st === 'play') {
          this.story.update(dt);
          this.player.update(dt, rawDt);
          this.enemies.update(dt);
          this.projectiles.update(dt, this);
          this.pickups.update(dt);
          const zone = zoneAt(this.player.pos.x, this.player.pos.z);
          this.zoneName = zone ? zone.name : 'The Wilds';
        }
        this.world.update(dt, this.player.pos);
        // custom tickers (boss slams etc.)
        for (let i = this._tickers.length - 1; i >= 0; i--) {
          if (this._tickers[i](dt)) this._tickers.splice(i, 1);
        }
      } else if (st === 'cutscene') {
        this.cutscene.update(rawDt);
        this.world.update(dt, this.camera.position);
        this.enemies.update(dt * 0.2); // keep the world alive but calm
        this.player.animator.set('idle');
        this.player.animator.update(dt, { speed: 0 });
      } else if (st === 'title') {
        // slow showcase orbit around the village
        const t = this.elapsed * 0.06;
        this.camera.position.set(-280 + Math.sin(t) * 46, getHeight(-280, 0) + 17, Math.cos(t) * 46);
        this.camera.lookAt(-280, getHeight(-280, 0) + 3, 0);
        this.world.update(rawDt, this.camera.position);
        this.elapsed += rawDt;
      }

      // global keys
      if (this.input.justPressed('KeyJ') && (st === 'play' || st === 'skilltree')) {
        this.skilltree.toggle();
        this.setState(this.skilltree.open ? 'skilltree' : 'play');
        if (!this.skilltree.open) this.input.lock();
      }
      if (this.input.justPressed('KeyM') && this.audio.started) {
        const m = this.audio.toggleMute();
        this.ui.notify(m ? '🔇 Muted' : '🔊 Sound on');
      }

      this.effects.update(dt);
      this.ui.update(rawDt);
      this.input.endFrame();
      this.renderer.render(this.scene, this.camera);
    };
    tick();
  }
}

const game = new Game();
game.init();
window.game = game; // for debugging
