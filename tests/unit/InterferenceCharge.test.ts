import { describe, expect, it } from 'vitest';
import {
  addInterference,
  consumeGuardCounterWindow,
  createInterferenceState,
  openGuardCounterWindow,
  resolveDeflect,
  spendInterference,
  tickInterferenceTimers,
  tickPassiveDecay,
} from '../../src/domain/combat/InterferenceCharge';

describe('InterferenceCharge, Deflect, GuardCounter & Passive Decay', () => {
  it('rejects non-positive or NaN max interference to prevent div-by-zero', () => {
    expect(() => createInterferenceState(0)).toThrow(RangeError);
    expect(() => createInterferenceState(-10)).toThrow(RangeError);
    expect(() => createInterferenceState(Number.NaN)).toThrow(RangeError);
    expect(() => createInterferenceState(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });

  it('triggers overload stun at exact sum >= max and preserves stun on subsequent gains (no 1-frame stun-break)', () => {
    const s0 = createInterferenceState(100);
    const { next: s1, triggeredOverload: ov1 } = addInterference(s0, 99);
    expect(ov1).toBe(false);
    expect(s1.current).toBe(99);

    // Exact 100 boundary triggers overload
    const { next: s2, triggeredOverload: ov2 } = addInterference(s1, 1);
    expect(ov2).toBe(true);
    expect(s2.isOverloaded).toBe(true);
    expect(s2.overloadStunFrames).toBe(42);
    expect(s2.current).toBe(40);

    // Adding a small amount while already overloaded must NOT clear isOverloaded
    const { next: s3, triggeredOverload: ov3 } = addInterference(s2, 10);
    expect(ov3).toBe(false);
    expect(s3.current).toBe(50);
    expect(s3.isOverloaded).toBe(true);
    expect(s3.overloadStunFrames).toBe(42);

    // Decays down to 0 over 42 ticks and then clears isOverloaded
    let cur = s3;
    for (let i = 0; i < 41; i++) cur = tickInterferenceTimers(cur);
    expect(cur.isOverloaded).toBe(true);
    expect(cur.overloadStunFrames).toBe(1);
    cur = tickInterferenceTimers(cur);
    expect(cur.isOverloaded).toBe(false);
    expect(cur.overloadStunFrames).toBe(0);
  });

  it('ignores non-positive and NaN interference gains safely', () => {
    const s0 = addInterference(createInterferenceState(100), 25).next;
    expect(addInterference(s0, 0).next.current).toBe(25);
    expect(addInterference(s0, -10).next.current).toBe(25);
    expect(addInterference(s0, Number.NaN).next.current).toBe(25);
  });

  it('resolves deflect across <50% buildup, 50-59% non-desync discharge, >=60% desync discharge, and overload propagation', () => {
    // < 50%: gains 18 interference, no discharge
    const low = addInterference(createInterferenceState(100), 20).next;
    const lowRes = resolveDeflect(low, 25);
    expect(lowRes.outcome.interferenceGained).toBe(18);
    expect(lowRes.outcome.dischargedAmount).toBe(0);
    expect(lowRes.outcome.triggersDesync).toBe(false);
    expect(lowRes.outcome.triggeredOverload).toBe(false);
    expect(lowRes.next.current).toBe(38);
    expect(lowRes.next.guardCounterWindowFrames).toBe(24);

    // 50..59%: discharges without desync
    const mid = addInterference(createInterferenceState(100), 55).next;
    const midRes = resolveDeflect(mid, 25);
    expect(midRes.outcome.dischargedAmount).toBe(55);
    expect(midRes.outcome.triggersDesync).toBe(false);
    expect(midRes.next.current).toBe(0);

    // >= 60%: discharges and triggers desync
    const high = addInterference(createInterferenceState(100), 70).next;
    const highRes = resolveDeflect(high, 25);
    expect(highRes.outcome.dischargedAmount).toBe(70);
    expect(highRes.outcome.triggersDesync).toBe(true);
    expect(highRes.outcome.hitStopFrames).toBe(6);
    expect(highRes.next.current).toBe(0);

    // < 50% buildup causing overload propagates triggeredOverload = true
    const tinyMax = addInterference(createInterferenceState(30), 14).next; // 14/30 = 46.7% < 50%, +18 = 32 >= 30
    const ovRes = resolveDeflect(tinyMax, 20);
    expect(ovRes.outcome.triggeredOverload).toBe(true);
    expect(ovRes.next.isOverloaded).toBe(true);
    expect(ovRes.next.guardCounterWindowFrames).toBe(0);
  });

  it('handles spend failures, Guard Counter consumption, and passive decay cleanly', () => {
    const charged = addInterference(createInterferenceState(100), 40).next;
    expect(spendInterference(charged, 45).ok).toBe(false);
    expect(spendInterference(charged, -5).ok).toBe(false);
    expect(spendInterference(charged, Number.NaN).ok).toBe(false);

    const spent = spendInterference(charged, 30);
    expect(spent.ok).toBe(true);
    expect(spent.next.current).toBe(10);

    // Passive decay with capacitor multiplier 0.75 (slows dissipation)
    const decayed = tickPassiveDecay(spent.next, 1.0, 6, 0.75);
    expect(decayed.current).toBe(5.5);
    expect(tickPassiveDecay(decayed, Number.NaN, 6, 1).current).toBe(5.5);
    expect(tickPassiveDecay(decayed, 10, 6, 1).current).toBe(0);

    const withGc = openGuardCounterWindow(spent.next, 20);
    expect(withGc.guardCounterWindowFrames).toBe(20);
    expect(openGuardCounterWindow(withGc, Number.NaN).guardCounterWindowFrames).toBe(20);
    const consumed = consumeGuardCounterWindow(withGc);
    expect(consumed.guardCounterWindowFrames).toBe(0);
  });
});
