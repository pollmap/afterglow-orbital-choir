# FIRST TASK (V4.0 GILDED ENCLOSURE) — Baseline Verification & Core Combat Loop

You are the Lead Developer for **AFTERGLOW: ORBITAL CHOIR (V4.0 GILDED ENCLOSURE)**.

Read `AGENTS.md`, `DECISIONS_LOG.md`, `docs/00_PRODUCT_BRIEF.md`, `docs/02_WORLD_BIBLE.md`, `docs/03_COMBAT_SPEC.md`, `docs/05_TECHNICAL_ARCHITECTURE.md`, `docs/12_STORY_AND_GAMEPLAY_SCRIPT.md`, and `docs/14_V4_GILDED_ENCLOSURE_MASTER_SPEC.md`. Also read Phaser 4.3 official skill `phaser4-core`.

## Stage 0: Inspect & Verify Baseline (Do Not Edit Yet)
1. Confirm Node `22.20+`, Phaser `4.3.0`, and the 11 installed Phaser 4.3 skills under `.agents/skills/`.
2. Run `npm run qa`, `npm run build`, and `npm run test:e2e`.
3. Open the local game in browser (`1280×720`) and inspect `CombatLabScene.ts`.
4. Report architecture gaps, risks, and a bounded Stage 1 file-change plan.

## Stage 1: Bounded V4.0 Combat Core Ticket
1. Extract player movement, jump (`144px` max height, 6f coyote), dodge, light/heavy/guard-counter attacks, deflect (`L`), stamina, and all 6 class rites (`Q`) from `CombatLabScene.ts` into `src/gameplay/player/PlayerController.ts` using `InputBuffer`, `AttackTimeline`, `StaminaSystem`, `InterferenceCharge`, `VeilBreakSystem`, `HitResolver`, `src/data/progression/starting-classes.json`, and `src/data/combat/weapons-and-rites.json`.
2. Replace the static dummy with active `성당 수문 기사 (cathedral_sentinel)` and `성벽의 돌눈 감시자 (causeway_watcher)` configured from `src/data/enemies/vertical-slice-enemies.json` with 2-channel telegraphs and golden-to-steel `Veil-Break` shatter.
3. Add a `Tab` toggle 4×4 Brass Astrolabe Circuit HTML overlay wired to `solveMoraCircuit()` (`wireBudgetInitial: 6`) so equipping VS relics (`hv_capacitor`, `gold_bus_bar`, `signal_amp_coil`) visibly updates live stats.

## Mandatory Completion Evidence
- Changed files list
- Exact outputs of `npm run qa`, `npm run build`, `npm run test:e2e`
- Browser screenshots (`reports/screenshots/`) showing active 6-class combat, `Veil-Break` transition, Tier 0 Gothic vs Tier 3 Decoded UI, and 4×4 Astrolabe Circuit (`Tab`) with 0 console errors
- Updated `STATUS.md` and `NEXT_TASK.md`
