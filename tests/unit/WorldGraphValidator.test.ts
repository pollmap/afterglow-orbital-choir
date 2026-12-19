import { describe, expect, it } from 'vitest';
import worldGraph from '../../src/data/world/world-graph.json';
import { validateWorldGraph, type WorldGraphDef } from '../../src/domain/world/WorldGraphValidator';

describe('Dark Souls 1 Vertical Interconnected World Graph Validator', () => {
  it('detects duplicate room IDs, missing hub, broken targets, self-loops, duplicate doors, and asymmetric targetDoorId', () => {
    const badGraph: WorldGraphDef = {
      schemaVersion: '4.0',
      hubRoomId: 'MISSING_HUB',
      rooms: [
        {
          id: 'R1',
          zone: 'Z1',
          elevation: 0,
          role: 'traversal',
          hasGroundingStation: false,
          hasRelayAnchor: false,
          exits: [
            { doorId: 'd1', targetRoomId: 'R1', targetDoorId: 'd1', kind: 'open' }, // self-loop
            { doorId: 'd1', targetRoomId: 'GHOST', targetDoorId: 'd0', kind: 'open' }, // dup door + broken target
            { doorId: 'd2', targetRoomId: 'R2', targetDoorId: 'back_d', kind: 'open' }, // targetDoorId mismatch
          ],
        },
        {
          id: 'R1', // duplicate room id
          zone: 'Z1',
          elevation: 0,
          role: 'traversal',
          hasGroundingStation: false,
          hasRelayAnchor: false,
          exits: [],
        },
        {
          id: 'R2',
          zone: 'Z1',
          elevation: 0,
          role: 'traversal',
          hasGroundingStation: false,
          hasRelayAnchor: false,
          exits: [{ doorId: 'back_d', targetRoomId: 'R1', targetDoorId: 'wrong_door', kind: 'open' }],
        },
      ],
    };

    const report = validateWorldGraph(badGraph);
    expect(report.valid).toBe(false);
    expect(report.errors.some((e) => e.includes('Duplicate room id'))).toBe(true);
    expect(report.errors.some((e) => e.includes('Missing hubRoomId'))).toBe(true);
    expect(report.errors.some((e) => e.includes('Self-loop'))).toBe(true);
    expect(report.errors.some((e) => e.includes("Duplicate doorId 'd1'"))).toBe(true);
    expect(report.errors.some((e) => e.includes("Broken targetRoomId 'GHOST'"))).toBe(true);
    expect(report.errors.some((e) => e.includes('Asymmetric door link'))).toBe(true);
  });

  it('counts bidirectional one-way shortcuts once and computes E - V + C accurately on disconnected graphs', () => {
    const graphWithShortcutAndIsland: WorldGraphDef = {
      schemaVersion: '4.0',
      hubRoomId: 'H01',
      rooms: [
        {
          id: 'H01',
          zone: 'Z1',
          elevation: 0,
          role: 'hub',
          hasGroundingStation: true,
          hasRelayAnchor: false,
          exits: [
            { doorId: 'e1', targetRoomId: 'R1', targetDoorId: 'w1', kind: 'open' },
            {
              doorId: 'lift_in',
              targetRoomId: 'R1',
              targetDoorId: 'lift_out',
              kind: 'one_way_shortcut',
              unlockedByFlag: 'flag_lift',
            },
          ],
        },
        {
          id: 'R1',
          zone: 'Z1',
          elevation: 1,
          role: 'traversal',
          hasGroundingStation: false,
          hasRelayAnchor: false,
          exits: [
            { doorId: 'w1', targetRoomId: 'H01', targetDoorId: 'e1', kind: 'open' },
            {
              doorId: 'lift_out',
              targetRoomId: 'H01',
              targetDoorId: 'lift_in',
              kind: 'one_way_shortcut',
              unlocksFlag: 'flag_lift',
            },
          ],
        },
        // Disconnected 3-node cycle (island): E_island=3, V_island=3, C_island=1 => 1 cycle
        {
          id: 'I1',
          zone: 'Z2',
          elevation: 0,
          role: 'optional_dungeon',
          hasGroundingStation: false,
          hasRelayAnchor: false,
          exits: [
            { doorId: 'a', targetRoomId: 'I2', targetDoorId: 'a', kind: 'open' },
            { doorId: 'b', targetRoomId: 'I3', targetDoorId: 'b', kind: 'open' },
          ],
        },
        {
          id: 'I2',
          zone: 'Z2',
          elevation: 0,
          role: 'traversal',
          hasGroundingStation: false,
          hasRelayAnchor: false,
          exits: [
            { doorId: 'a', targetRoomId: 'I1', targetDoorId: 'a', kind: 'open' },
            { doorId: 'c', targetRoomId: 'I3', targetDoorId: 'c', kind: 'open' },
          ],
        },
        {
          id: 'I3',
          zone: 'Z2',
          elevation: 0,
          role: 'traversal',
          hasGroundingStation: false,
          hasRelayAnchor: false,
          exits: [
            { doorId: 'b', targetRoomId: 'I1', targetDoorId: 'b', kind: 'open' },
            { doorId: 'c', targetRoomId: 'I2', targetDoorId: 'c', kind: 'open' },
          ],
        },
      ],
    };

    const report = validateWorldGraph(graphWithShortcutAndIsland);
    expect(report.valid).toBe(false); // I1..I3 unreachable from H01
    expect(report.reachableCount).toBe(2);
    expect(report.shortcutEdgeCount).toBe(1); // single unique shortcut pair, NOT 2
    // E=4, V=5, C=2 => 4 - 5 + 2 = 1 cycle
    expect(report.cycleCount).toBe(1);
    expect(report.optionalPocketCount).toBe(1);
  });

  it('detects sequence break when L07 control room is reachable without defeating B01_WARDEN_ARENA, and passes when gated', () => {
    const makeGraph = (backDoorGated: boolean): WorldGraphDef => ({
      schemaVersion: '4.0',
      hubRoomId: 'H01_BELLWETHER_HUB',
      rooms: [
        {
          id: 'H01_BELLWETHER_HUB',
          zone: 'BELLWETHER',
          elevation: 0,
          role: 'hub',
          hasGroundingStation: true,
          hasRelayAnchor: false,
          exits: [
            { doorId: 'to_boss', targetRoomId: 'B01_WARDEN_ARENA', targetDoorId: 'from_hub', kind: 'open' },
            { doorId: 'to_side', targetRoomId: 'G01_ORCHARD_CANOPY', targetDoorId: 'from_hub', kind: 'open' },
          ],
        },
        {
          id: 'B01_WARDEN_ARENA',
          zone: 'OUTER_CAUSEWAY',
          elevation: 1,
          role: 'boss_arena',
          bossId: 'auriel_warden_04',
          hasGroundingStation: false,
          hasRelayAnchor: false,
          exits: [
            { doorId: 'from_hub', targetRoomId: 'H01_BELLWETHER_HUB', targetDoorId: 'to_boss', kind: 'open' },
            { doorId: 'to_l07', targetRoomId: 'L07_RELAY_CONTROL', targetDoorId: 'from_boss', kind: 'open' },
          ],
        },
        {
          id: 'L07_RELAY_CONTROL',
          zone: 'OUTER_CAUSEWAY',
          elevation: 1,
          role: 'narrative_choice',
          hasGroundingStation: false,
          hasRelayAnchor: false,
          exits: [
            { doorId: 'from_boss', targetRoomId: 'B01_WARDEN_ARENA', targetDoorId: 'to_l07', kind: 'open' },
            {
              doorId: 'to_g01',
              targetRoomId: 'G01_ORCHARD_CANOPY',
              targetDoorId: 'to_l07',
              kind: 'gated_by_ability',
              requiredAbility: 'relay_spool',
            },
          ],
        },
        {
          id: 'G01_ORCHARD_CANOPY',
          zone: 'GLASS_CLOISTER',
          elevation: 1,
          role: 'observation',
          hasGroundingStation: true,
          hasRelayAnchor: false,
          exits: [
            { doorId: 'from_hub', targetRoomId: 'H01_BELLWETHER_HUB', targetDoorId: 'to_side', kind: 'open' },
            backDoorGated
              ? {
                  doorId: 'to_l07',
                  targetRoomId: 'L07_RELAY_CONTROL',
                  targetDoorId: 'to_g01',
                  kind: 'gated_by_ability',
                  requiredAbility: 'relay_spool',
                }
              : { doorId: 'to_l07', targetRoomId: 'L07_RELAY_CONTROL', targetDoorId: 'to_g01', kind: 'open' },
          ],
        },
      ],
    });

    const broken = validateWorldGraph(makeGraph(false));
    expect(broken.sequenceBreakDetected).toBe(true);
    expect(broken.valid).toBe(false);

    const fixed = validateWorldGraph(makeGraph(true));
    expect(fixed.sequenceBreakDetected).toBe(false);
    expect(fixed.valid).toBe(true);

    // Also catches L08_SHORTCUT_LIFT reachable via flag-chained unlocksFlag before defeating B01
    const flagChainedLiftBreak: WorldGraphDef = {
      schemaVersion: '4.0',
      hubRoomId: 'H01_BELLWETHER_HUB',
      rooms: [
        {
          id: 'H01_BELLWETHER_HUB',
          zone: 'BELLWETHER',
          elevation: 0,
          role: 'hub',
          hasGroundingStation: true,
          hasRelayAnchor: false,
          exits: [
            { doorId: 'to_boss', targetRoomId: 'B01_WARDEN_ARENA', targetDoorId: 'from_hub', kind: 'open' },
            {
              doorId: 'to_lift',
              targetRoomId: 'L08_SHORTCUT_LIFT',
              targetDoorId: 'from_hub',
              kind: 'one_way_shortcut',
              unlockedByFlag: 'flag_early_lever',
            },
            { doorId: 'to_side', targetRoomId: 'SIDE', targetDoorId: 'from_hub', kind: 'open' },
          ],
        },
        {
          id: 'SIDE',
          zone: 'BELLWETHER',
          elevation: 0,
          role: 'traversal',
          hasGroundingStation: false,
          hasRelayAnchor: false,
          exits: [
            {
              doorId: 'from_hub',
              targetRoomId: 'H01_BELLWETHER_HUB',
              targetDoorId: 'to_side',
              kind: 'open',
              unlocksFlag: 'flag_early_lever',
            },
          ],
        },
        {
          id: 'B01_WARDEN_ARENA',
          zone: 'OUTER_CAUSEWAY',
          elevation: 1,
          role: 'boss_arena',
          bossId: 'auriel_warden_04',
          hasGroundingStation: false,
          hasRelayAnchor: false,
          exits: [{ doorId: 'from_hub', targetRoomId: 'H01_BELLWETHER_HUB', targetDoorId: 'to_boss', kind: 'open' }],
        },
        {
          id: 'L08_SHORTCUT_LIFT',
          zone: 'OUTER_CAUSEWAY',
          elevation: 1,
          role: 'shortcut',
          hasGroundingStation: false,
          hasRelayAnchor: false,
          exits: [
            {
              doorId: 'from_hub',
              targetRoomId: 'H01_BELLWETHER_HUB',
              targetDoorId: 'to_lift',
              kind: 'one_way_shortcut',
              unlocksFlag: 'flag_early_lever',
            },
          ],
        },
      ],
    };
    const chained = validateWorldGraph(flagChainedLiftBreak);
    expect(chained.sequenceBreakDetected).toBe(true);
    expect(chained.valid).toBe(false);
  });

  it('validates live world-graph.json links, symmetry, hub reachability, DS1 loop density, and sequence-break protection', () => {
    const report = validateWorldGraph(worldGraph as unknown as WorldGraphDef);
    expect(report.errors).toEqual([]);
    expect(report.valid).toBe(true);
    expect(report.sequenceBreakDetected).toBe(false);
    expect(report.reachableCount).toBe(17);
    expect(report.campaignActiveCount).toBe(17);
    expect(report.bossArenaCount).toBe(5);
    expect(report.shortcutEdgeCount).toBe(4);
    expect(report.cycleCount).toBeGreaterThanOrEqual(4);
    expect(report.optionalPocketCount).toBeGreaterThanOrEqual(3);
  });
});
