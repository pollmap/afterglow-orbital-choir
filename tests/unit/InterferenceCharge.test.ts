import { describe, expect, it } from 'vitest';
import {
  addInterference,
  createInterferenceState,
  openGuardCounterWindow,
  resolveDeflect,
  spendInterference,
  tickInterferenceTimers,
} from '../../src/domain/combat/InterferenceCharge';

describe('InterferenceCharge & GuardCounter', () => {
  it('triggers overload stun when interference exceeds max', () => {
    const s0 = createInterferenceState(100);
    const { next: s1, triggeredOverload: ov1 } = addInterference(s0, 85);
    expect(ov1).toBe(false);
    expect(s1.current).toBe(85);

    const { next: s2, triggeredOverload: ov2 } = addInterference(s1, 25);
    expect(ov2).toBe(true);
    expect(s2.isOverloaded).toBe(true);
    expect(s2.overloadStunFrames).toBe(42);
  });

  it('discharges accumulated interference on deflect above 50% threshold and triggers desync at >=60%', () => {
    const { next: charged } = addInterference(createInterferenceState(100), 70);
    const { next, outcome } = resolveDeflect(charged, 25);
    expect(outcome.success).toBe(true);
    expect(outcome.dischargedAmount).toBe(70);
    expect(outcome.triggersDesync).toBe(true);
    expect(outcome.hitStopFrames).toBe(6);
    expect(next.current).toBe(0);
  });

  it('supports Signal Art spending and Elden Ring Guard Counter timer decay', () => {
    const { next: charged } = addInterference(createInterferenceState(100), 40);
    const spent = spendInterference(charged, 30);
    expect(spent.ok).toBe(true);
    expect(spent.next.current).toBe(10);

    const withGc = openGuardCounterWindow(spent.next, 2);
    expect(withGc.guardCounterWindowFrames).toBe(2);
    const t1 = tickInterferenceTimers(withGc);
    expect(t1.guardCounterWindowFrames).toBe(1);
    const t2 = tickInterferenceTimers(t1);
    expect(t2.guardCounterWindowFrames).toBe(0);
  });
});
