// Canvas 2D voxel view (no DOM lookups, no deps). Projects session.sampleTerrain() voxels through a camera 3 m behind
// Super Colby, draws far-to-near, and draws the three characters as stacks of filled rects. Metres in, pixels out.
import { BLOCK_COLOR, VOXEL_M } from '../lib/voxel-craft.js';
import { CHARACTERS } from '../content/characters.js';

export const VIEW_W = 640, VIEW_H = 360;
const FOCAL = 340;            // pixels per (metre / metre of depth)
const BEHIND_M = 3;           // camera distance behind the player
const EYE_M = 0.9;            // camera height above the player's feet
const FOG_M = 8;              // depth at which a voxel is fully fogged
const SAMPLE_R = 36;          // voxels; 36 * 0.0625 m = 2.25 m of fine blocks
const SKY_TOP = '#6fb4e8', SKY_BOT = '#cfe8f5', FOG = [207, 232, 245];

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const RGB = {}; // block id -> [r,g,b]
function rgbOf(id) { return RGB[id] || (RGB[id] = hex(BLOCK_COLOR[id] || '#ff00ff')); }
const css = (r, g, b) => `rgb(${r | 0},${g | 0},${b | 0})`;
function hash3(x, y, z) { let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) & 255) / 255; }

// Character stacks: [x, y, w, h, colorKey] in metres, x centred on the feet, y up from the feet.
const RIGS = {
  // Colby is seen from behind (we follow him): ears, striped back, tail. No emblem.
  'super-colby': [
    [0.14, 0.10, 0.08, 0.30, 'fur'], [0.18, 0.36, 0.08, 0.26, 'fur'], [0.18, 0.60, 0.08, 0.08, 'ink'],
    [-0.17, 0, 0.12, 0.30, 'fur'], [0.05, 0, 0.12, 0.30, 'fur'], [-0.17, 0, 0.12, 0.05, 'ink'], [0.05, 0, 0.12, 0.05, 'ink'],
    [-0.20, 0.28, 0.40, 0.36, 'fur'], [-0.20, 0.38, 0.40, 0.04, 'ink'], [-0.20, 0.50, 0.40, 0.04, 'ink'],
    [-0.22, 0.62, 0.44, 0.30, 'fur'], [-0.04, 0.80, 0.08, 0.12, 'ink'],
    [-0.22, 0.90, 0.12, 0.10, 'fur'], [0.10, 0.90, 0.12, 0.10, 'fur'],
  ],
  'dumb-bunny': [
    [-0.16, 0, 0.12, 0.14, 'fur'], [0.04, 0, 0.12, 0.14, 'fur'],
    [-0.20, 0.12, 0.40, 0.34, 'fur'], [-0.10, 0.20, 0.20, 0.18, 'fur2'],
    [-0.22, 0.44, 0.44, 0.28, 'fur'],
    [-0.14, 0.56, 0.08, 0.08, 'ink'], [0.06, 0.56, 0.08, 0.08, 'ink'], [-0.05, 0.49, 0.10, 0.06, 'nose'],
    [-0.18, 0.70, 0.10, 0.20, 'fur'], [0.08, 0.70, 0.10, 0.20, 'fur'], [-0.15, 0.72, 0.04, 0.14, 'nose'], [0.11, 0.72, 0.04, 0.14, 'nose'],
  ],
  'perring-parkway-pete': [
    [-0.26, 0, 0.20, 0.50, 'ink'], [0.06, 0, 0.20, 0.50, 'ink'], [-0.26, 0, 0.20, 0.08, 'scrap'], [0.06, 0, 0.20, 0.08, 'scrap'],
    [-0.34, 0.48, 0.68, 0.64, 'fur'], [-0.34, 1.00, 0.68, 0.12, 'scrap'], [-0.20, 0.62, 0.40, 0.08, 'scrap'],
    [-0.50, 0.60, 0.16, 0.50, 'fur'], [0.34, 0.60, 0.16, 0.50, 'fur'], [-0.54, 1.04, 0.24, 0.10, 'scrap'], [0.30, 1.04, 0.24, 0.10, 'scrap'],
    [-0.30, 1.10, 0.60, 0.46, 'fur'],
    [-0.20, 1.32, 0.12, 0.10, 'eye'], [0.08, 0.0 + 1.32, 0.12, 0.10, 'eye'], [-0.20, 1.40, 0.14, 0.04, 'ink'], [0.06, 1.40, 0.14, 0.04, 'ink'],
    [-0.06, 1.18, 0.12, 0.08, 'ink'],
    [-0.30, 1.54, 0.16, 0.16, 'fur'], [0.14, 1.54, 0.16, 0.16, 'fur'],
    [0.36, 0.08, 0.30, 0.06, 'scrap'],
  ],
};

function project(cam, x, y, z) {
  const rx = x - cam.x, ry = y - cam.y, rz = z - cam.z;
  const zc = rx * cam.f[0] + ry * cam.f[1] + rz * cam.f[2];
  const xc = rx * cam.r[0] + rz * cam.r[2];
  const yc = rx * cam.u[0] + ry * cam.u[1] + rz * cam.u[2];
  return { zc, sx: VIEW_W / 2 + (xc / zc) * FOCAL, sy: VIEW_H / 2 - (yc / zc) * FOCAL };
}

export function makeCamera(player) {
  const sy = Math.sin(player.yaw), cy = Math.cos(player.yaw), sp = Math.sin(player.pitch), cp = Math.cos(player.pitch);
  const f = [-sy * cp, sp, -cy * cp], r = [cy, 0, -sy], u = [sy * sp, cp, cy * sp];
  return { x: player.x + sy * BEHIND_M, y: player.y + EYE_M, z: player.z + cy * BEHIND_M, f, r, u };
}

function rigPalette(rec) {
  const p = { ...rec.palette };
  p.fur2 = p.fur2 || p.fur; p.nose = p.nose || p.ink; p.eye = p.eye || p.ink; p.scrap = p.scrap || p.ink;
  return p;
}

function drawChar(g, cam, rec, pos) {
  const rig = RIGS[rec.id]; if (!rig) return;
  const pal = rigPalette(rec);
  const p = project(cam, pos.x, pos.y, pos.z);
  if (p.zc < 0.2) return;
  const s = FOCAL / p.zc; // pixels per metre at this depth
  g.fillStyle = 'rgba(0,0,0,0.28)'; g.fillRect(Math.round(p.sx - 0.3 * s), Math.round(p.sy - 0.02 * s), Math.max(2, Math.round(0.6 * s)), Math.max(1, Math.round(0.06 * s)));
  for (const [x, y, w, h, k] of rig) {
    const x0 = Math.round(p.sx + x * s), x1 = Math.round(p.sx + (x + w) * s), y1 = Math.round(p.sy - y * s), y0 = Math.round(p.sy - (y + h) * s);
    g.fillStyle = pal[k] || k;
    g.fillRect(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0));
  }
}

function drawSky(g) {
  const bands = 9;
  for (let i = 0; i < bands; i++) {
    const a = hex(SKY_TOP), b = hex(SKY_BOT), t = i / (bands - 1);
    g.fillStyle = css(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
    g.fillRect(0, Math.floor((i * VIEW_H) / bands), VIEW_W, Math.ceil(VIEW_H / bands) + 1);
  }
}

// Draws the world + characters. `session` is a voxel session; `chars` = session.characters() (palettes) or undefined.
export function renderWorld(g, session, chars) {
  const snap = session.snapshot();
  const cam = makeCamera(snap.player);
  drawSky(g);
  const recs = chars && chars.length ? chars : CHARACTERS;
  const byId = Object.fromEntries(recs.map((c) => [c.id, c]));
  const items = [];
  for (const v of session.sampleTerrain(SAMPLE_R)) {
    const p = project(cam, (v.x + 0.5) * VOXEL_M, (v.y + 0.5) * VOXEL_M, (v.z + 0.5) * VOXEL_M);
    if (p.zc < 0.15) continue;
    const half = (VOXEL_M / 2) * FOCAL / p.zc;
    if (p.sx + half < 0 || p.sx - half > VIEW_W || p.sy + half < 0 || p.sy - half > VIEW_H) continue;
    items.push({ zc: p.zc, sx: p.sx, sy: p.sy, half, v });
  }
  const who = [['super-colby', snap.player], ['dumb-bunny', snap.buddy], ['perring-parkway-pete', snap.pete]];
  for (const [id, pos] of who) {
    const p = project(cam, pos.x, pos.y + 0.5, pos.z); // depth sorted by body middle
    items.push({ zc: p.zc, ch: byId[id] || CHARACTERS.find((c) => c.id === id), pos });
  }
  items.sort((a, b) => b.zc - a.zc); // far first, near last
  for (const it of items) {
    if (it.ch) { drawChar(g, cam, it.ch, it.pos); continue; }
    const { v } = it, c = rgbOf(v.id);
    const shade = 0.86 + hash3(v.x, v.y, v.z) * 0.14 + Math.max(-0.1, Math.min(0.1, (v.y - 12) * 0.006));
    const fog = Math.min(1, it.zc / FOG_M) ** 2 * 0.55;
    const r = Math.min(255, c[0] * shade), gg = Math.min(255, c[1] * shade), b = Math.min(255, c[2] * shade);
    g.fillStyle = css(r + (FOG[0] - r) * fog, gg + (FOG[1] - gg) * fog, b + (FOG[2] - b) * fog);
    const x0 = Math.round(it.sx - it.half), x1 = Math.round(it.sx + it.half), y0 = Math.round(it.sy - it.half), y1 = Math.round(it.sy + it.half);
    g.fillRect(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0));
  }
  // reticle: where the mine/place ray is 2 m out from the eye
  const pl = snap.player, cp = Math.cos(pl.pitch);
  const rp = project(cam, pl.x - Math.sin(pl.yaw) * cp * 2, pl.y + 0.8 + Math.sin(pl.pitch) * 2, pl.z - Math.cos(pl.yaw) * cp * 2);
  if (rp.zc > 0.2) {
    const cx = Math.round(rp.sx), cy = Math.round(rp.sy);
    g.fillStyle = '#fff'; g.fillRect(cx - 3, cy, 7, 1); g.fillRect(cx, cy - 3, 1, 7);
    g.fillStyle = '#000'; g.fillRect(cx, cy, 1, 1);
  }
  return snap;
}
