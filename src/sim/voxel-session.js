// Microblocks play session (pure, deterministic, no DOM). See ARCHITECTURE.md "Session".
//
// Units: positions in snapshot()/characters are METRES (feet position for characters). Voxel coords are
// floor(metres / VOXEL_M). sampleTerrain() returns integer VOXEL coords.
// Axes: y is up. yaw 0 looks toward -z, forward = (-sin yaw, -cos yaw), right = (cos yaw, -sin yaw).
// pitch > 0 looks up. Start: player (4, h+2 voxels, 8) m, bunny (6, h+1 voxels, 10) m, Pete at the parkway
// stand (0, surface+1 voxels, 0) m.
// input: { dx, dy, jump, yaw, pitch, mine, place, craft, recipe, stamp, select }
//   yaw/pitch (numbers) REPLACE the session look. select = hotbar index 0..8 (optional).
//   mine/place/craft/stamp share a 0.15 s cooldown so held keys do not flood.

import {
  VOXEL_M, BLOCKS, BLOCK_COLOR, createWorld, cloneWorld, getBlock, setBlock, columnHeight,
  createInventory, tryMine, tryPlace, recipes, tryCraft, stampCost, tryStamp, blockName,
} from '../lib/voxel-craft.js';

const CHARACTERS = [
  { id: 'super-colby', name: 'Super Colby', role: 'player', species: 'orange tabby cat', heightM: 1.0,
    palette: { fur: '#e07a2f', ink: '#1a1420', eye: '#7ec8e3' } },
  { id: 'dumb-bunny', name: 'Dumb Bunny', role: 'companion', species: 'rubber-face plush rabbit', heightM: 0.9,
    palette: { fur: '#f4e4c4', ink: '#2a241c', nose: '#e07070' } },
  { id: 'perring-parkway-pete', name: 'Perring Parkway Pete', role: 'boss', species: 'road-rage rat', heightM: 1.7,
    palette: { fur: '#6b5344', ink: '#1a1210', eye: '#c42828', scrap: '#8a8f98' } },
];

const HOTBAR_IDS = [BLOCKS.dirt, BLOCKS.stone, BLOCKS.log, BLOCKS.plank, BLOCKS.brick, BLOCKS.glass,
  BLOCKS.panel, BLOCKS.workbench, BLOCKS.oven];

const GRAVITY = 20, JUMP_V = 5.5, WALK = 3, BUNNY_SPEED = 2.6;
const STEP_UP = VOXEL_M * 2;
const MAX_SLICE = 1 / 60;
const REACH_M = 4, COOLDOWN = 0.15, NEAR_M = 2.5, EYE = 0.8;
const PLAYER = { hw: 0.2, h: 0.9 };
const BUNNY = { hw: 0.15, h: 0.6 };
const PETE = { hw: 0.3, h: 1.7 };
const EPS = 1e-9;

export function characters() { return JSON.parse(JSON.stringify(CHARACTERS)); }

function num(v) { return typeof v === 'number' && Number.isFinite(v); }

export class VoxelSession {
  constructor(seed) {
    this.seed = seed;
    this.t = 0;
    this.ticks = 0;
    this.outcome = null;
    this.world = createWorld(seed);
    this.inv = createInventory();
    this.selected = 0;
    this.message = 'Mine, craft, build.';
    this.messageT = 3;
    this.cool = 0;
    this.stations = [];
    this.buddyMoving = false;
    const hAt = (x, z) => columnHeight(seed, Math.floor(x / VOXEL_M), Math.floor(z / VOXEL_M));
    const hp = columnHeight(seed, 0, 0);
    this.pete = { x: 0, y: (hp + 1) * VOXEL_M, z: 0 };
    this.player = { x: 4, y: (hAt(4, 8) + 2) * VOXEL_M, z: 8, vy: 0, onGround: false, yaw: 0, pitch: 0 };
    this.buddy = { x: 6, y: (hAt(6, 10) + 1) * VOXEL_M, z: 10, vy: 0, onGround: true };
    this.lift(this.player, PLAYER);
    this.lift(this.buddy, BUNNY);
  }

  // ----- collision -----
  solidAt(x, y, z) { return getBlock(this.world, x, y, z) !== BLOCKS.air; }

  collides(b, box) {
    const x0 = Math.floor((b.x - box.hw) / VOXEL_M), x1 = Math.floor((b.x + box.hw - EPS) / VOXEL_M);
    const y0 = Math.floor(b.y / VOXEL_M), y1 = Math.floor((b.y + box.h - EPS) / VOXEL_M);
    const z0 = Math.floor((b.z - box.hw) / VOXEL_M), z1 = Math.floor((b.z + box.hw - EPS) / VOXEL_M);
    for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (this.solidAt(x, y, z)) return true;
    }
    return this.hitsPete(b, box);
  }

  hitsPete(b, box) {
    const p = this.pete;
    return Math.abs(b.x - p.x) < box.hw + PETE.hw && Math.abs(b.z - p.z) < box.hw + PETE.hw
      && b.y < p.y + PETE.h && b.y + box.h > p.y;
  }

  lift(b, box) {
    for (let i = 0; i < 200 && this.collides(b, box); i++) b.y += VOXEL_M;
  }

  moveBody(b, box, vx, vz, dt, jump) {
    let blocked = false;
    for (const axis of ['x', 'z']) {
      const d = (axis === 'x' ? vx : vz) * dt;
      if (d === 0) continue;
      const old = b[axis];
      b[axis] = old + d;
      if (this.collides(b, box)) {
        let stepped = false;
        if (b.onGround) {
          const y0 = b.y;
          for (let h = VOXEL_M; h <= STEP_UP + EPS; h += VOXEL_M) {
            b.y = y0 + h;
            if (!this.collides(b, box)) { stepped = true; break; }
          }
          if (!stepped) b.y = y0;
        }
        if (!stepped) { b[axis] = old; blocked = true; }
      }
    }
    if (jump && b.onGround) { b.vy = JUMP_V; b.onGround = false; }
    b.vy -= GRAVITY * dt;
    const oldY = b.y;
    b.y = oldY + b.vy * dt;
    b.onGround = false;
    if (this.collides(b, box)) {
      if (b.vy < 0) {
        const row = Math.floor(b.y / VOXEL_M);
        b.y = (row + 1) * VOXEL_M;
        if (this.collides(b, box)) b.y = oldY;
        b.onGround = true;
      } else {
        b.y = oldY;
      }
      b.vy = 0;
    }
    return blocked;
  }

  // ----- look / ray -----
  forward() { const p = this.player; return [-Math.sin(p.yaw), -Math.cos(p.yaw)]; }

  ray() {
    const p = this.player, cp = Math.cos(p.pitch);
    const dir = [-Math.sin(p.yaw) * cp, Math.sin(p.pitch), -Math.cos(p.yaw) * cp];
    const o = [p.x, p.y + EYE, p.z];
    let prev = null;
    for (let d = VOXEL_M; d <= REACH_M + EPS; d += VOXEL_M) {
      const v = [Math.floor((o[0] + dir[0] * d) / VOXEL_M), Math.floor((o[1] + dir[1] * d) / VOXEL_M), Math.floor((o[2] + dir[2] * d) / VOXEL_M)];
      if (prev && v[0] === prev[0] && v[1] === prev[1] && v[2] === prev[2]) continue;
      if (this.solidAt(v[0], v[1], v[2])) return { hit: v, prev };
      prev = v;
    }
    return { hit: null, prev };
  }

  say(msg) { this.message = msg; this.messageT = 3; }

  near() {
    const p = this.player, cx = p.x, cy = p.y + PLAYER.h / 2, cz = p.z;
    this.stations = this.stations.filter((s) => getBlock(this.world, s.x, s.y, s.z) === s.id);
    const r = { workbench: false, oven: false };
    for (const s of this.stations) {
      const dx = (s.x + 0.5) * VOXEL_M - cx, dy = (s.y + 0.5) * VOXEL_M - cy, dz = (s.z + 0.5) * VOXEL_M - cz;
      if (Math.hypot(dx, dy, dz) <= NEAR_M) {
        if (s.id === BLOCKS.workbench) r.workbench = true;
        if (s.id === BLOCKS.oven) r.oven = true;
      }
    }
    return r;
  }

  noteStation(x, y, z, id) {
    if (id === BLOCKS.workbench || id === BLOCKS.oven) this.stations.push({ x, y, z, id });
  }

  // ----- actions -----
  doMine() {
    const { hit } = this.ray();
    if (!hit) return this.say('Nothing to mine.');
    const r = tryMine(this.world, this.inv, hit[0], hit[1], hit[2], { hasPick: this.inv.pick > 0 });
    if (r.ok) this.say(r.drop === null ? 'Leaves crumble.' : `Mined ${blockName(r.drop)}.`);
    else this.say(r.reason === 'need-pick' ? 'Need a pick for that.' : 'Nothing to mine.');
  }

  doPlace() {
    const id = HOTBAR_IDS[this.selected];
    const { hit, prev } = this.ray();
    if (!hit || !prev) return this.say('Nothing to place against.');
    const box = { x: (prev[0] + 0.5) * VOXEL_M, y: prev[1] * VOXEL_M, z: (prev[2] + 0.5) * VOXEL_M };
    const cell = { hw: VOXEL_M / 2, h: VOXEL_M };
    const p = this.player;
    if (Math.abs(box.x - p.x) < cell.hw + PLAYER.hw && Math.abs(box.z - p.z) < cell.hw + PLAYER.hw
      && box.y < p.y + PLAYER.h && box.y + VOXEL_M > p.y) return this.say('You are in the way.');
    const r = tryPlace(this.world, this.inv, prev[0], prev[1], prev[2], id);
    if (r.ok) { this.noteStation(prev[0], prev[1], prev[2], id); this.say(`Placed ${blockName(id)}.`); }
    else this.say(r.reason === 'no-item' ? `No ${blockName(id)} left.` : 'Cannot place there.');
  }

  doCraft(recipeId) {
    const near = this.near();
    const opts = { nearWorkbench: near.workbench, nearOven: near.oven };
    if (recipeId) {
      const r = tryCraft(this.inv, recipeId, opts);
      if (r.ok) return this.say(`Crafted ${recipeId}.`);
      return this.say(r.reason === 'need-station' ? 'Need a nearby station.' : r.reason === 'need-materials' ? 'Not enough materials.' : 'Unknown recipe.');
    }
    for (const rec of recipes()) {
      const r = tryCraft(this.inv, rec.id, opts);
      if (r.ok) return this.say(`Crafted ${rec.id}.`);
    }
    this.say('Nothing to craft.');
  }

  doStamp(kind) {
    const cost = stampCost(kind);
    if (!cost) return this.say('Unknown blueprint.');
    const [w, h, d] = cost.size;
    const p = this.player, [fx, fz] = this.forward();
    const cx = Math.floor(p.x / VOXEL_M) + fx * (6 + w / 2), cz = Math.floor(p.z / VOXEL_M) + fz * (6 + d / 2);
    const ox = Math.round(cx - w / 2), oz = Math.round(cz - d / 2);
    let top = -Infinity;
    for (let z = oz; z < oz + d; z++) for (let x = ox; x < ox + w; x++) top = Math.max(top, columnHeight(this.seed, x, z));
    let res = null;
    for (let k = 1; k <= 12; k++) {
      res = tryStamp(this.world, this.inv, kind, ox, top + k, oz);
      if (res.ok || res.reason !== 'blocked') { if (res.ok) this.afterStamp(kind, ox, top + k, oz, w, h, d); break; }
    }
    if (res.ok) this.say(`Built ${kind === 'pizza' ? 'pizza place' : 'Microcenter'}.`);
    else this.say(res.reason === 'need-materials' ? 'Not enough materials to build.' : 'No room to build there.');
  }

  afterStamp(kind, ox, oy, oz, w, h, d) {
    if (kind === 'pizza') this.noteStation(ox + 6, oy + 1, oz + 4, BLOCKS.oven);
    this.lift(this.player, PLAYER);
    this.lift(this.buddy, BUNNY);
  }

  // ----- tick -----
  update(dt, input = {}) {
    if (!num(dt) || dt <= 0) return;
    const p = this.player;
    if (num(input.yaw)) p.yaw = input.yaw;
    if (num(input.pitch)) p.pitch = Math.max(-1.5, Math.min(1.5, input.pitch));
    if (Number.isInteger(input.select) && input.select >= 0 && input.select < HOTBAR_IDS.length) this.selected = input.select;

    let remaining = dt, first = true;
    while (remaining > 1e-9) {
      const step = Math.min(MAX_SLICE, remaining);
      remaining -= step;
      this.cool = Math.max(0, this.cool - step);
      this.messageT -= step;
      this.stepPlayer(step, input, first);
      this.stepBuddy(step);
      first = false;
    }
    if (this.messageT <= 0 && this.message) this.message = '';

    if (this.cool <= 0) {
      let acted = true;
      if (input.mine) this.doMine();
      else if (input.place) this.doPlace();
      else if (input.craft) this.doCraft(input.recipe);
      else if (input.stamp === 'microcenter' || input.stamp === 'pizza') this.doStamp(input.stamp);
      else acted = false;
      if (acted) this.cool = COOLDOWN;
    }
    this.t += dt;
    this.ticks += 1;
  }

  stepPlayer(dt, input) {
    const p = this.player;
    const dx = num(input.dx) ? Math.max(-1, Math.min(1, input.dx)) : 0;
    const dy = num(input.dy) ? Math.max(-1, Math.min(1, input.dy)) : 0;
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
    let vx = fx * dy + rx * dx, vz = fz * dy + rz * dx;
    const m = Math.hypot(vx, vz);
    if (m > 1) { vx /= m; vz /= m; }
    this.moveBody(p, PLAYER, vx * WALK, vz * WALK, dt, !!input.jump);
  }

  stepBuddy(dt) {
    const b = this.buddy, p = this.player;
    const dx = p.x - b.x, dz = p.z - b.z, dist = Math.hypot(dx, dz);
    if (dist > 2) this.buddyMoving = true;
    else if (dist < 1.5) this.buddyMoving = false;
    let vx = 0, vz = 0;
    if (this.buddyMoving && dist > 1e-6) { vx = (dx / dist) * BUNNY_SPEED; vz = (dz / dist) * BUNNY_SPEED; }
    const blocked = this.moveBody(b, BUNNY, vx, vz, dt, false);
    if (blocked && b.onGround) { b.vy = JUMP_V; b.onGround = false; }
  }

  // ----- views -----
  hotbar() {
    return HOTBAR_IDS.map((id) => ({ id, name: blockName(id), color: BLOCK_COLOR[id], count: this.inv[id] || 0 }));
  }

  snapshot() {
    const p = this.player, b = this.buddy, q = this.pete;
    return {
      player: { x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, hp: 1 },
      buddy: { x: b.x, y: b.y, z: b.z },
      pete: { x: q.x, y: q.y, z: q.z },
      hotbar: this.hotbar(),
      selected: this.selected,
      message: this.message,
      near: this.near(),
      inventory: { ...this.inv },
      pick: this.inv.pick > 0,
    };
  }

  // Non-air voxels within `radius` voxels of the player that touch air (hidden interior voxels are skipped),
  // nearest first, capped at 12000. Entries are { x, y, z, id } in voxel coords.
  sampleTerrain(radius = 16) {
    const R = Math.max(0, Math.min(40, Math.floor(radius)));
    const p = this.player;
    const cx = Math.floor(p.x / VOXEL_M), cy = Math.floor((p.y + PLAYER.h / 2) / VOXEL_M), cz = Math.floor(p.z / VOXEL_M);
    const n = 2 * R + 3, ids = new Uint8Array(n * n * n);
    const at = (i, j, k) => i + n * (j + n * k);
    for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      ids[at(i, j, k)] = getBlock(this.world, cx - R - 1 + i, cy - R - 1 + j, cz - R - 1 + k);
    }
    const out = [];
    for (let k = 1; k <= 2 * R + 1; k++) for (let j = 1; j <= 2 * R + 1; j++) for (let i = 1; i <= 2 * R + 1; i++) {
      const id = ids[at(i, j, k)];
      if (id === BLOCKS.air) continue;
      if (ids[at(i + 1, j, k)] && ids[at(i - 1, j, k)] && ids[at(i, j + 1, k)] && ids[at(i, j - 1, k)]
        && ids[at(i, j, k + 1)] && ids[at(i, j, k - 1)]) continue;
      const x = cx - R + i - 1, y = cy - R + j - 1, z = cz - R + k - 1;
      out.push({ x, y, z, id, d: (x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2 });
    }
    out.sort((a, b) => a.d - b.d);
    if (out.length > 12000) out.length = 12000;
    return out.map(({ x, y, z, id }) => ({ x, y, z, id }));
  }

  characters() { return characters(); }

  clone() {
    const c = Object.create(VoxelSession.prototype);
    Object.assign(c, this);
    c.world = cloneWorld(this.world);
    c.inv = { ...this.inv };
    c.stations = this.stations.map((s) => ({ ...s }));
    c.player = { ...this.player };
    c.buddy = { ...this.buddy };
    c.pete = { ...this.pete };
    return c;
  }
}

export function createSession({ seed } = {}) {
  return new VoxelSession(seed ?? 1);
}
