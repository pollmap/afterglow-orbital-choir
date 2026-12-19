export interface VeilState {
  readonly maxIntegrity: number;
  readonly currentIntegrity: number;
  readonly isBroken: boolean;
  readonly brokenRemainingFrames: number;
  readonly brokenDurationFrames: number;
  readonly totalBreaksCount: number;
}

export interface VeilDamageOutcome {
  readonly next: VeilState;
  readonly justBroke: boolean;
  readonly damageMultiplier: number;
}

export function createVeilState(maxIntegrity = 100, brokenDurationFrames = 180): VeilState {
  if (maxIntegrity <= 0 || !Number.isInteger(brokenDurationFrames) || brokenDurationFrames < 1) {
    throw new RangeError('Invalid VeilState configuration');
  }
  return {
    maxIntegrity,
    currentIntegrity: maxIntegrity,
    isBroken: false,
    brokenRemainingFrames: 0,
    brokenDurationFrames,
    totalBreaksCount: 0,
  };
}

/**
 * Applies electromagnetic / ritual Veil damage (from Deflect, Guard Counter, or Rites).
 * When integrity hits 0, the boss's angelic holographic facade shatters, exposing its mechanical core.
 */
export function applyVeilDamage(state: VeilState, amount: number): VeilDamageOutcome {
  if (amount <= 0) {
    return {
      next: { ...state },
      justBroke: false,
      damageMultiplier: state.isBroken ? 1.5 : 1.0,
    };
  }

  if (state.isBroken) {
    return {
      next: { ...state },
      justBroke: false,
      damageMultiplier: 1.5,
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
      damageMultiplier: 1.5,
    };
  }

  return {
    next: { ...state, currentIntegrity: nextIntegrity },
    justBroke: false,
    damageMultiplier: 1.0,
  };
}

export function tickVeilState(state: VeilState): VeilState {
  if (!state.isBroken) return state;
  const rem = state.brokenRemainingFrames - 1;
  if (rem <= 0) {
    return {
      ...state,
      currentIntegrity: state.maxIntegrity,
      isBroken: false,
      brokenRemainingFrames: 0,
    };
  }
  return {
    ...state,
    brokenRemainingFrames: rem,
  };
}
