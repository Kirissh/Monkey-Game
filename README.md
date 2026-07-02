# 🐒 Jungle Fury — Quest for the Golden Banana

A 3D third-person shooter where a monkey named **Kimo** throws bananas at level-scaled snakes and frogs across a dense procedural jungle, unlocks 33 abilities on a Sekiro-style skill tree, and follows a full story mode — with cutscenes — to claim the legendary **Golden Banana**.

Built with [Three.js](https://threejs.org) and [Quaternius](https://quaternius.com) CC0 models. No build step, no dependencies to install — pure ES modules.

## ▶️ Play

Serve the folder with any static file server and open it in a browser:

```bash
# either
python3 -m http.server 8422
# or
npx serve
```

Then visit `http://localhost:8422`. Best experienced at 1920×1080 — it comfortably runs at 60+ FPS.

## 🎮 Controls

| Input | Action |
|---|---|
| WASD | Move |
| Mouse | Look |
| LMB | Throw banana |
| RMB | Aim (over-the-shoulder zoom) |
| Space | Jump (double jump when unlocked) |
| Shift | Sprint / air dash (unlockable) |
| **J** | **Skill tree** |
| F | Vine swing (unlockable — hold to swing, release to fly) |
| Q | Banana Frenzy (unlockable) |
| E | Talk / Primal Roar |
| R / V / T / C / X | Bomb banana / Boomerang / Shield / Roll / Ground pound |
| M | Mute · Esc | Pause |

## 🌴 The game

- **Story mode**: 8-quest campaign from Mossvine Village to the Temple of the Golden Banana, with 7+ letterboxed cutscenes, NPC dialogue, two bosses (the Bullfrog Baron and the Serpent King), and a finale.
- **~1,300 instanced jungle trees**, swamp, village, ancient temple, drifting clouds, day-lit dynamic shadows that follow the player.
- **Enemies scale with zones** (Lv 1 grove snakes → Lv 16 Serpent King). Higher-level enemies hit harder, have more HP, and are tinted by tier. The XP curve steepens, so each level-up is earned.
- **33-skill tree** across three branches — Way of the Vine (movement), Banana Arts (combat), Jungle Spirit (survival) — gated by level and prerequisites.
- **Kimo evolves every 3 levels**: bigger, furrier (fur tufts + a deepening coat), stronger (+8% damage/tier), and faster (+5% speed/tier), up to a golden circlet and champion aura.
- **Guide arrow & minimap**: a golden arrow above Kimo's head points at the current objective, and a circular minimap tracks enemies (red), bosses (purple), quest items (cyan), the elder (white), and the objective (gold).
- **Procedural audio**: all SFX, ambient birds, and a generative jungle-drum groove (djembe, congas, shaker, log-drum riffs, flute calls) are synthesized in WebAudio at runtime. No audio files.
- **Saves automatically** (localStorage) on quest and level progress.

## 🧩 Credits

- 3D models by [Quaternius](https://quaternius.com) (CC0), via [poly.pizza](https://poly.pizza)
- Engine: [Three.js](https://threejs.org) (MIT), vendored in `vendor/`

🤖 Generated with [Claude Code](https://claude.com/claude-code)
