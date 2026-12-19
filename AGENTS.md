# AFTERGLOW: ORBITAL CHOIR (V4.0 GILDED ENCLOSURE) — Persistent Agent Instructions

You are working on **AFTERGLOW: ORBITAL CHOIR — V4.0 GILDED ENCLOSURE**, a code-first 2D/2.5D Dark Medieval Gothic Soulslike / Metroidvania built with **Phaser 4.3.0 + TypeScript (Strict) + Vite 8.4.4 + Tiled JSON + Vitest 5.1.2 + Playwright 1.66.1**.

## Source of Truth (Read Order)
1. `DECISIONS_LOG.md`, `docs/00_PRODUCT_BRIEF.md`, `docs/02_WORLD_BIBLE.md`
2. `docs/14_V4_GILDED_ENCLOSURE_MASTER_SPEC.md` (V4.0 Master: 6 Classes, 7 Factions, Veil-Break, Sky Alert, DS1 Vertical Map)
3. `docs/03_COMBAT_SPEC.md`, `docs/04_LEVEL_QUEST_DESIGN.md`, `docs/12_STORY_AND_GAMEPLAY_SCRIPT.md`
4. `docs/10_CREATIVE_DIRECTION_AND_VISUAL_BIBLE.md`, `docs/11_UI_UX_SPECIFICATION.md`, `art/v4_canon/`
5. `docs/05_TECHNICAL_ARCHITECTURE.md`, `docs/06_AI_DEVELOPMENT_PIPELINE.md`

## Core Invariants
- **Visual & Naming Tone:** 90% grim medieval gothic fantasy (cathedrals, knights, clerics, miracles, brass astrolabes); 10% shattering hologram/orbital reality revealed progressively via `Veil-Break` and Astrolabe decoding. Avoid edgy/chuunibyou naming and Tier 0 sci-fi spoilers.
- **Pure Domain Boundary:** `src/domain/**` (pure TypeScript modules) MUST NEVER import `phaser`, `three`, or DOM/browser APIs (enforced by `npm run qa`).
- **Data-Driven Contracts:** All 6 classes, 7 factions, 6 weapons, rites, enemies/Auriel (`auriel_warden_04`), 4x4 Brass Astrolabe circuit nodes, world graph, and diagnostic tiers live in `src/data/**/*.json`.
- **Phaser 4.3 Only:** Read the selectively installed official Phaser 4.3 skills in `.agents/skills/` starting with `phaser4-core` (installed via `npx skills add phaser.io -a antigravity --skill phaser4-core scenes physics-arcade tilemaps cameras input-keyboard-mouse-touch animations lighting filters-and-postfx audio-and-sound v3-to-v4-migration -y` to protect Antigravity's 20k-token customization budget). Never use deprecated Phaser 3 APIs (`setPipeline`, `preFX`, `postFX`, `setTintFill`, `BitmapMask`, `Geom.Point`, `Math.PI2`, `tweens.timeline`). Narrow `Arcade.Body` safely under `strict: true`.
- **6-Agent Roster (`.agents/agents/`):** `orchestrator`, `combat-engineer`, `level-designer`, `narrative-designer`, `visual-engineer`, `qa-auditor` (strictly read-only).

## Mandatory Verification Gate
Before closing any ticket or merging:
1. `npm run qa` (UTF-8 no BOM + `src/domain/` purity + Phaser 3 API ban + JSON contracts + `.agents/` frontmatter + genuine PNG magic check + `tsc --noEmit` + `vitest run`)
2. `npm run build`
3. Browser smoke test (`npm run test:e2e` or Antigravity browser subagent with screenshot + 0 console errors)
4. Update `STATUS.md`, `NEXT_TASK.md`, and Git commit.
