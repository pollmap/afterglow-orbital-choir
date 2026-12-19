/**
 * Pure domain physics helper for player aerial buoyancy ("부유"):
 * - Apex hang: softens gravity near jump apex (|vy| <= 115 px/s -> 0.58x gravity)
 * - Orbital buoyancy glide: holding jump while descending (vy > 0) lowers gravity (0.34x),
 *   clamps descent speed (<= 135 px/s), boosts horizontal air control (1.12x),
 *   and consumes up to 750 ms of per-airtime buoyancy fuel (reset on ground/deflect/ladder).
 */

export interface BuoyancyState {
  readonly fuelRemainingMs: number;
  readonly isFloating: boolean;
  readonly hasLeftGroundSinceJump: boolean;
}

export interface BuoyancyInput {
  readonly vy: number;
  readonly onGround: boolean;
  readonly isClimbing: boolean;
  readonly holdJump: boolean;
  readonly isPlunging?: boolean;
  readonly isDodging?: boolean;
  readonly isHitstun?: boolean;
  readonly deflectTriggered?: boolean;
}

export interface BuoyancyConfig {
  readonly maxFuelMs: number;
  readonly apexThresholdVy: number;
  readonly apexGravityScale: number;
  readonly glideGravityScale: number;
  readonly glideMaxDescentVy: number;
  readonly glideAirControlMultiplier: number;
}

export interface BuoyancyStepResult {
  readonly nextState: BuoyancyState;
  readonly gravityScale: number;
  readonly maxFallSpeedPxPerSec: number | null;
  readonly airControlMultiplier: number;
  readonly isApexHang: boolean;
  readonly isFloating: boolean;
  readonly floatRatio: number;
}

export const DEFAULT_BUOYANCY_CONFIG: Readonly<BuoyancyConfig> = {
  maxFuelMs: 750,
  apexThresholdVy: 115,
  apexGravityScale: 0.58,
  glideGravityScale: 0.34,
  glideMaxDescentVy: 135,
  glideAirControlMultiplier: 1.12,
};

export function createInitialBuoyancyState(
  config: Partial<BuoyancyConfig> = {},
): BuoyancyState {
  const maxFuelMs =
    typeof config.maxFuelMs === 'number' && Number.isFinite(config.maxFuelMs) && config.maxFuelMs > 0
      ? config.maxFuelMs
      : DEFAULT_BUOYANCY_CONFIG.maxFuelMs;
  return {
    fuelRemainingMs: maxFuelMs,
    isFloating: false,
    hasLeftGroundSinceJump: false,
  };
}

function resolveBuoyancyConfig(config?: Partial<BuoyancyConfig>): BuoyancyConfig {
  if (!config) return DEFAULT_BUOYANCY_CONFIG;
  return {
    maxFuelMs:
      typeof config.maxFuelMs === 'number' && Number.isFinite(config.maxFuelMs) && config.maxFuelMs > 0
        ? config.maxFuelMs
        : DEFAULT_BUOYANCY_CONFIG.maxFuelMs,
    apexThresholdVy:
      typeof config.apexThresholdVy === 'number' && Number.isFinite(config.apexThresholdVy) && config.apexThresholdVy >= 0
        ? config.apexThresholdVy
        : DEFAULT_BUOYANCY_CONFIG.apexThresholdVy,
    apexGravityScale:
      typeof config.apexGravityScale === 'number' && Number.isFinite(config.apexGravityScale) && config.apexGravityScale > 0
        ? config.apexGravityScale
        : DEFAULT_BUOYANCY_CONFIG.apexGravityScale,
    glideGravityScale:
      typeof config.glideGravityScale === 'number' && Number.isFinite(config.glideGravityScale) && config.glideGravityScale > 0
        ? config.glideGravityScale
        : DEFAULT_BUOYANCY_CONFIG.glideGravityScale,
    glideMaxDescentVy:
      typeof config.glideMaxDescentVy === 'number' && Number.isFinite(config.glideMaxDescentVy) && config.glideMaxDescentVy > 0
        ? config.glideMaxDescentVy
        : DEFAULT_BUOYANCY_CONFIG.glideMaxDescentVy,
    glideAirControlMultiplier:
      typeof config.glideAirControlMultiplier === 'number' &&
      Number.isFinite(config.glideAirControlMultiplier) &&
      config.glideAirControlMultiplier > 0
        ? config.glideAirControlMultiplier
        : DEFAULT_BUOYANCY_CONFIG.glideAirControlMultiplier,
  };
}

export function computeBuoyancyStep(
  state: BuoyancyState,
  input: BuoyancyInput,
  dtMs: number,
  config?: Partial<BuoyancyConfig>,
): BuoyancyStepResult {
  const cfg = resolveBuoyancyConfig(config);
  const safeDtMs = Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 0;

  if (input.onGround || input.isClimbing) {
    return {
      nextState: {
        fuelRemainingMs: cfg.maxFuelMs,
        isFloating: false,
        hasLeftGroundSinceJump: false,
      },
      gravityScale: 1.0,
      maxFallSpeedPxPerSec: null,
      airControlMultiplier: 1.0,
      isApexHang: false,
      isFloating: false,
      floatRatio: 1,
    };
  }

  let fuelRemainingMs = input.deflectTriggered
    ? cfg.maxFuelMs
    : Math.max(0, Math.min(cfg.maxFuelMs, state.fuelRemainingMs));

  if (input.isPlunging || input.isDodging || input.isHitstun) {
    return {
      nextState: {
        fuelRemainingMs,
        isFloating: false,
        hasLeftGroundSinceJump: true,
      },
      gravityScale: 1.0,
      maxFallSpeedPxPerSec: null,
      airControlMultiplier: 1.0,
      isApexHang: false,
      isFloating: false,
      floatRatio: cfg.maxFuelMs > 0 ? fuelRemainingMs / cfg.maxFuelMs : 0,
    };
  }

  const canGlide = input.holdJump && input.vy > 0 && fuelRemainingMs > 0;
  if (canGlide) {
    const rawFuel = Math.max(0, fuelRemainingMs - safeDtMs);
    fuelRemainingMs = rawFuel <= 1e-6 ? 0 : rawFuel;
    return {
      nextState: {
        fuelRemainingMs,
        isFloating: true,
        hasLeftGroundSinceJump: true,
      },
      gravityScale: cfg.glideGravityScale,
      maxFallSpeedPxPerSec: cfg.glideMaxDescentVy,
      airControlMultiplier: cfg.glideAirControlMultiplier,
      isApexHang: Math.abs(input.vy) <= cfg.apexThresholdVy,
      isFloating: true,
      floatRatio: cfg.maxFuelMs > 0 ? fuelRemainingMs / cfg.maxFuelMs : 0,
    };
  }

  const isApexHang = Math.abs(input.vy) <= cfg.apexThresholdVy;
  return {
    nextState: {
      fuelRemainingMs,
      isFloating: false,
      hasLeftGroundSinceJump: true,
    },
    gravityScale: isApexHang ? cfg.apexGravityScale : 1.0,
    maxFallSpeedPxPerSec: null,
    airControlMultiplier: 1.0,
    isApexHang,
    isFloating: false,
    floatRatio: cfg.maxFuelMs > 0 ? fuelRemainingMs / cfg.maxFuelMs : 0,
  };
}
