# 10 — Creative Direction & Visual Bible (V4.0 Gilded Enclosure Canon)

## 1. Visual Thesis: The 90/10 Gilded Enclosure

AFTERGLOW V4.0 is **90% Monumental Dark Medieval Gothic Fantasy** in the dignified lineage of *Dark Souls*, *Elden Ring*, and *Blasphemous* — towering cathedral nave arches, rain-slicked limestone causeways, tarnished gold-leaf halos, hooded clerics, knights in weathered plate, and a colossal Golden Seraph suspended in storm clouds above the White Spire.

The remaining **10% is the shattering truth underneath**: when a player triggers `Veil-Break` in combat or upgrades the **Brass Astrolabe (MORA)** from Tier 0 to Tier 3, the gilded divinity fractures like stained glass to expose cold obsidian-steel servo joints, cyan optical apertures, and hairline orbital telemetry. **Never spoil the 10% on the Tier 0 surface.**

The visual language constantly juxtaposes:
- monumental gothic cathedrals vs. solitary pilgrim scale;
- warm candlelight, tarnished gold, and aged parchment vs. cold surgical steel and cyan optics revealed beneath;
- serene medieval liturgy vs. precise, inhuman mechanical choreography;
- distant storm-lit sky majesty vs. sudden orbital violence (`Sky Alert`).

## 2. Art Direction Pillars

### A. Gothic Architecture Masks Ancient Function
Cathedral vaults, causeway viaducts, drainage cisterns, glass cloisters, and belltowers must read first as authentic dark-medieval stonework. Ancient engineering (brass floor conduits, hidden service bulkheads, optical domes) is weathered, gilded, and embedded into gothic stonework so players only recognize its industrial origin on closer inspection (`Tier 1+`).

### B. Dual-Layer Silhouettes (Golden Facade → Mechanical Core)
- **Watchers (`causeway_watcher`):** Black-glass reliquary orbs mounted in stone alcoves that track movement; under Veil-Break/Tier 2, rotating optical apertures and targeting lasers become visible.
- **Sentinels (`cathedral_sentinel`):** Broad gilded-plate cathedral wardens with heavy shields and halberds; shattering their veil reveals dark iron hydraulics beneath the gilded cloak.
- **Auriel (`auriel_warden_04`):** A towering six-winged golden archangel wielding a sanctified spear; on `Veil-Break`, golden polygonal wing shards explode outward to expose the cold steel `WARDEN-04` chassis and glowing cyan chest aperture.

### C. 6 Starting Classes Have Distinct Gothic Silhouettes
Every class (`starting-classes.json`) reads immediately in silhouette via headgear, cloak/mantle, tint, and weapon geometry:
1. `Wayfarer Knight`: fluted helm, weathered travel cloak, balanced longsword.
2. `Choir Cleric`: mitered hood, ivory vestment, flanged cathedral mace & censer.
3. `Star-Reader`: brimmed scholar hood, slate mantle, needle-thin astral rapier & brass astrolabe glow.
4. `Inquisitor`: tall pointed capirote/coif, gold-trimmed tabard, long 102px halberd.
5. `Leaden Penitent`: heavy flat-topped iron/lead greathelm, bulky plate mantle, massive greatsword.
6. `Excommunicated Blade`: tattered dark cowl, twin curved daggers, rapid shadow-step silhouette.

### D. The Brass Astrolabe (MORA)
At Tier 0, MORA reads as a tarnished brass medieval astrolabe/reliquary with rotating celestial rings. As lenses and resonant relics are socketed (Tier 1→3), hairline engraved schematics, copper bus bars, and cyan telemetry readouts awaken inside the brass housing.

## 3. Dual Palette System (`GothicTileIndices.ts`)

| Role | Tier 0–1 (Gothic Surface) | Tier 2–3 (Veil-Break / Telemetry Reveal) | Use |
|---|---|---|---|
| Deep shadow | `#0b0c10` obsidian slate | `#07111a` deep terminal navy | Interiors, night sky, UI base |
| Architecture | `#2c2a32` / `#47444f` weathered ashlar | `#2a3542` oxidized steel | Stone masonry, arches, platforms |
| Sacred warmth | `#d4a84f` tarnished gold / `#f5c76b` ember | `#e8c474` fractured gold shards | Torches, altars, angelic Veil |
| Revealed truth | *(hidden at Tier 0)* | `#38bdf8` / `#67e8f9` telemetry cyan | Exposed cores, MORA Tier 2+, electrified water |
| Danger / wrath | `#b91c1c` / `#ef4444` crimson vermilion | `#fb7185` orbital lock beam | Unparryable tells, `Sky Alert: pruning` |
| Parchment / lore | `#e6dcc5` aged ivory parchment | `#cbd5e1` crisp technical ivory | Primary text, codex, scripture |

Color is never the sole gameplay signal; pair color with silhouette telegraph, animation anticipation, icon shape, and procedural audio cue.

## 4. Environment Composition & 2.5D Depth

Each active room (`H01..L08`) combines 5 depth layers (`ParallaxLighting.ts`):
1. Storm skybox + distant Golden Seraph & White Spire (`0.03×`);
2. Distant flying buttresses & belltowers (`0.14×`);
3. Midground cathedral arches & stained-glass shafts (`0.35×`);
4. High-contrast lit playable stone plane with `Lights2D` + normal-mapped `32×32` tiles (`1.00×`);
5. Dark foreground chains/pillars framing depth without ever occluding hitboxes (`1.22×`).

## 5. Reference Boards (`ASSET_REGISTER.csv`)

- Primary V4.0 canon references live in `art/v4_canon/` (7 high-res PNG plates: `V4_KEY_ART_GILDED_SERAPH.png`, `V4_BOSS_VEIL_BREAK_CATHEDRAL.png`, `V4_FACTIONS_GOTHIC_LINEUP.png`, `V4_SIX_ZONES_ENVIRONMENT_BOARD.png`, `V4_WORLD_MAP_VERTICAL_SECTION.png`, `V4_VIADUCT_EXPLORATION_KEY.png`, `V4_FACTIONS_INDUSTRIAL_STUDY.png`).
- Legacy V2 moodboards in `art/concept/` and `art/ui/` are archive references only and do not override V4.0 gothic canon.
