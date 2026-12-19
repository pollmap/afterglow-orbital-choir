import { describe, expect, it } from 'vitest';
import {
  createSkyAlertState,
  cycleSkyStageDebug,
  escalateSkyHeat,
  tickSkyAlert,
} from '../../src/domain/world/SkyAlertSystem';

describe('SkyAlertSystem (Enclosure Climate & Orbital Pruning)', () => {
  it('transitions across grace -> gaze -> pruning and triggers orbital beam windows', () => {
    const s0 = createSkyAlertState(0);
    expect(s0.stage).toBe('grace');
    expect(s0.rainElectrifiesPuddles).toBe(false);

    const s1 = escalateSkyHeat(s0, 40);
    expect(s1.stage).toBe('gaze');
    expect(s1.rainElectrifiesPuddles).toBe(true);

    let s2 = escalateSkyHeat(s1, 40);
    expect(s2.stage).toBe('pruning');
    for (let i = 0; i < 180; i++) s2 = tickSkyAlert(s2);
    expect(s2.orbitalBeamActive).toBe(true);

    const looped = cycleSkyStageDebug(s2);
    expect(looped.stage).toBe('grace');
  });
});
