# Plan: Microblocks and factory game families

**Date:** 2026-12-03

## Goal

A playable browser open-world voxel game, **Microblocks**, plus a game-factory catalog so the next side-scroller, top-down, 3D, FPS, voxel, or photoreal game starts from a named family. Progress shows on the meta-track web page, reachable from a phone on the same LAN.

## Motivation

Sibling games already star these characters (Cheesemageddon, Adventures of Dumb Bunny, Micromaze) but nothing here is a mine-and-build world. Factory styles cover sidescrollers, top-down, raycaster FPS, and 3D, and they do not name a high-resolution voxel family. The user asked for one plan and parallel build, not a second design pass.

## Current → proposed

```
fun/
  game-factory/styles/presets/     11 presets, no voxel family
  game-factory/docs/GENRES.md      (new) sibling games → family
  game-factory/templates/.../lib/voxel-craft.js   (new reusable engine)
  microblocks/                     (new) playable game using that API
  microblocks/.tracker/            meta-track plan + web UI
```

The template reference sim (`src/sim/game.js`) stays so factory botplay tests keep passing. Voxel play is new files.

## Contracts

Binding API: `ARCHITECTURE.md`.

Factory preset id: `hires-voxel-open-world`. Camera `third-person-3d`, render `canvas2d-pixel`, dimension `3d`, dependencies `none`. Recommendation keywords include `voxel` and `minecraft` so they do not steal existing golden sentences in `test/styles/recommend.test.mjs`.

Tracker: `meta-dev-trackers` `bin/meta-track`, spec `spec/03-unified-tracker/`. Web bind for a phone: `--host 0.0.0.0`. No login. Do not port-forward.

## Global constraints

- No new npm or pip dependencies.
- No GLB copies, no Superman or Green Lantern marks.
- One writer per path (see tasks).
- `npm test` in microblocks stays green.
- `node --test test/styles/` in game-factory stays green.
- Do not commit or push.

## Test matrix

| Case | Tier | Where |
|---|---|---|
| seed stable height and block | unit | voxel-craft |
| mine air / grass / stone without pick / stone with pick | unit | voxel-craft |
| place empty, occupied, floating | unit | voxel-craft |
| craft planks; pizza requires oven | unit | voxel-craft |
| stamp microcenter spends panels | unit | voxel-craft |
| session clone isolation | unit | voxel-session |
| existing botplay contract | system | already in template; must still pass |
| style schema + new recommend sentence | unit | game-factory `test/styles/` |
| `GET /healthz` → ok | smoke | meta-track |

## Tasks

1. **Sim** — `src/lib/voxel-craft.js`, `src/sim/voxel-session.js`, tests. Verify: `node --test test/lib/voxel-craft.test.mjs test/sim/voxel-session.test.mjs` and `npm test`.
2. **View** — `src/view/`, `src/content/characters.js`, `src/main.js`, HUD. Play starts the session. Verify: `npm test` and `node tools/check-imports.mjs`.
3. **Factory** — `docs/GENRES.md`, preset, template lib, skill, STYLES.md row, one recommend golden case. Does not edit `microblocks/`. Verify: `node --test test/styles/`.
4. **Tracker** — compile `docs/swarm/SWARM.md` with meta-track and serve it. Verify: `curl /healthz`.

## Threats

- Unauthenticated web tracker on `0.0.0.0` is visible to the LAN. Accepted for this session. Not exposed past the router.
- Two voxel implementations (game and factory template) can drift. Same function names and tests; reconcile if they disagree.
- A software voxel raster can miss 60 fps. Cap the sample at 6000 cells and drop the view radius before adding WebGL.

## Assumptions

- Working title is Microblocks.
- This slice is third-person canvas voxels, not photoreal and not multiplayer.
- Pizza and Microcenter are stamp blueprints, and the player can also place single blocks.
- Cheese is an ore vein, matching the cheese-war games, not a licensed brand.

## Out of scope

Streaming a huge planet, combat AI for Pete, desktop packaging, GitHub publish, copying sibling GLBs.
