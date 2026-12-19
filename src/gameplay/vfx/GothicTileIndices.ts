/**
 * AFTERGLOW: ORBITAL CHOIR V4.0 — GILDED ENCLOSURE
 * Canonical 1-based Tiled GID constants for `public/assets/tilesets/gothic_stone_32.png`
 * (8 columns x 4 rows = 32 tiles, 32x32 px each, total 256x128 px)
 * and matching tangent-space normal map `public/assets/tilesets/gothic_stone_32_n.png`.
 */

export const GOTHIC_TILESET_META = {
  name: 'gothic_stone_32',
  textureKey: 'gothic_stone_32',
  imagePath: 'assets/tilesets/gothic_stone_32.png',
  normalMapPath: 'assets/tilesets/gothic_stone_32_n.png',
  tileWidth: 32,
  tileHeight: 32,
  columns: 8,
  rows: 4,
  tileCount: 32,
  imageWidth: 256,
  imageHeight: 128,
  firstgid: 1,
} as const;

/**
 * 1-based Tiled Global Tile IDs (GIDs) for `gothic_stone_32.png`.
 * Index 0 represents an empty Tiled cell.
 */
export const GOTHIC_TILE = {
  EMPTY: 0,

  // Row 0 (GIDs 1..8) — Primary structural & interactive gothic tiles
  /** 1: Solid weathered ashlar stone block (collidable) */
  SOLID_ASHLAR: 1,
  /** 2: Stone top ledge with moss & chiselled bevel (collidable) */
  STONE_TOP_LEDGE: 2,
  /** 3: Dark brick wall backdrop (non-collidable background) */
  DARK_BRICK_WALL: 3,
  /** 4: Gothic pointed arch stone trim (decorative / overhead cover) */
  GOTHIC_POINTED_ARCH: 4,
  /** 5: Iron grate / one-way catwalk platform */
  IRON_GRATE_CATWALK: 5,
  /** 6: Stained glass lancet window (amber/gold glow) */
  STAINED_GLASS_LANCET: 6,
  /** 7: Cracked stone pillar shaft */
  CRACKED_STONE_PILLAR: 7,
  /** 8: Brass floor conduit rail (glowable for Auriel Phase 2 rail surge) */
  BRASS_CONDUIT_RAIL: 8,

  // Row 1 (GIDs 9..16) — Hazards, interactables, and cathedral fixtures
  /** 9: Puddle water surface (electrifiable during SkyAlert gaze/pruning) */
  PUDDLE_WATER: 9,
  /** 10: Iron ladder rung (climbable) */
  IRON_LADDER: 10,
  /** 11: Weathered stone slab wall (collidable vertical masonry) */
  STONE_SLAB_WALL: 11,
  /** 12: Cathedral altar plinth (checkpoint / story shrine base) */
  CATHEDRAL_ALTAR_PLINTH: 12,
  /** 13: Sealed iron portcullis gate (locked barrier / shortcut gate) */
  SEALED_PORTCULLIS_GATE: 13,
  /** 14: Cursed radiation grate (subtle green/lead tint hazard) */
  CURSED_RADIATION_GRATE: 14,
  /** 15: Lift cage steel frame (vertical elevator structure) */
  LIFT_CAGE_FRAME: 15,
  /** 16: Torch / brazier wall bracket */
  TORCH_BRACKET: 16,

  // Row 2 (GIDs 17..24) — Extended masonry & powered state variants
  /** 17: Cracked solid ashlar stone variant (collidable) */
  SOLID_ASHLAR_CRACKED: 17,
  /** 18: Stone top ledge left end-cap with moss (collidable) */
  STONE_LEDGE_LEFT: 18,
  /** 19: Stone top ledge right end-cap with moss (collidable) */
  STONE_LEDGE_RIGHT: 19,
  /** 20: Recessed gothic stone wall panel backdrop */
  WALL_GOTHIC_PANEL: 20,
  /** 21: Stained glass pointed lancet crown / rose top */
  STAINED_GLASS_CROWN: 21,
  /** 22: Cathedral stone pillar plinth base */
  PILLAR_BASE: 22,
  /** 23: Cathedral stone pillar carved capital */
  PILLAR_CAPITAL: 23,
  /** 24: Energized brass conduit rail (Auriel P2 active surge state) */
  BRASS_CONDUIT_SURGE: 24,

  // Row 3 (GIDs 25..32) — Atmospheric details & world dressings
  /** 25: Electrified water puddle (SkyAlert gaze/pruning active state) */
  PUDDLE_ELECTRIFIED: 25,
  /** 26: Hanging iron chain vertical link */
  IRON_CHAIN_VERTICAL: 26,
  /** 27: Wet flagstone floor slab (collidable) */
  WET_FLAGSTONE_FLOOR: 27,
  /** 28: Gothic spire parapet / battlement crest */
  PARAPET_BATTLEMENT: 28,
  /** 29: Cathedral vaulted rib stone ceiling (collidable) */
  VAULTED_CEILING_RIB: 29,
  /** 30: Iron prison/cloister bars backdrop */
  IRON_BARS_BACKDROP: 30,
  /** 31: Industrial brass vent grating (subtle hidden-tech motif) */
  BRASS_PIPE_VENT: 31,
  /** 32: Engraved liturgical floor rune seal (collidable) */
  FLOOR_RUNE_SEAL: 32,
} as const;

export type GothicTileGid = (typeof GOTHIC_TILE)[keyof typeof GOTHIC_TILE];

/** Tile GIDs that act as solid full-box terrain collision in Arcade Physics. */
export const GOTHIC_SOLID_TILES: readonly GothicTileGid[] = [
  GOTHIC_TILE.SOLID_ASHLAR,
  GOTHIC_TILE.STONE_TOP_LEDGE,
  GOTHIC_TILE.BRASS_CONDUIT_RAIL,
  GOTHIC_TILE.STONE_SLAB_WALL,
  GOTHIC_TILE.CATHEDRAL_ALTAR_PLINTH,
  GOTHIC_TILE.SEALED_PORTCULLIS_GATE,
  GOTHIC_TILE.CURSED_RADIATION_GRATE,
  GOTHIC_TILE.SOLID_ASHLAR_CRACKED,
  GOTHIC_TILE.STONE_LEDGE_LEFT,
  GOTHIC_TILE.STONE_LEDGE_RIGHT,
  GOTHIC_TILE.BRASS_CONDUIT_SURGE,
  GOTHIC_TILE.WET_FLAGSTONE_FLOOR,
  GOTHIC_TILE.VAULTED_CEILING_RIB,
  GOTHIC_TILE.FLOOR_RUNE_SEAL,
];

/** Tile GIDs that act as top-only one-way platforms. */
export const GOTHIC_ONE_WAY_TILES: readonly GothicTileGid[] = [
  GOTHIC_TILE.IRON_GRATE_CATWALK,
  GOTHIC_TILE.LIFT_CAGE_FRAME,
];

/** Tile GIDs representing climbable ladders. */
export const GOTHIC_LADDER_TILES: readonly GothicTileGid[] = [GOTHIC_TILE.IRON_LADDER];

/** Tile GIDs representing puddles that electrify under SkyAlert gaze/pruning. */
export const GOTHIC_PUDDLE_TILES: readonly GothicTileGid[] = [
  GOTHIC_TILE.PUDDLE_WATER,
  GOTHIC_TILE.PUDDLE_ELECTRIFIED,
];

/** Tile GIDs representing Auriel Phase 2 brass floor conduits. */
export const GOTHIC_CONDUIT_TILES: readonly GothicTileGid[] = [
  GOTHIC_TILE.BRASS_CONDUIT_RAIL,
  GOTHIC_TILE.BRASS_CONDUIT_SURGE,
];

/** Tile GIDs representing cursed radiation grates. */
export const GOTHIC_RADIATION_TILES: readonly GothicTileGid[] = [
  GOTHIC_TILE.CURSED_RADIATION_GRATE,
];

/** Generated sprite and decal texture manifest under `public/assets/sprites/`. */
export const GOTHIC_SPRITE_ASSETS = {
  particleShardGold: {
    key: 'particle_shard_gold',
    path: 'assets/sprites/particle_shard_gold.png',
    width: 32,
    height: 32,
  },
  particleSparkCyan: {
    key: 'particle_spark_cyan',
    path: 'assets/sprites/particle_spark_cyan.png',
    width: 24,
    height: 24,
  },
  particleEmber: {
    key: 'particle_ember',
    path: 'assets/sprites/particle_ember.png',
    width: 16,
    height: 16,
  },
  particleRain: {
    key: 'particle_rain',
    path: 'assets/sprites/particle_rain.png',
    width: 16,
    height: 48,
  },
  fogGate: {
    key: 'fog_gate',
    path: 'assets/sprites/fog_gate.png',
    width: 64,
    height: 192,
  },
  altarBrazier: {
    key: 'altar_brazier',
    path: 'assets/sprites/altar_brazier.png',
    width: 64,
    height: 96,
  },
  relayAnchor: {
    key: 'relay_anchor',
    path: 'assets/sprites/relay_anchor.png',
    width: 64,
    height: 96,
  },
  seraphHalo: {
    key: 'seraph_halo',
    path: 'assets/sprites/seraph_halo.png',
    width: 128,
    height: 128,
  },
} as const;

export type GothicSpriteAssetId = keyof typeof GOTHIC_SPRITE_ASSETS;

// ---------------------------------------------------------------------------
// V4.0 Biome Tileset Manifest (`public/assets/tilesets/`)
// ---------------------------------------------------------------------------
export type BiomeZoneId =
  | 'BELLWETHER'
  | 'OUTER_CAUSEWAY'
  | 'SUNKEN_CISTERN'
  | 'GLASS_CLOISTER'
  | 'ASH_MERIDIAN'
  | 'WHITE_SPIRE';

export interface BiomeTilesetAsset {
  readonly zone: BiomeZoneId;
  readonly bgSlug: 'bellwether' | 'causeway' | 'cistern' | 'cloister' | 'meridian' | 'spire';
  readonly key: string;
  readonly imagePath: string;
  readonly normalMapPath: string;
}

export const BIOME_TILESET_MAP: Readonly<Record<BiomeZoneId, BiomeTilesetAsset>> = {
  BELLWETHER: {
    zone: 'BELLWETHER',
    bgSlug: 'bellwether',
    key: 'tileset_bellwether',
    imagePath: 'assets/tilesets/tileset_bellwether.png',
    normalMapPath: 'assets/tilesets/tileset_bellwether_n.png',
  },
  OUTER_CAUSEWAY: {
    zone: 'OUTER_CAUSEWAY',
    bgSlug: 'causeway',
    key: 'tileset_causeway',
    imagePath: 'assets/tilesets/tileset_causeway.png',
    normalMapPath: 'assets/tilesets/tileset_causeway_n.png',
  },
  SUNKEN_CISTERN: {
    zone: 'SUNKEN_CISTERN',
    bgSlug: 'cistern',
    key: 'tileset_cistern',
    imagePath: 'assets/tilesets/tileset_cistern.png',
    normalMapPath: 'assets/tilesets/tileset_cistern_n.png',
  },
  GLASS_CLOISTER: {
    zone: 'GLASS_CLOISTER',
    bgSlug: 'cloister',
    key: 'tileset_cloister',
    imagePath: 'assets/tilesets/tileset_cloister.png',
    normalMapPath: 'assets/tilesets/tileset_cloister_n.png',
  },
  ASH_MERIDIAN: {
    zone: 'ASH_MERIDIAN',
    bgSlug: 'meridian',
    key: 'tileset_meridian',
    imagePath: 'assets/tilesets/tileset_meridian.png',
    normalMapPath: 'assets/tilesets/tileset_meridian_n.png',
  },
  WHITE_SPIRE: {
    zone: 'WHITE_SPIRE',
    bgSlug: 'spire',
    key: 'tileset_spire',
    imagePath: 'assets/tilesets/tileset_spire.png',
    normalMapPath: 'assets/tilesets/tileset_spire_n.png',
  },
};

const ZONE_ALIAS_MAP: Readonly<Record<string, BiomeZoneId>> = {
  BELLWETHER: 'BELLWETHER',
  OUTER_CAUSEWAY: 'OUTER_CAUSEWAY',
  CAUSEWAY: 'OUTER_CAUSEWAY',
  SUNKEN_CISTERN: 'SUNKEN_CISTERN',
  CISTERN: 'SUNKEN_CISTERN',
  GLASS_CLOISTER: 'GLASS_CLOISTER',
  CLOISTER: 'GLASS_CLOISTER',
  ASH_MERIDIAN: 'ASH_MERIDIAN',
  MERIDIAN: 'ASH_MERIDIAN',
  WHITE_SPIRE: 'WHITE_SPIRE',
  SPIRE: 'WHITE_SPIRE',
};

export function normalizeBiomeZone(zone: string | undefined): BiomeZoneId | null {
  if (!zone) return null;
  const norm = zone.trim().toUpperCase();
  return ZONE_ALIAS_MAP[norm] ?? null;
}

export function resolveZoneTilesetKey(zone: string | undefined): string {
  const biome = normalizeBiomeZone(zone);
  if (biome) {
    return BIOME_TILESET_MAP[biome].key;
  }
  return GOTHIC_TILESET_META.textureKey;
}

export function resolveZoneNormalMapPath(zone: string | undefined): string {
  const biome = normalizeBiomeZone(zone);
  if (biome) {
    return BIOME_TILESET_MAP[biome].normalMapPath;
  }
  return GOTHIC_TILESET_META.normalMapPath;
}

export function resolveZoneParallaxSlug(zone: string | undefined): BiomeTilesetAsset['bgSlug'] {
  const biome = normalizeBiomeZone(zone);
  if (biome) {
    return BIOME_TILESET_MAP[biome].bgSlug;
  }
  return 'causeway';
}

// ---------------------------------------------------------------------------
// V4.0 Character, Enemy, Boss, NPC, Portrait, Weapon, Prop, VFX & UI Manifests
// ---------------------------------------------------------------------------
export interface SpritesheetManifestEntry {
  readonly id: string;
  readonly key: string;
  readonly imagePath: string;
  readonly normalMapPath?: string;
  readonly frameWidth: number;
  readonly frameHeight: number;
}

export interface ImageManifestEntry {
  readonly id: string;
  readonly key: string;
  readonly path: string;
  readonly width: number;
  readonly height: number;
}

export interface AnimationFrameSpec {
  readonly name: string;
  readonly start: number;
  readonly end: number;
  readonly frameRate: number;
  readonly repeat: number;
}

export const PLAYER_CLASS_IDS = [
  'wayfarer_knight',
  'choir_cleric',
  'star_reader',
  'inquisitor',
  'leaden_penitent',
  'excommunicated_blade',
] as const;

export type PlayerClassId = (typeof PLAYER_CLASS_IDS)[number];

export const PLAYER_ANIM_SPECS: readonly AnimationFrameSpec[] = [
  { name: 'idle', start: 0, end: 3, frameRate: 6, repeat: -1 },
  { name: 'run', start: 4, end: 9, frameRate: 12, repeat: -1 },
  { name: 'jump', start: 10, end: 11, frameRate: 10, repeat: 0 },
  { name: 'fall', start: 12, end: 13, frameRate: 10, repeat: -1 },
  { name: 'climb', start: 14, end: 15, frameRate: 8, repeat: -1 },
  { name: 'light1', start: 16, end: 19, frameRate: 18, repeat: 0 },
  { name: 'light2', start: 20, end: 23, frameRate: 18, repeat: 0 },
  { name: 'light3', start: 24, end: 27, frameRate: 18, repeat: 0 },
  { name: 'heavy_charge', start: 28, end: 30, frameRate: 8, repeat: 0 },
  { name: 'guard', start: 31, end: 31, frameRate: 6, repeat: 0 },
  { name: 'heavy_release', start: 32, end: 35, frameRate: 16, repeat: 0 },
  { name: 'plunge', start: 36, end: 38, frameRate: 12, repeat: -1 },
  { name: 'parry', start: 39, end: 39, frameRate: 12, repeat: 0 },
  { name: 'dodge', start: 40, end: 43, frameRate: 16, repeat: 0 },
  { name: 'riposte', start: 44, end: 47, frameRate: 14, repeat: 0 },
  { name: 'rite', start: 48, end: 50, frameRate: 12, repeat: 0 },
  { name: 'hurt', start: 51, end: 52, frameRate: 12, repeat: 0 },
  { name: 'heal', start: 53, end: 55, frameRate: 10, repeat: 0 },
  { name: 'death', start: 56, end: 59, frameRate: 8, repeat: 0 },
  { name: 'guard_counter', start: 60, end: 63, frameRate: 16, repeat: 0 },
];

export const PLAYER_SPRITESHEET_ASSETS: Readonly<Record<PlayerClassId, SpritesheetManifestEntry>> = Object.fromEntries(
  PLAYER_CLASS_IDS.map((id) => [
    id,
    {
      id,
      key: `char_${id}`,
      imagePath: `assets/sprites/characters/${id}.png`,
      normalMapPath: `assets/sprites/characters/${id}_n.png`,
      frameWidth: 96,
      frameHeight: 96,
    },
  ]),
) as Readonly<Record<PlayerClassId, SpritesheetManifestEntry>>;

export function getPlayerTextureKey(classId: string): string {
  return `char_${classId}`;
}

export function getPlayerAnimKey(classId: string, anim: string): string {
  return `${classId}:${anim}`;
}

export const WEAPON_ICON_IDS = [
  'wayfarer_longsword',
  'cathedral_mace',
  'astral_rapier',
  'cathedral_halberd',
  'leaden_greatsword',
  'curved_twin_daggers',
  'cistern_flail',
  'cloister_twinblade',
  'meridian_greataxe',
  'seraphic_estoc',
  'sanctum_greathammer',
  'eclipse_estoc',
  'seraphic_relic_blade',
] as const;

export const WEAPON_ICON_ASSETS: Readonly<Record<string, ImageManifestEntry>> = Object.fromEntries(
  WEAPON_ICON_IDS.map((id) => [
    id,
    {
      id,
      key: `weapon_${id}`,
      path: `assets/sprites/weapons/${id}.png`,
      width: 64,
      height: 64,
    },
  ]),
);

export function getWeaponIconKey(weaponId: string): string {
  return `weapon_${weaponId}`;
}

export const ZONE_ENEMY_IDS = [
  'causeway_watcher',
  'cathedral_sentinel',
  'cistern_drudge',
  'cloister_stalker',
  'meridian_arbalist',
  'spire_cantor',
] as const;

export type ZoneEnemyId = (typeof ZONE_ENEMY_IDS)[number];

export const ENEMY_ANIM_SPECS: readonly AnimationFrameSpec[] = [
  { name: 'idle', start: 0, end: 3, frameRate: 6, repeat: -1 },
  { name: 'patrol', start: 4, end: 7, frameRate: 8, repeat: -1 },
  { name: 'telegraph', start: 8, end: 11, frameRate: 10, repeat: 0 },
  { name: 'attack', start: 12, end: 15, frameRate: 16, repeat: 0 },
  { name: 'stagger', start: 16, end: 17, frameRate: 6, repeat: -1 },
  { name: 'hurt', start: 18, end: 19, frameRate: 12, repeat: 0 },
  { name: 'death', start: 20, end: 23, frameRate: 8, repeat: 0 },
  { name: 'veil_broken_idle', start: 24, end: 27, frameRate: 8, repeat: -1 },
  { name: 'veil_broken_attack', start: 28, end: 31, frameRate: 16, repeat: 0 },
];

export const ENEMY_SPRITESHEET_ASSETS: Readonly<Record<ZoneEnemyId, SpritesheetManifestEntry>> = Object.fromEntries(
  ZONE_ENEMY_IDS.map((id) => [
    id,
    {
      id,
      key: `enemy_${id}`,
      imagePath: `assets/sprites/enemies/${id}.png`,
      normalMapPath: `assets/sprites/enemies/${id}_n.png`,
      frameWidth: 96,
      frameHeight: 96,
    },
  ]),
) as Readonly<Record<ZoneEnemyId, SpritesheetManifestEntry>>;

export function getEnemyTextureKey(enemyId: string): string {
  return `enemy_${enemyId}`;
}

export function getEnemyAnimKey(enemyId: string, anim: string): string {
  return `${enemyId}:${anim}`;
}

export const CAMPAIGN_BOSS_IDS = [
  'auriel_warden_04',
  'drainer_02',
  'orchard_prime',
  'vigil_nexus',
  'golden_shepherd_crown',
] as const;

export type CampaignBossId = (typeof CAMPAIGN_BOSS_IDS)[number];

export const BOSS_ANIM_SPECS: readonly AnimationFrameSpec[] = [
  { name: 'idle', start: 0, end: 3, frameRate: 6, repeat: -1 },
  { name: 'move', start: 4, end: 7, frameRate: 8, repeat: -1 },
  { name: 'telegraph', start: 8, end: 11, frameRate: 10, repeat: 0 },
  { name: 'attack_melee', start: 12, end: 15, frameRate: 15, repeat: 0 },
  { name: 'attack_special', start: 16, end: 19, frameRate: 14, repeat: 0 },
  { name: 'phase2_roar', start: 20, end: 23, frameRate: 10, repeat: 0 },
  { name: 'stagger', start: 24, end: 25, frameRate: 6, repeat: -1 },
  { name: 'veil_broken', start: 26, end: 29, frameRate: 8, repeat: -1 },
  { name: 'death', start: 30, end: 31, frameRate: 6, repeat: 0 },
  { name: 'veil_broken_attack', start: 32, end: 35, frameRate: 15, repeat: 0 },
  { name: 'death_end', start: 36, end: 39, frameRate: 8, repeat: 0 },
];

export const BOSS_SPRITESHEET_ASSETS: Readonly<Record<CampaignBossId, SpritesheetManifestEntry>> = Object.fromEntries(
  CAMPAIGN_BOSS_IDS.map((id) => [
    id,
    {
      id,
      key: `boss_${id}`,
      imagePath: `assets/sprites/bosses/${id}.png`,
      normalMapPath: `assets/sprites/bosses/${id}_n.png`,
      frameWidth: 160,
      frameHeight: 160,
    },
  ]),
) as Readonly<Record<CampaignBossId, SpritesheetManifestEntry>>;

export function getBossTextureKey(bossId: string): string {
  return `boss_${bossId}`;
}

export function getBossAnimKey(bossId: string, anim: string): string {
  return `${bossId}:${anim}`;
}

export const NPC_IDS = [
  'marcus_ash_friar',
  'lina_glasswright',
  'cassian_unbound',
  'aurelius_inquisitor',
  'valerius_curia',
  'bert_leaden_order',
  'elena_cloister',
] as const;

export type NpcSpriteId = (typeof NPC_IDS)[number];

export const NPC_SPRITESHEET_ASSETS: Readonly<Record<NpcSpriteId, SpritesheetManifestEntry>> = Object.fromEntries(
  NPC_IDS.map((id) => [
    id,
    {
      id,
      key: `npc_${id}`,
      imagePath: `assets/sprites/npcs/${id}.png`,
      frameWidth: 64,
      frameHeight: 96,
    },
  ]),
) as Readonly<Record<NpcSpriteId, SpritesheetManifestEntry>>;

export function getNpcTextureKey(npcId: string): string {
  return `npc_${npcId}`;
}

export function getNpcAnimKey(npcId: string): string {
  return `npc:${npcId}:idle`;
}

export const PORTRAIT_IDS = [...NPC_IDS, 'mora_astrolabe'] as const;

export const PORTRAIT_ASSETS: Readonly<Record<string, ImageManifestEntry>> = Object.fromEntries(
  PORTRAIT_IDS.map((id) => [
    id,
    {
      id,
      key: `portrait_${id}`,
      path: `assets/portraits/${id}.png`,
      width: 128,
      height: 128,
    },
  ]),
);

export const WORLD_PROP_ASSETS = {
  relic: {
    key: 'prop_relic',
    path: 'assets/sprites/props/prop_relic.png',
    width: 40,
    height: 40,
  },
  tablet: {
    key: 'prop_tablet',
    path: 'assets/sprites/props/prop_tablet.png',
    width: 44,
    height: 40,
  },
  l07Console: {
    key: 'prop_l07_console',
    path: 'assets/sprites/props/prop_l07_console.png',
    width: 88,
    height: 104,
  },
  weaponPickup: {
    key: 'prop_weapon_pickup',
    path: 'assets/sprites/props/prop_weapon_pickup.png',
    width: 48,
    height: 48,
  },
  ritePickup: {
    key: 'prop_rite_pickup',
    path: 'assets/sprites/props/prop_rite_pickup.png',
    width: 48,
    height: 48,
  },
  shortcutLever: {
    key: 'prop_shortcut_lever',
    path: 'assets/sprites/props/prop_shortcut_lever.png',
    frameWidth: 44,
    frameHeight: 64,
  },
} as const;

export const VFX_SHEET_ASSETS = {
  slash: {
    key: 'vfx_slash_sheet',
    animKey: 'vfx:slash',
    path: 'assets/sprites/vfx_slash_sheet.png',
    frameWidth: 128,
    frameHeight: 128,
    frameCount: 6,
    frameRate: 24,
    repeat: 0,
  },
  parryBurst: {
    key: 'vfx_parry_burst',
    animKey: 'vfx:parry_burst',
    path: 'assets/sprites/vfx_parry_burst.png',
    frameWidth: 96,
    frameHeight: 96,
    frameCount: 5,
    frameRate: 22,
    repeat: 0,
  },
  riposteFlash: {
    key: 'vfx_riposte_flash',
    animKey: 'vfx:riposte_flash',
    path: 'assets/sprites/vfx_riposte_flash.png',
    frameWidth: 128,
    frameHeight: 128,
    frameCount: 6,
    frameRate: 20,
    repeat: 0,
  },
  plungeShockwave: {
    key: 'vfx_plunge_shockwave',
    animKey: 'vfx:plunge_shockwave',
    path: 'assets/sprites/vfx_plunge_shockwave.png',
    frameWidth: 160,
    frameHeight: 64,
    frameCount: 4,
    frameRate: 18,
    repeat: 0,
  },
  projectileBolt: {
    key: 'vfx_projectile_bolt',
    animKey: 'vfx:projectile_bolt',
    path: 'assets/sprites/vfx_projectile_bolt.png',
    frameWidth: 48,
    frameHeight: 48,
    frameCount: 4,
    frameRate: 14,
    repeat: -1,
  },
} as const;

export const UI_ICON_ASSETS = {
  chalice: { key: 'icon_chalice', path: 'assets/ui/icon_chalice.png', width: 64, height: 64 },
  remnant: { key: 'icon_remnant', path: 'assets/ui/icon_remnant.png', width: 64, height: 64 },
  map: { key: 'icon_map', path: 'assets/ui/icon_map.png', width: 64, height: 64 },
  equip: { key: 'icon_equip', path: 'assets/ui/icon_equip.png', width: 64, height: 64 },
  altar: { key: 'icon_altar', path: 'assets/ui/icon_altar.png', width: 64, height: 64 },
  notice: { key: 'icon_notice', path: 'assets/ui/icon_notice.png', width: 96, height: 96 },
  crestBrassFrame: { key: 'crest_brass_frame', path: 'assets/ui/crest_brass_frame.png', width: 64, height: 64 },
  worldMapBackdrop: { key: 'world_map_backdrop', path: 'assets/ui/world_map_backdrop.png', width: 1024, height: 640 },
} as const;

export const RITE_ICON_IDS = [
  'rite_bell_pulse',
  'rite_golden_mend',
  'rite_starlight_lance',
  'rite_veil_shatter',
  'rite_iron_vow',
  'rite_veil_step',
  'rite_cistern_ward',
  'rite_prism_volley',
  'rite_sunburst_cleave',
  'rite_abyssal_choir',
] as const;

export type RiteIconId = (typeof RITE_ICON_IDS)[number];

export const RITE_ICON_ASSETS: Readonly<Record<RiteIconId, ImageManifestEntry>> = Object.fromEntries(
  RITE_ICON_IDS.map((id) => [
    id,
    {
      id,
      key: `rite_${id}`,
      path: `assets/ui/rites/${id}.png`,
      width: 96,
      height: 96,
    },
  ]),
) as Readonly<Record<RiteIconId, ImageManifestEntry>>;

export function getRiteIconKey(riteId: string): string {
  return `rite_${riteId}`;
}

export interface ParallaxBackgroundTriplet {
  readonly zone: BiomeZoneId;
  readonly slug: BiomeTilesetAsset['bgSlug'];
  readonly skyKey: string;
  readonly skyPath: string;
  readonly farKey: string;
  readonly farPath: string;
  readonly midKey: string;
  readonly midPath: string;
}

export const PARALLAX_BG_ASSETS: Readonly<Record<BiomeZoneId, ParallaxBackgroundTriplet>> = Object.fromEntries(
  (Object.values(BIOME_TILESET_MAP) as readonly BiomeTilesetAsset[]).map((entry) => [
    entry.zone,
    {
      zone: entry.zone,
      slug: entry.bgSlug,
      skyKey: `bg_${entry.bgSlug}_sky`,
      skyPath: `assets/backgrounds/bg_${entry.bgSlug}_sky.png`,
      farKey: `bg_${entry.bgSlug}_far`,
      farPath: `assets/backgrounds/bg_${entry.bgSlug}_far.png`,
      midKey: `bg_${entry.bgSlug}_mid`,
      midPath: `assets/backgrounds/bg_${entry.bgSlug}_mid.png`,
    },
  ]),
) as Readonly<Record<BiomeZoneId, ParallaxBackgroundTriplet>>;

export const TITLE_KEY_ART_ASSET = {
  key: 'title_seraph_key',
  path: 'assets/backgrounds/title_seraph_key.png',
  width: 1280,
  height: 720,
} as const;

/**
 * Dual-layer V4.0 visual palette:
 * - Tier 0/1 (Gilded Enclosure medieval myth): obsidian shadow, weathered ashlar, tarnished gold, liturgical crimson, warm lantern amber.
 * - Tier 2/3 (Orbital / CANTICLE diagnostic truth): cold telemetry cyan, phosphor ice, hardened dark servo steel, orbital crimson lock-on.
 */
export const GOTHIC_PALETTE = {
  /** Base dark gothic shadows and stone */
  obsidianDeep: 0x090b10,
  obsidianSkyTop: 0x0b0f17,
  obsidianSkyMid: 0x161c26,
  obsidianSkyHorizon: 0x242a34,
  ambientGothicLight: 0x26222c,
  stoneDark: 0x262b33,
  stoneMid: 0x3e454e,
  stoneLight: 0x626b73,
  mossMuted: 0x455846,
  ironDark: 0x1e2229,
  ironHighlight: 0x5c6672,

  /** Tier 0/1 Gilded Myth & Warm Human Fire */
  tarnishedGold: 0xc89d42,
  radiantGold: 0xf4d68c,
  ivoryHighlight: 0xf7ecd0,
  amberTorch: 0xffa64d,
  amberShaft: 0xd9a052,
  liturgicalCrimson: 0x8f1d2c,
  crimsonHazard: 0xd9383a,
  brassConduit: 0xa67c37,

  /** Tier 2/3 Telemetry & Mechanical Veil-Break Truth */
  telemetryCyan: 0x38bdf8,
  telemetryCyanBright: 0x9ae6ff,
  telemetryCyanDeep: 0x0e4f6e,
  servoSteelDark: 0x1b212a,
  servoSteelMid: 0x374151,
  servoSteelLight: 0x7b8999,
  radiationGreen: 0x5f8c5a,

  /** Weather / SkyAlert accents */
  rainSilver: 0x9bb7cf,
  lightningFlash: 0xdbeeff,
  pruningHaze: 0x52121a,
  orbitalBeamCore: 0xfff5dc,
  orbitalBeamEdge: 0xff4d4d,

  /** CSS hex strings for Phaser Text / DOM HUD consistency */
  css: {
    obsidianDeep: '#090b10',
    tarnishedGold: '#c89d42',
    radiantGold: '#f4d68c',
    ivoryText: '#e6d8bc',
    mutedAsh: '#8c96a2',
    liturgicalCrimson: '#a62638',
    telemetryCyan: '#38bdf8',
    telemetryIce: '#9ae6ff',
  },
} as const;
