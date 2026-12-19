export type OutputNodeId = 'output_melee' | 'output_signal' | 'output_mobility';

export interface GridCoord {
  readonly col: number;
  readonly row: number;
}

export interface CircuitFixedNodes {
  readonly power_core: GridCoord;
  readonly output_melee: GridCoord;
  readonly output_signal: GridCoord;
  readonly output_mobility: GridCoord;
}

export interface CircuitBoardSpec {
  readonly gridSize: {
    readonly cols: number;
    readonly rows: number;
  };
  readonly wireBudgetInitial: number;
  readonly fixedNodes: CircuitFixedNodes;
  readonly components: readonly CircuitComponentDef[];
}

export interface CircuitSolveOptions {
  readonly fixedNodes?: CircuitFixedNodes;
  readonly wireBudget?: number;
}

export interface CircuitComponentDef {
  readonly id: string;
  readonly size: readonly [number, number];
  readonly targetOutput: OutputNodeId | 'any' | 'all_connected';
  readonly effects: Readonly<Record<string, number>>;
}

export interface CircuitPlacement {
  readonly col: number;
  readonly row: number;
  readonly kind: 'wire' | 'component';
  readonly componentId?: string;
}

export interface CircuitSolveResult {
  readonly poweredCells: GridCoord[];
  readonly connectedOutputs: OutputNodeId[];
  readonly activeComponentIds: string[];
  readonly aggregatedEffects: Record<string, number>;
  readonly rejectedPlacements: number;
  readonly wiresUsed: number;
}

const DEFAULT_FIXED_NODES: CircuitFixedNodes = {
  power_core: { col: 0, row: 1 },
  output_melee: { col: 3, row: 0 },
  output_signal: { col: 3, row: 1 },
  output_mobility: { col: 3, row: 3 },
};

const OUTPUT_IDS: readonly OutputNodeId[] = ['output_melee', 'output_signal', 'output_mobility'];

const DIRS: readonly GridCoord[] = [
  { col: 1, row: 0 },
  { col: -1, row: 0 },
  { col: 0, row: 1 },
  { col: 0, row: -1 },
];

const keyOf = (c: number, r: number): string => `${c},${r}`;

function inBounds(coord: GridCoord, cols: number, rows: number): boolean {
  return (
    Number.isInteger(coord.col) &&
    Number.isInteger(coord.row) &&
    coord.col >= 0 &&
    coord.col < cols &&
    coord.row >= 0 &&
    coord.row < rows
  );
}

/**
 * Exact Menger's theorem check via 2-unit vertex-disjoint max-flow:
 * Returns true iff there exists a simple conductive path from power_core through
 * componentCells to outputCoord (preventing dead-end stub components from activating).
 */
function componentLiesOnSimplePath(
  componentCells: ReadonlySet<string>,
  coreKey: string,
  outputCoord: GridCoord,
  placedConductive: ReadonlySet<string>,
  cols: number,
  rows: number,
): boolean {
  const outputKey = keyOf(outputCoord.col, outputCoord.row);
  // Build vertex-split residual graph:
  // Source S = 0, Sink T = 1.
  // For each non-component conductive cell (and coreKey, outputKey), allocate (inNode, outNode) with cap 1.
  const S = 0;
  const T = 1;
  const cellIn = new Map<string, number>();
  const cellOut = new Map<string, number>();
  let nextId = 2;

  const registerCell = (k: string): void => {
    if (componentCells.has(k) || cellIn.has(k)) return;
    cellIn.set(k, nextId++);
    cellOut.set(k, nextId++);
  };

  registerCell(coreKey);
  registerCell(outputKey);
  for (const k of placedConductive) {
    registerCell(k);
  }

  const n = nextId;
  interface Edge {
    to: number;
    rev: number;
    cap: number;
  }
  const adj: Edge[][] = Array.from({ length: n }, () => []);
  const addEdge = (u: number, v: number, cap: number): void => {
    adj[u]!.push({ to: v, rev: adj[v]!.length, cap });
    adj[v]!.push({ to: u, rev: adj[u]!.length - 1, cap: 0 });
  };

  // Internal unit vertex capacities
  for (const [k, uIn] of cellIn.entries()) {
    addEdge(uIn, cellOut.get(k)!, 1);
  }

  // Terminals connect to sink T
  addEdge(cellOut.get(coreKey)!, T, 1);
  addEdge(cellOut.get(outputKey)!, T, 1);

  const parseCoord = (k: string): GridCoord => {
    const parts = k.split(',');
    return { col: Number(parts[0]), row: Number(parts[1]) };
  };

  // Source S -> neighbors of componentCells (must be placedConductive, coreKey, or outputKey)
  const sNeighbors = new Set<string>();
  for (const ck of componentCells) {
    const c = parseCoord(ck);
    for (const d of DIRS) {
      const nc = c.col + d.col;
      const nr = c.row + d.row;
      if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
      const nk = keyOf(nc, nr);
      if (componentCells.has(nk)) continue;
      if (nk === coreKey || nk === outputKey || placedConductive.has(nk)) {
        sNeighbors.add(nk);
      }
    }
  }
  for (const nk of sNeighbors) {
    addEdge(S, cellIn.get(nk)!, 1);
  }

  // Conductive adjacency (outputKey is terminal-only sink, never pass-through; coreKey also terminal for T)
  for (const k of placedConductive) {
    if (componentCells.has(k)) continue;
    const uOut = cellOut.get(k)!;
    const c = parseCoord(k);
    for (const d of DIRS) {
      const nc = c.col + d.col;
      const nr = c.row + d.row;
      if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
      const nk = keyOf(nc, nr);
      if (componentCells.has(nk)) continue;
      if (nk === coreKey || nk === outputKey || placedConductive.has(nk)) {
        addEdge(uOut, cellIn.get(nk)!, 1);
      }
    }
  }

  // Edmonds-Karp up to flow = 2
  let flow = 0;
  while (flow < 2) {
    const parentNode = new Int32Array(n).fill(-1);
    const parentEdge = new Int32Array(n).fill(-1);
    const queue: number[] = [S];
    parentNode[S] = S;

    for (let head = 0; head < queue.length && parentNode[T] === -1; head++) {
      const u = queue[head]!;
      const edges = adj[u]!;
      for (let i = 0; i < edges.length; i++) {
        const e = edges[i]!;
        if (e.cap > 0 && parentNode[e.to] === -1) {
          parentNode[e.to] = u;
          parentEdge[e.to] = i;
          queue.push(e.to);
          if (e.to === T) break;
        }
      }
    }

    if (parentNode[T] === -1) break;

    let cur = T;
    while (cur !== S) {
      const prev = parentNode[cur]!;
      const edgeIdx = parentEdge[cur]!;
      const e = adj[prev]![edgeIdx]!;
      e.cap -= 1;
      adj[cur]![e.rev]!.cap += 1;
      cur = prev;
    }
    flow += 1;
  }

  return flow >= 2;
}

export function solveMoraCircuit(
  cols: number,
  rows: number,
  placements: readonly CircuitPlacement[],
  catalog: readonly CircuitComponentDef[],
  options?: CircuitSolveOptions,
): CircuitSolveResult {
  if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols < 1 || rows < 1) {
    return {
      poweredCells: [],
      connectedOutputs: [],
      activeComponentIds: [],
      aggregatedEffects: {},
      rejectedPlacements: placements.length,
      wiresUsed: 0,
    };
  }

  const fixedNodes = options?.fixedNodes ?? DEFAULT_FIXED_NODES;
  const rawWireBudget = options?.wireBudget;
  const hasWireBudget = rawWireBudget !== undefined;
  const effectiveWireBudget = hasWireBudget
    ? Number.isInteger(rawWireBudget) && rawWireBudget >= 0
      ? rawWireBudget
      : 0
    : Number.POSITIVE_INFINITY;

  if (!inBounds(fixedNodes.power_core, cols, rows)) {
    return {
      poweredCells: [],
      connectedOutputs: [],
      activeComponentIds: [],
      aggregatedEffects: {},
      rejectedPlacements: placements.length,
      wiresUsed: 0,
    };
  }

  const coreCoord = fixedNodes.power_core;
  const coreKey = keyOf(coreCoord.col, coreCoord.row);

  const reservedKeys = new Set<string>([coreKey]);
  const validOutputs: Partial<Record<OutputNodeId, GridCoord>> = {};
  for (const outId of OUTPUT_IDS) {
    const coord = fixedNodes[outId];
    if (inBounds(coord, cols, rows)) {
      const ok = keyOf(coord.col, coord.row);
      reservedKeys.add(ok);
      validOutputs[outId] = coord;
    }
  }

  const catalogMap = new Map<string, CircuitComponentDef>();
  for (const def of catalog) catalogMap.set(def.id, def);

  const placedConductive = new Set<string>();
  const placedComponentIds = new Set<string>();
  const componentFootprints = new Map<string, { def: CircuitComponentDef; cells: Set<string> }>();
  let rejectedPlacements = 0;
  let wiresUsed = 0;

  for (const p of placements) {
    if (!Number.isInteger(p.col) || !Number.isInteger(p.row) || p.col < 0 || p.col >= cols || p.row < 0 || p.row >= rows) {
      rejectedPlacements += 1;
      continue;
    }

    if (p.kind === 'wire') {
      const k = keyOf(p.col, p.row);
      if (reservedKeys.has(k) || placedConductive.has(k) || (hasWireBudget && wiresUsed >= effectiveWireBudget)) {
        rejectedPlacements += 1;
        continue;
      }
      placedConductive.add(k);
      wiresUsed += 1;
    } else if (p.kind === 'component' && p.componentId) {
      const def = catalogMap.get(p.componentId);
      if (!def || placedComponentIds.has(def.id)) {
        rejectedPlacements += 1;
        continue;
      }
      const [w, h] = def.size;
      if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 || p.col + w > cols || p.row + h > rows) {
        rejectedPlacements += 1;
        continue;
      }
      const footprint: string[] = [];
      let blocked = false;
      for (let dc = 0; dc < w; dc++) {
        for (let dr = 0; dr < h; dr++) {
          const k = keyOf(p.col + dc, p.row + dr);
          if (reservedKeys.has(k) || placedConductive.has(k)) {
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
      const cellSet = new Set<string>(footprint);
      for (const k of footprint) {
        placedConductive.add(k);
      }
      placedComponentIds.add(def.id);
      componentFootprints.set(def.id, { def, cells: cellSet });
    } else {
      rejectedPlacements += 1;
    }
  }

  // BFS from power_core strictly through placed conductive cells (outputs are terminal sinks, no backflow)
  const visited = new Set<string>([coreKey]);
  const queue: GridCoord[] = [coreCoord];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const d of DIRS) {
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

  for (const outId of OUTPUT_IDS) {
    const coord = validOutputs[outId];
    if (!coord) continue;
    const hasPoweredNeighbor = DIRS.some((d) => {
      const nk = keyOf(coord.col + d.col, coord.row + d.row);
      return placedConductive.has(nk) && visited.has(nk);
    });
    if (hasPoweredNeighbor) {
      connectedOutputs.push(outId);
      poweredKeySet.add(keyOf(coord.col, coord.row));
    }
  }

  const activeComponentIds: string[] = [];
  const aggregatedEffects: Record<string, number> = {};

  if (connectedOutputs.length > 0) {
    for (const { def, cells } of componentFootprints.values()) {
      const isPowered = Array.from(cells).some((ck) => visited.has(ck));
      if (!isPowered) continue;

      let eligible = false;
      if (def.targetOutput === 'any') {
        eligible = connectedOutputs.some((outId) =>
          componentLiesOnSimplePath(cells, coreKey, validOutputs[outId]!, placedConductive, cols, rows),
        );
      } else if (def.targetOutput === 'all_connected') {
        eligible =
          connectedOutputs.length === OUTPUT_IDS.length &&
          OUTPUT_IDS.every((outId) =>
            componentLiesOnSimplePath(cells, coreKey, validOutputs[outId]!, placedConductive, cols, rows),
          );
      } else if (connectedOutputs.includes(def.targetOutput)) {
        eligible = componentLiesOnSimplePath(
          cells,
          coreKey,
          validOutputs[def.targetOutput]!,
          placedConductive,
          cols,
          rows,
        );
      }

      if (eligible) {
        activeComponentIds.push(def.id);
        for (const [stat, val] of Object.entries(def.effects)) {
          if (!Number.isFinite(val)) continue;
          if (stat.endsWith('Multiplier')) {
            aggregatedEffects[stat] = Number(((aggregatedEffects[stat] ?? 1.0) * val).toFixed(6));
          } else {
            aggregatedEffects[stat] = Number(((aggregatedEffects[stat] ?? 0) + val).toFixed(6));
          }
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
    activeComponentIds,
    aggregatedEffects,
    rejectedPlacements,
    wiresUsed,
  };
}

export function solveMoraCircuitFromSpec(
  spec: CircuitBoardSpec,
  placements: readonly CircuitPlacement[],
): CircuitSolveResult {
  return solveMoraCircuit(spec.gridSize.cols, spec.gridSize.rows, placements, spec.components, {
    fixedNodes: spec.fixedNodes,
    wireBudget: spec.wireBudgetInitial,
  });
}
