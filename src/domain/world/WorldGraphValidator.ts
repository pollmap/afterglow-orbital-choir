export interface RoomExitDef {
  doorId: string;
  targetRoomId: string;
  targetDoorId: string;
  kind: string;
  unlockedByFlag?: string;
  unlocksFlag?: string;
  requiredAbility?: string;
  requiredFlag?: string;
}

export interface RoomNodeDef {
  id: string;
  zone: string;
  elevation: number;
  role: string;
  verticalSliceActive?: boolean;
  campaignActive?: boolean;
  mapFile?: string;
  tilesetZone?: string;
  hasGroundingStation: boolean;
  hasRelayAnchor: boolean;
  bossId?: string;
  exits: RoomExitDef[];
}

export interface WorldGraphDef {
  schemaVersion: string;
  hubRoomId: string;
  rooms: RoomNodeDef[];
}

export interface WorldGraphReport {
  valid: boolean;
  errors: string[];
  reachableCount: number;
  progressionReachableWithoutBossCount: number;
  sequenceBreakDetected: boolean;
  shortcutEdgeCount: number;
  cycleCount: number;
  optionalPocketCount: number;
  bossArenaCount: number;
  campaignActiveCount: number;
}

function isGatedOrLockedExit(exit: RoomExitDef, acquiredFlags: ReadonlySet<string>): boolean {
  if (exit.unlockedByFlag && !acquiredFlags.has(exit.unlockedByFlag)) return true;
  if (exit.requiredFlag && !acquiredFlags.has(exit.requiredFlag)) return true;
  if (exit.requiredAbility) return true;
  if (exit.kind === 'gated_by_ability' || exit.kind === 'locked') return true;
  if (exit.kind === 'gated_by_flag' && (!exit.requiredFlag || !acquiredFlags.has(exit.requiredFlag))) return true;
  return false;
}

function isPostBossControlRoom(room: RoomNodeDef): boolean {
  return (
    room.id === 'L07_CONTROL_ALTAR' ||
    room.id === 'L07_RELAY_CONTROL' ||
    room.id === 'L08_SHORTCUT_LIFT' ||
    room.role === 'narrative_choice'
  );
}

export function validateWorldGraph(graph: WorldGraphDef): WorldGraphReport {
  const errors: string[] = [];
  const roomMap = new Map<string, RoomNodeDef>();

  for (const room of graph.rooms) {
    if (roomMap.has(room.id)) {
      errors.push(`Duplicate room id: ${room.id}`);
    } else {
      roomMap.set(room.id, room);
    }
  }

  if (!roomMap.has(graph.hubRoomId)) {
    errors.push(`Missing hubRoomId: ${graph.hubRoomId}`);
  }

  const shortcutEdges = new Set<string>();
  const undirectedEdges = new Set<string>();
  const undirectedAdj = new Map<string, Set<string>>();
  for (const id of roomMap.keys()) {
    undirectedAdj.set(id, new Set<string>());
  }

  for (const room of roomMap.values()) {
    const seenDoorIds = new Set<string>();
    for (const exit of room.exits) {
      if (seenDoorIds.has(exit.doorId)) {
        errors.push(`Duplicate doorId '${exit.doorId}' in room ${room.id}`);
      }
      seenDoorIds.add(exit.doorId);

      if (exit.targetRoomId === room.id) {
        errors.push(`Self-loop door '${room.id}.${exit.doorId}' targets its own room`);
        continue;
      }

      const target = roomMap.get(exit.targetRoomId);
      if (!target) {
        errors.push(`Broken targetRoomId '${exit.targetRoomId}' from ${room.id}.${exit.doorId}`);
        continue;
      }

      const edgeKey = [room.id, target.id].sort().join('<->');
      undirectedEdges.add(edgeKey);
      undirectedAdj.get(room.id)!.add(target.id);
      undirectedAdj.get(target.id)!.add(room.id);

      if (exit.kind === 'one_way_shortcut') {
        const doorPairKey = [
          `${room.id}.${exit.doorId}`,
          `${exit.targetRoomId}.${exit.targetDoorId}`,
        ]
          .sort()
          .join('<->');
        shortcutEdges.add(doorPairKey);
      }

      const back = target.exits.find(
        (e) => e.doorId === exit.targetDoorId && e.targetRoomId === room.id && e.targetDoorId === exit.doorId,
      );
      if (!back) {
        errors.push(
          `Asymmetric door link: ${room.id}.${exit.doorId} -> ${exit.targetRoomId}.${exit.targetDoorId}`,
        );
      }
    }
  }

  // 1. Structural BFS reachability from hub (assuming all shortcuts/gates eventually unlock)
  const visited = new Set<string>();
  if (roomMap.has(graph.hubRoomId)) {
    const queue = [graph.hubRoomId];
    visited.add(graph.hubRoomId);
    while (queue.length > 0) {
      const cur = queue.shift()!;
      const node = roomMap.get(cur)!;
      for (const exit of node.exits) {
        if (roomMap.has(exit.targetRoomId) && !visited.has(exit.targetRoomId)) {
          visited.add(exit.targetRoomId);
          queue.push(exit.targetRoomId);
        }
      }
    }
  }

  if (visited.size !== roomMap.size) {
    for (const room of roomMap.values()) {
      if (!visited.has(room.id)) {
        errors.push(`Unreachable room from hub: ${room.id}`);
      }
    }
  }

  // 2. Fixed-point progression / sequence-break BFS from hub propagating unlocksFlag without defeating B01_WARDEN_ARENA
  const reachableWithoutBossOrAbilities = new Set<string>();
  const acquiredFlags = new Set<string>();
  if (roomMap.has(graph.hubRoomId)) {
    reachableWithoutBossOrAbilities.add(graph.hubRoomId);
    let changed = true;
    while (changed) {
      changed = false;
      for (const cur of Array.from(reachableWithoutBossOrAbilities)) {
        const node = roomMap.get(cur)!;
        // Do not expand past an undefeated boss arena
        if (node.id === 'B01_WARDEN_ARENA' || node.role === 'boss_arena') {
          continue;
        }
        for (const exit of node.exits) {
          if (exit.unlocksFlag && !acquiredFlags.has(exit.unlocksFlag)) {
            acquiredFlags.add(exit.unlocksFlag);
            changed = true;
          }
          if (isGatedOrLockedExit(exit, acquiredFlags)) continue;
          if (roomMap.has(exit.targetRoomId) && !reachableWithoutBossOrAbilities.has(exit.targetRoomId)) {
            reachableWithoutBossOrAbilities.add(exit.targetRoomId);
            changed = true;
          }
        }
      }
    }
  }

  let sequenceBreakDetected = false;
  if (roomMap.has('B01_WARDEN_ARENA')) {
    for (const room of roomMap.values()) {
      if (isPostBossControlRoom(room) && reachableWithoutBossOrAbilities.has(room.id)) {
        sequenceBreakDetected = true;
        errors.push(
          `Sequence break: post-boss room '${room.id}' is reachable from hub without defeating B01_WARDEN_ARENA`,
        );
      }
    }
  }

  // Campaign multi-boss sequence break checks (when Zone 2-5 boss arenas are active)
  const f03Room = roomMap.get('F03_PUMP_CONDUIT');
  if (f03Room?.role === 'boss_arena' && reachableWithoutBossOrAbilities.has('G01_ORCHARD_CANOPY')) {
    sequenceBreakDetected = true;
    errors.push(
      `Sequence break: 'G01_ORCHARD_CANOPY' is reachable from hub without defeating B01_WARDEN_ARENA or F03_PUMP_CONDUIT`,
    );
  }
  const g01Room = roomMap.get('G01_ORCHARD_CANOPY');
  if (g01Room?.role === 'boss_arena' && reachableWithoutBossOrAbilities.has('A04_HIGH_VIADUCT')) {
    sequenceBreakDetected = true;
    errors.push(
      `Sequence break: 'A04_HIGH_VIADUCT' is reachable from hub without defeating G01_ORCHARD_CANOPY`,
    );
  }
  const a04Room = roomMap.get('A04_HIGH_VIADUCT');
  if (a04Room?.role === 'boss_arena' && reachableWithoutBossOrAbilities.has('C01_CROWN_DOWNLINK')) {
    sequenceBreakDetected = true;
    errors.push(
      `Sequence break: 'C01_CROWN_DOWNLINK' is reachable from hub without fulfilling charter mandates`,
    );
  }

  // Connected components count C for accurate cyclomatic complexity: E - V + C
  const compVisited = new Set<string>();
  let componentCount = 0;
  for (const id of roomMap.keys()) {
    if (compVisited.has(id)) continue;
    componentCount += 1;
    const stack = [id];
    compVisited.add(id);
    while (stack.length > 0) {
      const cur = stack.pop()!;
      for (const nxt of undirectedAdj.get(cur)!) {
        if (!compVisited.has(nxt)) {
          compVisited.add(nxt);
          stack.push(nxt);
        }
      }
    }
  }

  const cycleCount =
    roomMap.size === 0 ? 0 : Math.max(0, undirectedEdges.size - roomMap.size + componentCount);
  const optionalPocketCount = Array.from(roomMap.values()).filter((r) => r.role === 'optional_dungeon').length;
  const bossArenaCount = Array.from(roomMap.values()).filter((r) => r.role === 'boss_arena').length;
  const campaignActiveCount = Array.from(roomMap.values()).filter((r) => r.campaignActive === true).length;

  return {
    valid: errors.length === 0,
    errors,
    reachableCount: visited.size,
    progressionReachableWithoutBossCount: reachableWithoutBossOrAbilities.size,
    sequenceBreakDetected,
    shortcutEdgeCount: shortcutEdges.size,
    cycleCount,
    optionalPocketCount,
    bossArenaCount,
    campaignActiveCount,
  };
}
