export interface InterferenceState {
  current: number;
  max: number;
  overloadSelfDamageRatio: number;
  isOverloaded: boolean;
  overloadStunFrames: number;
  guardCounterWindowFrames: number;
}

export interface DeflectOutcome {
  success: boolean;
  interferenceGained: number;
  dischargedAmount: number;
  bonusPostureDamage: number;
  triggersDesync: boolean;
  hitStopFrames: number;
}

export function createInterferenceState(max = 100): InterferenceState {
  return {
    current: 0,
    max,
    overloadSelfDamageRatio: 0.15,
    isOverloaded: false,
    overloadStunFrames: 0,
    guardCounterWindowFrames: 0,
  };
}

export function addInterference(state: InterferenceState, amount: number): {
  next: InterferenceState;
  triggeredOverload: boolean;
} {
  if (amount <= 0) {
    return { next: { ...state }, triggeredOverload: false };
  }
  const sum = state.current + amount;
  if (sum > state.max) {
    return {
      next: {
        ...state,
        current: Math.floor(state.max * 0.4),
        isOverloaded: true,
        overloadStunFrames: 42, // 0.7s @ 60Hz
      },
      triggeredOverload: true,
    };
  }
  return {
    next: { ...state, current: sum, isOverloaded: false },
    triggeredOverload: false,
  };
}

export function spendInterference(state: InterferenceState, cost: number): {
  ok: boolean;
  next: InterferenceState;
} {
  if (cost < 0 || state.current < cost) {
    return { ok: false, next: { ...state } };
  }
  return {
    ok: true,
    next: { ...state, current: state.current - cost },
  };
}

/**
 * Resolves a precision Ground Deflect (parry).
 * Discharges accumulated interference if >= 50% to break enemy posture & trigger Desynchronised.
 */
export function resolveDeflect(
  state: InterferenceState,
  basePostureDamage: number,
  dischargeThresholdRatio = 0.5,
): { next: InterferenceState; outcome: DeflectOutcome } {
  const ratio = state.current / state.max;
  if (ratio >= dischargeThresholdRatio) {
    const discharged = state.current;
    return {
      next: { ...state, current: 0, guardCounterWindowFrames: 24 },
      outcome: {
        success: true,
        interferenceGained: 0,
        dischargedAmount: discharged,
        bonusPostureDamage: Math.round(basePostureDamage + discharged * 0.8),
        triggersDesync: discharged >= state.max * 0.6,
        hitStopFrames: 6,
      },
    };
  }

  const gain = 18;
  const added = addInterference(state, gain);
  return {
    next: { ...added.next, guardCounterWindowFrames: 24 },
    outcome: {
      success: true,
      interferenceGained: gain,
      dischargedAmount: 0,
      bonusPostureDamage: basePostureDamage,
      triggersDesync: false,
      hitStopFrames: 4,
    },
  };
}

/**
 * Elden Ring-inspired Guard Counter:
 * Triggered right after a standard insulated guard block within the 20-frame counter window.
 */
export function openGuardCounterWindow(state: InterferenceState, frames = 20): InterferenceState {
  return { ...state, guardCounterWindowFrames: Math.max(state.guardCounterWindowFrames, frames) };
}

export function tickInterferenceTimers(state: InterferenceState): InterferenceState {
  const overloadStunFrames = Math.max(0, state.overloadStunFrames - 1);
  const guardCounterWindowFrames = Math.max(0, state.guardCounterWindowFrames - 1);
  return {
    ...state,
    overloadStunFrames,
    isOverloaded: overloadStunFrames > 0,
    guardCounterWindowFrames,
  };
}
