import { describe, expect, it } from 'vitest';
import {
  getAttackPhase,
  getTotalAttackFrames,
  isHitboxActive,
  validateAttackWindow,
} from '../../src/domain/combat/AttackTimeline';

const attack = { startupFrames: 8, activeFrames: 4, recoveryFrames: 16 };

describe('AttackTimeline', () => {
  it('separates startup, active, recovery and complete frames', () => {
    expect(getAttackPhase(attack, 0)).toBe('startup');
    expect(getAttackPhase(attack, 7)).toBe('startup');
    expect(getAttackPhase(attack, 8)).toBe('active');
    expect(getAttackPhase(attack, 11)).toBe('active');
    expect(getAttackPhase(attack, 12)).toBe('recovery');
    expect(getAttackPhase(attack, 27)).toBe('recovery');
    expect(getAttackPhase(attack, 28)).toBe('complete');
    expect(getTotalAttackFrames(attack)).toBe(28);
  });

  it('activates hitbox only during the active window', () => {
    expect(isHitboxActive(attack, 7)).toBe(false);
    expect(isHitboxActive(attack, 8)).toBe(true);
    expect(isHitboxActive(attack, 11)).toBe(true);
    expect(isHitboxActive(attack, 12)).toBe(false);
  });

  it('handles zero-duration phases cleanly', () => {
    const instant = { startupFrames: 0, activeFrames: 2, recoveryFrames: 0 };
    expect(getTotalAttackFrames(instant)).toBe(2);
    expect(getAttackPhase(instant, 0)).toBe('active');
    expect(getAttackPhase(instant, 2)).toBe('complete');

    const empty = { startupFrames: 0, activeFrames: 0, recoveryFrames: 0 };
    expect(getAttackPhase(empty, 0)).toBe('complete');
    expect(isHitboxActive(empty, 0)).toBe(false);
  });

  it('rejects negative, fractional, NaN, and Infinite inputs for elapsedFrames and AttackWindow', () => {
    expect(() => getAttackPhase(attack, -1)).toThrow(RangeError);
    expect(() => getAttackPhase(attack, 1.5)).toThrow(RangeError);
    expect(() => getAttackPhase(attack, Number.NaN)).toThrow(RangeError);
    expect(() => getAttackPhase(attack, Number.POSITIVE_INFINITY)).toThrow(RangeError);

    expect(() => validateAttackWindow({ startupFrames: -1, activeFrames: 4, recoveryFrames: 10 })).toThrow(RangeError);
    expect(() => validateAttackWindow({ startupFrames: 4, activeFrames: -2, recoveryFrames: 10 })).toThrow(RangeError);
    expect(() => validateAttackWindow({ startupFrames: 4, activeFrames: 2, recoveryFrames: -1 })).toThrow(RangeError);
    expect(() => validateAttackWindow({ startupFrames: 4.5, activeFrames: 2, recoveryFrames: 10 })).toThrow(RangeError);
    expect(() => validateAttackWindow({ startupFrames: Number.NaN, activeFrames: 2, recoveryFrames: 10 })).toThrow(
      RangeError,
    );
    expect(() => getTotalAttackFrames({ startupFrames: 4, activeFrames: Number.POSITIVE_INFINITY, recoveryFrames: 8 })).toThrow(
      RangeError,
    );
  });
});
