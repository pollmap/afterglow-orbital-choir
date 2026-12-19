import { describe, expect, it } from 'vitest';
import {
  canAffordStamina,
  createStaminaState,
  spendStamina,
  tickStamina,
} from '../../src/domain/combat/StaminaSystem';

describe('StaminaSystem (60Hz fixed-step stamina, regen delay & exhaustion)', () => {
  it('spends stamina, enforces regen delay, and regenerates at 60Hz', () => {
    const s0 = createStaminaState(100, { regenPerSec: 30, regenDelayFrames: 3 });
    expect(canAffordStamina(s0, 22)).toBe(true);

    const spent = spendStamina(s0, 40);
    expect(spent.ok).toBe(true);
    expect(spent.exhaustedJustTriggered).toBe(false);
    expect(spent.next.current).toBe(60);
    expect(spent.next.regenDelayRemainingFrames).toBe(3);

    // Still delayed on ticks 1 and 2
    const t1 = tickStamina(spent.next);
    const t2 = tickStamina(t1);
    expect(t2.current).toBe(60);

    // On tick 3 delay hits 0 and starts regenerating 30/60 = 0.5 per tick
    const t3 = tickStamina(t2);
    expect(t3.current).toBe(60.5);
  });

  it('triggers exhaustion on depletion and slows regen until exhaustedFrames expires', () => {
    const s0 = createStaminaState(40, { regenPerSec: 60, exhaustedRegenPerSec: 18, regenDelayFrames: 0 });
    const depleted = spendStamina(s0, 40);
    expect(depleted.ok).toBe(true);
    expect(depleted.exhaustedJustTriggered).toBe(true);
    expect(depleted.next.current).toBe(0);
    expect(depleted.next.exhaustedFrames).toBeGreaterThan(0);

    // Cannot spend while exhausted
    expect(canAffordStamina(depleted.next, 1)).toBe(false);
    expect(spendStamina(depleted.next, 1).ok).toBe(false);

    // Regenerates at exhausted rate (18/60 = 0.3 per tick)
    const t1 = tickStamina(depleted.next);
    expect(t1.current).toBe(0.3);
  });

  it('supports guard-break debt exhaustion and staminaCostMultiplier from MORA circuit', () => {
    const s0 = createStaminaState(10);
    const blocked = spendStamina(s0, 20, { allowDebtExhaust: true, costMultiplier: 0.9 });
    expect(blocked.ok).toBe(true);
    expect(blocked.exhaustedJustTriggered).toBe(true);
    expect(blocked.next.current).toBe(0);
    expect(blocked.next.exhaustedFrames).toBe(60);

    const discounted = spendStamina(createStaminaState(100), 20, { costMultiplier: 0.9 });
    expect(discounted.ok).toBe(true);
    expect(discounted.next.current).toBe(82);
  });

  it('rejects invalid configs, NaN, and negative costs safely', () => {
    expect(() => createStaminaState(0)).toThrow(RangeError);
    expect(() => createStaminaState(Number.NaN)).toThrow(RangeError);
    expect(() => createStaminaState(100, { regenDelayFrames: -1 })).toThrow(RangeError);
    expect(() => tickStamina(createStaminaState(100), 0)).toThrow(RangeError);

    const s = createStaminaState(100);
    expect(canAffordStamina(s, -5)).toBe(false);
    expect(canAffordStamina(s, Number.NaN)).toBe(false);
    expect(spendStamina(s, Number.NaN).ok).toBe(false);
  });
});
