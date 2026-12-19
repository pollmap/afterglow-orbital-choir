# Research Reference Register — checked 2026-12-19

아래 자료는 공식 문서와 원저장소 중심입니다. 링크와 버전은 개발 시작 전에 재확인하고, 프로젝트에 코드나 에셋을 가져올 때는 라이선스와 유지보수 상태를 별도로 확인합니다.

## A. Main engine / framework

1. Phaser 4 docs: https://phaser.io/oss/docs/
   - HTML5 game framework, JavaScript/TypeScript, WebGL/Canvas, Scenes, Cameras, Input, Animations, Audio, Tilemaps, Arcade and Matter Physics.
2. Phaser 4.3.0 release (2026-12-10): https://phaser.io/news/2026/12/phaser-v4-3-0-arrakis-released
   - World3D, 32 features, 34 changes, 175 bug fixes, Phaser Agent Skills.
3. Phaser 4.3.0 download/release: https://phaser.io/download/release/v4.3.0
4. Phaser official AI skills install: https://phaser.io/download
   - `npx skills add phaser.io --skill '*' -y`; follow the official skill files before generating Phaser 4 code.
5. Phaser 4 examples repository: https://github.com/phaserjs/examples
   - More than 3,000 runnable Phaser 4 examples. Repository source is MIT, but its README warns that the bundled assets are not covered by that source-code license and may not be reused in commercial games. Study code structure; verify each asset separately.
6. Phaser Tilemaps: https://www.phaser.io/oss/docs/phaser/concepts/tilemaps
7. Phaser Arcade Physics: https://www.phaser.io/oss/docs/phaser/concepts/physics/arcade

## B. Alternative render / physics libraries

7. Three.js docs: https://threejs.org/docs/
8. Three.js OrthographicCamera: https://threejs.org/docs/pages/OrthographicCamera.html
9. Three.js GLTFLoader: https://threejs.org/docs/pages/GLTFLoader.html
10. Three.js AnimationMixer: https://threejs.org/docs/pages/AnimationMixer
11. PixiJS architecture: https://pixijs.com/8.x/guides/concepts/architecture
12. Rapier JS guide: https://www.rapier.rs/docs/user_guides/javascript/getting_started_js/
13. Rapier overview / license: https://www.rapier.rs/docs/

## C. Toolchain, map editor, desktop wrapper, testing

14. Vite releases: https://vite.dev/releases/ (Vite 8.4 listed as receiving regular patches as of the research date)
15. Vite 8.4 announcement: https://vite.dev/blog/announcing-vite8-4
16. Tiled editor: https://www.mapeditor.org/
17. Tiled JSON export: https://doc.mapeditor.org/en/stable/manual/export-generic/
18. Tiled Phaser integration: https://www.phaser.io/oss/docs/phaser/concepts/tilemaps
19. Tauri 2 start: https://v2.tauri.app/start/
20. Tauri architecture: https://v2.tauri.app/concept/architecture/
21. Vitest 5.1 announcement: https://vitest.dev/blog/vitest-5-1
22. Playwright releases: https://github.com/microsoft/playwright/releases (1.66.1 visible on 2026-12-19)

## D. Antigravity

23. Antigravity docs overview: https://antigravity.google/docs/
24. How AI agents work: https://antigravity.google/docs/learn/how-agents-work/
25. Custom subagents: https://antigravity.google/docs/subagents/
26. Swarm/teamwork orchestration: https://antigravity.google/docs/teamwork/
27. Agent skills documentation: https://antigravity.google/docs/agent-skills/
28. Browser subagent documentation: https://antigravity.google/docs/browser/

Use `/swarm` for tasks that split cleanly into independent workstreams, `/teamwork` for long multi-milestone projects requiring milestone handoffs and audits, `/boost` for deeply coupled debugging, and focused subagents for research or browser testing. Some orchestrators and usage limits may depend on Antigravity surface and plan.

## E. Design-study references (not content to copy)

29. Nine Sols: https://store.redcandlegames.com/projects/ninesols
30. Hollow Knight: https://www.hollowknight.com/
31. Blasphemous 2: https://www.team17.com/games/blasphemous-2/
32. Elden Ring: https://en.bandainamcoent.eu/elden-ring/elden-ring
33. 2001: A Space Odyssey (film reference): https://www.warnerbros.com/movies/2001-space-odyssey

Study only high-level design principles: telegraph readability, interconnected exploration, visual composition, environmental storytelling, and mystery pacing. Do not copy protected characters, dialogue, maps, animation, sound, UI, or exact encounters.

## F. Real-world technology inspirations (fictional extrapolation must be labeled)

34. NASA Space Communications and Navigation: https://www.nasa.gov/communicating-with-missions/
35. NASA orbital debris overview: https://orbitaldebris.jsc.nasa.gov/
36. Starlink responsible space operations / collision avoidance information: https://www.starlink.com/technology

Real technologies such as satellite relay links, remote sensing, autonomous maneuver planning, distributed infrastructure, and delayed communications inspired the fictional CANTICLE system. The story does not claim that real satellite constellations are conscious or operate as a planetary AI.

## License / adoption policy

- Phaser is MIT licensed according to its official distribution pages.
- Tiled / LDtk / Rapier / Three.js / PixiJS each have their own license and dependency conditions; verify before redistribution.
- Asset licenses are per asset, not inferred from a marketplace or repository label.
- Record attribution and modifications in `ASSET_REGISTER.csv`.
