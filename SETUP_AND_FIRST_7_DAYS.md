# Setup & First 7 Days — V3.2 FINAL (Antigravity + Phaser 4.3)

## Prerequisites
- Node.js 22.12+ (LTS)
- Git
- Google Antigravity desktop / CLI
- Optional: Tiled map editor (for Day 4+ room authoring)

## 3-Minute Local Setup (Run on your laptop first)

```bash
git init && git add -A && git commit -m "chore: init AFTERGLOW V3.2 final"
npm install
npx skills add phaser.io --skill '*' -y
npx playwright install chromium
npm run qa
npm run build
npm run test:e2e
npm run dev
```

## Day-by-Day Restartable Milestones
- **Day 1 (Baseline Audit & Skills):** Verify `npm run qa` (5 unit suites), Phaser 4 official skills (`phaser4-core`), and V3.2 Combat Lab in browser.
- **Day 2 (PlayerController Extraction):** Move `CombatLabScene` player logic into `src/gameplay/player/PlayerController.ts` backed by `InputBuffer`, `AttackTimeline`, and `InterferenceCharge`.
- **Day 3 (Enemies & MORA Circuit UI):** Implement `Surveyor` and `Custodian` from `src/data/enemies/vertical-slice-enemies.json`, plus `Tab` 4×4 MORA Circuit HTML overlay wired to `MoraCircuitSolver.ts`.
- **Day 4 (WARDEN-04 & DS1 Vertical Loop):** Implement 2-phase `WARDEN-04` + floor power-rail Pulse counterplay + `Relay Anchor`, and connect `H01 <-> L01..L05 <-> B01 <-> L07 <-> L08 (2-stop lift -> L04 & H01)`.
- **Day 5 (MORA Tier UI, 2.5D Parallax & QA Sign-off):** Wire `M/F1` MORA diagnostic reframing, add parallax/lighting depth pass, run independent `qa-auditor` browser playtest at `1280x720` and `1920x1080`, and record evidence in `reports/`.
