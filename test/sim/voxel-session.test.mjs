import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../../src/sim/voxel-session.js';
import { BLOCKS, VOXEL_M, columnHeight, getBlock, setBlock } from '../../src/lib/voxel-craft.js';

const B = BLOCKS;

function run(s, seconds, input = {}) {
  for (let i = 0; i < Math.round(seconds * 60); i++) s.update(1 / 60, input);
}

test('start state and snapshot shape', () => {
  const s = createSession({ seed: 5 });
  const snap = s.snapshot();
  assert.equal(snap.player.hp, 1);
  assert.equal(snap.player.x, 4);
  assert.equal(snap.player.z, 8);
  assert.equal(s.outcome, null);
  assert.ok(Array.isArray(snap.hotbar));
  assert.equal(typeof snap.message, 'string');
  assert.deepEqual(Object.keys(snap.near), ['workbench', 'oven']);
  const h = columnHeight(5, 0, 0);
  assert.equal(snap.pete.x, 0);
  assert.equal(snap.pete.y, (h + 1) * VOXEL_M);
  assert.ok(JSON.stringify(snap).length < 5000, 'snapshot has no voxel arrays');
});

test('characters returns the three records', () => {
  const c = createSession({ seed: 1 }).characters();
  assert.deepEqual(c.map((x) => x.id), ['super-colby', 'dumb-bunny', 'perring-parkway-pete']);
  assert.equal(c[0].palette.fur, '#e07a2f');
  assert.equal(c[2].heightM, 1.7);
});

test('gravity lands the player on terrain and jump works', () => {
  const s = createSession({ seed: 5 });
  run(s, 2);
  const y0 = s.snapshot().player.y;
  assert.ok(y0 > 0);
  assert.equal(s.player.onGround, true);
  assert.ok(s.t > 1.9 && s.ticks === 120);
  run(s, 1);
  assert.ok(Math.abs(s.snapshot().player.y - y0) < 1e-6);
  s.update(1 / 60, { jump: true });
  run(s, 0.2);
  assert.ok(s.snapshot().player.y > y0 + 0.2);
  run(s, 2);
  assert.ok(Math.abs(s.snapshot().player.y - y0) < 1e-6);
});

test('walking moves forward (yaw 0 is -z) and yaw/pitch replace the look', () => {
  const s = createSession({ seed: 5 });
  run(s, 1);
  const z0 = s.snapshot().player.z;
  run(s, 0.5, { dy: 1, yaw: 0, pitch: 0.2 });
  const p = s.snapshot().player;
  assert.ok(p.z < z0 - 0.5, `z ${z0} -> ${p.z}`);
  assert.equal(p.yaw, 0);
  assert.equal(p.pitch, 0.2);
  s.update(1 / 60, { yaw: 1.25 });
  assert.equal(s.snapshot().player.yaw, 1.25);
  assert.equal(s.snapshot().player.pitch, 0.2);
});

test('player cannot walk through Pete', () => {
  const s = createSession({ seed: 5 });
  const h = columnHeight(5, 0, 0);
  s.player.x = 0; s.player.z = 3; s.player.y = (h + 3) * VOXEL_M;
  run(s, 3, { dy: 1, yaw: 0 });
  const p = s.snapshot().player;
  assert.ok(p.z > 0.3, `player z ${p.z}`);
});

test('Dumb Bunny follows beyond 2 m and stops within 1.5 m', () => {
  const s = createSession({ seed: 5 });
  const dist = () => Math.hypot(s.buddy.x - s.player.x, s.buddy.z - s.player.z);
  assert.ok(dist() > 2);
  run(s, 4);
  assert.ok(dist() <= 1.6, `dist ${dist()}`);
  assert.ok(dist() >= 1.0);
});

test('mine and place along the look direction', () => {
  const s = createSession({ seed: 5 });
  run(s, 1);
  const p = s.player;
  // build a wall of dirt in front of the player to mine
  const vx = Math.floor(p.x / VOXEL_M), vz = Math.floor((p.z - 0.5) / VOXEL_M);
  const vy = Math.floor((p.y + 0.8) / VOXEL_M);
  setBlock(s.world, vx, vy, vz, B.dirt);
  s.update(0.2, { yaw: 0, pitch: 0, mine: true });
  assert.equal(getBlock(s.world, vx, vy, vz), B.air);
  assert.equal(s.inv[B.dirt], 1);
  assert.match(s.snapshot().message, /dirt/);
  // placing needs a solid neighbor along the ray: place from the dirt
  setBlock(s.world, vx, vy, vz, B.stone);
  s.update(0.2, { yaw: 0, pitch: 0, select: 0, place: true });
  assert.equal(getBlock(s.world, vx, vy, vz + 1), B.dirt);
  assert.equal(s.inv[B.dirt], 0);
});

test('stone needs a pick in the session', () => {
  const s = createSession({ seed: 5 });
  run(s, 1);
  const p = s.player;
  const vx = Math.floor(p.x / VOXEL_M), vz = Math.floor((p.z - 0.5) / VOXEL_M);
  const vy = Math.floor((p.y + 0.8) / VOXEL_M);
  setBlock(s.world, vx, vy, vz, B.stone);
  s.update(0.2, { yaw: 0, pitch: 0, mine: true });
  assert.equal(getBlock(s.world, vx, vy, vz), B.stone);
  s.inv.pick = 1;
  s.update(0.2, { mine: true });
  assert.equal(getBlock(s.world, vx, vy, vz), B.air);
});

test('craft planks by hand; workbench recipes need a nearby workbench', () => {
  const s = createSession({ seed: 5 });
  s.inv[B.log] = 1;
  s.update(0.2, { craft: true, recipe: 'planks' });
  assert.equal(s.inv[B.plank], 4);
  s.inv[B.stone] = 3; s.inv[B.stick] = 2;
  s.update(0.2, { craft: true, recipe: 'pick' });
  assert.equal(s.inv.pick, 0);
  assert.equal(s.snapshot().near.workbench, false);
  // place a workbench next to the player
  const p = s.player;
  s.stations.push({ x: Math.floor(p.x / VOXEL_M) + 2, y: Math.floor(p.y / VOXEL_M), z: Math.floor(p.z / VOXEL_M), id: B.workbench });
  setBlock(s.world, s.stations[0].x, s.stations[0].y, s.stations[0].z, B.workbench);
  assert.equal(s.snapshot().near.workbench, true);
  s.update(0.2, { craft: true, recipe: 'pick' });
  assert.equal(s.inv.pick, 1);
});

test('stamp microcenter builds a shop and spends 8 panels', () => {
  const s = createSession({ seed: 5 });
  run(s, 1);
  s.update(0.2, { stamp: 'microcenter' });
  assert.equal(s.inv[B.panel], 0);
  s.inv[B.panel] = 8;
  s.update(0.2, { stamp: 'microcenter' });
  assert.equal(s.inv[B.panel], 0);
  const cells = s.sampleTerrain(20);
  assert.ok(cells.some((c) => c.id === B.glass));
  assert.ok(cells.some((c) => c.id === B.panel));
  assert.match(s.snapshot().message, /Microcenter/);
});

test('sampleTerrain: capped, no air, voxel coords near the player', () => {
  const s = createSession({ seed: 5 });
  run(s, 1);
  const t = s.sampleTerrain(12);
  assert.ok(t.length > 100 && t.length <= 12000);
  assert.ok(t.every((c) => c.id !== 0 && Number.isInteger(c.x)));
  assert.ok(s.sampleTerrain(36).length <= 12000);
});

test('clone then update does not change the original', () => {
  const s = createSession({ seed: 5 });
  run(s, 1);
  const before = JSON.stringify(s.snapshot());
  const t0 = s.t;
  const c = s.clone();
  assert.equal(JSON.stringify(c.snapshot()), before);
  const p = c.player;
  setBlock(c.world, Math.floor(p.x / VOXEL_M), 50, Math.floor(p.z / VOXEL_M), B.glass);
  run(c, 1, { dy: 1, yaw: 0.5 });
  c.inv[B.dirt] = 9;
  assert.equal(JSON.stringify(s.snapshot()), before);
  assert.equal(s.t, t0);
  assert.equal(getBlock(s.world, Math.floor(p.x / VOXEL_M), 50, Math.floor(p.z / VOXEL_M)), B.air);
  assert.equal(s.inv[B.dirt], 0);
  assert.ok(c.t > s.t);
});

test('deterministic from seed', () => {
  const a = createSession({ seed: 11 }), b = createSession({ seed: 11 });
  run(a, 2, { dy: 1 }); run(b, 2, { dy: 1 });
  assert.equal(JSON.stringify(a.snapshot()), JSON.stringify(b.snapshot()));
});
