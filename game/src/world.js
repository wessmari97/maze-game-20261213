// World state and rules for The Lantern Cartographer.
// The cartographer walks the hedge maze by lantern light. Cells the lantern
// has touched are "explored" and ink onto the parchment map. Three brass
// keys open the beacon gate; marsh wisps patrol the corridors and send the
// cartographer back to the entrance (with a time penalty) on contact.

import { COLS, ROWS, generateMaze, placeObjectives, findPath, isOpen, makeRng } from './maze.js';

export const LANTERN_RADIUS = 4.6; // in cells
export const WISP_PENALTY_SECONDS = 10;

export function newRun(seed) {
  const grid = generateMaze(seed);
  const { start, exit, keys } = placeObjectives(grid, seed);
  const rng = makeRng(seed * 31 + 7);
  const run = {
    seed,
    grid,
    start,
    exit,
    keys: keys.map(([x, y]) => ({ x, y, taken: false })),
    keysHeld: 0,
    player: { x: start[0], y: start[1], px: start[0], py: start[1], facing: 1 },
    explored: new Set(),
    trail: [[start[0], start[1]]], // walked cells, drawn as a golden ink line
    steps: 0,
    elapsed: 0,
    started: false,
    finished: false,
    finishTime: 0,
    path: [],          // queued click-to-walk cells
    wisps: [],
    message: 'Find 3 brass keys, then reach the beacon gate.',
    messageUntil: 0,
    flash: 0,          // red vignette timer after a wisp catch
    gateOpen: false,
    rng,
  };
  // Three wisps start deep in the maze, away from the entrance.
  const spots = [[COLS - 4, 3], [4, ROWS - 4], [Math.floor(COLS / 2), Math.floor(ROWS / 2)]];
  for (const [sx, sy] of spots) {
    const cell = nearestOpen(grid, sx, sy);
    run.wisps.push({ x: cell[0], y: cell[1], px: cell[0], py: cell[1], path: [], wait: rng() * 2 });
  }
  reveal(run);
  return run;
}

function nearestOpen(grid, x, y) {
  if (isOpen(grid, x, y)) return [x, y];
  for (let r = 1; r < 12; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (isOpen(grid, x + dx, y + dy)) return [x + dx, y + dy];
      }
    }
  }
  return [1, 1];
}

// Ink every cell inside the lantern's glow onto the map.
export function reveal(run) {
  const { px, py } = run.player;
  const r = Math.ceil(LANTERN_RADIUS);
  for (let y = Math.floor(py) - r; y <= Math.floor(py) + r; y++) {
    for (let x = Math.floor(px) - r; x <= Math.floor(px) + r; x++) {
      if (x < 0 || y < 0 || x >= COLS || y >= ROWS) continue;
      const d = Math.hypot(x - px, y - py);
      if (d <= LANTERN_RADIUS) run.explored.add(y * COLS + x);
    }
  }
}

function say(run, text, seconds = 3.2) {
  run.message = text;
  run.messageUntil = run.elapsed + seconds;
}

// Try to step the cartographer one cell. Returns true when the cell changed.
export function stepPlayer(run, dx, dy) {
  if (run.finished) return false;
  const nx = run.player.x + dx;
  const ny = run.player.y + dy;
  if (dx !== 0) run.player.facing = dx;
  const atGate = nx === run.exit[0] && ny === run.exit[1];
  if (!isOpen(run.grid, nx, ny) && !atGate) return false;
  if (atGate && run.keysHeld < 3) {
    say(run, `The beacon gate is locked — ${3 - run.keysHeld} brass key${run.keysHeld === 2 ? '' : 's'} still missing.`);
    return false;
  }
  run.player.x = nx;
  run.player.y = ny;
  run.trail.push([nx, ny]);
  if (run.trail.length > 600) run.trail.splice(0, run.trail.length - 600);
  run.steps++;
  run.started = true;
  reveal(run);
  for (const key of run.keys) {
    if (!key.taken && key.x === nx && key.y === ny) {
      key.taken = true;
      run.keysHeld++;
      say(run, run.keysHeld >= 3
        ? 'All three brass keys! The beacon gate swings open — run for the light!'
        : `Brass key ${run.keysHeld} of 3. The map inks a little further…`);
      if (run.keysHeld >= 3) run.gateOpen = true;
    }
  }
  if (atGate && run.keysHeld >= 3) {
    run.finished = true;
    run.finishTime = run.elapsed;
  }
  return true;
}

// Click-to-walk: queue a shortest path to a clicked open cell.
export function walkTo(run, tx, ty) {
  if (run.finished || !isOpen(run.grid, tx, ty)) return;
  const path = findPath(run.grid, run.player.x, run.player.y, tx, ty);
  run.path = path.slice(1);
}

// Advance timers, smooth movement and wisp patrols by dt seconds.
export function update(run, dt) {
  if (run.started && !run.finished) run.elapsed += dt;
  if (run.flash > 0) run.flash = Math.max(0, run.flash - dt * 1.6);

  // Smooth-glide the drawn position toward the logical cell.
  const speed = 8.5; // cells per second
  const p = run.player;
  const dx = p.x - p.px, dy = p.y - p.py;
  const dist = Math.hypot(dx, dy);
  if (dist > 0.001) {
    const move = Math.min(dist, speed * dt);
    p.px += (dx / dist) * move;
    p.py += (dy / dist) * move;
    reveal(run);
  } else if (run.path.length) {
    const [nx, ny] = run.path[0];
    if (stepPlayer(run, nx - p.x, ny - p.y)) run.path.shift();
    else run.path = [];
  }

  for (const wisp of run.wisps) updateWisp(run, wisp, dt);

  // A wisp's touch sends the cartographer back to the entrance.
  if (!run.finished) {
    for (const wisp of run.wisps) {
      if (Math.hypot(wisp.px - p.px, wisp.py - p.py) < 0.55) {
        p.x = run.start[0]; p.y = run.start[1];
        p.px = p.x; p.py = p.y;
        run.path = [];
        run.elapsed += WISP_PENALTY_SECONDS;
        run.flash = 1;
        say(run, `A marsh wisp caught you! Back to the entrance, +${WISP_PENALTY_SECONDS}s.`, 3.6);
        reveal(run);
        break;
      }
    }
  }
}

function updateWisp(run, wisp, dt) {
  const speed = 2.35; // slower than the cartographer, faster than comfort
  const dx = wisp.x - wisp.px, dy = wisp.y - wisp.py;
  const dist = Math.hypot(dx, dy);
  if (dist > 0.001) {
    const move = Math.min(dist, speed * dt);
    wisp.px += (dx / dist) * move;
    wisp.py += (dy / dist) * move;
    return;
  }
  if (wisp.wait > 0) { wisp.wait -= dt; return; }
  if (!wisp.path.length) {
    // Patrol toward a random open cell a good walk away.
    for (let tries = 0; tries < 24 && !wisp.path.length; tries++) {
      const tx = 1 + Math.floor(run.rng() * (COLS - 2));
      const ty = 1 + Math.floor(run.rng() * (ROWS - 2));
      if (!isOpen(run.grid, tx, ty)) continue;
      const path = findPath(run.grid, wisp.x, wisp.y, tx, ty);
      if (path.length >= 8) wisp.path = path.slice(1);
    }
    if (!wisp.path.length) { wisp.wait = 0.8; return; }
  }
  const [nx, ny] = wisp.path.shift();
  wisp.x = nx; wisp.y = ny;
  if (!wisp.path.length) wisp.wait = 0.4 + run.rng() * 0.9;
}

export function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// Star rating for the finish screen, from time and steps.
export function rating(run) {
  const score = run.finishTime + run.steps * 0.35;
  if (score < 150) return 3;
  if (score < 260) return 2;
  return 1;
}
