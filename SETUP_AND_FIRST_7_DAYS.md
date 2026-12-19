# Setup & First 7 Days — V4.0 GILDED ENCLOSURE FINAL (Antigravity + Phaser 4.3)

## Prerequisites
- Node.js `22.20+` (LTS — pinned in `.nvmrc` and `package.json`)
- Git
- Google Antigravity desktop / CLI (activate Workspace **Trust** so `.agents/` rules & agents load)

## 3-Minute Local Setup

### Windows PowerShell 5.1 (`;` separator, never `&&`)
```powershell
npm install; npx skills add phaser.io -a antigravity --skill phaser4-core scenes physics-arcade tilemaps cameras input-keyboard-mouse-touch animations lighting filters-and-postfx audio-and-sound v3-to-v4-migration -y; npx playwright install chromium
npm run qa; npm run build; npm run test:e2e
npm run dev
```

### Bash / macOS / Linux
```bash
npm install
npx skills add phaser.io -a antigravity --skill phaser4-core scenes physics-arcade tilemaps cameras input-keyboard-mouse-touch animations lighting filters-and-postfx audio-and-sound v3-to-v4-migration -y
npx playwright install chromium
npm run qa && npm run build && npm run test:e2e
npm run dev
```

## Milestone-by-Milestone Restartable Roadmap (M1 – M5)
- **M1 (Workspace Bootstrap & QA Hardening):** Clean workspace extraction, `scripts/qa_gate.mjs` strict AST/boundary/PNG/frontmatter gate, 11 selective Phaser 4.3 official skills, `.agents/` YAML frontmatter, green baseline (`npm run qa`, `build`, `test:e2e`).
- **M2 (V4.0 SSOT Data, Pure Domain & Gothic Visual/Audio Pipeline):** Rebalanced 9 JSON contracts (`starting-classes`, `weapons-and-rites`, `vertical-slice-enemies`, `astrolabe-diagnostic-tiers`, `astrolabe-circuit-nodes`, `world-graph`, `human-factions`, `vs-dialogues`, `vs-quests`), 10 pure domain modules + unit tests, procedural `32×32` Gothic tileset/normal-map generator (`scripts/generate_assets.mjs`), 5-layer 2.5D parallax & `Lights2D`, articulated 6-class & dual-layer Auriel rigs, procedural Web Audio `GothicAudioEngine`, `SaveRepository`.
- **M3 (10-Room Vertical Slice & Boss Loop):** `TitleScene` (6 classes), `WorldScene` loading 10 Tiled JSON maps (`H01`, `L01..L05`, `S01`, `B01`, `L07`, `L08` 2-stop vertical shaft), `PlayerController`, `Watcher`/`Sentinel`/2-phase `Auriel (WARDEN-04)` w/ `Veil-Break` & `Relay Anchor`, NPC dialogues (`마르쿠스`, `리나`, `카시안`), diegetic Tier `0→1→2→3` unlock loop, `L07` choice (`seal` vs `restore`) wired to `SkyAlert`.
- **M4 (Dual-Theme Diegetic UI & Astrolabe Circuit):** Tier 0 `gothic_parchment` ↔ Tier 2/3 `telemetry_cyan` HUD, bottom-center Souls boss bar, 4×4 Astrolabe Circuit modal (`wireBudgetInitial: 6`, 3 VS relics), Pause/Codex/Death loop.
- **M5 (Independent QA Sign-Off):** Full `npm run qa`, `npm run build`, `npm run test:e2e`, and independent browser playtest at `1280×720` and `1920×1080` with 0 console errors and screenshots in `reports/`.
