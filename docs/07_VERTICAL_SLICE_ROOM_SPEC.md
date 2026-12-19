# 07 — Vertical Slice: Room-by-Room Production Specification

**Purpose:** make the first 20–30 minute route directly buildable. All numbers remain prototype hypotheses until playtested.

## 1. Slice acceptance goals

1. The player understands movement, one weapon, attack timing, dodge and deflect.
2. Signal Interference changes enemy behavior in a readable way.
3. The first boss teaches pattern learning and a maintenance-panel opening.
4. A checkpoint and shortcut make the room graph feel connected.
5. The player discovers that an old relay is receiving current commands.

## 2. Room flow

```text
L01 Bellwether Gate
   |
L02 Ring Road ---- S01 Service Tunnel (optional)
   |
L03 Scanner Verge
   |
L04 Grounding Station
   |
L05 Relay Yard
   |
L06 Relay Control Approach
   |
B01 WARDEN-04 Arena
   |
L07 Relay Control Room
   |
L08 Shortcut Lift -> returns to L04
```

## 3. Room specifications

### L01 — Bellwether Gate
- Purpose: teach move, jump, interact, tone.
- Geometry: flat two-screen street, one low obstacle, visible inaccessible rail platform.
- Threats: none; one short authored incident after player interaction.
- Props: water pump, transit sign, warning bell, patched cable.
- QA: player cannot get trapped behind props; signs readable at 1280x720.

### L02 — Ring Road
- Purpose: teach safe movement and spatial reading.
- Geometry: gentle elevation, one low platform, overhead road sign landmark.
- Threat: distant Surveyor scans but does not attack until the player crosses a marked line.
- Interaction: manual lever raises a dead road barrier.
- Secret hint: service door visible in the background but unreachable on first pass.

### L03 — Scanner Verge
- Purpose: teach ranged telegraphs and line-of-sight.
- Geometry: one long lane, two cover pockets.
- Threat: one Surveyor. It scans, paints a targeting line, pauses, fires a bolt.
- Counterplay: break line of sight, dodge, or Pulse during charge.
- Reward: small resource cache and one record fragment.
- QA: Surveyor cannot shoot through designated cover; warning is both visible and audible.

### S01 — Service Tunnel (optional)
- Purpose: curiosity reward and hidden loop.
- Geometry: narrow passage below road surface, drop-down and return ladder.
- Threat: one Custodian with room to retreat.
- Reward: Capacitor module (post-slice upgrade) or a small material cache in the MVP.
- QA: discovered through sound / airflow cue; no mandatory item hidden here.

### L04 — Grounding Station
- Purpose: safe zone, checkpoint, rest and recovery.
- Systems: rest, save, heal, one loadout placeholder.
- Narrative: a grounding symbol has become a religious mark.
- QA: resting resets standard enemies in L02–L03; boss state follows its explicit encounter rule.

### L05 — Relay Yard
- Purpose: teach mixed enemy priority and signal interruption.
- Geometry: broad yard, one raised platform, a Wisp Relay support node (optional after MVP).
- MVP threat: one Custodian; a second enemy is added only after basic combat is readable.
- Environmental device: maintenance port opens a side gate or reveals a power route after Pulse.
- QA: encounter is beatable without Signal Cells; Pulse provides a tactical advantage.

### L06 — Relay Control Approach
- Purpose: pressure corridor before boss.
- Geometry: two compact rooms, one drop-down, return lift visible but locked.
- Threat: one Custodian or one Surveyor variant, not both on first entry.
- Clue: maintenance plate reads `PERIMETER / AUTHORIZED TECHNICIANS ONLY`.
- QA: no unavoidable fall damage; return lift visible before boss.

### B01 — WARDEN-04 Arena
- Purpose: prove the combat loop.
- Geometry: spacing lane, retreat area, two low obstructions, no lethal pit.
- Boss: two phases.
- Phase transition: around 60% HP, connects to relay and activates two floor lanes after visible charge-up.
- Reward: Relay Spool, first major record, route unlock.
- QA: tracking does not snap unfairly; every damaging lane is telegraphed; missed deflect can be recovered with dodge / spacing.

### L07 — Relay Control Room
- Purpose: first narrative reversal.
- Geometry: quiet compact room with no mandatory combat.
- Choice: restore local signal or keep it isolated.
- Reveal: command timestamp is current, not a centuries-old recording.
- MORA line: “This is not a recording. The source is answering now.”
- QA: player understands at least one consequence before confirming.

### L08 — Shortcut Lift
- Purpose: create a loop to checkpoint.
- Geometry: one-way elevator from control room to station-side platform.
- Reward: shortcut, changed NPC dialogue, new map branch.
- QA: return is clearly faster than retracing the route.

## 4. Prototype tuning hypotheses

### Player
- HP: 100
- Stamina: 100
- Light attack stamina: 8
- Dodge stamina: 20
- Heal charges: 3 (if healing is included in the current test build)
- Heal amount: 35 HP
- Signal Cells: 2
- Base move speed: start around 220 px/s at 1280x720.

### Custodian
- HP: 70
- Attack damage: 12
- Recovery: 0.65–0.9 sec
- Desynchronised duration: 2.0 sec (ordinary enemy only).

### WARDEN-04
- HP: start around 650; tune after blind playtests.
- Phase transition: 60% HP.
- Core exposure: 2.0–2.5 sec.
- Break threshold: 3 interference units (placeholder).
- Disruption resistance after break: 4 sec.

## 5. Dialogue / cutscene budget

- Opening setup: 30–45 sec.
- MORA activation: 20–30 sec.
- Boss intro: 5–8 sec, skippable after first clear.
- Network voice reveal: 15–25 sec.
- NPC return response: 20–30 sec.

Mandatory non-interactive presentation should remain under roughly two minutes in the first slice. The player should learn through spaces and actions.

## 6. Playtest questions

- Can the player explain why they were hit?
- Do they distinguish dodge from deflect?
- Do they use Pulse without an explicit tooltip after seeing its first example?
- Do they notice the optional tunnel?
- Do they understand the boss phase transition?
- Do they understand that the relay is receiving live commands?
- Which room do they want to explore further?
- Which action feels least responsive?
