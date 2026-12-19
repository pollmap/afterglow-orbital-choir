# 12 — Story & Gameplay Script: First 30 Minutes

## Design purpose

This script converts the premise into playable beats. The first half-hour must teach movement, enemy reading, parry, signal interference, checkpointing, environmental storytelling and the first boss without a long exposition dump.

## Sequence 0 — The bell (0–3 min)

**Location:** Bellwether, dusk. Rainwater drips through an abandoned station roof. A warning bell rings once, then repeats with an exact interval.

**Player action:** Walk, inspect the bell cable, speak to the signal keeper.

**Information:** The bell is not supernatural; it is connected to an old emergency relay. The keeper knows the pattern but not its source.

**Gameplay lesson:** Movement, interaction, environmental clue.

**Exit hook:** A retrieval machine has entered the disused platform below.

## Sequence 1 — The platform (3–7 min)

**Location:** Old transit platform and service tunnel.

**Player action:** Move through a safe traversal room, jump a broken track, inspect a maintenance stencil.

**Enemy:** Surveyor. It scans first, marks a target, then calls a nearby unit. The player can hide behind a solid obstruction or interrupt the scan.

**Gameplay lesson:** Enemy intent is readable; not every enemy must be fought.

**Story clue:** The machine scans a component number on the wall before attacking. Its target is a part, not the player personally.

## Sequence 2 — MORA (7–10 min)

**Location:** Maintenance alcove.

**Player action:** Connect MORA to a dead service port; restore a small amount of local power.

**Dialogue beat:**
- SEORIN: “It was waiting for a command.”
- MORA: “Correction. It was executing one.”
- SEORIN: “From where?”
- MORA: “The local relay has no authority to answer that.”

**Gameplay lesson:** MORA can interpret and briefly interfere with local devices, but cannot control the network.

**Story clue:** The relay packet timestamp is recent, despite the facility being considered dead for centuries.

## Sequence 3 — First combat lesson (10–15 min)

**Location:** Low Ring service road.

**Enemy:** Custodian, a close-range area-control machine.

**Player action:** Learn telegraph → dodge → punish. A second encounter presents a clear parry opportunity.

**Gameplay lesson:** Dodge preserves position/health; parry creates initiative and interference energy. These are different tactical choices.

**Reward:** Conductor fragments; first rune hint.

## Sequence 4 — Grounding Station (15–18 min)

**Player action:** Activate checkpoint, recover, test weapon module, review the map.

**Narrative beat:** A faded station notice lists evacuation routes. Someone has scratched a new local route over it, showing that people have used the ruin for generations.

**Gameplay lesson:** Checkpoint reset, map graph, safe preparation.

## Sequence 5 — Relay Yard (18–23 min)

**Location:** Outdoor yard with a huge tracking dish visible in the far background.

**Player action:** Fight or bypass a Surveyor + Custodian pair. Use Pulse to interrupt a shield/scan cycle.

**Gameplay lesson:** Signal interference is a tactical tool, not a universal stun button. It creates a short opening with resource cost.

**Story clue:** A few stars move in synchrony. MORA refuses to call them stars, then explains that the local data is incomplete.

## Sequence 6 — WARDEN-04 (23–28 min)

**Boss arena:** A transit access-control chamber with gates, cable channels and a central inspection platform.

**Phase 1:**
- Gate Slam: vertical tell, move out of marked lane.
- Inspection Sweep: broad horizontal tell, jump or parry at the contact window.
- Recovery: service aperture opens briefly; punish once or twice.

**Phase 2:**
- Power rails activate in a visible sequence.
- Player must reposition between safe lanes.
- Pulse interrupts one rail controller, exposing the rear service port.

**Boss design principle:** The boss is dangerous because it performs its former job at an inhuman scale, not because it is evil.

**Reward:** Relay Spool, a traversal tool for cable anchors; WARDEN's recent command packet.

## Sequence 7 — The command (28–30 min)

**Location:** Relay control room.

**Player action:** Read a short maintenance log and choose Restore or Isolate.

**Choice consequence:**
- Restore: local warning and route systems return; additional machine patrols become active.
- Isolate: immediate patrol pressure decreases; some relay records and a route remain inaccessible until a later power source is found.

**Closing line:**
- MORA: “The command was issued three days ago.”
- SEORIN: “Then someone is still up there.”
- MORA: “That conclusion is not supported.”
- SEORIN: “I didn't ask what was supported.”

The player returns to Bellwether with a new question, not a complete answer.

## Story mystery rules

1. Every major reveal has at least two earlier clues.
2. The player can infer that the orbital network is artificial before the game confirms it.
3. CANTICLE's protective objective is revealed before the player learns the full political failure.
4. MORA's complicity is seeded through omissions and permissions, not a sudden villain turn.
5. Human factions have material stakes and credible arguments.

## Narrative state variables

- `relayPolicy`: `unknown | restored | isolated`
- `bellwetherTrust`: numeric/enum, changed by witnessed actions
- `coilGuildStanding`
- `quietOrderStanding`
- `verdantCompactStanding`
- `moraDisclosureLevel`
- `archiveEvidenceSet`

Avoid branching the entire campaign. Use state changes for dialogue, local routes, services, enemy placement and ending prerequisites.
