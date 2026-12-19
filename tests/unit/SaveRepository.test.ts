import { describe, expect, it } from 'vitest';
import {
  createDefaultSaveData,
  DEFAULT_SAVE_STORAGE_KEY,
  parseSaveGameData,
  SAVE_SCHEMA_VERSION,
  SaveRepository,
  type KeyValueStorageLike,
} from '../../src/infrastructure/save/SaveRepository';

function createMemoryStorage(initial: Record<string, string> = {}): KeyValueStorageLike {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value);
    },
    removeItem: (key) => {
      store.delete(key);
    },
  };
}

describe('SaveRepository & parseSaveGameData (V4.0 Extended Schema, Migration & Corrupt Input Defense)', () => {
  it('creates default V4.0 save payload and persists/loads/clears cleanly via SaveRepository', () => {
    const storage = createMemoryStorage();
    const repo = new SaveRepository(DEFAULT_SAVE_STORAGE_KEY, storage);

    expect(repo.hasSave()).toBe(false);
    expect(repo.load()).toBeNull();

    const defaults = createDefaultSaveData();
    expect(defaults.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(defaults.roomId).toBe('H01_BELLWETHER_HUB');
    expect(defaults.stats).toEqual({ level: 1, vigor: 1, endurance: 1, might: 1, resonance: 1 });
    expect(defaults.discoveredRooms).toEqual(['H01_BELLWETHER_HUB']);
    expect(defaults.defeatedBosses).toEqual([]);
    expect(defaults.unlockedWeapons).toEqual([]);
    expect(defaults.unlockedRites).toEqual([]);
    expect(defaults.endingId).toBeNull();

    expect(repo.save(defaults)).toBe(true);
    expect(repo.hasSave()).toBe(true);

    const loaded = repo.load();
    expect(loaded).not.toBeNull();
    expect(loaded!.schemaVersion).toBe('4.0');
    expect(loaded!.classId).toBe('wayfarer_knight');
    expect(typeof loaded!.updatedAtIso).toBe('string');

    repo.clear();
    expect(repo.hasSave()).toBe(false);
    expect(repo.load()).toBeNull();
  });

  it('round-trips all extended V4.0 campaign fields (weapons, rites, stats, discoveredRooms, defeatedBosses, endingId)', () => {
    const storage = createMemoryStorage();
    const repo = new SaveRepository('custom_slot', storage);

    const extended = createDefaultSaveData({
      classId: 'inquisitor',
      roomId: 'C01_CROWN_DOWNLINK',
      doorId: 'spawn_crown',
      checkpointRoomId: 'A04_HIGH_VIADUCT',
      relayAnchorRoomId: 'G01_ORCHARD_CANOPY',
      hp: 158,
      maxHp: 170,
      astrolabeTier: 3,
      maxUnlockedTier: 3,
      skyAlertStage: 'pruning',
      skyHeat: 84,
      l07Choice: 'restore',
      residueCount: 1420,
      bossDefeated: true,
      playTimeSec: 3625.5,
      equippedWeaponId: 'sunblade_relic',
      equippedRiteId: 'chorus_of_ash',
      unlockedWeapons: ['inquisitor_halberd', 'sunblade_relic', 'inquisitor_halberd'],
      unlockedRites: ['censure_bolt', 'chorus_of_ash'],
      stats: { level: 11, vigor: 6, endurance: 3, might: 4, resonance: 2 },
      discoveredRooms: ['H01_BELLWETHER_HUB', 'L04_BELFRY_ALTAR', 'C01_CROWN_DOWNLINK', 'H01_BELLWETHER_HUB'],
      defeatedBosses: ['auriel_warden_04', 'drainer_02', 'orchard_prime', 'vigil_nexus', 'golden_shepherd_crown'],
      endingId: 'breaking_enclosure',
    });

    expect(repo.save(extended)).toBe(true);
    const loaded = repo.load()!;
    expect(loaded).not.toBeNull();
    expect(loaded.equippedWeaponId).toBe('sunblade_relic');
    expect(loaded.equippedRiteId).toBe('chorus_of_ash');
    expect(loaded.unlockedWeapons).toEqual(['inquisitor_halberd', 'sunblade_relic']);
    expect(loaded.unlockedRites).toEqual(['censure_bolt', 'chorus_of_ash']);
    // 1 + (6-1) + (3-1) + (4-1) + (2-1) = 12 (authoritatively recomputed from attributes)
    expect(loaded.stats).toEqual({ level: 12, vigor: 6, endurance: 3, might: 4, resonance: 2 });
    expect(loaded.discoveredRooms).toEqual(['H01_BELLWETHER_HUB', 'L04_BELFRY_ALTAR', 'C01_CROWN_DOWNLINK']);
    expect(loaded.defeatedBosses).toEqual([
      'auriel_warden_04',
      'drainer_02',
      'orchard_prime',
      'vigil_nexus',
      'golden_shepherd_crown',
    ]);
    expect(loaded.endingId).toBe('breaking_enclosure');
  });

  it('migrates minimal legacy V4.0 saves without extended fields and backfills discoveredRooms, stats, and defeatedBosses from flags', () => {
    const legacyHubPayload = {
      schemaVersion: '4.0',
      classId: 'star_reader',
      roomId: 'H01_BELLWETHER_HUB',
      doorId: 'spawn_hub',
      checkpointRoomId: 'H01_BELLWETHER_HUB',
      relayAnchorRoomId: null,
      hp: 95,
      maxHp: 95,
      astrolabeTier: 1,
      maxUnlockedTier: 1,
      skyAlertStage: 'grace',
      skyHeat: 12,
      l07Choice: 'none',
      flags: { flag_spoke_marcus_intro: true },
      factions: { ash_friars: 10 },
      equippedRelics: [],
      collectedRelics: [],
      residueDrop: null,
      residueCount: 50,
      bossDefeated: false,
      playTimeSec: 120,
    };

    const migratedHub = parseSaveGameData(legacyHubPayload)!;
    expect(migratedHub).not.toBeNull();
    expect(migratedHub.discoveredRooms).toEqual(['H01_BELLWETHER_HUB']);
    expect(migratedHub.stats).toEqual({ level: 1, vigor: 1, endurance: 1, might: 1, resonance: 1 });
    expect(migratedHub.unlockedWeapons).toEqual([]);
    expect(migratedHub.unlockedRites).toEqual([]);
    expect(migratedHub.equippedWeaponId).toBeUndefined();
    expect(migratedHub.equippedRiteId).toBeUndefined();
    expect(migratedHub.defeatedBosses).toEqual([]);
    expect(migratedHub.endingId).toBeNull();

    const legacyFieldPayload = {
      ...legacyHubPayload,
      roomId: 'F03_PUMP_CONDUIT',
      bossDefeated: true,
      flags: {
        flag_auriel_defeated: true,
        flag_drainer_defeated: true,
        flag_orchard_defeated: true,
        flag_vigil_defeated: true,
        flag_crown_defeated: true,
      },
    };

    const storage = createMemoryStorage({
      [DEFAULT_SAVE_STORAGE_KEY]: JSON.stringify(legacyFieldPayload),
    });
    const repo = new SaveRepository(DEFAULT_SAVE_STORAGE_KEY, storage);
    const migratedField = repo.load()!;
    expect(migratedField).not.toBeNull();
    expect(migratedField.discoveredRooms).toEqual(['H01_BELLWETHER_HUB', 'F03_PUMP_CONDUIT']);
    expect(migratedField.defeatedBosses).toEqual([
      'auriel_warden_04',
      'drainer_02',
      'orchard_prime',
      'vigil_nexus',
      'golden_shepherd_crown',
    ]);
  });

  it('rejects malformed payloads and out-of-contract schema versions cleanly', () => {
    expect(parseSaveGameData(null)).toBeNull();
    expect(parseSaveGameData([])).toBeNull();
    expect(parseSaveGameData('corrupt')).toBeNull();
    expect(parseSaveGameData({ schemaVersion: '3.0' })).toBeNull();

    const validBase = createDefaultSaveData();
    expect(parseSaveGameData({ ...validBase, classId: '' })).toBeNull();
    expect(parseSaveGameData({ ...validBase, roomId: '' })).toBeNull();
    expect(parseSaveGameData({ ...validBase, checkpointRoomId: '' })).toBeNull();
    expect(parseSaveGameData({ ...validBase, maxHp: 0 })).toBeNull();
    expect(parseSaveGameData({ ...validBase, hp: Number.NaN })).toBeNull();
    expect(parseSaveGameData({ ...validBase, astrolabeTier: 4 })).toBeNull();
    expect(parseSaveGameData({ ...validBase, skyAlertStage: 'alert' })).toBeNull();
    expect(parseSaveGameData({ ...validBase, l07Choice: 'burn' })).toBeNull();
    expect(parseSaveGameData({ ...validBase, bossDefeated: 'true' })).toBeNull();

    const corruptJsonStorage = createMemoryStorage({
      [DEFAULT_SAVE_STORAGE_KEY]: '{not-valid-json',
    });
    const repo = new SaveRepository(DEFAULT_SAVE_STORAGE_KEY, corruptJsonStorage);
    expect(repo.load()).toBeNull();
    expect(repo.hasSave()).toBe(false);
  });

  it('sanitizes and clamps corrupted optional/numeric fields without crashing', () => {
    const dirty = {
      ...createDefaultSaveData(),
      hp: 9999,
      maxHp: 120.4,
      astrolabeTier: 2,
      maxUnlockedTier: 0,
      skyHeat: 150,
      residueCount: -40,
      playTimeSec: -10,
      relayAnchorRoomId: 123,
      equippedWeaponId: '',
      equippedRiteId: 42,
      endingId: '',
      unlockedWeapons: ['blade_a', '', 123, null, 'blade_a'],
      unlockedRites: [false, 'rite_b', '', 'rite_b'],
      discoveredRooms: [null, '', 'L01_OUTER_GATE', 'L01_OUTER_GATE'],
      defeatedBosses: ['', 99, 'drainer_02', 'drainer_02'],
      stats: { level: 999, vigor: -5, endurance: 3.9, might: 99, resonance: Number.NaN },
      flags: { valid_flag: true, bad_flag: 'yes', num_flag: 1 },
      factions: { ash_friars: 15, corrupt: Number.POSITIVE_INFINITY, str: 'bad' },
      equippedRelics: [
        { componentId: 'comp_ok', x: 1.9, y: 2.1 },
        { componentId: '', x: 0, y: 0 },
        'bad_item',
      ],
      residueDrop: { roomId: 'L01_OUTER_GATE', x: 10, y: 20, amount: -5 },
    };

    const sanitized = parseSaveGameData(dirty)!;
    expect(sanitized).not.toBeNull();
    expect(sanitized.maxHp).toBe(120);
    expect(sanitized.hp).toBe(120);
    expect(sanitized.maxUnlockedTier).toBe(2);
    expect(sanitized.skyHeat).toBe(100);
    expect(sanitized.residueCount).toBe(0);
    expect(sanitized.playTimeSec).toBe(0);
    expect(sanitized.relayAnchorRoomId).toBeNull();
    expect(sanitized.equippedWeaponId).toBeUndefined();
    expect(sanitized.equippedRiteId).toBeUndefined();
    expect(sanitized.endingId).toBeNull();
    expect(sanitized.unlockedWeapons).toEqual(['blade_a']);
    expect(sanitized.unlockedRites).toEqual(['rite_b']);
    expect(sanitized.discoveredRooms).toEqual(['L01_OUTER_GATE']);
    expect(sanitized.defeatedBosses).toEqual(['drainer_02']);
    // vigor: -5->1, endurance: 3.9->3, might: 99->50, resonance: NaN->1 => level = 1 + 0 + 2 + 49 + 0 = 52
    expect(sanitized.stats).toEqual({ level: 52, vigor: 1, endurance: 3, might: 50, resonance: 1 });
    expect(sanitized.flags).toEqual({ valid_flag: true });
    expect(sanitized.factions).toEqual({ ash_friars: 15 });
    expect(sanitized.equippedRelics).toEqual([{ componentId: 'comp_ok', x: 1, y: 2 }]);
    expect(sanitized.residueDrop).toBeNull();
  });

  it('handles storage exceptions gracefully in restricted browser contexts', () => {
    const throwingStorage: KeyValueStorageLike = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {
        throw new Error('SecurityError');
      },
    };
    const repo = new SaveRepository(DEFAULT_SAVE_STORAGE_KEY, throwingStorage);
    expect(repo.save(createDefaultSaveData())).toBe(false);
    expect(repo.load()).toBeNull();
    expect(repo.hasSave()).toBe(false);
    expect(() => repo.clear()).not.toThrow();
  });
});
