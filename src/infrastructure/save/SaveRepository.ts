/**
 * AFTERGLOW: ORBITAL CHOIR V4.0 — GILDED ENCLOSURE
 * Versioned localStorage save persistence with safe error handling and runtime schema validation.
 */
import {
  createInitialLevelStats,
  sanitizeLevelStats,
} from '../../domain/progression/LevelingSystem';

export const SAVE_SCHEMA_VERSION = '4.0' as const;
export const DEFAULT_SAVE_STORAGE_KEY = 'afterglow_v4_save_slot_1';

export type SaveAstrolabeTier = 0 | 1 | 2 | 3;
export type SaveSkyAlertStage = 'grace' | 'gaze' | 'pruning';
export type SaveL07Choice = 'none' | 'seal' | 'restore';

export interface SavePlayerStats {
  level: number;
  vigor: number;
  endurance: number;
  might: number;
  resonance: number;
}

export interface EquippedRelicPlacement {
  componentId: string;
  x: number;
  y: number;
}

export interface ResidueDropRecord {
  roomId: string;
  x: number;
  y: number;
  amount: number;
}

export interface SaveGameData {
  schemaVersion: typeof SAVE_SCHEMA_VERSION;
  classId: string;
  roomId: string;
  doorId: string;
  checkpointRoomId: string;
  relayAnchorRoomId: string | null;
  hp: number;
  maxHp: number;
  astrolabeTier: SaveAstrolabeTier;
  maxUnlockedTier: SaveAstrolabeTier;
  skyAlertStage: SaveSkyAlertStage;
  skyHeat: number;
  l07Choice: SaveL07Choice;
  flags: Record<string, boolean>;
  factions: Record<string, number>;
  equippedRelics: EquippedRelicPlacement[];
  collectedRelics: string[];
  residueDrop: ResidueDropRecord | null;
  residueCount: number;
  bossDefeated: boolean;
  playTimeSec: number;
  updatedAtIso?: string;
  equippedWeaponId?: string;
  equippedRiteId?: string;
  unlockedWeapons?: string[];
  unlockedRites?: string[];
  stats?: SavePlayerStats;
  discoveredRooms?: string[];
  defeatedBosses?: string[];
  endingId?: string | null;
}

/** Narrow storage interface compatible with window.localStorage and in-memory test mocks. */
export interface KeyValueStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isValidTier(value: unknown): value is SaveAstrolabeTier {
  return value === 0 || value === 1 || value === 2 || value === 3;
}

function isValidSkyStage(value: unknown): value is SaveSkyAlertStage {
  return value === 'grace' || value === 'gaze' || value === 'pruning';
}

function isValidL07Choice(value: unknown): value is SaveL07Choice {
  return value === 'none' || value === 'seal' || value === 'restore';
}

function sanitizeBooleanRecord(raw: unknown): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  if (!isPlainRecord(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'boolean') {
      out[k] = v;
    }
  }
  return out;
}

function sanitizeNumberRecord(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!isPlainRecord(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (isFiniteNumber(v)) {
      out[k] = v;
    }
  }
  return out;
}

function sanitizeEquippedRelics(raw: unknown): EquippedRelicPlacement[] {
  if (!Array.isArray(raw)) return [];
  const out: EquippedRelicPlacement[] = [];
  for (const item of raw) {
    if (
      isPlainRecord(item) &&
      typeof item.componentId === 'string' &&
      item.componentId.length > 0 &&
      isFiniteNumber(item.x) &&
      isFiniteNumber(item.y)
    ) {
      out.push({
        componentId: item.componentId,
        x: Math.trunc(item.x),
        y: Math.trunc(item.y),
      });
    }
  }
  return out;
}

function sanitizeStringList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const unique = new Set<string>();
  for (const entry of raw) {
    if (typeof entry === 'string' && entry.length > 0) {
      unique.add(entry);
    }
  }
  return [...unique];
}

function sanitizeOptionalId(raw: unknown): string | undefined {
  return typeof raw === 'string' && raw.length > 0 ? raw : undefined;
}

function sanitizeResidueDrop(raw: unknown): ResidueDropRecord | null {
  if (raw === null || raw === undefined) return null;
  if (!isPlainRecord(raw)) return null;
  if (
    typeof raw.roomId !== 'string' ||
    raw.roomId.length === 0 ||
    !isFiniteNumber(raw.x) ||
    !isFiniteNumber(raw.y) ||
    !isFiniteNumber(raw.amount) ||
    raw.amount < 0
  ) {
    return null;
  }
  return {
    roomId: raw.roomId,
    x: raw.x,
    y: raw.y,
    amount: Math.floor(raw.amount),
  };
}

/**
 * Validates and normalizes untrusted JSON into a strict `SaveGameData` object.
 * Returns `null` if required fields or schema version are invalid.
 */
export function parseSaveGameData(raw: unknown): SaveGameData | null {
  if (!isPlainRecord(raw)) return null;
  if (raw.schemaVersion !== SAVE_SCHEMA_VERSION) return null;

  if (
    typeof raw.classId !== 'string' ||
    raw.classId.length === 0 ||
    typeof raw.roomId !== 'string' ||
    raw.roomId.length === 0 ||
    typeof raw.doorId !== 'string' ||
    typeof raw.checkpointRoomId !== 'string' ||
    raw.checkpointRoomId.length === 0
  ) {
    return null;
  }

  if (
    !isFiniteNumber(raw.hp) ||
    !isFiniteNumber(raw.maxHp) ||
    raw.maxHp <= 0 ||
    !isValidTier(raw.astrolabeTier) ||
    !isValidTier(raw.maxUnlockedTier) ||
    !isValidSkyStage(raw.skyAlertStage) ||
    !isFiniteNumber(raw.skyHeat) ||
    !isValidL07Choice(raw.l07Choice) ||
    !isFiniteNumber(raw.residueCount) ||
    typeof raw.bossDefeated !== 'boolean' ||
    !isFiniteNumber(raw.playTimeSec)
  ) {
    return null;
  }

  const relayAnchorRoomId =
    raw.relayAnchorRoomId === null || raw.relayAnchorRoomId === undefined
      ? null
      : typeof raw.relayAnchorRoomId === 'string' && raw.relayAnchorRoomId.length > 0
        ? raw.relayAnchorRoomId
        : null;

  const maxUnlockedTier = Math.max(raw.astrolabeTier, raw.maxUnlockedTier) as SaveAstrolabeTier;
  const maxHp = Math.max(1, Math.round(raw.maxHp));
  const hp = Math.max(0, Math.min(maxHp, Math.round(raw.hp)));

  const flags = sanitizeBooleanRecord(raw.flags);
  const discoveredRoomsRaw = sanitizeStringList(raw.discoveredRooms);
  const discoveredRooms =
    discoveredRoomsRaw.length > 0
      ? discoveredRoomsRaw
      : raw.roomId === 'H01_BELLWETHER_HUB'
        ? ['H01_BELLWETHER_HUB']
        : ['H01_BELLWETHER_HUB', raw.roomId];

  const defeatedBossesSet = new Set(sanitizeStringList(raw.defeatedBosses));
  if (raw.bossDefeated || flags.flag_auriel_defeated) {
    defeatedBossesSet.add('auriel_warden_04');
  }
  if (flags.flag_drainer_defeated) defeatedBossesSet.add('drainer_02');
  if (flags.flag_orchard_defeated) defeatedBossesSet.add('orchard_prime');
  if (flags.flag_vigil_defeated) defeatedBossesSet.add('vigil_nexus');
  if (flags.flag_crown_defeated) defeatedBossesSet.add('golden_shepherd_crown');

  const statsSanitized = sanitizeLevelStats(raw.stats);
  const endingId = sanitizeOptionalId(raw.endingId) ?? null;

  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    classId: raw.classId,
    roomId: raw.roomId,
    doorId: raw.doorId,
    checkpointRoomId: raw.checkpointRoomId,
    relayAnchorRoomId,
    hp,
    maxHp,
    astrolabeTier: raw.astrolabeTier,
    maxUnlockedTier,
    skyAlertStage: raw.skyAlertStage,
    skyHeat: Math.max(0, Math.min(100, raw.skyHeat)),
    l07Choice: raw.l07Choice,
    flags,
    factions: sanitizeNumberRecord(raw.factions),
    equippedRelics: sanitizeEquippedRelics(raw.equippedRelics),
    collectedRelics: sanitizeStringList(raw.collectedRelics),
    residueDrop: sanitizeResidueDrop(raw.residueDrop),
    residueCount: Math.max(0, Math.floor(raw.residueCount)),
    bossDefeated: raw.bossDefeated,
    playTimeSec: Math.max(0, raw.playTimeSec),
    updatedAtIso: typeof raw.updatedAtIso === 'string' ? raw.updatedAtIso : undefined,
    equippedWeaponId: sanitizeOptionalId(raw.equippedWeaponId),
    equippedRiteId: sanitizeOptionalId(raw.equippedRiteId),
    unlockedWeapons: sanitizeStringList(raw.unlockedWeapons),
    unlockedRites: sanitizeStringList(raw.unlockedRites),
    stats: {
      level: statsSanitized.level,
      vigor: statsSanitized.vigor,
      endurance: statsSanitized.endurance,
      might: statsSanitized.might,
      resonance: statsSanitized.resonance,
    },
    discoveredRooms,
    defeatedBosses: [...defeatedBossesSet],
    endingId,
  };
}

/** Creates a fresh V4.0 default save payload starting at H01 Bellwether Hub. */
export function createDefaultSaveData(
  overrides: Partial<Omit<SaveGameData, 'schemaVersion'>> = {},
): SaveGameData {
  const maxHp = overrides.maxHp ?? 110;
  const stats = overrides.stats ? sanitizeLevelStats(overrides.stats) : createInitialLevelStats();
  const discoveredRooms = overrides.discoveredRooms
    ? sanitizeStringList(overrides.discoveredRooms)
    : ['H01_BELLWETHER_HUB'];
  const defeatedBosses = overrides.defeatedBosses
    ? sanitizeStringList(overrides.defeatedBosses)
    : overrides.bossDefeated
      ? ['auriel_warden_04']
      : [];

  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    classId: overrides.classId ?? 'wayfarer_knight',
    roomId: overrides.roomId ?? 'H01_BELLWETHER_HUB',
    doorId: overrides.doorId ?? 'spawn_hub',
    checkpointRoomId: overrides.checkpointRoomId ?? 'H01_BELLWETHER_HUB',
    relayAnchorRoomId: overrides.relayAnchorRoomId ?? null,
    hp: overrides.hp ?? maxHp,
    maxHp,
    astrolabeTier: overrides.astrolabeTier ?? 0,
    maxUnlockedTier: overrides.maxUnlockedTier ?? 0,
    skyAlertStage: overrides.skyAlertStage ?? 'grace',
    skyHeat: overrides.skyHeat ?? 0,
    l07Choice: overrides.l07Choice ?? 'none',
    flags: overrides.flags ? { ...overrides.flags } : {},
    factions: overrides.factions
      ? { ...overrides.factions }
      : {
          ash_friars: 0,
          glasswrights: 0,
          see_of_the_choir: 0,
          the_unbound: 0,
        },
    equippedRelics: overrides.equippedRelics ? [...overrides.equippedRelics] : [],
    collectedRelics: overrides.collectedRelics ? [...overrides.collectedRelics] : [],
    residueDrop: overrides.residueDrop ?? null,
    residueCount: overrides.residueCount ?? 0,
    bossDefeated: overrides.bossDefeated ?? false,
    playTimeSec: overrides.playTimeSec ?? 0,
    updatedAtIso: overrides.updatedAtIso,
    equippedWeaponId: overrides.equippedWeaponId,
    equippedRiteId: overrides.equippedRiteId,
    unlockedWeapons: overrides.unlockedWeapons ? sanitizeStringList(overrides.unlockedWeapons) : [],
    unlockedRites: overrides.unlockedRites ? sanitizeStringList(overrides.unlockedRites) : [],
    stats: {
      level: stats.level,
      vigor: stats.vigor,
      endurance: stats.endurance,
      might: stats.might,
      resonance: stats.resonance,
    },
    discoveredRooms: discoveredRooms.length > 0 ? discoveredRooms : ['H01_BELLWETHER_HUB'],
    defeatedBosses,
    endingId: overrides.endingId ?? null,
  };
}

function resolveBrowserLocalStorage(): KeyValueStorageLike | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return null;
    }
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Versioned persistence repository backed by browser `localStorage` (or injected storage for tests).
 * All I/O calls are wrapped in try/catch to remain resilient in private browsing / sandboxed contexts.
 */
export class SaveRepository {
  private readonly storageKey: string;
  private readonly customStorage: KeyValueStorageLike | null;

  constructor(storageKey = DEFAULT_SAVE_STORAGE_KEY, storage?: KeyValueStorageLike) {
    this.storageKey = storageKey;
    this.customStorage = storage ?? null;
  }

  private getStorage(): KeyValueStorageLike | null {
    return this.customStorage ?? resolveBrowserLocalStorage();
  }

  /** Serializes and persists validated V4.0 save data. Returns `true` on success. */
  public save(data: Omit<SaveGameData, 'schemaVersion'> | SaveGameData): boolean {
    const storage = this.getStorage();
    if (!storage) return false;
    try {
      const normalized = parseSaveGameData({
        ...data,
        schemaVersion: SAVE_SCHEMA_VERSION,
        updatedAtIso: new Date().toISOString(),
      });
      if (!normalized) return false;
      storage.setItem(this.storageKey, JSON.stringify(normalized));
      return true;
    } catch {
      return false;
    }
  }

  /** Loads and validates persisted V4.0 save data, or returns `null` if absent/corrupt/outdated. */
  public load(): SaveGameData | null {
    const storage = this.getStorage();
    if (!storage) return null;
    try {
      const rawText = storage.getItem(this.storageKey);
      if (!rawText) return null;
      const parsed: unknown = JSON.parse(rawText);
      return parseSaveGameData(parsed);
    } catch {
      return null;
    }
  }

  /** Returns `true` only when a valid V4.0 save payload is currently stored. */
  public hasSave(): boolean {
    return this.load() !== null;
  }

  /** Deletes the persisted save slot cleanly. */
  public clear(): void {
    const storage = this.getStorage();
    if (!storage) return;
    try {
      storage.removeItem(this.storageKey);
    } catch {
      // Safe no-op in restricted storage environments
    }
  }
}
