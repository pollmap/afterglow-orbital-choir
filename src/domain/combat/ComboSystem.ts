export type ComboStep = 0 | 1 | 2;

export interface ComboState {
  readonly step: ComboStep;
  readonly windowRemainingFrames: number;
}

export interface ComboMultipliers {
  readonly step: ComboStep;
  readonly damageMultiplier: number;
  readonly postureMultiplier: number;
  readonly veilMultiplier: number;
}

export interface ChargedHeavyMultipliers {
  readonly chargeRatio: number;
  readonly damageMultiplier: number;
  readonly postureMultiplier: number;
  readonly veilMultiplier: number;
}

export interface PlungeSpec {
  readonly dmgMult: number;
  readonly postureMult: number;
  readonly veilMult: number;
  readonly aoeRadiusPx: number;
}

export const DEFAULT_COMBO_WINDOW_FRAMES = 36;
export const MAX_HEAVY_CHARGE_FRAMES = 45;

export const PLUNGE_SPEC: PlungeSpec = {
  dmgMult: 1.5,
  postureMult: 1.75,
  veilMult: 1.5,
  aoeRadiusPx: 96,
};

const COMBO_TABLE: Readonly<Record<ComboStep, ComboMultipliers>> = {
  0: {
    step: 0,
    damageMultiplier: 1.0,
    postureMultiplier: 1.0,
    veilMultiplier: 1.0,
  },
  1: {
    step: 1,
    damageMultiplier: 1.12,
    postureMultiplier: 1.15,
    veilMultiplier: 1.0,
  },
  2: {
    step: 2,
    damageMultiplier: 1.32,
    postureMultiplier: 1.35,
    veilMultiplier: 1.25,
  },
};

export function createComboState(): ComboState {
  return {
    step: 0,
    windowRemainingFrames: 0,
  };
}

export function resetCombo(): ComboState {
  return createComboState();
}

export function getComboMultipliers(step: ComboStep): ComboMultipliers {
  return COMBO_TABLE[step];
}

/**
 * Advances the 3-hit light combo state machine.
 * If the chain window is still open, cycles 0 -> 1 -> 2 -> 0; otherwise restarts at step 0.
 */
export function advanceCombo(
  state: ComboState,
  windowFrames = DEFAULT_COMBO_WINDOW_FRAMES,
): { readonly currentStep: ComboStep; readonly multipliers: ComboMultipliers; readonly next: ComboState } {
  const safeWindow = Number.isInteger(windowFrames) && windowFrames > 0 ? windowFrames : DEFAULT_COMBO_WINDOW_FRAMES;
  const activeStep: ComboStep = state.windowRemainingFrames > 0 ? state.step : 0;
  const nextStep: ComboStep = activeStep === 0 ? 1 : activeStep === 1 ? 2 : 0;
  return {
    currentStep: activeStep,
    multipliers: COMBO_TABLE[activeStep],
    next: {
      step: nextStep,
      windowRemainingFrames: nextStep === 0 ? 0 : safeWindow,
    },
  };
}

export function tickComboWindow(state: ComboState, frames = 1): ComboState {
  if (state.windowRemainingFrames <= 0) {
    return state.step === 0 ? state : createComboState();
  }
  const safeDelta = Number.isFinite(frames) && frames > 0 ? Math.floor(frames) : 1;
  const nextRemaining = Math.max(0, state.windowRemainingFrames - safeDelta);
  if (nextRemaining === 0) {
    return createComboState();
  }
  return {
    step: state.step,
    windowRemainingFrames: nextRemaining,
  };
}

/**
 * Computes charged heavy attack multipliers from held charge frames.
 * Scales smoothly from 1.0..1.55x damage and 1.0..1.65x posture/veil.
 */
export function computeChargedHeavyMultiplier(
  chargeFrames: number,
  maxChargeFrames = MAX_HEAVY_CHARGE_FRAMES,
): ChargedHeavyMultipliers {
  const safeMax = Number.isFinite(maxChargeFrames) && maxChargeFrames > 0 ? maxChargeFrames : MAX_HEAVY_CHARGE_FRAMES;
  const safeCharge = Number.isFinite(chargeFrames) && chargeFrames > 0 ? chargeFrames : 0;
  const chargeRatio = Math.max(0, Math.min(1, safeCharge / safeMax));
  return {
    chargeRatio,
    damageMultiplier: Number((1.0 + 0.55 * chargeRatio).toFixed(4)),
    postureMultiplier: Number((1.0 + 0.65 * chargeRatio).toFixed(4)),
    veilMultiplier: Number((1.0 + 0.65 * chargeRatio).toFixed(4)),
  };
}
