import { describe, expect, it } from 'vitest';
import {
  computeBuoyancyStep,
  createInitialBuoyancyState,
  DEFAULT_BUOYANCY_CONFIG,
} from '../../src/domain/combat/BuoyancyPhysics';

describe('BuoyancyPhysics (Apex Hang & Orbital Buoyancy Glide)', () => {
  it('initializes with 750 ms fuel and resets cleanly on ground or ladder', () => {
    const initial = createInitialBuoyancyState();
    expect(initial.fuelRemainingMs).toBe(750);
    expect(initial.isFloating).toBe(false);
    expect(initial.hasLeftGroundSinceJump).toBe(false);
    expect(DEFAULT_BUOYANCY_CONFIG.maxFuelMs).toBe(750);

    const drained = {
      fuelRemainingMs: 120,
      isFloating: true,
      hasLeftGroundSinceJump: true,
    };

    const grounded = computeBuoyancyStep(
      drained,
      { vy: 0, onGround: true, isClimbing: false, holdJump: true },
      16.67,
    );
    expect(grounded.nextState.fuelRemainingMs).toBe(750);
    expect(grounded.isFloating).toBe(false);
    expect(grounded.gravityScale).toBe(1.0);
    expect(grounded.maxFallSpeedPxPerSec).toBeNull();
    expect(grounded.airControlMultiplier).toBe(1.0);
    expect(grounded.floatRatio).toBe(1);

    const climbing = computeBuoyancyStep(
      drained,
      { vy: -80, onGround: false, isClimbing: true, holdJump: true },
      16.67,
    );
    expect(climbing.nextState.fuelRemainingMs).toBe(750);
    expect(climbing.isFloating).toBe(false);
    expect(climbing.gravityScale).toBe(1.0);
  });

  it('applies 0.58x gravity apex hang when airborne with |vy| <= 115 px/s', () => {
    const state = createInitialBuoyancyState();

    const risingFast = computeBuoyancyStep(
      state,
      { vy: -320, onGround: false, isClimbing: false, holdJump: true },
      16.67,
    );
    expect(risingFast.isApexHang).toBe(false);
    expect(risingFast.gravityScale).toBe(1.0);
    expect(risingFast.isFloating).toBe(false);
    expect(risingFast.nextState.fuelRemainingMs).toBe(750);

    const ascendingNearApex = computeBuoyancyStep(
      risingFast.nextState,
      { vy: -115, onGround: false, isClimbing: false, holdJump: true },
      16.67,
    );
    expect(ascendingNearApex.isApexHang).toBe(true);
    expect(ascendingNearApex.gravityScale).toBe(0.58);
    expect(ascendingNearApex.isFloating).toBe(false);
    expect(ascendingNearApex.nextState.fuelRemainingMs).toBe(750);

    const descendingNoJump = computeBuoyancyStep(
      ascendingNearApex.nextState,
      { vy: 90, onGround: false, isClimbing: false, holdJump: false },
      16.67,
    );
    expect(descendingNoJump.isApexHang).toBe(true);
    expect(descendingNoJump.gravityScale).toBe(0.58);
    expect(descendingNoJump.isFloating).toBe(false);

    const fallingFastNoJump = computeBuoyancyStep(
      descendingNoJump.nextState,
      { vy: 220, onGround: false, isClimbing: false, holdJump: false },
      16.67,
    );
    expect(fallingFastNoJump.isApexHang).toBe(false);
    expect(fallingFastNoJump.gravityScale).toBe(1.0);
  });

  it('activates orbital glide while descending and holding jump, then exhausts after 750 ms', () => {
    let state = createInitialBuoyancyState();

    const glide1 = computeBuoyancyStep(
      state,
      { vy: 160, onGround: false, isClimbing: false, holdJump: true },
      250,
    );
    expect(glide1.isFloating).toBe(true);
    expect(glide1.gravityScale).toBe(0.34);
    expect(glide1.maxFallSpeedPxPerSec).toBe(135);
    expect(glide1.airControlMultiplier).toBe(1.12);
    expect(glide1.nextState.fuelRemainingMs).toBe(500);
    expect(glide1.floatRatio).toBeCloseTo(500 / 750, 4);

    state = glide1.nextState;
    const glide2 = computeBuoyancyStep(
      state,
      { vy: 135, onGround: false, isClimbing: false, holdJump: true },
      500,
    );
    expect(glide2.isFloating).toBe(true);
    expect(glide2.nextState.fuelRemainingMs).toBe(0);
    expect(glide2.floatRatio).toBe(0);

    // Once fuel reaches 0, glide stops and normal fall gravity resumes
    const exhausted = computeBuoyancyStep(
      glide2.nextState,
      { vy: 150, onGround: false, isClimbing: false, holdJump: true },
      16.67,
    );
    expect(exhausted.isFloating).toBe(false);
    expect(exhausted.gravityScale).toBe(1.0);
    expect(exhausted.maxFallSpeedPxPerSec).toBeNull();
    expect(exhausted.airControlMultiplier).toBe(1.0);
    expect(exhausted.floatRatio).toBe(0);
  });

  it('resets buoyancy fuel on mid-air deflect and suppresses glide during plunge, dodge, or hitstun', () => {
    const emptyState = {
      fuelRemainingMs: 0,
      isFloating: false,
      hasLeftGroundSinceJump: true,
    };

    const plunged = computeBuoyancyStep(
      createInitialBuoyancyState(),
      { vy: 400, onGround: false, isClimbing: false, holdJump: true, isPlunging: true },
      50,
    );
    expect(plunged.isFloating).toBe(false);
    expect(plunged.gravityScale).toBe(1.0);
    expect(plunged.nextState.fuelRemainingMs).toBe(750);

    const deflected = computeBuoyancyStep(
      emptyState,
      {
        vy: 120,
        onGround: false,
        isClimbing: false,
        holdJump: true,
        deflectTriggered: true,
      },
      150,
    );
    expect(deflected.isFloating).toBe(true);
    expect(deflected.gravityScale).toBe(0.34);
    expect(deflected.nextState.fuelRemainingMs).toBe(600);
  });

  it('clears glide clamp immediately on buoyancy-to-plunge transition without draining remaining fuel', () => {
    const start = createInitialBuoyancyState();
    const gliding = computeBuoyancyStep(
      start,
      { vy: 130, onGround: false, isClimbing: false, holdJump: true },
      200,
    );
    expect(gliding.isFloating).toBe(true);
    expect(gliding.maxFallSpeedPxPerSec).toBe(135);
    expect(gliding.nextState.fuelRemainingMs).toBe(550);

    // Transition immediately from float glide into plunge attack
    const plunging = computeBuoyancyStep(
      gliding.nextState,
      { vy: 820, onGround: false, isClimbing: false, holdJump: true, isPlunging: true },
      50,
    );
    expect(plunging.isFloating).toBe(false);
    expect(plunging.gravityScale).toBe(1.0);
    expect(plunging.maxFallSpeedPxPerSec).toBeNull();
    expect(plunging.airControlMultiplier).toBe(1.0);
    expect(plunging.nextState.fuelRemainingMs).toBe(550);

    // Dodge & hitstun also leave fuel untouched and lift descent cap
    const dodging = computeBuoyancyStep(
      plunging.nextState,
      { vy: 140, onGround: false, isClimbing: false, holdJump: true, isDodging: true },
      50,
    );
    expect(dodging.isFloating).toBe(false);
    expect(dodging.maxFallSpeedPxPerSec).toBeNull();
    expect(dodging.nextState.fuelRemainingMs).toBe(550);

    // Landing restores full 750 ms fuel and resets air flags
    const landed = computeBuoyancyStep(
      dodging.nextState,
      { vy: 0, onGround: true, isClimbing: false, holdJump: false },
      16.67,
    );
    expect(landed.nextState).toEqual(createInitialBuoyancyState());
    expect(landed.floatRatio).toBe(1);
  });

  it('exhausts 750 ms fuel to exact 0 after 45 ticks at 60 Hz (1000/60 ms per tick)', () => {
    let state = createInitialBuoyancyState();
    const dt60 = 1000 / 60;
    let floatingTicks = 0;

    for (let tick = 0; tick < 45; tick += 1) {
      const step = computeBuoyancyStep(
        state,
        { vy: 135, onGround: false, isClimbing: false, holdJump: true },
        dt60,
      );
      if (step.isFloating) floatingTicks += 1;
      state = step.nextState;
    }

    expect(floatingTicks).toBe(45);
    expect(state.fuelRemainingMs).toBe(0);

    const tick46 = computeBuoyancyStep(
      state,
      { vy: 135, onGround: false, isClimbing: false, holdJump: true },
      dt60,
    );
    expect(tick46.isFloating).toBe(false);
    expect(tick46.gravityScale).toBe(1.0);
    expect(tick46.maxFallSpeedPxPerSec).toBeNull();
    expect(tick46.floatRatio).toBe(0);
  });
});
