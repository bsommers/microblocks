# AGENTS.md - Microblocks

Game scaffolded by [game-factory](https://github.com/bsommers/game-factory). Drive a local checkout through its CLI: `bin/factory <cmd> --json`.
Every call returns `{ok, data, error, next}`; read `next` for follow-ups. Exit codes: 0 ok, 1 failed, 2 bad input, 3 not found, 4 exists/conflict.

## Start here
- `bin/factory guide check --project . --json` - what this project is missing, in order.
- `bin/factory guide route "<goal>" --json` - ranked skills, capabilities, kits, styles.
- `bin/factory capabilities --json` - everything available; `help <cmd>` for flags.
- Read `docs/LEARNINGS.md` and `docs/KITS.md` before building.

## Reuse before you write
Check what exists before writing a new system: `docs/KITS.md` (art, character, audio, fx, docs, raytrace kits and `src/lib`), then `bin/factory guide route "<goal>" --json` (ranked kits, assets, skills). Kits are opt-in per game: if the one you need is not in `src/kits/`, add it with `bin/factory call kits.add '{"project":".","kits":["audio"]}'` (dependencies such as art-kit and its tests come along) rather than hand-copying or reimplementing it. Only the 2D `src/lib` core ships by default; `kits.add` with `"libs":["collision3d","bvh"]` (or `"3d"`) adds the 3D engines. Fresh scaffolds: `factory new <dir> "<Title>" --web --with kits=art,audio --with libs=3d`.

## Loop
1. Pick a style: `styles recommend` then `styles apply`.
2. Write `ARCHITECTURE.md` (the contract: modules, hooks, defs).
   Then edit `docs/swarm/SWARM.md`; file ownership must be disjoint.
3. `npm test`, `node tools/check-imports.mjs`, `npm start` (port 4781), `node tools/shot.mjs` for screenshots.
4. Ship: `npm run build` (single file + zip), `npm run package` (desktop archive with installer), `npm run smoke:web`, `npm run smoke:desktop`. See `docs/BUILD-WEB.md` in the game-factory checkout.
5. Never weaken a gate to get green. Commits are the orchestrator's job.
- Swarm: `npm run plan`, `npm run tracker` (port 4780). Agents report with `swarm track <agent> start|progress|done|failed`. Rules: `docs/PLAYBOOK.md`.

## Models
Haiku for searches and mechanical edits; Sonnet for integration, debugging, review, planning; Opus only for architecture or security. Keep subagent replies short.
