// Microblocks voxel library (pure, no DOM, no imports). See ARCHITECTURE.md "Voxel library".
// A voxel is VOXEL_M metres. Voxel coordinates are integers; chunks are 16^3 Uint8Arrays generated on read.
// Inventory is a plain object of counts keyed by numeric block id (0..20) plus `pick` (not a block).
// Perring Parkway: a brick road at the surface for x in -24..24 along z === 0. Pete's stand is
// (0, surface+1, 0); the session places Pete there (this library only keeps that voxel clear).

export const VOXEL_M = 0.0625; // 16 blocks per metre. A Minecraft block is 1 m.

export const BLOCKS = {
  air: 0, grass: 1, dirt: 2, stone: 3, log: 4, leaf: 5, sand: 6, clay: 7,
  copper: 8, coal: 9, carrot: 10, wheat: 11, cheese: 12,
  plank: 13, stick: 14, brick: 15, glass: 16, workbench: 17,
  oven: 18, pizza: 19, panel: 20,
};

export const BLOCK_COLOR = {
  [BLOCKS.grass]: '#3f8f4a', [BLOCKS.dirt]: '#8a5a32', [BLOCKS.stone]: '#8d8f93',
  [BLOCKS.log]: '#6b4423', [BLOCKS.leaf]: '#2f6b3a', [BLOCKS.sand]: '#d9c07a',
  [BLOCKS.clay]: '#b5654a', [BLOCKS.copper]: '#c47a3a', [BLOCKS.coal]: '#2a2a2a',
  [BLOCKS.carrot]: '#e07a20', [BLOCKS.wheat]: '#e6c84a', [BLOCKS.cheese]: '#f2d56b',
  [BLOCKS.plank]: '#c49a6c', [BLOCKS.stick]: '#a67c52', [BLOCKS.brick]: '#a33b32',
  [BLOCKS.glass]: '#c9e7f2', [BLOCKS.workbench]: '#8b5a2b', [BLOCKS.oven]: '#5c4033',
  [BLOCKS.pizza]: '#e8b84a', [BLOCKS.panel]: '#3a6ea5',
};

const B = BLOCKS;
const BLOCK_NAMES = Object.fromEntries(Object.entries(BLOCKS).map(([k, v]) => [v, k]));
export function blockName(id) { return BLOCK_NAMES[id] || 'unknown'; }

export const PARKWAY_HALF_LENGTH = 48; // 3 m of road each way at 0.0625 m per block

// ---------- hashing / noise ----------

function seedInt(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) return Math.floor(seed) | 0;
  let h = 2166136261;
  const s = String(seed);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h | 0;
}

function mix(h) {
  h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function hash2(s, x, z, salt) {
  return mix(s ^ Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(z | 0, 0x165667b1) ^ Math.imul(salt | 0, 0x9e3779b1));
}

function hash3(s, x, y, z, salt) {
  return mix(s ^ Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x7feb352d) ^ Math.imul(z | 0, 0x165667b1) ^ Math.imul(salt | 0, 0x9e3779b1));
}

function smooth(t) { return t * t * (3 - 2 * t); }

function valueNoise(s, x, z, salt) {
  const x0 = Math.floor(x), z0 = Math.floor(z);
  const fx = smooth(x - x0), fz = smooth(z - z0);
  const a = hash2(s, x0, z0, salt), b = hash2(s, x0 + 1, z0, salt);
  const c = hash2(s, x0, z0 + 1, salt), d = hash2(s, x0 + 1, z0 + 1, salt);
  return (a + (b - a) * fx) + ((c + (d - c) * fx) - (a + (b - a) * fx)) * fz;
}

// Top solid voxel y of the column (before the parkway swaps grass for brick). 16..32, about 1–2 m.
export function columnHeight(seed, x, z) {
  const s = seedInt(seed);
  const n = 0.7 * valueNoise(s, x / 40, z / 40, 1) + 0.3 * valueNoise(s, x / 14, z / 14, 2);
  return Math.max(16, Math.min(32, 16 + Math.floor(n * 17)));
}

// ---------- world / chunks ----------

function onRoad(x, z) { return z === 0 && x >= -PARKWAY_HALF_LENGTH && x <= PARKWAY_HALF_LENGTH; }
// keep trees (and their leaves) off the parkway and Pete's stand
function treeExcluded(x, z) { return z >= -8 && z <= 8 && x >= -PARKWAY_HALF_LENGTH - 8 && x <= PARKWAY_HALF_LENGTH + 8; }
function isTreeOrigin(s, x, z, h) {
  return h > 18 && !treeExcluded(x, z) && hash2(s, x, z, 11) < 0.004;
}

function stoneAt(s, x, y, z) {
  const r = hash3(s, x >> 2, y >> 2, z >> 2, 21);
  if (r < 0.12 && hash3(s, x, y, z, 22) < 0.75) {
    if (r < 0.05) return B.copper;
    if (r < 0.10) return B.coal;
    return B.cheese;
  }
  return B.stone;
}

function generateChunk(s, cx, cy, cz) {
  const arr = new Uint8Array(4096);
  const x0 = cx * 16, y0 = cy * 16, z0 = cz * 16;
  if (y0 > 96) return arr;
  if (y0 + 15 <= 8) { // below every soil band (h >= 16): solid stone with veins
    for (let lz = 0; lz < 16; lz++) for (let ly = 0; ly < 16; ly++) for (let lx = 0; lx < 16; lx++) {
      arr[lx + (ly << 4) + (lz << 8)] = stoneAt(s, x0 + lx, y0 + ly, z0 + lz);
    }
    return arr;
  }
  const W = 20;
  const hs = new Int16Array(W * W);
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) hs[j * W + i] = columnHeight(s, x0 - 2 + i, z0 - 2 + j);

  for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
    const wx = x0 + lx, wz = z0 + lz;
    const h = hs[(lz + 2) * W + lx + 2];
    const sand = h <= 18;
    const road = onRoad(wx, wz);
    for (let ly = 0; ly < 16; ly++) {
      const y = y0 + ly;
      let id = B.air;
      if (y > h) {
        if (y === h + 1 && !sand && !road && wz !== 0) {
          const r = hash2(s, wx, wz, 7);
          if (r < 0.03) id = B.carrot; else if (r < 0.06) id = B.wheat;
        }
      } else if (y === h) {
        id = road ? B.brick : (sand ? B.sand : B.grass);
      } else if (y >= h - 6) {
        id = sand ? (hash2(s, wx, wz, 8) < 0.5 ? B.clay : B.sand) : B.dirt;
      } else {
        id = stoneAt(s, wx, y, wz);
      }
      arr[lx + (ly << 4) + (lz << 8)] = id;
    }
  }

  // trees: origins within a 2-voxel margin so leaves cross chunk borders consistently
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
    const tx = x0 - 2 + i, tz = z0 - 2 + j;
    const h = hs[j * W + i];
    if (!isTreeOrigin(s, tx, tz, h)) continue;
    const trunk = 12 + Math.floor(hash2(s, tx, tz, 12) * 8);
    const top = h + trunk;
    const put = (x, y, z, id, onlyAir) => {
      const lx = x - x0, ly = y - y0, lz = z - z0;
      if (lx < 0 || lx > 15 || ly < 0 || ly > 15 || lz < 0 || lz > 15) return;
      const k = lx + (ly << 4) + (lz << 8);
      if (onlyAir && arr[k] !== B.air) return;
      arr[k] = id;
    };
    for (let y = h + 1; y <= top; y++) put(tx, y, tz, B.log, false);
    for (let dx = -4; dx <= 4; dx++) for (let dz = -4; dz <= 4; dz++) for (let dy = -2; dy <= 4; dy++) {
      if (dx * dx + dz * dz + dy * dy <= 20) put(tx + dx, top + dy, tz + dz, B.leaf, true);
    }
  }
  return arr;
}

function chunkKey(cx, cy, cz) {
  if (cx > -512 && cx < 512 && cy > -512 && cy < 512 && cz > -512 && cz < 512) {
    return (cy + 512) * 1048576 + (cz + 512) * 1024 + (cx + 512);
  }
  return `${cx},${cy},${cz}`;
}

export function createWorld(seed) {
  return { seed, s: seedInt(seed), chunks: new Map(), _k: null, _a: null };
}

function chunkFor(world, cx, cy, cz) {
  const key = chunkKey(cx, cy, cz);
  if (world._k === key) return world._a;
  let arr = world.chunks.get(key);
  if (!arr) { arr = generateChunk(world.s, cx, cy, cz); world.chunks.set(key, arr); }
  world._k = key; world._a = arr;
  return arr;
}

export function getBlock(world, x, y, z) {
  x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
  const arr = chunkFor(world, x >> 4, y >> 4, z >> 4);
  return arr[(x & 15) + ((y & 15) << 4) + ((z & 15) << 8)];
}

export function setBlock(world, x, y, z, id) {
  x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
  const arr = chunkFor(world, x >> 4, y >> 4, z >> 4);
  arr[(x & 15) + ((y & 15) << 4) + ((z & 15) << 8)] = id;
}

// Deep copy (used by session clone). Edited and generated chunks are both copied.
export function cloneWorld(world) {
  const w = { seed: world.seed, s: world.s, chunks: new Map(), _k: null, _a: null };
  for (const [k, v] of world.chunks) w.chunks.set(k, new Uint8Array(v));
  return w;
}

// ---------- inventory / mine / place ----------

export function createInventory() {
  const inv = {};
  for (const id of Object.values(BLOCKS)) inv[id] = 0;
  inv.pick = 0;
  return inv;
}

const NEEDS_PICK = new Set([B.stone, B.copper, B.coal, B.cheese]);

export function tryMine(world, inv, x, y, z, { hasPick } = {}) {
  const id = getBlock(world, x, y, z);
  if (id === B.air) return { ok: false, reason: 'empty' };
  if (NEEDS_PICK.has(id) && !hasPick) return { ok: false, reason: 'need-pick' };
  setBlock(world, x, y, z, B.air);
  const drop = id === B.grass ? B.dirt : (id === B.leaf ? null : id);
  if (drop !== null) inv[drop] = (inv[drop] || 0) + 1;
  return { ok: true, id, drop };
}

const NEIGHBORS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

export function tryPlace(world, inv, x, y, z, id) {
  if (!(inv[id] > 0) || id === B.air) return { ok: false, reason: 'no-item' };
  if (getBlock(world, x, y, z) !== B.air) return { ok: false, reason: 'occupied' };
  let supported = false;
  for (const [dx, dy, dz] of NEIGHBORS) {
    if (getBlock(world, x + dx, y + dy, z + dz) !== B.air) { supported = true; break; }
  }
  if (!supported) return { ok: false, reason: 'floating' };
  setBlock(world, x, y, z, id);
  inv[id] -= 1;
  return { ok: true };
}

// ---------- crafting ----------

export function recipes() {
  return [
    { id: 'planks', station: 'hand', in: { [B.log]: 1 }, out: { [B.plank]: 4 } },
    { id: 'sticks', station: 'hand', in: { [B.plank]: 2 }, out: { [B.stick]: 4 } },
    { id: 'workbench', station: 'hand', in: { [B.plank]: 4 }, out: { [B.workbench]: 1 } },
    { id: 'pick', station: 'workbench', in: { [B.stone]: 3, [B.stick]: 2 }, out: { pick: 1 } },
    { id: 'bricks', station: 'workbench', in: { [B.stone]: 2 }, out: { [B.brick]: 2 } },
    { id: 'glass', station: 'workbench', in: { [B.sand]: 2 }, out: { [B.glass]: 2 } },
    { id: 'oven', station: 'workbench', in: { [B.brick]: 4, [B.coal]: 1 }, out: { [B.oven]: 1 } },
    { id: 'panels', station: 'workbench', in: { [B.copper]: 4, [B.glass]: 2, [B.brick]: 4 }, out: { [B.panel]: 8 } },
    { id: 'pizza', station: 'oven', in: { [B.wheat]: 2, [B.cheese]: 1 }, out: { [B.pizza]: 1 } },
  ];
}

function affords(inv, cost) {
  for (const k of Object.keys(cost)) if (!((inv[k] || 0) >= cost[k])) return false;
  return true;
}

export function tryCraft(inv, recipeId, { nearWorkbench, nearOven } = {}) {
  const r = recipes().find((q) => q.id === recipeId);
  if (!r) return { ok: false, reason: 'unknown-recipe' };
  if ((r.station === 'workbench' && !nearWorkbench) || (r.station === 'oven' && !nearOven)) {
    return { ok: false, reason: 'need-station' };
  }
  if (!affords(inv, r.in)) return { ok: false, reason: 'need-materials' };
  for (const k of Object.keys(r.in)) inv[k] -= r.in[k];
  for (const k of Object.keys(r.out)) inv[k] = (inv[k] || 0) + r.out[k];
  return { ok: true };
}

// ---------- stamps ----------

const STAMPS = {
  microcenter: { size: [24, 16, 14], in: { [B.panel]: 8 }, out: 'Microcenter: 24x16x14 panel store with glass front' },
  pizza: { size: [16, 12, 12], in: { [B.oven]: 1, [B.brick]: 4, [B.plank]: 4 }, out: 'Pizza place: 16x12x12 brick shop with an oven' },
};

export function stampCost(kind) {
  const d = STAMPS[kind];
  if (!d) return null;
  return { in: { ...d.in }, out: d.out, size: [...d.size] };
}

// Block id for local cell (lx,ly,lz) of a stamp; lz = 0 is the front (min z).
function stampCell(kind, lx, ly, lz) {
  const [w, h, d] = STAMPS[kind].size;
  const edge = lx === 0 || lx === w - 1 || lz === 0 || lz === d - 1;
  if (kind === 'microcenter') {
    if (ly === 0) return B.brick;
    if (ly === h - 1) return B.panel;
    if (!edge) return B.air;
    if (lz === 0) return (lx >= 10 && lx <= 13) && ly >= 1 && ly <= 10 ? B.air : B.glass;
    return B.panel;
  }
  if (ly === 0) return B.plank;
  if (ly === h - 1) return B.brick;
  if (lx === 12 && lz === 8 && ly === 2) return B.oven;
  if (!edge) return B.air;
  if (lz === 0 && lx >= 6 && lx <= 9 && ly >= 1 && ly <= 8) return B.air;
  return B.brick;
}

export function tryStamp(world, inv, kind, ox, oy, oz) {
  const d = STAMPS[kind];
  if (!d) return { ok: false, reason: 'blocked' };
  if (!affords(inv, d.in)) return { ok: false, reason: 'need-materials' };
  const [w, h, dep] = d.size;
  for (let lz = 0; lz < dep; lz++) for (let ly = 0; ly < h; ly++) for (let lx = 0; lx < w; lx++) {
    const b = getBlock(world, ox + lx, oy + ly, oz + lz);
    if (b !== B.air && b !== B.grass) return { ok: false, reason: 'blocked' };
  }
  for (const k of Object.keys(d.in)) inv[k] -= d.in[k];
  for (let lz = 0; lz < dep; lz++) for (let ly = 0; ly < h; ly++) for (let lx = 0; lx < w; lx++) {
    setBlock(world, ox + lx, oy + ly, oz + lz, stampCell(kind, lx, ly, lz));
  }
  return { ok: true, size: [w, h, dep] };
}
