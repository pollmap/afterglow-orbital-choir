---
trigger: glob
globs: "**/src/data/**/*.json, **/src/domain/**/*.ts"
description: 60Hz combat frame data contracts, hitbox/hurtbox separation, unified HitResolver, and resource separation rules.
---

# Combat Data and Timing

- Simulation target: 60 ticks per second.
- Attack definitions specify startup, active and recovery frames.
- Hitboxes are active only during the authored active interval.
- Movement body, hurtbox and attack hitbox are separate.
- All damage flows through one HitResolver.
- Stamina, posture, HP and interference are separate quantities.
- Every enemy telegraph must be readable and tested against its actual hit frame.
- Timing values in the spec are hypotheses, not final balance.
