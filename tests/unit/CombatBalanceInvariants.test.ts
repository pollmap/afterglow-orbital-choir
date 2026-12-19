import { describe, expect, it } from 'vitest';
import { getTotalAttackFrames } from '../../src/domain/combat/AttackTimeline';
import classesData from '../../src/data/progression/starting-classes.json';
import weaponsData from '../../src/data/combat/weapons-and-rites.json';
import enemiesData from '../../src/data/enemies/vertical-slice-enemies.json';

const TICK_HZ = 60;

function calcDps(damage: number, window: { startupFrames: number; activeFrames: number; recoveryFrames: number }): number {
  const totalSec = getTotalAttackFrames(window) / TICK_HZ;
  return damage / totalSec;
}

describe('V4.0 Quantitative Combat Balance Invariants (60Hz)', () => {
  const weaponById = new Map(weaponsData.weapons.map((w) => [w.id, w]));
  const riteById = new Map(weaponsData.ritesAndMiracles.map((r) => [r.id, r]));
  const auriel = enemiesData.bosses.find((b) => b.id === 'auriel_warden_04')!;

  it('prevents heavy tank (leaden_penitent) from dominating Light DPS', () => {
    const lightDpsByClass = new Map<string, number>();
    for (const c of classesData.classes) {
      const w = weaponById.get(c.startingWeaponId)!;
      lightDpsByClass.set(c.id, calcDps(w.lightAttack.damage, w.lightAttack));
    }

    const tankDps = lightDpsByClass.get('leaden_penitent')!;
    const maxLightDps = Math.max(...lightDpsByClass.values());
    expect(tankDps).toBeLessThan(maxLightDps);
    expect(tankDps).toBeLessThan(lightDpsByClass.get('wayfarer_knight')!);
    expect(tankDps).toBeLessThan(lightDpsByClass.get('inquisitor')!);
    expect(tankDps).toBeLessThan(lightDpsByClass.get('excommunicated_blade')!);
  });

  it('prevents choir_cleric infinite heal sustain from out-healing Auriel strongest attack DPS', () => {
    const mend = riteById.get('rite_golden_mend')!;
    const cooldownSec = mend.cooldownFrames / TICK_HZ;
    const maxCooldownHealPerSec = mend.healHp / cooldownSec;

    const aurielMaxAttackDps = Math.max(...auriel.attacks.map((a) => calcDps(a.damage, a)));
    expect(maxCooldownHealPerSec).toBeLessThan(aurielMaxAttackDps);

    // Also verify interference-gated sustained heal/sec via mace light spam stays strictly below Auriel DPS
    const mace = weaponById.get('cathedral_mace')!;
    const lightCycleSec = getTotalAttackFrames(mace.lightAttack) / TICK_HZ;
    const intPerSec = mace.lightAttack.interferenceGain / lightCycleSec;
    const intGatedHealPerSec = (intPerSec / mend.interferenceCost) * mend.healHp;
    expect(intGatedHealPerSec).toBeLessThan(aurielMaxAttackDps);
  });

  it('ensures excommunicated_blade survives >=10 light attacks without self-overload and owns highest Crit DPS', () => {
    const blade = classesData.classes.find((c) => c.id === 'excommunicated_blade')!;
    const daggers = weaponById.get(blade.startingWeaponId)!;

    // 10 consecutive light attacks must remain strictly below max interference
    expect(daggers.lightAttack.interferenceGain * 10).toBeLessThan(blade.baseMaxInterference);

    // All weapons follow 03_COMBAT_SPEC: light attacks grant low interference (<= 4)
    for (const w of weaponsData.weapons) {
      expect(w.lightAttack.interferenceGain).toBeLessThanOrEqual(4);
      expect(w.lightAttack.interferenceGain).toBeGreaterThanOrEqual(1);
    }

    // Excommunicated Blade owns the highest Crit Light DPS across all 6 classes
    const critDpsList = classesData.classes.map((c) => {
      const w = weaponById.get(c.startingWeaponId)!;
      return { id: c.id, critDps: calcDps(w.lightAttack.damage, w.lightAttack) * c.critMultiplier };
    });
    const topCrit = critDpsList.reduce((best, cur) => (cur.critDps > best.critDps ? cur : best));
    expect(topCrit.id).toBe('excommunicated_blade');
  });

  it('prevents star_reader from shattering Auriel 100 Veil in 3 light attacks alone', () => {
    const starReader = classesData.classes.find((c) => c.id === 'star_reader')!;
    const rapier = weaponById.get(starReader.startingWeaponId)!;

    expect(starReader.veilBreakAppliesTo).toBeDefined();
    expect(starReader.veilBreakAppliesTo).not.toContain('light');
    // Even 3 light hits deal only 3 * 12 = 36 << 100 Veil
    expect(rapier.lightAttack.veilDamage * 3).toBeLessThan(auriel.maxVeil);
    // Even if multiplied by class veilBreakMultiplier (1.35), 3 lights still cannot break 100 Veil
    expect(Math.round(rapier.lightAttack.veilDamage * starReader.veilBreakMultiplier) * 3).toBeLessThan(auriel.maxVeil);
  });

  it('enforces realistic Auriel boss HP (>=1000, >14s sustained pure-light TTK) and Phase 2 Pulse counterplay', () => {
    expect(auriel.maxHp).toBeGreaterThanOrEqual(1000);

    for (const c of classesData.classes) {
      const w = weaponById.get(c.startingWeaponId)!;
      const pureLightDps = calcDps(w.lightAttack.damage, w.lightAttack);
      const sustainedLightTtkSec = auriel.maxHp / pureLightDps;
      expect(sustainedLightTtkSec).toBeGreaterThan(14);
    }

    const railSurge = auriel.attacks.find((a) => a.id === 'hallowed_rail_surge')!;
    expect(railSurge).toBeDefined();
    expect(railSurge.phaseMin).toBe(2);
    expect(railSurge.tickIntervalFrames).toBeGreaterThan(0);
    expect(railSurge.interruptibleByPulse).toBe(true);
    expect(railSurge.pulseInterruptStaggerFrames).toBeGreaterThanOrEqual(120);
  });
});
