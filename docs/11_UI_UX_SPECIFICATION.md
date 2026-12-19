# 11 — UI / UX Specification

## 1. UX goals

1. Combat-critical information is readable without looking away from the enemy.
2. The UI feels like a field instrument repaired from old infrastructure, not a generic fantasy menu.
3. Lore is optional and layered: the player can understand the immediate objective without reading every archive entry.
4. Menus pause or safely freeze gameplay except where explicitly specified.
5. Keyboard and controller navigation are equivalent; focus state is always visible.

## 2. Visual system

- Base: translucent charcoal panels with subtle grain, thin warm-metal borders.
- Primary text: warm ivory; secondary: desaturated gray-blue.
- Accent: amber for selected/confirmed, cyan for signal/system, vermilion for danger.
- Typography: one highly legible sans-serif for body/UI; one restrained display face for headings. Do not use decorative fonts for small text.
- Icons: consistent line weight, silhouette-first, with text labels on first encounter.
- Motion: 120–220 ms menu transitions; avoid excessive glitch effects and scanlines.

## 3. HUD layout (16:9 baseline)

### Upper-left: player status
- Vitality bar (HP): persistent in combat, compact outside combat.
- Stamina bar: appears during combat and fades after a short idle period.
- Interference meter: segmented, fills through parry / exposed-node actions.
- Healing charges: icon + numeric count.

### Upper-right: target / boss
- Enemy name only when identified or engaged.
- Boss health bar appears after arena lock; no permanent boss UI in exploration.
- Phase change uses label + short animation, never color alone.

### Lower-left: quick slots
- Current tool, heal and consumable with input glyphs.
- Input glyphs update based on keyboard/controller mapping.

### Center / contextual
- Interaction prompt appears near object and in a stable screen location only when necessary.
- Parry success: concise visual/audio confirmation; do not cover enemy animation.
- Signal desynchronization: distinct icon and status text.

## 4. Main screens

### A. Title screen
Options: Continue, New Journey, Load, Settings, Credits, Exit. Background is a slow orbital relay panorama. The title screen should not reveal the final CROWN structure.

### B. Gameplay HUD
As described above. Initial implementation uses simple vector bars and icons; polish comes after combat playtests.

### C. Inventory / equipment
Tabs: Equipment, Items, Runes, Key Items. Left pane: character silhouette and slots. Center: selected item and concise stats. Right: inventory grid. Compare changes with explicit +/− deltas. Do not bury weapon move properties in flavor text.

### D. World map
- Room graph rather than realistic geographic map.
- Distinguish explored, visible-but-unexplored, locked, shortcut, checkpoint, boss, quest marker.
- Allow region filters and a legend.
- Map notes are player-authored or automatically generated from landmarks.
- Never mark a room as explored before the player has entered it.

### E. Dialogue
- Speaker name and portrait/silhouette.
- One to three short lines per beat.
- MORA has a distinct compact device panel; do not make it a human portrait.
- Dialogue choices are verb-led and show likely category of consequence where appropriate, but do not spoil exact outcomes.

### F. Quest journal
Sections: Main, Side, Archive, Completed. Each active quest shows current actionable objective, last clue, and known region. Keep lore text separate from the objective line.

### G. Archive / codex
Entries unlock through evidence. Show source provenance in-world (recording, sign, maintenance log, testimony). Conflicting records may coexist; mark certainty as Confirmed / Likely / Disputed.

### H. Pause / settings
Resume, Inventory, Map, Journal, Archive, Settings, Return to Title. Settings: graphics, audio, controls, gameplay accessibility. Include screen shake, flash intensity, subtitle size, input remapping, hold/toggle options, and parry timing assist as accessibility options.

## 5. UX flows

### First boot
Title → New Journey → accessibility quick setup → opening cinematic/text vignette → movement tutorial → first low-risk enemy → first checkpoint.

### Death loop
Death → brief cause-of-death context (hazard/enemy, not blame) → respawn at last Grounding Station → lost residue marker shown on map/compass → recover or continue.

### Boss loop
Arena threshold → boss title card → health bar → readable attack learning → phase transition → victory pause → reward + world change → shortcut return.

### Lore discovery
Interact → short excerpt → archive entry saved → optional expanded context at checkpoint. Never force a long document in the middle of combat traversal.

## 6. Accessibility

- Remappable actions and separate keyboard/controller layouts.
- Adjustable subtitle size and background opacity.
- High-contrast enemy telegraphs and shape-coded status indicators.
- Screen shake, hit flash, chromatic aberration and motion blur independently adjustable.
- Optional parry timing visualization in practice mode; default combat remains skill-based.
- No information communicated by color alone.

## 7. UI implementation architecture

UI is a separate presentation layer. Game domain events drive UI state; UI must not own combat rules.

Suggested modules:
- `src/ui/hud/HudView.ts`
- `src/ui/menus/InventoryView.ts`
- `src/ui/menus/MapView.ts`
- `src/ui/menus/JournalView.ts`
- `src/ui/dialogue/DialogueView.ts`
- `src/ui/settings/SettingsView.ts`
- `src/domain/player/PlayerState.ts`
- `src/domain/world/WorldState.ts`

Use typed view models and event subscriptions. Avoid direct DOM mutation from combat classes. For complex menus, HTML/CSS overlay is acceptable over Phaser canvas; keep focus, keyboard navigation and controller navigation synchronized.

## 8. UI acceptance criteria

- HUD remains legible at 1280×720 and 1920×1080.
- Important bars and enemy tells do not overlap.
- Every menu can be fully navigated by keyboard and gamepad.
- Focus indicator is visible in dark and bright backgrounds.
- World map legend explains every marker.
- Quest objective can be understood in under five seconds.
- Dialogue can be advanced, skipped and reviewed where appropriate.
- Accessibility settings persist across sessions.

## 9. Concept board

`art/ui/AFTERGLOW_UI_CONCEPT_BOARD_01.png` is a direction board showing gameplay HUD, inventory, world map, dialogue, quest journal and pause/settings. It is not a final UI asset; rebuild each panel as a separate responsive component.
