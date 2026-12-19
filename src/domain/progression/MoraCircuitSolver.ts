export type OutputNodeId = 'output_melee' | 'output_signal' | 'output_mobility';

export interface GridCoord {
  col: number;
  row: number;
}

export interface CircuitComponentDef {
  id: string;
  size: [number, number];
  targetOutput: OutputNodeId | 'any' | 'all_connected';
  effects: Record<string, number>;
}

export interface CircuitPlacement {
  col: number;
  row: number;
  kind: 'wire' | 'component';
  componentId?: string;
}

export interface CircuitSolveResult {
  poweredCells: GridCoord[];
  connectedOutputs: OutputNodeId[];
  activeComponentIds: string[];
  aggregatedEffects: Record<string, number>;
  rejectedPlacements: number;
}

const FIXED_CORE: GridCoord = { col: 0, row: 1 };
const FIXED_OUTPUTS: Record<OutputNodeId, GridCoord> = {
  output_melee: { col: 3, row: 0 },
  output_signal: { col: 3, row: 1 },
  output_mobility: { col: 3, row: 3 },
};

const keyOf = (c: number, r: number): string => `${c},${r}`;

const FIXED_RESERVED_KEYS = new Set<string>([
  keyOf(FIXED_CORE.col, FIXED_CORE.row),
  ...Object.values(FIXED_OUTPUTS).map((o) => keyOf(o.col, o.row)),
]);

export function solveMoraCircuit(
  cols: number,
  rows: number,
  placements: readonly CircuitPlacement[],
  catalog: readonly CircuitComponentDef[],
): CircuitSolveResult {
  const catalogMap = new Map<string, CircuitComponentDef>();
  for (const def of catalog) catalogMap.set(def.id, def);

  // Only power_core and valid user-placed wires/components are pass-through conductive.
  // Output nodes are strictly terminal SINKS so current NEVER backflows between adjacent outputs (3,0) <-> (3,1).
  const coreKey = keyOf(FIXED_CORE.col, FIXED_CORE.row);
  const placedConductive = new Set<string>();
  const cellToComp = new Map<string, CircuitComponentDef>();
  let rejectedPlacements = 0;

  for (const p of placements) {
    if (p.col < 0 || p.col >= cols || p.row < 0 || p.row >= rows) {
      rejectedPlacements += 1;
      continue;
    }

    if (p.kind === 'wire') {
      const k = keyOf(p.col, p.row);
      if (FIXED_RESERVED_KEYS.has(k) || placedConductive.has(k)) {
        rejectedPlacements += 1;
        continue;
      }
      placedConductive.add(k);
    } else if (p.kind === 'component' && p.componentId) {
      const def = catalogMap.get(p.componentId);
      if (!def) {
        rejectedPlacements += 1;
        continue;
      }
      const [w, h] = def.size;
      if (p.col + w > cols || p.row + h > rows) {
        rejectedPlacements += 1;
        continue;
      }
      const footprint: string[] = [];
      let blocked = false;
      for (let dc = 0; dc < w; dc++) {
        for (let dr = 0; dr < h; dr++) {
          const k = keyOf(p.col + dc, p.row + dr);
          if (FIXED_RESERVED_KEYS.has(k) || placedConductive.has(k)) {
            blocked = true;
            break;
          }
          footprint.push(k);
        }
        if (blocked) break;
      }
      if (blocked) {
        rejectedPlacements += 1;
        continue;
      }
      for (const k of footprint) {
        placedConductive.add(k);
        cellToComp.set(k, def);
      }
    } else {
      rejectedPlacements += 1;
    }
  }

  // BFS from power_core strictly through placed conductive cells
  const visited = new Set<string>([coreKey]);
  const queue: GridCoord[] = [FIXED_CORE];
  const dirs: readonly GridCoord[] = [
    { col: 1, row: 0 },
    { col: -1, row: 0 },
    { col: 0, row: 1 },
    { col: 0, row: -1 },
  ];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const d of dirs) {
      const nc = cur.col + d.col;
      const nr = cur.row + d.row;
      if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
      const nk = keyOf(nc, nr);
      if (!placedConductive.has(nk) || visited.has(nk)) continue;
      visited.add(nk);
      queue.push({ col: nc, row: nr });
    }
  }

  // Determine connected terminal outputs (must touch at least one visited placed cell)
  const connectedOutputs: OutputNodeId[] = [];
  const poweredKeySet = new Set<string>(visited);

  (Object.keys(FIXED_OUTPUTS) as OutputNodeId[]).forEach((outId) => {
    const coord = FIXED_OUTPUTS[outId];
    const hasPoweredNeighbor = dirs.some((d) => {
      const nk = keyOf(coord.col + d.col, coord.row + d.row);
      return placedConductive.has(nk) && visited.has(nk);
    });
    if (hasPoweredNeighbor) {
      connectedOutputs.push(outId);
      poweredKeySet.add(keyOf(coord.col, coord.row));
    }
  });

  const activeSet = new Set<string>();
  const aggregatedEffects: Record<string, number> = {};

  if (connectedOutputs.length > 0) {
    for (const cellKey of visited) {
      const def = cellToComp.get(cellKey);
      if (!def || activeSet.has(def.id)) continue;
      const eligible =
        def.targetOutput === 'any' ||
        (def.targetOutput === 'all_connected' && connectedOutputs.length === 3) ||
        (def.targetOutput !== 'all_connected' && connectedOutputs.includes(def.targetOutput));
      if (eligible) {
        activeSet.add(def.id);
        for (const [stat, val] of Object.entries(def.effects)) {
          aggregatedEffects[stat] = (aggregatedEffects[stat] ?? 0) + val;
        }
      }
    }
  }

  const poweredCells: GridCoord[] = Array.from(poweredKeySet).map((k) => {
    const parts = k.split(',');
    return { col: Number(parts[0]), row: Number(parts[1]) };
  });

  return {
    poweredCells,
    connectedOutputs,
    activeComponentIds: Array.from(activeSet),
    aggregatedEffects,
    rejectedPlacements,
  };
}
