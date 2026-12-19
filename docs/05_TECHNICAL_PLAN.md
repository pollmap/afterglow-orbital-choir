# 05 — Technical Plan (current pointer)

V2.0 replaces the former Godot/GDScript plan with a web-native architecture. The authoritative document is now `docs/05_TECHNICAL_ARCHITECTURE.md`.

Current stack: Phaser 4.3.0 + TypeScript + Vite 8.4; Tiled JSON; Vitest; Playwright; GitHub; optional Tauri 2 desktop wrapper after browser validation.

Do not use legacy Godot scene names, GDScript, `.tscn`, or Godot-specific implementation advice from older drafts. `docs/05_TECHNICAL_ARCHITECTURE.md` and root `AGENTS.md` supersede all earlier technical plans.
