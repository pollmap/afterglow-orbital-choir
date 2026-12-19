import { describe, expect, it } from 'vitest';
import {
  advanceCombo,
  computeChargedHeavyMultiplier,
  createComboState,
  DEFAULT_COMBO_WINDOW_FRAMES,
  getComboMultipliers,
  MAX_HEAVY_CHARGE_FRAMES,
  PLUNGE_SPEC,
  resetCombo,
  tickComboWindow,
} from '../../src/domain/combat/ComboSystem';
import { resolvePlayerHit } from '../../src/domain/combat/HitResolver';
import { createInterferenceState } from '../../src/domain/combat/InterferenceCharge';
import { createVeilState } from '../../src/domain/combat/VeilBreakSystem';

describe('ComboSystem & Deep Combat Multipliers', () => {
  it('advances 3-hit light combo 0 -> 1 -> 2 -> 0 with exact damage/posture/veil multipliers', () => {
    const s0 = createComboState();
    const r1 = advanceCombo(s0, DEFAULT_COMBO_WINDOW_FRAMES);
    expect(r1.currentStep).toBe(0);
    expect(r1.multipliers).toEqual({
      step: 0,
      damageMultiplier: 1.0,
      postureMultiplier: 1.0,
      veilMultiplier: 1.0,
    });
    expect(r1.next.step).toBe(1);
    expect(r1.next.windowRemainingFrames).toBe(DEFAULT_COMBO_WINDOW_FRAMES);

    const r2 = advanceCombo(r1.next, DEFAULT_COMBO_WINDOW_FRAMES);
    expect(r2.currentStep).toBe(1);
    expect(r2.multipliers).toEqual({
      step: 1,
      damageMultiplier: 1.12,
      postureMultiplier: 1.15,
      veilMultiplier: 1.0,
    });
    expect(r2.next.step).toBe(2);

    const r3 = advanceCombo(r2.next, DEFAULT_COMBO_WINDOW_FRAMES);
    expect(r3.currentStep).toBe(2);
    expect(r3.multipliers).toEqual({
      step: 2,
      damageMultiplier: 1.32,
      postureMultiplier: 1.35,
      veilMultiplier: 1.25,
    });
    expect(r3.next.step).toBe(0);
    expect(r3.next.windowRemainingFrames).toBe(0);
  });

  it('expires combo window cleanly on tickComboWindow and resetCombo', () => {
    const s1 = advanceCombo(createComboState(), 10).next;
    const mid = tickComboWindow(s1, 6);
    expect(mid.step).toBe(1);
    expect(mid.windowRemainingFrames).toBe(4);

    const expired = tickComboWindow(mid, 4);
    expect(expired.step).toBe(0);
    expect(expired.windowRemainingFrames).toBe(0);

    // Advancing after expiry restarts at step 0
    const restart = advanceCombo(expired);
    expect(restart.currentStep).toBe(0);
    expect(getComboMultipliers(2).damageMultiplier).toBe(1.32);
    expect(resetCombo()).toEqual({ step: 0, windowRemainingFrames: 0 });
  });

  it('computes charged heavy multipliers from 1.0x up to 1.55x dmg / 1.65x posture+veil', () => {
    const uncharged = computeChargedHeavyMultiplier(0, MAX_HEAVY_CHARGE_FRAMES);
    expect(uncharged.chargeRatio).toBe(0);
    expect(uncharged.damageMultiplier).toBe(1.0);
    expect(uncharged.postureMultiplier).toBe(1.0);
    expect(uncharged.veilMultiplier).toBe(1.0);

    const full = computeChargedHeavyMultiplier(MAX_HEAVY_CHARGE_FRAMES, MAX_HEAVY_CHARGE_FRAMES);
    expect(full.chargeRatio).toBe(1);
    expect(full.damageMultiplier).toBe(1.55);
    expect(full.postureMultiplier).toBe(1.65);
    expect(full.veilMultiplier).toBe(1.65);

    // Clamps above maxChargeFrames
    const over = computeChargedHeavyMultiplier(200, MAX_HEAVY_CHARGE_FRAMES);
    expect(over.chargeRatio).toBe(1);
    expect(over.damageMultiplier).toBe(1.55);
  });

  it('exposes PLUNGE_SPEC and resolves plunge & riposte attacks in HitResolver', () => {
    expect(PLUNGE_SPEC).toEqual({
      dmgMult: 1.5,
      postureMult: 1.75,
      veilMult: 1.5,
      aoeRadiusPx: 96,
    });

    const baseInput = {
      baseDamage: 20,
      basePostureDamage: 20,
      baseVeilDamage: 20,
      interferenceGain: 3,
      classVeilBreakMultiplier: 1.0,
      classCritMultiplier: 1.5,
      targetHp: 500,
      targetPosture: 100,
      targetMaxPosture: 100,
      targetVeil: createVeilState(100, 180, 240),
      playerHp: 100,
      playerMaxHp: 100,
      playerInterference: createInterferenceState(100),
    };

    const plunge = resolvePlayerHit({ ...baseInput, attackKind: 'plunge' });
    expect(plunge.finalHpDamage).toBe(30); // 20 * 1.5
    expect(plunge.finalPostureDamage).toBe(35); // 20 * 1.75
    expect(plunge.finalVeilDamage).toBe(30); // 20 * 1.5
    expect(plunge.hitStopFrames).toBe(7);

    const riposte = resolvePlayerHit({
      ...baseInput,
      attackKind: 'riposte',
      modifiers: { criticalExecutionMultiplier: 1.4 },
    });
    expect(riposte.isCritical).toBe(true);
    expect(riposte.hitStopFrames).toBe(9);
    // 20 * 2.4 * 1.5 * 1.4 = 100.8 -> 101
    expect(riposte.finalHpDamage).toBe(Math.round(20 * 2.4 * 1.5 * 1.4));
  });
});
