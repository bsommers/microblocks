// HUD: hotbar with counts and selection, message line, action key hints. Draws onto the 320x180 buffer.
import { BLOCK_COLOR, blockName } from '../lib/voxel-craft.js';
import { VIEW_W, VIEW_H } from './render.js';

const UI = VIEW_W / 320;
const FONT = `${8 * UI}px monospace`;
const SLOT = 27 * UI, GAP = 2 * UI;
const HINTS = [['E', 'mine'], ['F', 'place'], ['C', 'craft'], ['M', 'Microcenter'], ['P', 'pizza']];

function text(g, s, x, y, color = '#fff') {
  g.fillStyle = '#000'; g.fillText(s, x + 1, y + 1);
  g.fillStyle = color; g.fillText(s, x, y);
}

export function drawHud(g, snap) {
  g.font = FONT; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  // top bar: key hints
  g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(0, 0, VIEW_W, 11 * UI);
  let x = 4 * UI;
  for (const [k, label] of HINTS) {
    const s = `[${k}] ${label}`;
    text(g, s, x, 8 * UI, '#f2d56b'); x += s.length * 5 * UI + 6 * UI;
  }
  // message line
  const hb = Array.isArray(snap && snap.hotbar) ? snap.hotbar : null;
  const msg = !hb ? 'no hotbar yet' : snap.message;
  if (msg) {
    g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(0, 12 * UI, Math.min(VIEW_W, msg.length * 5 * UI + 8 * UI), 11 * UI);
    text(g, msg, 4 * UI, 20 * UI);
  }
  if (!hb) return;
  // station / pick status, top right
  const flags = [snap.pick ? 'PICK' : null, snap.near && snap.near.workbench ? 'BENCH' : null, snap.near && snap.near.oven ? 'OVEN' : null].filter(Boolean).join(' ');
  if (flags) { g.textAlign = 'right'; text(g, flags, VIEW_W - 4 * UI, 20 * UI, '#7ec8e3'); g.textAlign = 'left'; }
  // hotbar
  const n = hb.length, total = n * SLOT + (n - 1) * GAP, x0 = Math.round((VIEW_W - total) / 2), y0 = VIEW_H - SLOT - 12 * UI;
  hb.forEach((e, i) => {
    const sx = x0 + i * (SLOT + GAP), sel = i === snap.selected;
    g.fillStyle = sel ? '#e8c23b' : 'rgba(0,0,0,0.6)'; g.fillRect(sx - 1, y0 - 1, SLOT + 2, SLOT + 2);
    g.fillStyle = '#1b1826'; g.fillRect(sx, y0, SLOT, SLOT);
    g.fillStyle = e.color || BLOCK_COLOR[e.id] || '#f0f'; g.globalAlpha = e.count > 0 ? 1 : 0.35;
    g.fillRect(sx + 5 * UI, y0 + 4 * UI, SLOT - 10 * UI, SLOT - 14 * UI); g.globalAlpha = 1;
    text(g, String(i + 1), sx + 2 * UI, y0 + 8 * UI, sel ? '#e8c23b' : '#9b91ad');
    g.textAlign = 'right'; text(g, String(e.count ?? 0), sx + SLOT - 2 * UI, y0 + SLOT - 2 * UI, e.count > 0 ? '#fff' : '#777'); g.textAlign = 'left';
  });
  const sel = hb[snap.selected];
  if (sel && sel.name) { g.textAlign = 'center'; text(g, sel.name, VIEW_W / 2, y0 - 3 * UI, '#e8c23b'); g.textAlign = 'left'; }
  // other inventory the hotbar does not show (ore, food, sticks)
  if (snap.inventory) {
    const shown = new Set(hb.map((e) => e.id));
    const extra = Object.entries(snap.inventory)
      .filter(([k, v]) => v > 0 && !(Number(k) > 0 && shown.has(Number(k))) && !(Number(k) === 0 && k !== 'pick'))
      .map(([k, v]) => `${Number.isNaN(Number(k)) ? k : blockName(Number(k))}:${v}`);
    if (extra.length) text(g, extra.join(' ').slice(0, 80), 4 * UI, VIEW_H - 3 * UI, '#9b91ad');
  }
}
