# TEAMWORK / SWARM BRIEF (V4.0 GILDED ENCLOSURE) — 5-Milestone Vertical Slice Sprint

Use `/swarm` (available on **all** Antigravity plans) or `/teamwork` (paid plans), treating each milestone as a restartable, git-committed checkpoint with verified evidence.

## Goal
Deliver a browser-playable 20–30 minute Vertical Slice candidate for **AFTERGLOW: ORBITAL CHOIR V4.0 GILDED ENCLOSURE**:
- **90% Dark Medieval Gothic surface + 10% Zoo-Keeper AI twist** (zero sci-fi spoilers at Tier 0; diegetic Tier `0 → 1 → 2 → 3` unlock loop via `S01` tablet → `lina`, `B01` first Auriel `Veil-Break`, `L07` altar choice).
- **6 Playable Starting Classes** + 6 unique weapons + 6 unique rites (`starting-classes.json`, `weapons-and-rites.json`) + `StaminaSystem` + `HitResolver` + `VeilBreakSystem` + `SkyAlertSystem`.
- **10-Room DS1 Interconnected Vertical Slice (`world-graph.json`):** `H01 종루 마을` → `L01..L05` (+ optional `S01`) → `B01 아우리엘 (WARDEN-04, 1100 HP, P2 @ 40%)` → `L07 성문 내실 제단 (seal vs restore)` → **2-stop vertical lift shaft `L08 → L04 & H01`**.
- **Atmospheric Dark Gothic Visuals & Audio:** `32×32` procedural Gothic tileset + normal map, 5-layer 2.5D parallax & Phaser 4 `Lights2D`, articulated 6-class & dual-layer Auriel rigs, procedural Web Audio `GothicAudioEngine`, dual-theme HTML/CSS HUD + 4×4 Astrolabe Circuit modal (`wireBudgetInitial: 6`).

## 6-Agent Isolation (`.agents/agents/`)
- `orchestrator`, `combat-engineer`, `level-designer`, `visual-engineer`, `narrative-designer`, `qa-auditor` (strictly read-only).
- Never let two agents edit the same file concurrently.

## Milestones
- **M1:** Baseline green (`npm run qa` + 11 Phaser 4.3 skills + frontmatter + PNG integrity).
- **M2:** 9 V4.0 JSON contracts + 10 pure domain modules & edge-case unit tests + procedural Gothic tileset/rigs/parallax/audio/save pipeline.
- **M3:** `TitleScene` (6 classes), `WorldScene` (10 Tiled JSON maps), `PlayerController`, `Watcher`/`Sentinel`/2-phase `Auriel` + `Relay Anchor`, NPC dialogues (`마르쿠스`, `리나`, `카시안`), `L07` choice & `L08` 2-stop lift.
- **M4:** Dual-theme HUD (Tier 0 parchment ↔ Tier 2/3 cyan), bottom-center boss bar, `Tab` 4×4 Astrolabe Circuit modal (3 VS relics), `SaveRepository`.
- **M5:** Independent `qa-auditor` browser playtest (`1280×720` & `1920×1080`, 0 console errors, screenshots in `reports/`).
