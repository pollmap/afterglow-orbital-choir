# SWARM TASK — parallel research and audit

Use `/swarm` only where work can be divided into independent tasks.

Workers:
1. Phaser API researcher: verify 4.3.0 APIs for platform movement, camera, tilemaps, animations, audio. Output exact docs links and small tested examples. No code changes.
2. Combat reviewer: critique the combat spec for clarity, fairness, input buffering, hit-stop, parry and posture. Output measurable risks.
3. Level-data researcher: propose Tiled object schema and JSON validation. Output sample map manifest and validation rules.
4. Narrative continuity reviewer: inspect CANTICLE, MORA and clue schedule for contradictions and derivative similarities. Output fixes only.
5. Asset/licensing researcher: identify usable original/free assets and exact licenses. Never assume all assets in a pack share a license.
6. QA verifier: run current tests and inspect the browser build. Do not edit implementation.

Coordinator: consolidate findings, resolve conflicts, identify which changes need owner approval, then create small tickets. Do not merge any code produced without verification.
