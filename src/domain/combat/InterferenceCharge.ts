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
  triggeredOverload: boolean;
  hitStopFrames: number;
}

const OVERLOAD_STUN_FRAMES = 42; // 0.7s @ 60Hz

export function createInterferenceState(max = 100): InterferenceState {
  if (!Number.isFinite(max) || max <= 0) {
    throw new RangeError('max interference must be a positive finite number');
  }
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
  if (!Number.isFinite(state.max) || state.max <= 0) {
    throw new RangeError('InterferenceState.max must be a positive finite number');
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return { next: { ...state }, triggeredOverload: false };
  }
  const sum = state.current + amount;
  if (sum >= state.max) {
    return {
      next: {
        ...state,
        current: Math.floor(state.max * 0.4),
        isOverloaded: true,
        overloadStunFrames: Math.max(state.overloadStunFrames, OVERLOAD_STUN_FRAMES),
      },
      triggeredOverload: true,
    };
  }
  return {
    next: {
      ...state,
      current: Number(sum.toFixed(4)),
      // Preserve stun state if already overloaded (prevents 1-frame stun-break exploit)
      isOverloaded: state.isOverloaded || state.overloadStunFrames > 0,
    },
    triggeredOverload: false,
  };
}

export function spendInterference(state: InterferenceState, cost: number): {
  ok: boolean;
  next: InterferenceState;
} {
  if (!Number.isFinite(cost) || cost < 0 || state.current < cost) {
    return { ok: false, next: { ...state } };
  }
  return {
    ok: true,
    next: { ...state, current: Math.max(0, Number((state.current - cost).toFixed(4))) },
  };
}

/**
 * Resolves a precision Ground Deflect (parry).
 * Discharges accumulated interference if >= threshold to break enemy posture & trigger Desynchronised.
 */
export function resolveDeflect(
  state: InterferenceState,
  basePostureDamage: number,
  dischargeThresholdRatio = 0.5,
): { next: InterferenceState; outcome: DeflectOutcome } {
  if (!Number.isFinite(state.max) || state.max <= 0) {
    throw new RangeError('InterferenceState.max must be a positive finite number');
  }
  const safeBasePosture = Number.isFinite(basePostureDamage) && basePostureDamage > 0 ? basePostureDamage : 0;
  const safeThreshold =
    Number.isFinite(dischargeThresholdRatio) && dischargeThresholdRatio > 0 && dischargeThresholdRatio <= 1
      ? dischargeThresholdRatio
      : 0.5;

  const ratio = state.current / state.max;
  if (ratio >= safeThreshold) {
    const discharged = state.current;
    return {
      next: {
        ...state,
        current: 0,
        guardCounterWindowFrames: Math.max(state.guardCounterWindowFrames, 24),
      },
      outcome: {
        success: true,
        interferenceGained: 0,
        dischargedAmount: discharged,
        bonusPostureDamage: Math.round(safeBasePosture + discharged * 0.8),
        triggersDesync: discharged >= state.max * 0.6,
        triggeredOverload: false,
        hitStopFrames: 6,
      },
    };
  }

  const gain = 18;
  const added = addInterference(state, gain);
  return {
    next: {
      ...added.next,
      guardCounterWindowFrames: added.triggeredOverload
        ? 0
        : Math.max(added.next.guardCounterWindowFrames, 24),
    },
    outcome: {
      success: true,
      interferenceGained: gain,
      dischargedAmount: 0,
      bonusPostureDamage: Math.round(safeBasePosture),
      triggersDesync: false,
      triggeredOverload: added.triggeredOverload,
      hitStopFrames: 4,
    },
  };
}

/**
 * Elden Ring-inspired Guard Counter:
 * Triggered right after a standard insulated guard block within the 20-frame counter window.
 */
export function openGuardCounterWindow(state: InterferenceState, frames = 20): InterferenceState {
  if (!Number.isFinite(frames) || frames <= 0) {
    return { ...state };
  }
  return { ...state, guardCounterWindowFrames: Math.max(state.guardCounterWindowFrames, Math.floor(frames)) };
}

export function consumeGuardCounterWindow(state: InterferenceState): InterferenceState {
  if (state.guardCounterWindowFrames === 0) return state;
  return { ...state, guardCounterWindowFrames: 0 };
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

/**
 * Applies passive interference dissipation over time (modulated by MORA capacitor decayMultiplier).
 */
export function tickPassiveDecay(
  state: InterferenceState,
  deltaSec: number,
  decayPerSec = 6,
  decayMultiplier = 1.0,
): InterferenceState {
  if (
    state.current <= 0 ||
    !Number.isFinite(deltaSec) ||
    deltaSec <= 0 ||
    !Number.isFinite(decayPerSec) ||
    decayPerSec <= 0 ||
    !Number.isFinite(decayMultiplier) ||
    decayMultiplier <= 0
  ) {
    return state;
  }
  const drop = decayPerSec * decayMultiplier * deltaSec;
  const nextCurrent = Math.max(0, Number((state.current - drop).toFixed(4)));
  return {
    ...state,
    current: nextCurrent,
  };
}
