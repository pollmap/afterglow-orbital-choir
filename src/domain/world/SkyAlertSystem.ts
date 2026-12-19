export type SkyAlertStage = 'grace' | 'gaze' | 'pruning';

export interface SkyAlertState {
  readonly heat: number; // 0..100
  readonly stage: SkyAlertStage;
  readonly tickInStage: number;
  readonly rainElectrifiesPuddles: boolean;
  readonly orbitalBeamActive: boolean;
}

export function deriveSkyStage(heat: number): SkyAlertStage {
  if (heat >= 70) return 'pruning';
  if (heat >= 35) return 'gaze';
  return 'grace';
}

export function createSkyAlertState(initialHeat = 0): SkyAlertState {
  const clamped = Math.max(0, Math.min(100, initialHeat));
  const stage = deriveSkyStage(clamped);
  return {
    heat: clamped,
    stage,
    tickInStage: 0,
    rainElectrifiesPuddles: stage !== 'grace',
    orbitalBeamActive: false,
  };
}

export function escalateSkyHeat(state: SkyAlertState, delta: number): SkyAlertState {
  const nextHeat = Math.max(0, Math.min(100, state.heat + delta));
  const nextStage = deriveSkyStage(nextHeat);
  return {
    heat: nextHeat,
    stage: nextStage,
    tickInStage: nextStage === state.stage ? state.tickInStage : 0,
    rainElectrifiesPuddles: nextStage !== 'grace',
    orbitalBeamActive: nextStage === 'pruning' ? state.orbitalBeamActive : false,
  };
}

export function cycleSkyStageDebug(state: SkyAlertState): SkyAlertState {
  if (state.stage === 'grace') return createSkyAlertState(45);
  if (state.stage === 'gaze') return createSkyAlertState(85);
  return createSkyAlertState(0);
}

/**
 * Advances enclosure weather/orbital hazard clock at 60Hz.
 * During 'pruning', an orbital thermal beam sweeps for 60 frames every 240 frames (4s cycle).
 */
export function tickSkyAlert(state: SkyAlertState): SkyAlertState {
  const nextTick = state.tickInStage + 1;
  const beamActive = state.stage === 'pruning' && nextTick % 240 >= 180;
  return {
    ...state,
    tickInStage: nextTick,
    orbitalBeamActive: beamActive,
  };
}
