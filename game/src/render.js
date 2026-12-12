// Rendering for The Lantern Cartographer: a teal-and-gold hedge labyrinth
// lit by a lantern, with a parchment map panel that inks in as you explore.
// Everything is drawn with canvas paths — no images, no fonts to load.

import { COLS, ROWS } from './maze.js';
import { LANTERN_RADIUS, formatTime, rating } from './world.js';

export const VIEW_W = 1600;
export const VIEW_H = 900;
const CELL = 40;
const MAZE_X = 28;
const MAZE_Y = 30;
const PANEL_X = 1224;
const PANEL_W = 348;

const INK = '#123332';
const GOLD = '#e8b34b';
const GOLD_LIGHT = '#ffd97a';
const PARCHMENT = '#f3e3bd';
const PARCHMENT_DARK = '#e2c892';
const TEAL_WALL = '#14524c';
const TEAL_WALL_TOP = '#1e7a6c';
const FLOOR = '#2b3a3a';
const FLOOR_ALT = '#314242';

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

function drawBackdrop(ctx) {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  g.addColorStop(0, '#071a1c');
  g.addColorStop(1, '#0a2426');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Drifting fireflies in the dark beyond the hedge.
  for (let i = 0; i < 70; i++) {
    const x = hash(i, 3) * VIEW_W;
    const y = hash(i, 11) * VIEW_H;
    ctx.fillStyle = `rgba(255, 217, 122, ${0.05 + hash(i, 7) * 0.16})`;
    ctx.beginPath();
    ctx.arc(x, y, 1.4 + hash(i, 5) * 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawMaze(ctx, run, time, revealAll) {
  const p = run.player;
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const px = MAZE_X + x * CELL;
      const py = MAZE_Y + y * CELL;
      const wall = run.grid[y][x] === 1;
      const explored = revealAll || run.explored.has(y * COLS + x);
      const d = Math.hypot(x - p.px, y - p.py);
      const lit = revealAll ? 0.85 : Math.max(0, 1 - d / (LANTERN_RADIUS + 1.6));
      if (!explored && lit <= 0.02 && false) {
        ctx.fillStyle = wall ? '#0d2b28' : '#071a19';
        ctx.fillRect(px, py, CELL, CELL);
        continue;
      }
      const base = explored ? 0.62 : 0.16;
      const light = Math.min(1, base + lit);
      if (wall) {
        ctx.fillStyle = shade(TEAL_WALL, light);
        ctx.fillRect(px, py, CELL, CELL);
        ctx.fillStyle = shade(TEAL_WALL_TOP, light);
        ctx.fillRect(px + 2, py + 2, CELL - 4, 9);
        // Hedge speckles and the odd gold berry.
        for (let i = 0; i < 4; i++) {
          const sx = px + 5 + hash(x * 4 + i, y) * (CELL - 10);
          const sy = py + 5 + hash(x, y * 4 + i) * (CELL - 10);
          ctx.fillStyle = `rgba(120, 220, 180, ${0.25 * light})`;
          ctx.beginPath();
          ctx.arc(sx, sy, 2.1, 0, Math.PI * 2);
          ctx.fill();
        }
        if (hash(x, y * 3) > 0.93) {
          ctx.fillStyle = `rgba(232, 179, 75, ${0.9 * light})`;
          ctx.beginPath();
          ctx.arc(px + CELL / 2, py + CELL / 2, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        ctx.fillStyle = shade((x + y) % 2 ? FLOOR : FLOOR_ALT, light);
        ctx.fillRect(px, py, CELL, CELL);
        ctx.strokeStyle = `rgba(0,0,0,${0.28 * light})`;
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 0.5, py + 0.5, CELL - 1, CELL - 1);
        if (hash(x * 7, y * 7) > 0.8) {
          ctx.fillStyle = `rgba(243, 227, 189, ${0.16 * light})`;
          ctx.beginPath();
          ctx.arc(px + 8 + hash(x, y) * 24, py + 8 + hash(y, x) * 24, 2.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }
  drawGate(ctx, run, time);
  for (const key of run.keys) if (!key.taken) drawKey(ctx, key.x, key.y, time, run);
  for (const wisp of run.wisps) drawWisp(ctx, wisp, time);
  drawPlayer(ctx, run, time);
  drawLanternGlow(ctx, run);
}

function shade(hex, light) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 255) * (0.42 + 0.58 * light));
  const g = Math.round(((n >> 8) & 255) * (0.42 + 0.58 * light));
  const b = Math.round((n & 255) * (0.42 + 0.58 * light));
  return `rgb(${r},${g},${b})`;
}

function cellCenter(x, y) {
  return [MAZE_X + (x + 0.5) * CELL, MAZE_Y + (y + 0.5) * CELL];
}

function drawGate(ctx, run, time) {
  const [cx, cy] = cellCenter(run.exit[0], run.exit[1]);
  const pulse = 0.75 + Math.sin(time * 2.4) * 0.25;
  // Beacon light shaft, visible through the dark from anywhere.
  const shaft = ctx.createLinearGradient(cx, cy - 320, cx, cy);
  shaft.addColorStop(0, 'rgba(255, 217, 122, 0)');
  shaft.addColorStop(1, `rgba(255, 217, 122, ${0.34 * pulse})`);
  ctx.fillStyle = shaft;
  ctx.beginPath();
  ctx.moveTo(cx - 34, cy);
  ctx.lineTo(cx - 7, cy - 320);
  ctx.lineTo(cx + 7, cy - 320);
  ctx.lineTo(cx + 34, cy);
  ctx.closePath();
  ctx.fill();
  const halo = ctx.createRadialGradient(cx, cy, 2, cx, cy, 74);
  halo.addColorStop(0, `rgba(255, 230, 150, ${0.85 * pulse})`);
  halo.addColorStop(1, 'rgba(255, 230, 150, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, 74, 0, Math.PI * 2);
  ctx.fill();
  // The gate itself: two posts, an arch, and bars until the keys turn.
  ctx.fillStyle = '#5a3d16';
  ctx.fillRect(cx - 17, cy - 16, 7, 34);
  ctx.fillRect(cx + 10, cy - 16, 7, 34);
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(cx, cy - 14, 17, Math.PI, 0);
  ctx.stroke();
  if (!run.gateOpen) {
    ctx.strokeStyle = 'rgba(232, 179, 75, 0.95)';
    ctx.lineWidth = 3;
    for (const off of [-9, 0, 9]) {
      ctx.beginPath();
      ctx.moveTo(cx + off, cy - 26);
      ctx.lineTo(cx + off, cy + 17);
      ctx.stroke();
    }
    drawKeyShape(ctx, cx, cy - 2, 0.62, '#7a5210');
  } else {
    ctx.fillStyle = 'rgba(255, 240, 190, 0.95)';
    ctx.beginPath();
    ctx.arc(cx, cy - 4, 9 + Math.sin(time * 5) * 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = GOLD_LIGHT;
  ctx.font = 'bold 15px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('EXIT', cx, cy + 33);
}

function drawKeyShape(ctx, cx, cy, scale, colour) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.strokeStyle = colour;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(-8, 0, 8, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(20, 0);
  ctx.moveTo(14, 0);
  ctx.lineTo(14, 8);
  ctx.moveTo(20, 0);
  ctx.lineTo(20, 10);
  ctx.stroke();
  ctx.restore();
}

function drawKey(ctx, x, y, time, run) {
  const [cx, cy] = cellCenter(x, y);
  const explored = run.explored.has(y * COLS + x);
  const d = Math.hypot(x - run.player.px, y - run.player.py);
  if (!explored && d > LANTERN_RADIUS) return;
  const bob = Math.sin(time * 3 + x) * 3;
  const halo = ctx.createRadialGradient(cx, cy + bob, 2, cx, cy + bob, 30);
  halo.addColorStop(0, 'rgba(255, 217, 122, 0.75)');
  halo.addColorStop(1, 'rgba(255, 217, 122, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy + bob, 30, 0, Math.PI * 2);
  ctx.fill();
  drawKeyShape(ctx, cx, cy + bob, 0.95, GOLD_LIGHT);
}

function drawWisp(ctx, wisp, time) {
  const [cx, cy] = cellCenter(wisp.px, wisp.py);
  const bob = Math.sin(time * 4 + wisp.px * 2) * 3.5;
  const halo = ctx.createRadialGradient(cx, cy + bob, 2, cx, cy + bob, 42);
  halo.addColorStop(0, 'rgba(140, 240, 255, 0.85)');
  halo.addColorStop(0.5, 'rgba(90, 180, 255, 0.35)');
  halo.addColorStop(1, 'rgba(90, 180, 255, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy + bob, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#dff7ff';
  ctx.beginPath();
  ctx.ellipse(cx, cy + bob, 9, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  // Flame tail and two dark eyes: friendly to look at, costly to touch.
  ctx.fillStyle = 'rgba(160, 225, 255, 0.8)';
  ctx.beginPath();
  ctx.moveTo(cx - 7, cy + bob + 8);
  ctx.quadraticCurveTo(cx, cy + bob + 24 + Math.sin(time * 9) * 3, cx + 7, cy + bob + 8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#0b2b3a';
  ctx.beginPath();
  ctx.arc(cx - 3.4, cy + bob - 2, 1.9, 0, Math.PI * 2);
  ctx.arc(cx + 3.4, cy + bob - 2, 1.9, 0, Math.PI * 2);
  ctx.fill();
}

function drawPlayer(ctx, run, time) {
  const p = run.player;
  const [cx, cy] = cellCenter(p.px, p.py);
  const bob = Math.abs(Math.sin(time * 9)) * 2.2;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + 15, 13, 4.5, 0, 0, Math.PI * 2);
  ctx.fill();
  // Cloak.
  ctx.fillStyle = '#8c3b2e';
  ctx.beginPath();
  ctx.moveTo(cx - 11, cy + 15 - bob);
  ctx.quadraticCurveTo(cx - 13, cy - 8 - bob, cx, cy - 13 - bob);
  ctx.quadraticCurveTo(cx + 13, cy - 8 - bob, cx + 11, cy + 15 - bob);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#a8493a';
  ctx.beginPath();
  ctx.moveTo(cx - 11, cy + 15 - bob);
  ctx.quadraticCurveTo(cx, cy + 4 - bob, cx + 11, cy + 15 - bob);
  ctx.closePath();
  ctx.fill();
  // Hood and face.
  ctx.fillStyle = '#6e2b20';
  ctx.beginPath();
  ctx.arc(cx, cy - 12 - bob, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f2c79b';
  ctx.beginPath();
  ctx.arc(cx + p.facing * 1.6, cy - 10 - bob, 6.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#33231a';
  ctx.beginPath();
  ctx.arc(cx + p.facing * 3.4 - 2.4, cy - 11 - bob, 1.15, 0, Math.PI * 2);
  ctx.arc(cx + p.facing * 3.4 + 2.4, cy - 11 - bob, 1.15, 0, Math.PI * 2);
  ctx.fill();
  // The lantern, held out front.
  const lx = cx + p.facing * 16;
  const ly = cy + 3 - bob + Math.sin(time * 6) * 1.4;
  ctx.strokeStyle = '#4a3410';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(cx + p.facing * 8, cy - 2 - bob);
  ctx.lineTo(lx, ly - 8);
  ctx.stroke();
  ctx.fillStyle = '#3a2a10';
  roundRect(ctx, lx - 6, ly - 8, 12, 16, 3);
  ctx.fill();
  const flame = ctx.createRadialGradient(lx, ly, 1, lx, ly, 11);
  flame.addColorStop(0, '#fff3c4');
  flame.addColorStop(0.55, '#ffc44d');
  flame.addColorStop(1, 'rgba(255, 150, 40, 0)');
  ctx.fillStyle = flame;
  ctx.beginPath();
  ctx.arc(lx, ly, 11, 0, Math.PI * 2);
  ctx.fill();
}

function drawLanternGlow(ctx, run) {
  const [cx, cy] = cellCenter(run.player.px, run.player.py);
  const r = LANTERN_RADIUS * CELL * 1.25;
  const glow = ctx.createRadialGradient(cx, cy, 10, cx, cy, r);
  glow.addColorStop(0, 'rgba(255, 196, 77, 0.20)');
  glow.addColorStop(0.6, 'rgba(255, 170, 60, 0.07)');
  glow.addColorStop(1, 'rgba(255, 170, 60, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(MAZE_X, MAZE_Y, COLS * CELL, ROWS * CELL);
  if (run.flash > 0) {
    ctx.fillStyle = `rgba(190, 40, 40, ${0.28 * run.flash})`;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
}

// The parchment side panel: map that inks in, timer, steps, keys.
function drawPanel(ctx, run, time) {
  const x = PANEL_X, w = PANEL_W;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  roundRect(ctx, x + 6, 36, w, VIEW_H - 60, 18);
  ctx.fill();
  const g = ctx.createLinearGradient(x, 30, x + w, VIEW_H - 30);
  g.addColorStop(0, PARCHMENT);
  g.addColorStop(1, PARCHMENT_DARK);
  ctx.fillStyle = g;
  roundRect(ctx, x, 30, w, VIEW_H - 60, 18);
  ctx.fill();
  ctx.strokeStyle = '#a97f3d';
  ctx.lineWidth = 3;
  roundRect(ctx, x + 9, 39, w - 18, VIEW_H - 78, 13);
  ctx.stroke();

  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  ctx.font = 'bold 27px Georgia, serif';
  ctx.fillText("CARTOGRAPHER'S MAP", x + w / 2, 82);
  ctx.font = 'italic 16px Georgia, serif';
  ctx.fillStyle = '#5a4a26';
  ctx.fillText('inked by lantern light, cell by cell', x + w / 2, 106);

  drawMinimap(ctx, run, time, x + 24, 124, w - 48);
  drawHud(ctx, run, x + 24, 452, w - 48);

  ctx.fillStyle = '#5a4a26';
  ctx.font = '15px Georgia, serif';
  const exploredPct = Math.round((run.explored.size / (COLS * ROWS)) * 100);
  ctx.fillText(`Maze charted: ${exploredPct}%`, x + w / 2, 742);
  ctx.font = '14.5px Georgia, serif';
  wrapText(ctx, run.message, x + w / 2, 772, w - 56, 20, 2);
  ctx.fillStyle = '#7a6435';
  ctx.font = '13.5px Georgia, serif';
  ctx.fillText('Arrows / WASD to walk · click a corridor to stroll', x + w / 2, 828);
  ctx.fillText('R new maze · wisps cost +10s', x + w / 2, 850);
}

function drawMinimap(ctx, run, time, x, y, w) {
  const cell = w / COLS;
  const h = cell * ROWS;
  ctx.fillStyle = '#e8d5a8';
  roundRect(ctx, x - 6, y - 6, w + 12, h + 12, 10);
  ctx.fill();
  ctx.strokeStyle = '#a97f3d';
  ctx.lineWidth = 2;
  roundRect(ctx, x - 6, y - 6, w + 12, h + 12, 10);
  ctx.stroke();
  for (let cy = 0; cy < ROWS; cy++) {
    for (let cx = 0; cx < COLS; cx++) {
      if (!run.explored.has(cy * COLS + cx)) continue;
      ctx.fillStyle = run.grid[cy][cx] === 1 ? '#175c50' : '#fbf0d2';
      ctx.fillRect(x + cx * cell, y + cy * cell, cell + 0.6, cell + 0.6);
    }
  }
  // Exit star, keys and the cartographer, once charted.
  const mark = (mx, my, draw) => {
    if (run.explored.has(my * COLS + mx)) draw(x + (mx + 0.5) * cell, y + (my + 0.5) * cell);
  };
  mark(run.exit[0], run.exit[1], (mx, my) => {
    ctx.fillStyle = '#c47f12';
    ctx.font = `bold ${cell * 1.7}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.fillText('★', mx, my + cell * 0.62);
  });
  for (const key of run.keys) {
    if (key.taken) continue;
    mark(key.x, key.y, (mx, my) => drawKeyShape(ctx, mx, my, 0.34, '#b57e14'));
  }
  const [px, py] = [x + (run.player.px + 0.5) * cell, y + (run.player.py + 0.5) * cell];
  ctx.fillStyle = '#8c3b2e';
  ctx.strokeStyle = '#fff7e0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(px, py, 5.4 + Math.sin(time * 5) * 0.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

function drawHud(ctx, run, x, y, w) {
  const boxW = (w - 16) / 2;
  hudBox(ctx, x, y, boxW, 'TIME', formatTime(run.elapsed));
  hudBox(ctx, x + boxW + 16, y, boxW, 'STEPS', String(run.steps));
  // Brass keys row.
  const ky = y + 118;
  ctx.fillStyle = INK;
  ctx.font = 'bold 17px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('BRASS KEYS', x + w / 2, ky);
  for (let i = 0; i < 3; i++) {
    const kx = x + w / 2 + (i - 1) * 74;
    ctx.fillStyle = i < run.keysHeld ? 'rgba(232,179,75,0.35)' : 'rgba(90,74,38,0.14)';
    ctx.beginPath();
    ctx.arc(kx, ky + 42, 27, 0, Math.PI * 2);
    ctx.fill();
    drawKeyShape(ctx, kx - 4, ky + 42, 0.95, i < run.keysHeld ? '#b57e14' : 'rgba(90,74,38,0.4)');
  }
  ctx.fillStyle = run.gateOpen ? '#1e7a4c' : '#5a4a26';
  ctx.font = 'bold 18px Georgia, serif';
  ctx.fillText(run.gateOpen ? '★ GATE OPEN — RUN! ★' : 'the beacon gate is locked', x + w / 2, ky + 102);
}

function hudBox(ctx, x, y, w, label, value) {
  ctx.fillStyle = 'rgba(18, 51, 50, 0.92)';
  roundRect(ctx, x, y, w, 92, 12);
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2;
  roundRect(ctx, x, y, w, 92, 12);
  ctx.stroke();
  ctx.fillStyle = GOLD_LIGHT;
  ctx.textAlign = 'center';
  ctx.font = 'bold 16px Georgia, serif';
  ctx.fillText(label, x + w / 2, y + 28);
  ctx.fillStyle = '#fff7e0';
  ctx.font = 'bold 44px Georgia, serif';
  ctx.fillText(value, x + w / 2, y + 74);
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

function drawTitle(ctx, run, time) {
  drawMaze(ctx, run, time, true);
  ctx.fillStyle = 'rgba(4, 18, 19, 0.44)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = GOLD_LIGHT;
  ctx.font = 'italic 30px Georgia, serif';
  ctx.fillText('✦  a maze drawn by lantern light  ✦', VIEW_W / 2, 196);
  ctx.fillStyle = '#fff7e0';
  ctx.font = 'bold 104px Georgia, serif';
  ctx.shadowColor = 'rgba(0,0,0,0.7)';
  ctx.shadowBlur = 18;
  ctx.fillText('The Lantern', VIEW_W / 2, 300);
  ctx.fillText('Cartographer', VIEW_W / 2, 412);
  ctx.shadowBlur = 0;
  ctx.fillStyle = GOLD;
  ctx.fillRect(VIEW_W / 2 - 260, 448, 520, 3);
  ctx.fillStyle = '#f3e3bd';
  ctx.font = '27px Georgia, serif';
  ctx.fillText('Chart the hedge maze as you walk it. Gather 3 brass keys.', VIEW_W / 2, 506);
  ctx.fillText('Dodge the marsh wisps. Reach the beacon gate.', VIEW_W / 2, 544);
  const feats = [
    ['map', 'a map that inks in'],
    ['key', '3 brass keys'],
    ['star', 'a beacon exit'],
    ['clock', 'timed & counted'],
  ];
  feats.forEach(([icon, label], i) => {
    const fx = VIEW_W / 2 + (i - 1.5) * 300;
    ctx.fillStyle = 'rgba(18, 51, 50, 0.88)';
    roundRect(ctx, fx - 132, 588, 264, 86, 14);
    ctx.fill();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 2;
    roundRect(ctx, fx - 132, 588, 264, 86, 14);
    ctx.stroke();
    drawFeatureIcon(ctx, icon, fx, 618);
    ctx.fillStyle = '#fff7e0';
    ctx.font = 'bold 19px Georgia, serif';
    ctx.fillText(label, fx, 658);
  });
  const pulse = 0.72 + Math.sin(time * 3.2) * 0.28;
  ctx.fillStyle = `rgba(255, 217, 122, ${pulse})`;
  ctx.font = 'bold 34px Georgia, serif';
  ctx.fillText('Press ENTER or click to begin', VIEW_W / 2, 772);
  ctx.fillStyle = 'rgba(243, 227, 189, 0.75)';
  ctx.font = '19px Georgia, serif';
  ctx.fillText('Arrows / WASD walk · click a corridor to stroll there · R for a new maze', VIEW_W / 2, 816);
}

function drawWin(ctx, run, time) {
  drawMaze(ctx, run, time, false);
  drawPanel(ctx, run, time);
  ctx.fillStyle = 'rgba(4, 18, 19, 0.58)';
  ctx.fillRect(0, 0, PANEL_X, VIEW_H);
  const cx = PANEL_X / 2;
  ctx.textAlign = 'center';
  ctx.fillStyle = GOLD_LIGHT;
  ctx.font = 'italic 28px Georgia, serif';
  ctx.fillText('✦  the chart is complete  ✦', cx, 218);
  ctx.fillStyle = '#fff7e0';
  ctx.font = 'bold 88px Georgia, serif';
  ctx.shadowColor = 'rgba(0,0,0,0.7)';
  ctx.shadowBlur = 16;
  ctx.fillText('THE GATE OPENS!', cx, 316);
  ctx.shadowBlur = 0;
  const stars = rating(run);
  ctx.font = '64px Georgia, serif';
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = i < stars ? GOLD : 'rgba(243,227,189,0.3)';
    ctx.fillText('★', cx + (i - 1) * 92, 412);
  }
  ctx.fillStyle = 'rgba(18, 51, 50, 0.92)';
  roundRect(ctx, cx - 330, 452, 660, 196, 18);
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2.5;
  roundRect(ctx, cx - 330, 452, 660, 196, 18);
  ctx.stroke();
  ctx.fillStyle = '#f3e3bd';
  ctx.font = '26px Georgia, serif';
  ctx.fillText(`Escaped in ${formatTime(run.finishTime)}  ·  ${run.steps} steps  ·  3 brass keys`, cx, 522);
  ctx.fillText(`Maze charted: ${Math.round((run.explored.size / (COLS * ROWS)) * 100)}% by lantern light`, cx, 568);
  ctx.fillStyle = GOLD_LIGHT;
  ctx.font = 'bold 24px Georgia, serif';
  ctx.fillText(stars === 3 ? 'A master cartographer!' : stars === 2 ? 'A fine chart, well walked.' : 'Out — and the map remembers.', cx, 616);
  const pulse = 0.72 + Math.sin(time * 3.2) * 0.28;
  ctx.fillStyle = `rgba(255, 217, 122, ${pulse})`;
  ctx.font = 'bold 32px Georgia, serif';
  ctx.fillText('Press ENTER for a new maze', cx, 740);
}

export function draw(ctx, run, screen, time) {
  drawBackdrop(ctx);
  if (screen === 'title') { drawTitle(ctx, run, time); return; }
  if (screen === 'win') { drawWin(ctx, run, time); return; }
  drawMaze(ctx, run, time, false);
  drawPanel(ctx, run, time);
}


function drawFeatureIcon(ctx, kind, cx, cy) {
  ctx.save();
  if (kind === 'key') drawKeyShape(ctx, cx - 6, cy, 1.15, GOLD_LIGHT);
  else if (kind === 'star') {
    ctx.fillStyle = GOLD_LIGHT;
    ctx.font = '40px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('★', cx, cy + 14);
  } else if (kind === 'clock') {
    ctx.strokeStyle = GOLD_LIGHT;
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(cx, cy, 17, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, cy); ctx.lineTo(cx, cy - 11);
    ctx.moveTo(cx, cy); ctx.lineTo(cx + 8, cy + 4);
    ctx.stroke();
  } else {
    ctx.strokeStyle = GOLD_LIGHT;
    ctx.lineWidth = 3;
    ctx.strokeRect(cx - 22, cy - 15, 44, 30);
    ctx.beginPath();
    ctx.moveTo(cx - 7, cy - 15); ctx.lineTo(cx - 7, cy + 15);
    ctx.moveTo(cx + 8, cy - 15); ctx.lineTo(cx + 8, cy + 15);
    ctx.stroke();
    ctx.fillStyle = '#c47f12';
    ctx.beginPath(); ctx.arc(cx + 2, cy + 2, 4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}
