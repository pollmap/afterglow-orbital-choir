import { describe, expect, it } from 'vitest';
import circuitData from '../../src/data/progression/astrolabe-circuit-nodes.json';
import {
  solveMoraCircuit,
  solveMoraCircuitFromSpec,
  type CircuitBoardSpec,
  type CircuitComponentDef,
  type CircuitPlacement,
} from '../../src/domain/progression/MoraCircuitSolver';

const TEST_CATALOG: readonly CircuitComponentDef[] = [
  {
    id: 'hv_capacitor',
    size: [1, 1],
    targetOutput: 'any',
    effects: { maxInterferenceBonus: 25, decayMultiplier: 0.75 },
  },
  {
    id: 'aux_capacitor',
    size: [1, 1],
    targetOutput: 'any',
    effects: { maxInterferenceBonus: 15, decayMultiplier: 0.8 },
  },
  {
    id: 'gold_bus_bar',
    size: [1, 1],
    targetOutput: 'output_melee',
    effects: { deflectWindowBonusFrames: 2, guardCounterPostureMultiplier: 1.2 },
  },
  {
    id: 'schottky_diode',
    size: [1, 1],
    targetOutput: 'output_mobility',
    effects: { dodgeIFrameBonus: 2, staminaCostMultiplier: 0.9 },
  },
  {
    id: 'damaged_soc_wafer',
    size: [2, 2],
    targetOutput: 'all_connected',
    effects: { criticalExecutionMultiplier: 1.4, healRatioOnCritical: 0.15 },
  },
];

describe('Astrolabe / MORA Circuit Solver (Topology, Wire Budget & Multipliers)', () => {
  it('activates output_melee component only when sitting on a simple conductive path from power_core (0,1) to (3,0)', () => {
    const placements: CircuitPlacement[] = [
      { col: 1, row: 1, kind: 'wire' },
      { col: 2, row: 1, kind: 'component', componentId: 'gold_bus_bar' },
      { col: 2, row: 0, kind: 'wire' },
    ];
    const res = solveMoraCircuit(4, 4, placements, TEST_CATALOG);
    expect(res.connectedOutputs).toContain('output_melee');
    expect(res.activeComponentIds).toContain('gold_bus_bar');
    expect(res.aggregatedEffects.deflectWindowBonusFrames).toBe(2);
    expect(res.aggregatedEffects.guardCounterPostureMultiplier).toBe(1.2);
    expect(res.rejectedPlacements).toBe(0);
    expect(res.wiresUsed).toBe(2);
  });

  it('rejects dead-end stub components that do NOT lie on a path to their targetOutput', () => {
    // Wire goes (0,1) -> (0,0) -> (1,0) -> (2,0) -> output_melee (3,0),
    // while gold_bus_bar dangles as a dead-end leaf at (0,2) off power_core
    const deadEndOffCore: CircuitPlacement[] = [
      { col: 0, row: 0, kind: 'wire' },
      { col: 1, row: 0, kind: 'wire' },
      { col: 2, row: 0, kind: 'wire' },
      { col: 0, row: 2, kind: 'component', componentId: 'gold_bus_bar' },
    ];
    const res1 = solveMoraCircuit(4, 4, deadEndOffCore, TEST_CATALOG);
    expect(res1.connectedOutputs).toContain('output_melee');
    expect(res1.activeComponentIds).not.toContain('gold_bus_bar');

    // Also reject a dead-end stub hanging off an intermediate wire
    const deadEndOffWire: CircuitPlacement[] = [
      { col: 1, row: 1, kind: 'wire' },
      { col: 2, row: 1, kind: 'wire' },
      { col: 2, row: 0, kind: 'wire' },
      { col: 1, row: 2, kind: 'component', componentId: 'hv_capacitor' },
    ];
    const res2 = solveMoraCircuit(4, 4, deadEndOffWire, TEST_CATALOG);
    expect(res2.connectedOutputs).toContain('output_melee');
    expect(res2.activeComponentIds).not.toContain('hv_capacitor');
  });

  it('multiplies *Multiplier effects via *= instead of summing them, while adding flat stats via +=', () => {
    const placements: CircuitPlacement[] = [
      { col: 1, row: 1, kind: 'component', componentId: 'hv_capacitor' },
      { col: 2, row: 1, kind: 'component', componentId: 'aux_capacitor' },
    ];
    const res = solveMoraCircuit(4, 4, placements, TEST_CATALOG);
    expect(res.connectedOutputs).toEqual(['output_signal']);
    expect(res.activeComponentIds).toContain('hv_capacitor');
    expect(res.activeComponentIds).toContain('aux_capacitor');
    // Additive: 25 + 15 = 40
    expect(res.aggregatedEffects.maxInterferenceBonus).toBe(40);
    // Multiplicative: 0.75 * 0.8 = 0.6 (NOT 1.55!)
    expect(res.aggregatedEffects.decayMultiplier).toBe(0.6);
  });

  it('prevents backflow between adjacent output nodes (3,1) and (3,0)', () => {
    const cleanPlacements: CircuitPlacement[] = [
      { col: 1, row: 1, kind: 'wire' },
      { col: 2, row: 1, kind: 'wire' },
    ];
    const res = solveMoraCircuit(4, 4, cleanPlacements, TEST_CATALOG);
    expect(res.connectedOutputs).toEqual(['output_signal']);
    expect(res.connectedOutputs).not.toContain('output_melee');
    expect(res.poweredCells.some((c) => c.col === 3 && c.row === 0)).toBe(false);
  });

  it('enforces wireBudget, rejects duplicate componentIds, non-integer coords, out-of-bounds, and fixed overlaps', () => {
    const placements: CircuitPlacement[] = [
      { col: 0, row: 1, kind: 'wire' }, // overlaps fixed core -> rejected (1)
      { col: 3, row: 0, kind: 'wire' }, // overlaps fixed output -> rejected (2)
      { col: 1.5, row: 1, kind: 'wire' }, // non-integer -> rejected (3)
      { col: -1, row: 0, kind: 'wire' }, // OOB -> rejected (4)
      { col: 1, row: 1, kind: 'wire' }, // ok wire #1
      { col: 2, row: 1, kind: 'wire' }, // ok wire #2 (budget exhausted at 2)
      { col: 2, row: 0, kind: 'wire' }, // exceeds wireBudget=2 -> rejected (5)
      { col: 1, row: 2, kind: 'component', componentId: 'hv_capacitor' }, // ok
      { col: 2, row: 2, kind: 'component', componentId: 'hv_capacitor' }, // duplicate componentId -> rejected (6)
      { col: 0, row: 3, kind: 'component', componentId: 'unknown_part' }, // unknown -> rejected (7)
      { col: 3, row: 2, kind: 'component', componentId: 'damaged_soc_wafer' }, // 2x2 OOB -> rejected (8)
    ];
    const res = solveMoraCircuit(4, 4, placements, TEST_CATALOG, { wireBudget: 2 });
    expect(res.wiresUsed).toBe(2);
    expect(res.rejectedPlacements).toBe(8);
    expect(res.connectedOutputs).toEqual(['output_signal']);

    // Invalid wireBudget (<0, NaN, float) must clamp to 0 allowed wires, NEVER fall back to unlimited
    for (const badBudget of [-1, Number.NaN, 1.5]) {
      const badRes = solveMoraCircuit(4, 4, [{ col: 1, row: 1, kind: 'wire' }], TEST_CATALOG, {
        wireBudget: badBudget,
      });
      expect(badRes.wiresUsed).toBe(0);
      expect(badRes.rejectedPlacements).toBe(1);
    }
  });

  it('supports dynamic board dimensions and custom fixedNodes from board spec (no hardcoded 4x4)', () => {
    const customSpec: CircuitBoardSpec = {
      gridSize: { cols: 3, rows: 3 },
      wireBudgetInitial: 2,
      fixedNodes: {
        power_core: { col: 0, row: 0 },
        output_melee: { col: 2, row: 0 },
        output_signal: { col: 2, row: 1 },
        output_mobility: { col: 2, row: 2 },
      },
      components: TEST_CATALOG,
    };
    const res = solveMoraCircuitFromSpec(customSpec, [
      { col: 1, row: 0, kind: 'component', componentId: 'gold_bus_bar' },
    ]);
    expect(res.connectedOutputs).toEqual(['output_melee']);
    expect(res.activeComponentIds).toEqual(['gold_bus_bar']);
    expect(res.rejectedPlacements).toBe(0);

    // Out-of-bounds board size returns empty safely
    const invalid = solveMoraCircuit(0, 0, [{ col: 0, row: 0, kind: 'wire' }], TEST_CATALOG);
    expect(invalid.poweredCells).toEqual([]);
    expect(invalid.rejectedPlacements).toBe(1);
  });

  it('requires all 3 outputs routed through 2x2 damaged_soc_wafer and works with live astrolabe-circuit-nodes.json', () => {
    const partial: CircuitPlacement[] = [
      { col: 1, row: 1, kind: 'component', componentId: 'damaged_soc_wafer' },
      { col: 2, row: 0, kind: 'wire' },
    ];
    const resPartial = solveMoraCircuit(4, 4, partial, TEST_CATALOG);
    expect(resPartial.connectedOutputs).toContain('output_melee');
    expect(resPartial.connectedOutputs).toContain('output_signal');
    expect(resPartial.connectedOutputs).not.toContain('output_mobility');
    expect(resPartial.activeComponentIds).not.toContain('damaged_soc_wafer');

    const full: CircuitPlacement[] = [...partial, { col: 2, row: 3, kind: 'wire' }];
    const resFull = solveMoraCircuit(4, 4, full, TEST_CATALOG);
    expect(resFull.connectedOutputs.length).toBe(3);
    expect(resFull.activeComponentIds).toContain('damaged_soc_wafer');
    expect(resFull.aggregatedEffects.criticalExecutionMultiplier).toBe(1.4);

    // Verify live JSON contract loads cleanly through solveMoraCircuitFromSpec
    const liveSpec = circuitData as unknown as CircuitBoardSpec;
    const liveRes = solveMoraCircuitFromSpec(liveSpec, [
      { col: 1, row: 1, kind: 'wire' },
      { col: 2, row: 1, kind: 'wire' },
    ]);
    expect(liveRes.rejectedPlacements).toBe(0);
    expect(liveRes.wiresUsed).toBe(2);
    expect(liveRes.connectedOutputs).toContain('output_signal');
  });
});
