export interface RoomExitDef {
  doorId: string;
  targetRoomId: string;
  targetDoorId: string;
  kind: string;
}

export interface RoomNodeDef {
  id: string;
  zone: string;
  elevation: number;
  role: string;
  hasGroundingStation: boolean;
  hasRelayAnchor: boolean;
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
  shortcutEdgeCount: number;
  cycleCount: number;
  optionalPocketCount: number;
}

export function validateWorldGraph(graph: WorldGraphDef): WorldGraphReport {
  const errors: string[] = [];
  const roomMap = new Map<string, RoomNodeDef>();

  for (const room of graph.rooms) {
    if (roomMap.has(room.id)) {
      errors.push(`Duplicate room id: ${room.id}`);
    }
    roomMap.set(room.id, room);
  }

  if (!roomMap.has(graph.hubRoomId)) {
    errors.push(`Missing hubRoomId: ${graph.hubRoomId}`);
  }

  let shortcutEdgeCount = 0;
  const undirectedEdges = new Set<string>();

  for (const room of graph.rooms) {
    for (const exit of room.exits) {
      if (exit.kind === 'one_way_shortcut') shortcutEdgeCount += 1;
      const target = roomMap.get(exit.targetRoomId);
      if (!target) {
        errors.push(`Broken targetRoomId '${exit.targetRoomId}' from ${room.id}.${exit.doorId}`);
        continue;
      }
      const back = target.exits.find((e) => e.doorId === exit.targetDoorId && e.targetRoomId === room.id);
      if (!back) {
        errors.push(
          `Asymmetric door link: ${room.id}.${exit.doorId} -> ${exit.targetRoomId}.${exit.targetDoorId}`,
        );
      }
      const edgeKey = [room.id, target.id].sort().join('<->');
      undirectedEdges.add(edgeKey);
    }
  }

  // BFS reachability from hub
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

  if (visited.size !== graph.rooms.length) {
    for (const room of graph.rooms) {
      if (!visited.has(room.id)) {
        errors.push(`Unreachable room from hub: ${room.id}`);
      }
    }
  }

  // Cyclomatic complexity (E - V + 1) measures DS1 interconnected loop density
  const cycleCount = Math.max(0, undirectedEdges.size - graph.rooms.length + 1);
  const optionalPocketCount = graph.rooms.filter((r) => r.role === 'optional_dungeon').length;

  return {
    valid: errors.length === 0,
    errors,
    reachableCount: visited.size,
    shortcutEdgeCount,
    cycleCount,
    optionalPocketCount,
  };
}
