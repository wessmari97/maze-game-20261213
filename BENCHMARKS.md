# Build notes — The Lantern Cartographer

Entry for make.fun "Make the best maze game" (best-maze-game-20261212-1200),
built 2026-12-13 in one builder session (mode hemat: single builder).

## Cross-AI reference

Jeck's standing build rule asks for ChatGPT + Gemini reference input folded
into the brief. A builder subagent cannot reliably run live ChatGPT/Gemini
chats, so no cross-AI reference was obtained for this build — noted plainly
rather than faked. The design direction (lantern reveal + parchment map that
inks in + 3 brass keys + beacon gate + wisp patrols + big timer/steps HUD)
came from the parent agent's brief.

## Verification

- Logic: headless Node simulation imported `game/src/world.js` +
  `game/src/maze.js` and walked full runs (key → key → key → exit via BFS
  paths) on 5 seeds (20261213, 1, 42, 777, 999999): all 5 finished with
  3 keys held, 110–206 steps, 232–289 cells explored. 600 update ticks per
  run exercised wisp patrols without errors.
- Rendering: screenshots are real renders of the game's own code in headless
  Chrome (CDP capture, 1600×900) via the built-in deterministic scenes
  `?shot=title|play|exit|win&seed=20261213`, which walk the real solution
  path so map/timer/steps are genuine game state. Converted PNG → JPEG
  (quality 84) only to fit the 256 KiB screenshot cap; no compositing.
- Hand-in: `MAKEFUN_OUTPUT_DIR=out node main.ts` writes `dossier.json`
  successfully with the kit's vendored `buildDossier`.
- Brief checklist visible in screenshots: (1) maze you can see — hedge
  labyrinth in every frame; (2) way out marked — beacon gate with light
  shaft + EXIT label; (3) map fills as you go — parchment minimap 32% →
  59% charted across shots; (4) timed and counted — TIME/STEPS HUD boxes.
