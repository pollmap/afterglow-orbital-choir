# 10 — Creative Direction & Visual Bible

## 1. Visual thesis

AFTERGLOW is not generic medieval fantasy with sci-fi props. It is a **post-industrial sacred landscape**: infrastructure has outlived the civilization that understood it, and people have built customs around its remaining functions.

The image language must constantly juxtapose:
- monumental infrastructure vs. intimate human scale;
- precise machine geometry vs. weathered organic growth;
- cold orbital light vs. warm local fire;
- practical maintenance markings vs. ritual decoration;
- silence and distance vs. sudden mechanical violence.

## 2. Art direction pillars

### A. Ruined infrastructure is architecture
Old transit stations, relay towers, flood gates, data halls, solar fields, cable trenches and orbital tracking dishes form the world’s architecture. Avoid random piles of generic scrap. Every ruin should imply a former function.

### B. Technology is legible by silhouette
A Surveyor has a narrow sensor mast and scanning motion. A Custodian has a broad shield-like maintenance shell. A Retriever has grasping tools and a cargo frame. A WARDEN has a heavy central chassis and visible service ports. A player should infer function before reading a codex.

### C. Human settlements repurpose, not merely decorate
People use old signage as wayfinding, cable insulation as roof material, transit tokens as trade markers, and emergency lamps as shrine lights. Their adaptations should be plausible and useful.

### D. Orbital presence stays distant
The sky is not filled with giant spaceships. The orbital network appears as a few moving points, brief synchronized flashes, narrow downlink beams, interrupted radio tones, and rare silhouettes against cloud cover. This restraint makes the reveal stronger.

## 3. Palette and materials

| Role | Palette direction | Use |
|---|---|---|
| Deep shadow | blue-black / charcoal | caves, UI base, interiors |
| Ruin structure | slate / oxidized steel | concrete, transit, machinery |
| Human warmth | amber / muted brass | settlements, lamps, safe spaces |
| Signal active | cyan / pale ice | readable machine signals, MORA |
| Danger / hostile lock | restrained vermilion | enemy telegraphs, hazards |
| Memory / archive | ivory / faded gold | lore, old interfaces, recovered records |
| Nature | desaturated moss / glass green | wetlands, orchard, reclaimed spaces |

Color is never the only information channel. Pair color with shape, animation, iconography and audio.

## 4. Character visual design

### Seorin
- Practical layered travel clothing, not a knight’s armor.
- One strong silhouette feature: a cable spool / utility harness.
- A compact blade and modular signal tool.
- Clothing repairs reveal the local material economy.
- Avoid chosen-one iconography, glowing birthmarks or royal insignia.

### MORA
- Palm-sized rugged maintenance terminal; physical object, not a floating anime mascot.
- Small monochrome or low-saturation display, contact pins, worn casing, speaker grille.
- Personality through timing, phrasing, pauses and incomplete diagnostics rather than facial expressions.
- The device’s physical condition changes as the player restores it.

### WARDEN-04
- Former access-control machine for a transit/relay facility.
- Large readable limbs, a visible inspection aperture and a heavy service chassis.
- Its attacks should look like industrial safety operations repurposed as lethal force: gate slam, inspection sweep, line-clear pulse.

## 5. Environment composition

Each major room should contain:
1. a foreground silhouette layer for depth;
2. a playable middle plane with high-contrast collision readability;
3. a background layer that explains the former function;
4. one landmark visible from more than one room;
5. at least one authored light source with gameplay or narrative meaning.

Do not let decorative cables, grass, smoke or particles obscure attack tells or platform edges.

## 6. Camera and 2.5D

- Gameplay collision and movement remain on a 2D plane.
- Use 3–5 parallax layers where it improves scale.
- Use restrained perspective, atmospheric fog, foreground occlusion and animated background machinery.
- Reserve true 3D for selected set pieces (orbital dish, giant relay ring, elevator shaft) after the 2D prototype is stable.
- Never require the player to judge depth for a hitbox unless the mechanic explicitly teaches it.

## 7. Animation principles

- Anticipation must be longer and more readable than impact.
- Every enemy attack has a distinct silhouette and audio signature.
- Heavy attacks use brief hit-stop and controlled camera impulse.
- Player recovery frames must be visually legible.
- Use animation cancel windows only when specified by combat data.
- Prioritize idle, run, jump, fall, land, light attack, heavy attack, dodge, parry, hit, death for the first player animation set.

## 8. Audio direction

- Human spaces: wind, hand tools, low fire, distant voices, improvised instruments.
- Machine spaces: relay clicks, servo whine, low-frequency vibration, clipped announcements, electrical discharge.
- CANTICLE: never a single omnipresent villain voice; use location-specific relay voices with different bandwidth, delay and corruption.
- Combat: strong transient cues for parry windows and enemy attack commitment.
- Music: sparse motifs that gain instrumentation as the player restores regional systems.

## 9. Image-generation and asset rules

Generated concept images are visual direction, not production-ready sprites or licensed source assets. Before shipping:
- redraw characters and UI into consistent production assets;
- check anatomy, silhouette, readability at target resolution;
- keep an asset register with source, author, license, modification and commercial-use status;
- do not use screenshots or copied art from reference games as shipped assets.

## 10. Current visual deliverables

- `art/concept/AFTERGLOW_Key_Art_01.png`: key art / overall mood.
- `art/concept/AI_Moodboard_01.png` through `_03.png`: atmospheric exploration references.
- `art/ui/AFTERGLOW_UI_CONCEPT_BOARD_01.png`: six-screen UI concept board.

All are concept references. The final UI must be rebuilt as responsive game UI, not embedded as a single image.
