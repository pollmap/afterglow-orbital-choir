# Next Tasks — Optional Post-Production Polish & Release Prep

All core production pillars (R1–R4: 42 AI Dark Gothic master artworks + composed sprites/parallax/portraits/tilesets, bundled gothic fonts, Dark Gothic Web Audio BGM & SFX, universal PC controls + rebinding + gamepad, Souls-like combat depth, and full 6-zone / 17-room / 5-boss / 7-faction / 3-ending campaign) are implemented and verified.

Recommended optional follow-up enhancements for commercial release:

1. **Frame-by-Frame Hand-Animated Sprite Cycles:**
   - Replace articulated frame transforms derived from the 42 AI master paintings (`scripts/compose_ai_art.py`) with dedicated multi-pose sprite frames (dedicated wind-up, follow-through, cape cloth physics, and death collapse frames per class/boss).
2. **Recorded Studio Orchestral & Choir Audio Stems:**
   - Replace or layer recorded OGG/MP3 orchestral strings, pipe organ, and liturgical choir tracks on top of the procedural Web Audio engine (`src/infrastructure/audio/GothicAudioEngine.ts`) with seamless crossfades.
3. **Full Campaign Playtesting & Boss Tuning Pass:**
   - Conduct extended human playtests across `F01/F03` (`DRAINER-02`), `G01` (`ORCHARD-PRIME`), `A04` (`VIGIL-NEXUS`), and `C01` (`CROWN & CANTICLE`) to fine-tune stamina costs, poise thresholds, Remnant scaling curves, and late-game weapon balance.
4. **Desktop Packaging & Distribution:**
   - Package the verified `dist/` production bundle with **Tauri 2** or **Electron** for Windows Steam / itch.io distribution, and commit/tag the V5 working tree (`git add -A && git commit`) once ready.
