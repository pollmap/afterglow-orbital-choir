import { describe, expect, it } from 'vitest';
import {
  applyVeilDamage,
  createVeilState,
  tickVeilBreak,
  tickVeilState,
} from '../../src/domain/combat/VeilBreakSystem';

describe('VeilBreakSystem (Golden Facade -> Exposed Core & Disruption Cooldown)', () => {
  it('breaks angelic veil at 0 integrity, applies 1.5x exposure, and starts disruption resistance cooldown on recovery', () => {
    const v0 = createVeilState(100, 3, 240);
    const r1 = applyVeilDamage(v0, 60);
    expect(r1.justBroke).toBe(false);
    expect(r1.resisted).toBe(false);
    expect(r1.damageMultiplier).toBe(1.0);
    expect(r1.next.currentIntegrity).toBe(40);

    const r2 = applyVeilDamage(r1.next, 50);
    expect(r2.justBroke).toBe(true);
    expect(r2.next.isBroken).toBe(true);
    expect(r2.next.totalBreaksCount).toBe(1);
    expect(r2.damageMultiplier).toBe(1.5);

    // Hits while already broken still deal 1.5x without re-triggering justBroke
    const rWhileBroken = applyVeilDamage(r2.next, 80);
    expect(rWhileBroken.justBroke).toBe(false);
    expect(rWhileBroken.damageMultiplier).toBe(1.5);
    expect(rWhileBroken.next.totalBreaksCount).toBe(1);

    const t1 = tickVeilBreak(r2.next);
    const t2 = tickVeilBreak(t1);
    const t3 = tickVeilState(t2);
    expect(t3.isBroken).toBe(false);
    expect(t3.currentIntegrity).toBe(100);
    expect(t3.disruptionResistanceRemainingFrames).toBe(240);

    // During disruption resistance cooldown, massive veil damage is reduced by 75% and CANNOT re-shatter
    const resisted = applyVeilDamage(t3, 1000);
    expect(resisted.justBroke).toBe(false);
    expect(resisted.resisted).toBe(true);
    expect(resisted.next.isBroken).toBe(false);
    expect(resisted.next.currentIntegrity).toBe(1);

    // After 240 ticks cooldown clears, Veil can shatter again
    let cooled = resisted.next;
    for (let i = 0; i < 240; i++) cooled = tickVeilBreak(cooled);
    expect(cooled.disruptionResistanceRemainingFrames).toBe(0);

    const rSecondBreak = applyVeilDamage(cooled, 10);
    expect(rSecondBreak.justBroke).toBe(true);
    expect(rSecondBreak.next.totalBreaksCount).toBe(2);
  });

  it('guards against NaN, negative damage, and invalid VeilState configuration', () => {
    expect(() => createVeilState(0, 180)).toThrow(RangeError);
    expect(() => createVeilState(Number.NaN, 180)).toThrow(RangeError);
    expect(() => createVeilState(100, 0)).toThrow(RangeError);
    expect(() => createVeilState(100, 1.5)).toThrow(RangeError);
    expect(() => createVeilState(100, 180, -1)).toThrow(RangeError);

    const v0 = createVeilState(100, 60, 0);
    expect(applyVeilDamage(v0, Number.NaN).next.currentIntegrity).toBe(100);
    expect(applyVeilDamage(v0, -20).next.currentIntegrity).toBe(100);
    expect(applyVeilDamage(v0, 0).next.currentIntegrity).toBe(100);
    expect(tickVeilBreak(v0)).toBe(v0);
  });
});
