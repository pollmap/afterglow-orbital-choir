# TEAMWORK BRIEF (V3.2 FINAL) — 5-Day Restartable Vertical Slice Sprint

Use `/teamwork` if available in your current Antigravity surface/plan, treating each day as a restartable, git-committed milestone with verified evidence.

## Goal
Deliver a browser-playable 20–30 minute Vertical Slice candidate for **AFTERGLOW: ORBITAL CHOIR V3.2 FINAL**:
- DS1 interconnected route (`H01 Bellwether Hub` -> `L01..L05` + optional `S01 Service Tunnel` -> `WARDEN-04` -> `L07 Control Room` -> **2-stop vertical lift `L08 -> L04 & H01`**)
- Elden Ring combat & build depth (Deflect Discharge, 20f Guard Counter, Swappable Signal Arts, Relay Anchor outside `WARDEN-04`, 4×4 MORA Circuit Board)
- MORA Diagnostic Tier (`M`/`F1`) UI reframing (`돌눈 성소` ↔ `VIGIL CCTV 돔`)

## 6-Agent Isolation (`.agents/agents/`)
- `orchestrator`, `combat-engineer`, `level-designer`, `visual-engineer`, `narrative-designer`, `qa-auditor` (read-only).
- Never let two agents edit the same file concurrently. Use isolated worktrees/branches for parallel lanes.

## Milestones
- **M1:** Baseline green (`npm run qa` + Phaser 4 skills) & `PlayerController` + `Custodian` combat loop.
- **M2:** `Surveyor` + `Tab` 4×4 MORA Circuit UI + MORA Tier HUD (`M`/`F1`).
- **M3:** 2-phase `WARDEN-04` (`src/data/enemies/vertical-slice-enemies.json`) + floor rail Pulse counterplay + `Relay Anchor`.
- **M4:** Tiled JSON room loader wired to `src/data/world/world-graph.json`, Grounding Station save/respawn, optional `S01`, and 2-stop `L08` shortcut lift.
- **M5:** 2.5D parallax/lighting pass + Web Audio SFX + independent `qa-auditor` browser playtest (`1280x720` & `1920x1080`, 0 console errors).
