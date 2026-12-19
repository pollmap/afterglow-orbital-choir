import { describe, expect, it } from 'vitest';
import {
  advanceCombo,
  computeChargedHeavyMultiplier,
  createComboState,
  tickComboWindow,
} from '../../src/domain/combat/ComboSystem';
import { resolveEnemyHit, resolveRiteEffect } from '../../src/domain/combat/HitResolver';
import { InputBuffer } from '../../src/domain/combat/InputBuffer';
import { createInterferenceState } from '../../src/domain/combat/InterferenceCharge';
import { createStaminaState } from '../../src/domain/combat/StaminaSystem';
import { createVeilState, tickVeilBreak } from '../../src/domain/combat/VeilBreakSystem';
import {
  createDefaultActionBindings,
  rebindAction,
  sanitizeActionBindingMap,
} from '../../src/domain/input/InputActions';
import {
  applyLevelUp,
  createInitialLevelStats,
  getLevelFromStats,
  MAX_ATTRIBUTE_LEVEL,
  sanitizeLevelStats,
} from '../../src/domain/progression/LevelingSystem';
import {
  createStoryState,
  getRemainingCharterGuardians,
  hydrateStoryState,
  isBossDefeated,
  recordBossDefeated,
  recordEnding,
} from '../../src/domain/quests/StoryState';
import { InputBindingsRepository } from '../../src/infrastructure/input/InputBindingsRepository';

describe('Gate 2 Challenger Boundary & Regression Suite', () => {
  it('keeps pause valid when binding Escape to another action and cleanly swaps Mouse0 from light_attack', () => {
    const base = createDefaultActionBindings();
    const escBound = rebindAction(base, 'interact', { kind: 'key', code: 'Escape' });
    expect(escBound.interact.primary).toEqual({ kind: 'key', code: 'Escape' });
    expect(escBound.pause.primary).toEqual({ kind: 'key', code: 'KeyE' });

    const mouse0Bound = rebindAction(escBound, 'heavy_attack', { kind: 'mouse', button: 0 });
    expect(mouse0Bound.heavy_attack.primary).toEqual({ kind: 'mouse', button: 0 });
    expect(mouse0Bound.light_attack.primary).toEqual({ kind: 'key', code: 'KeyC' });
    expect(mouse0Bound.light_attack.secondary).toEqual({ kind: 'key', code: 'KeyF' });

    // Invalid input source must be ignored without corrupting bindings
    const invalid = rebindAction(mouse0Bound, 'jump', { kind: 'key', code: '' });
    expect(invalid).toEqual(mouse0Bound);
  });

  it('recovers cleanly from corrupt localStorage JSON in InputBindingsRepository', () => {
    const prevWindow = (globalThis as { window?: unknown }).window;
    try {
      (globalThis as { window?: unknown }).window = {
        localStorage: {
          getItem: () => '{corrupt_json_payload!!!',
          setItem: () => undefined,
          removeItem: () => undefined,
        },
      };
      const repo = new InputBindingsRepository('test_corrupt_key');
      const loaded = repo.load();
      expect(loaded).toEqual(createDefaultActionBindings());

      const sanitizedArray = sanitizeActionBindingMap(['invalid']);
      expect(sanitizedArray).toEqual(createDefaultActionBindings());
    } finally {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  });

  it('enforces LevelingSystem max attribute cap (50) and max total level (197) with safe residue bounds', () => {
    let stats = createInitialLevelStats();
    let residue = 50_000_000;
    for (let i = 1; i < MAX_ATTRIBUTE_LEVEL; i += 1) {
      const res = applyLevelUp(stats, 'vigor', residue);
      expect(res.ok).toBe(true);
      stats = res.nextStats;
      residue = res.nextResidue;
    }
    expect(stats.vigor).toBe(50);
    expect(getLevelFromStats(stats)).toBe(50);
    const blocked = applyLevelUp(stats, 'vigor', residue);
    expect(blocked.ok).toBe(false);
    expect(blocked.reason).toBe('max_attribute_reached');

    const maxAll = sanitizeLevelStats({ vigor: 99, endurance: 99, might: 99, resonance: 99 });
    expect(getLevelFromStats(maxAll)).toBe(1 + 49 * 4);
    expect(applyLevelUp(maxAll, 'resonance', 0).reason).toBe('max_attribute_reached');

    expect(sanitizeLevelStats({ vigor: Number.NaN, endurance: Infinity, might: 500, resonance: -10 })).toEqual({
      level: 50,
      vigor: 1,
      endurance: 1,
      might: 50,
      resonance: 1,
    });
  });

  it('resets ComboSystem cleanly after timeout and handles negative/NaN charge frames safely', () => {
    const s1 = advanceCombo(createComboState(), 12).next;
    expect(s1.step).toBe(1);
    const mid = tickComboWindow(s1, 11);
    expect(mid.windowRemainingFrames).toBe(1);
    const expired = tickComboWindow(mid, 1);
    expect(expired).toEqual({ step: 0, windowRemainingFrames: 0 });
    expect(advanceCombo(expired, 12).currentStep).toBe(0);

    expect(computeChargedHeavyMultiplier(-10).damageMultiplier).toBe(1.0);
    expect(computeChargedHeavyMultiplier(Number.NaN).damageMultiplier).toBe(1.0);
  });

  it('tracks all 5 campaign bosses, auto-unlocks flag_charter_mandates_ready after 4 wardens, and records 3 endings', () => {
    let state = createStoryState();
    expect(getRemainingCharterGuardians(state)).toHaveLength(4);

    for (const bossId of ['auriel_warden_04', 'drainer_02', 'orchard_prime'] as const) {
      state = recordBossDefeated(state, bossId).next;
      expect(isBossDefeated(state, bossId)).toBe(true);
      expect(state.flags.flag_charter_mandates_ready).toBe(false);
    }
    expect(getRemainingCharterGuardians(state)).toEqual(['vigil_nexus']);

    state = recordBossDefeated(state, 'vigil_nexus').next;
    expect(state.flags.flag_charter_mandates_ready).toBe(true);
    expect(getRemainingCharterGuardians(state)).toEqual([]);

    state = recordBossDefeated(state, 'golden_shepherd_crown').next;
    expect(isBossDefeated(state, 'golden_shepherd_crown')).toBe(true);
    state = recordEnding(state, 'new_covenant');
    expect(state.endingId).toBe('new_covenant');
  });

  it('sets flag_record_current_packet_01 on auriel_warden_04 defeat and backfills on hydration', () => {
    const initial = createStoryState();
    expect(initial.flags.flag_record_current_packet_01).toBe(false);

    // Other bosses must not set Auriel's packet flag
    const afterDrainer = recordBossDefeated(initial, 'drainer_02').next;
    expect(afterDrainer.flags.flag_record_current_packet_01).toBe(false);

    // Defeating Auriel grants relay_spool, record_current_packet_01, and Tier 2
    const aurielRes = recordBossDefeated(afterDrainer, 'auriel_warden_04');
    expect(aurielRes.next.flags.flag_auriel_defeated).toBe(true);
    expect(aurielRes.next.flags.flag_relay_spool_acquired).toBe(true);
    expect(aurielRes.next.flags.flag_record_current_packet_01).toBe(true);
    expect(aurielRes.next.maxUnlockedTier).toBe(2);

    // Hydrating legacy saves with defeatedBosses or flag_auriel_defeated backfills packet flag
    const fromBossList = hydrateStoryState({ defeatedBosses: ['auriel_warden_04'] });
    expect(fromBossList.flags.flag_record_current_packet_01).toBe(true);

    const fromFlag = hydrateStoryState({ flags: { flag_auriel_defeated: true } });
    expect(fromFlag.flags.flag_record_current_packet_01).toBe(true);
  });

  it('prevents multi-target AoE rite double-heal when payload healHp is zeroed and syncs projectile deflect veil/interference', () => {
    const enemyVeil = createVeilState(35, 132, 120);
    const playerInt = { ...createInterferenceState(100), current: 60 };
    const stamina = createStaminaState(100, {
      regenPerSec: 28,
      regenDelayFrames: 24,
      dodgeCost: 20,
      guardCostPerHit: 16,
    });

    // Multi-target AoE rite with healHp: 0 leaves player HP unchanged across targets
    const scaledPayloadRite = {
      kind: 'aoe_shatter' as const,
      interferenceCost: 0,
      hpDamage: 30,
      postureDamage: 24,
      veilDamage: 20,
      healHp: 0,
      poiseFrames: 0,
      rangePx: 140,
      aoeRadiusPx: 140,
    };
    const r1 = resolveRiteEffect({
      rite: scaledPayloadRite,
      distancePx: 40,
      classVeilBreakMultiplier: 1.0,
      playerHp: 60,
      playerMaxHp: 110,
      playerInterference: playerInt,
      targetHp: 90,
      targetPosture: 60,
      targetVeil: enemyVeil,
    });
    const r2 = resolveRiteEffect({
      rite: scaledPayloadRite,
      distancePx: 60,
      classVeilBreakMultiplier: 1.0,
      playerHp: r1.nextPlayerHp,
      playerMaxHp: 110,
      playerInterference: r1.nextPlayerInterference,
      targetHp: 90,
      targetPosture: 60,
      targetVeil: enemyVeil,
    });
    expect(r1.healApplied).toBe(0);
    expect(r2.healApplied).toBe(0);
    expect(r2.nextPlayerHp).toBe(60);
    expect(r1.hpDamageDealt).toBeGreaterThan(0);

    // Deflecting a parryable projectile discharges accumulated interference and damages source enemy veil
    const deflectRes = resolveEnemyHit({
      rawDamage: 14,
      damageKind: 'physical',
      parryable: true,
      playerHp: 100,
      playerMaxHp: 110,
      playerRadiationResist: 0.1,
      isInvulnerable: false,
      isDeflecting: true,
      isGuarding: false,
      playerInterference: playerInt,
      playerStamina: stamina,
      enemyVeil,
      classVeilBreakMultiplier: 1.25,
    });
    expect(deflectRes.outcome).toBe('deflected');
    expect(deflectRes.nextPlayerInterference.current).toBe(0);
    expect(deflectRes.deflectOutcome?.dischargedAmount).toBe(60);
    expect(deflectRes.nextEnemyVeil).toBeDefined();
    expect(deflectRes.nextEnemyVeil!.isBroken).toBe(true);
    expect(deflectRes.enemyVeilOutcome?.justBroke).toBe(true);

    // InputBuffer expires stale light_attack cleanly so ripostePending clears when unbuffered
    const buf = new InputBuffer(8);
    buf.push('light_attack', 10);
    expect(buf.peekActions(17)).toEqual(['light_attack']);
    expect(buf.peekActions(18)).toEqual([]);
  });

  it('preserves full multi-tick Veil-Break punish window across 60Hz ticks without premature expiry', () => {
    // Auriel 3.0s (180 ticks) Veil-Break + 4.0s (240 ticks) disruption resistance
    let veil = createVeilState(100, 180, 240);
    const heavyBreak = resolveEnemyHit({
      rawDamage: 20,
      damageKind: 'physical',
      parryable: true,
      playerHp: 110,
      playerMaxHp: 110,
      playerRadiationResist: 0.1,
      isInvulnerable: false,
      isDeflecting: true,
      isGuarding: false,
      playerInterference: { ...createInterferenceState(100), current: 80 },
      playerStamina: createStaminaState(100, {
        regenPerSec: 28,
        regenDelayFrames: 24,
        dodgeCost: 20,
        guardCostPerHit: 16,
      }),
      enemyVeil: veil,
      classVeilBreakMultiplier: 1.4,
    });
    expect(heavyBreak.enemyVeilOutcome?.justBroke).toBe(true);
    veil = heavyBreak.nextEnemyVeil!;
    expect(veil.isBroken).toBe(true);
    expect(veil.brokenRemainingFrames).toBe(180);

    // Step 179 ticks -> still broken and vulnerable for punish
    for (let t = 0; t < 179; t += 1) {
      veil = tickVeilBreak(veil);
    }
    expect(veil.isBroken).toBe(true);
    expect(veil.brokenRemainingFrames).toBe(1);

    // 180th tick ends broken window and enters disruption resistance cooldown
    veil = tickVeilBreak(veil);
    expect(veil.isBroken).toBe(false);
    expect(veil.disruptionResistanceRemainingFrames).toBe(240);
  });
});
