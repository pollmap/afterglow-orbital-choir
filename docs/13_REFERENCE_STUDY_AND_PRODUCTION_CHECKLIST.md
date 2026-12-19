# 13 — Reference Study & Production Checklist

## Reference matrix

| Reference | Study | Translate into AFTERGLOW | Do not copy |
|---|---|---|---|
| Nine Sols | parry readability, boss rhythm, precise 2D combat | strong defensive timing and enemy telegraphs | characters, art, animations, UI, exact bosses |
| Hollow Knight | interconnected map, landmark memory, optional discoveries | compact room graph, shortcuts, ability-gated returns | map layout, characters, iconography, music |
| Blasphemous 2 | material/architectural mood, silhouette, religious visual language | local ritual built around infrastructure | iconography, character designs, exact imagery |
| Elden Ring | environmental lore, boss-as-world-history, discovery pacing | clues in architecture, item text, faction ambiguity | map, lore phrasing, bosses, art and encounter choreography |
| 2001: A Space Odyssey | machine ambiguity, silence, scale, delayed revelation | distributed orbital intelligence, procedural voice, visual restraint | HAL design, lines, scenes, red-eye motif, exact reveal |
| Horizon Zero Dawn | machine ecology, readable machine function, lost civilization | machines with maintenance/survey/defense roles | machine silhouettes, character designs, plot devices |

## Official research links

- Phaser docs: https://phaser.io/oss/docs/
- Phaser examples: https://github.com/phaserjs/examples
- Phaser release: https://phaser.io/news/2026/12/phaser-v4-3-0-arrakis-released
- Three.js docs: https://threejs.org/docs/
- PixiJS guides: https://pixijs.com/8.x/guides
- Tiled: https://www.mapeditor.org/
- Tauri 2: https://v2.tauri.app/
- Vitest: https://vitest.dev/
- Playwright: https://playwright.dev/
- Antigravity docs: https://antigravity.google/docs/
- NASA Space Communications: https://www.nasa.gov/communicating-with-missions/
- NASA Orbital Debris: https://orbitaldebris.jsc.nasa.gov/

## Asset sourcing policy

Prefer original commissioned/generated-and-redrawn assets, CC0, or clearly licensed packs. Verify the license of every individual asset. A repository's source-code license does not automatically cover images, audio or fonts. Record:
- asset ID and filename;
- creator / source URL;
- license and proof URL;
- modification status;
- commercial-use permission;
- attribution text;
- intended use and resolution.

## Production checklist

### Before prototype
- [ ] Confirm Phaser version against official docs and installed package.
- [ ] Confirm Node version and lockfile.
- [ ] Run typecheck, unit tests and production build.
- [ ] Run browser smoke test.
- [ ] Confirm 16:9 baseline and controller input plan.

### Before art production
- [ ] Lock player and enemy silhouettes.
- [ ] Define sprite scale, frame sizes and animation naming.
- [ ] Define background parallax depth and collision readability.
- [ ] Create UI component tokens and icon grid.
- [ ] Register all external/generated assets.

### Before first external playtest
- [ ] First 3 minutes explain movement and interaction without a wall of text.
- [ ] First enemy demonstrates readable intent.
- [ ] First parry has clear audiovisual feedback.
- [ ] Checkpoint and death loop are understandable.
- [ ] Boss failure has an identifiable cause.
- [ ] Map and shortcut provide a clear exploration reward.

### Before public demo
- [ ] No placeholder art is presented as final.
- [ ] Accessibility settings work and persist.
- [ ] Keyboard and controller both work.
- [ ] Performance measured on target laptop.
- [ ] Build and test evidence attached to release notes.
