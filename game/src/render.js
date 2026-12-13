// Rendering for The Lantern Cartographer: a teal-and-gold hedge labyrinth
// lit by a lantern, with a parchment map panel that inks in as you explore.
// Everything is drawn with canvas paths — no images, no fonts to load.
//
// v2 visual overhaul: the maze is painted once into a cached, fully textured
// base layer (layered foliage hedges, warm stone paths). Each frame a
// darkness mask is laid over it — deep over unexplored cells, thinner over
// the explored "memory" of the maze, punched away entirely by the lantern's
// radial falloff — then warm light, fireflies, a golden ink trail and the
// actors are composited on top. The frame reads at a glance: emerald hedge,
// warm path, gold light.

import { COLS, ROWS } from './maze.js';
import { LANTERN_RADIUS, formatTime, rating } from './world.js';

export const VIEW_W = 1600;
export const VIEW_H = 900;
const CELL = 40;
const MAZE_X = 28;
const MAZE_Y = 30;
const MAZE_W = COLS * CELL;
const MAZE_H = ROWS * CELL;
const PANEL_X = 1224;
const PANEL_W = 348;

const INK = '#123332';
const GOLD = '#f0b84a';
const GOLD_LIGHT = '#ffe08a';
const PARCHMENT = '#f7e7c0';
const PARCHMENT_DARK = '#e6c98d';

function hash(x, y) {
  let h = (x * 374761393 + y * 668265263) ^ 0x5bf03635;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function cellFromPixel(px, py) {
  const x = Math.floor((px - MAZE_X) / CELL);
  const y = Math.floor((py - MAZE_Y) / CELL);
  return [x, y];
}

function cellCenter(x, y) {
  return [MAZE_X + (x + 0.5) * CELL, MAZE_Y + (y + 0.5) * CELL];
}

// A four-point sparkle star.
function sparkle(ctx, cx, cy, r, colour, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.quadraticCurveTo(cx, cy, cx + r, cy);
  ctx.quadraticCurveTo(cx, cy, cx, cy + r);
  ctx.quadraticCurveTo(cx, cy, cx - r, cy);
  ctx.quadraticCurveTo(cx, cy, cx, cy - r);
  ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------- backdrop
function drawBackdrop(ctx, time) {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  g.addColorStop(0, '#04181b');
  g.addColorStop(0.55, '#062226');
  g.addColorStop(1, '#082a2c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Soft aurora washes of teal and gold in the night beyond the hedge.
  for (const [bx, by, br, col] of [
    [240, 120, 420, 'rgba(30, 140, 120, 0.13)'],
    [1380, 780, 460, 'rgba(240, 184, 74, 0.08)'],
    [900, 60, 380, 'rgba(40, 110, 160, 0.10)'],
  ]) {
    const rg = ctx.createRadialGradient(bx, by, 10, bx, by, br);
    rg.addColorStop(0, col);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(bx - br, by - br, br * 2, br * 2);
  }
  // Stars and drifting fireflies.
  for (let i = 0; i < 90; i++) {
    const x = hash(i, 3) * VIEW_W;
    const y = hash(i, 11) * VIEW_H;
    const tw = 0.5 + 0.5 * Math.sin(time * (1 + hash(i, 13) * 2) + i * 1.7);
    ctx.fillStyle = `rgba(255, 240, 200, ${0.05 + tw * 0.16})`;
    ctx.beginPath();
    ctx.arc(x, y, 1 + hash(i, 5) * 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  drawFireflies(ctx, time, VIEW_W / 2, VIEW_H / 2, 780, 46, 7);
}

function drawFireflies(ctx, time, cx, cy, radius, count, seedSalt) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < count; i++) {
    const a = hash(i, seedSalt) * Math.PI * 2 + time * (0.12 + hash(i, seedSalt + 1) * 0.25);
    const r = radius * (0.25 + hash(i, seedSalt + 2) * 0.75);
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a * 1.3 + i) * r * 0.62 + Math.sin(time * 1.6 + i * 2.3) * 9;
    const tw = Math.max(0, Math.sin(time * (1.4 + hash(i, seedSalt + 3) * 2.2) + i * 2.9));
    if (tw <= 0.04) continue;
    const fr = 5 + hash(i, seedSalt + 4) * 9;
    const fg = ctx.createRadialGradient(x, y, 0, x, y, fr);
    fg.addColorStop(0, `rgba(255, 230, 150, ${0.75 * tw})`);
    fg.addColorStop(0.4, `rgba(255, 196, 77, ${0.28 * tw})`);
    fg.addColorStop(1, 'rgba(255, 196, 77, 0)');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.arc(x, y, fr, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(255, 246, 210, ${0.9 * tw})`;
    ctx.beginPath();
    ctx.arc(x, y, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ------------------------------------------------- cached textured maze base
const baseCache = new WeakMap();
let maskCanvas = null;

function mazeBase(run) {
  let base = baseCache.get(run);
  if (base) return base;
  base = document.createElement('canvas');
  base.width = MAZE_W;
  base.height = MAZE_H;
  const ctx = base.getContext('2d');
  // Warm stone paths first.
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (run.grid[y][x] === 0) paintFloor(ctx, x, y);
    }
  }
  // Hedge shadows spilling onto the path below each wall.
  for (let y = 0; y < ROWS - 1; y++) {
    for (let x = 0; x < COLS; x++) {
      if (run.grid[y][x] === 1 && run.grid[y + 1][x] === 0) {
        const px = x * CELL, py = (y + 1) * CELL;
        const sg = ctx.createLinearGradient(0, py, 0, py + 16);
        sg.addColorStop(0, 'rgba(6, 26, 22, 0.55)');
        sg.addColorStop(1, 'rgba(6, 26, 22, 0)');
        ctx.fillStyle = sg;
        ctx.fillRect(px, py, CELL, 16);
      }
    }
  }
  // Then the hedges themselves.
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (run.grid[y][x] === 1) paintHedge(ctx, run, x, y);
    }
  }
  baseCache.set(run, base);
  return base;
}

function paintFloor(ctx, x, y) {
  const px = x * CELL, py = y * CELL;
  const v = hash(x * 3, y * 5);
  // Grout bed, then a slightly inset warm stone slab with per-cell tint.
  ctx.fillStyle = '#3a2f22';
  ctx.fillRect(px, py, CELL, CELL);
  const tones = ['#6b563c', '#715c40', '#655136', '#77613f'];
  ctx.fillStyle = tones[Math.floor(v * tones.length)];
  roundRect(ctx, px + 2, py + 2, CELL - 4, CELL - 4, 6);
  ctx.fill();
  // Slab sheen: light from the upper left, shade to the lower right.
  const sheen = ctx.createLinearGradient(px, py, px + CELL, py + CELL);
  sheen.addColorStop(0, 'rgba(255, 226, 170, 0.20)');
  sheen.addColorStop(0.5, 'rgba(255, 226, 170, 0)');
  sheen.addColorStop(1, 'rgba(20, 12, 4, 0.28)');
  ctx.fillStyle = sheen;
  roundRect(ctx, px + 2, py + 2, CELL - 4, CELL - 4, 6);
  ctx.fill();
  // Pebbles, grit and the odd crack.
  for (let i = 0; i < 5; i++) {
    const sx = px + 6 + hash(x * 9 + i, y * 7) * (CELL - 12);
    const sy = py + 6 + hash(x * 7, y * 9 + i) * (CELL - 12);
    ctx.fillStyle = i % 2 ? 'rgba(255, 232, 190, 0.20)' : 'rgba(30, 20, 10, 0.30)';
    ctx.beginPath();
    ctx.ellipse(sx, sy, 1.6 + hash(i, x + y) * 2.2, 1.2 + hash(i, y) * 1.4, hash(i, x) * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  if (hash(x * 13, y * 11) > 0.82) {
    ctx.strokeStyle = 'rgba(34, 24, 12, 0.5)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    let cxp = px + 6 + hash(x, y) * 12, cyp = py + 5;
    ctx.moveTo(cxp, cyp);
    for (let s = 0; s < 3; s++) {
      cxp += (hash(x + s, y) - 0.3) * 12;
      cyp += 9 + hash(x, y + s) * 5;
      ctx.lineTo(cxp, cyp);
    }
    ctx.stroke();
  }
  // Moss creeping in from the hedge edges.
  if (hash(x * 17, y * 19) > 0.62) {
    ctx.fillStyle = 'rgba(46, 140, 96, 0.35)';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(px + 5 + hash(x + i, y * 3) * (CELL - 10), py + CELL - 5 - hash(x, y + i) * 7,
        2.4 + hash(i, x * y + 1) * 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function paintHedge(ctx, run, x, y) {
  const px = x * CELL, py = y * CELL;
  // Deep body of the hedge.
  const body = ctx.createLinearGradient(px, py, px, py + CELL);
  body.addColorStop(0, '#1d6a54');
  body.addColorStop(0.55, '#155243');
  body.addColorStop(1, '#0d3a2f');
  ctx.fillStyle = body;
  ctx.fillRect(px, py, CELL, CELL);
  // Layered foliage: dark clusters first, then mid, then lit leaf-tips.
  const layers = [
    ['#0f4536', 9, 11],
    ['#1a6a50', 8, 9.5],
    ['#258763', 7, 7.5],
    ['#35b48a', 5, 5],
  ];
  layers.forEach(([colour, count, rBase], li) => {
    ctx.fillStyle = colour;
    for (let i = 0; i < count; i++) {
      const cxp = px + 4 + hash(x * 31 + i * 7 + li * 101, y * 17) * (CELL - 8);
      const cyp = py + 4 + hash(x * 17, y * 31 + i * 7 + li * 57) * (CELL - 8)
        - li * 1.6; // lit tips ride higher
      ctx.beginPath();
      ctx.arc(cxp, cyp, rBase * (0.7 + hash(i, x + y + li) * 0.6), 0, Math.PI * 2);
      ctx.fill();
    }
  });
  // Leaf-tip speckles catching the light.
  for (let i = 0; i < 7; i++) {
    const sx = px + 4 + hash(x * 41 + i, y * 23) * (CELL - 8);
    const sy = py + 3 + hash(x * 23, y * 41 + i) * (CELL - 12);
    ctx.fillStyle = `rgba(150, 240, 190, ${0.35 + hash(i, x) * 0.4})`;
    ctx.beginPath();
    ctx.ellipse(sx, sy, 2.3, 1.4, hash(i, y) * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // Gold berries and pale night-flowers.
  const roll = hash(x * 3 + 1, y * 7 + 2);
  if (roll > 0.90) {
    for (let i = 0; i < 3; i++) {
      const bx = px + CELL / 2 + (hash(x + i, y) - 0.5) * 18;
      const by = py + CELL / 2 + (hash(x, y + i) - 0.5) * 18;
      ctx.fillStyle = '#f0b84a';
      ctx.beginPath(); ctx.arc(bx, by, 3.1, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255, 246, 210, 0.9)';
      ctx.beginPath(); ctx.arc(bx - 1, by - 1, 1.1, 0, Math.PI * 2); ctx.fill();
    }
  } else if (roll < 0.07) {
    const fx = px + 10 + hash(x, y * 3) * (CELL - 20);
    const fy = py + 10 + hash(x * 3, y) * (CELL - 20);
    ctx.fillStyle = 'rgba(255, 214, 232, 0.95)';
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(fx + Math.cos(a) * 3.4, fy + Math.sin(a) * 3.4, 2.8, 1.9, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = GOLD;
    ctx.beginPath(); ctx.arc(fx, fy, 2, 0, Math.PI * 2); ctx.fill();
  }
  // Sunlit rim where the hedge meets open path above; root shade below.
  if (y > 0 && run.grid[y - 1][x] === 0) {
    const rim = ctx.createLinearGradient(0, py, 0, py + 9);
    rim.addColorStop(0, 'rgba(140, 245, 195, 0.55)');
    rim.addColorStop(1, 'rgba(140, 245, 195, 0)');
    ctx.fillStyle = rim;
    ctx.fillRect(px, py, CELL, 9);
  }
  if (y < ROWS - 1 && run.grid[y + 1][x] === 0) {
    const root = ctx.createLinearGradient(0, py + CELL - 10, 0, py + CELL);
    root.addColorStop(0, 'rgba(3, 20, 15, 0)');
    root.addColorStop(1, 'rgba(3, 20, 15, 0.6)');
    ctx.fillStyle = root;
    ctx.fillRect(px, py + CELL - 10, CELL, 10);
  }
}

// ------------------------------------------------------------ maze framing
function drawMazeFrame(ctx) {
  ctx.save();
  ctx.strokeStyle = 'rgba(240, 184, 74, 0.85)';
  ctx.lineWidth = 3;
  roundRect(ctx, MAZE_X - 9, MAZE_Y - 9, MAZE_W + 18, MAZE_H + 18, 14);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(240, 184, 74, 0.35)';
  ctx.lineWidth = 1.4;
  roundRect(ctx, MAZE_X - 15, MAZE_Y - 15, MAZE_W + 30, MAZE_H + 30, 18);
  ctx.stroke();
  // Corner diamonds.
  for (const [cx, cy] of [
    [MAZE_X - 9, MAZE_Y - 9], [MAZE_X + MAZE_W + 9, MAZE_Y - 9],
    [MAZE_X - 9, MAZE_Y + MAZE_H + 9], [MAZE_X + MAZE_W + 9, MAZE_Y + MAZE_H + 9],
  ]) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = GOLD;
    ctx.fillRect(-6, -6, 12, 12);
    ctx.fillStyle = '#123332';
    ctx.fillRect(-2.6, -2.6, 5.2, 5.2);
    ctx.restore();
  }
  ctx.restore();
}

// Darkness mask: deep over the unknown, thinner over explored memory,
// punched away by the lantern. Drawn in maze-local coordinates.
function darknessMask(run, time, mode) {
  if (!maskCanvas) {
    maskCanvas = document.createElement('canvas');
    maskCanvas.width = MAZE_W;
    maskCanvas.height = MAZE_H;
  }
  const ctx = maskCanvas.getContext('2d');
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, MAZE_W, MAZE_H);
  const deep = mode === 'title' ? 0.34 : 0.60;
  ctx.fillStyle = `rgba(2, 14, 17, ${deep})`;
  ctx.fillRect(0, 0, MAZE_W, MAZE_H);
  ctx.globalCompositeOperation = 'destination-out';
  if (mode !== 'title') {
    // Explored cells stay dimly visible: the memory of the maze.
    ctx.fillStyle = 'rgba(0,0,0,0.58)';
    for (const idx of run.explored) {
      const x = idx % COLS, y = Math.floor(idx / COLS);
      ctx.fillRect(x * CELL - 1, y * CELL - 1, CELL + 2, CELL + 2);
    }
    // The lantern punches a soft hole of full light.
    const p = run.player;
    const cx = (p.px + 0.5) * CELL, cy = (p.py + 0.5) * CELL;
    const flicker = 1 + Math.sin(time * 11) * 0.025 + Math.sin(time * 23 + 1.7) * 0.015;
    const r = (LANTERN_RADIUS + 2.1) * CELL * flicker;
    const hole = ctx.createRadialGradient(cx, cy, CELL * 0.4, cx, cy, r);
    hole.addColorStop(0, 'rgba(0,0,0,1)');
    hole.addColorStop(0.45, 'rgba(0,0,0,0.92)');
    hole.addColorStop(0.75, 'rgba(0,0,0,0.45)');
    hole.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = hole;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  } else {
    // Title: a broad pool of light behind the lettering.
    const hole = ctx.createRadialGradient(MAZE_W / 2, MAZE_H * 0.42, 60, MAZE_W / 2, MAZE_H * 0.42, 640);
    hole.addColorStop(0, 'rgba(0,0,0,0.75)');
    hole.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = hole;
    ctx.fillRect(0, 0, MAZE_W, MAZE_H);
  }
  ctx.globalCompositeOperation = 'source-over';
  return maskCanvas;
}

function drawTrail(ctx, run) {
  const trail = run.trail;
  if (!trail || trail.length < 2) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const n = trail.length;
  for (let i = 1; i < n; i++) {
    const age = i / n; // oldest faint, freshest bright
    const [x0, y0] = cellCenter(trail[i - 1][0], trail[i - 1][1]);
    const [x1, y1] = cellCenter(trail[i][0], trail[i][1]);
    if (Math.abs(x1 - x0) + Math.abs(y1 - y0) > CELL * 1.6) continue; // wisp teleport
    ctx.strokeStyle = `rgba(255, 205, 92, ${0.10 + age * 0.5})`;
    ctx.lineWidth = 3 + age * 4;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }
  ctx.restore();
}

function drawMaze(ctx, run, time, mode) {
  ctx.drawImage(mazeBase(run), MAZE_X, MAZE_Y);
  ctx.drawImage(darknessMask(run, time, mode), MAZE_X, MAZE_Y);
  if (mode !== 'title') drawTrail(ctx, run);
  drawGate(ctx, run, time);
  for (const key of run.keys) if (!key.taken) drawKey(ctx, key.x, key.y, time, run);
  for (const wisp of run.wisps) drawWisp(ctx, wisp, time);
  drawPlayer(ctx, run, time);
  if (mode !== 'title') drawLanternGlow(ctx, run, time);
  drawMazeFrame(ctx);
}

// ------------------------------------------------------------------- gate
function drawGate(ctx, run, time) {
  const [cx, cy] = cellCenter(run.exit[0], run.exit[1]);
  const pulse = 0.78 + Math.sin(time * 2.4) * 0.22;
  ctx.save();
  // Rotating rays behind the gate.
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 6; i++) {
    const a = time * 0.35 + (i / 6) * Math.PI * 2;
    const len = 120 + Math.sin(time * 2 + i) * 22;
    const rg = ctx.createLinearGradient(cx, cy, cx + Math.cos(a) * len, cy + Math.sin(a) * len);
    rg.addColorStop(0, `rgba(255, 217, 122, ${0.20 * pulse})`);
    rg.addColorStop(1, 'rgba(255, 217, 122, 0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a - 0.09) * len, cy + Math.sin(a - 0.09) * len);
    ctx.lineTo(cx + Math.cos(a + 0.09) * len, cy + Math.sin(a + 0.09) * len);
    ctx.closePath();
    ctx.fill();
  }
  // Beacon shaft: layered, visible through the dark from anywhere.
  for (const [half, alpha] of [[52, 0.13], [34, 0.22], [18, 0.34]]) {
    const shaft = ctx.createLinearGradient(cx, cy - 430, cx, cy);
    shaft.addColorStop(0, 'rgba(255, 217, 122, 0)');
    shaft.addColorStop(1, `rgba(255, 224, 140, ${alpha * pulse})`);
    ctx.fillStyle = shaft;
    ctx.beginPath();
    ctx.moveTo(cx - half, cy + 6);
    ctx.lineTo(cx - half * 0.22, cy - 430);
    ctx.lineTo(cx + half * 0.22, cy - 430);
    ctx.lineTo(cx + half, cy + 6);
    ctx.closePath();
    ctx.fill();
  }
  // Halo and rising motes.
  const halo = ctx.createRadialGradient(cx, cy, 2, cx, cy, 96);
  halo.addColorStop(0, `rgba(255, 234, 160, ${0.9 * pulse})`);
  halo.addColorStop(0.45, `rgba(255, 205, 92, ${0.38 * pulse})`);
  halo.addColorStop(1, 'rgba(255, 205, 92, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, 96, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 16; i++) {
    const rise = ((time * (26 + hash(i, 4) * 30) + hash(i, 8) * 300) % 300);
    const mx = cx + (hash(i, 12) - 0.5) * 56 * (1 - rise / 380);
    const my = cy - rise;
    ctx.fillStyle = `rgba(255, 236, 175, ${0.85 * (1 - rise / 300)})`;
    ctx.beginPath();
    ctx.arc(mx, my, 1.8 + hash(i, 16) * 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Stone arch with gold trim.
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + 20, 30, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  const stone = ctx.createLinearGradient(cx - 24, cy - 34, cx + 24, cy + 20);
  stone.addColorStop(0, '#5d7268');
  stone.addColorStop(0.5, '#42564c');
  stone.addColorStop(1, '#2c3d35');
  ctx.fillStyle = stone;
  roundRect(ctx, cx - 24, cy - 20, 11, 40, 3);
  ctx.fill();
  roundRect(ctx, cx + 13, cy - 20, 11, 40, 3);
  ctx.fill();
  ctx.strokeStyle = stone;
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.arc(cx, cy - 18, 19, Math.PI, 0);
  ctx.stroke();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy - 18, 25, Math.PI, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy - 18, 13, Math.PI, 0);
  ctx.stroke();
  // Keystone gem.
  sparkle(ctx, cx, cy - 43, 8 + Math.sin(time * 3) * 1.6, GOLD_LIGHT, 0.95);
  if (!run.gateOpen) {
    ctx.strokeStyle = 'rgba(255, 224, 140, 0.95)';
    ctx.lineWidth = 3.4;
    for (const off of [-9, 0, 9]) {
      ctx.beginPath();
      ctx.moveTo(cx + off, cy - 30);
      ctx.lineTo(cx + off, cy + 19);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255, 224, 140, 0.8)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(cx - 13, cy - 4);
    ctx.lineTo(cx + 13, cy - 4);
    ctx.stroke();
    drawKeyShape(ctx, cx - 2, cy - 4, 0.66, '#8a5c10');
  } else {
    const core = ctx.createRadialGradient(cx, cy - 6, 1, cx, cy - 6, 26);
    core.addColorStop(0, 'rgba(255, 250, 225, 1)');
    core.addColorStop(0.5, 'rgba(255, 224, 140, 0.85)');
    core.addColorStop(1, 'rgba(255, 205, 92, 0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(cx, cy - 6, 26 + Math.sin(time * 5) * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // EXIT pill label.
  ctx.fillStyle = 'rgba(10, 34, 32, 0.88)';
  roundRect(ctx, cx - 30, cy + 24, 60, 24, 12);
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 1.8;
  roundRect(ctx, cx - 30, cy + 24, 60, 24, 12);
  ctx.stroke();
  ctx.fillStyle = GOLD_LIGHT;
  ctx.font = 'bold 16px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('EXIT', cx, cy + 41);
}

function drawKeyShape(ctx, cx, cy, scale, colour) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.strokeStyle = colour;
  ctx.lineWidth = 5.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(-9, 0, 8.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-1, 0);
  ctx.lineTo(21, 0);
  ctx.moveTo(14, 0);
  ctx.lineTo(14, 9);
  ctx.moveTo(21, 0);
  ctx.lineTo(21, 11);
  ctx.stroke();
  ctx.restore();
}

function drawKey(ctx, x, y, time, run) {
  const [cx, cy] = cellCenter(x, y);
  const explored = run.explored.has(y * COLS + x);
  const d = Math.hypot(x - run.player.px, y - run.player.py);
  if (!explored && d > LANTERN_RADIUS) return;
  const bob = Math.sin(time * 3 + x * 1.3) * 3.5;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const halo = ctx.createRadialGradient(cx, cy + bob, 2, cx, cy + bob, 40);
  halo.addColorStop(0, 'rgba(255, 224, 140, 0.85)');
  halo.addColorStop(0.5, 'rgba(255, 196, 77, 0.32)');
  halo.addColorStop(1, 'rgba(255, 196, 77, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy + bob, 40, 0, Math.PI * 2);
  ctx.fill();
  // Pulsing ring on the stone beneath.
  const ringR = 13 + ((time * 14 + x * 7) % 12);
  ctx.strokeStyle = `rgba(255, 217, 122, ${0.55 * (1 - (ringR - 13) / 12)})`;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 15, ringR, ringR * 0.36, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  drawKeyShape(ctx, cx - 3, cy + bob, 1.12, '#c98d1c');
  drawKeyShape(ctx, cx - 4, cy + bob - 1.4, 1.12, GOLD_LIGHT);
  // Orbiting sparkles.
  for (let i = 0; i < 4; i++) {
    const a = time * 2.2 + (i / 4) * Math.PI * 2 + x;
    sparkle(ctx, cx + Math.cos(a) * 24, cy + bob + Math.sin(a) * 13,
      4.6 + Math.sin(time * 5 + i * 2) * 1.6, '#fff3c4', 0.9);
  }
}

// ------------------------------------------------------------------- wisp
function drawWisp(ctx, wisp, time) {
  const [cx, cy] = cellCenter(wisp.px, wisp.py);
  const bob = Math.sin(time * 4 + wisp.px * 2) * 4;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  // Trailing ghost wisps.
  for (let i = 1; i <= 4; i++) {
    const tx = cx - Math.sin(time * 2.6 + i * 0.9 + wisp.py) * i * 7;
    const ty = cy + bob + i * 8 + Math.sin(time * 5 + i) * 2;
    const tg = ctx.createRadialGradient(tx, ty, 1, tx, ty, 20 - i * 3);
    tg.addColorStop(0, `rgba(120, 225, 255, ${0.30 - i * 0.06})`);
    tg.addColorStop(1, 'rgba(120, 225, 255, 0)');
    ctx.fillStyle = tg;
    ctx.beginPath();
    ctx.arc(tx, ty, 20 - i * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  const halo = ctx.createRadialGradient(cx, cy + bob, 2, cx, cy + bob, 54);
  halo.addColorStop(0, 'rgba(170, 245, 255, 0.95)');
  halo.addColorStop(0.4, 'rgba(90, 200, 255, 0.42)');
  halo.addColorStop(1, 'rgba(90, 200, 255, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy + bob, 54, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // Flame body: layered teardrops.
  const body = ctx.createRadialGradient(cx - 3, cy + bob - 7, 2, cx, cy + bob, 20);
  body.addColorStop(0, '#ffffff');
  body.addColorStop(0.55, '#c9f2ff');
  body.addColorStop(1, 'rgba(110, 210, 255, 0.85)');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(cx, cy + bob - 19);
  ctx.quadraticCurveTo(cx + 13, cy + bob - 4, cx + 10, cy + bob + 8);
  ctx.quadraticCurveTo(cx + 6, cy + bob + 20 + Math.sin(time * 9 + wisp.px) * 3.4, cx, cy + bob + 15);
  ctx.quadraticCurveTo(cx - 6, cy + bob + 20 + Math.cos(time * 8 + wisp.py) * 3.4, cx - 10, cy + bob + 8);
  ctx.quadraticCurveTo(cx - 13, cy + bob - 4, cx, cy + bob - 19);
  ctx.fill();
  // Face.
  ctx.fillStyle = '#0b2b3a';
  ctx.beginPath();
  ctx.arc(cx - 4.2, cy + bob - 3, 2.3, 0, Math.PI * 2);
  ctx.arc(cx + 4.2, cy + bob - 3, 2.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx, cy + bob + 3.4, 2.2, 2.9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 170, 190, 0.55)';
  ctx.beginPath();
  ctx.ellipse(cx - 7.6, cy + bob + 1.6, 3, 2, 0, 0, Math.PI * 2);
  ctx.ellipse(cx + 7.6, cy + bob + 1.6, 3, 2, 0, 0, Math.PI * 2);
  ctx.fill();
  sparkle(ctx, cx + 15, cy + bob - 13, 5 + Math.sin(time * 6 + wisp.px) * 1.6, '#dff7ff', 0.9);
}

// ----------------------------------------------------------------- player
function drawPlayer(ctx, run, time) {
  const p = run.player;
  const [cx, cy] = cellCenter(p.px, p.py);
  const bob = Math.abs(Math.sin(time * 9)) * 2.6;
  const f = p.facing;
  // Soft shadow and warm light pool.
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + 21, 19, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const pool = ctx.createRadialGradient(cx, cy + 14, 2, cx, cy + 14, 58);
  pool.addColorStop(0, 'rgba(255, 205, 92, 0.34)');
  pool.addColorStop(1, 'rgba(255, 205, 92, 0)');
  ctx.fillStyle = pool;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 14, 58, 26, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Cloak: rust-red bell with gold hem and a teal scarf.
  const cloak = ctx.createLinearGradient(cx - 16, cy - 16, cx + 16, cy + 22);
  cloak.addColorStop(0, '#b5503c');
  cloak.addColorStop(0.55, '#93392a');
  cloak.addColorStop(1, '#6e2a1e');
  ctx.fillStyle = cloak;
  ctx.beginPath();
  ctx.moveTo(cx - 16, cy + 21 - bob);
  ctx.quadraticCurveTo(cx - 19, cy - 6 - bob, cx - 7, cy - 15 - bob);
  ctx.lineTo(cx + 7, cy - 15 - bob);
  ctx.quadraticCurveTo(cx + 19, cy - 6 - bob, cx + 16, cy + 21 - bob);
  ctx.quadraticCurveTo(cx + 8, cy + 16 - bob, cx, cy + 21 - bob);
  ctx.quadraticCurveTo(cx - 8, cy + 16 - bob, cx - 16, cy + 21 - bob);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 224, 140, 0.85)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(cx - 15, cy + 17 - bob);
  ctx.quadraticCurveTo(cx, cy + 22 - bob, cx + 15, cy + 17 - bob);
  ctx.stroke();
  // Satchel with a rolled chart.
  ctx.fillStyle = '#7a5210';
  roundRect(ctx, cx - f * 15 - 6, cy + 2 - bob, 12, 11, 3);
  ctx.fill();
  ctx.fillStyle = PARCHMENT;
  ctx.save();
  ctx.translate(cx - f * 15, cy - 2 - bob);
  ctx.rotate(f * 0.5);
  roundRect(ctx, -3, -11, 6, 13, 3);
  ctx.fill();
  ctx.restore();
  // Hood, face, blush.
  const hood = ctx.createRadialGradient(cx - 4, cy - 24 - bob, 3, cx, cy - 17 - bob, 17);
  hood.addColorStop(0, '#a8493a');
  hood.addColorStop(1, '#5f2418');
  ctx.fillStyle = hood;
  ctx.beginPath();
  ctx.arc(cx, cy - 17 - bob, 14.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f6cd9f';
  ctx.beginPath();
  ctx.arc(cx + f * 2.2, cy - 15 - bob, 9.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#33231a';
  ctx.beginPath();
  ctx.arc(cx + f * 4.6 - 3.4, cy - 16.4 - bob, 1.7, 0, Math.PI * 2);
  ctx.arc(cx + f * 4.6 + 3.4, cy - 16.4 - bob, 1.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.arc(cx + f * 4.6 - 2.8, cy - 17.1 - bob, 0.6, 0, Math.PI * 2);
  ctx.arc(cx + f * 4.6 + 4, cy - 17.1 - bob, 0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#8a4b32';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx + f * 4.6, cy - 12.6 - bob, 3, 0.25, Math.PI - 0.25);
  ctx.stroke();
  ctx.fillStyle = 'rgba(240, 140, 120, 0.55)';
  ctx.beginPath();
  ctx.ellipse(cx + f * 4.6 - 6.4, cy - 12.8 - bob, 2.9, 1.9, 0, 0, Math.PI * 2);
  ctx.ellipse(cx + f * 4.6 + 6.4, cy - 12.8 - bob, 2.9, 1.9, 0, 0, Math.PI * 2);
  ctx.fill();
  // Scarf.
  ctx.fillStyle = '#1e7a6c';
  roundRect(ctx, cx - 10, cy - 8 - bob, 20, 7, 3.5);
  ctx.fill();
  ctx.fillStyle = '#35b48a';
  roundRect(ctx, cx - f * 12 - 3, cy - 4 - bob, 7, 13 + Math.sin(time * 7) * 1.6, 3);
  ctx.fill();
  // Lantern held out front, swinging gently.
  const swing = Math.sin(time * 5.2) * 0.14;
  const lx = cx + f * 24 + Math.sin(swing) * 6;
  const ly = cy + 6 - bob + Math.cos(swing) * 3;
  ctx.strokeStyle = '#4a3410';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx + f * 11, cy - 3 - bob);
  ctx.quadraticCurveTo(cx + f * 19, cy - 6 - bob, lx, ly - 13);
  ctx.stroke();
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const lampGlow = ctx.createRadialGradient(lx, ly, 1, lx, ly, 44);
  lampGlow.addColorStop(0, 'rgba(255, 240, 190, 0.95)');
  lampGlow.addColorStop(0.4, 'rgba(255, 196, 77, 0.45)');
  lampGlow.addColorStop(1, 'rgba(255, 170, 60, 0)');
  ctx.fillStyle = lampGlow;
  ctx.beginPath();
  ctx.arc(lx, ly, 44, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#3a2a10';
  roundRect(ctx, lx - 8, ly - 12, 16, 23, 4);
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 1.8;
  roundRect(ctx, lx - 8, ly - 12, 16, 23, 4);
  ctx.stroke();
  const flame = ctx.createRadialGradient(lx, ly - 1, 1, lx, ly - 1, 11);
  flame.addColorStop(0, '#fff8dc');
  flame.addColorStop(0.5, '#ffc44d');
  flame.addColorStop(1, 'rgba(255, 140, 40, 0.15)');
  ctx.fillStyle = flame;
  ctx.beginPath();
  ctx.ellipse(lx, ly - 1, 5.6, 8.6 + Math.sin(time * 13) * 1.1, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawLanternGlow(ctx, run, time) {
  const [cx, cy] = cellCenter(run.player.px, run.player.py);
  const flicker = 0.94 + Math.sin(time * 11) * 0.04 + Math.sin(time * 23 + 1.7) * 0.025;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const r = (LANTERN_RADIUS + 2.6) * CELL;
  const glow = ctx.createRadialGradient(cx, cy, 8, cx, cy, r);
  glow.addColorStop(0, `rgba(255, 214, 120, ${0.34 * flicker})`);
  glow.addColorStop(0.42, `rgba(255, 186, 84, ${0.16 * flicker})`);
  glow.addColorStop(0.75, `rgba(255, 164, 64, ${0.05 * flicker})`);
  glow.addColorStop(1, 'rgba(255, 164, 64, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  ctx.restore();
  drawFireflies(ctx, time, cx, cy, 190, 30, 21);
  if (run.flash > 0) {
    ctx.fillStyle = `rgba(190, 40, 40, ${0.26 * run.flash})`;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
}

// ------------------------------------------------------------------ panel
function drawPanel(ctx, run, time) {
  const x = PANEL_X, w = PANEL_W;
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  roundRect(ctx, x + 7, 38, w, VIEW_H - 60, 18);
  ctx.fill();
  const g = ctx.createLinearGradient(x, 30, x + w, VIEW_H - 30);
  g.addColorStop(0, '#f9ecc8');
  g.addColorStop(0.5, PARCHMENT);
  g.addColorStop(1, PARCHMENT_DARK);
  ctx.fillStyle = g;
  roundRect(ctx, x, 30, w, VIEW_H - 60, 18);
  ctx.fill();
  // Parchment grain, stains and burnt-dark edges, clipped to the sheet.
  ctx.save();
  roundRect(ctx, x, 30, w, VIEW_H - 60, 18);
  ctx.clip();
  for (let i = 0; i < 260; i++) {
    const sx = x + hash(i, 31) * w;
    const sy = 30 + hash(i, 37) * (VIEW_H - 60);
    ctx.fillStyle = i % 3
      ? `rgba(150, 112, 52, ${0.05 + hash(i, 41) * 0.10})`
      : `rgba(255, 252, 238, ${0.10 + hash(i, 43) * 0.14})`;
    ctx.beginPath();
    ctx.ellipse(sx, sy, 1 + hash(i, 47) * 2.6, 0.8 + hash(i, 53) * 1.6, hash(i, 59) * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 5; i++) {
    const sx = x + hash(i, 61) * w, sy = 80 + hash(i, 67) * (VIEW_H - 180);
    const stain = ctx.createRadialGradient(sx, sy, 2, sx, sy, 44 + hash(i, 71) * 50);
    stain.addColorStop(0, 'rgba(166, 118, 48, 0.13)');
    stain.addColorStop(1, 'rgba(166, 118, 48, 0)');
    ctx.fillStyle = stain;
    ctx.fillRect(sx - 100, sy - 100, 200, 200);
  }
  const edge = ctx.createRadialGradient(x + w / 2, VIEW_H / 2, w * 0.42, x + w / 2, VIEW_H / 2, w * 1.05);
  edge.addColorStop(0, 'rgba(120, 80, 28, 0)');
  edge.addColorStop(1, 'rgba(120, 80, 28, 0.30)');
  ctx.fillStyle = edge;
  ctx.fillRect(x, 30, w, VIEW_H - 60);
  ctx.restore();
  // Double-ruled border with corner flourishes.
  ctx.strokeStyle = '#a97f3d';
  ctx.lineWidth = 3;
  roundRect(ctx, x + 9, 39, w - 18, VIEW_H - 78, 13);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(169, 127, 61, 0.55)';
  ctx.lineWidth = 1.3;
  roundRect(ctx, x + 15, 45, w - 30, VIEW_H - 90, 10);
  ctx.stroke();
  for (const [fx, fy, sx, sy] of [
    [x + 22, 52, 1, 1], [x + w - 22, 52, -1, 1],
    [x + 22, VIEW_H - 52, 1, -1], [x + w - 22, VIEW_H - 52, -1, -1],
  ]) {
    ctx.strokeStyle = '#a97f3d';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(fx + sx * 7, fy + sy * 7, 7, 0, Math.PI * 1.5);
    ctx.stroke();
    ctx.fillStyle = '#a97f3d';
    ctx.beginPath();
    ctx.arc(fx, fy, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }

  drawCompass(ctx, x + 42, 84, 20);
  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  ctx.font = 'bold 25px Georgia, serif';
  ctx.fillText("CARTOGRAPHER'S", x + w / 2 + 20, 78);
  ctx.fillText('MAP', x + w / 2 + 20, 106);
  ctx.font = 'italic 15.5px Georgia, serif';
  ctx.fillStyle = '#5a4a26';
  ctx.fillText('inked by lantern light, cell by cell', x + w / 2, 128);

  drawMinimap(ctx, run, time, x + 24, 140, w - 48);
  drawMapLegend(ctx, x + 24, 382, w - 48);
  drawHud(ctx, run, x + 24, 448, w - 48);

  ctx.fillStyle = '#5a4a26';
  ctx.font = 'bold 16px Georgia, serif';
  const exploredPct = Math.round((run.explored.size / (COLS * ROWS)) * 100);
  ctx.fillText(`Maze charted: ${exploredPct}%`, x + w / 2, 736);
  // Charted progress bar, inked gold.
  const barX = x + 44, barW = w - 88;
  ctx.fillStyle = 'rgba(122, 86, 32, 0.25)';
  roundRect(ctx, barX, 746, barW, 11, 5.5);
  ctx.fill();
  const fillW = Math.max(11, (barW * exploredPct) / 100);
  const barGrad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
  barGrad.addColorStop(0, '#c98d1c');
  barGrad.addColorStop(1, GOLD_LIGHT);
  ctx.fillStyle = barGrad;
  roundRect(ctx, barX, 746, fillW, 11, 5.5);
  ctx.fill();
  sparkle(ctx, barX + fillW, 751.5, 8, '#fff3c4', 0.95);
  ctx.fillStyle = '#5a4a26';
  ctx.font = '14.5px Georgia, serif';
  wrapText(ctx, run.message, x + w / 2 + 14, 784, w - 110, 20, 2);
  drawWaxSeal(ctx, x + 48, 818);
  ctx.fillStyle = '#7a6435';
  ctx.font = '13.5px Georgia, serif';
  ctx.fillText('Arrows / WASD to walk · click a corridor', x + w / 2 + 22, 826);
  ctx.fillText('to stroll · R new maze · wisps cost +10s', x + w / 2 + 22, 848);
}

function drawCompass(ctx, cx, cy, r) {
  ctx.save();
  ctx.strokeStyle = 'rgba(122, 86, 32, 0.8)';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2); ctx.stroke();
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 - Math.PI / 2;
    ctx.fillStyle = i === 0 ? '#a83a2a' : '#7a5620';
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.95, cy + Math.sin(a) * r * 0.95);
    ctx.lineTo(cx + Math.cos(a + 0.32) * r * 0.3, cy + Math.sin(a + 0.32) * r * 0.3);
    ctx.lineTo(cx + Math.cos(a - 0.32) * r * 0.3, cy + Math.sin(a - 0.32) * r * 0.3);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = '#7a5620';
  ctx.font = 'bold 11px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('N', cx, cy - r - 4);
  ctx.restore();
}

function drawWaxSeal(ctx, cx, cy) {
  ctx.save();
  // Ribbon tails.
  ctx.fillStyle = '#8c2f22';
  ctx.beginPath();
  ctx.moveTo(cx - 12, cy + 12);
  ctx.lineTo(cx - 20, cy + 38);
  ctx.lineTo(cx - 8, cy + 32);
  ctx.lineTo(cx - 2, cy + 40);
  ctx.lineTo(cx + 2, cy + 14);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx + 12, cy + 12);
  ctx.lineTo(cx + 20, cy + 38);
  ctx.lineTo(cx + 8, cy + 32);
  ctx.lineTo(cx + 2, cy + 40);
  ctx.lineTo(cx - 2, cy + 14);
  ctx.closePath();
  ctx.fill();
  const wax = ctx.createRadialGradient(cx - 7, cy - 8, 3, cx, cy, 25);
  wax.addColorStop(0, '#c2503c');
  wax.addColorStop(0.6, '#a83a2a');
  wax.addColorStop(1, '#7c281a');
  ctx.fillStyle = wax;
  ctx.beginPath();
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const rr = 23 + Math.sin(a * 5 + 1.3) * 2.2;
    const px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 205, 170, 0.55)';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(cx, cy, 16.5, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#f3d9b0';
  ctx.font = '19px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('★', cx, cy + 7);
  ctx.restore();
}

// Parchment legend under the minimap: exit star, brass key, you, your path.
function drawMapLegend(ctx, x, y, w) {
  ctx.save();
  ctx.strokeStyle = 'rgba(169, 127, 61, 0.6)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(x + 8, y - 8);
  ctx.lineTo(x + w - 8, y - 8);
  ctx.stroke();
  const items = [
    ['star', 'beacon exit'],
    ['key', 'brass key'],
    ['you', 'you'],
    ['path', 'your path'],
  ];
  ctx.font = '13.5px Georgia, serif';
  ctx.fillStyle = '#5a4a26';
  ctx.textAlign = 'left';
  items.forEach(([kind, label], i) => {
    const ix = x + 14 + (i % 2) * (w / 2);
    const iy = y + 14 + Math.floor(i / 2) * 26;
    if (kind === 'star') {
      ctx.fillStyle = '#c47f12';
      ctx.font = 'bold 19px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('★', ix + 10, iy + 6);
    } else if (kind === 'key') {
      drawKeyShape(ctx, ix + 8, iy, 0.52, '#b57e14');
    } else if (kind === 'you') {
      ctx.fillStyle = '#a83a2a';
      ctx.strokeStyle = '#fff7e0';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(ix + 10, iy, 5.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.strokeStyle = 'rgba(201, 141, 28, 0.9)';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ix, iy + 3);
      ctx.lineTo(ix + 10, iy - 4);
      ctx.lineTo(ix + 20, iy + 3);
      ctx.stroke();
    }
    ctx.fillStyle = '#5a4a26';
    ctx.font = '13.5px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText(label, ix + 28, iy + 5);
  });
  ctx.restore();
}

function drawMinimap(ctx, run, time, x, y, w) {
  const cell = w / COLS;
  const h = cell * ROWS;
  ctx.fillStyle = '#e9d6a9';
  roundRect(ctx, x - 6, y - 6, w + 12, h + 12, 10);
  ctx.fill();
  ctx.strokeStyle = '#a97f3d';
  ctx.lineWidth = 2;
  roundRect(ctx, x - 6, y - 6, w + 12, h + 12, 10);
  ctx.stroke();
  for (let cy = 0; cy < ROWS; cy++) {
    for (let cx = 0; cx < COLS; cx++) {
      if (!run.explored.has(cy * COLS + cx)) continue;
      ctx.fillStyle = run.grid[cy][cx] === 1 ? '#175c50' : '#fdf3d8';
      ctx.fillRect(x + cx * cell, y + cy * cell, cell + 0.6, cell + 0.6);
    }
  }
  // Golden ink trail on the parchment.
  if (run.trail && run.trail.length > 1) {
    ctx.strokeStyle = 'rgba(201, 141, 28, 0.85)';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    let pen = false;
    for (let i = 0; i < run.trail.length; i++) {
      const [tx, ty] = run.trail[i];
      const mx = x + (tx + 0.5) * cell, my = y + (ty + 0.5) * cell;
      if (i > 0 && Math.abs(tx - run.trail[i - 1][0]) + Math.abs(ty - run.trail[i - 1][1]) > 1) pen = false;
      if (!pen) { ctx.moveTo(mx, my); pen = true; } else ctx.lineTo(mx, my);
    }
    ctx.stroke();
  }
  const mark = (mx, my, draw) => {
    if (run.explored.has(my * COLS + mx)) draw(x + (mx + 0.5) * cell, y + (my + 0.5) * cell);
  };
  mark(run.exit[0], run.exit[1], (mx, my) => {
    sparkle(ctx, mx, my, cell * 1.15, '#c47f12', 0.95);
    ctx.fillStyle = '#c47f12';
    ctx.font = `bold ${cell * 1.7}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.fillText('★', mx, my + cell * 0.62);
  });
  for (const key of run.keys) {
    if (key.taken) continue;
    mark(key.x, key.y, (mx, my) => drawKeyShape(ctx, mx, my, 0.36, '#b57e14'));
  }
  const px = x + (run.player.px + 0.5) * cell;
  const py = y + (run.player.py + 0.5) * cell;
  ctx.strokeStyle = `rgba(168, 58, 42, ${0.55 + Math.sin(time * 5) * 0.3})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(px, py, 8.5 + Math.sin(time * 5) * 1.6, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#a83a2a';
  ctx.strokeStyle = '#fff7e0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(px, py, 5.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

function drawHud(ctx, run, x, y, w) {
  const boxW = (w - 16) / 2;
  hudBox(ctx, x, y, boxW, 'TIME', formatTime(run.elapsed));
  hudBox(ctx, x + boxW + 16, y, boxW, 'STEPS', String(run.steps));
  const ky = y + 126;
  ctx.fillStyle = INK;
  ctx.font = 'bold 17px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('✦  BRASS KEYS  ✦', x + w / 2, ky);
  for (let i = 0; i < 3; i++) {
    const kx = x + w / 2 + (i - 1) * 78;
    const held = i < run.keysHeld;
    if (held) {
      const halo = ctx.createRadialGradient(kx, ky + 44, 2, kx, ky + 44, 40);
      halo.addColorStop(0, 'rgba(255, 217, 122, 0.75)');
      halo.addColorStop(1, 'rgba(255, 217, 122, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(kx, ky + 44, 40, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = held ? 'rgba(240, 184, 74, 0.42)' : 'rgba(90, 74, 38, 0.14)';
    ctx.beginPath();
    ctx.arc(kx, ky + 44, 29, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = held ? '#b57e14' : 'rgba(122, 100, 53, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(kx, ky + 44, 29, 0, Math.PI * 2);
    ctx.stroke();
    drawKeyShape(ctx, kx - 4, ky + 44, 1.02, held ? '#a8740e' : 'rgba(90,74,38,0.4)');
    if (held) sparkle(ctx, kx + 20, ky + 24, 6, '#fff3c4', 0.95);
  }
  ctx.fillStyle = run.gateOpen ? '#1e7a4c' : '#5a4a26';
  ctx.font = 'bold 19px Georgia, serif';
  ctx.fillText(run.gateOpen ? '★ GATE OPEN — RUN! ★' : 'the beacon gate is locked', x + w / 2, ky + 108);
}

function hudBox(ctx, x, y, w, label, value) {
  const g = ctx.createLinearGradient(x, y, x, y + 96);
  g.addColorStop(0, '#1a4442');
  g.addColorStop(1, '#0e2c2b');
  ctx.fillStyle = g;
  roundRect(ctx, x, y, w, 96, 13);
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2.2;
  roundRect(ctx, x, y, w, 96, 13);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 224, 140, 0.4)';
  ctx.lineWidth = 1.2;
  roundRect(ctx, x + 4, y + 4, w - 8, 88, 10);
  ctx.stroke();
  ctx.fillStyle = GOLD_LIGHT;
  ctx.textAlign = 'center';
  ctx.font = 'bold 16px Georgia, serif';
  ctx.fillText(label.split('').join('  '), x + w / 2, y + 29);
  ctx.fillStyle = '#fff7e0';
  ctx.font = 'bold 47px Georgia, serif';
  ctx.shadowColor = 'rgba(255, 205, 92, 0.55)';
  ctx.shadowBlur = 12;
  ctx.fillText(value, x + w / 2, y + 78);
  ctx.shadowBlur = 0;
}

function wrapText(ctx, text, cx, y, maxWidth, lineHeight, maxLines) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else line = trial;
  }
  if (line) lines.push(line);
  lines.slice(0, maxLines).forEach((l, i) => ctx.fillText(l, cx, y + i * lineHeight));
}

// ------------------------------------------------------------------ title
function drawTitle(ctx, run, time) {
  drawMaze(ctx, run, time, 'title');
  // God rays fanning from above the title.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const ox = VIEW_W / 2, oy = -140;
  for (let i = 0; i < 7; i++) {
    const a = Math.PI / 2 + (i - 3) * 0.21 + Math.sin(time * 0.4 + i) * 0.03;
    const len = 980;
    const rg = ctx.createLinearGradient(ox, oy, ox + Math.cos(a) * len, oy + Math.sin(a) * len);
    rg.addColorStop(0, 'rgba(255, 224, 140, 0.16)');
    rg.addColorStop(1, 'rgba(255, 224, 140, 0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(ox + Math.cos(a - 0.055) * len, oy + Math.sin(a - 0.055) * len);
    ctx.lineTo(ox + Math.cos(a + 0.055) * len, oy + Math.sin(a + 0.055) * len);
    ctx.closePath();
    ctx.fill();
  }
  const halo = ctx.createRadialGradient(ox, 330, 40, ox, 330, 560);
  halo.addColorStop(0, 'rgba(255, 214, 120, 0.30)');
  halo.addColorStop(1, 'rgba(255, 214, 120, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(ox - 560, -230, 1120, 1120);
  ctx.restore();
  drawFireflies(ctx, time, VIEW_W / 2, 420, 640, 60, 33);

  ctx.textAlign = 'center';
  ctx.fillStyle = GOLD_LIGHT;
  ctx.font = 'italic 31px Georgia, serif';
  ctx.shadowColor = 'rgba(0,0,0,0.8)';
  ctx.shadowBlur = 10;
  ctx.fillText('✦  a maze drawn by lantern light  ✦', VIEW_W / 2, 188);
  // Glowing gold-gradient title.
  const tg = ctx.createLinearGradient(0, 210, 0, 430);
  tg.addColorStop(0, '#fff8dc');
  tg.addColorStop(0.45, '#ffe08a');
  tg.addColorStop(0.78, '#f0b84a');
  tg.addColorStop(1, '#c98d1c');
  ctx.fillStyle = tg;
  ctx.font = 'bold 116px Georgia, serif';
  ctx.shadowColor = 'rgba(255, 186, 84, 0.65)';
  ctx.shadowBlur = 34;
  ctx.fillText('The Lantern', VIEW_W / 2, 306);
  ctx.fillText('Cartographer', VIEW_W / 2, 424);
  ctx.shadowBlur = 0;
  // Ornamental divider.
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(VIEW_W / 2 - 300, 462);
  ctx.lineTo(VIEW_W / 2 - 26, 462);
  ctx.moveTo(VIEW_W / 2 + 26, 462);
  ctx.lineTo(VIEW_W / 2 + 300, 462);
  ctx.stroke();
  ctx.save();
  ctx.translate(VIEW_W / 2, 462);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = GOLD;
  ctx.fillRect(-9, -9, 18, 18);
  ctx.fillStyle = '#123332';
  ctx.fillRect(-4, -4, 8, 8);
  ctx.restore();
  sparkle(ctx, VIEW_W / 2 - 322, 462, 9, GOLD_LIGHT, 0.95);
  sparkle(ctx, VIEW_W / 2 + 322, 462, 9, GOLD_LIGHT, 0.95);

  ctx.fillStyle = '#fdf3d8';
  ctx.font = '28px Georgia, serif';
  ctx.shadowColor = 'rgba(0,0,0,0.85)';
  ctx.shadowBlur = 9;
  ctx.fillText('Chart the hedge maze as you walk it. Gather 3 brass keys.', VIEW_W / 2, 522);
  ctx.fillText('Dodge the marsh wisps. Reach the beacon gate.', VIEW_W / 2, 560);
  ctx.shadowBlur = 0;

  const feats = [
    ['map', 'a map that inks in'],
    ['key', '3 brass keys'],
    ['star', 'a beacon exit'],
    ['clock', 'timed & counted'],
  ];
  feats.forEach(([icon, label], i) => {
    const fx = VIEW_W / 2 + (i - 1.5) * 304;
    const cg = ctx.createLinearGradient(fx, 596, fx, 688);
    cg.addColorStop(0, 'rgba(26, 68, 66, 0.94)');
    cg.addColorStop(1, 'rgba(12, 40, 39, 0.94)');
    ctx.fillStyle = cg;
    roundRect(ctx, fx - 136, 596, 272, 92, 15);
    ctx.fill();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 2.2;
    roundRect(ctx, fx - 136, 596, 272, 92, 15);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 224, 140, 0.35)';
    ctx.lineWidth = 1.2;
    roundRect(ctx, fx - 130, 602, 260, 80, 12);
    ctx.stroke();
    drawFeatureIcon(ctx, icon, fx, 630);
    ctx.fillStyle = '#fff7e0';
    ctx.font = 'bold 20px Georgia, serif';
    ctx.fillText(label, fx, 670);
  });

  const pulse = 0.78 + Math.sin(time * 3.2) * 0.22;
  ctx.fillStyle = `rgba(10, 34, 32, ${0.72 * pulse + 0.2})`;
  roundRect(ctx, VIEW_W / 2 - 300, 726, 600, 62, 31);
  ctx.fill();
  ctx.strokeStyle = `rgba(255, 224, 140, ${pulse})`;
  ctx.lineWidth = 2.4;
  roundRect(ctx, VIEW_W / 2 - 300, 726, 600, 62, 31);
  ctx.stroke();
  ctx.fillStyle = `rgba(255, 232, 170, ${0.75 + pulse * 0.25})`;
  ctx.font = 'bold 35px Georgia, serif';
  ctx.fillText('Press ENTER or click to begin', VIEW_W / 2, 768);
  ctx.fillStyle = 'rgba(253, 243, 216, 0.88)';
  ctx.font = '19px Georgia, serif';
  ctx.shadowColor = 'rgba(0,0,0,0.85)';
  ctx.shadowBlur = 7;
  ctx.fillText('Arrows / WASD walk · click a corridor to stroll there · R for a new maze', VIEW_W / 2, 826);
  ctx.shadowBlur = 0;
}

// -------------------------------------------------------------------- win
function drawWin(ctx, run, time) {
  drawMaze(ctx, run, time, 'play');
  drawPanel(ctx, run, time);
  ctx.fillStyle = 'rgba(4, 18, 19, 0.52)';
  ctx.fillRect(0, 0, PANEL_X, VIEW_H);
  const cx = PANEL_X / 2, cy = 330;
  // Celebratory light burst.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 12; i++) {
    const a = time * 0.22 + (i / 12) * Math.PI * 2;
    const len = 520;
    const rg = ctx.createLinearGradient(cx, cy, cx + Math.cos(a) * len, cy + Math.sin(a) * len);
    rg.addColorStop(0, 'rgba(255, 224, 140, 0.20)');
    rg.addColorStop(1, 'rgba(255, 224, 140, 0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a - 0.07) * len, cy + Math.sin(a - 0.07) * len);
    ctx.lineTo(cx + Math.cos(a + 0.07) * len, cy + Math.sin(a + 0.07) * len);
    ctx.closePath();
    ctx.fill();
  }
  const halo = ctx.createRadialGradient(cx, cy, 30, cx, cy, 480);
  halo.addColorStop(0, 'rgba(255, 224, 140, 0.34)');
  halo.addColorStop(1, 'rgba(255, 224, 140, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(cx - 480, cy - 480, 960, 960);
  ctx.restore();
  // Confetti sparks drifting down.
  const confettiColours = ['#f0b84a', '#ffe08a', '#35b48a', '#fdf3d8', '#7fe3b8'];
  for (let i = 0; i < 110; i++) {
    const fall = (hash(i, 71) * VIEW_H + time * (36 + hash(i, 73) * 55)) % (VIEW_H + 40) - 20;
    const fx = hash(i, 79) * PANEL_X + Math.sin(time * 1.8 + i * 2.1) * 16;
    ctx.save();
    ctx.translate(fx, fall);
    ctx.rotate(time * (1 + hash(i, 83) * 2.4) + i);
    ctx.fillStyle = confettiColours[i % confettiColours.length];
    ctx.globalAlpha = 0.55 + hash(i, 89) * 0.45;
    if (i % 4 === 0) {
      ctx.beginPath();
      ctx.arc(0, 0, 3.4, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillRect(-5, -2.4, 10, 4.8);
    }
    ctx.restore();
  }
  drawFireflies(ctx, time, cx, 430, 520, 44, 47);

  ctx.textAlign = 'center';
  ctx.fillStyle = GOLD_LIGHT;
  ctx.font = 'italic 29px Georgia, serif';
  ctx.shadowColor = 'rgba(0,0,0,0.8)';
  ctx.shadowBlur = 10;
  ctx.fillText('✦  the chart is complete  ✦', cx, 206);
  const tg = ctx.createLinearGradient(0, 224, 0, 322);
  tg.addColorStop(0, '#fff8dc');
  tg.addColorStop(0.55, '#ffe08a');
  tg.addColorStop(1, '#e0a53a');
  ctx.fillStyle = tg;
  ctx.font = 'bold 94px Georgia, serif';
  ctx.shadowColor = 'rgba(255, 186, 84, 0.7)';
  ctx.shadowBlur = 36;
  ctx.fillText('THE GATE OPENS!', cx, 314);
  ctx.shadowBlur = 0;
  const stars = rating(run);
  ctx.font = '88px Georgia, serif';
  for (let i = 0; i < 3; i++) {
    const sx = cx + (i - 1) * 112;
    const sy = 424 + (i === 1 ? -14 : 0);
    if (i < stars) {
      sparkle(ctx, sx, sy - 28, 52, 'rgba(255, 224, 140, 0.5)', 0.8);
      ctx.fillStyle = GOLD;
      ctx.shadowColor = 'rgba(255, 196, 77, 0.9)';
      ctx.shadowBlur = 26;
    } else {
      ctx.fillStyle = 'rgba(253, 243, 216, 0.28)';
      ctx.shadowBlur = 0;
    }
    ctx.fillText('★', sx, sy);
  }
  ctx.shadowBlur = 0;
  const cg = ctx.createLinearGradient(cx, 462, cx, 662);
  cg.addColorStop(0, 'rgba(26, 68, 66, 0.95)');
  cg.addColorStop(1, 'rgba(12, 40, 39, 0.95)');
  ctx.fillStyle = cg;
  roundRect(ctx, cx - 340, 462, 680, 200, 18);
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2.6;
  roundRect(ctx, cx - 340, 462, 680, 200, 18);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 224, 140, 0.35)';
  ctx.lineWidth = 1.3;
  roundRect(ctx, cx - 332, 470, 664, 184, 14);
  ctx.stroke();
  ctx.fillStyle = '#fdf3d8';
  ctx.font = '27px Georgia, serif';
  ctx.fillText(`Escaped in ${formatTime(run.finishTime)}  ·  ${run.steps} steps  ·  3 brass keys`, cx, 534);
  ctx.fillText(`Maze charted: ${Math.round((run.explored.size / (COLS * ROWS)) * 100)}% by lantern light`, cx, 580);
  ctx.fillStyle = GOLD_LIGHT;
  ctx.font = 'bold 25px Georgia, serif';
  ctx.fillText(stars === 3 ? 'A master cartographer!' : stars === 2 ? 'A fine chart, well walked.' : 'Out — and the map remembers.', cx, 630);
  const pulse = 0.78 + Math.sin(time * 3.2) * 0.22;
  ctx.fillStyle = `rgba(10, 34, 32, ${0.72 * pulse + 0.2})`;
  roundRect(ctx, cx - 290, 700, 580, 60, 30);
  ctx.fill();
  ctx.strokeStyle = `rgba(255, 224, 140, ${pulse})`;
  ctx.lineWidth = 2.4;
  roundRect(ctx, cx - 290, 700, 580, 60, 30);
  ctx.stroke();
  ctx.fillStyle = `rgba(255, 232, 170, ${0.75 + pulse * 0.25})`;
  ctx.font = 'bold 33px Georgia, serif';
  ctx.fillText('Press ENTER for a new maze', cx, 741);
}

function drawVignette(ctx) {
  const v = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.52, VIEW_W / 2, VIEW_H / 2, VIEW_W * 0.72);
  v.addColorStop(0, 'rgba(0, 10, 12, 0)');
  v.addColorStop(1, 'rgba(0, 10, 12, 0.40)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}

export function draw(ctx, run, screen, time) {
  drawBackdrop(ctx, time);
  if (screen === 'title') { drawTitle(ctx, run, time); drawVignette(ctx); return; }
  if (screen === 'win') { drawWin(ctx, run, time); drawVignette(ctx); return; }
  drawMaze(ctx, run, time, 'play');
  drawPanel(ctx, run, time);
  drawVignette(ctx);
}

function drawFeatureIcon(ctx, kind, cx, cy) {
  ctx.save();
  if (kind === 'key') {
    drawKeyShape(ctx, cx - 7, cy, 1.3, '#c98d1c');
    drawKeyShape(ctx, cx - 8, cy - 1.6, 1.3, GOLD_LIGHT);
    sparkle(ctx, cx + 24, cy - 12, 6, '#fff3c4', 0.95);
  } else if (kind === 'star') {
    sparkle(ctx, cx, cy, 24, 'rgba(255, 224, 140, 0.45)', 0.85);
    ctx.fillStyle = GOLD_LIGHT;
    ctx.font = '44px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('★', cx, cy + 16);
  } else if (kind === 'clock') {
    ctx.strokeStyle = GOLD_LIGHT;
    ctx.lineWidth = 4.4;
    ctx.beginPath(); ctx.arc(cx, cy, 18, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, cy); ctx.lineTo(cx, cy - 12);
    ctx.moveTo(cx, cy); ctx.lineTo(cx + 9, cy + 5);
    ctx.stroke();
    ctx.fillStyle = GOLD_LIGHT;
    ctx.beginPath(); ctx.arc(cx, cy, 2.6, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.strokeStyle = GOLD_LIGHT;
    ctx.lineWidth = 3.2;
    ctx.strokeRect(cx - 24, cy - 16, 48, 32);
    ctx.beginPath();
    ctx.moveTo(cx - 8, cy - 16); ctx.lineTo(cx - 8, cy + 16);
    ctx.moveTo(cx + 9, cy - 16); ctx.lineTo(cx + 9, cy + 16);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 224, 140, 0.8)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(cx - 18, cy + 10);
    ctx.quadraticCurveTo(cx - 4, cy - 8, cx + 6, cy + 4);
    ctx.stroke();
    ctx.fillStyle = '#f0b84a';
    ctx.beginPath(); ctx.arc(cx + 12, cy - 6, 4.4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}
