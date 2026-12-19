# FIRST TASK (V3.2 FINAL) — Baseline Verification & PlayerController + Custodian Loop

You are the Lead Developer for **AFTERGLOW: ORBITAL CHOIR (V3.2 FINAL)**.

Read `AGENTS.md`, `DECISIONS_LOG.md`, `docs/03_COMBAT_SPEC.md`, `docs/05_TECHNICAL_ARCHITECTURE.md`, `docs/12_STORY_AND_GAMEPLAY_SCRIPT.md`, and `docs/14_DS1_ELDENRING_SYSTEMS_V3.md`. Also read Phaser official skill `phaser4-core`.

## Stage 0: Inspect & Verify Baseline (Do Not Edit Yet)
1. Confirm Node/Phaser versions and official Phaser Agent Skills availability.
2. Run `npm run qa`, `npm run build`, and `npm run test:e2e`.
3. Open the local game in browser (`1280x720`) and inspect `CombatLabScene.ts`.
4. Report architecture gaps, risks, and a bounded Stage 1 file-change plan.

## Stage 1: Bounded Combat Core Ticket
1. Extract player movement, jump, dodge, light/heavy/guard-counter attacks, deflect (`L`), and Pulse (`Q`) from `CombatLabScene.ts` into `src/gameplay/player/PlayerController.ts` using `InputBuffer`, `AttackTimeline`, `InterferenceCharge`, and `src/data/combat/weapons-and-arts.json`.
2. Replace the static dummy with an active `Custodian` (`src/gameplay/enemies/CustodianBrain.ts`) configured from `src/data/enemies/vertical-slice-enemies.json` with readable 2-channel telegraphs (visual + shape/text cue) and `Desynchronised` vulnerability.
3. Add a `Tab` toggle 4×4 MORA Circuit HTML overlay wired to `solveMoraCircuit()` so wiring `gold_bus_bar` or `hv_capacitor` visibly updates live stats.

## Mandatory Completion Evidence
- Changed files list
- Exact outputs of `npm run qa`, `npm run build`, `npm run test:e2e`
- Browser screenshots (`reports/screenshots/`) showing active combat, MORA Tier 0 vs Tier 3 (`M`/`F1`), and 4×4 MORA Circuit (`Tab`) with 0 console errors
- Updated `STATUS.md` and `NEXT_TASK.md`
