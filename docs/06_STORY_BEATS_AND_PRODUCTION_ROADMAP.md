# 06 — Story Beats & Production Roadmap (V2.0)

## Story spine

- **Prologue — The Bell That Answered:** the signal bell at Bellwether is activated by a current packet; Seorin discovers MORA.
- **Act I — A Map Made of Stars:** low-ring facilities reveal that machines are receiving commands now, not merely replaying corrupted routines. WARDEN-04 guards the first relay.
- **Act II — The Cost of Light:** communities disagree about restoring power and water. The player sees that machine infrastructure both protects and harms.
- **Act III — The Voice Above:** clues reveal the orbital network CANTICLE and its continuity charter. The system preserved life but did not preserve political consent.
- **Act IV — A Charter of the Living:** Seorin gathers legitimate mandates from communities whose needs conflict. MORA discloses its recovery protocol.
- **Finale — The Choir Must Listen:** the player decides whether to re-charter, decentralize, or retain CANTICLE.

## Production roadmap

1. Phaser 4.3 Combat Lab: movement, jump, collision, attack frame windows.
2. Enemy interaction: telegraph, attack, recovery, deflect, hit reaction.
3. Signal Interference: Pulse and Desynchronised state.
4. First map: Tiled JSON room graph, checkpoint, doors, return shortcut.
5. WARDEN-04: two readable phases and maintenance-panel vulnerability.
6. Quest/world state: relay decision changes local patrol and NPC response.
7. Art/audio pass: player silhouette, enemy telegraphs, environment and sound cues.
8. External playtest and release candidate.

## Technology implementation

Use the web-native architecture in `docs/05_TECHNICAL_ARCHITECTURE.md`. The first project skeleton is Phaser + TypeScript + Vite; there is no Godot project in V2.0.
