import { describe, expect, it } from 'vitest';
import {
  applyLevelUp,
  canLevelUp,
  computeDerivedStats,
  createInitialLevelStats,
  getLevelFromStats,
  getNextLevelCost,
  MAX_ATTRIBUTE_LEVEL,
  sanitizeLevelStats,
} from '../../src/domain/progression/LevelingSystem';

describe('LevelingSystem (Remnant Cost Curve & Derived Attribute Scaling)', () => {
  it('computes level and exponential Remnant cost accurately', () => {
    const s1 = createInitialLevelStats();
    expect(s1).toEqual({ level: 1, vigor: 1, endurance: 1, might: 1, resonance: 1 });
    expect(getLevelFromStats(s1)).toBe(1);
    expect(getNextLevelCost(1)).toBe(80);
    expect(getNextLevelCost(2)).toBe(Math.round(80 * 1.22));
    expect(getNextLevelCost(5)).toBe(Math.round(80 * Math.pow(1.22, 4)));
  });

  it('spends residue and scales derived HP, Stamina, Might, Interference, and Rite Power', () => {
    let stats = createInitialLevelStats();
    let residue = 500;

    const fail = applyLevelUp(stats, 'vigor', 50);
    expect(fail.ok).toBe(false);
    expect(fail.reason).toBe('insufficient_residue');
    expect(fail.nextResidue).toBe(50);

    const upVigor = applyLevelUp(stats, 'vigor', residue);
    expect(upVigor.ok).toBe(true);
    expect(upVigor.cost).toBe(80);
    expect(upVigor.nextResidue).toBe(420);
    expect(upVigor.nextStats.level).toBe(2);
    expect(upVigor.nextStats.vigor).toBe(2);

    stats = upVigor.nextStats;
    residue = upVigor.nextResidue;

    const upEndurance = applyLevelUp(stats, 'endurance', residue);
    expect(upEndurance.ok).toBe(true);
    stats = upEndurance.nextStats;
    residue = upEndurance.nextResidue;

    const upMight = applyLevelUp(stats, 'might', residue);
    expect(upMight.ok).toBe(true);
    stats = upMight.nextStats;
    residue = upMight.nextResidue;

    const upRes = applyLevelUp(stats, 'resonance', residue);
    expect(upRes.ok).toBe(true);
    stats = upRes.nextStats;

    const derived = computeDerivedStats(
      { baseHp: 110, baseStamina: 100, baseMaxInterference: 100 },
      stats,
    );
    expect(derived.maxHp).toBe(122); // 110 + 1 * 12
    expect(derived.maxStamina).toBe(107); // 100 + 1 * 7
    expect(derived.mightMultiplier).toBe(1.06); // 1 + 1 * 0.06
    expect(derived.maxInterference).toBe(108); // 100 + 1 * 8
    expect(derived.ritePowerMultiplier).toBe(1.05); // 1 + 1 * 0.05
  });

  it('enforces attribute cap (50) and sanitizes untrusted save stats', () => {
    const capped = sanitizeLevelStats({ vigor: 99, endurance: -4, might: 5, resonance: 'bad' });
    expect(capped.vigor).toBe(MAX_ATTRIBUTE_LEVEL);
    expect(capped.endurance).toBe(1);
    expect(capped.might).toBe(5);
    expect(capped.resonance).toBe(1);
    expect(capped.level).toBe(1 + 49 + 0 + 4 + 0);

    const check = canLevelUp(capped, 'vigor', 999999);
    expect(check.canUpgrade).toBe(false);
    expect(check.reason).toBe('max_attribute_reached');
  });
});
