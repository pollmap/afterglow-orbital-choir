# 11 — UI / UX Specification (V4.0 Dual-Theme Diegetic Architecture)

## 1. UX Goals

1. **Combat-first readability:** HP, Stamina, Faith Resonance/Interference, Rite cooldown, and Boss Veil/HP read at a glance without covering combat action.
2. **Diegetic Dual-Theme UI (90% Gothic → 10% Telemetry):**
   - **Tier 0 (`gothic_parchment`):** Obsidian-stone frames, tarnished brass filigree (`#c8a45d`), warm ivory serif headings (`Cinzel` / `Noto Serif KR` fallback), pure medieval terminology (`신앙 공명`, `황금 장막`, `성문의 수호천사, 아우리엘`). Zero sci-fi jargon or scanlines.
   - **Tier 1 (`astrolabe_blueprint`):** Fine brass geometric compass ticks and lens annotations appear on inspected codex/HUD badges.
   - **Tier 2 (`telemetry_cyan`):** Triggered mid-battle on Auriel's first `Veil-Break` — subtle cyan hairline accents and anomaly readouts fracture through the brass frame.
   - **Tier 3 (`oscilloscope_terminal`):** Unlocked at `L07` Control Altar — reveals raw CANTICLE/WARDEN IDs and lets the player toggle diagnostic view (`M`/`F1`) between Myth and Decoded records.
3. **Full Keyboard + Gamepad Accessibility:** Every modal (Title/Class Select, Dialogue, L07 Choice, 4×4 Astrolabe Circuit, Pause/Settings) pauses combat cleanly and supports visible focus navigation.

## 2. HUD Layout (1280×720 Baseline)

### Upper-Left: Pilgrim Vitals
- **HP Bar:** Deep crimson fill inside a tarnished brass frame.
- **Stamina Bar:** Muted moss-amber bar directly beneath HP (flashes briefly when exhausted).
- **Faith Resonance / Interference Bar:** Segmented brass-gold gauge (turns electric cyan at `≥50%` Deflect Discharge threshold, flashes crimson warning near overload).
- **Quick Slots (below bars):** Active Rite (`Q`) icon + myth/tech label + radial/numeric cooldown, Healing Flask (`R`) icon + remaining count (`3`), Residue counter.

### Upper-Right: Contextual Zone & Sky Alert Indicator
- Current room display name (`종루 마을`, `외곽 성벽로` 등) + current Astrolabe Tier badge (`Lv.0 ~ Lv.3`).
- `Sky Alert` emblem: muted gold sun (`은총`), storm eye (`응시의 식`), or crimson pillar (`가지치기의 천벌`) — visible when active or changed.

### Bottom-Center: Souls-Style Boss Bar (Boss Rooms Only)
- Appears only during `B01_WARDEN_ARENA` encounter (never clutters normal exploration).
- Displays Boss Name (Tier 0–1: `성문의 수호천사, 아우리엘` → Veil-Broken / Tier 3: `출입 통제·안전 검사 장치 WARDEN-04`), wide crimson HP bar, slender gold **Veil Integrity** bar directly underneath (shatters to cyan countdown bar during 3.0s `VEIL BROKEN`), and Posture break indicator.

### Contextual Prompts
- Floating `[E]` gothic brass prompt near NPCs, Grounding Stations, Relay Anchors, Pickups, Lift Levers, and Doors.
- Centered gothic area banner on room entry (`2.2s` fade) and `VEIL BROKEN` / `대천사 격파` dramatic serif banner.

## 3. Core Screens & Modals (`src/ui/`)

### A. Title & Starting Class Selection (`TitleScene`)
- Atmospheric Storm-lit Golden Seraph silhouette backdrop.
- Actions: `새 여정 (출신 선택)`, `이어하기` (when `SaveRepository.hasSave()`), `전투 연구실 (Combat Lab)`.
- **6-Class Picker:** Card lineup showing all 6 classes from `starting-classes.json` with articulated silhouette preview, HP/Stamina/Resonance/RadRes stats, starting weapon, and Tier 0 rite description.

### B. Dialogue & `L07` Branch Choice Modal (`src/ui/DialogueModal.ts`)
- Speaker name + faction emblem + 1–3 concise literary lines (`vs-dialogues.json`), scaled to current `astrolabeTier`.
- At `L07_RELAY_CONTROL`, presents the `seal` vs `restore` choice with clear non-spoiler consequence hints before confirming.

### C. 4×4 Brass Astrolabe Circuit Modal (`src/ui/AstrolabeCircuitModal.ts`)
- Opened via `Tab` (at Grounding Stations `H01`/`L04` or freely in Lab).
- Shows the 4×4 grid (`power_core (0,1)` → `output_melee (3,0)`, `output_signal (3,1)`, `output_mobility (3,3)`), remaining copper wire budget (`wireBudgetInitial: 6`), collected VS relics (`hv_capacitor`, `gold_bus_bar`, `signal_amp_coil`), live powered path highlight via `solveMoraCircuit()`, and real-time active stat deltas.

### D. Pause / Settings & Death Screen
- Pause (`Esc`): Resume, Astrolabe Codex (Tier 0–3 unlocked entries), Controls/Accessibility (screen shake toggle, audio mute, flash reduction), Return to Title.
- Death overlay: Calm serif banner (`순례가 끊어졌다`) → auto-respawn at `L05` Relay Anchor (if in `B01`) or last Grounding Station (`L04`/`H01`) with lost Residue marker preserved.

## 4. UI Acceptance Criteria

- Legible at `1280×720` and `1920×1080` with zero overlapping bars or overflow.
- Tier 0 HUD leaks **zero** sci-fi terminology (`WARDEN`, `AI`, `ORBITAL`, `INTERFERENCE`) before diegetic unlock.
- UI stays strictly presentational: reads `StoryState`, `PlayerController`, and `MoraCircuitSolver` outputs without owning combat rules.
