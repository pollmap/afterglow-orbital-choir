import { describe, expect, it } from 'vitest';
import { InputBuffer } from '../../src/domain/combat/InputBuffer';

describe('InputBuffer (60Hz 8-frame buffer)', () => {
  it('retains buffered input within window and expires after window', () => {
    const buf = new InputBuffer(8);
    buf.push('light_attack', 10);
    expect(buf.peekActions(18)).toEqual(['light_attack']);
    expect(buf.consume(18)).toBe('light_attack');
    expect(buf.consume(18)).toBeNull();

    buf.push('dodge', 20);
    expect(buf.consume(29)).toBeNull(); // expired at 28
  });

  it('consumes higher-priority defensive inputs before attacks', () => {
    const buf = new InputBuffer(8);
    buf.push('light_attack', 100);
    buf.push('deflect', 101);
    expect(buf.consume(102)).toBe('deflect');
    expect(buf.consume(102)).toBe('light_attack');
  });
});
