// Cutscene player: letterboxed camera flythroughs with subtitles, plus NPC dialogue mode.
import * as THREE from 'three';
import { sampleCurve, clamp } from './utils.js';

const _pos = new THREE.Vector3(), _look = new THREE.Vector3();

export class CutscenePlayer {
  constructor(game) {
    this.game = game;
    this.active = false;
    this.scene = null;
    this.shotIndex = 0;
    this.shotT = 0;
    this.onDone = null;
    this.dialogueLines = null;
    this.dialogueIndex = 0;
    this.el = {
      barTop: document.getElementById('bar-top'),
      barBottom: document.getElementById('bar-bottom'),
      subtitle: document.getElementById('subtitle'),
      skipHint: document.getElementById('skip-hint'),
      dialogue: document.getElementById('dialogue'),
      dialogueName: document.getElementById('dialogue-name'),
      dialogueText: document.getElementById('dialogue-text'),
    };
  }

  // ---------------- flythrough cutscenes ----------------
  play(scene, onDone) {
    this.active = true;
    this.scene = scene;
    this.shotIndex = -1;
    this.onDone = onDone || null;
    this.game.setState('cutscene');
    this.el.barTop.classList.add('show');
    this.el.barBottom.classList.add('show');
    this.el.skipHint.classList.add('show');
    document.getElementById('hud').classList.add('hidden');
    this._nextShot();
    this.game.audio.play('cutscene');
  }

  _nextShot() {
    this.shotIndex++;
    this.shotT = 0;
    const shot = this.scene.shots[this.shotIndex];
    if (!shot) return this._finish();
    shot.onStart?.(this.game);
    this._setSubtitle(shot.text || '');
    // pre-resolve curves (allow functions returning Vector3 arrays for dynamic targets)
    this._camPts = (typeof shot.cam === 'function' ? shot.cam(this.game) : shot.cam).map((p) => p.clone ? p : new THREE.Vector3(...p));
    this._lookPts = (typeof shot.look === 'function' ? shot.look(this.game) : shot.look).map((p) => p.clone ? p : new THREE.Vector3(...p));
  }

  _setSubtitle(text) {
    this.el.subtitle.textContent = text;
    this.el.subtitle.classList.toggle('show', !!text);
  }

  skip() {
    if (!this.active) return;
    if (this.dialogueLines) return this._advanceDialogue();
    this._finish();
  }

  _finish() {
    this.active = false;
    const done = this.onDone;
    this.onDone = null;
    this.scene = null;
    this.dialogueLines = null;
    this.el.barTop.classList.remove('show');
    this.el.barBottom.classList.remove('show');
    this.el.skipHint.classList.remove('show');
    this.el.dialogue.classList.remove('show');
    this._setSubtitle('');
    document.getElementById('hud').classList.remove('hidden');
    this.game.setState('play');
    done?.();
  }

  // ---------------- dialogue ----------------
  talk(speakerName, lines, focus, onDone) {
    this.active = true;
    this.dialogueLines = lines;
    this.dialogueIndex = -1;
    this.dialogueFocus = focus;
    this.onDone = onDone || null;
    this.game.setState('cutscene');
    this.el.dialogue.classList.add('show');
    this.el.dialogueName.textContent = speakerName;
    this.el.skipHint.classList.add('show');
    document.getElementById('hud').classList.add('hidden');
    this._advanceDialogue();
  }

  _advanceDialogue() {
    this.dialogueIndex++;
    const line = this.dialogueLines[this.dialogueIndex];
    if (!line) return this._finish();
    this.el.dialogueText.textContent = line;
    this.game.audio.play('talk');
  }

  update(dt) {
    if (!this.active) return;
    const input = this.game.input;
    if (input.justPressed('Enter') || input.justPressed('Space') || input.mousePressed[0]) {
      if (this.dialogueLines) this._advanceDialogue();
      else this._nextShot();
    }
    if (input.justPressed('Escape')) this._finish();
    if (!this.active) return; // finished/skipped this frame

    const cam = this.game.camera;
    if (this.dialogueLines) {
      // slow orbit around the focus point
      const f = this.dialogueFocus;
      const t = performance.now() * 0.00012;
      cam.position.set(f.x + Math.sin(t) * 4.5, f.y + 1.6, f.z + Math.cos(t) * 4.5);
      cam.lookAt(f.x, f.y + 1.1, f.z);
      return;
    }
    const shot = this.scene.shots[this.shotIndex];
    if (!shot) return;
    this.shotT += dt;
    const k = clamp(this.shotT / shot.dur, 0, 1);
    const ease = shot.linear ? k : k * k * (3 - 2 * k);
    sampleCurve(this._camPts, ease, _pos);
    sampleCurve(this._lookPts, ease, _look);
    cam.position.copy(_pos);
    cam.lookAt(_look);
    shot.during?.(this.game, ease);
    if (this.shotT >= shot.dur) this._nextShot();
  }
}
