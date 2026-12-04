import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VOXEL_M, PARKWAY_HALF_LENGTH, BLOCKS, BLOCK_COLOR, createWorld, getBlock, setBlock, columnHeight, createInventory,
  tryMine, tryPlace, recipes, tryCraft, stampCost, tryStamp,
} from '../../src/lib/voxel-craft.js';

const B = BLOCKS;

function grassColumn(w, seed) {
  for (let x = 6; x < 80; x++) {
    const h = columnHeight(seed, x, 6);
    if (getBlock(w, x, h, 6) === B.grass) return { x, y: h, z: 6 };
  }
  throw new Error('no grass column');
}

test('constants and colors', () => {
  assert.equal(VOXEL_M, 0.0625);
  assert.equal(B.air, 0); assert.equal(B.panel, 20); assert.equal(B.workbench, 17);
  for (const id of Object.values(B)) if (id !== 0) assert.match(BLOCK_COLOR[id], /^#[0-9a-f]{6}$/);
  assert.equal(BLOCK_COLOR[0], undefined);
});

test('same seed gives same height and block at (0,4,0)', () => {
  const a = createWorld(42), b = createWorld(42);
  for (let x = -10; x < 10; x++) assert.equal(columnHeight(42, x, 3), columnHeight(42, x, 3));
  assert.equal(getBlock(a, 0, 4, 0), getBlock(b, 0, 4, 0));
  assert.equal(getBlock(a, 0, 4, 0) !== B.air, true);
  for (let x = -30; x < 30; x++) {
    const h = columnHeight(42, x, 5);
    assert.ok(h >= 16 && h <= 32);
    assert.equal(getBlock(a, x, h, 5), getBlock(b, x, h, 5));
  }
  assert.equal(getBlock(a, 3, -7, 3) !== B.air, true);
});

test('chunk generation is order independent and edits persist', () => {
  const a = createWorld(7), b = createWorld(7);
  const far = getBlock(a, 100, 9, -100);
  getBlock(b, 0, 0, 0);
  assert.equal(getBlock(b, 100, 9, -100), far);
  setBlock(a, 1, 30, 1, B.glass);
  assert.equal(getBlock(a, 1, 30, 1), B.glass);
  assert.equal(getBlock(a, -1, 30, -1), B.air);
});

test('parkway brick road and clear Pete stand', () => {
  const w = createWorld(9);
  for (const x of [-PARKWAY_HALF_LENGTH, -5, 0, PARKWAY_HALF_LENGTH]) assert.equal(getBlock(w, x, columnHeight(9, x, 0), 0), B.brick);
  assert.equal(getBlock(w, PARKWAY_HALF_LENGTH + 1, columnHeight(9, PARKWAY_HALF_LENGTH + 1, 0), 0) === B.brick, false);
  assert.equal(getBlock(w, 0, columnHeight(9, 0, 0) + 1, 0), B.air);
});

test('createInventory has zero counts and pick', () => {
  const inv = createInventory();
  for (const id of Object.values(B)) assert.equal(inv[id], 0);
  assert.equal(inv.pick, 0);
});

test('mine air is empty; grass drops dirt and leaves air', () => {
  const w = createWorld(1), inv = createInventory();
  assert.deepEqual(tryMine(w, inv, 0, 60, 0, { hasPick: false }), { ok: false, reason: 'empty' });
  const g = grassColumn(w, 1);
  const r = tryMine(w, inv, g.x, g.y, g.z, { hasPick: false });
  assert.equal(r.ok, true);
  assert.equal(inv[B.dirt], 1);
  assert.equal(getBlock(w, g.x, g.y, g.z), B.air);
});

test('stone needs a pick, then mines', () => {
  const w = createWorld(1), inv = createInventory();
  setBlock(w, 2, 40, 2, B.stone);
  assert.deepEqual(tryMine(w, inv, 2, 40, 2, { hasPick: false }), { ok: false, reason: 'need-pick' });
  assert.equal(getBlock(w, 2, 40, 2), B.stone);
  inv.pick = 1;
  assert.equal(tryMine(w, inv, 2, 40, 2, { hasPick: inv.pick > 0 }).ok, true);
  assert.equal(inv[B.stone], 1);
  assert.equal(getBlock(w, 2, 40, 2), B.air);
  inv.pick = 0;
  for (const id of [B.copper, B.coal, B.cheese]) {
    setBlock(w, 2, 40, 2, id);
    assert.equal(tryMine(w, inv, 2, 40, 2, { hasPick: false }).reason, 'need-pick');
  }
});

test('leaves drop nothing; other blocks drop themselves', () => {
  const w = createWorld(1), inv = createInventory();
  setBlock(w, 2, 40, 2, B.leaf);
  assert.equal(tryMine(w, inv, 2, 40, 2, { hasPick: false }).ok, true);
  assert.equal(inv[B.leaf], 0);
  setBlock(w, 2, 40, 2, B.log);
  tryMine(w, inv, 2, 40, 2, { hasPick: false });
  assert.equal(inv[B.log], 1);
});

test('place spends one; zero, solid, and floating fail', () => {
  const w = createWorld(1), inv = createInventory();
  setBlock(w, 5, 40, 5, B.stone);
  assert.deepEqual(tryPlace(w, inv, 5, 41, 5, B.plank), { ok: false, reason: 'no-item' });
  inv[B.plank] = 2;
  assert.deepEqual(tryPlace(w, inv, 5, 41, 5, B.plank), { ok: true });
  assert.equal(inv[B.plank], 1);
  assert.equal(getBlock(w, 5, 41, 5), B.plank);
  assert.deepEqual(tryPlace(w, inv, 5, 40, 5, B.plank), { ok: false, reason: 'occupied' });
  assert.deepEqual(tryPlace(w, inv, 20, 45, 20, B.plank), { ok: false, reason: 'floating' });
  assert.equal(inv[B.plank], 1);
});

test('recipes match the contract', () => {
  const r = Object.fromEntries(recipes().map((q) => [q.id, q]));
  assert.deepEqual(Object.keys(r), ['planks', 'sticks', 'workbench', 'pick', 'bricks', 'glass', 'oven', 'panels', 'pizza']);
  assert.deepEqual(r.pick.in, { [B.stone]: 3, [B.stick]: 2 });
  assert.deepEqual(r.pick.out, { pick: 1 });
  assert.equal(r.pick.station, 'workbench');
  assert.equal(r.pizza.station, 'oven');
  assert.equal(r.planks.station, 'hand');
  assert.deepEqual(r.panels.out, { [B.panel]: 8 });
});

test('planks turns 1 log into 4 plank', () => {
  const inv = createInventory();
  assert.equal(tryCraft(inv, 'planks', {}).reason, 'need-materials');
  inv[B.log] = 1;
  assert.deepEqual(tryCraft(inv, 'planks', {}), { ok: true });
  assert.equal(inv[B.log], 0);
  assert.equal(inv[B.plank], 4);
});

test('workbench-station recipes need a workbench; pizza needs an oven', () => {
  const inv = createInventory();
  inv[B.stone] = 3; inv[B.stick] = 2;
  assert.deepEqual(tryCraft(inv, 'pick', { nearWorkbench: false }), { ok: false, reason: 'need-station' });
  assert.equal(inv[B.stone], 3);
  assert.deepEqual(tryCraft(inv, 'pick', { nearWorkbench: true }), { ok: true });
  assert.equal(inv.pick, 1);
  assert.equal(inv[B.stone], 0);
  inv[B.wheat] = 2; inv[B.cheese] = 1;
  assert.deepEqual(tryCraft(inv, 'pizza', { nearOven: false }), { ok: false, reason: 'need-station' });
  assert.deepEqual(tryCraft(inv, 'pizza', { nearOven: true }), { ok: true });
  assert.equal(inv[B.pizza], 1);
  assert.equal(tryCraft(inv, 'bricks', { nearWorkbench: true }).reason, 'need-materials');
  assert.equal(tryCraft(inv, 'workbench', {}).reason, 'need-materials');
});

test('microcenter stamp: glass inside footprint; no panels is need-materials', () => {
  const w = createWorld(3), inv = createInventory();
  assert.deepEqual(tryStamp(w, inv, 'microcenter', 0, 40, 40), { ok: false, reason: 'need-materials' });
  inv[B.panel] = 8;
  const res = tryStamp(w, inv, 'microcenter', 0, 40, 40);
  assert.equal(res.ok, true);
  assert.equal(inv[B.panel], 0);
  let glass = 0, panel = 0;
  for (let z = 40; z < 54; z++) for (let y = 40; y < 56; y++) for (let x = 0; x < 24; x++) {
    const b = getBlock(w, x, y, z);
    if (b === B.glass) glass++;
    if (b === B.panel) panel++;
  }
  assert.ok(glass > 0 && panel > 0);
  assert.equal(getBlock(w, 11, 42, 40), B.air); // door
  assert.equal(getBlock(w, 3, 40, 43), B.brick); // floor
});

test('stamp is blocked by solid terrain, and pizza shop works', () => {
  const w = createWorld(3), inv = createInventory();
  inv[B.panel] = 8;
  assert.deepEqual(tryStamp(w, inv, 'microcenter', 0, -5, 40), { ok: false, reason: 'blocked' });
  assert.equal(inv[B.panel], 8);
  assert.deepEqual(tryStamp(w, inv, 'pizza', 0, 40, 40), { ok: false, reason: 'need-materials' });
  inv[B.oven] = 1; inv[B.brick] = 4; inv[B.plank] = 4;
  assert.equal(tryStamp(w, inv, 'pizza', 0, 40, 40).ok, true);
  assert.equal(inv[B.oven], 0);
  assert.equal(getBlock(w, 12, 42, 48), B.oven);
  assert.equal(getBlock(w, 3, 40, 42), B.plank);
});

test('stampCost', () => {
  assert.deepEqual(stampCost('microcenter').in, { [B.panel]: 8 });
  assert.deepEqual(stampCost('pizza').in, { [B.oven]: 1, [B.brick]: 4, [B.plank]: 4 });
  assert.equal(stampCost('nope'), null);
});
