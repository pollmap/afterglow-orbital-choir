import { describe, expect, it } from 'vitest';
import { InputBuffer } from '../../src/domain/combat/InputBuffer';

describe('InputBuffer (60Hz exact 8-tick half-open buffer)', () => {
  it('retains buffered input for exactly 8 ticks [pushTick, pushTick + 8) and expires at pushTick + 8', () => {
    const buf = new InputBuffer(8);
    buf.push('light_attack', 10);
    // Valid on ticks 10..17 (8 ticks total)
    expect(buf.peekActions(10)).toEqual(['light_attack']);
    expect(buf.peekActions(17)).toEqual(['light_attack']);
    // Expires at tick 18 (10 + 8) — fixes prior 9-tick off-by-one bug
    expect(buf.peekActions(18)).toEqual([]);
    expect(buf.consume(18)).toBeNull();

    buf.push('dodge', 20);
    expect(buf.consume(27)).toBe('dodge');
    expect(buf.consume(27)).toBeNull();
  });

  it('consumes higher-priority defensive inputs and clears stale lower-priority inputs', () => {
    const buf = new InputBuffer(8);
    buf.push('jump', 100);
    buf.push('light_attack', 100);
    buf.push('rite', 100);
    buf.push('deflect', 101);

    expect(buf.consume(102)).toBe('deflect');
    // Lower-priority stale entries (rite, light_attack, jump) must be cleared to prevent surprise auto-fire
    expect(buf.peekActions(102)).toEqual([]);
    expect(buf.consume(102)).toBeNull();
  });

  it('preserves higher-priority unexecutable inputs when a lower-priority action executes', () => {
    const buf = new InputBuffer(8);
    buf.push('dodge', 10);
    buf.push('light_attack', 10);
    buf.push('jump', 10);

    // Dodge is on cooldown, so light_attack executes; jump (lower) is cleared, dodge (higher) stays buffered
    const chosen = buf.consume(11, (action) => action !== 'dodge');
    expect(chosen).toBe('light_attack');
    expect(buf.peekActions(11)).toEqual(['dodge']);
    expect(buf.consume(12)).toBe('dodge');
  });

  it('refreshes expiry when pushing duplicate action and supports clear() and custom windows', () => {
    const buf = new InputBuffer(4);
    buf.push('rite', 10, 3); // expires at 13
    buf.push('rite', 12, 5); // refreshed to expire at 17
    expect(buf.peekActions(16)).toEqual(['rite']);
    expect(buf.peekActions(17)).toEqual([]);

    buf.push('heavy_attack', 20);
    buf.clear();
    expect(buf.peekActions(20)).toEqual([]);
  });

  it('rejects invalid windowFrames and negative/non-integer ticks', () => {
    expect(() => new InputBuffer(0)).toThrow(RangeError);
    expect(() => new InputBuffer(-2)).toThrow(RangeError);
    expect(() => new InputBuffer(2.5)).toThrow(RangeError);

    const buf = new InputBuffer(8);
    expect(() => buf.push('light_attack', -1)).toThrow(RangeError);
    expect(() => buf.push('light_attack', 1.5)).toThrow(RangeError);
    expect(() => buf.push('light_attack', 10, 0)).toThrow(RangeError);
    expect(() => buf.push('light_attack', 10, -4)).toThrow(RangeError);
    expect(() => buf.push('light_attack', 10, Number.NaN)).toThrow(RangeError);
    expect(() => buf.prune(-1)).toThrow(RangeError);
  });
});
