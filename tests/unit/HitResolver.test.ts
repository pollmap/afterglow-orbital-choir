import { describe, expect, it } from 'vitest';
import {
  extractCombatModifiers,
  resolveEnemyHit,
  resolvePlayerHit,
  resolveRiteEffect,
} from '../../src/domain/combat/HitResolver';
import { addInterference, createInterferenceState } from '../../src/domain/combat/InterferenceCharge';
import { createStaminaState } from '../../src/domain/combat/StaminaSystem';
import { createVeilState } from '../../src/domain/combat/VeilBreakSystem';

describe('HitResolver (Unified Combat, Crits, Veil-Break, Radiation & Rites)', () => {
  it('applies class veilBreakMultiplier to Heavy/GuardCounter (not Light) and applies excommunicated_blade crits on exposure', () => {
    const baseInput = {
      baseDamage: 20,
      basePostureDamage: 20,
      baseVeilDamage: 20,
      interferenceGain: 3,
      classVeilBreakMultiplier: 1.5,
      classCritMultiplier: 1.6,
      targetHp: 500,
      targetPosture: 100,
      targetMaxPosture: 100,
      targetVeil: createVeilState(100, 180, 240),
      playerHp: 92,
      playerMaxHp: 92,
      playerInterference: createInterferenceState(100),
    };

    // Light attack does NOT multiply veil damage by classVeilBreakMultiplier by default
    const lightHit = resolvePlayerHit({ ...baseInput, attackKind: 'light' });
    expect(lightHit.finalVeilDamage).toBe(20);
    expect(lightHit.isCritical).toBe(false);
    expect(lightHit.finalHpDamage).toBe(20);

    // Heavy attack multiplies veil damage by 1.5 -> 30
    const heavyHit = resolvePlayerHit({ ...baseInput, attackKind: 'heavy' });
    expect(heavyHit.finalVeilDamage).toBe(30);

    // Backstab / staggered hit triggers classCritMultiplier (1.6x) + MORA criticalExecutionMultiplier (1.4x) + healOnCrit
    const mods = extractCombatModifiers({
      criticalExecutionMultiplier: 1.4,
      healRatioOnCritical: 0.15,
      guardCounterPostureMultiplier: 1.2,
    });
    const critHit = resolvePlayerHit({
      ...baseInput,
      attackKind: 'guard_counter',
      isBackstabOrStaggered: true,
      playerHp: 50,
      modifiers: mods,
    });
    expect(critHit.isCritical).toBe(true);
    expect(critHit.finalPostureDamage).toBe(24); // 20 * 1.2
    expect(critHit.finalHpDamage).toBe(Math.round(20 * 1.0 * 1.6 * 1.4));
    expect(critHit.healFromCrit).toBe(Math.round(92 * 0.15));
    expect(critHit.nextPlayerHp).toBe(50 + critHit.healFromCrit);
  });

  it('handles overload self-damage mitigation from ceramic_resistor during player hits', () => {
    const highInt = addInterference(createInterferenceState(100), 96).next;
    const hit = resolvePlayerHit({
      attackKind: 'heavy',
      baseDamage: 30,
      basePostureDamage: 20,
      baseVeilDamage: 10,
      interferenceGain: 6,
      classVeilBreakMultiplier: 1.0,
      targetHp: 200,
      targetPosture: 100,
      targetMaxPosture: 100,
      targetVeil: createVeilState(100, 180, 240),
      playerHp: 100,
      playerMaxHp: 100,
      playerInterference: highInt,
      modifiers: { overloadSelfDamageMultiplier: 0.4 },
    });
    expect(hit.triggeredOverload).toBe(true);
    expect(hit.overloadSelfDamage).toBe(6); // 100 * 0.15 * 0.4
    expect(hit.nextPlayerHp).toBe(94);
  });

  it('resolves enemy hits across dodge, deflect, guard, guard-break, and radiation resistance', () => {
    const baseEnemy = {
      rawDamage: 20,
      damageKind: 'physical' as const,
      parryable: true,
      playerHp: 100,
      playerMaxHp: 100,
      playerRadiationResist: 0.55,
      isInvulnerable: false,
      isDeflecting: false,
      isGuarding: false,
      playerInterference: createInterferenceState(100),
      playerStamina: createStaminaState(100),
      enemyVeil: createVeilState(100, 180, 240),
      classVeilBreakMultiplier: 1.2,
    };

    // Dodge i-frames avoid all damage
    const dodged = resolveEnemyHit({ ...baseEnemy, isInvulnerable: true });
    expect(dodged.outcome).toBe('dodged');
    expect(dodged.hpDamageTaken).toBe(0);

    // Parryable deflect deals 0 HP damage, opens GC window, and damages enemy Veil
    const deflected = resolveEnemyHit({ ...baseEnemy, isDeflecting: true });
    expect(deflected.outcome).toBe('deflected');
    expect(deflected.hpDamageTaken).toBe(0);
    expect(deflected.nextEnemyVeil!.currentIntegrity).toBeLessThan(100);

    // Unparryable hit ignores deflect
    const unparryable = resolveEnemyHit({ ...baseEnemy, isDeflecting: true, parryable: false });
    expect(unparryable.outcome).toBe('hit');
    expect(unparryable.hpDamageTaken).toBe(20);

    // Guard reduces damage to chip and opens Guard Counter window
    const guarded = resolveEnemyHit({
      ...baseEnemy,
      isGuarding: true,
      modifiers: { guardChipReduction: 0.5 },
    });
    expect(guarded.outcome).toBe('guarded');
    expect(guarded.hpDamageTaken).toBe(2); // 20 * 0.2 * 0.5
    expect(guarded.nextPlayerInterference.guardCounterWindowFrames).toBe(20);

    // Guard with insufficient stamina triggers guard_broken (no GC window)
    const guardBroken = resolveEnemyHit({
      ...baseEnemy,
      isGuarding: true,
      playerStamina: createStaminaState(5),
    });
    expect(guardBroken.outcome).toBe('guard_broken');
    expect(guardBroken.nextPlayerStamina.exhaustedFrames).toBe(60);
    expect(guardBroken.nextPlayerInterference.guardCounterWindowFrames).toBe(0);

    // Radiation damage scales with class radiationResist (55% for leaden_penitent)
    const radHit = resolveEnemyHit({ ...baseEnemy, damageKind: 'radiation', rawDamage: 20 });
    expect(radHit.outcome).toBe('hit');
    expect(radHit.hpDamageTaken).toBe(9);
  });

  it('enforces rite range, full-HP heal guard, pulse interrupt, and signalArtCostDelta', () => {
    const charged = addInterference(createInterferenceState(100), 40).next;
    const healRite = {
      kind: 'heal' as const,
      interferenceCost: 35,
      hpDamage: 0,
      postureDamage: 0,
      veilDamage: 0,
      healHp: 32,
      poiseFrames: 0,
      rangePx: 0,
      aoeRadiusPx: 0,
    };

    // Pure heal rite refuses to waste interference at full HP
    const fullHpCast = resolveRiteEffect({
      rite: healRite,
      distancePx: 500,
      classVeilBreakMultiplier: 1.15,
      playerHp: 108,
      playerMaxHp: 108,
      playerInterference: charged,
      targetHp: 500,
      targetPosture: 100,
      targetVeil: createVeilState(100, 180, 240),
    });
    expect(fullHpCast.castSucceeded).toBe(false);
    expect(fullHpCast.failureReason).toBe('already_full_hp');
    expect(fullHpCast.nextPlayerInterference.current).toBe(40);

    // Pulse rite interrupts casting boss only within range and honors signalArtCostDelta (-6)
    const pulseRite = {
      kind: 'pulse' as const,
      interferenceCost: 30,
      hpDamage: 18,
      postureDamage: 24,
      veilDamage: 45,
      healHp: 0,
      poiseFrames: 0,
      rangePx: 140,
      aoeRadiusPx: 140,
    };

    const whiff = resolveRiteEffect({
      rite: pulseRite,
      distancePx: 400,
      classVeilBreakMultiplier: 1.0,
      playerHp: 100,
      playerMaxHp: 110,
      playerInterference: charged,
      targetHp: 600,
      targetPosture: 120,
      targetVeil: createVeilState(100, 180, 240),
      targetIsInterruptibleCasting: true,
    });
    expect(whiff.castSucceeded).toBe(true);
    expect(whiff.targetInRange).toBe(false);
    expect(whiff.hpDamageDealt).toBe(0);
    expect(whiff.interruptedCast).toBe(false);

    const mods = extractCombatModifiers({ riteCostDelta: -6, veilBreakDurationBonusSec: 0.6 });
    const lowVeil = createVeilState(40, 180, 240);
    const hit = resolveRiteEffect({
      rite: pulseRite,
      distancePx: 90,
      classVeilBreakMultiplier: 1.2,
      playerHp: 100,
      playerMaxHp: 110,
      playerInterference: charged,
      targetHp: 600,
      targetPosture: 120,
      targetVeil: lowVeil,
      targetIsInterruptibleCasting: true,
      modifiers: mods,
    });
    expect(hit.castSucceeded).toBe(true);
    expect(hit.interferenceSpent).toBe(24); // 30 - 6 via signal_amp_coil riteCostDelta
    expect(hit.targetInRange).toBe(true);
    expect(hit.interruptedCast).toBe(true);
    expect(hit.veilDamageDealt).toBe(54); // 45 * 1.2 -> breaks 40 Veil
    expect(hit.veilOutcome?.justBroke).toBe(true);
    // 180f base + 0.6s (36f) veilBreakDurationBonusSec = 216f
    expect(hit.nextTargetVeil.brokenRemainingFrames).toBe(216);
    expect(hit.hpDamageDealt).toBe(27); // 18 * 1.5x broken exposure
  });
});
