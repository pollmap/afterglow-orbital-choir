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
