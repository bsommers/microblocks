# Microblocks contract

High-resolution voxel open world in the browser. A voxel is **0.0625 m** (sixteen along a meter, sixteen times finer than a 1 m Minecraft block), so characters and buildings are many blocks tall. Super Colby is the player. Dumb Bunny follows. Perring Parkway Pete stands on the parkway. The player mines, places, crafts at a workbench, and stamps a Microcenter and a pizza place from mined materials.

No new npm dependencies. Do not copy GLB files from sibling games. Do not draw a cape emblem or any Superman or Green Lantern mark on Super Colby. He is the orange tabby from Cheesemageddon.

## Do not break the template sim

`src/sim/game.js`, `src/sim/autopilot.js`, and `src/core/defs.js` stay as the factory botplay reference. `npm test` must stay green. The voxel game is new modules beside them.

## Voxel library

`src/lib/voxel-craft.js` (pure, no DOM). The same API is the factory template lib.

```js
export const VOXEL_M = 0.125;
export const BLOCKS = {
  air: 0, grass: 1, dirt: 2, stone: 3, log: 4, leaf: 5, sand: 6, clay: 7,
  copper: 8, coal: 9, carrot: 10, wheat: 11, cheese: 12,
  plank: 13, stick: 14, brick: 15, glass: 16, workbench: 17,
  oven: 18, pizza: 19, panel: 20,
};
export const BLOCK_COLOR = { /* id -> #rrggbb, air omitted */ };
export function createWorld(seed)          // chunk map, generated on read
export function getBlock(world, x, y, z)   // integer voxel coords
export function setBlock(world, x, y, z, id)
export function columnHeight(seed, x, z)   // deterministic, no world mutation
export function createInventory()          // counts keyed by block id, all 0
export function tryMine(world, inv, x, y, z, { hasPick })
export function tryPlace(world, inv, x, y, z, id)
export function recipes()                  // array of { id, station, in, out }
export function tryCraft(inv, recipeId, { nearWorkbench, nearOven })
export function stampCost(kind)            // 'microcenter' | 'pizza' -> { in, out description }
export function tryStamp(world, inv, kind, ox, oy, oz)
```

Rules:

- Chunks are 16³ `Uint8Array`s. Missing chunk is generated, never a hole of air.
- Height is seeded value noise, about 8–16 voxels above y=0. y<0 is stone. Surface is grass, then 3 dirt, then stone. Sand if height <= 9. Sparse logs+leaves. Carrot and wheat on some grass. Copper, coal, and cheese veins in stone.
- A flat asphalt-colored strip (use `stone` with a parkway flag, or a run of `panel`-free stone at a fixed z band) marks Perring Parkway: voxels with `z === 0` and `y === surface` stay grass, and the road is `x` from -24 to 24 at the surface using `brick` as the road material so it is visible. Pete's stand is `(0, surface+1, 0)`.
- Mine: air fails `empty`. Grass drops dirt. Leaves drop nothing. Stone, copper, coal, cheese fail with `need-pick` unless `hasPick`. Other solid blocks drop themselves. Success sets air and increments inventory.
- Place: needs a count, target must be air, and at least one of the six neighbors must be solid. Fails `no-item`, `occupied`, or `floating`.
- Craft recipes (exact):
  - `planks`: 1 log → 4 plank, station `hand`
  - `sticks`: 2 plank → 4 stick, station `hand`
  - `workbench`: 4 plank → 1 workbench, station `hand`
  - `pick`: 3 stone + 2 stick → 1 pick stored as inventory key `pick` (not a block), station `workbench`
  - `bricks`: 2 stone → 2 brick, station `workbench`
  - `glass`: 2 sand → 2 glass, station `workbench`
  - `oven`: 4 brick + 1 coal → 1 oven, station `workbench`
  - `panels`: 4 copper + 2 glass + 4 brick → 8 panel, station `workbench`
  - `pizza`: 2 wheat + 1 cheese → 1 pizza, station `oven`
- `hasPick` is `inv.pick > 0`. Picks are not consumed.
- Stamp `microcenter` spends 8 panel and fills a 12×8×7 building (width x, height y, depth z) of panel walls, glass front, air door, brick floor. Origin is the minimum corner. Fails `need-materials` or `blocked` if a non-air non-grass cell is in the footprint (grass and air may be overwritten).
- Stamp `pizza` spends 1 oven, 4 brick, 4 plank. Smaller shop 8×6×6, brick walls, plank floor, oven block inside, air door. Same overwrite rule.
- Second stamp on the same origin is not required to be idempotent; tests use a fresh world.

## Session

`src/sim/voxel-session.js`:

```js
export function createSession({ seed })
// { t, ticks, outcome: null, update(dt, input), snapshot(), clone(),
//   sampleTerrain(radius), characters() }
```

- `input`: `{ dx, dy, jump, yaw, pitch, mine, place, craft, stamp }` where `dx`/`dy` are strafe/forward in -1..1, `yaw`/`pitch` radians, booleans for actions.
- Player starts above the grass at `(4, height+2, 8)`, name Super Colby. Gravity, jump, AABB vs solid voxels. Cannot walk through Pete.
- Dumb Bunny starts at `(6, height+1, 10)` and steps toward the player when farther than 2 m, stops inside 1.5 m.
- Pete is fixed at the parkway stand.
- `mine` / `place` use the voxel in front of the look direction (step 0.125 m, max 4 m).
- `craft` crafts `input.recipe` or the first affordable recipe.
- `stamp` is `'microcenter'` or `'pizza'`.
- `snapshot()` returns `{ player:{x,y,z,yaw,pitch,hp:1}, buddy:{x,y,z}, pete:{x,y,z}, hotbar, selected, message, near:{workbench,oven} }`. No voxel arrays.
- `sampleTerrain(radius)` returns `{x,y,z,id}[]` around the player, radius in voxels, cap 6000, skip air.
- `characters()` returns the three records below.
- `clone()` deep-copies so later updates do not touch the original (same rule as the reference sim).

## Characters

```js
{ id:'super-colby', name:'Super Colby', role:'player', species:'orange tabby cat', heightM:1.0,
  palette:{ fur:'#e07a2f', ink:'#1a1420', eye:'#7ec8e3' } }
{ id:'dumb-bunny', name:'Dumb Bunny', role:'companion', species:'rubber-face plush rabbit', heightM:0.9,
  palette:{ fur:'#f4e4c4', ink:'#2a241c', nose:'#e07070' } }
{ id:'perring-parkway-pete', name:'Perring Parkway Pete', role:'boss', species:'road-rage rat', heightM:1.7,
  palette:{ fur:'#6b5344', ink:'#1a1210', eye:'#c42828', scrap:'#8a8f98' } }
```

## Block colors

grass `#3f8f4a`, dirt `#8a5a32`, stone `#8d8f93`, log `#6b4423`, leaf `#2f6b3a`, sand `#d9c07a`, clay `#b5654a`, copper `#c47a3a`, coal `#2a2a2a`, carrot `#e07a20`, wheat `#e6c84a`, cheese `#f2d56b`, plank `#c49a6c`, stick `#a67c52`, brick `#a33b32`, glass `#c9e7f2`, workbench `#8b5a2b`, oven `#5c4033`, pizza `#e8b84a`, panel `#3a6ea5`.

## View

Canvas 2D, internal 320×180, `imageSmoothingEnabled = false`, integer scaled. Project `sampleTerrain` with a camera 3 m behind Super Colby. Draw nearer voxels last. Draw the three characters as stacks of rects in their palettes, tall enough to cover many voxels. HUD: hotbar, message line, mine / place / craft / Microcenter / pizza. Keep the existing start menu; Play starts the voxel session. Publish `window.__game` with `t`, `ticks`, `outcome`, `seed`, `snapshot`.

Keys: WASD move, Space jump, E mine, F place, C craft, M stamp Microcenter, P stamp pizza, 1–9 hotbar, mouse changes yaw/pitch when the canvas has been clicked.

## Tests the sim must add

`test/lib/voxel-craft.test.mjs` and `test/sim/voxel-session.test.mjs`:

- same seed → same `columnHeight` and same block at `(0, 4, 0)`
- mine air → `empty`; mine grass → dirt in inventory and air left behind
- mine stone without a pick → `need-pick` and the block remains
- after crafting a pick (give stone and sticks, or set `inv.pick = 1`), mine stone succeeds
- place on air next to solid spends one; place with zero fails; place inside solid fails
- `planks` turns 1 log into 4 plank; `pizza` fails without `nearOven`
- `tryStamp` microcenter with 8 panel returns ok and a glass block exists inside the footprint; with 0 panel returns `need-materials`
- session `clone()` then update does not change the original snapshot
