# Next Tasks — Post-Vertical-Slice Roadmap (V4.0 GILDED ENCLOSURE)

The 10-room Vertical Slice (`H01`, `L01..L05`, `S01`, `B01`, `L07`, `L08`) is playable and verified. Use the phases below to expand into the full 6-zone game:

## Phase 1 — Outer Zones Z2–Z5 & Optional Pockets
1. **Zone 2 (`SUNKEN_CISTERN` — `F01_DRAIN_SHAFT`, `F03_PUMP_CONDUIT`):**
   - Author Tiled maps (`F01.json`, `F03.json`), activate radiation-zone hazard mechanics utilizing `radiationResist` (`leaden_penitent` 55% shield), stage `cistern_monolith` ("이곳은 영예의 장소가 아니다"), connect `F03 → S01` drainage sluice shortcut (`flag_z2_drain_sluice_open`), and implement Boss 2 **지하당의 세례자 (`DRAINER-02`)**.
2. **Zone 1 Optional Pockets (`S02_FLOODED_SUBSTATION`, `S03_PLATFORM_NINE`):**
   - Build `S02.json` (`ceramic_resistor` drop + mini-boss) and `S03.json` (`수몰된 순례길의 메아리` side quest).
3. **Zone 3 (`GLASS_CLOISTER` — `G01_ORCHARD_CANOPY`):**
   - Build greenhouse cloister map gated by `relay_spool`, ecological water-allocation quest, and Boss 3 **유리 성당의 성녀 (`ORCHARD-PRIME`)**.
4. **Zone 4 (`ASH_MERIDIAN` — `A04_HIGH_VIADUCT`) & Zone 5 (`WHITE_SPIRE` — `C01_CROWN_DOWNLINK`):**
   - Build high viaduct + `A04 → H01` belltower ladder kick-down shortcut (`flag_z4_belltower_ladder_kicked`), `damaged_soc_wafer` (2×2 circuit relic), Boss 4 **고원의 심판관 (`VIGIL-NEXUS`)**, and Final Boss **천궁의 황금 목자 (`CROWN & CANTICLE`)** with all 3 canonical endings (**울타리의 붕괴**, **새로운 서약**, **황금의 안식**).

## Phase 2 — Remaining 4 Active Human Faction Questlines
- Expand `vs-dialogues.json` and `vs-quests.json` into full campaign contracts activating:
  - **성좌 대교구 (`see_of_the_choir` — 대심문관 주교 오렐리우스)**
  - **천개 의회 (`high_curia` — 의회 서기관 발레리우스)** — secret AI complicity arc
  - **납갑 순례단 (`leaden_order` — 고행 기사단장 벨트)** — Sunken Cistern seal & lead armor lore
  - **유리 수도원의 약초사들 (`cloister_keepers` — 원장 수녀 엘레나)** — `ORCHARD` symbiosis dilemma

## Phase 3 — Production Art, Animation & Audio Polish
- Replace procedural articulated character/enemy/boss rigs (`GothicVfx.ts`) with commissioned or custom hand-painted/pixel sprite sheets + per-frame normal maps in `public/assets/sprites/`, keeping `ASSET_REGISTER.csv` license records up to date.
- Author biome-specific `32×32` tilesets and parallax backdrops for Sunken Cistern, Glass Cloister, Ash Meridian, and White Spire.
- Layer recorded dark-gothic chamber strings, liturgical choir motifs, and foley over `GothicAudioEngine.ts`.

## Phase 4 — Accessibility, Gamepad & Desktop Packaging
- Add full gamepad button prompts, key remapping UI, subtitle scaling, and optional practice-mode parry indicator (`docs/11_UI_UX_SPECIFICATION.md`).
- Profile performance on target Windows laptops (`60fps` average + `1% low`) and optionally package as a standalone Windows desktop app via **Tauri 2** (or prepare Steam/itch.io demo build).
