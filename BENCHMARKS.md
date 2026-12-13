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

## v2 visual overhaul (2026-12-13)

User's instruction: even if the judge sees it for 3 seconds, it must look
wow — do it seriously. Mechanics, brief visibility and playability unchanged;
rendering rebuilt:

- Maze painted once into a cached textured base: layered foliage hedges
  (dark/mid/lit leaf clusters, berries, night-flowers, sunlit rims, root
  shade, hedge shadows on paths) and warm stone-slab paths with sheen,
  pebbles, cracks and moss — no flat rectangles.
- Darkness-mask lighting: deep over unexplored cells, thinner over explored
  "memory" so the maze structure reads across the whole frame, punched away
  by the lantern's radial falloff; warm flickering glow, light pool and
  fireflies around the cartographer.
- Golden ink trail along the walked path (also inked on the minimap),
  sparkling keys with pulsing floor rings, beacon gate with layered shaft,
  rotating rays, rising motes and an EXIT pill label.
- Bigger cartographer (hood, face, scarf, satchel, swinging lantern),
  wisps with trailing ghosts; parchment panel with grain, stains, compass
  rose, map legend, charted progress bar, wax seal, huge TIME/STEPS.
- Title: god rays, glowing gold-gradient lettering, glass feature cards.
  Win: light burst, confetti, big glowing stars. Vignette grade throughout.

Cross-AI reference: as with v1, a builder subagent cannot reliably run live
ChatGPT/Gemini chats, so none was obtained for v2 either — noted plainly.

Verification: headless Node sim walked full runs (key → key → key → exit)
on 5 seeds (20261213, 1, 42, 777, 999999), all finished with 3 keys,
110–206 steps, 600 update ticks each without errors. Screenshots re-rendered
in headless Chrome via the same deterministic ?shot= scenes (1600×900,
JPEG q84, each under the 256 KiB cap) and visually inspected frame by
frame. `MAKEFUN_OUTPUT_DIR=out node main.ts` still writes dossier.json.
