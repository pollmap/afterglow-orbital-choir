export interface VeilState {
  readonly maxIntegrity: number;
  readonly currentIntegrity: number;
  readonly isBroken: boolean;
  readonly brokenRemainingFrames: number;
  readonly brokenDurationFrames: number;
  readonly disruptionResistanceCooldownFrames: number;
  readonly disruptionResistanceRemainingFrames: number;
  readonly totalBreaksCount: number;
}

export interface VeilDamageOutcome {
  readonly next: VeilState;
  readonly justBroke: boolean;
  readonly resisted: boolean;
  readonly damageMultiplier: number;
}

export const DEFAULT_DISRUPTION_RESISTANCE_COOLDOWN_FRAMES = 240; // 4.0s @ 60Hz

export function createVeilState(
  maxIntegrity = 100,
  brokenDurationFrames = 180,
  disruptionResistanceCooldownFrames = DEFAULT_DISRUPTION_RESISTANCE_COOLDOWN_FRAMES,
): VeilState {
  if (
    !Number.isFinite(maxIntegrity) ||
    maxIntegrity <= 0 ||
    !Number.isInteger(brokenDurationFrames) ||
    brokenDurationFrames < 1 ||
    !Number.isInteger(disruptionResistanceCooldownFrames) ||
    disruptionResistanceCooldownFrames < 0
  ) {
    throw new RangeError('Invalid VeilState configuration');
  }
  return {
    maxIntegrity,
    currentIntegrity: maxIntegrity,
    isBroken: false,
    brokenRemainingFrames: 0,
    brokenDurationFrames,
    disruptionResistanceCooldownFrames,
    disruptionResistanceRemainingFrames: 0,
    totalBreaksCount: 0,
  };
}

/**
 * Applies electromagnetic / ritual Veil damage (from Deflect, Guard Counter, Heavy, or Rites).
 * When integrity hits 0, the angelic facade shatters, exposing the mechanical core for 1.5x damage.
 * During post-recovery disruption resistance cooldown, veil damage is reduced by 75% and cannot re-shatter.
 */
export function applyVeilDamage(state: VeilState, amount: number): VeilDamageOutcome {
  if (!Number.isFinite(amount) || amount <= 0) {
    return {
      next: { ...state },
      justBroke: false,
      resisted: false,
      damageMultiplier: state.isBroken ? 1.5 : 1.0,
    };
  }

  if (state.isBroken) {
    return {
      next: { ...state },
      justBroke: false,
      resisted: false,
      damageMultiplier: 1.5,
    };
  }

  if (state.disruptionResistanceRemainingFrames > 0) {
    const chipped = Math.floor(amount * 0.25);
    const nextIntegrity = Math.max(1, state.currentIntegrity - chipped);
    return {
      next: { ...state, currentIntegrity: nextIntegrity },
      justBroke: false,
      resisted: true,
      damageMultiplier: 1.0,
    };
  }

  const nextIntegrity = Math.max(0, state.currentIntegrity - amount);
  if (nextIntegrity === 0) {
    return {
      next: {
        ...state,
        currentIntegrity: 0,
        isBroken: true,
        brokenRemainingFrames: state.brokenDurationFrames,
        totalBreaksCount: state.totalBreaksCount + 1,
      },
      justBroke: true,
      resisted: false,
      damageMultiplier: 1.5,
    };
  }

  return {
    next: { ...state, currentIntegrity: nextIntegrity },
    justBroke: false,
    resisted: false,
    damageMultiplier: 1.0,
  };
}

export function tickVeilBreak(state: VeilState): VeilState {
  if (state.isBroken) {
    const rem = state.brokenRemainingFrames - 1;
    if (rem <= 0) {
      return {
        ...state,
        currentIntegrity: state.maxIntegrity,
        isBroken: false,
        brokenRemainingFrames: 0,
        disruptionResistanceRemainingFrames: state.disruptionResistanceCooldownFrames,
      };
    }
    return {
      ...state,
      brokenRemainingFrames: rem,
    };
  }

  if (state.disruptionResistanceRemainingFrames > 0) {
    return {
      ...state,
      disruptionResistanceRemainingFrames: Math.max(0, state.disruptionResistanceRemainingFrames - 1),
    };
  }

  return state;
}

/** Backwards-compatible alias for tickVeilBreak. */
export const tickVeilState = tickVeilBreak;
