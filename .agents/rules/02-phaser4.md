---
trigger: glob
globs: "**/src/scenes/**/*.ts, **/src/gameplay/**/*.ts, **/src/main.ts"
description: Phaser 4.3.0 API rules, thin scenes, Arcade Physics boundaries, and Tiled JSON map compatibility.
---

# Phaser 4 Rules

- Phaser 4.3.0 is pinned for the prototype.
- Read `phaser4-core` and relevant official Phaser Agent Skills before coding.
- Never copy Phaser 3 API snippets without confirming the v4 API.
- Keep Scene classes thin; move combat, world, quest and save logic into separate modules.
- Use Arcade Physics for early movement/terrain collision only; do not use physics body overlap as the sole source of combat damage truth.
- Tiled JSON maps must embed tilesets and use JSON layer data compatible with Phaser's Tiled loader.
- Use object layers and stable IDs to describe gameplay objects.
