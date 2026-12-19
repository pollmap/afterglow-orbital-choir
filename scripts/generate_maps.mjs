#!/usr/bin/env node
/**
 * AFTERGLOW: ORBITAL CHOIR V4.0 — GILDED ENCLOSURE
 * Deterministic Tiled 1.10 Orthogonal JSON Map Generator for all 10 Vertical Slice rooms.
 *
 * Reads canonical exits/spawns from `src/data/world/world-graph.json` and
 * relic drop mappings from `src/data/progression/astrolabe-circuit-nodes.json`,
 * using exact 1-based GIDs from `src/gameplay/vfx/GothicTileIndices.ts`.
 *
 * Output: 10 UTF-8 (no BOM, LF) JSON maps in `public/maps/`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const WORLD_GRAPH_PATH = path.join(ROOT, 'src/data/world/world-graph.json');
const CIRCUIT_NODES_PATH = path.join(ROOT, 'src/data/progression/astrolabe-circuit-nodes.json');
const OUTPUT_DIR = path.join(ROOT, 'public/maps');

const TILE_SIZE = 32;

/** Exact 1-based GIDs matching `src/gameplay/vfx/GothicTileIndices.ts`. */
const T = {
  EMPTY: 0,
  SOLID_ASHLAR: 1,
  STONE_TOP_LEDGE: 2,
  DARK_BRICK_WALL: 3,
  GOTHIC_POINTED_ARCH: 4,
  IRON_GRATE_CATWALK: 5,
  STAINED_GLASS_LANCET: 6,
  CRACKED_STONE_PILLAR: 7,
  BRASS_CONDUIT_RAIL: 8,
  PUDDLE_WATER: 9,
  IRON_LADDER: 10,
  STONE_SLAB_WALL: 11,
  CATHEDRAL_ALTAR_PLINTH: 12,
  SEALED_PORTCULLIS_GATE: 13,
  CURSED_RADIATION_GRATE: 14,
  LIFT_CAGE_FRAME: 15,
  TORCH_BRACKET: 16,
  SOLID_ASHLAR_CRACKED: 17,
  STONE_LEDGE_LEFT: 18,
  STONE_LEDGE_RIGHT: 19,
  WALL_GOTHIC_PANEL: 20,
  STAINED_GLASS_CROWN: 21,
  PILLAR_BASE: 22,
  PILLAR_CAPITAL: 23,
  BRASS_CONDUIT_SURGE: 24,
  PUDDLE_ELECTRIFIED: 25,
  IRON_CHAIN_VERTICAL: 26,
  WET_FLAGSTONE_FLOOR: 27,
  PARAPET_BATTLEMENT: 28,
  VAULTED_CEILING_RIB: 29,
  IRON_BARS_BACKDROP: 30,
  BRASS_PIPE_VENT: 31,
  FLOOR_RUNE_SEAL: 32,
};

const SOLID_SET = new Set([
  T.SOLID_ASHLAR,
  T.STONE_TOP_LEDGE,
  T.BRASS_CONDUIT_RAIL,
  T.STONE_SLAB_WALL,
  T.CATHEDRAL_ALTAR_PLINTH,
  T.SEALED_PORTCULLIS_GATE,
  T.CURSED_RADIATION_GRATE,
  T.SOLID_ASHLAR_CRACKED,
  T.STONE_LEDGE_LEFT,
  T.STONE_LEDGE_RIGHT,
  T.BRASS_CONDUIT_SURGE,
  T.WET_FLAGSTONE_FLOOR,
  T.VAULTED_CEILING_RIB,
  T.FLOOR_RUNE_SEAL,
]);

const ONE_WAY_SET = new Set([T.IRON_GRATE_CATWALK, T.LIFT_CAGE_FRAME]);
const LADDER_SET = new Set([T.IRON_LADDER]);
const PUDDLE_SET = new Set([T.PUDDLE_WATER, T.PUDDLE_ELECTRIFIED]);
const CONDUIT_SET = new Set([T.BRASS_CONDUIT_RAIL, T.BRASS_CONDUIT_SURGE]);
const RADIATION_SET = new Set([T.CURSED_RADIATION_GRATE]);

const worldGraph = JSON.parse(fs.readFileSync(WORLD_GRAPH_PATH, 'utf8'));
const circuitSpec = JSON.parse(fs.readFileSync(CIRCUIT_NODES_PATH, 'utf8'));
const roomById = new Map(worldGraph.rooms.map((r) => [r.id, r]));
const componentById = new Map(circuitSpec.components.map((c) => [c.id, c]));

/** Deterministic 0..1 hash for masonry crack variation. */
function hash01(x, y, seed = 1337) {
  let h = Math.imul(x + 374761393, 668265263) ^ Math.imul(y + 1274126177, 2246822519) ^ Math.imul(seed, 3266489917);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function buildEmbeddedTileset() {
  const tiles = [];
  for (let gid = 1; gid <= 32; gid += 1) {
    const props = [];
    if (SOLID_SET.has(gid)) props.push({ name: 'collides', type: 'bool', value: true });
    if (ONE_WAY_SET.has(gid)) props.push({ name: 'oneway', type: 'bool', value: true });
    if (LADDER_SET.has(gid)) props.push({ name: 'ladder', type: 'bool', value: true });
    if (PUDDLE_SET.has(gid)) props.push({ name: 'puddle', type: 'bool', value: true });
    if (CONDUIT_SET.has(gid)) props.push({ name: 'conduit', type: 'bool', value: true });
    if (RADIATION_SET.has(gid)) props.push({ name: 'radiation', type: 'bool', value: true });
    if (gid === T.TORCH_BRACKET) props.push({ name: 'torch', type: 'bool', value: true });
    if (props.length > 0) {
      tiles.push({ id: gid - 1, properties: props });
    }
  }
  return {
    columns: 8,
    firstgid: 1,
    image: '../assets/tilesets/gothic_stone_32.png',
    imageheight: 128,
    imagewidth: 256,
    margin: 0,
    name: 'gothic_stone_32',
    spacing: 0,
    tilecount: 32,
    tileheight: TILE_SIZE,
    tiles,
    tilewidth: TILE_SIZE,
  };
}

function toTiledProperties(obj) {
  const props = [];
  for (const [name, value] of Object.entries(obj)) {
    if (value === undefined || value === null) continue;
    let type = 'string';
    if (typeof value === 'boolean') type = 'bool';
    else if (typeof value === 'number') type = Number.isInteger(value) ? 'int' : 'float';
    props.push({ name, type, value });
  }
  return props;
}

class MapBuilder {
  constructor(roomId, widthTiles, heightTiles, meta = {}) {
    this.roomId = roomId;
    this.roomDef = roomById.get(roomId);
    if (!this.roomDef) throw new Error(`Unknown roomId in world-graph.json: ${roomId}`);
    this.width = widthTiles;
    this.height = heightTiles;
    this.meta = meta;
    this.seed = [...roomId].reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 17) >>> 0;

    const size = widthTiles * heightTiles;
    this.layers = {
      backdrop: new Array(size).fill(0),
      solid: new Array(size).fill(0),
      oneway: new Array(size).fill(0),
      hazards: new Array(size).fill(0),
      ladders: new Array(size).fill(0),
    };
    this.objects = [];
    this.nextObjectId = 1;
  }

  inBounds(c, r) {
    return c >= 0 && r >= 0 && c < this.width && r < this.height;
  }

  set(layerName, c, r, gid) {
    if (!this.inBounds(c, r)) return;
    this.layers[layerName][r * this.width + c] = gid;
  }

  get(layerName, c, r) {
    if (!this.inBounds(c, r)) return 0;
    return this.layers[layerName][r * this.width + c];
  }

  fill(layerName, c0, r0, w, h, gidOrFn) {
    for (let r = r0; r < r0 + h; r += 1) {
      for (let c = c0; c < c0 + w; c += 1) {
        const gid = typeof gidOrFn === 'function' ? gidOrFn(c, r) : gidOrFn;
        this.set(layerName, c, r, gid);
      }
    }
  }

  ashlarVariant(c, r) {
    return hash01(c, r, this.seed) > 0.72 ? T.SOLID_ASHLAR_CRACKED : T.SOLID_ASHLAR;
  }

  /** Builds solid foundation floor from `topRow` down to bottom of map. */
  buildFoundationFloor(c0, c1, topRow, topGid = T.WET_FLAGSTONE_FLOOR) {
    for (let c = c0; c <= c1; c += 1) {
      this.set('solid', c, topRow, topGid);
      for (let r = topRow + 1; r < this.height; r += 1) {
        this.set('solid', c, r, this.ashlarVariant(c, r));
      }
    }
  }

  /** Builds a solid terraced stone ledge platform with left/right mossy end-caps. */
  buildStoneLedge(c0, c1, topRow, depth = 1) {
    for (let c = c0; c <= c1; c += 1) {
      const topTile = c === c0 ? T.STONE_LEDGE_LEFT : c === c1 ? T.STONE_LEDGE_RIGHT : T.STONE_TOP_LEDGE;
      this.set('solid', c, topRow, topTile);
      for (let d = 1; d < depth; d += 1) {
        this.set('solid', c, topRow + d, this.ashlarVariant(c, topRow + d));
      }
    }
  }

  /** Builds a one-way iron grate catwalk platform. */
  buildCatwalk(c0, c1, row) {
    for (let c = c0; c <= c1; c += 1) {
      this.set('oneway', c, row, T.IRON_GRATE_CATWALK);
    }
  }

  /** Builds a vertical climbable iron ladder from `rTop` down to `rBottom` (inclusive). */
  buildLadder(col, rTop, rBottom) {
    for (let r = rTop; r <= rBottom; r += 1) {
      this.set('ladders', col, r, T.IRON_LADDER);
    }
  }

  /** Builds outer side walls (2 tiles thick) with optional ceiling. */
  buildEnclosureWalls({ ceilingRows = 0, leftOpenRows = [], rightOpenRows = [] } = {}) {
    const leftSkip = new Set(leftOpenRows);
    const rightSkip = new Set(rightOpenRows);
    for (let r = 0; r < this.height; r += 1) {
      if (!leftSkip.has(r)) {
        this.set('solid', 0, r, T.STONE_SLAB_WALL);
        this.set('solid', 1, r, this.ashlarVariant(1, r));
      }
      if (!rightSkip.has(r)) {
        this.set('solid', this.width - 2, r, this.ashlarVariant(this.width - 2, r));
        this.set('solid', this.width - 1, r, T.STONE_SLAB_WALL);
      }
    }
    if (ceilingRows > 0) {
      for (let c = 0; c < this.width; c += 1) {
        for (let r = 0; r < ceilingRows; r += 1) {
          this.set('solid', c, r, r === ceilingRows - 1 ? T.VAULTED_CEILING_RIB : this.ashlarVariant(c, r));
        }
      }
    }
  }

  /** Draws a Gothic stone column on the backdrop layer (base -> shaft -> capital). */
  buildBackdropPillar(col, rTop, rBottom) {
    for (let r = rTop; r <= rBottom; r += 1) {
      const gid = r === rTop ? T.PILLAR_CAPITAL : r === rBottom ? T.PILLAR_BASE : T.CRACKED_STONE_PILLAR;
      this.set('backdrop', col, r, gid);
    }
  }

  /** Draws a pointed Gothic arch span on backdrop between two pillars. */
  buildArchSpan(c0, c1, row) {
    for (let c = c0; c <= c1; c += 1) {
      this.set('backdrop', c, row, T.GOTHIC_POINTED_ARCH);
    }
  }

  /** Draws a tall stained-glass lancet window bay on backdrop. */
  buildStainedGlassBay(col, rTop, rBottom) {
    this.set('backdrop', col, rTop, T.STAINED_GLASS_CROWN);
    for (let r = rTop + 1; r <= rBottom; r += 1) {
      this.set('backdrop', col, r, T.STAINED_GLASS_LANCET);
    }
  }

  /** Draws a recessed cathedral wall section on backdrop with brick/panels. */
  buildBackdropWall(c0, c1, rTop, rBottom, paneled = true) {
    for (let r = rTop; r <= rBottom; r += 1) {
      for (let c = c0; c <= c1; c += 1) {
        const isPanel = paneled && (c - c0) % 3 === 1 && r > rTop && r < rBottom;
        this.set('backdrop', c, r, isPanel ? T.WALL_GOTHIC_PANEL : T.DARK_BRICK_WALL);
      }
    }
  }

  /** Draws battlements along a parapet wall row. */
  buildParapet(c0, c1, row) {
    for (let c = c0; c <= c1; c += 1) {
      this.set('backdrop', c, row, T.PARAPET_BATTLEMENT);
    }
  }

  /** Draws a hanging iron chain on backdrop. */
  buildChain(col, rTop, rBottom) {
    for (let r = rTop; r <= rBottom; r += 1) {
      this.set('backdrop', col, r, T.IRON_CHAIN_VERTICAL);
    }
  }

  /** Places a wall torch bracket on backdrop (also auto-parsed for Lights2D). */
  placeTorch(col, row) {
    this.set('backdrop', col, row, T.TORCH_BRACKET);
  }

  /** Places rainwater puddle tiles flush above `floorRow` (on `hazards` layer at `floorRow - 1`). */
  buildPuddle(c0, c1, floorRow) {
    for (let c = c0; c <= c1; c += 1) {
      this.set('hazards', c, floorRow - 1, T.PUDDLE_WATER);
    }
  }

  /** Places embedded brass floor conduit rail tiles on BOTH `solid` and `hazards` at `floorRow`. */
  buildConduitRail(c0, c1, floorRow) {
    for (let c = c0; c <= c1; c += 1) {
      this.set('solid', c, floorRow, T.BRASS_CONDUIT_RAIL);
      this.set('hazards', c, floorRow, T.BRASS_CONDUIT_RAIL);
    }
  }

  /** Places cursed radiation grate tiles on BOTH `solid` and `hazards` at `floorRow`. */
  buildRadiationGrate(c0, c1, floorRow) {
    for (let c = c0; c <= c1; c += 1) {
      this.set('solid', c, floorRow, T.CURSED_RADIATION_GRATE);
      this.set('hazards', c, floorRow, T.CURSED_RADIATION_GRATE);
    }
  }

  /** Frames a Gothic doorway visually on the backdrop layer above `floorRow`. */
  buildDoorwayArchFrame(centerCol, floorRow, sealed = false) {
    for (let r = floorRow - 4; r <= floorRow - 1; r += 1) {
      this.set('backdrop', centerCol - 1, r, T.CRACKED_STONE_PILLAR);
      this.set('backdrop', centerCol + 1, r, T.CRACKED_STONE_PILLAR);
      if (sealed) {
        this.set('backdrop', centerCol, r, T.IRON_BARS_BACKDROP);
      }
    }
    this.set('backdrop', centerCol - 1, floorRow - 5, T.GOTHIC_POINTED_ARCH);
    this.set('backdrop', centerCol, floorRow - 5, T.GOTHIC_POINTED_ARCH);
    this.set('backdrop', centerCol + 1, floorRow - 5, T.GOTHIC_POINTED_ARCH);
  }

  addObject({ name, type, x, y, width = 0, height = 0, point = false, properties = {} }) {
    const obj = {
      height,
      id: this.nextObjectId++,
      name,
      rotation: 0,
      type,
      visible: true,
      width,
      x,
      y,
    };
    if (point) obj.point = true;
    const props = toTiledProperties(properties);
    if (props.length > 0) obj.properties = props;
    this.objects.push(obj);
    return obj;
  }

  /** Adds a spawn point cleanly positioned above `floorY` (center at `floorY - 36`). */
  addSpawn(name, x, floorY, doorId = undefined) {
    return this.addObject({
      name,
      type: 'spawn',
      x,
      y: floorY - 36,
      point: true,
      properties: {
        spawnId: name,
        doorId,
        floorY,
      },
    });
  }

  /**
   * Adds a canonical world-graph exit object (`door`, `sealed_gate`, or `boss_fog_gate`).
   * Automatically pulls targetRoomId, targetDoorId, kind, and gate flags from `world-graph.json`.
   */
  addExitFromGraph(doorId, centerX, floorY, options = {}) {
    const exitDef = this.roomDef.exits.find((e) => e.doorId === doorId);
    if (!exitDef) {
      throw new Error(`Exit '${doorId}' not found on room '${this.roomId}' in world-graph.json`);
    }
    const targetRoom = roomById.get(exitDef.targetRoomId);
    const targetActive = Boolean(targetRoom?.verticalSliceActive);
    const width = options.width ?? 64;
    const height = options.height ?? 128;

    const objectType = options.type ?? (!targetActive ? 'sealed_gate' : 'door');
    const resolvedKind = !targetActive ? 'sealed_preview' : exitDef.kind;

    return this.addObject({
      name: doorId,
      type: objectType,
      x: centerX - width / 2,
      y: floorY - height,
      width,
      height,
      properties: {
        doorId: exitDef.doorId,
        targetRoomId: exitDef.targetRoomId,
        targetDoorId: exitDef.targetDoorId,
        targetDisplayNameKo: targetRoom?.displayNameKo ?? exitDef.targetRoomId,
        kind: resolvedKind,
        graphKind: exitDef.kind,
        unlockedByFlag: exitDef.unlockedByFlag,
        unlocksFlag: exitDef.unlocksFlag,
        requiredFlag: exitDef.requiredFlag,
        requiredAbility: exitDef.requiredAbility,
        bossId: options.bossId,
        sealsDuringBossFight: options.sealsDuringBossFight,
        sightlineKo: options.sightlineKo,
        labelKo: options.labelKo ?? targetRoom?.displayNameKo ?? doorId,
      },
    });
  }

  /** Adds a decorative / non-door sealed preview sightline gate (e.g., H01 overlook to S02). */
  addSightlineSealedGate(name, centerX, floorY, targetRoomId, sightlineKo, labelKo) {
    const width = 64;
    const height = 96;
    return this.addObject({
      name,
      type: 'sealed_gate',
      x: centerX - width / 2,
      y: floorY - height,
      width,
      height,
      properties: {
        targetRoomId,
        kind: 'sealed_preview',
        sightlineKo,
        labelKo,
      },
    });
  }

  /** Adds canonical enemy spawns directly from `world-graph.json` for this room. */
  addGraphEnemies() {
    for (let i = 0; i < (this.roomDef.enemySpawns?.length ?? 0); i += 1) {
      const sp = this.roomDef.enemySpawns[i];
      this.addObject({
        name: `${sp.enemyId}_${i + 1}`,
        type: 'enemy',
        x: sp.x,
        y: sp.y,
        point: true,
        properties: {
          enemyId: sp.enemyId,
          spawnIndex: i,
          patrolRadiusPx: sp.patrolRadiusPx ?? 120,
          isBoss: Boolean(sp.isBoss),
        },
      });
    }
  }

  addNpc(npcId, centerX, floorY, labelKo) {
    const width = 48;
    const height = 72;
    return this.addObject({
      name: npcId,
      type: 'npc',
      x: centerX - width / 2,
      y: floorY - height,
      width,
      height,
      properties: {
        npcId,
        labelKo,
      },
    });
  }

  addAltar(centerX, floorY, altarKind = 'grounding', labelKo = '접지 제단') {
    const width = 72;
    const height = 96;
    return this.addObject({
      name: `${this.roomId}_altar`,
      type: 'altar',
      x: centerX - width / 2,
      y: floorY - height,
      width,
      height,
      properties: {
        altarKind,
        labelKo,
      },
    });
  }

  addRelayAnchor(centerX, floorY, labelKo = '비상 중계 앵커') {
    const width = 64;
    const height = 96;
    return this.addObject({
      name: `${this.roomId}_relay_anchor`,
      type: 'relay_anchor',
      x: centerX - width / 2,
      y: floorY - height,
      width,
      height,
      properties: {
        altarKind: 'relay',
        labelKo,
      },
    });
  }

  addRelic(relicId, centerX, floorY) {
    const comp = componentById.get(relicId);
    if (!comp) throw new Error(`Unknown relicId in astrolabe-circuit-nodes.json: ${relicId}`);
    const width = 40;
    const height = 40;
    return this.addObject({
      name: `relic_${relicId}`,
      type: 'relic',
      x: centerX - width / 2,
      y: floorY - height,
      width,
      height,
      properties: {
        relicId,
        mythName: comp.mythName,
        techName: comp.techName,
        labelKo: `성좌의 부품: ${comp.mythName}`,
      },
    });
  }

  addTabletPickup(centerX, floorY) {
    const width = 44;
    const height = 40;
    return this.addObject({
      name: 's01_forbidden_tablet',
      type: 'tablet_pickup',
      x: centerX - width / 2,
      y: floorY - height,
      width,
      height,
      properties: {
        itemId: 'forbidden_sand_tablet',
        flag: 'flag_s01_tablet_found',
        labelKo: '금지된 모래 석판',
      },
    });
  }

  addShortcutLever(name, centerX, floorY, unlocksFlag, labelKo = '승강기 잠금 레버') {
    const width = 44;
    const height = 64;
    return this.addObject({
      name,
      type: 'shortcut_lever',
      x: centerX - width / 2,
      y: floorY - height,
      width,
      height,
      properties: {
        leverId: name,
        unlocksFlag,
        labelKo,
      },
    });
  }

  addL07Console(centerX, floorY) {
    const width = 88;
    const height = 104;
    return this.addObject({
      name: 'l07_control_console',
      type: 'l07_console',
      x: centerX - width / 2,
      y: floorY - height,
      width,
      height,
      properties: {
        consoleId: 'l07_relay_console',
        grantsAbility: 'relay_spool',
        grantsFlag: 'flag_relay_spool_acquired',
        unlocksTier: 3,
        labelKo: '성문 내실 제단 (중계 기록기)',
      },
    });
  }

  toTiledJson() {
    const roomProps = toTiledProperties({
      roomId: this.roomId,
      displayNameKo: this.roomDef.displayNameKo,
      zone: this.roomDef.zone,
      elevation: this.roomDef.elevation,
      role: this.roomDef.role,
      indoor: Boolean(this.meta.indoor),
    });

    return {
      compressionlevel: -1,
      height: this.height,
      infinite: false,
      layers: [
        {
          data: this.layers.backdrop,
          height: this.height,
          id: 1,
          name: 'backdrop',
          opacity: 1,
          type: 'tilelayer',
          visible: true,
          width: this.width,
          x: 0,
          y: 0,
        },
        {
          data: this.layers.solid,
          height: this.height,
          id: 2,
          name: 'solid',
          opacity: 1,
          type: 'tilelayer',
          visible: true,
          width: this.width,
          x: 0,
          y: 0,
        },
        {
          data: this.layers.oneway,
          height: this.height,
          id: 3,
          name: 'oneway',
          opacity: 1,
          type: 'tilelayer',
          visible: true,
          width: this.width,
          x: 0,
          y: 0,
        },
        {
          data: this.layers.hazards,
          height: this.height,
          id: 4,
          name: 'hazards',
          opacity: 1,
          type: 'tilelayer',
          visible: true,
          width: this.width,
          x: 0,
          y: 0,
        },
        {
          data: this.layers.ladders,
          height: this.height,
          id: 5,
          name: 'ladders',
          opacity: 1,
          type: 'tilelayer',
          visible: true,
          width: this.width,
          x: 0,
          y: 0,
        },
        {
          draworder: 'topdown',
          id: 6,
          name: 'objects',
          objects: this.objects,
          opacity: 1,
          type: 'objectgroup',
          visible: true,
          x: 0,
          y: 0,
        },
      ],
      nextlayerid: 7,
      nextobjectid: this.nextObjectId,
      orientation: 'orthogonal',
      properties: roomProps,
      renderorder: 'right-down',
      tiledversion: '1.11.0',
      tileheight: TILE_SIZE,
      tilesets: [buildEmbeddedTileset()],
      tilewidth: TILE_SIZE,
      type: 'map',
      version: '1.10',
      width: this.width,
    };
  }
}

// ============================================================================
// 1. H01_BELLWETHER_HUB — 1600x768 (50x24 tiles) — 종루 마을
// ============================================================================
function buildH01() {
  const b = new MapBuilder('H01_BELLWETHER_HUB', 50, 24, { indoor: false });
  const floorRow = 19;
  const floorY = floorRow * TILE_SIZE; // 608

  b.buildEnclosureWalls({ ceilingRows: 0 });
  b.buildFoundationFloor(2, 47, floorRow, T.WET_FLAGSTONE_FLOOR);

  // Belltower gothic sanctuary ruin framing (left-center open to sky for Golden Seraph landmark)
  b.buildBackdropWall(2, 9, 12, floorRow - 1, true);
  b.buildParapet(2, 9, 11);
  b.buildBackdropPillar(11, 5, floorRow - 1);
  b.buildBackdropPillar(18, 5, floorRow - 1);
  b.buildArchSpan(12, 17, 5);
  b.buildArchSpan(12, 17, 12);
  b.buildChain(14, 6, 9);
  b.buildChain(15, 6, 8);

  // Central Grounding Station gothic shrine apse with stained-glass triptych
  b.buildBackdropWall(21, 29, 10, floorRow - 1, true);
  b.buildParapet(21, 29, 9);
  b.buildBackdropPillar(21, 10, floorRow - 1);
  b.buildBackdropPillar(29, 10, floorRow - 1);
  b.buildStainedGlassBay(23, 11, 16);
  b.buildStainedGlassBay(25, 10, 16);
  b.buildStainedGlassBay(27, 11, 16);
  // Altar dais plinth embedded into floor
  b.set('solid', 24, floorRow, T.CATHEDRAL_ALTAR_PLINTH);
  b.set('solid', 25, floorRow, T.CATHEDRAL_ALTAR_PLINTH);
  b.set('solid', 26, floorRow, T.CATHEDRAL_ALTAR_PLINTH);

  // Lina's Glasswright workshop archway (right-center)
  b.buildBackdropWall(30, 34, 13, floorRow - 1, false);
  b.buildStainedGlassBay(32, 14, 17);
  b.buildArchSpan(30, 34, 12);

  // East gate masonry bastion
  b.buildBackdropWall(42, 47, 11, floorRow - 1, true);
  b.buildParapet(42, 47, 10);

  // Vertical belltower platforms (all steps <= 96px = 3 tiles, plus climbable ladder)
  b.buildCatwalk(12, 17, 16); // y = 512 (3 tiles up)
  b.buildCatwalk(11, 17, 13); // y = 416 (3 tiles up)
  b.buildLadder(12, 13, floorRow - 1);

  // Doorway visual frames
  b.buildDoorwayArchFrame(4, floorRow, true); // West lift locked portal
  b.buildDoorwayArchFrame(15, 13, true); // Upper belltower ladder preview
  b.buildDoorwayArchFrame(46, floorRow, false); // East gate to L01

  // Cursed radiation grate teaser near drain hatch (showcases Leaden Penitent 55% rad resist!)
  b.buildRadiationGrate(36, 38, floorRow);
  b.set('backdrop', 37, floorRow - 1, T.IRON_BARS_BACKDROP);
  b.set('backdrop', 37, floorRow - 2, T.BRASS_PIPE_VENT);

  // Shallow rainwater puddle near east causeway gate (interactive during SkyAlert gaze)
  b.buildPuddle(41, 43, floorRow);

  // Warm torches for Phaser 4 Lights2D
  b.placeTorch(7, floorRow - 3);
  b.placeTorch(22, floorRow - 3);
  b.placeTorch(28, floorRow - 3);
  b.placeTorch(33, floorRow - 3);
  b.placeTorch(44, floorRow - 3);

  // Spawns
  b.addSpawn('default', 22 * TILE_SIZE, floorY);
  b.addSpawn('east_gate', 44 * TILE_SIZE, floorY, 'east_gate');
  b.addSpawn('west_lift_locked', 6 * TILE_SIZE + 16, floorY, 'west_lift_locked');
  b.addSpawn('drain_hatch', 35 * TILE_SIZE, floorY, 'drain_hatch');
  b.addSpawn('belltower_ladder', 15 * TILE_SIZE, 13 * TILE_SIZE, 'belltower_ladder');

  // Exits (exact match with world-graph.json)
  b.addExitFromGraph('east_gate', 46 * TILE_SIZE, floorY, {
    labelKo: '동쪽 성벽 관문 (L01)',
  });
  b.addExitFromGraph('west_lift_locked', 4 * TILE_SIZE, floorY, {
    labelKo: '화물 승강 수직갱 (L08)',
    sightlineKo: '반대편에서 작동하지 않는다. (아우리엘 격파 후 L08 승강기에서 해제)',
  });
  b.addExitFromGraph('drain_hatch', 37 * TILE_SIZE + 16, floorY, {
    width: 96,
    height: 64,
    labelKo: '지하 배수 철창 (F01 수몰 지하당)',
    sightlineKo: '바닥 철창 너머 수몰 지하당(F01)의 청록 수차 불빛과 붉은 경고가 아른거린다. [버티컬 슬라이스 봉인 구역]',
  });
  b.addExitFromGraph('belltower_ladder', 15 * TILE_SIZE, 13 * TILE_SIZE, {
    labelKo: '종탑 고가교 사다리 (A04)',
    sightlineKo: '잿빛 고원 고가교(A04)에서 내려오는 접이식 사다리다. 위쪽에서 걷어차 내려야 한다. [버티컬 슬라이스 봉인 구역]',
  });

  // Optional non-door sealed preview sightline plaque for S02 Flooded Substation (per brief flavor)
  b.addSightlineSealedGate(
    'h01_s02_sightline',
    39 * TILE_SIZE + 16,
    floorY,
    'S02_FLOODED_SUBSTATION',
    '배수로 틈새 너머 침수된 지하 경당(S02)의 낡은 도관 문이 보인다. [버티컬 슬라이스 봉인 구역]',
    '봉인된 지하 수로 전망 (S02)',
  );

  // Grounding Station Altar & Hub NPCs
  b.addAltar(25 * TILE_SIZE + 16, floorY, 'grounding', '종루 마을 접지 제단');
  b.addNpc('marcus_ash_friar', 19 * TILE_SIZE + 16, floorY, '종지기 수도사 마르쿠스');
  b.addNpc('lina_glasswright', 31 * TILE_SIZE + 16, floorY, '수석 렌즈공 리나');

  return b.toTiledJson();
}

// ============================================================================
// 2. L01_LOW_RING_GATE — 1600x768 (50x24 tiles) — 성벽 관문
// ============================================================================
function buildL01() {
  const b = new MapBuilder('L01_LOW_RING_GATE', 50, 24, { indoor: false });
  const floorRow = 19;
  const floorY = floorRow * TILE_SIZE; // 608

  b.buildEnclosureWalls({ ceilingRows: 0 });
  b.buildFoundationFloor(2, 47, floorRow, T.WET_FLAGSTONE_FLOOR);

  // Open rampart stone battlements & arched viaduct colonnade
  b.buildParapet(2, 47, floorRow - 1); // Low foreground wall crest overwritten where doors/steps sit
  b.fill('backdrop', 2, floorRow - 1, 46, 1, T.EMPTY); // Keep main sightline crisp
  b.buildBackdropWall(2, 7, 11, floorRow - 1, true);
  b.buildParapet(2, 7, 10);
  b.buildBackdropWall(42, 47, 11, floorRow - 1, true);
  b.buildParapet(42, 47, 10);

  // Grand Gothic viaduct arches across open storm sky
  for (const col of [11, 19, 27, 35]) {
    b.buildBackdropPillar(col, 9, floorRow - 1);
  }
  b.buildArchSpan(12, 18, 9);
  b.buildArchSpan(20, 26, 9);
  b.buildArchSpan(28, 34, 9);
  b.buildChain(15, 10, 13);
  b.buildChain(31, 10, 12);

  // Gentle introductory platforming: 2-tile (64px) & 3-tile (96px) terraced stone steps + catwalk
  b.buildStoneLedge(13, 17, 17, 2); // +64px step
  b.buildStoneLedge(21, 26, 15, 4); // +64px step from 17 (128px from ground, reachable from 17 or right step)
  b.buildStoneLedge(30, 34, 17, 2); // +64px step down
  // Upper optional iron catwalk bridge for jump/dodge practice
  b.buildCatwalk(18, 20, 16);
  b.buildCatwalk(27, 29, 16);

  // Rainwater puddles along causeway teaching environmental telemetry
  b.buildPuddle(8, 11, floorRow);
  b.buildPuddle(36, 39, floorRow);

  b.buildDoorwayArchFrame(4, floorRow, false);
  b.buildDoorwayArchFrame(46, floorRow, false);

  b.placeTorch(6, floorRow - 3);
  b.placeTorch(19, 13);
  b.placeTorch(27, 13);
  b.placeTorch(43, floorRow - 3);

  b.addSpawn('default', 6 * TILE_SIZE, floorY);
  b.addSpawn('west_hub', 6 * TILE_SIZE, floorY, 'west_hub');
  b.addSpawn('east_road', 44 * TILE_SIZE, floorY, 'east_road');

  b.addExitFromGraph('west_hub', 4 * TILE_SIZE, floorY, { labelKo: '종루 마을 (H01)' });
  b.addExitFromGraph('east_road', 46 * TILE_SIZE, floorY, { labelKo: '외곽 성벽로 (L02)' });

  return b.toTiledJson();
}

// ============================================================================
// 3. L02_RING_ROAD — 1760x832 (55x26 tiles) — 외곽 성벽로
// ============================================================================
function buildL02() {
  const b = new MapBuilder('L02_RING_ROAD', 55, 26, { indoor: false });
  const floorRow = 20;
  const floorY = floorRow * TILE_SIZE; // 640
  const pitRow = 23;
  const pitY = pitRow * TILE_SIZE; // 736

  b.buildEnclosureWalls({ ceilingRows: 0 });
  // Left floor up to grate opening, right floor after grate opening
  b.buildFoundationFloor(2, 22, floorRow, T.WET_FLAGSTONE_FLOOR);
  b.buildFoundationFloor(27, 52, floorRow, T.WET_FLAGSTONE_FLOOR);
  // Recessed drain culvert pocket leading to S01 (rows 20..22 open at cols 23..26)
  b.buildFoundationFloor(22, 27, pitRow, T.WET_FLAGSTONE_FLOOR);
  b.buildBackdropWall(23, 26, floorRow, pitRow - 1, false);
  b.set('backdrop', 25, floorRow + 1, T.BRASS_PIPE_VENT);
  // One-way iron grate spanning the road above S01 opening (drop-through or climb ladder!)
  b.buildCatwalk(23, 26, floorRow);
  b.buildLadder(24, floorRow, pitRow - 1);

  // Elevated sniper bastion for Causeway Watcher (spawn at x=960, y=540 -> stands on row 18 = 576px!)
  b.buildStoneLedge(28, 36, 18, 2); // 64px step above floorRow!
  // Cover stone step on west side & upper flanking catwalk (row 15 = 480px, 3 tiles above 18)
  b.buildStoneLedge(11, 15, 18, 2);
  b.buildCatwalk(17, 22, 16); // 2 tiles above 18
  b.buildCatwalk(38, 43, 16);

  // Gothic viaduct backdrop columns & arches
  b.buildBackdropWall(2, 6, 12, floorRow - 1, true);
  b.buildParapet(2, 6, 11);
  b.buildBackdropWall(48, 52, 12, floorRow - 1, true);
  b.buildParapet(48, 52, 11);
  for (const col of [10, 18, 32, 42]) {
    b.buildBackdropPillar(col, 9, floorRow - 1);
  }
  b.buildArchSpan(11, 17, 9);
  b.buildArchSpan(33, 41, 9);
  b.buildStainedGlassBay(32, 11, 16);

  // Rainwater puddles along rampart
  b.buildPuddle(7, 10, floorRow);
  b.buildPuddle(44, 47, floorRow);

  b.buildDoorwayArchFrame(4, floorRow, false);
  b.buildDoorwayArchFrame(51, floorRow, false);

  b.placeTorch(6, floorRow - 3);
  b.placeTorch(22, floorRow - 2);
  b.placeTorch(26, pitRow - 2);
  b.placeTorch(36, 15);
  b.placeTorch(49, floorRow - 3);

  b.addSpawn('default', 6 * TILE_SIZE, floorY);
  b.addSpawn('west_gate', 6 * TILE_SIZE, floorY, 'west_gate');
  b.addSpawn('east_verge', 49 * TILE_SIZE, floorY, 'east_verge');
  b.addSpawn('floor_grate_down', 24 * TILE_SIZE + 16, pitY, 'floor_grate_down');

  b.addExitFromGraph('west_gate', 4 * TILE_SIZE, floorY, { labelKo: '성벽 관문 (L01)' });
  b.addExitFromGraph('east_verge', 51 * TILE_SIZE, floorY, { labelKo: '돌눈 회랑 (L03)' });
  b.addExitFromGraph('floor_grate_down', 25 * TILE_SIZE + 16, pitY, {
    width: 64,
    height: 96,
    labelKo: '성벽 하부 배수로 (S01)',
  });

  b.addGraphEnemies();

  return b.toTiledJson();
}

// ============================================================================
// 4. S01_SERVICE_TUNNEL — 1600x832 (50x26 tiles) — 성벽 하부 배수로 (선택 던전)
// ============================================================================
function buildS01() {
  const b = new MapBuilder('S01_SERVICE_TUNNEL', 50, 26, { indoor: true });
  const floorRow = 20;
  const floorY = floorRow * TILE_SIZE; // 640
  const entryRow = 12;
  const entryY = entryRow * TILE_SIZE; // 384

  b.buildEnclosureWalls({ ceilingRows: 3 });
  b.buildFoundationFloor(2, 47, floorRow, T.WET_FLAGSTONE_FLOOR);

  // Full subterranean culvert dark brickwork + recessed brass industrial vents
  b.buildBackdropWall(2, 47, 3, floorRow - 1, true);
  for (const col of [9, 17, 25, 33, 41]) {
    b.buildBackdropPillar(col, 3, floorRow - 1);
  }
  for (const col of [13, 21, 29, 37]) {
    b.set('backdrop', col, 16, T.BRASS_PIPE_VENT);
    b.set('backdrop', col, 10, T.IRON_BARS_BACKDROP);
  }
  b.buildChain(15, 3, 9);
  b.buildChain(31, 3, 10);

  // Upper entry landing from L02 floor grate + vertical iron ladder down to culvert floor
  b.buildStoneLedge(2, 7, entryRow, 1);
  b.buildCatwalk(8, 10, entryRow);
  b.buildLadder(8, entryRow, floorRow - 1);
  // Mid-height catwalk stop halfway down shaft so jumping/climbing feels smooth
  b.buildCatwalk(11, 16, 17); // 3 tiles above floorRow (96px)

  // Elevated east relic alcove (row 15 = 480px) for `hv_capacitor` (accessible via ladder & steps!)
  // Kept clear of Sentinel patrol zone (col 20..28, x=640..896)
  b.buildCatwalk(30, 37, 17); // 3 tiles above floorRow
  b.buildStoneLedge(32, 38, 14, 1); // 3 tiles above row 17 (y = 448)
  b.buildLadder(31, 14, floorRow - 1);

  // Wet culvert puddles (electrify if SkyAlert >= gaze!)
  b.buildPuddle(14, 19, floorRow);
  b.buildPuddle(27, 31, floorRow);

  // East sealed bulkhead frame (F03 Sunken Cistern preview)
  b.buildDoorwayArchFrame(46, floorRow, true);
  b.buildDoorwayArchFrame(4, entryRow, false);

  b.placeTorch(6, entryRow - 3);
  b.placeTorch(14, floorRow - 3);
  b.placeTorch(25, floorRow - 4);
  b.placeTorch(36, floorRow - 3);
  b.placeTorch(43, floorRow - 3);

  b.addSpawn('default', 6 * TILE_SIZE, entryY);
  b.addSpawn('up_to_road', 6 * TILE_SIZE, entryY, 'up_to_road');
  b.addSpawn('flooded_bulkhead', 43 * TILE_SIZE, floorY, 'flooded_bulkhead');

  b.addExitFromGraph('up_to_road', 4 * TILE_SIZE, entryY, {
    labelKo: '외곽 성벽로 복귀 (L02)',
  });
  b.addExitFromGraph('flooded_bulkhead', 46 * TILE_SIZE, floorY, {
    labelKo: '수몰 지하당 배수 격벽 (F03)',
    sightlineKo: '수몰 지하당(F03)으로 통하는 철제 수문 격벽이다. 반대편 수문을 열어야 통과할 수 있다. [버티컬 슬라이스 봉인 구역]',
  });

  // Cathedral Sentinel guarding the culvert (exact coords from world-graph.json: 780, 560)
  b.addGraphEnemies();

  // Cassian NPC + Forbidden Sand Tablet (Tier 1 unlock!) + HV Capacitor Relic
  b.addNpc('cassian_unbound', 37 * TILE_SIZE, floorY, '전직 성당 기사 카시안');
  b.addTabletPickup(40 * TILE_SIZE, floorY);
  b.addRelic('hv_capacitor', 35 * TILE_SIZE, 14 * TILE_SIZE);

  return b.toTiledJson();
}

// ============================================================================
// 5. L03_SCANNER_VERGE — 1760x832 (55x26 tiles) — 돌눈 회랑
// ============================================================================
function buildL03() {
  const b = new MapBuilder('L03_SCANNER_VERGE', 55, 26, { indoor: false });
  const floorRow = 20;
  const floorY = floorRow * TILE_SIZE; // 640

  b.buildEnclosureWalls({ ceilingRows: 0 });
  b.buildFoundationFloor(2, 52, floorRow, T.WET_FLAGSTONE_FLOOR);

  // Tall gothic cloister nave with soaring stained-glass lancets & open sky clerestory
  b.buildBackdropWall(2, 7, 11, floorRow - 1, true);
  b.buildParapet(2, 7, 10);
  b.buildBackdropWall(47, 52, 11, floorRow - 1, true);
  b.buildParapet(47, 52, 10);

  for (const col of [11, 19, 27, 35, 43]) {
    b.buildBackdropPillar(col, 7, floorRow - 1);
  }
  b.buildArchSpan(12, 18, 7);
  b.buildArchSpan(20, 26, 7);
  b.buildArchSpan(28, 34, 7);
  b.buildArchSpan(36, 42, 7);

  // Stained-glass lancets glowing in cloister bays
  b.buildStainedGlassBay(15, 9, 15);
  b.buildStainedGlassBay(23, 9, 15);
  b.buildStainedGlassBay(39, 9, 15);

  // Two-tier cloister platforming (strict <= 96px steps!)
  // West approach step (row 18 -> 64px) leading onto Watcher balcony (row 17 = 544px, Watcher at x=640, y=480!)
  b.buildStoneLedge(10, 13, 18, 2);
  b.buildStoneLedge(15, 25, 17, 1); // Elevated stone gallery (y = 544)
  b.buildCatwalk(26, 29, 17); // Bridge toward east gallery
  b.buildLadder(14, 17, floorRow - 1);

  // Upper east stained-glass alcove for `gold_bus_bar` relic (row 14 = 448px, 3 tiles above row 17!)
  b.buildCatwalk(39, 45, 14);
  b.buildCatwalk(40, 44, 17); // Mid landing on east side (3 tiles above floorRow, 3 tiles below row 14)
  b.buildLadder(45, 14, floorRow - 1);

  // Rainwater puddles on lower nave floor
  b.buildPuddle(17, 21, floorRow);
  b.buildPuddle(31, 34, floorRow);

  b.buildDoorwayArchFrame(4, floorRow, false);
  b.buildDoorwayArchFrame(28, floorRow, true); // S03 sealed preview arch
  b.buildDoorwayArchFrame(51, floorRow, false);

  b.placeTorch(6, floorRow - 3);
  b.placeTorch(20, 14);
  b.placeTorch(35, floorRow - 3);
  b.placeTorch(42, 12);
  b.placeTorch(49, floorRow - 3);

  b.addSpawn('default', 6 * TILE_SIZE, floorY);
  b.addSpawn('west_road', 6 * TILE_SIZE, floorY, 'west_road');
  b.addSpawn('east_station', 49 * TILE_SIZE, floorY, 'east_station');
  b.addSpawn('south_platform9', 28 * TILE_SIZE, floorY, 'south_platform9');

  b.addExitFromGraph('west_road', 4 * TILE_SIZE, floorY, { labelKo: '외곽 성벽로 (L02)' });
  b.addExitFromGraph('east_station', 51 * TILE_SIZE, floorY, { labelKo: '접지 제단 (L04)' });
  b.addExitFromGraph('south_platform9', 28 * TILE_SIZE, floorY, {
    labelKo: '수몰된 순례길 (S03)',
    sightlineKo: '무너진 석교 너머 수몰된 순례길(S03)이 안개에 잠겨 있다. [버티컬 슬라이스 봉인 구역]',
  });

  // Causeway Watcher (640, 480) + Cathedral Sentinel (1120, 560)
  b.addGraphEnemies();

  // Relic: Gold Bus Bar (`gold_bus_bar`)
  b.addRelic('gold_bus_bar', 42 * TILE_SIZE, 14 * TILE_SIZE);

  return b.toTiledJson();
}

// ============================================================================
// 6. L04_GROUNDING_STATION — 1600x832 (50x26 tiles) — 접지 제단
// ============================================================================
function buildL04() {
  const b = new MapBuilder('L04_GROUNDING_STATION', 50, 26, { indoor: true });
  const floorRow = 20;
  const floorY = floorRow * TILE_SIZE; // 640
  const liftBalconyRow = 17;
  const liftBalconyY = liftBalconyRow * TILE_SIZE; // 544 (3 tiles = 96px above floorRow!)

  b.buildEnclosureWalls({ ceilingRows: 3 });
  b.buildFoundationFloor(2, 47, floorRow, T.WET_FLAGSTONE_FLOOR);

  // Serene vaulted gothic chapel backdrop
  b.buildBackdropWall(2, 47, 3, floorRow - 1, true);
  for (const col of [8, 16, 24, 32, 40]) {
    b.buildBackdropPillar(col, 3, floorRow - 1);
  }
  b.buildArchSpan(9, 15, 5);
  b.buildArchSpan(17, 23, 5);
  b.buildArchSpan(25, 31, 5);
  b.buildArchSpan(33, 39, 5);

  // Tall sanctuary stained-glass windows behind Grounding Altar
  b.buildStainedGlassBay(21, 7, 15);
  b.buildStainedGlassBay(24, 6, 15);
  b.buildStainedGlassBay(27, 7, 15);
  b.buildChain(20, 3, 8);
  b.buildChain(28, 3, 8);

  // Central altar plinth dais
  b.set('solid', 23, floorRow, T.CATHEDRAL_ALTAR_PLINTH);
  b.set('solid', 24, floorRow, T.CATHEDRAL_ALTAR_PLINTH);
  b.set('solid', 25, floorRow, T.CATHEDRAL_ALTAR_PLINTH);

  // Raised stone balcony for Mid-Station Lift Shortcut (`lift_mid_stop` -> L08)
  b.buildStoneLedge(9, 15, liftBalconyRow, 1);
  b.buildStoneLedge(17, 19, 19, 1); // Gentle 1-tile step
  b.buildCatwalk(16, 18, 18); // Gentle intermediate catwalk
  b.buildLadder(16, liftBalconyRow, floorRow - 1);

  b.buildDoorwayArchFrame(4, floorRow, false);
  b.buildDoorwayArchFrame(11, liftBalconyRow, true); // Locked lift shortcut gate
  b.buildDoorwayArchFrame(37, floorRow, true); // S02 flooded substation preview
  b.buildDoorwayArchFrame(46, floorRow, false);

  b.placeTorch(6, floorRow - 3);
  b.placeTorch(13, liftBalconyRow - 3);
  b.placeTorch(21, floorRow - 3);
  b.placeTorch(27, floorRow - 3);
  b.placeTorch(44, floorRow - 3);

  b.addSpawn('default', 22 * TILE_SIZE, floorY);
  b.addSpawn('west_verge', 6 * TILE_SIZE, floorY, 'west_verge');
  b.addSpawn('east_yard', 44 * TILE_SIZE, floorY, 'east_yard');
  b.addSpawn('lift_mid_stop', 13 * TILE_SIZE, liftBalconyY, 'lift_mid_stop');
  b.addSpawn('substation_pocket', 35 * TILE_SIZE, floorY, 'substation_pocket');

  b.addExitFromGraph('west_verge', 4 * TILE_SIZE, floorY, { labelKo: '돌눈 회랑 (L03)' });
  b.addExitFromGraph('east_yard', 46 * TILE_SIZE, floorY, { labelKo: '성문 앞 안뜰 (L05)' });
  b.addExitFromGraph('lift_mid_stop', 11 * TILE_SIZE, liftBalconyY, {
    labelKo: '화물 승강기 중층 (L08)',
    sightlineKo: '반대편에서 작동하지 않는다. (L08 화물 승강 수직갱에서 개방)',
  });
  b.addExitFromGraph('substation_pocket', 37 * TILE_SIZE, floorY, {
    labelKo: '침수된 지하 경당 (S02)',
    sightlineKo: '전류 낀 지하수가 계단을 채워 진입할 수 없다. [버티컬 슬라이스 봉인 구역]',
  });

  // Grounding Station Altar + Marcus NPC
  b.addAltar(24 * TILE_SIZE + 16, floorY, 'grounding', '성벽 접지 제단');
  b.addNpc('marcus_ash_friar', 30 * TILE_SIZE, floorY, '종지기 수도사 마르쿠스');

  return b.toTiledJson();
}

// ============================================================================
// 7. L05_RELAY_YARD — 1600x768 (50x24 tiles) — 성문 앞 안뜰
// ============================================================================
function buildL05() {
  const b = new MapBuilder('L05_RELAY_YARD', 50, 24, { indoor: false });
  const floorRow = 19;
  const floorY = floorRow * TILE_SIZE; // 608

  b.buildEnclosureWalls({ ceilingRows: 0 });
  b.buildFoundationFloor(2, 47, floorRow, T.WET_FLAGSTONE_FLOOR);

  // Dramatic open outer courtyard before the Great Cathedral Gate
  b.buildBackdropWall(2, 6, 11, floorRow - 1, true);
  b.buildParapet(2, 6, 10);
  // Monumental cathedral facade framing the Boss Fog Gate on the east side
  b.buildBackdropWall(39, 47, 5, floorRow - 1, true);
  b.buildParapet(39, 47, 4);
  b.buildStainedGlassBay(42, 7, 13);
  b.buildStainedGlassBay(44, 7, 13);

  for (const col of [11, 21, 31]) {
    b.buildBackdropPillar(col, 8, floorRow - 1);
  }
  b.buildArchSpan(12, 20, 8);
  b.buildArchSpan(22, 30, 8);

  // Elevated parapet for Causeway Watcher (spawn at x=980, y=440 -> stands on row 16 = 512px!)
  b.buildStoneLedge(26, 35, 16, 1); // 3 tiles = 96px above floorRow
  b.buildStoneLedge(22, 24, 17, 2); // 2-tile stepping block
  b.buildLadder(25, 16, floorRow - 1);

  // Upper arch balcony for `signal_amp_coil` relic (row 13 = 416px, 3 tiles above row 16!)
  b.buildCatwalk(31, 36, 13);
  b.buildLadder(34, 13, 15);

  // Rainwater puddles across courtyard (high-stakes hazard during SkyAlert gaze/pruning!)
  b.buildPuddle(10, 14, floorRow);
  b.buildPuddle(20, 24, floorRow);
  b.buildPuddle(30, 34, floorRow);

  // Floor rune seal under Relay Anchor
  b.set('solid', 40, floorRow, T.FLOOR_RUNE_SEAL);
  b.set('solid', 41, floorRow, T.FLOOR_RUNE_SEAL);

  b.buildDoorwayArchFrame(4, floorRow, false);
  b.buildDoorwayArchFrame(46, floorRow, false);

  b.placeTorch(6, floorRow - 3);
  b.placeTorch(21, floorRow - 3);
  b.placeTorch(31, 13);
  b.placeTorch(39, floorRow - 3);
  b.placeTorch(44, floorRow - 3);

  b.addSpawn('default', 6 * TILE_SIZE, floorY);
  b.addSpawn('west_station', 6 * TILE_SIZE, floorY, 'west_station');
  b.addSpawn('boss_gate', 41 * TILE_SIZE, floorY, 'boss_gate');

  b.addExitFromGraph('west_station', 4 * TILE_SIZE, floorY, { labelKo: '접지 제단 (L04)' });
  b.addExitFromGraph('boss_gate', 46 * TILE_SIZE, floorY, {
    type: 'boss_fog_gate',
    width: 64,
    height: 160,
    bossId: 'auriel_warden_04',
    labelKo: '대성문 안개문 — 아우리엘의 회랑 (B01)',
  });

  // Emergency Relay Anchor right before the Boss Fog Gate (Elden Ring Stake of Marika!)
  b.addRelayAnchor(41 * TILE_SIZE, floorY, '성문 앞 비상 중계 앵커');

  // Cathedral Sentinel (580, 560) + Causeway Watcher (980, 440)
  b.addGraphEnemies();

  // Relic: Signal Amp Coil (`signal_amp_coil`)
  b.addRelic('signal_amp_coil', 33 * TILE_SIZE + 16, 13 * TILE_SIZE);

  return b.toTiledJson();
}

// ============================================================================
// 8. B01_WARDEN_ARENA — 1600x768 (50x24 tiles) — 대성문 안뜰 (아우리엘의 회랑)
// ============================================================================
function buildB01() {
  const b = new MapBuilder('B01_WARDEN_ARENA', 50, 24, { indoor: true });
  const floorRow = 19;
  const floorY = floorRow * TILE_SIZE; // 608

  b.buildEnclosureWalls({ ceilingRows: 3 });
  // Completely flat, fair boss arena floor (no bottomless pits!)
  b.buildFoundationFloor(2, 47, floorRow, T.WET_FLAGSTONE_FLOOR);

  // Monumental symmetrical gothic cathedral nave backdrop
  b.buildBackdropWall(2, 47, 3, floorRow - 1, true);
  for (const col of [7, 15, 23, 27, 35, 43]) {
    b.buildBackdropPillar(col, 3, floorRow - 1);
  }
  b.buildArchSpan(8, 14, 4);
  b.buildArchSpan(16, 22, 4);
  b.buildArchSpan(28, 34, 4);
  b.buildArchSpan(36, 42, 4);

  // Soaring stained-glass cathedral lancets
  for (const col of [10, 12, 18, 20, 25, 30, 32, 38, 40]) {
    b.buildStainedGlassBay(col, 6, 14);
  }
  b.buildChain(11, 3, 7);
  b.buildChain(25, 3, 8);
  b.buildChain(39, 3, 7);

  // 3 distinct embedded Brass Conduit Rail segments (for Auriel Phase 2 `hallowed_rail_surge`!)
  // Safe stone intervals between segments reward spatial reads & Bell Pulse interrupt!
  b.buildConduitRail(10, 17, floorRow); // x = 320..576
  b.buildConduitRail(21, 28, floorRow); // x = 672..928
  b.buildConduitRail(32, 39, floorRow); // x = 1024..1280

  // Liturgical rune seals flanking the boss arena entry & exit
  b.set('solid', 8, floorRow, T.FLOOR_RUNE_SEAL);
  b.set('solid', 41, floorRow, T.FLOOR_RUNE_SEAL);

  b.buildDoorwayArchFrame(4, floorRow, false);
  b.buildDoorwayArchFrame(46, floorRow, true); // Locked until Auriel defeated!

  b.placeTorch(7, floorRow - 3);
  b.placeTorch(15, floorRow - 3);
  b.placeTorch(25, floorRow - 4);
  b.placeTorch(35, floorRow - 3);
  b.placeTorch(43, floorRow - 3);

  b.addSpawn('default', 7 * TILE_SIZE, floorY);
  b.addSpawn('west_yard', 7 * TILE_SIZE, floorY, 'west_yard');
  b.addSpawn('east_control', 43 * TILE_SIZE, floorY, 'east_control');

  b.addExitFromGraph('west_yard', 4 * TILE_SIZE, floorY, {
    type: 'boss_fog_gate',
    width: 64,
    height: 160,
    bossId: 'auriel_warden_04',
    sealsDuringBossFight: true,
    labelKo: '성문 앞 안뜰 (L05)',
  });
  b.addExitFromGraph('east_control', 46 * TILE_SIZE, floorY, {
    labelKo: '성문 내실 제단 (L07)',
    sightlineKo: '수호천사 아우리엘이 대성문을 지키고 있다. 먼저 격파해야 열린다.',
  });

  // Boss: Auriel, Warden of the Gate (`auriel_warden_04` at 920, 540)
  b.addGraphEnemies();

  return b.toTiledJson();
}

// ============================================================================
// 9. L07_RELAY_CONTROL — 1440x768 (45x24 tiles) — 성문 내실 제단
// ============================================================================
function buildL07() {
  const b = new MapBuilder('L07_RELAY_CONTROL', 45, 24, { indoor: true });
  const floorRow = 19;
  const floorY = floorRow * TILE_SIZE; // 608

  b.buildEnclosureWalls({ ceilingRows: 3 });
  b.buildFoundationFloor(2, 42, floorRow, T.WET_FLAGSTONE_FLOOR);

  // Quiet vaulted sanctum where golden cathedral stonework peels away into hidden brass relays
  b.buildBackdropWall(2, 42, 3, floorRow - 1, true);
  for (const col of [7, 15, 29, 37]) {
    b.buildBackdropPillar(col, 3, floorRow - 1);
  }
  b.buildArchSpan(8, 14, 5);
  b.buildArchSpan(16, 28, 4);
  b.buildArchSpan(30, 36, 5);

  // Hidden-tech relay wall behind the central console altar (brass vents + stained glass)
  b.buildStainedGlassBay(22, 6, 12);
  for (const col of [19, 20, 24, 25]) {
    b.set('backdrop', col, 14, T.BRASS_PIPE_VENT);
    b.set('backdrop', col, 16, T.BRASS_PIPE_VENT);
  }
  b.buildChain(18, 3, 9);
  b.buildChain(26, 3, 9);

  // Console sanctuary dais: liturgical rune seals & altar plinth
  b.set('solid', 20, floorRow, T.FLOOR_RUNE_SEAL);
  b.set('solid', 21, floorRow, T.CATHEDRAL_ALTAR_PLINTH);
  b.set('solid', 22, floorRow, T.CATHEDRAL_ALTAR_PLINTH);
  b.set('solid', 23, floorRow, T.CATHEDRAL_ALTAR_PLINTH);
  b.set('solid', 24, floorRow, T.FLOOR_RUNE_SEAL);

  b.buildDoorwayArchFrame(4, floorRow, false);
  b.buildDoorwayArchFrame(32, floorRow, false); // Cargo shaft vestibule down to L08
  b.buildDoorwayArchFrame(41, floorRow, true); // G01 Orchard Canopy preview gate

  b.placeTorch(7, floorRow - 3);
  b.placeTorch(17, floorRow - 3);
  b.placeTorch(27, floorRow - 3);
  b.placeTorch(35, floorRow - 3);

  b.addSpawn('default', 7 * TILE_SIZE, floorY);
  b.addSpawn('west_arena', 7 * TILE_SIZE, floorY, 'west_arena');
  b.addSpawn('down_lift', 32 * TILE_SIZE, floorY, 'down_lift');
  b.addSpawn('east_orchard_bridge', 39 * TILE_SIZE, floorY, 'east_orchard_bridge');

  b.addExitFromGraph('west_arena', 4 * TILE_SIZE, floorY, { labelKo: '아우리엘의 회랑 (B01)' });
  b.addExitFromGraph('down_lift', 32 * TILE_SIZE, floorY, { labelKo: '화물 승강 수직갱 (L08)' });
  b.addExitFromGraph('east_orchard_bridge', 41 * TILE_SIZE, floorY, {
    labelKo: '유리 수도원 회랑 교량 (G01)',
    sightlineKo: '성벽 너머 유리 수도원 회랑(G01)의 유리 온실이 빛난다. [버티컬 슬라이스 봉인 구역]',
  });

  // Cassian waiting beside the sanctuary + L07 Branching Control Console (Seal / Restore -> Tier 3!)
  b.addNpc('cassian_unbound', 16 * TILE_SIZE, floorY, '전직 성당 기사 카시안');
  b.addL07Console(22 * TILE_SIZE + 16, floorY);

  return b.toTiledJson();
}

// ============================================================================
// 10. L08_SHORTCUT_LIFT — 1280x1920 (40x60 tiles) — 화물 승강 수직갱 (Firelink Elevator!)
// ============================================================================
function buildL08() {
  const b = new MapBuilder('L08_SHORTCUT_LIFT', 40, 60, { indoor: true });

  // 3 Vertical Stops (all perfectly aligned with shaft cage width cols 16..23 = x:512..768)
  const topRow = 11; // y = 352
  const midRow = 33; // y = 1056
  const botRow = 55; // y = 1760
  const topY = topRow * TILE_SIZE;
  const midY = midRow * TILE_SIZE;
  const botY = botRow * TILE_SIZE;

  b.buildEnclosureWalls({ ceilingRows: 3 });

  // Full vertical gothic masonry shaft backdrop
  b.buildBackdropWall(2, 37, 3, botRow - 1, true);
  // Central vertical elevator shaft columns & industrial rails (cols 15 and 24 frame shaft cols 16..23)
  b.buildBackdropPillar(15, 3, botRow - 1);
  b.buildBackdropPillar(24, 3, botRow - 1);
  b.buildChain(17, 3, botRow - 1);
  b.buildChain(22, 3, botRow - 1);
  for (let r = 6; r < botRow - 2; r += 6) {
    b.set('backdrop', 19, r, T.BRASS_PIPE_VENT);
    b.set('backdrop', 20, r, T.BRASS_PIPE_VENT);
    b.set('backdrop', 16, r + 2, T.IRON_BARS_BACKDROP);
    b.set('backdrop', 23, r + 2, T.IRON_BARS_BACKDROP);
  }
  // Dramatic gothic lancet slits letting storm light pierce the deep shaft
  for (const r of [6, 20, 42]) {
    b.buildStainedGlassBay(10, r, r + 4);
    b.buildStainedGlassBay(29, r, r + 4);
  }

  // TOP STOP landing decks (left & right of central open shaft cols 16..23)
  b.buildStoneLedge(2, 15, topRow, 2);
  b.buildStoneLedge(24, 37, topRow, 2);

  // MID STOP landing decks (left & right of central open shaft cols 16..23)
  b.buildStoneLedge(2, 15, midRow, 2);
  b.buildStoneLedge(24, 37, midRow, 2);

  // BOTTOM STOP solid full-width foundation floor (so nobody can ever fall out of the shaft!)
  b.buildFoundationFloor(2, 37, botRow, T.WET_FLAGSTONE_FLOOR);
  // Subtle recess marks under shaft bottom landing
  for (let c = 16; c <= 23; c += 1) {
    b.set('solid', c, botRow, T.FLOOR_RUNE_SEAL);
  }

  // Doorway frames at all 3 stops
  b.buildDoorwayArchFrame(7, topRow, false); // top_control -> L07
  b.buildDoorwayArchFrame(33, midRow, false); // station_mid_stop -> L04
  b.buildDoorwayArchFrame(33, botRow, false); // hub_exit -> H01

  // Torches along all 3 stations
  b.placeTorch(11, topRow - 3);
  b.placeTorch(27, topRow - 3);
  b.placeTorch(11, midRow - 3);
  b.placeTorch(27, midRow - 3);
  b.placeTorch(11, botRow - 3);
  b.placeTorch(27, botRow - 3);

  // Spawns for all 3 stops (exact doorIds matching world-graph.json!)
  b.addSpawn('default', 9 * TILE_SIZE, topY);
  b.addSpawn('top_control', 9 * TILE_SIZE, topY, 'top_control');
  b.addSpawn('station_mid_stop', 30 * TILE_SIZE, midY, 'station_mid_stop');
  b.addSpawn('hub_exit', 30 * TILE_SIZE, botY, 'hub_exit');

  // Exits (exact match with world-graph.json: top_control, station_mid_stop, hub_exit)
  b.addExitFromGraph('top_control', 7 * TILE_SIZE, topY, {
    labelKo: '상층 — 성문 내실 제단 (L07)',
  });
  b.addExitFromGraph('station_mid_stop', 33 * TILE_SIZE, midY, {
    labelKo: '중층 — 접지 제단 (L04)',
  });
  b.addExitFromGraph('hub_exit', 33 * TILE_SIZE, botY, {
    labelKo: '하층 — 종루 마을 허브 (H01)',
  });

  // Central Lift Shaft Object defining the 3 stop Y coordinates!
  b.addObject({
    name: 'z1_cargo_lift',
    type: 'lift_shaft',
    x: 16 * TILE_SIZE, // 512
    y: topY, // 352
    width: 8 * TILE_SIZE, // 256 (cols 16..23)
    height: botY - topY, // 1408 (352..1760)
    properties: {
      liftId: 'z1_cargo_lift',
      cageWidth: 248,
      cageHeight: 24,
      speedPxPerSec: 280,
      topY,
      midY,
      bottomY: botY,
      topLabelKo: '상층 (L07 성문 내실)',
      midLabelKo: '중층 (L04 접지 제단)',
      bottomLabelKo: '하층 (H01 종루 마을)',
      unlocksFlag: 'flag_z1_lift_unlocked',
      defaultStop: 'top',
    },
  });

  // Shortcut Levers to call/unlock the lift at Top, Mid, and Bottom landings
  b.addShortcutLever('l08_top_lever', 13 * TILE_SIZE + 16, topY, 'flag_z1_lift_unlocked', '상층 승강기 호출·잠금 해제 레버');
  b.addShortcutLever('l08_mid_lever', 26 * TILE_SIZE + 16, midY, 'flag_z1_lift_unlocked', '중층 승강기 호출·잠금 해제 레버');
  b.addShortcutLever('l08_bot_lever', 26 * TILE_SIZE + 16, botY, 'flag_z1_lift_unlocked', '하층 승강기 호출·잠금 해제 레버');

  return b.toTiledJson();
}

// ============================================================================
// Generate & Rigorously Validate All 10 Vertical Slice Maps
// ============================================================================
const GENERATORS = [
  ['H01_BELLWETHER_HUB', 'H01.json', buildH01],
  ['L01_LOW_RING_GATE', 'L01.json', buildL01],
  ['L02_RING_ROAD', 'L02.json', buildL02],
  ['S01_SERVICE_TUNNEL', 'S01.json', buildS01],
  ['L03_SCANNER_VERGE', 'L03.json', buildL03],
  ['L04_GROUNDING_STATION', 'L04.json', buildL04],
  ['L05_RELAY_YARD', 'L05.json', buildL05],
  ['B01_WARDEN_ARENA', 'B01.json', buildB01],
  ['L07_RELAY_CONTROL', 'L07.json', buildL07],
  ['L08_SHORTCUT_LIFT', 'L08.json', buildL08],
];

function getProp(obj, name) {
  return obj.properties?.find((p) => p.name === name)?.value;
}

function validateGeneratedMap(roomId, fileName, tiledMap) {
  const errors = [];
  const roomDef = roomById.get(roomId);
  if (!roomDef) {
    errors.push(`Room ${roomId} missing from world-graph.json`);
    return errors;
  }

  const expectedLen = tiledMap.width * tiledMap.height;
  const layerMap = new Map(tiledMap.layers.map((l) => [l.name, l]));
  for (const requiredLayer of ['backdrop', 'solid', 'oneway', 'hazards', 'ladders', 'objects']) {
    if (!layerMap.has(requiredLayer)) {
      errors.push(`${fileName}: missing layer '${requiredLayer}'`);
    }
  }

  for (const tileLayerName of ['backdrop', 'solid', 'oneway', 'hazards', 'ladders']) {
    const layer = layerMap.get(tileLayerName);
    if (!layer || layer.type !== 'tilelayer') continue;
    if (layer.data.length !== expectedLen) {
      errors.push(`${fileName}: layer '${tileLayerName}' length ${layer.data.length} !== ${expectedLen}`);
    }
    for (let i = 0; i < layer.data.length; i += 1) {
      const gid = layer.data[i];
      if (!Number.isInteger(gid) || gid < 0 || gid > 32) {
        errors.push(`${fileName}: layer '${tileLayerName}' has invalid GID ${gid} at index ${i}`);
        break;
      }
    }
  }

  const solidData = layerMap.get('solid').data;
  const ladderData = layerMap.get('ladders').data;
  for (let i = 0; i < expectedLen; i += 1) {
    if (ladderData[i] !== 0 && solidData[i] !== 0) {
      const c = i % tiledMap.width;
      const r = Math.floor(i / tiledMap.width);
      errors.push(`${fileName}: ladder at tile (${c},${r}) overlaps solid tile`);
    }
  }
  const isSolidAtPx = (px, py) => {
    const tc = Math.floor(px / TILE_SIZE);
    const tr = Math.floor(py / TILE_SIZE);
    if (tc < 0 || tr < 0 || tc >= tiledMap.width || tr >= tiledMap.height) return true;
    return solidData[tr * tiledMap.width + tc] !== 0;
  };

  const objects = layerMap.get('objects').objects;
  const doorObjectsById = new Map();
  const spawnByDoorId = new Map();

  for (const obj of objects) {
    if (obj.type === 'door' || obj.type === 'sealed_gate' || obj.type === 'boss_fog_gate') {
      const doorId = getProp(obj, 'doorId');
      if (doorId) {
        if (doorObjectsById.has(doorId)) {
          errors.push(`${fileName}: duplicate doorId '${doorId}'`);
        }
        doorObjectsById.set(doorId, obj);
      }
    }
    if (obj.type === 'spawn') {
      const doorId = getProp(obj, 'doorId');
      if (doorId) spawnByDoorId.set(doorId, obj);
      if (isSolidAtPx(obj.x, obj.y)) {
        errors.push(`${fileName}: spawn '${obj.name}' at (${obj.x},${obj.y}) overlaps solid tile`);
      }
    }
    if (obj.type === 'enemy') {
      if (isSolidAtPx(obj.x, obj.y)) {
        errors.push(`${fileName}: enemy '${obj.name}' at (${obj.x},${obj.y}) overlaps solid tile`);
      }
    }
  }

  // Verify exact 1:1 doorId match with world-graph.json
  const graphDoorIds = new Set(roomDef.exits.map((e) => e.doorId));
  for (const exit of roomDef.exits) {
    if (!doorObjectsById.has(exit.doorId)) {
      errors.push(`${fileName}: missing world-graph doorId '${exit.doorId}'`);
    }
    if (!spawnByDoorId.has(exit.doorId)) {
      errors.push(`${fileName}: missing spawn for doorId '${exit.doorId}'`);
    }
  }
  for (const mapDoorId of doorObjectsById.keys()) {
    if (!graphDoorIds.has(mapDoorId)) {
      errors.push(`${fileName}: extra doorId '${mapDoorId}' not in world-graph.json`);
    }
  }

  // Verify enemy & NPC counts match world-graph.json
  const enemyObjs = objects.filter((o) => o.type === 'enemy');
  const expectedEnemies = roomDef.enemySpawns?.length ?? 0;
  if (enemyObjs.length !== expectedEnemies) {
    errors.push(`${fileName}: expected ${expectedEnemies} enemies, got ${enemyObjs.length}`);
  }

  const npcIdsInMap = new Set(objects.filter((o) => o.type === 'npc').map((o) => getProp(o, 'npcId')));
  for (const npcId of roomDef.npcSpawns ?? []) {
    if (!npcIdsInMap.has(npcId)) {
      errors.push(`${fileName}: missing NPC '${npcId}' from world-graph.json`);
    }
  }

  // Verify VS relics match astrolabe-circuit-nodes.json dropRoomId
  const expectedRelics = circuitSpec.components
    .filter((c) => c.verticalSliceObtainable && c.dropRoomId === roomId)
    .map((c) => c.id);
  const relicsInMap = new Set(objects.filter((o) => o.type === 'relic').map((o) => getProp(o, 'relicId')));
  for (const relicId of expectedRelics) {
    if (!relicsInMap.has(relicId)) {
      errors.push(`${fileName}: missing VS relic '${relicId}'`);
    }
  }

  return errors;
}

function main() {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  const activeRooms = worldGraph.rooms.filter((r) => r.verticalSliceActive);
  if (activeRooms.length !== GENERATORS.length) {
    throw new Error(`Expected ${activeRooms.length} verticalSliceActive rooms, have ${GENERATORS.length} generators`);
  }

  const allErrors = [];
  for (const [roomId, fileName, buildFn] of GENERATORS) {
    const roomDef = roomById.get(roomId);
    if (roomDef.mapFile !== fileName) {
      allErrors.push(`Room ${roomId} mapFile mismatch: world-graph has ${roomDef.mapFile}, generator has ${fileName}`);
    }
    const tiledMap = buildFn();
    const errs = validateGeneratedMap(roomId, fileName, tiledMap);
    allErrors.push(...errs);

    const outPath = path.join(OUTPUT_DIR, fileName);
    const jsonText = `${JSON.stringify(tiledMap, null, 2)}\n`;
    fs.writeFileSync(outPath, jsonText, { encoding: 'utf8' });

    const pxW = tiledMap.width * TILE_SIZE;
    const pxH = tiledMap.height * TILE_SIZE;
    const objCount = tiledMap.layers.find((l) => l.name === 'objects').objects.length;
    console.log(`[MAP OK] ${fileName.padEnd(9)} (${roomId.padEnd(22)}) ${pxW}x${pxH}px | ${objCount} objects`);
  }

  if (allErrors.length > 0) {
    for (const err of allErrors) console.error(`[MAP FAIL] ${err}`);
    process.exit(1);
  }
  console.log(`\nGenerated & verified all ${GENERATORS.length} Tiled JSON maps in public/maps/ (UTF-8, 0 BOM, LF).`);
}

main();
