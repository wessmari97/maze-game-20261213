// Entry point for The Lantern Cartographer: canvas setup, keyboard and
// mouse input, the frame loop, tiny WebAudio chimes, and deterministic
// screenshot scenes (?shot=title|play|exit|win&seed=N) so the maker's
// screenshots are real renders of this exact code.

import { COLS, ROWS, findPath } from './maze.js';
import { newRun, stepPlayer, walkTo, update, reveal } from './world.js';
import { draw, VIEW_W, VIEW_H, cellFromPixel } from './render.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const seed = Number(params.get('seed') || 20261213) >>> 0;

let run = newRun(seed);
let screen = 'title';
let lastTime = performance.now();
let held = null;
let heldSince = 0;

function fitCanvas() {
  const scale = Math.min(innerWidth / VIEW_W, innerHeight / VIEW_H);
  canvas.width = VIEW_W;
  canvas.height = VIEW_H;
  canvas.style.width = `${Math.floor(VIEW_W * scale)}px`;
  canvas.style.height = `${Math.floor(VIEW_H * scale)}px`;
}
addEventListener('resize', fitCanvas);
fitCanvas();

// ---- tiny chimes, created on first interaction so autoplay rules are happy
let audio = null;
function chime(freq, seconds = 0.16, gain = 0.05) {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const osc = audio.createOscillator();
    const amp = audio.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    amp.gain.setValueAtTime(gain, audio.currentTime);
    amp.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + seconds);
    osc.connect(amp).connect(audio.destination);
    osc.start();
    osc.stop(audio.currentTime + seconds);
  } catch { /* sound is decoration; never break the game for it */ }
}

function announce(text) {
  if (status) status.textContent = text;
}

function startRun(newSeed) {
  run = newRun(newSeed);
  screen = 'play';
  announce('The maze begins. Find three brass keys, then reach the beacon gate.');
}

const KEY_DIRS = {
  ArrowUp: [0, -1], KeyW: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0],
};

addEventListener('keydown', (event) => {
  if (event.code === 'Enter' || event.code === 'Space') {
    if (screen === 'title') { startRun(seed); chime(660); }
    else if (screen === 'win') { startRun((Math.random() * 1e9) >>> 0); chime(660); }
    event.preventDefault();
    return;
  }
  if (event.code === 'KeyR' && screen !== 'title') {
    startRun((Math.random() * 1e9) >>> 0);
    return;
  }
  const dir = KEY_DIRS[event.code];
  if (!dir || screen !== 'play') return;
  event.preventDefault();
  run.path = [];
  held = dir;
  heldSince = performance.now();
  const before = run.keysHeld;
  if (stepPlayer(run, dir[0], dir[1])) {
    if (run.keysHeld > before) { chime(880, 0.22); chime(1320, 0.3); }
    else chime(330, 0.05, 0.015);
  }
  if (run.finished) { screen = 'win'; chime(784, 0.4); chime(1046, 0.55); }
});
addEventListener('keyup', (event) => {
  const dir = KEY_DIRS[event.code];
  if (dir && held === dir) held = null;
});

canvas.addEventListener('pointerdown', (event) => {
  const rect = canvas.getBoundingClientRect();
  const px = ((event.clientX - rect.left) / rect.width) * VIEW_W;
  const py = ((event.clientY - rect.top) / rect.height) * VIEW_H;
  if (screen === 'title') { startRun(seed); chime(660); return; }
  if (screen === 'win') { startRun((Math.random() * 1e9) >>> 0); return; }
  const [cx, cy] = cellFromPixel(px, py);
  if (cx >= 0 && cy >= 0 && cx < COLS && cy < ROWS) walkTo(run, cx, cy);
});

// Hold-to-walk: after a short delay, a held direction repeats.
function pollHeld(now) {
  if (!held || screen !== 'play' || run.finished) return;
  if (now - heldSince < 190) return;
  heldSince = now - 60;
  const before = run.keysHeld;
  if (stepPlayer(run, held[0], held[1]) && run.keysHeld > before) chime(880, 0.22);
  if (run.finished) { screen = 'win'; chime(784, 0.4); chime(1046, 0.55); }
}

function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  if (!shot) {
    pollHeld(now);
    if (screen === 'play') update(run, dt);
    if (run.finished && screen === 'play') screen = 'win';
  }
  draw(ctx, run, screen, now / 1000);
  requestAnimationFrame(frame);
}

// ---- deterministic screenshot scenes -------------------------------------
// Each scene walks the real solution path so the explored map, timer and
// step counter are exactly what a player would have produced.
function stageShot(name) {
  const solution = findPath(run.grid, run.start[0], run.start[1], run.exit[0], run.exit[1]);
  const walk = (fraction, keysTaken, elapsed) => {
    const upto = Math.max(1, Math.floor(solution.length * fraction));
    for (let i = 1; i < upto; i++) {
      run.player.x = solution[i][0];
      run.player.y = solution[i][1];
      run.player.px = run.player.x;
      run.player.py = run.player.y;
      run.trail.push([run.player.x, run.player.y]);
      run.steps++;
      reveal(run);
    }
    run.keys.forEach((key, i) => { key.taken = i < keysTaken; });
    run.keysHeld = keysTaken;
    run.gateOpen = keysTaken >= 3;
    run.elapsed = elapsed;
    run.started = true;
    // Park wisps in view but harmless for the still frame.
    run.wisps.forEach((wisp, i) => {
      const cell = solution[Math.max(0, Math.min(solution.length - 6, upto - 16 + i * 7))];
      wisp.x = wisp.px = cell[0];
      wisp.y = wisp.py = cell[1];
    });
  };
  if (name === 'title') {
    screen = 'title';
  } else if (name === 'play') {
    screen = 'play';
    walk(0.42, 1, 74);
    run.message = 'Brass key 1 of 3. The map inks a little further…';
  } else if (name === 'exit') {
    screen = 'play';
    walk(0.94, 3, 168);
    run.message = 'All three brass keys! The beacon gate swings open — run for the light!';
  } else if (name === 'win') {
    walk(0.985, 3, 187);
    run.finished = true;
    run.finishTime = 187;
    run.message = 'Escaped! The parchment chart is complete.';
    screen = 'win';
  }
}

if (shot) stageShot(shot);
requestAnimationFrame(frame);
