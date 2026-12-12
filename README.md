# The Lantern Cartographer

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/wessmari97/maze-game-20261213/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/wessmari97/maze-game-20261213/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

![genre: maze](https://img.shields.io/badge/genre-maze-14524c) ![players: 1](https://img.shields.io/badge/players-1-e8b34b) ![tech: canvas, no deps](https://img.shields.io/badge/tech-canvas%20%C2%B7%20no%20deps-123332) ![license: MIT](https://img.shields.io/badge/license-MIT-blue)

**A maze drawn by lantern light.** You are the cartographer of a dark hedge
labyrinth. Your lantern reveals only a few corridors at a time — but every
cell it touches inks onto the parchment map at your side, so the maze you
have walked becomes the maze you can read.

## The run

- 🗺 **A map that fills as you go** — explored corridors ink onto the
  parchment panel, keys and the exit star appear once charted, and the
  charted percentage climbs as you explore.
- 🗝 **3 brass keys** hide in far dead ends, off the direct route. The
  beacon gate stays barred until all three turn.
- ★ **A way out worth finding** — the exit gate throws a shaft of golden
  light into the dark, visible from anywhere, locked until the keys are held.
- ⏱ **Timed and counted** — a big readable timer and step counter judge
  every run, with a star rating at the gate.
- 👻 **Marsh wisps** patrol the corridors. A touch sends you back to the
  entrance with a +10 second penalty — wrong turns cost something.

Every run is a fresh seeded labyrinth (recursive backtracker, lightly
braided so loops reward memory over luck), with keys and the exit placed by
distance so the route must detour.

## Controls

| Input | Action |
| --- | --- |
| Arrow keys / WASD | walk (hold to keep walking) |
| Mouse click | stroll to a clicked corridor (shortest path) |
| Enter / click | begin, or start a new maze after escaping |
| R | abandon the run for a new maze |

## Play it

Static files, no build step, no network: open `game/index.html` in desktop
Chrome, or serve the folder:

```sh
node serve.ts        # http://localhost:8080
```

Screenshot scenes used for the entry's own screenshots are built in:
`game/index.html?shot=title|play|exit|win&seed=20261213`.

## Layout

- `game/src/maze.js` — seeded generation, BFS distances/paths, key placement
- `game/src/world.js` — run state and rules: lantern reveal, keys, wisps, timer
- `game/src/render.js` — canvas art: hedge, lantern glow, parchment map, HUD
- `game/src/main.js` — input, frame loop, chimes, screenshot scenes
- `main.ts` — hands `game/` + `screenshots/` in with a dossier (make.fun kit)
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged

Original idea, art, names and code. MIT licensed.
