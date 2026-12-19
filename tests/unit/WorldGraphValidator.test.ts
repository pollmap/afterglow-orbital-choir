import { describe, expect, it } from 'vitest';
import worldGraph from '../../src/data/world/world-graph.json';
import { validateWorldGraph, type WorldGraphDef } from '../../src/domain/world/WorldGraphValidator';

describe('Dark Souls 1 Vertical Interconnected World Graph', () => {
  it('validates all room links, symmetry, hub reachability, and DS1 loop density', () => {
    const report = validateWorldGraph(worldGraph as unknown as WorldGraphDef);
    expect(report.errors).toEqual([]);
    expect(report.valid).toBe(true);
    expect(report.reachableCount).toBe(worldGraph.rooms.length);
    // At least 3 major vertical/inter-zone loops (Dark Souls 1 topology)
    expect(report.cycleCount).toBeGreaterThanOrEqual(4);
    // At least 3 Elden Ring-style optional side pockets
    expect(report.optionalPocketCount).toBeGreaterThanOrEqual(3);
  });
});
