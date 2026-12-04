# Swarm manifest — Microblocks

## @meta
project: Microblocks
tagline: High-resolution voxel open world. Super Colby mines and builds. Dumb Bunny follows. Perring Parkway Pete waits on the parkway.

## @preamble
You are subagent `{{id}}` building Microblocks in `{{root}}`. Read ARCHITECTURE.md. Own only {{owns}}. No new dependencies. No git commits.

## sim | sonnet | p1 | sim | Voxel sim and crafting
owns: src/lib/voxel-craft.js, src/sim/voxel-session.js, test/lib/voxel-craft.test.mjs, test/sim/voxel-session.test.mjs

Implement the voxel library and session in ARCHITECTURE.md. Leave src/sim/game.js and autopilot.js unchanged.

## view | sonnet | p1 | view | Canvas world, characters, HUD
owns: src/view/, src/content/characters.js, src/main.js, index.html, style.css

Draw the session from ARCHITECTURE.md. Keep the start menu. Play starts the voxel world.

## factory | sonnet | p1 | factory | Game-family catalog
owns: docs/PLAN.md

Genre catalog, hires-voxel-open-world preset, and the reusable voxel lib live in https://github.com/bsommers/game-factory. This row only reserves the plan doc.

## tracker | haiku | p1 | tracker | Mobile web tracker
owns: .tracker/, docs/swarm/SWARM.md

meta-track web UI from https://github.com/nonont1010/meta-dev-trackers so a phone on the LAN can open the board.
