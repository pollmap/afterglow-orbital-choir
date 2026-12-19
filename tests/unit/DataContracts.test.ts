import { describe, expect, it } from 'vitest';
import classesData from '../../src/data/progression/starting-classes.json';
import factionsData from '../../src/data/factions/human-factions.json';
import weaponsData from '../../src/data/combat/weapons-and-rites.json';
import enemiesData from '../../src/data/enemies/vertical-slice-enemies.json';
import loreData from '../../src/data/lore/astrolabe-diagnostic-tiers.json';

describe('V4.0 Gilded Enclosure Data Contracts Integrity', () => {
  it('defines 6 playable starting classes mapped to valid weapons and rites', () => {
    expect(classesData.classes.length).toBe(6);
    const weaponIds = new Set(weaponsData.weapons.map((w) => w.id));
    const riteIds = new Set(weaponsData.ritesAndMiracles.map((r) => r.id));
    for (const c of classesData.classes) {
      expect(weaponIds.has(c.startingWeaponId)).toBe(true);
      expect(riteIds.has(c.startingRiteId)).toBe(true);
    }
  });

  it('defines 7 distinct human factions spanning blind devotion, complicity, and rebellion', () => {
    expect(factionsData.factions.length).toBe(7);
    const awarenessSet = new Set(factionsData.factions.map((f) => f.truthAwareness));
    expect(awarenessSet.has('blind_devotion')).toBe(true);
    expect(awarenessSet.has('full_complicity')).toBe(true);
    expect(awarenessSet.has('rebellious_truth')).toBe(true);
  });

  it('defines Boss 1 Auriel (WARDEN-04) with Veil Integrity and Phase 2 Pulse counterplay', () => {
    const auriel = enemiesData.bosses.find((b) => b.id === 'auriel_warden_04');
    expect(auriel).toBeDefined();
    expect(auriel!.maxVeilIntegrity).toBe(100);
    expect(auriel!.phase2HpRatio).toBe(0.6);
    const p2Pulse = auriel!.attacks.find((a) => a.phaseMin === 2 && a.interruptibleByPulse);
    expect(p2Pulse).toBeDefined();
  });

  it('provides distinct Tier 0 scripture vs Tier 3 decoded labels for Astrolabe diagnostics', () => {
    expect(loreData.entries.length).toBeGreaterThanOrEqual(5);
    for (const e of loreData.entries) {
      expect(e.tier0.title).not.toBe(e.tier3.title);
    }
  });
});
