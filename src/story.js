// Story mode: the Quest for the Golden Banana — quests, cutscenes, elder NPC, bosses, finale.
import * as THREE from 'three';
import { zoneById, zoneAt, getHeight } from './world.js';
import { dist2D } from './utils.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const g = (x, z, up = 0) => V(x, getHeight(x, z) + up, z);

export class Story {
  constructor(game) {
    this.game = game;
    this.questIndex = -1;         // -1 = not started (intro not played)
    this.kills = 0;
    this.collected = 0;
    this.bossSpawned = false;
    this.victory = false;
    this.freePlay = false;
    this._items = [];

    this._buildElder();
    this._buildGoldenBanana();
    this._buildBeacon();
    this._buildArrow();

    game.on('enemyKilled', (e) => this._onKill(e));
  }

  // ---------------- world actors ----------------
  _buildElder() {
    const game = this.game;
    const { root, animator } = game.assets.createCharacter('monkey');
    const vg = zoneById('village');
    const x = vg.cx - 3, z = vg.cz + 3;
    root.position.set(x, getHeight(x, z), z);
    root.rotation.y = Math.PI / 3;
    root.scale.multiplyScalar(1.12);
    root.traverse((o) => {
      if (o.isMesh) {
        o.material = o.material.clone();
        o.material.color.lerp(new THREE.Color(0xd8d8d8), 0.55);
      }
    });
    game.scene.add(root);
    this.elder = { root, animator, pos: root.position };
  }

  _buildGoldenBanana() {
    const game = this.game;
    const part = game.assets.bananaPart(true);
    const mesh = new THREE.Mesh(part.geometry, part.material);
    mesh.position.copy(game.world.pedestalTop).add(V(0, 0.5, 0));
    mesh.scale.setScalar(3.2);
    game.scene.add(mesh);
    // light beam
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.7, 1.6, 40, 10, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffd700, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false }));
    beam.position.copy(mesh.position).add(V(0, 19, 0));
    game.scene.add(beam);
    const light = new THREE.PointLight(0xffd700, 40, 30, 2);
    light.position.copy(mesh.position).add(V(0, 1.5, 0));
    game.scene.add(light);
    this.goldenBanana = { mesh, beam, light, taken: false };
  }

  _buildBeacon() {
    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 1.1, 34, 10, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x7fffd4, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }));
    beacon.visible = false;
    this.game.scene.add(beacon);
    this.beacon = beacon;
  }

  _buildArrow() {
    // golden guide arrow hovering over Kimo's head, pointing at the objective
    const grp = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffc832, emissive: 0xa87400, emissiveIntensity: 0.9,
      metalness: 0.6, roughness: 0.3, transparent: true, opacity: 0.92,
    });
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.42, 8), mat);
    tip.rotation.x = Math.PI / 2;
    tip.position.z = 0.32;
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.42), mat);
    shaft.position.z = -0.1;
    grp.add(tip, shaft);
    grp.visible = false;
    this.game.scene.add(grp);
    this.arrow = grp;
  }

  // ---------------- quests ----------------
  get quests() {
    const game = this.game;
    return [
      {
        title: 'The Elder\'s Summons',
        objective: () => 'Talk to Elder Mango in Mossvine Village  (E)',
        target: () => this.elder.pos,
      },
      {
        title: 'Prove Your Peel',
        objective: () => `Defeat jungle beasts in Sunny Grove  (${this.kills}/5)`,
        target: () => g(-160, 70),
        onStart: () => { this.kills = 0; },
      },
      {
        title: 'Shards of the Map',
        objective: () => `Collect map fragments in the Deep Jungle  (${this.collected}/3)`,
        target: () => this._items.find((i) => !i.done)?.pos ?? g(-20, -80),
        onStart: () => this._placeQuestItems([[-64, -46], [8, -128], [36, -30]], 0x54c7ff),
      },
      {
        title: 'Cross the Serpent Swamp',
        objective: () => this.kills < 6
          ? `Defeat swamp dwellers  (${this.kills}/6)`
          : 'Reach the ancient waystone east of the swamp',
        target: () => this.kills < 6 ? g(110, 95) : g(172, 112),
        onStart: () => {
          this.kills = 0;
          this._waystone(172, 112);
        },
      },
      {
        title: 'The Bullfrog Baron',
        objective: () => this.bossSpawned ? 'Defeat the Bullfrog Baron!' : 'Enter Croaking Hollow and find the Baron',
        target: () => g(235, -75),
        onStart: () => { this.bossSpawned = false; },
      },
      {
        title: 'Relics of the Ancients',
        objective: () => `Recover golden relics near the temple  (${this.collected}/3)`,
        target: () => this._items.find((i) => !i.done)?.pos ?? g(300, -20),
        onStart: () => this._placeQuestItems([[204, -38], [272, -112], [302, -16]], 0xffd700),
      },
      {
        title: 'The Serpent King',
        objective: () => this.bossSpawned ? 'Slay the Serpent King!' : 'Approach the Temple of the Golden Banana',
        target: () => g(318, 26),
        onStart: () => { this.bossSpawned = false; },
      },
      {
        title: 'The Golden Banana',
        objective: () => 'Claim the Golden Banana atop the temple!',
        target: () => game.world.pedestalTop,
      },
    ];
  }

  _placeQuestItems(coords, color) {
    this.collected = 0;
    this._items = coords.map(([x, z]) => {
      const pos = g(x, z, 1.0);
      const item = { pos, done: false };
      item.pickup = this.game.pickups.spawnQuest(pos, color, () => {
        item.done = true;
        this.collected++;
        this.game.ui.notify(`Collected!  (${this.collected}/${coords.length})`, 'quest');
        this._refreshHud();
        this._checkAdvance();
      });
      return item;
    });
  }

  _waystone(x, z) {
    const stone = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 4.4, 1),
      new THREE.MeshStandardMaterial({ color: 0x9aa5b0, flatShading: true }));
    stone.position.copy(g(x, z, 2.0));
    stone.rotation.y = 0.4;
    stone.castShadow = true;
    this.game.scene.add(stone);
  }

  // ---------------- flow ----------------
  startNewGame() {
    this.questIndex = -1;
    this.game.cutscene.play(CUTSCENES.intro(this.game), () => {
      this.questIndex = 0;
      this._refreshHud();
      this.game.ui.notify('Quest started: The Elder\'s Summons', 'quest');
    });
  }

  _advance() {
    this.questIndex++;
    const q = this.quests[this.questIndex];
    if (!q) return this._finale();
    q.onStart?.();
    this._refreshHud();
    this.game.audio.play('quest');
    this.game.ui.notify(`New quest: ${q.title}`, 'quest');
    this.game.save();
  }

  _refreshHud() {
    const q = this.quests[this.questIndex];
    if (q) this.game.ui.setQuest(`⭐ ${q.title}`, q.objective());
    else if (this.victory) this.game.ui.setQuest('👑 Champion of Bantara', 'Roam free. The jungle sings your name.');
  }

  _onKill(enemy) {
    const zone = zoneAt(enemy.root.position.x, enemy.root.position.z);
    if (this.questIndex === 1 && !enemy.boss) { this.kills++; this._refreshHud(); this._checkAdvance(); }
    if (this.questIndex === 3 && zone?.id === 'swamp' && this.kills < 6) { this.kills++; this._refreshHud(); }
    if (this.questIndex === 4 && enemy.boss === 'baron') {
      this.game.ui.hideBossBar();
      this.game.ui.notify('The Bullfrog Baron has fallen!', 'quest');
      this._advance();
    }
    if (this.questIndex === 6 && enemy.boss === 'king') {
      this.game.ui.hideBossBar();
      this.game.ui.notify('The Serpent King is slain!', 'quest');
      this._advance();
    }
  }

  _checkAdvance() {
    const i = this.questIndex;
    if (i === 1 && this.kills >= 5) {
      this._advance();
      this.game.cutscene.play(CUTSCENES.mapTease(this.game));
    } else if (i === 2 && this.collected >= 3) {
      this.game.cutscene.play(CUTSCENES.mapVision(this.game), () => this._advance());
    } else if (i === 5 && this.collected >= 3) {
      this.game.cutscene.play(CUTSCENES.templeReveal(this.game), () => this._advance());
    }
  }

  _finale() {
    this.victory = true;
    this.freePlay = true;
    this._refreshHud();
    this.game.save();
    this.game.cutscene.play(CUTSCENES.finale(this.game), () => {
      this.game.ui.showVictory(this.game.player.level);
    });
  }

  update(dt) {
    const game = this.game;
    const player = game.player;
    if (this.questIndex < 0) return;
    const q = this.quests[this.questIndex];

    // golden banana idle spin
    this.goldenBanana.mesh.rotation.y += dt * 1.2;
    this.goldenBanana.light.intensity = 34 + Math.sin(game.elapsed * 2.5) * 8;

    // elder idle + interaction
    this.elder.animator.set('idle');
    this.elder.animator.update(dt);
    const nearElder = dist2D(player.pos.x, player.pos.z, this.elder.pos.x, this.elder.pos.z) < 3.6;
    game.interactTarget = null;
    if (nearElder && game.state === 'play') {
      game.interactTarget = 'elder';
      game.ui.showPrompt(this.questIndex === 0 ? 'Press E to talk to Elder Mango' : 'Press E — Elder Mango');
      if (game.input.justPressed('KeyE')) {
        const lines = this.questIndex === 0 ? ELDER_INTRO
          : this.victory ? ['You did it, little Kimo. The jungle glows once more.', 'Rest now, Champion of Bantara. Or keep exploring — the vines are yours.']
            : ELDER_HINTS[Math.min(this.questIndex - 1, ELDER_HINTS.length - 1)];
        game.cutscene.talk('Elder Mango', lines, this.elder.pos, () => {
          if (this.questIndex === 0) this._advance();
        });
      }
    } else if (game.state === 'play' && !this._promptSticky) {
      game.ui.hidePrompt();
    }

    if (!q) { this.beacon.visible = false; this.arrow.visible = false; return; }

    // beacon follows objective
    const target = q.target();
    this.beacon.visible = true;
    this.beacon.position.set(target.x, target.y + 15, target.z);
    this.beacon.material.opacity = 0.16 + Math.sin(game.elapsed * 2) * 0.06;

    // reach-based triggers
    const dTarget = dist2D(player.pos.x, player.pos.z, target.x, target.z);

    // guide arrow above Kimo's head
    this.arrow.visible = game.state === 'play' && dTarget > 5 && !player.dead;
    if (this.arrow.visible) {
      const bob = Math.sin(game.elapsed * 3) * 0.1;
      const headY = player.pos.y + 2.15 * player.root.scale.x + bob;
      this.arrow.position.set(player.pos.x, headY, player.pos.z);
      this.arrow.lookAt(target.x, target.y + 1, target.z);
      // pulse faster when close — you're getting warm
      const pulse = dTarget < 25 ? 6 : 3;
      this.arrow.children[0].material.emissiveIntensity = 0.7 + Math.sin(game.elapsed * pulse) * 0.35;
    }

    if (this.questIndex === 3) {
      if (this.kills >= 6 && dTarget < 5) {
        this._advance();
        this.game.cutscene.play(CUTSCENES.hollowWarning(this.game));
      }
      // play swamp entry stinger once
      if (!this._swampSeen && zoneAt(player.pos.x, player.pos.z)?.id === 'swamp') {
        this._swampSeen = true;
        game.cutscene.play(CUTSCENES.swampEntry(game));
      }
    }

    if (this.questIndex === 4 && !this.bossSpawned && dTarget < 26) {
      this.bossSpawned = true;
      game.cutscene.play(CUTSCENES.baronIntro(game), () => {
        const b = game.enemies.spawn('frog', 12, 235, -82, 'baron');
        game.ui.showBossBar('👑 The Bullfrog Baron', b);
        game.audio.play('bossMusic');
      });
    }

    if (this.questIndex === 6 && !this.bossSpawned && dTarget < 24) {
      this.bossSpawned = true;
      game.cutscene.play(CUTSCENES.serpentIntro(game), () => {
        const b = game.enemies.spawn('snake', 16, 330, 30, 'king');
        game.ui.showBossBar('🐍 The Serpent King', b);
        game.audio.play('bossMusic');
      });
    }

    if (this.questIndex === 7 && !this.goldenBanana.taken) {
      if (player.pos.distanceTo(this.goldenBanana.mesh.position) < 2.6) {
        this.goldenBanana.taken = true;
        this.goldenBanana.mesh.visible = false;
        this.goldenBanana.beam.visible = false;
        game.effects.burst(this.goldenBanana.mesh.position, 0xffd700, 60, 12, 1.6);
        game.audio.play('golden');
        this._finale();
      }
    }
  }

  serialize() {
    return {
      questIndex: this.questIndex, kills: this.kills, collected: this.collected,
      victory: this.victory, swampSeen: !!this._swampSeen,
    };
  }
  restore(data) {
    this.questIndex = data.questIndex ?? -1;
    this.kills = data.kills ?? 0;
    this.victory = data.victory ?? false;
    this._swampSeen = data.swampSeen ?? false;
    const q = this.quests[this.questIndex];
    // re-place collectibles not yet gathered (restart the collection for simplicity)
    if (q) { q.onStart?.(); this._refreshHud(); }
    else if (this.victory) { this.goldenBanana.taken = true; this.goldenBanana.mesh.visible = false; this.goldenBanana.beam.visible = false; this.freePlay = true; this._refreshHud(); }
  }
}

// ============================ dialogue ============================
const ELDER_INTRO = [
  'Little Kimo... at last you wake. The jungle grows restless.',
  'Serpents slither where songs once played. Frogs croak war-chants in Croaking Hollow.',
  'Long ago, the ancients hid the GOLDEN BANANA — fruit of pure sunlight — atop their temple, far to the east.',
  'Only a monkey of true heart may claim it, and its light will heal Bantara.',
  'Take these throwing bananas. Grow strong in the grove. Press J to study the old skills.',
  'Go east, brave one... and bring us the dawn. 🍌',
];
const ELDER_HINTS = [
  ['The grove beasts are young and soft. Perfect for practice, little one.'],
  ['The Deep Jungle hides the map shards. Follow the blue glow.'],
  ['The swamp swallows the careless. Watch the water, and keep moving east.'],
  ['The Bullfrog Baron rules the hollow. Aim for his crown, Kimo!'],
  ['The relics mark the old path. The temple is close now.'],
  ['The Serpent King coils around the temple. Your greatest test awaits.'],
  ['The Golden Banana calls to you. Climb, Kimo. CLIMB!'],
];

// ============================ cutscenes ============================
export const CUTSCENES = {
  intro: (game) => ({
    shots: [
      {
        cam: [g(-120, -160, 90), g(-200, -60, 45), g(-250, -20, 26)],
        look: [g(-280, 0, 6), g(-280, 0, 4)],
        dur: 7,
        text: 'For ten thousand years, the jungle of Bantara has sung with life...',
      },
      {
        cam: [g(-160, 40, 4), g(-130, 80, 5), g(-110, 100, 7)],
        look: [g(-120, 90, 3), g(-90, 120, 3)],
        dur: 6,
        text: 'But a shadow stirs. Serpents and frogs — old rivals — now war upon the monkeys.',
      },
      {
        cam: [g(300, -30, 30), g(322, 0, 22)],
        look: [g(350, 30, 14), g(350, 30, 12)],
        dur: 6,
        text: 'Legend tells of the GOLDEN BANANA — light of the jungle — hidden atop the ancient temple.',
      },
      {
        cam: [g(-286, 12, 8), g(-283, 8, 5)],
        look: [g(-277, 3, 2), g(-277, 3, 2)],
        dur: 5,
        text: 'One young monkey must answer the call. His name... is Kimo.',
      },
    ],
  }),

  mapTease: (game) => ({
    shots: [
      {
        cam: [g(-140, 60, 12), g(-100, 20, 18)],
        look: [g(-20, -80, 8), g(-20, -80, 6)],
        dur: 5,
        text: 'The grove is safe again. But whispers speak of map shards deep in the jungle...',
      },
    ],
  }),

  mapVision: (game) => ({
    shots: [
      {
        cam: [g(0, -80, 6), g(60, -40, 30), g(180, 0, 55)],
        look: [g(350, 30, 15), g(350, 30, 14)],
        dur: 7,
        text: 'The shards align! A vision blazes: the temple... beyond the Serpent Swamp and Croaking Hollow.',
      },
      {
        cam: [g(322, 8, 20), g(338, 20, 17)],
        look: () => [game.world.pedestalTop.clone(), game.world.pedestalTop.clone()],
        dur: 5,
        text: 'And atop it — glowing like a captive sun — the GOLDEN BANANA.',
      },
    ],
  }),

  swampEntry: (game) => ({
    shots: [
      {
        cam: [g(80, 70, 10), g(110, 95, 6)],
        look: [g(130, 110, 2), g(140, 115, 2)],
        dur: 5,
        text: 'Serpent Swamp. The water hums with venom. Every ripple hides fangs.',
      },
    ],
  }),

  hollowWarning: (game) => ({
    shots: [
      {
        cam: [g(190, 20, 25), g(215, -40, 14)],
        look: [g(235, -75, 6), g(235, -75, 4)],
        dur: 6,
        text: 'Beyond the waystone lies Croaking Hollow — realm of the Bullfrog Baron.',
      },
    ],
  }),

  baronIntro: (game) => ({
    shots: [
      {
        cam: [g(228, -60, 4), g(230, -70, 3)],
        look: [g(235, -82, 3), g(235, -82, 2)],
        dur: 4.5,
        text: '"WHO HOPS UNINVITED INTO MY HOLLOW?"',
      },
      {
        cam: [g(240, -88, 2.5), g(238, -86, 3)],
        look: [g(235, -82, 2), g(235, -82, 3)],
        dur: 4,
        text: '"I am the BULLFROG BARON... and you, little monkey, are lunch."',
      },
    ],
  }),

  templeReveal: (game) => ({
    shots: [
      {
        cam: [g(290, -10, 16), g(310, 10, 20), g(326, 22, 18)],
        look: [g(350, 30, 10), g(350, 30, 16)],
        dur: 7,
        text: 'The relics hum in harmony. The Temple of the Golden Banana stands revealed!',
      },
    ],
  }),

  serpentIntro: (game) => ({
    shots: [
      {
        cam: [g(322, 20, 8), g(328, 26, 5)],
        look: [g(332, 30, 3), g(331, 30, 2)],
        dur: 4.5,
        text: 'The ground coils... the temple stones shudder...',
      },
      {
        cam: [g(338, 38, 4), g(334, 34, 6)],
        look: [g(330, 30, 4), g(330, 30, 5)],
        dur: 5,
        text: '"SSSSO. The little heart comes for the sssun-fruit. Come, morsel. Your bones will warm my nest."',
      },
    ],
  }),

  finale: (game) => ({
    shots: [
      {
        cam: () => { const p = game.world.pedestalTop; return [V(p.x - 6, p.y + 2, p.z - 6), V(p.x - 3, p.y + 4, p.z + 5)]; },
        look: () => { const p = game.world.pedestalTop; return [V(p.x, p.y + 1, p.z), V(p.x, p.y + 2, p.z)]; },
        dur: 6,
        text: 'Kimo raises the Golden Banana. Sunlight floods the canopy...',
        onStart: (game) => { game.effects.ring(game.world.pedestalTop, 0xffd700, 20, 1.5); game.audio.play('golden'); },
      },
      {
        cam: [g(320, 10, 40), g(220, -20, 70), g(60, 20, 90)],
        look: [g(0, 0, 10), g(-100, 20, 10)],
        dur: 8,
        text: 'Across Bantara, the serpents slink away and the frogs fall silent. The jungle sings again.',
      },
      {
        cam: [g(-250, -20, 24), g(-272, -6, 8)],
        look: [g(-280, 0, 4), g(-280, 0, 3)],
        dur: 6,
        text: 'And in Mossvine Village, they dance for Kimo — the monkey of true heart. 🍌👑',
      },
    ],
  }),
};
