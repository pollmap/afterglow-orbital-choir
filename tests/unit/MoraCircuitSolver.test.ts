import { describe, expect, it } from 'vitest';
import circuitData from '../../src/data/progression/astrolabe-circuit-nodes.json';
import {
  solveMoraCircuit,
  type CircuitComponentDef,
  type CircuitPlacement,
} from '../../src/domain/progression/MoraCircuitSolver';

const catalog = circuitData.components as unknown as CircuitComponentDef[];

describe('Astrolabe / MORA Circuit Solver (4x4 Relay Board BFS)', () => {
  it('activates output_melee component only when wired from power_core (0,1) to (3,0)', () => {
    const placements: CircuitPlacement[] = [
      { col: 1, row: 1, kind: 'wire' },
      { col: 2, row: 1, kind: 'component', componentId: 'gold_bus_bar' },
      { col: 2, row: 0, kind: 'wire' },
    ];
    const res = solveMoraCircuit(4, 4, placements, catalog);
    expect(res.connectedOutputs).toContain('output_melee');
    expect(res.activeComponentIds).toContain('gold_bus_bar');
    expect(res.aggregatedEffects.deflectWindowBonusFrames).toBe(2);
    expect(res.rejectedPlacements).toBe(0);
  });

  it('prevents backflow between adjacent output nodes (3,1) and (3,0)', () => {
    const cleanPlacements: CircuitPlacement[] = [
      { col: 1, row: 1, kind: 'wire' },
      { col: 2, row: 1, kind: 'wire' },
    ];
    const res = solveMoraCircuit(4, 4, cleanPlacements, catalog);
    expect(res.connectedOutputs).toEqual(['output_signal']);
    expect(res.connectedOutputs).not.toContain('output_melee');
    expect(res.poweredCells.some((c) => c.col === 3 && c.row === 0)).toBe(false);
  });

  it('rejects placements overlapping fixed core/output nodes', () => {
    const badPlacements: CircuitPlacement[] = [
      { col: 0, row: 1, kind: 'wire' },
      { col: 3, row: 0, kind: 'wire' },
    ];
    const res = solveMoraCircuit(4, 4, badPlacements, catalog);
    expect(res.rejectedPlacements).toBe(2);
    expect(res.connectedOutputs).toEqual([]);
  });

  it('requires all 3 outputs for 2x2 damaged_soc_wafer', () => {
    const partial: CircuitPlacement[] = [
      { col: 1, row: 1, kind: 'component', componentId: 'damaged_soc_wafer' },
      { col: 2, row: 0, kind: 'wire' },
    ];
    const resPartial = solveMoraCircuit(4, 4, partial, catalog);
    expect(resPartial.connectedOutputs).toContain('output_melee');
    expect(resPartial.connectedOutputs).toContain('output_signal');
    expect(resPartial.connectedOutputs).not.toContain('output_mobility');
    expect(resPartial.activeComponentIds).not.toContain('damaged_soc_wafer');

    const full: CircuitPlacement[] = [
      ...partial,
      { col: 2, row: 3, kind: 'wire' },
    ];
    const resFull = solveMoraCircuit(4, 4, full, catalog);
    expect(resFull.connectedOutputs.length).toBe(3);
    expect(resFull.activeComponentIds).toContain('damaged_soc_wafer');
    expect(resFull.aggregatedEffects.criticalExecutionMultiplier).toBe(1.4);
  });
});
