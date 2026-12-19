---
name: combat-engineering
description: Implement and tune frame-authored Soulslike combat systems.
---
# Combat Engineering Skill

1. Read `docs/03_COMBAT_SPEC.md` and `.agents/rules/03-combat-data.md`.
2. Define behavior as explicit states and transitions.
3. Keep attack timing data-driven (startup/active/recovery frames).
4. Keep physics collider, hurtbox and attack hitbox separate.
5. Route all damage through one HitResolver.
6. Test edge cases: simultaneous hits, one attack hitting once, parry on first/last active frame, pause/hit-stop, target death during an attack.
7. Record tuning changes and reason in the balancing log.
