# Jungle Fury — Quest for the Golden Banana

Jungle Fury is a browser-based 3D third-person action game built with Three.js. Players control Kimo, a monkey who travels through a procedural jungle, defeats level-scaled enemies, unlocks abilities on a skill tree, and progresses through a story campaign culminating in the recovery of the Golden Banana.

The project uses ES modules and a vendored copy of Three.js. No build step is required to run the game locally.

## Requirements

- A modern web browser with ES module support
- A static file server (Python, Node, or equivalent)

Optional: place Quaternius CC0 GLB models in `assets/models/` for higher-fidelity visuals. The game includes procedural fallbacks if models are missing.

## Running the Game

Serve the project root with any static file server and open it in a browser:

```bash
python3 -m http.server 8422
```

Or:

```bash
npx serve
```

Then visit `http://localhost:8422`. The game is designed for 1920x1080 and typically runs at 60 FPS on modern hardware.

## Controls

| Input | Action |
|---|---|
| WASD | Move |
| Mouse | Look |
| Left mouse button | Throw banana |
| Right mouse button | Aim (over-the-shoulder zoom) |
| Space | Jump (double jump when unlocked) |
| Shift | Sprint / air dash (when unlocked) |
| J | Open skill tree |
| F | Vine swing (when unlocked; hold to swing, release to launch) |
| Q | Banana Frenzy (when unlocked) |
| E | Talk / Primal Roar |
| R / V / T / C / X | Bomb banana / Boomerang / Shield / Roll / Ground pound |
| M | Mute audio |
| Esc | Pause |

## Game Overview

- **Story mode:** An eight-quest campaign from Mossvine Village to the Temple of the Golden Banana, including cutscenes, NPC dialogue, two bosses (the Bullfrog Baron and the Serpent King), and a finale sequence.
- **World:** Approximately 1,300 instanced jungle trees, swamp terrain, a village, an ancient temple, atmospheric clouds, and dynamic lighting with shadows that follow the player.
- **Combat:** Enemies scale by zone (Level 1 grove snakes through Level 16 Serpent King). Higher-level enemies have increased health and damage and are visually distinguished by tier tinting. Experience gain is tuned so progression requires sustained play.
- **Progression:** Thirty-three unlockable skills across three branches (Way of the Vine, Banana Arts, Jungle Spirit), gated by player level and prerequisites.
- **Audio:** Sound effects, ambient jungle audio, and background music are synthesized at runtime using the Web Audio API. No external audio files are required.
- **Persistence:** Quest and level progress are saved automatically to `localStorage`.

## Project Structure

### Root files

| File | Description |
|---|---|
| `index.html` | Application entry point. Defines the canvas, loading screen, title and pause menus, HUD markup, skill tree overlay, and the Three.js import map. |
| `style.css` | Styles for menus, HUD elements, skill tree UI, cutscene letterboxing, dialogue boxes, and screen overlays. |
| `package.json` | Minimal Node package metadata. Lists Three.js as a dependency; the game itself runs without a bundler. |

### Source modules (`src/`)

| File | Description |
|---|---|
| `main.js` | Application bootstrap and game loop. Initializes subsystems, manages game state (loading, playing, paused), handles save/load, camera behavior, and frame updates. |
| `player.js` | Player character logic: movement, jumping, aiming, combat abilities, vine swinging, damage, leveling, and interaction with world collision. |
| `world.js` | World generation and simulation: procedural terrain height, instanced vegetation, water, sky, lighting, zone definitions, and collision handling. |
| `enemies.js` | Enemy definitions (snakes and frogs), zone-based spawning, boss behavior, health bars, AI states, and pickup spawning for heals and quest items. |
| `projectiles.js` | Object-pooled projectile system for player bananas (including skill variants) and enemy ranged attacks. |
| `effects.js` | Lightweight visual effects: particle bursts and expanding shockwave rings. |
| `assets.js` | Asset loader for Quaternius GLB models with procedural low-poly fallbacks, character animation setup, and shared geometry/material access. |
| `skills.js` | Skill definitions, branch metadata, stat computation, and experience/leveling formulas used by the player and UI. |
| `skilltree.js` | Skill tree overlay UI: node layout, prerequisite connections, unlock interactions, and tooltip display. |
| `story.js` | Story mode implementation: quest progression, NPC placement, boss triggers, quest items, victory conditions, and integration with cutscenes. |
| `cutscene.js` | Cutscene and dialogue playback: letterboxed camera paths, subtitles, skip handling, and NPC conversation mode. |
| `ui.js` | Heads-up display and menus: health and experience bars, quest tracker, hotbar, damage numbers, boss health bar, notifications, and end-game screens. |
| `audio.js` | Procedural audio system: synthesized sound effects, ambient loops, background music, and mute toggling via the Web Audio API. |
| `utils.js` | Shared utilities: seeded random number generation, noise functions, spatial hashing, input handling, and common math helpers. |

### Vendor (`vendor/`)

| Path | Description |
|---|---|
| `vendor/three/` | Vendored Three.js runtime and addons (GLTF loader, skeleton utilities, geometry utilities) used by the game without a package bundler. |

### Assets (`assets/`)

| Path | Description |
|---|---|
| `assets/models/` | Optional Quaternius GLB model files (`monkey`, `snake`, `frog`, `banana`, trees, props). If absent, `assets.js` generates procedural substitutes. |

## Credits

- 3D models by [Quaternius](https://quaternius.com) (CC0), via [poly.pizza](https://poly.pizza)
- Rendering engine: [Three.js](https://threejs.org) (MIT), vendored in `vendor/`
