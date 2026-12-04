// Entry point: menu -> Microblocks voxel session (src/sim/voxel-session.js) drawn by src/view on a 640x360 canvas.
// Smoke convention (docs/BOTPLAY.md): `?autostart=1[&seed=N]` skips the menu and starts at once, and every running game is
// published as `window.__game` = { t, ticks, outcome, seed, snapshot() } so tools/smoke_web.sh can assert the sim advanced.
// menu:begin
import { createStartMenu, DEFAULT_OPTIONS } from './ui/startmenu.js';
// menu:end
import { loadSettings, saveSettings } from './core/settings.js';
import { DT } from './core/defs.js';
import { createTouch } from './ui/touch.js';
import { createSession } from './sim/voxel-session.js';
import { VIEW_W, VIEW_H, renderWorld } from './view/render.js';
import { drawHud } from './view/hud.js';

const c = document.getElementById('game'), g2 = c.getContext('2d');
c.width = VIEW_W; c.height = VIEW_H; // internal buffer; CSS scales it by an integer factor (fit() below)
g2.imageSmoothingEnabled = false;
const params = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
const autostart = params.get('autostart') === '1';
const seedParam = Number(params.get('seed'));

let settings = loadSettings();
let game = null, seed = 1, started = false, acc = 0, last = 0, chars = null;
let menu = null; // start/pause menu handle (see docs/MENU.md); stays null without a menu
let yaw = 0, pitch = 0, looking = false;
const keys = new Set();
const edges = { mine: false, place: false, craft: false, stamp: null, select: null }; // one-shot actions, consumed once per sim step
const touch = createTouch(c, { buttons: [{ id: 'craft', label: 'CRAFT' }, { id: 'place', label: 'PLACE' }, { id: 'mine', label: 'MINE' }] });

function publish(gm, sd) {
  // Getters, not a snapshot copy: smoke reads live values. Never put the DOM or functions with side effects on this object.
  const handle = { seed: sd, snapshot: () => gm.snapshot() };
  for (const k of ['t', 'ticks', 'outcome']) Object.defineProperty(handle, k, { get: () => gm[k], enumerable: true });
  window.__game = handle;
}

function startGame(opts = {}) {
  seed = Number.isFinite(opts.seed) && opts.seed > 0 ? opts.seed : (Date.now() % 100000) + 1;
  game = createSession({ seed });
  chars = game.characters();
  const s = game.snapshot();
  yaw = s.player.yaw; pitch = s.player.pitch;
  acc = 0; started = true;
  Object.assign(edges, { mine: false, place: false, craft: false, stamp: null, select: null });
  publish(game, seed);
}

// Integer CSS scale of the 320x180 buffer that fits the window (fractional only when the window is smaller than 1x).
function fit() {
  if (!c.style || typeof innerWidth !== 'number') return;
  const k = Math.min(innerWidth / VIEW_W, innerHeight / VIEW_H), scale = k >= 1 ? Math.floor(k) : k;
  c.style.width = `${VIEW_W * scale}px`; c.style.height = `${VIEW_H * scale}px`;
}

function input() {
  const t = touch.sample(), p = t.pressed || {};
  const look = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0);
  const tilt = (keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0);
  yaw -= look * 2 * DT; pitch = Math.max(-1.4, Math.min(1.4, pitch + tilt * 1.5 * DT));
  const dx = (keys.has('d') || keys.has('D') ? 1 : 0) - (keys.has('a') || keys.has('A') ? 1 : 0);
  const dy = (keys.has('s') || keys.has('S') ? 1 : 0) - (keys.has('w') || keys.has('W') ? 1 : 0);
  const out = {
    dx: t.active ? t.dx : dx, dy: t.active ? t.dy : dy, jump: keys.has(' '), yaw, pitch,
    mine: edges.mine || !!p.mine, place: edges.place || !!p.place, craft: edges.craft || !!p.craft, stamp: edges.stamp,
  };
  if (edges.select !== null) out.select = edges.select;
  edges.mine = edges.place = edges.craft = false; edges.stamp = null; edges.select = null; // edge-triggered: one shot per press
  return out;
}

function draw() {
  g2.fillStyle = '#111'; g2.fillRect(0, 0, VIEW_W, VIEW_H);
  if (!game) { g2.fillStyle = '#fc0'; g2.font = '20px monospace'; g2.fillText('Microblocks', 90, 90); return; }
  const snap = renderWorld(g2, game, chars);
  drawHud(g2, snap);
}

function frame(now) {
  if (game && !(menu && menu.isOpen) && !game.outcome) { // the menu doubles as pause
    acc = Math.min(acc + (now - last) / 1000, 0.25); // clamp: a background tab must not fast-forward the sim
    while (acc >= DT && !game.outcome) { game.update(DT, input()); acc -= DT; }
  }
  last = now; draw();
  requestAnimationFrame(frame);
}

const ACTION_KEYS = { e: 'mine', f: 'place', c: 'craft' };
addEventListener('keydown', (e) => {
  keys.add(e.key);
  if (started && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
// menu:begin
  if (menu && e.key === 'Escape' && menu.handleKey(e)) { e.preventDefault(); looking = false; } // Esc: pause / back / resume (ignored on the title screen)
  // P is the pizza stamp in-game, so pause is Esc or the on-screen pause button (no P toggle here).
// menu:end
  if (!started || (menu && menu.isOpen) || e.repeat) return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (ACTION_KEYS[k]) edges[ACTION_KEYS[k]] = true;
  else if (k === 'm') edges.stamp = 'microcenter';
  else if (k === 'p') edges.stamp = 'pizza';
  else if (k >= '1' && k <= '9') edges.select = Number(k) - 1;
  else if (k === 'r') startGame({ seed });
});
addEventListener('keyup', (e) => keys.delete(e.key));
addEventListener('blur', () => keys.clear());
addEventListener('resize', fit);
addEventListener('mousemove', (e) => {
  if (!looking || !started || (menu && menu.isOpen)) return;
  yaw -= (e.movementX || 0) * 0.003;
  pitch = Math.max(-1.4, Math.min(1.4, pitch - (e.movementY || 0) * 0.003));
});
if (typeof c.addEventListener === 'function') {
  c.addEventListener('click', () => {
    looking = true;
    if (c.requestPointerLock) { try { c.requestPointerLock(); } catch { /* optional */ } }
  });
}
if (typeof document.addEventListener === 'function') {
  document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement) looking = false; }); // Esc released the lock
}
fit();

if (autostart) {
  startGame({ seed: seedParam });
} else {
// menu:begin
  menu = createStartMenu({
    title: 'Microblocks',
    tagline: 'Super Colby mines a small-block world',
    controls: [['W A S D', 'Move'], ['Space', 'Jump'], ['Mouse (after click) / Arrows', 'Look'], ['E / F', 'Mine / Place'], ['C', 'Craft'],
      ['M / P', 'Stamp Microcenter / pizza place'], ['1-9', 'Hotbar'], ['R', 'Restart'], ['Esc / pause button', 'Pause / resume']],
    options: [...DEFAULT_OPTIONS],
    getSettings: () => settings,
    onSettings: (s) => { settings = s; saveSettings(s); },
    onPlay: () => { startGame(); menu.close(true); },
    onResume: () => {},
    canResume: () => started,
    onQuit: () => { game = null; started = false; looking = false; delete window.__game; }, // quit to title: the menu reopens on its title view
  });
  menu.open('main');
// menu:end
//! startGame(); // scaffolded with --menu none: no start screen, the game starts at once
}
requestAnimationFrame((t) => { last = t; frame(t); });
