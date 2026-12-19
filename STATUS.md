# Current Status — AFTERGLOW: ORBITAL CHOIR (V5 Full Production Build)

- **Milestone Status:** **Full 6-Zone Campaign + Real AI Dark Gothic Art Overhaul Complete** (`C:\Users\lch68\Desktop\afterglow-v4`).
- **Verified Runtime & Toolchain Stack:**
  - `Phaser 4.3.0`, `TypeScript 5.9.3` (`strict: true`, `verbatimModuleSyntax: true`), `Vite 8.4.4`, `Vitest 5.1.2`, `@playwright/test 1.66.1`, `@types/node 22.20.8`, Node.js `22.20+` (`.nvmrc`).
  - **Antigravity Customizations:** 11 selective official Phaser 4.3 skills installed under `.agents/skills/` (14 skills total including 3 project skills), valid YAML frontmatter across all **6 agents** (`.agents/agents/*.md`, `qa-auditor` strictly read-only) and **4 rules** (`.agents/rules/*.md`).
  - **Deterministic QA Gate (`scripts/qa_gate.mjs`):** UTF-8 (no BOM) scan across 151 files, pure `src/domain/` boundary check (13 modules, 0 Phaser/Three/DOM/globalThis leaks), Phaser 4.3 API hygiene (blocks legacy Phaser 3 APIs), 9 JSON `4.0` contract validations, `.agents/` frontmatter validation, genuine PNG verification (7 canon boards + 121 `public/assets` PNGs), 2 locally bundled variable gothic TTF fonts (`AfterglowGothicSerif.ttf`, `AfterglowGothicSans.ttf`), 17 Tiled Orthogonal maps, `tsc --noEmit`, and **Vitest 17 suites / 74 unit tests**.

## Full Production Scope Implemented (R1 – R4)

1. **R1 — Real Generated Dark Gothic Art, UI & Bundled Fonts (`art/ai_masters/`, `scripts/compose_ai_art.py`, `public/assets/`):**
   - Replaced all geometric/Pillow placeholder shapes with **42 AI-generated Dark Gothic oil-painting & chroma-key master artworks** archived in `art/ai_masters/`, compiled deterministically via `scripts/compose_ai_art.py` with flood-fill chroma keying + despill, Sobel tangent-space normal maps (`*_n.png`), and 3-layer seamless parallax backdrops:
     - **Title Key Art & World Map**: `title_seraph_key.png`, Elden Ring-style dark parchment vertical cartography (`world_map_backdrop.png`), hand-painted gothic masonry blended into all 7 biome tilesets + normal maps.
     - **6 Zone Parallax Sets**: `bellwether`, `causeway`, `cistern`, `cloister`, `meridian`, `spire` (`sky` / `far` / `mid` seamless layers).
     - **6 Playable Classes (`768×768` 8×8 sheets + normal maps)**: `wayfarer_knight`, `choir_cleric`, `star_reader`, `inquisitor`, `leaden_penitent`, `excommunicated_blade`.
     - **5 Campaign Bosses (`1280×800` 8×5 sheets + normal maps)**: Dual-Form **성문의 수호천사 아우리엘 / `WARDEN-04`** (golden armored seraph frames + exposed gunmetal mechanical skeleton `veil_broken` frames), `drainer_02`, `orchard_prime`, `vigil_nexus`, `golden_shepherd_crown`.
     - **6 Zone Enemies (`768×384` 8×4 sheets + normal maps)**, **7 Field NPC Sprites (`256×96`)**, and **8 Rembrandt-style Oil Dialogue Portraits**.
   - **Bundled Gothic Fonts**: Locally hosted variable `AfterglowGothicSerif.ttf` (Noto Serif KR subset, SIL OFL 1.1) and `AfterglowGothicSans.ttf` (Noto Sans KR subset, SIL OFL 1.1) verified via `document.fonts` with 0 external font requests.
2. **R2 — Dark Gothic BGM & Combat/UI Audio (`src/infrastructure/audio/GothicAudioEngine.ts`):**
   - Multi-voice Web Audio dark gothic pipe-organ, liturgical choir pad, and string ensemble BGM responding to all game states (`title`, 6 exploration zones, `boss_p1`, `boss_p2` Veil-Break escalation, `victory`) plus weapon-weight slashes, parry clang, Veil-Break glass/steel shatter, riposte boom, footstep/plunge impact, rain/orbital-beam sky ambience, and UI cues.
3. **R3 — Universal PC Mouse+Keyboard Controls, Rebinding & Gamepad (`src/domain/input/`, `src/infrastructure/input/`, `src/ui/SettingsModal.ts`):**
   - Replaced legacy `J/K/L/G` with universal PC controls: `WASD` movement, `LMB`/`F` Light 3-hit combo & Riposte (hold LMB for Charged Heavy, airborne `S + Attack` Plunge Attack), `C`/`MMB` Heavy, `RMB`/`V` Parry/Guard, `Space` Jump, `Shift` Dodge, `Q` Rite, `R` Flask, `E` Interact, `M` World Map, `Tab`/`I` Equipment, `F1` Astrolabe Tier, `Esc` Settings.
   - Persistent key/mouse rebinding (`localStorage` via `InputBindingsRepository`), master volume / mute / camera-shake toggle, and `navigator.getGamepads()` live polling.
4. **R4 — Dark Souls / Elden Ring Combat Depth & Full 6-Zone Campaign (`src/domain/**`, `src/gameplay/**`, `src/scenes/**`, `src/ui/**`, `public/maps/*.json`):**
   - **Combat Depth**: `ComboSystem` 3-hit light chain, charged heavy attack, jump & plunge attacks (`96px` shockwave), posture-break 1-use Critical Riposte (`2.4×` damage, camera zoom punch, 9f hit-stop), Veil-Break dual-form transition (fixed in both `AurielBossAI`, `EnemyAI`, and `CombatLabScene`).
   - **Full Campaign (17 Rooms · 5 Bosses · 7 Factions · 3 Endings)**: All 17 Tiled Orthogonal maps (`H01`, `L01..L08`, `S01..S03`, `B01`, `F01`, `F03`, `G01`, `A04`, `C01`), 5 unique boss encounters, all 7 canon faction NPCs (`마르쿠스`, `리나`, `카시안`, `오렐리우스`, `발레리우스`, `벨트`, `엘레나`), `L08` 2-stop vertical lift, `A04→H01` and `F03→S01` shortcuts, and 3 canonical endings at `C01_CROWN_DOWNLINK`.
   - **Exploration & Progression**: Interactive `[M]` Parchment World Map with Grounding Altar fast travel, Remnant stat leveling (`LevelingSystem`: 생명력/지구력/근력/공명), 10 swappable weapons + 10 swappable rites (`EquipmentModal`), 4×4 MORA Astrolabe circuit board, and full Tier `0→1→2→3` diegetic reveal arc.
   - **Combat Lab (`?scene=lab`)**: High-contrast HUD backdrops, real AI sprites, Veil-Break `WARDEN-04` exposure, and live 6-class / SkyAlert / Tier calibration.
