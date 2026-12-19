import { describe, expect, it } from 'vitest';
import {
  createSkyAlertState,
  cycleSkyStageDebug,
  escalateSkyHeat,
  getBeamTelegraphRatio,
  isBeamActive,
  isPuddleElectrified,
  tickSkyAlert,
  tickSkyDecay,
} from '../../src/domain/world/SkyAlertSystem';

describe('SkyAlertSystem (Enclosure Climate, Hysteresis & Orbital Pruning)', () => {
  it('transitions across grace -> gaze -> pruning and cycles orbital beam on/off cleanly', () => {
    const s0 = createSkyAlertState(0);
    expect(s0.stage).toBe('grace');
    expect(isPuddleElectrified(s0)).toBe(false);
    expect(isBeamActive(s0)).toBe(false);
    expect(getBeamTelegraphRatio(s0)).toBe(0);

    const s1 = escalateSkyHeat(s0, 35);
    expect(s1.stage).toBe('gaze');
    expect(isPuddleElectrified(s1)).toBe(true);

    let s2 = escalateSkyHeat(s1, 35);
    expect(s2.stage).toBe('pruning');
    expect(getBeamTelegraphRatio(s2)).toBe(0);

    for (let i = 0; i < 90; i++) s2 = tickSkyAlert(s2);
    expect(getBeamTelegraphRatio(s2)).toBe(0.5);
    expect(isBeamActive(s2)).toBe(false);

    for (let i = 0; i < 90; i++) s2 = tickSkyAlert(s2);
    expect(isBeamActive(s2)).toBe(true);
    expect(getBeamTelegraphRatio(s2)).toBe(1);

    // At tick 240 (60 frames later), orbital beam shuts off cleanly
    for (let i = 0; i < 60; i++) s2 = tickSkyAlert(s2);
    expect(isBeamActive(s2)).toBe(false);
    expect(getBeamTelegraphRatio(s2)).toBe(0);

    expect(cycleSkyStageDebug(createSkyAlertState(0)).stage).toBe('gaze');
    expect(cycleSkyStageDebug(createSkyAlertState(45)).stage).toBe('pruning');
    expect(cycleSkyStageDebug(s2).stage).toBe('grace');
  });

  it('prevents orbital beam warmup reset when heat oscillates around 70, resetting only below 60', () => {
    let s = createSkyAlertState(75);
    for (let i = 0; i < 170; i++) s = tickSkyAlert(s);
    expect(s.pruningClockTicks).toBe(170);

    // Dip to 68 (gaze, >= 60): beam pauses, but warmup clock is preserved
    s = escalateSkyHeat(s, -7);
    expect(s.stage).toBe('gaze');
    expect(s.pruningClockTicks).toBe(170);
    expect(isBeamActive(s)).toBe(false);

    // Return to 72 (pruning): fires after just 10 more ticks (no cheese reset!)
    s = escalateSkyHeat(s, 4);
    expect(s.stage).toBe('pruning');
    for (let i = 0; i < 10; i++) s = tickSkyAlert(s);
    expect(isBeamActive(s)).toBe(true);

    // Cooling below 60 resets the orbital beam clock to 0
    const cooled = escalateSkyHeat(s, -15); // 72 - 15 = 57 < 60
    expect(cooled.pruningClockTicks).toBe(0);
    expect(isBeamActive(cooled)).toBe(false);
  });

  it('supports passive decay and guards against NaN and out-of-range clamping', () => {
    expect(createSkyAlertState(Number.NaN).heat).toBe(0);
    expect(createSkyAlertState(-50).heat).toBe(0);
    expect(createSkyAlertState(250).heat).toBe(100);

    const s = createSkyAlertState(50);
    expect(escalateSkyHeat(s, Number.NaN).heat).toBe(50);
    expect(tickSkyDecay(s, Number.NaN).heat).toBe(50);
    expect(tickSkyDecay(s, -1).heat).toBe(50);

    const decayed = tickSkyDecay(s, 4, 2.5);
    expect(decayed.heat).toBe(40);
    expect(tickSkyDecay(decayed, 100, 2.5).heat).toBe(0);
  });
});
