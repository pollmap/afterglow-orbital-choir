---
trigger: always_on
description: Strict TypeScript, modular architecture, pure domain isolation, and stable ID conventions for AFTERGLOW V4.0.
---

# Code Style and Architecture

- TypeScript strict mode; avoid `any` unless an external API forces it and the boundary is documented.
- Prefer small modules with explicit interfaces.
- Avoid global mutable state; use narrow services passed to the scene or controller.
- Keep data definitions in `src/data` and pure game rules in `src/domain`.
- Use stable IDs for rooms, enemies, quests, doors, items and world flags.
- Do not couple quest completion to a Phaser display object.
- Avoid premature plugin adoption. Every new dependency requires purpose, version, license, bundle impact and maintenance check.
