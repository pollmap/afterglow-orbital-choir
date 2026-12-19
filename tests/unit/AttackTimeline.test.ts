import { describe, expect, it } from 'vitest';
import { getAttackPhase, isHitboxActive } from '../../src/domain/combat/AttackTimeline';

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
  });

  it('activates hitbox only during the active window', () => {
    expect(isHitboxActive(attack, 7)).toBe(false);
    expect(isHitboxActive(attack, 8)).toBe(true);
    expect(isHitboxActive(attack, 11)).toBe(true);
    expect(isHitboxActive(attack, 12)).toBe(false);
  });

  it('rejects invalid frame inputs', () => {
    expect(() => getAttackPhase(attack, -1)).toThrow(RangeError);
    expect(() => getAttackPhase(attack, 1.5)).toThrow(RangeError);
  });
});
