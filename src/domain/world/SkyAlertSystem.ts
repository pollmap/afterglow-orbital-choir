export type SkyAlertStage = 'grace' | 'gaze' | 'pruning';

export interface SkyAlertState {
  readonly heat: number; // 0..100
  readonly stage: SkyAlertStage;
  readonly tickInStage: number;
  readonly pruningClockTicks: number;
  readonly rainElectrifiesPuddles: boolean;
  readonly orbitalBeamActive: boolean;
}

const PRUNING_ENTER_HEAT = 70;
const PRUNING_CLOCK_RESET_HEAT = 60;
const GAZE_ENTER_HEAT = 35;
const BEAM_CYCLE_TICKS = 240;
const BEAM_WARMUP_TICKS = 180;

export function deriveSkyStage(heat: number): SkyAlertStage {
  if (!Number.isFinite(heat)) return 'grace';
  if (heat >= PRUNING_ENTER_HEAT) return 'pruning';
  if (heat >= GAZE_ENTER_HEAT) return 'gaze';
  return 'grace';
}

export function createSkyAlertState(initialHeat = 0): SkyAlertState {
  const safeHeat = Number.isFinite(initialHeat) ? initialHeat : 0;
  const clamped = Math.max(0, Math.min(100, safeHeat));
  const stage = deriveSkyStage(clamped);
  return {
    heat: clamped,
    stage,
    tickInStage: 0,
    pruningClockTicks: 0,
    rainElectrifiesPuddles: stage !== 'grace',
    orbitalBeamActive: false,
  };
}

export function escalateSkyHeat(state: SkyAlertState, delta: number): SkyAlertState {
  if (!Number.isFinite(delta)) {
    return { ...state };
  }
  const baseHeat = Number.isFinite(state.heat) ? state.heat : 0;
  const nextHeat = Math.max(0, Math.min(100, Number((baseHeat + delta).toFixed(4))));
  const nextStage = deriveSkyStage(nextHeat);
  // Hysteresis: preserve orbital beam warmup clock until heat drops strictly below 60
  const nextPruningClock = nextHeat < PRUNING_CLOCK_RESET_HEAT ? 0 : state.pruningClockTicks;
  return {
    heat: nextHeat,
    stage: nextStage,
    tickInStage: nextStage === state.stage ? state.tickInStage : 0,
    pruningClockTicks: nextPruningClock,
    rainElectrifiesPuddles: nextStage !== 'grace',
    orbitalBeamActive:
      nextStage === 'pruning' && nextPruningClock > 0 && nextPruningClock % BEAM_CYCLE_TICKS >= BEAM_WARMUP_TICKS,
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
  const nextPruningClock = state.stage === 'pruning' ? state.pruningClockTicks + 1 : state.pruningClockTicks;
  const beamActive =
    state.stage === 'pruning' && nextPruningClock % BEAM_CYCLE_TICKS >= BEAM_WARMUP_TICKS;
  return {
    ...state,
    tickInStage: nextTick,
    pruningClockTicks: nextPruningClock,
    orbitalBeamActive: beamActive,
  };
}

/**
 * Passively cools sky alert heat over time when combat/loud rites subside.
 */
export function tickSkyDecay(state: SkyAlertState, deltaSec: number, decayPerSec = 2.5): SkyAlertState {
  if (!Number.isFinite(deltaSec) || deltaSec <= 0 || !Number.isFinite(decayPerSec) || decayPerSec <= 0) {
    return state;
  }
  if (state.heat <= 0) return state;
  return escalateSkyHeat(state, -(decayPerSec * deltaSec));
}

export function isPuddleElectrified(state: SkyAlertState): boolean {
  return state.rainElectrifiesPuddles && state.stage !== 'grace';
}

export function isBeamActive(state: SkyAlertState): boolean {
  return state.stage === 'pruning' && state.orbitalBeamActive;
}

/**
 * Returns 0 outside 'pruning', ramps 0 -> 1 over the 180-frame warmup telegraph window,
 * and returns 1 while the orbital thermal beam is actively sweeping.
 */
export function getBeamTelegraphRatio(state: SkyAlertState): number {
  if (state.stage !== 'pruning') return 0;
  if (state.orbitalBeamActive) return 1;
  const phase = state.pruningClockTicks % BEAM_CYCLE_TICKS;
  if (phase >= BEAM_WARMUP_TICKS) return 1;
  return Number((phase / BEAM_WARMUP_TICKS).toFixed(4));
}
