import { describe, expect, it } from 'vitest';
import { applyVeilDamage, createVeilState, tickVeilState } from '../../src/domain/combat/VeilBreakSystem';

describe('VeilBreakSystem (Golden Facade -> Exposed Mechanical Core)', () => {
  it('breaks angelic veil at 0 integrity and applies 1.5x damage multiplier during exposure', () => {
    const v0 = createVeilState(100, 3);
    const r1 = applyVeilDamage(v0, 60);
    expect(r1.justBroke).toBe(false);
    expect(r1.damageMultiplier).toBe(1.0);
    expect(r1.next.currentIntegrity).toBe(40);

    const r2 = applyVeilDamage(r1.next, 50);
    expect(r2.justBroke).toBe(true);
    expect(r2.next.isBroken).toBe(true);
    expect(r2.next.totalBreaksCount).toBe(1);
    expect(r2.damageMultiplier).toBe(1.5);

    const t1 = tickVeilState(r2.next);
    const t2 = tickVeilState(t1);
    const t3 = tickVeilState(t2);
    expect(t3.isBroken).toBe(false);
    expect(t3.currentIntegrity).toBe(100);
  });
});
