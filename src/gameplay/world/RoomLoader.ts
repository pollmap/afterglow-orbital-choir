import Phaser from 'phaser';
import {
  formatInteractPrompt,
  formatTalkPrompt,
  type PromptInputDevice,
} from '../../domain/narrative/KoreanText';
import type { StoryState } from '../../domain/quests/StoryState';
import {
  getNpcAnimKey,
  getNpcTextureKey,
  GOTHIC_CONDUIT_TILES,
  GOTHIC_LADDER_TILES,
  GOTHIC_PUDDLE_TILES,
  GOTHIC_RADIATION_TILES,
  GOTHIC_SOLID_TILES,
  GOTHIC_SPRITE_ASSETS,
  GOTHIC_TILE,
  GOTHIC_TILESET_META,
  resolveZoneTilesetKey,
  WORLD_PROP_ASSETS,
} from '../vfx/GothicTileIndices';
import { applyPhaser4LightingSafe, type ParallaxLightingController } from '../vfx/ParallaxLighting';
import {
  LiftController,
  type LiftCallbacks,
  type LiftShaftSpec,
  type LiftStopId,
} from './LiftController';
import {
  ShortcutController,
  type DoorGateKind,
  type DoorGateSpec,
  type ShortcutFeedbackCallbacks,
  type ShortcutLeverSpec,
} from './ShortcutController';

export interface RoomMapAssetInfo {
  readonly roomId: string;
  readonly key: string;
  readonly file: string;
  readonly path: string;
}

export const VERTICAL_SLICE_ROOM_MAPS: readonly RoomMapAssetInfo[] = [
  { roomId: 'H01_BELLWETHER_HUB', key: 'map_H01', file: 'H01.json', path: 'maps/H01.json' },
  { roomId: 'L01_LOW_RING_GATE', key: 'map_L01', file: 'L01.json', path: 'maps/L01.json' },
  { roomId: 'L02_RING_ROAD', key: 'map_L02', file: 'L02.json', path: 'maps/L02.json' },
  { roomId: 'S01_SERVICE_TUNNEL', key: 'map_S01', file: 'S01.json', path: 'maps/S01.json' },
  { roomId: 'L03_SCANNER_VERGE', key: 'map_L03', file: 'L03.json', path: 'maps/L03.json' },
  { roomId: 'L04_GROUNDING_STATION', key: 'map_L04', file: 'L04.json', path: 'maps/L04.json' },
  { roomId: 'L05_RELAY_YARD', key: 'map_L05', file: 'L05.json', path: 'maps/L05.json' },
  { roomId: 'B01_WARDEN_ARENA', key: 'map_B01', file: 'B01.json', path: 'maps/B01.json' },
  { roomId: 'L07_RELAY_CONTROL', key: 'map_L07', file: 'L07.json', path: 'maps/L07.json' },
  { roomId: 'L08_SHORTCUT_LIFT', key: 'map_L08', file: 'L08.json', path: 'maps/L08.json' },
];

export const CAMPAIGN_ROOM_MAPS: readonly RoomMapAssetInfo[] = [
  ...VERTICAL_SLICE_ROOM_MAPS,
  { roomId: 'S02_FLOODED_SUBSTATION', key: 'map_S02', file: 'S02.json', path: 'maps/S02.json' },
  { roomId: 'S03_PLATFORM_NINE', key: 'map_S03', file: 'S03.json', path: 'maps/S03.json' },
  { roomId: 'F01_DRAIN_SHAFT', key: 'map_F01', file: 'F01.json', path: 'maps/F01.json' },
  { roomId: 'F03_PUMP_CONDUIT', key: 'map_F03', file: 'F03.json', path: 'maps/F03.json' },
  { roomId: 'G01_ORCHARD_CANOPY', key: 'map_G01', file: 'G01.json', path: 'maps/G01.json' },
  { roomId: 'A04_HIGH_VIADUCT', key: 'map_A04', file: 'A04.json', path: 'maps/A04.json' },
  { roomId: 'C01_CROWN_DOWNLINK', key: 'map_C01', file: 'C01.json', path: 'maps/C01.json' },
];

export const ROOM_MAP_BY_ID: Readonly<Record<string, RoomMapAssetInfo>> = Object.fromEntries(
  CAMPAIGN_ROOM_MAPS.map((entry) => [entry.roomId, entry]),
);

/** Resolves a room map path cleanly across root `/` and subpath hosts (e.g. GitHub Pages). */
export function resolveRoomMapUrl(mapPath: string): string {
  const clean = mapPath.replace(/^\/+/, '');
  const rawBase =
    typeof import.meta !== 'undefined' &&
    (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL;
  const base = typeof rawBase === 'string' && rawBase.length > 0 ? rawBase : './';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  if (normalizedBase === '/') {
    return `./${clean}`;
  }
  return `${normalizedBase}${clean}`;
}

/** Convenience preloader helper for BootScene to queue all 10 Vertical Slice Tiled JSON maps. */
export function preloadVerticalSliceMaps(scene: Phaser.Scene): void {
  for (const entry of VERTICAL_SLICE_ROOM_MAPS) {
    if (!scene.cache.tilemap.exists(entry.key)) {
      scene.load.tilemapTiledJSON(entry.key, resolveRoomMapUrl(entry.path));
    }
  }
}

/** Convenience preloader helper for BootScene to queue all 17 Campaign Tiled JSON maps. */
export function preloadCampaignMaps(scene: Phaser.Scene): void {
  for (const entry of CAMPAIGN_ROOM_MAPS) {
    if (!scene.cache.tilemap.exists(entry.key)) {
      scene.load.tilemapTiledJSON(entry.key, resolveRoomMapUrl(entry.path));
    }
  }
}

export interface RoomSpawnPoint {
  readonly id: string;
  readonly doorId?: string;
  readonly x: number;
  readonly y: number;
  readonly floorY: number;
}

export interface EnemySpawnDescriptor {
  readonly id: string;
  readonly enemyId: string;
  readonly spawnIndex: number;
  readonly x: number;
  readonly y: number;
  readonly patrolRadiusPx: number;
  readonly isBoss: boolean;
}

export interface LadderZone {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly centerX: number;
  readonly topY: number;
  readonly bottomY: number;
  readonly rect: Phaser.Geom.Rectangle;
}

export interface HazardTileSegment {
  readonly kind: 'puddle' | 'conduit' | 'radiation';
  readonly tileX: number;
  readonly tileY: number;
  readonly tileCount: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly rect: Phaser.Geom.Rectangle;
}

export type InteractableKind =
  | 'npc'
  | 'altar'
  | 'relay_anchor'
  | 'relic'
  | 'tablet_pickup'
  | 'weapon_pickup'
  | 'rite_pickup'
  | 'shortcut_lever'
  | 'l07_console'
  | 'sealed_gate'
  | 'door'
  | 'boss_fog_gate';

export interface InteractablePoint {
  readonly id: string;
  readonly kind: InteractableKind;
  readonly labelKo: string;
  readonly promptTextKo: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly centerX: number;
  readonly bottomY: number;
  readonly radiusPx: number;
  active: boolean;
  readonly npcId?: string;
  readonly altarKind?: 'grounding' | 'relay';
  readonly relicId?: string;
  readonly weaponId?: string;
  readonly riteId?: string;
  readonly mythName?: string;
  readonly techName?: string;
  readonly itemId?: string;
  readonly flag?: string;
  readonly leverId?: string;
  readonly unlocksFlag?: string;
  readonly consoleId?: string;
  readonly grantsAbility?: string;
  readonly door?: DoorGateSpec;
  readonly sightlineKo?: string;
  readonly visual?: Phaser.GameObjects.GameObject;
}

export interface DoorTriggerZone {
  readonly spec: DoorGateSpec;
  readonly zone: Phaser.GameObjects.Zone;
}

export interface ActorColliderOptions {
  /** Return true while the actor is pressing Down+Jump (or S) to drop through one-way platforms. */
  readonly isDroppingThrough?: () => boolean;
  /** Return true while the actor is actively climbing a ladder so one-way floors don't snag them. */
  readonly isClimbingLadder?: () => boolean;
  /** Attach collider to `L08` vertical lift deck when present (defaults to true). */
  readonly attachLift?: boolean;
}

export interface LoadRoomOptions {
  readonly tilemapKey?: string;
  readonly tilesetTextureKey?: string;
  readonly entryDoorId?: string;
  readonly enableLighting?: boolean;
  readonly renderPropVisuals?: boolean;
  readonly parallax?: ParallaxLightingController | null;
  readonly collectedRelics?: ReadonlySet<string> | readonly string[];
  readonly collectedWeapons?: ReadonlySet<string> | readonly string[];
  readonly collectedRites?: ReadonlySet<string> | readonly string[];
  readonly liftCallbacks?: LiftCallbacks;
  readonly shortcutCallbacks?: ShortcutFeedbackCallbacks;
  readonly inputDevice?: PromptInputDevice;
  readonly interactKey?: string;
}

export type RoomTilemapLayer = Phaser.Tilemaps.TilemapLayer | Phaser.Tilemaps.TilemapGPULayer;

export interface LoadedRoom {
  readonly roomId: string;
  readonly displayNameKo: string;
  readonly zone: string;
  readonly role: string;
  readonly bossId?: string;
  readonly indoor: boolean;
  readonly tileSize: number;
  readonly widthInPixels: number;
  readonly heightInPixels: number;

  readonly map: Phaser.Tilemaps.Tilemap;
  readonly tileset: Phaser.Tilemaps.Tileset;
  readonly backdropLayer: RoomTilemapLayer | null;
  readonly solidLayer: RoomTilemapLayer;
  readonly onewayLayer: RoomTilemapLayer | null;
  readonly hazardsLayer: RoomTilemapLayer | null;
  readonly laddersLayer: RoomTilemapLayer | null;

  readonly spawns: ReadonlyMap<string, RoomSpawnPoint>;
  readonly defaultSpawn: RoomSpawnPoint;
  readonly doors: readonly DoorGateSpec[];
  readonly doorTriggers: readonly DoorTriggerZone[];
  readonly shortcutLevers: readonly ShortcutLeverSpec[];
  readonly interactables: InteractablePoint[];
  readonly enemies: readonly EnemySpawnDescriptor[];
  readonly ladderZones: readonly LadderZone[];
  readonly ladderRects: readonly Phaser.Geom.Rectangle[];
  readonly puddleZones: readonly HazardTileSegment[];
  readonly conduitRails: readonly HazardTileSegment[];
  readonly conduitRailRects: readonly Phaser.Geom.Rectangle[];
  readonly radiationZones: readonly HazardTileSegment[];
  readonly torchPositions: readonly { readonly x: number; readonly y: number }[];

  readonly liftShaft: LiftShaftSpec | null;
  readonly liftController: LiftController | null;
  readonly shortcutController: ShortcutController;

  getSpawnPoint(fromDoorId?: string): RoomSpawnPoint;
  attachActorColliders(
    actor: Phaser.Types.Physics.Arcade.GameObjectWithDynamicBody,
    options?: ActorColliderOptions,
  ): Phaser.Physics.Arcade.Collider[];
  findOverlappingLadder(x: number, y: number, halfWidth?: number, halfHeight?: number): LadderZone | null;
  findNearestInteractable(x: number, y: number, maxRangePx?: number): InteractablePoint | null;
  consumeInteractable(id: string): void;
  destroy(): void;
}

type TiledRawProperty = { name: string; type?: string; value: string | number | boolean };
type TiledPropMap = Record<string, string | number | boolean | undefined>;

function parseTiledProperties(obj: Phaser.Types.Tilemaps.TiledObject | { properties?: unknown }): TiledPropMap {
  const out: TiledPropMap = {};
  const raw = obj.properties;
  if (Array.isArray(raw)) {
    for (const item of raw as TiledRawProperty[]) {
      if (item && typeof item.name === 'string') {
        out[item.name] = item.value;
      }
    }
  } else if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
        out[k] = v;
      }
    }
  }
  return out;
}

function asStr(v: string | number | boolean | undefined, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

function asOptStr(v: string | number | boolean | undefined): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}

function asNum(v: string | number | boolean | undefined, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function asBool(v: string | number | boolean | undefined, fallback = false): boolean {
  return typeof v === 'boolean' ? v : fallback;
}

function resolveTilemapKey(scene: Phaser.Scene, roomId: string, explicitKey?: string): string {
  const candidates: string[] = [];
  if (explicitKey) candidates.push(explicitKey);
  const canonical = ROOM_MAP_BY_ID[roomId];
  if (canonical) {
    candidates.push(canonical.key);
    candidates.push(canonical.file.replace(/\.json$/i, ''));
  }
  candidates.push(roomId);

  for (const key of candidates) {
    if (scene.cache.tilemap.exists(key)) return key;
  }
  throw new Error(
    `RoomLoader: tilemap JSON not found in Phaser cache for room '${roomId}' (tried: ${candidates.join(', ')})`,
  );
}

function hasRelic(collected: ReadonlySet<string> | readonly string[] | undefined, relicId: string): boolean {
  if (!collected) return false;
  if (Array.isArray(collected)) return collected.includes(relicId);
  return (collected as ReadonlySet<string>).has(relicId);
}

function extractLadderZones(laddersLayer: RoomTilemapLayer | null, tileSize: number): LadderZone[] {
  if (!laddersLayer) return [];
  const ladderGids = new Set<number>(GOTHIC_LADDER_TILES);
  const w = laddersLayer.layer.width;
  const h = laddersLayer.layer.height;
  const zones: LadderZone[] = [];

  for (let col = 0; col < w; col += 1) {
    let runStart = -1;
    for (let row = 0; row <= h; row += 1) {
      const tile = row < h ? laddersLayer.getTileAt(col, row) : null;
      const isLadder = tile !== null && ladderGids.has(tile.index);
      if (isLadder && runStart === -1) {
        runStart = row;
      } else if (!isLadder && runStart !== -1) {
        const x = col * tileSize;
        const y = runStart * tileSize;
        const height = (row - runStart) * tileSize;
        zones.push({
          x,
          y,
          width: tileSize,
          height,
          centerX: x + tileSize * 0.5,
          topY: y,
          bottomY: y + height,
          rect: new Phaser.Geom.Rectangle(x, y, tileSize, height),
        });
        runStart = -1;
      }
    }
  }
  return zones;
}

function extractHorizontalHazardSegments(
  layer: RoomTilemapLayer | null,
  gids: readonly number[],
  kind: 'puddle' | 'conduit' | 'radiation',
  tileSize: number,
): HazardTileSegment[] {
  if (!layer) return [];
  const gidSet = new Set<number>(gids);
  const w = layer.layer.width;
  const h = layer.layer.height;
  const segments: HazardTileSegment[] = [];

  for (let row = 0; row < h; row += 1) {
    let runStart = -1;
    for (let col = 0; col <= w; col += 1) {
      const tile = col < w ? layer.getTileAt(col, row) : null;
      const match = tile !== null && gidSet.has(tile.index);
      if (match && runStart === -1) {
        runStart = col;
      } else if (!match && runStart !== -1) {
        const tileCount = col - runStart;
        const x = runStart * tileSize;
        const width = tileCount * tileSize;
        // Extend vertical hitbox above floor-embedded conduits/radiation grates so standing players overlap reliably
        let y = row * tileSize;
        let height = tileSize;
        if (kind === 'puddle') {
          y = row * tileSize + 8;
          height = tileSize - 6;
        } else if (kind === 'conduit') {
          y = row * tileSize - 24;
          height = tileSize + 24;
        } else if (kind === 'radiation') {
          y = row * tileSize - 36;
          height = tileSize + 36;
        }
        segments.push({
          kind,
          tileX: runStart,
          tileY: row,
          tileCount,
          x,
          y,
          width,
          height,
          rect: new Phaser.Geom.Rectangle(x, y, width, height),
        });
        runStart = -1;
      }
    }
  }
  return segments;
}

function createInteractablePropVisual(
  scene: Phaser.Scene,
  item: InteractablePoint,
  enableLighting: boolean,
): Phaser.GameObjects.GameObject | undefined {
  let visual: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite | undefined;

  if (item.kind === 'altar') {
    if (scene.textures.exists(GOTHIC_SPRITE_ASSETS.altarBrazier.key)) {
      visual = scene.add
        .image(item.centerX, item.bottomY, GOTHIC_SPRITE_ASSETS.altarBrazier.key)
        .setOrigin(0.5, 1)
        .setDepth(5);
    }
  } else if (item.kind === 'relay_anchor') {
    if (scene.textures.exists(GOTHIC_SPRITE_ASSETS.relayAnchor.key)) {
      visual = scene.add
        .image(item.centerX, item.bottomY, GOTHIC_SPRITE_ASSETS.relayAnchor.key)
        .setOrigin(0.5, 1)
        .setDepth(5);
    }
  } else if (item.kind === 'relic') {
    if (scene.textures.exists(WORLD_PROP_ASSETS.relic.key)) {
      visual = scene.add
        .image(item.centerX, item.bottomY, WORLD_PROP_ASSETS.relic.key)
        .setOrigin(0.5, 1)
        .setDepth(7);
    }
  } else if (item.kind === 'tablet_pickup') {
    if (scene.textures.exists(WORLD_PROP_ASSETS.tablet.key)) {
      visual = scene.add
        .image(item.centerX, item.bottomY, WORLD_PROP_ASSETS.tablet.key)
        .setOrigin(0.5, 1)
        .setDepth(7);
    }
  } else if (item.kind === 'l07_console') {
    if (scene.textures.exists(WORLD_PROP_ASSETS.l07Console.key)) {
      visual = scene.add
        .image(item.centerX, item.bottomY, WORLD_PROP_ASSETS.l07Console.key)
        .setOrigin(0.5, 1)
        .setDepth(5);
    }
  } else if (item.kind === 'weapon_pickup') {
    if (scene.textures.exists(WORLD_PROP_ASSETS.weaponPickup.key)) {
      visual = scene.add
        .image(item.centerX, item.bottomY, WORLD_PROP_ASSETS.weaponPickup.key)
        .setOrigin(0.5, 1)
        .setDepth(7);
    }
  } else if (item.kind === 'rite_pickup') {
    if (scene.textures.exists(WORLD_PROP_ASSETS.ritePickup.key)) {
      visual = scene.add
        .image(item.centerX, item.bottomY, WORLD_PROP_ASSETS.ritePickup.key)
        .setOrigin(0.5, 1)
        .setDepth(7);
    }
  } else if (item.kind === 'npc' && item.npcId) {
    const texKey = getNpcTextureKey(item.npcId);
    if (scene.textures.exists(texKey)) {
      const sprite = scene.add
        .sprite(item.centerX, item.bottomY, texKey, 0)
        .setOrigin(0.5, 1)
        .setDepth(7);
      const animKey = getNpcAnimKey(item.npcId);
      if (scene.anims.exists(animKey)) {
        sprite.play(animKey);
      }
      visual = sprite;
    }
  }

  if (visual && enableLighting) {
    applyPhaser4LightingSafe(scene, visual, true);
  }
  return visual;
}

function inferLiftInitialStop(entryDoorId: string | undefined, defaultStop: LiftStopId): LiftStopId {
  if (entryDoorId === 'top_control') return 'top';
  if (entryDoorId === 'station_mid_stop') return 'mid';
  if (entryDoorId === 'hub_exit') return 'bottom';
  return defaultStop;
}

/**
 * Loads any Campaign or Vertical Slice Tiled Orthogonal JSON room into a Phaser 4.3 Scene,
 * wiring biome-matched tilesets, layers, lighting, Arcade Physics solid/one-way collision,
 * sprite-backed interactables, hazard segments, shortcuts, and L08 vertical lift controller cleanly.
 */
export function loadRoom(
  scene: Phaser.Scene,
  roomId: string,
  storyState: StoryState,
  options: LoadRoomOptions = {},
): LoadedRoom {
  const mapKey = resolveTilemapKey(scene, roomId, options.tilemapKey);
  const map = scene.make.tilemap({ key: mapKey });

  const mapProps = parseTiledProperties(map as unknown as { properties?: unknown });
  const displayNameKo = asStr(mapProps.displayNameKo, roomId);
  const zone = asStr(mapProps.zone, 'OUTER_CAUSEWAY');
  const tilesetZone = asStr(mapProps.tilesetZone, zone);
  const role = asStr(mapProps.role, 'traversal');
  const mapBossId = asOptStr(mapProps.bossId);
  const indoor = asBool(mapProps.indoor, false);

  const preferredBiomeKey = resolveZoneTilesetKey(tilesetZone);
  const tilesetKey =
    options.tilesetTextureKey ??
    (scene.textures.exists(preferredBiomeKey) ? preferredBiomeKey : GOTHIC_TILESET_META.textureKey);
  const tiledTilesetName = map.tilesets[0]?.name ?? GOTHIC_TILESET_META.name;
  const tileset = map.addTilesetImage(tiledTilesetName, tilesetKey);
  if (!tileset) {
    map.destroy();
    throw new Error(
      `RoomLoader: failed to bind tileset '${tiledTilesetName}' with texture key '${tilesetKey}'`,
    );
  }
  const tileSize = map.tileWidth || GOTHIC_TILESET_META.tileWidth;
  const widthInPixels = map.widthInPixels;
  const heightInPixels = map.heightInPixels;

  // 1. Create standard Tiled tile layers (CPU TilemapLayer for Phaser 4 Lights2D + dynamic tile swaps)
  const backdropLayer = map.createLayer('backdrop', tileset, 0, 0, false);
  const solidLayer = map.createLayer('solid', tileset, 0, 0, false);
  const onewayLayer = map.createLayer('oneway', tileset, 0, 0, false);
  const hazardsLayer = map.createLayer('hazards', tileset, 0, 0, false);
  const laddersLayer = map.createLayer('ladders', tileset, 0, 0, false);

  if (!solidLayer) {
    map.destroy();
    throw new Error(`RoomLoader: required 'solid' tilelayer missing in map '${mapKey}'`);
  }

  backdropLayer?.setDepth(-20);
  solidLayer.setDepth(0);
  onewayLayer?.setDepth(1);
  hazardsLayer?.setDepth(2);
  laddersLayer?.setDepth(3);

  const enableLighting = options.enableLighting !== false;
  if (enableLighting) {
    applyPhaser4LightingSafe(scene, backdropLayer, true);
    applyPhaser4LightingSafe(scene, solidLayer, true);
    applyPhaser4LightingSafe(scene, onewayLayer, true);
    applyPhaser4LightingSafe(scene, hazardsLayer, true);
    applyPhaser4LightingSafe(scene, laddersLayer, true);
  }

  // 2. Configure Arcade Physics tile collisions
  solidLayer.setCollision([...GOTHIC_SOLID_TILES]);
  solidLayer.setCollisionByExclusion([-1, 0]);

  if (onewayLayer) {
    onewayLayer.forEachTile((tile) => {
      if (tile.index > 0) {
        tile.setCollision(false, false, true, false);
      }
    });
  }

  // 3. Configure camera & world physics bounds
  scene.physics.world.setBounds(0, 0, widthInPixels, heightInPixels);
  scene.cameras.main.setBounds(0, 0, widthInPixels, heightInPixels);

  // 4. Extract climbable ladders, hazards (puddles / conduit rails / radiation grates), and torches
  const ladderZones = extractLadderZones(laddersLayer, tileSize);
  const puddleZones = extractHorizontalHazardSegments(hazardsLayer, GOTHIC_PUDDLE_TILES, 'puddle', tileSize);
  const conduitFromHazards = extractHorizontalHazardSegments(hazardsLayer, GOTHIC_CONDUIT_TILES, 'conduit', tileSize);
  const conduitRails =
    conduitFromHazards.length > 0
      ? conduitFromHazards
      : extractHorizontalHazardSegments(solidLayer, GOTHIC_CONDUIT_TILES, 'conduit', tileSize);
  const radFromHazards = extractHorizontalHazardSegments(hazardsLayer, GOTHIC_RADIATION_TILES, 'radiation', tileSize);
  const radiationZones =
    radFromHazards.length > 0
      ? radFromHazards
      : extractHorizontalHazardSegments(solidLayer, GOTHIC_RADIATION_TILES, 'radiation', tileSize);

  const torchPositions: Array<{ x: number; y: number }> = [];
  if (backdropLayer) {
    backdropLayer.forEachTile((tile) => {
      if (tile.index === GOTHIC_TILE.TORCH_BRACKET) {
        torchPositions.push({
          x: tile.getCenterX(),
          y: tile.pixelY + 10,
        });
      }
    });
  }

  // 5. Parse Tiled `objects` layer
  const spawns = new Map<string, RoomSpawnPoint>();
  const doors: DoorGateSpec[] = [];
  const doorTriggers: DoorTriggerZone[] = [];
  const shortcutLevers: ShortcutLeverSpec[] = [];
  const interactables: InteractablePoint[] = [];
  const enemies: EnemySpawnDescriptor[] = [];
  let liftShaft: LiftShaftSpec | null = null;

  const objectLayer = map.getObjectLayer('objects');
  const rawObjects = objectLayer?.objects ?? [];
  const managedProps: Phaser.GameObjects.GameObject[] = [];
  const renderProps = options.renderPropVisuals !== false;
  const promptDevice: PromptInputDevice = options.inputDevice ?? 'kbm';
  const promptKey = options.interactKey ?? 'E';

  for (const raw of rawObjects) {
    const props = parseTiledProperties(raw);
    const objType = raw.type || '';
    const x = raw.x ?? 0;
    const y = raw.y ?? 0;
    const width = raw.width ?? 0;
    const height = raw.height ?? 0;
    const centerX = x + width * 0.5;
    const bottomY = y + height;

    switch (objType) {
      case 'spawn': {
        const spawnId = asStr(props.spawnId, raw.name || 'default');
        const doorId = asOptStr(props.doorId);
        const floorY = asNum(props.floorY, y + 36);
        const pt: RoomSpawnPoint = { id: spawnId, doorId, x, y, floorY };
        spawns.set(spawnId, pt);
        if (doorId) spawns.set(doorId, pt);
        break;
      }

      case 'enemy': {
        enemies.push({
          id: raw.name || `enemy_${enemies.length}`,
          enemyId: asStr(props.enemyId, 'causeway_watcher'),
          spawnIndex: asNum(props.spawnIndex, enemies.length),
          x,
          y,
          patrolRadiusPx: asNum(props.patrolRadiusPx, 120),
          isBoss: asBool(props.isBoss, false),
        });
        break;
      }

      case 'door':
      case 'sealed_gate':
      case 'boss_fog_gate': {
        const doorId = asOptStr(props.doorId);
        const id = doorId ?? (raw.name || `${objType}_${doors.length}`);
        const labelKo = asStr(props.labelKo, asStr(props.targetDisplayNameKo, id));
        const doorSpec: DoorGateSpec = {
          id,
          doorId,
          objectType: objType,
          targetRoomId: asStr(props.targetRoomId, ''),
          targetDoorId: asOptStr(props.targetDoorId),
          targetDisplayNameKo: asStr(props.targetDisplayNameKo, labelKo),
          kind: asStr(props.kind, objType === 'sealed_gate' ? 'sealed_preview' : 'open') as DoorGateKind,
          graphKind: asOptStr(props.graphKind),
          unlockedByFlag: asOptStr(props.unlockedByFlag),
          unlocksFlag: asOptStr(props.unlocksFlag),
          requiredFlag: asOptStr(props.requiredFlag),
          requiredAbility: asOptStr(props.requiredAbility),
          bossId: asOptStr(props.bossId),
          sealsDuringBossFight: asBool(props.sealsDuringBossFight, false),
          sightlineKo: asOptStr(props.sightlineKo),
          labelKo,
          x,
          y,
          width: Math.max(32, width),
          height: Math.max(64, height),
          centerX,
          bottomY,
        };
        doors.push(doorSpec);

        // Static Arcade Physics trigger Zone for overlap checks
        const triggerZone = scene.add.zone(centerX, y + doorSpec.height * 0.5, doorSpec.width, doorSpec.height);
        scene.physics.add.existing(triggerZone, true);
        doorTriggers.push({ spec: doorSpec, zone: triggerZone });

        interactables.push({
          id: `door:${doorSpec.id}`,
          kind: objType,
          labelKo: doorSpec.labelKo,
          promptTextKo: formatInteractPrompt(
            objType === 'sealed_gate' ? `${doorSpec.labelKo} 살펴보기` : doorSpec.labelKo,
            promptDevice,
            promptKey,
          ),
          x: doorSpec.x,
          y: doorSpec.y,
          width: doorSpec.width,
          height: doorSpec.height,
          centerX: doorSpec.centerX,
          bottomY: doorSpec.bottomY,
          radiusPx: Math.max(58, doorSpec.width * 0.75),
          active: true,
          door: doorSpec,
          sightlineKo: doorSpec.sightlineKo,
        });
        break;
      }

      case 'npc': {
        const npcId = asStr(props.npcId, raw.name);
        const labelKo = asStr(props.labelKo, npcId);
        const item: InteractablePoint = {
          id: `npc:${npcId}`,
          kind: 'npc',
          labelKo,
          promptTextKo: formatTalkPrompt(labelKo, promptDevice, promptKey),
          x,
          y,
          width,
          height,
          centerX,
          bottomY,
          radiusPx: 76,
          active: true,
          npcId,
        };
        if (renderProps) {
          const vis = createInteractablePropVisual(scene, item, enableLighting);
          if (vis) {
            (item as { visual?: Phaser.GameObjects.GameObject }).visual = vis;
            managedProps.push(vis);
          }
        }
        interactables.push(item);
        break;
      }

      case 'altar':
      case 'relay_anchor': {
        const altarKind: 'grounding' | 'relay' = objType === 'relay_anchor' ? 'relay' : 'grounding';
        const labelKo = asStr(props.labelKo, altarKind === 'relay' ? '비상 중계 앵커' : '접지 제단');
        const item: InteractablePoint = {
          id: `${objType}:${raw.name || roomId}`,
          kind: objType,
          labelKo,
          promptTextKo: formatInteractPrompt(
            altarKind === 'relay' ? `${labelKo} 휴식` : `${labelKo} 정비·휴식`,
            promptDevice,
            promptKey,
          ),
          x,
          y,
          width,
          height,
          centerX,
          bottomY,
          radiusPx: 82,
          active: true,
          altarKind,
        };
        if (renderProps) {
          const vis = createInteractablePropVisual(scene, item, enableLighting);
          if (vis) {
            (item as { visual?: Phaser.GameObjects.GameObject }).visual = vis;
            managedProps.push(vis);
          }
        }
        interactables.push(item);
        break;
      }

      case 'relic': {
        const relicId = asStr(props.relicId, raw.name);
        const alreadyCollected = hasRelic(options.collectedRelics, relicId);
        const mythName = asStr(props.mythName, relicId);
        const techName = asStr(props.techName, mythName);
        const labelKo = asStr(props.labelKo, `성좌의 부품: ${mythName}`);
        const item: InteractablePoint = {
          id: `relic:${relicId}`,
          kind: 'relic',
          labelKo,
          promptTextKo: formatInteractPrompt(`${labelKo} 회수`, promptDevice, promptKey),
          x,
          y,
          width,
          height,
          centerX,
          bottomY,
          radiusPx: 64,
          active: !alreadyCollected,
          relicId,
          mythName,
          techName,
        };
        if (renderProps && item.active) {
          const vis = createInteractablePropVisual(scene, item, enableLighting);
          if (vis) {
            (item as { visual?: Phaser.GameObjects.GameObject }).visual = vis;
            managedProps.push(vis);
          }
        }
        interactables.push(item);
        break;
      }

      case 'weapon_pickup': {
        const weaponId = asStr(props.weaponId, asStr(props.itemId, raw.name));
        const alreadyCollected = hasRelic(options.collectedWeapons, weaponId);
        const mythName = asStr(props.mythName, weaponId);
        const techName = asStr(props.techName, mythName);
        const labelKo = asStr(props.labelKo, `무기: ${mythName}`);
        const item: InteractablePoint = {
          id: `weapon:${weaponId}`,
          kind: 'weapon_pickup',
          labelKo,
          promptTextKo: formatInteractPrompt(`${labelKo} 획득`, promptDevice, promptKey),
          x,
          y,
          width,
          height,
          centerX,
          bottomY,
          radiusPx: 66,
          active: !alreadyCollected,
          weaponId,
          itemId: weaponId,
          mythName,
          techName,
        };
        if (renderProps && item.active) {
          const vis = createInteractablePropVisual(scene, item, enableLighting);
          if (vis) {
            (item as { visual?: Phaser.GameObjects.GameObject }).visual = vis;
            managedProps.push(vis);
          }
        }
        interactables.push(item);
        break;
      }

      case 'rite_pickup': {
        const riteId = asStr(props.riteId, asStr(props.itemId, raw.name));
        const alreadyCollected = hasRelic(options.collectedRites, riteId);
        const mythName = asStr(props.mythName, riteId);
        const techName = asStr(props.techName, mythName);
        const labelKo = asStr(props.labelKo, `성술: ${mythName}`);
        const item: InteractablePoint = {
          id: `rite:${riteId}`,
          kind: 'rite_pickup',
          labelKo,
          promptTextKo: formatInteractPrompt(`${labelKo} 습득`, promptDevice, promptKey),
          x,
          y,
          width,
          height,
          centerX,
          bottomY,
          radiusPx: 66,
          active: !alreadyCollected,
          riteId,
          itemId: riteId,
          mythName,
          techName,
        };
        if (renderProps && item.active) {
          const vis = createInteractablePropVisual(scene, item, enableLighting);
          if (vis) {
            (item as { visual?: Phaser.GameObjects.GameObject }).visual = vis;
            managedProps.push(vis);
          }
        }
        interactables.push(item);
        break;
      }

      case 'tablet_pickup': {
        const flag = asStr(props.flag, 'flag_s01_tablet_found');
        const alreadyFound = storyState.flags.flag_s01_tablet_found;
        const labelKo = asStr(props.labelKo, '금지된 모래 석판');
        const item: InteractablePoint = {
          id: `tablet:${raw.name || 's01_forbidden_tablet'}`,
          kind: 'tablet_pickup',
          labelKo,
          promptTextKo: formatInteractPrompt(`${labelKo} 회수`, promptDevice, promptKey),
          x,
          y,
          width,
          height,
          centerX,
          bottomY,
          radiusPx: 68,
          active: !alreadyFound,
          itemId: asStr(props.itemId, 'forbidden_sand_tablet'),
          flag,
        };
        if (renderProps && item.active) {
          const vis = createInteractablePropVisual(scene, item, enableLighting);
          if (vis) {
            (item as { visual?: Phaser.GameObjects.GameObject }).visual = vis;
            managedProps.push(vis);
          }
        }
        interactables.push(item);
        break;
      }

      case 'shortcut_lever': {
        const leverId = asStr(props.leverId, raw.name);
        const unlocksFlag = asStr(props.unlocksFlag, 'flag_z1_lift_unlocked');
        const labelKo = asStr(props.labelKo, '지름길 레버');
        const leverSpec: ShortcutLeverSpec = {
          id: `lever:${leverId}`,
          leverId,
          unlocksFlag,
          labelKo,
          x,
          y,
          width,
          height,
          centerX,
          bottomY,
        };
        shortcutLevers.push(leverSpec);
        interactables.push({
          id: leverSpec.id,
          kind: 'shortcut_lever',
          labelKo,
          promptTextKo: formatInteractPrompt(`${labelKo} 당기기`, promptDevice, promptKey),
          x,
          y,
          width,
          height,
          centerX,
          bottomY,
          radiusPx: 72,
          active: true,
          leverId,
          unlocksFlag,
        });
        break;
      }

      case 'l07_console': {
        const consoleId = asStr(props.consoleId, 'l07_relay_console');
        const labelKo = asStr(props.labelKo, '성문 내실 제단');
        const item: InteractablePoint = {
          id: `console:${consoleId}`,
          kind: 'l07_console',
          labelKo,
          promptTextKo: formatInteractPrompt(`${labelKo} 복호화`, promptDevice, promptKey),
          x,
          y,
          width,
          height,
          centerX,
          bottomY,
          radiusPx: 86,
          active: true,
          consoleId,
          grantsAbility: asOptStr(props.grantsAbility),
          flag: asOptStr(props.grantsFlag),
        };
        if (renderProps) {
          const vis = createInteractablePropVisual(scene, item, enableLighting);
          if (vis) {
            (item as { visual?: Phaser.GameObjects.GameObject }).visual = vis;
            managedProps.push(vis);
          }
        }
        interactables.push(item);
        break;
      }

      case 'lift_shaft': {
        const topY = asNum(props.topY, y);
        const bottomStopY = asNum(props.bottomY, y + height);
        const midY = asNum(props.midY, Math.round((topY + bottomStopY) * 0.5));
        const defStopRaw = asStr(props.defaultStop, 'top');
        const defaultStop: LiftStopId =
          defStopRaw === 'mid' || defStopRaw === 'bottom' ? defStopRaw : 'top';
        liftShaft = {
          liftId: asStr(props.liftId, raw.name || 'z1_cargo_lift'),
          x,
          y,
          width,
          height,
          centerX,
          cageWidth: asNum(props.cageWidth, Math.max(128, width - 8)),
          cageHeight: asNum(props.cageHeight, 24),
          speedPxPerSec: asNum(props.speedPxPerSec, 280),
          stops: {
            top: { y: topY, labelKo: asStr(props.topLabelKo, '상층 L07') },
            mid: { y: midY, labelKo: asStr(props.midLabelKo, '중층 L04') },
            bottom: { y: bottomStopY, labelKo: asStr(props.bottomLabelKo, '하층 H01') },
          },
          unlocksFlag: asStr(props.unlocksFlag, 'flag_z1_lift_unlocked'),
          defaultStop,
        };
        break;
      }

      default:
        break;
    }
  }

  const fallbackSpawn: RoomSpawnPoint = {
    id: 'default',
    x: Math.min(220, widthInPixels * 0.5),
    y: heightInPixels - 160,
    floorY: heightInPixels - 128,
  };
  const defaultSpawn = spawns.get('default') ?? [...spawns.values()][0] ?? fallbackSpawn;

  // 6. Wire ParallaxLightingController room dimensions & Lights2D torches/relays if supplied
  if (options.parallax) {
    options.parallax.configureRoom(widthInPixels, heightInPixels, indoor);
    options.parallax.clearRoomLights();
    for (const torch of torchPositions) {
      options.parallax.addTorchLight(torch.x, torch.y);
    }
    for (const item of interactables) {
      if (item.kind === 'relay_anchor' || item.kind === 'l07_console') {
        options.parallax.addCyanRelayLight(item.centerX, item.bottomY - 52, 210);
      }
    }
  }

  // 7. Instantiate room controllers (ShortcutController + optional L08 LiftController)
  const shortcutController = new ShortcutController(scene, doors, shortcutLevers, options.shortcutCallbacks);
  shortcutController.update(0, 16, storyState);

  const liftController = liftShaft
    ? new LiftController(scene, liftShaft, {
        initialStop: inferLiftInitialStop(options.entryDoorId, liftShaft.defaultStop),
        alreadyUnlocked: storyState.flags.flag_z1_lift_unlocked,
        callbacks: options.liftCallbacks,
      })
    : null;

  const trackedColliders: Phaser.Physics.Arcade.Collider[] = [];
  let destroyed = false;

  const loaded: LoadedRoom = {
    roomId,
    displayNameKo,
    zone,
    role,
    bossId: mapBossId ?? enemies.find((e) => e.isBoss)?.enemyId,
    indoor,
    tileSize,
    widthInPixels,
    heightInPixels,
    map,
    tileset,
    backdropLayer,
    solidLayer,
    onewayLayer,
    hazardsLayer,
    laddersLayer,
    spawns,
    defaultSpawn,
    doors,
    doorTriggers,
    shortcutLevers,
    interactables,
    enemies,
    ladderZones,
    ladderRects: ladderZones.map((z) => z.rect),
    puddleZones,
    conduitRails,
    conduitRailRects: conduitRails.map((c) => c.rect),
    radiationZones,
    torchPositions,
    liftShaft,
    liftController,
    shortcutController,

    getSpawnPoint(fromDoorId?: string): RoomSpawnPoint {
      if (fromDoorId && spawns.has(fromDoorId)) {
        return spawns.get(fromDoorId)!;
      }
      return defaultSpawn;
    },

    attachActorColliders(
      actor: Phaser.Types.Physics.Arcade.GameObjectWithDynamicBody,
      colliderOptions: ActorColliderOptions = {},
    ): Phaser.Physics.Arcade.Collider[] {
      const created: Phaser.Physics.Arcade.Collider[] = [];

      const solidCol = scene.physics.add.collider(actor, solidLayer);
      trackedColliders.push(solidCol);
      created.push(solidCol);

      if (onewayLayer) {
        const onewayCol = scene.physics.add.collider(
          actor,
          onewayLayer,
          undefined,
          (obj, tileObj) => {
            if (colliderOptions.isDroppingThrough?.()) return false;
            if (colliderOptions.isClimbingLadder?.()) return false;
            const body = (obj as Phaser.Types.Physics.Arcade.GameObjectWithDynamicBody).body;
            const tile = tileObj as unknown as Phaser.Tilemaps.Tile;
            if (!body || !tile || tile.index <= 0) return false;
            // Allow jumping upward freely through one-way iron grates
            if (body.velocity.y < 0) return false;
            // Only land on top face if actor's previous feet were at or above the catwalk surface
            const prevBottom = body.prev.y + body.height;
            return prevBottom <= tile.pixelY + 12;
          },
        );
        trackedColliders.push(onewayCol);
        created.push(onewayCol);
      }

      if (liftController && colliderOptions.attachLift !== false) {
        const liftCol = liftController.attachRider(actor, () => {
          if (colliderOptions.isDroppingThrough?.()) return false;
          const body = actor.body;
          return body.velocity.y >= -10;
        });
        created.push(liftCol);
      }

      return created;
    },

    findOverlappingLadder(x: number, y: number, halfWidth = 14, halfHeight = 28): LadderZone | null {
      const probe = new Phaser.Geom.Rectangle(x - halfWidth, y - halfHeight, halfWidth * 2, halfHeight * 2);
      for (const ladder of ladderZones) {
        if (Phaser.Geom.Intersects.RectangleToRectangle(probe, ladder.rect)) {
          return ladder;
        }
      }
      return null;
    },

    findNearestInteractable(x: number, y: number, maxRangePx = 92): InteractablePoint | null {
      let best: InteractablePoint | null = null;
      let bestDist = Number.POSITIVE_INFINITY;
      for (const item of interactables) {
        if (!item.active) continue;
        const limit = Math.min(maxRangePx, item.radiusPx);
        const dx = x - item.centerX;
        const dy = y - (item.bottomY - Math.min(item.height * 0.5, 36));
        const dist = Math.hypot(dx, dy);
        if (dist <= limit && dist < bestDist) {
          bestDist = dist;
          best = item;
        }
      }
      return best;
    },

    consumeInteractable(id: string): void {
      const target = interactables.find(
        (item) =>
          item.id === id ||
          item.relicId === id ||
          item.weaponId === id ||
          item.riteId === id ||
          item.itemId === id,
      );
      if (!target) return;
      target.active = false;
      if (target.visual) {
        target.visual.destroy();
      }
    },

    destroy(): void {
      if (destroyed) return;
      destroyed = true;

      for (const collider of trackedColliders) {
        collider.destroy();
      }
      trackedColliders.length = 0;

      liftController?.destroy();
      shortcutController.destroy();

      for (const dt of doorTriggers) {
        dt.zone.destroy();
      }

      for (const prop of managedProps) {
        if (prop && prop.scene) {
          prop.destroy();
        }
      }
      managedProps.length = 0;

      backdropLayer?.destroy();
      solidLayer.destroy();
      onewayLayer?.destroy();
      hazardsLayer?.destroy();
      laddersLayer?.destroy();
      map.destroy();
    },
  };

  return loaded;
}
