export interface StaminaConfig {
  readonly regenPerSec: number;
  readonly regenDelayFrames: number;
  readonly dodgeCost: number;
  readonly guardCostPerHit: number;
  readonly exhaustedRegenPerSec: number;
}

export interface StaminaState {
  readonly current: number;
  readonly max: number;
  readonly regenDelayRemainingFrames: number;
  readonly exhaustedFrames: number;
  readonly config: StaminaConfig;
}

export interface StaminaSpendOptions {
  readonly allowDebtExhaust?: boolean;
  readonly costMultiplier?: number;
}

export interface StaminaSpendResult {
  readonly ok: boolean;
  readonly exhaustedJustTriggered: boolean;
  readonly spentAmount: number;
  readonly next: StaminaState;
}

export const DEFAULT_STAMINA_CONFIG: StaminaConfig = {
  regenPerSec: 32,
  regenDelayFrames: 36,
  dodgeCost: 22,
  guardCostPerHit: 14,
  exhaustedRegenPerSec: 18,
};

const EXHAUSTED_STUN_FRAMES = 45;
const GUARD_BREAK_EXHAUSTED_FRAMES = 60;

export function createStaminaState(max = 100, configOverrides?: Partial<StaminaConfig>): StaminaState {
  if (!Number.isFinite(max) || max <= 0) {
    throw new RangeError('Stamina max must be a positive finite number');
  }
  const config: StaminaConfig = {
    regenPerSec: configOverrides?.regenPerSec ?? DEFAULT_STAMINA_CONFIG.regenPerSec,
    regenDelayFrames: configOverrides?.regenDelayFrames ?? DEFAULT_STAMINA_CONFIG.regenDelayFrames,
    dodgeCost: configOverrides?.dodgeCost ?? DEFAULT_STAMINA_CONFIG.dodgeCost,
    guardCostPerHit: configOverrides?.guardCostPerHit ?? DEFAULT_STAMINA_CONFIG.guardCostPerHit,
    exhaustedRegenPerSec: configOverrides?.exhaustedRegenPerSec ?? DEFAULT_STAMINA_CONFIG.exhaustedRegenPerSec,
  };
  if (
    !Number.isFinite(config.regenPerSec) ||
    config.regenPerSec < 0 ||
    !Number.isInteger(config.regenDelayFrames) ||
    config.regenDelayFrames < 0 ||
    !Number.isFinite(config.dodgeCost) ||
    config.dodgeCost < 0 ||
    !Number.isFinite(config.guardCostPerHit) ||
    config.guardCostPerHit < 0 ||
    !Number.isFinite(config.exhaustedRegenPerSec) ||
    config.exhaustedRegenPerSec < 0
  ) {
    throw new RangeError('Invalid StaminaConfig values');
  }

  return {
    current: max,
    max,
    regenDelayRemainingFrames: 0,
    exhaustedFrames: 0,
    config,
  };
}

export function canAffordStamina(state: StaminaState, cost: number, costMultiplier = 1.0): boolean {
  if (!Number.isFinite(cost) || cost < 0 || !Number.isFinite(costMultiplier) || costMultiplier < 0) {
    return false;
  }
  const effectiveCost = cost * costMultiplier;
  if (effectiveCost === 0) return true;
  if (state.exhaustedFrames > 0) return false;
  return state.current >= effectiveCost;
}

export function spendStamina(
  state: StaminaState,
  cost: number,
  options?: StaminaSpendOptions,
): StaminaSpendResult {
  const mult = options?.costMultiplier ?? 1.0;
  if (!Number.isFinite(cost) || cost < 0 || !Number.isFinite(mult) || mult < 0) {
    return { ok: false, exhaustedJustTriggered: false, spentAmount: 0, next: { ...state } };
  }

  const effectiveCost = Number((cost * mult).toFixed(4));
  if (effectiveCost === 0) {
    return { ok: true, exhaustedJustTriggered: false, spentAmount: 0, next: { ...state } };
  }

  const allowDebtExhaust = options?.allowDebtExhaust ?? false;
  if (!allowDebtExhaust && !canAffordStamina(state, cost, mult)) {
    return { ok: false, exhaustedJustTriggered: false, spentAmount: 0, next: { ...state } };
  }

  const rawNext = state.current - effectiveCost;
  const depleted = rawNext <= 0;
  const nextCurrent = Math.max(0, Number(rawNext.toFixed(4)));
  const exhaustedDuration = allowDebtExhaust && rawNext < 0 ? GUARD_BREAK_EXHAUSTED_FRAMES : EXHAUSTED_STUN_FRAMES;

  return {
    ok: true,
    exhaustedJustTriggered: depleted,
    spentAmount: Math.min(state.current, effectiveCost),
    next: {
      ...state,
      current: nextCurrent,
      regenDelayRemainingFrames: state.config.regenDelayFrames,
      exhaustedFrames: depleted ? Math.max(state.exhaustedFrames, exhaustedDuration) : state.exhaustedFrames,
    },
  };
}

export function tickStamina(state: StaminaState, tickHz = 60): StaminaState {
  if (!Number.isFinite(tickHz) || tickHz <= 0) {
    throw new RangeError('tickHz must be a positive finite number');
  }

  const nextExhausted = Math.max(0, state.exhaustedFrames - 1);
  const nextDelay = Math.max(0, state.regenDelayRemainingFrames - 1);

  if (nextDelay > 0 || state.current >= state.max) {
    if (nextExhausted === state.exhaustedFrames && nextDelay === state.regenDelayRemainingFrames) {
      return state;
    }
    return {
      ...state,
      regenDelayRemainingFrames: nextDelay,
      exhaustedFrames: nextExhausted,
    };
  }

  const ratePerSec = nextExhausted > 0 ? state.config.exhaustedRegenPerSec : state.config.regenPerSec;
  const gain = ratePerSec / tickHz;
  const nextCurrent = Math.min(state.max, Number((state.current + gain).toFixed(4)));

  return {
    ...state,
    current: nextCurrent,
    regenDelayRemainingFrames: nextDelay,
    exhaustedFrames: nextExhausted,
  };
}
