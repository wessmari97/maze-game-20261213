// Maze generation and pathfinding for The Lantern Cartographer.
// A seeded recursive-backtracker labyrinth, lightly braided so wrong turns
// loop back instead of always dead-ending, plus BFS helpers the game uses
// for key placement, wisp patrols, click-to-walk and the solution path.

export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return function rng() {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

export const COLS = 29;
export const ROWS = 21;

// grid[y][x] === 1 is a hedge wall, 0 is open floor. Odd dimensions keep a
// wall border; rooms live on odd coordinates.
export function generateMaze(seed) {
  const rng = makeRng(seed);
  const grid = Array.from({ length: ROWS }, () => new Array(COLS).fill(1));
  const stack = [[1, 1]];
  grid[1][1] = 0;
  const dirs = [[2, 0], [-2, 0], [0, 2], [0, -2]];
  while (stack.length) {
    const [x, y] = stack[stack.length - 1];
    const options = dirs
      .map(([dx, dy]) => [x + dx, y + dy, x + dx / 2, y + dy / 2])
      .filter(([nx, ny]) => nx > 0 && ny > 0 && nx < COLS - 1 && ny < ROWS - 1 && grid[ny][nx] === 1);
    if (!options.length) { stack.pop(); continue; }
    const [nx, ny, wx, wy] = options[Math.floor(rng() * options.length)];
    grid[wy][wx] = 0;
    grid[ny][nx] = 0;
    stack.push([nx, ny]);
  }
  // Braid: knock through some interior walls to create loops and shortcuts.
  let knocked = 0;
  for (let y = 1; y < ROWS - 1 && knocked < 26; y++) {
    for (let x = 1; x < COLS - 1 && knocked < 26; x++) {
      if (grid[y][x] !== 1) continue;
      const horizontal = grid[y][x - 1] === 0 && grid[y][x + 1] === 0;
      const vertical = grid[y - 1][x] === 0 && grid[y + 1][x] === 0;
      if ((horizontal || vertical) && rng() < 0.16) { grid[y][x] = 0; knocked++; }
    }
  }
  return grid;
}

export function isOpen(grid, x, y) {
  return x >= 0 && y >= 0 && x < COLS && y < ROWS && grid[y][x] === 0;
}

const STEP = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// Breadth-first distances from a cell; -1 where unreachable.
export function distances(grid, sx, sy) {
  const dist = Array.from({ length: ROWS }, () => new Array(COLS).fill(-1));
  const queue = [[sx, sy]];
  dist[sy][sx] = 0;
  for (let head = 0; head < queue.length; head++) {
    const [x, y] = queue[head];
    for (const [dx, dy] of STEP) {
      const nx = x + dx, ny = y + dy;
      if (isOpen(grid, nx, ny) && dist[ny][nx] === -1) {
        dist[ny][nx] = dist[y][x] + 1;
        queue.push([nx, ny]);
      }
    }
  }
  return dist;
}

// Shortest open path between two cells, inclusive of both ends.
export function findPath(grid, sx, sy, tx, ty) {
  const prev = new Map();
  const seen = new Set([sy * COLS + sx]);
  const queue = [[sx, sy]];
  for (let head = 0; head < queue.length; head++) {
    const [x, y] = queue[head];
    if (x === tx && y === ty) break;
    for (const [dx, dy] of STEP) {
      const nx = x + dx, ny = y + dy, key = ny * COLS + nx;
      if (isOpen(grid, nx, ny) && !seen.has(key)) {
        seen.add(key);
        prev.set(key, y * COLS + x);
        queue.push([nx, ny]);
      }
    }
  }
  if (!seen.has(ty * COLS + tx)) return [];
  const path = [];
  let key = ty * COLS + tx;
  while (key !== undefined) {
    path.push([key % COLS, Math.floor(key / COLS)]);
    if (key === sy * COLS + sx) break;
    key = prev.get(key);
  }
  return path.reverse();
}

// Dead ends (one open neighbour), the natural hiding places for brass keys.
export function deadEnds(grid) {
  const ends = [];
  for (let y = 1; y < ROWS - 1; y++) {
    for (let x = 1; x < COLS - 1; x++) {
      if (grid[y][x] !== 0) continue;
      const open = STEP.filter(([dx, dy]) => isOpen(grid, x + dx, y + dy)).length;
      if (open === 1) ends.push([x, y]);
    }
  }
  return ends;
}

// Choose the exit and three key cells: far apart, far from the start, and
// off the direct solution path where possible so the run must detour.
export function placeObjectives(grid, seed) {
  const rng = makeRng(seed * 7919 + 13);
  const start = [1, 1];
  const dist = distances(grid, start[0], start[1]);
  let exit = [COLS - 2, ROWS - 2];
  let best = -1;
  for (let y = 1; y < ROWS - 1; y++) {
    for (let x = 1; x < COLS - 1; x++) {
      if (dist[y][x] > best) { best = dist[y][x]; exit = [x, y]; }
    }
  }
  const solution = new Set(findPath(grid, start[0], start[1], exit[0], exit[1]).map(([x, y]) => y * COLS + x));
  const candidates = deadEnds(grid)
    .filter(([x, y]) => dist[y][x] >= 14 && !(x === exit[0] && y === exit[1]))
    .map(([x, y]) => ({ x, y, score: dist[y][x] + (solution.has(y * COLS + x) ? 0 : 26) + rng() * 10 }))
    .sort((a, b) => b.score - a.score);
  const keys = [];
  for (const c of candidates) {
    if (keys.length >= 3) break;
    if (keys.every((k) => Math.abs(k.x - c.x) + Math.abs(k.y - c.y) >= 11)) keys.push(c);
  }
  while (keys.length < 3 && candidates.length) keys.push(candidates.shift());
  return { start, exit, keys: keys.map(({ x, y }) => [x, y]) };
}
