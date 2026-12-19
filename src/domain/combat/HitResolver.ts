import {
  addInterference,
  openGuardCounterWindow,
  resolveDeflect,
  spendInterference,
  type DeflectOutcome,
  type InterferenceState,
} from './InterferenceCharge';
import { spendStamina, type StaminaState } from './StaminaSystem';
import { applyVeilDamage, type VeilDamageOutcome, type VeilState } from './VeilBreakSystem';

export interface CombatModifiers {
  readonly deflectWindowBonusFrames?: number;
  readonly guardCounterPostureMultiplier?: number;
  readonly dodgeIFrameBonus?: number;
  readonly staminaCostMultiplier?: number;
  readonly riteCostDelta?: number;
  readonly signalArtCostDelta?: number;
  readonly veilBreakDurationBonusSec?: number;
  readonly criticalExecutionMultiplier?: number;
  readonly healRatioOnCritical?: number;
  readonly overloadSelfDamageMultiplier?: number;
  readonly guardChipReduction?: number;
  readonly maxInterferenceBonus?: number;
  readonly decayMultiplier?: number;
}

export type PlayerAttackKind = 'light' | 'heavy' | 'guard_counter' | 'plunge' | 'riposte';

export interface PlayerHitInput {
  readonly attackKind: PlayerAttackKind;
  readonly baseDamage: number;
  readonly basePostureDamage: number;
  readonly baseVeilDamage: number;
  readonly interferenceGain: number;
  readonly classVeilBreakMultiplier: number;
  readonly classCritMultiplier?: number;
  readonly isBackstabOrStaggered?: boolean;
  readonly applyVeilBonusOnLight?: boolean;
  readonly targetHp: number;
  readonly targetPosture: number;
  readonly targetMaxPosture: number;
  readonly targetVeil: VeilState;
  readonly playerHp: number;
  readonly playerMaxHp: number;
  readonly playerInterference: InterferenceState;
  readonly modifiers?: CombatModifiers;
}

export interface PlayerHitResult {
  readonly finalHpDamage: number;
  readonly finalPostureDamage: number;
  readonly finalVeilDamage: number;
  readonly isCritical: boolean;
  readonly postureBroken: boolean;
  readonly veilOutcome: VeilDamageOutcome;
  readonly nextTargetHp: number;
  readonly nextTargetPosture: number;
  readonly nextTargetVeil: VeilState;
  readonly nextPlayerHp: number;
  readonly nextPlayerInterference: InterferenceState;
  readonly triggeredOverload: boolean;
  readonly overloadSelfDamage: number;
  readonly healFromCrit: number;
  readonly hitStopFrames: number;
}

export type IncomingDamageKind = 'physical' | 'radiation' | 'orbital_beam';

export interface EnemyHitInput {
  readonly rawDamage: number;
  readonly damageKind: IncomingDamageKind;
  readonly parryable: boolean;
  readonly playerHp: number;
  readonly playerMaxHp: number;
  readonly playerRadiationResist: number;
  readonly isInvulnerable: boolean;
  readonly isDeflecting: boolean;
  readonly isGuarding: boolean;
  readonly playerInterference: InterferenceState;
  readonly playerStamina: StaminaState;
  readonly enemyVeil?: VeilState;
  readonly classVeilBreakMultiplier?: number;
  readonly modifiers?: CombatModifiers;
}

export type EnemyHitOutcomeKind = 'dodged' | 'deflected' | 'guarded' | 'guard_broken' | 'hit';

export interface EnemyHitResult {
  readonly outcome: EnemyHitOutcomeKind;
  readonly hpDamageTaken: number;
  readonly nextPlayerHp: number;
  readonly playerDied: boolean;
  readonly nextPlayerInterference: InterferenceState;
  readonly nextPlayerStamina: StaminaState;
  readonly deflectOutcome?: DeflectOutcome;
  readonly enemyVeilOutcome?: VeilDamageOutcome;
  readonly nextEnemyVeil?: VeilState;
  readonly hitStopFrames: number;
}

export type RiteKind = 'pulse' | 'heal' | 'projectile' | 'aoe_shatter' | 'poise_buff' | 'blink_slash';

export interface RiteSpec {
  readonly kind: RiteKind;
  readonly interferenceCost: number;
  readonly hpDamage: number;
  readonly postureDamage: number;
  readonly veilDamage: number;
  readonly healHp: number;
  readonly poiseFrames: number;
  readonly rangePx: number;
  readonly aoeRadiusPx: number;
}

export interface RiteEffectInput {
  readonly rite: RiteSpec;
  readonly distancePx: number;
  readonly classVeilBreakMultiplier: number;
  readonly playerHp: number;
  readonly playerMaxHp: number;
  readonly playerInterference: InterferenceState;
  readonly targetHp: number;
  readonly targetPosture: number;
  readonly targetVeil: VeilState;
  readonly targetIsInterruptibleCasting?: boolean;
  readonly modifiers?: CombatModifiers;
}

export interface RiteEffectResult {
  readonly castSucceeded: boolean;
  readonly failureReason?: 'insufficient_interference' | 'already_full_hp';
  readonly targetInRange: boolean;
  readonly interferenceSpent: number;
  readonly healApplied: number;
  readonly poiseFramesGranted: number;
  readonly hpDamageDealt: number;
  readonly postureDamageDealt: number;
  readonly veilDamageDealt: number;
  readonly interruptedCast: boolean;
  readonly postureBroken: boolean;
  readonly veilOutcome?: VeilDamageOutcome;
  readonly nextPlayerHp: number;
  readonly nextPlayerInterference: InterferenceState;
  readonly nextTargetHp: number;
  readonly nextTargetPosture: number;
  readonly nextTargetVeil: VeilState;
  readonly hitStopFrames: number;
}

function safeNonNeg(n: number, fallback = 0): number {
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function safePos(n: number, fallback = 1): number {
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function extendVeilBreakDuration(veil: VeilState, justBroke: boolean, bonusSec?: number): VeilState {
  if (!justBroke || !veil.isBroken || !bonusSec || !Number.isFinite(bonusSec) || bonusSec <= 0) {
    return veil;
  }
  const extraFrames = Math.round(bonusSec * 60);
  if (extraFrames <= 0) return veil;
  return {
    ...veil,
    brokenRemainingFrames: veil.brokenRemainingFrames + extraFrames,
  };
}

export function extractCombatModifiers(aggregatedEffects: Readonly<Record<string, number>>): CombatModifiers {
  return {
    deflectWindowBonusFrames: aggregatedEffects.deflectWindowBonusFrames,
    guardCounterPostureMultiplier: aggregatedEffects.guardCounterPostureMultiplier,
    dodgeIFrameBonus: aggregatedEffects.dodgeIFrameBonus,
    staminaCostMultiplier: aggregatedEffects.staminaCostMultiplier,
    riteCostDelta: aggregatedEffects.riteCostDelta ?? aggregatedEffects.signalArtCostDelta,
    signalArtCostDelta: aggregatedEffects.signalArtCostDelta,
    veilBreakDurationBonusSec: aggregatedEffects.veilBreakDurationBonusSec,
    criticalExecutionMultiplier: aggregatedEffects.criticalExecutionMultiplier,
    healRatioOnCritical: aggregatedEffects.healRatioOnCritical,
    overloadSelfDamageMultiplier: aggregatedEffects.overloadSelfDamageMultiplier,
    guardChipReduction: aggregatedEffects.guardChipReduction,
    maxInterferenceBonus: aggregatedEffects.maxInterferenceBonus,
    decayMultiplier: aggregatedEffects.decayMultiplier,
  };
}

export function resolvePlayerHit(input: PlayerHitInput): PlayerHitResult {
  const mods = input.modifiers;
  const baseDmg = safeNonNeg(input.baseDamage);
  const basePosture = safeNonNeg(input.basePostureDamage);
  const baseVeil = safeNonNeg(input.baseVeilDamage);
  const classVeilMult = safePos(input.classVeilBreakMultiplier, 1.0);
  const classCritMult = safePos(input.classCritMultiplier ?? 1.0, 1.0);

  // Per V4.0 balance spec, classVeilBreakMultiplier boosts Heavy/GuardCounter/Plunge/Riposte (not Light spam by default)
  const applyVeilMult = input.attackKind !== 'light' || input.applyVeilBonusOnLight === true;
  const attackVeilMult = input.attackKind === 'plunge' ? 1.5 : 1.0;
  const scaledVeilDamage = Math.round(baseVeil * (applyVeilMult ? classVeilMult : 1.0) * attackVeilMult);
  const rawVeilOutcome = applyVeilDamage(input.targetVeil, scaledVeilDamage);
  const nextTargetVeil = extendVeilBreakDuration(
    rawVeilOutcome.next,
    rawVeilOutcome.justBroke,
    mods?.veilBreakDurationBonusSec,
  );
  const veilOutcome: VeilDamageOutcome =
    nextTargetVeil === rawVeilOutcome.next ? rawVeilOutcome : { ...rawVeilOutcome, next: nextTargetVeil };

  const gcPostureMult =
    input.attackKind === 'guard_counter' ? safePos(mods?.guardCounterPostureMultiplier ?? 1.0, 1.0) : 1.0;
  const attackPostureMult = input.attackKind === 'plunge' ? 1.75 : 1.0;
  const finalPostureDamage = Math.round(basePosture * gcPostureMult * attackPostureMult);

  const isCritical =
    input.attackKind === 'riposte' || Boolean(input.isBackstabOrStaggered) || veilOutcome.next.isBroken;
  const critExecMult = safePos(mods?.criticalExecutionMultiplier ?? 1.0, 1.0);
  const effectiveCritMultiplier = isCritical ? Math.max(1.0, classCritMult) * critExecMult : 1.0;
  const attackDamageMult =
    input.attackKind === 'riposte' ? 2.4 : input.attackKind === 'plunge' ? 1.5 : 1.0;

  const finalHpDamage = Math.max(
    0,
    Math.round(baseDmg * attackDamageMult * veilOutcome.damageMultiplier * effectiveCritMultiplier),
  );
  const nextTargetHp = Math.max(0, Math.round(safeNonNeg(input.targetHp) - finalHpDamage));

  const maxPosture = safeNonNeg(input.targetMaxPosture);
  const prevPosture = maxPosture > 0 ? Math.min(safeNonNeg(input.targetPosture), maxPosture) : safeNonNeg(input.targetPosture);
  const rawNextPosture = Math.max(0, prevPosture - finalPostureDamage);
  const postureBroken = prevPosture > 0 && rawNextPosture === 0;
  const nextTargetPosture = rawNextPosture;

  const addedInt = addInterference(input.playerInterference, safeNonNeg(input.interferenceGain));
  let nextPlayerHp = safeNonNeg(input.playerHp);
  let overloadSelfDamage = 0;

  if (addedInt.triggeredOverload) {
    const ovMult = safeNonNeg(mods?.overloadSelfDamageMultiplier ?? 1.0, 1.0);
    overloadSelfDamage = Math.round(
      safeNonNeg(input.playerMaxHp) * input.playerInterference.overloadSelfDamageRatio * ovMult,
    );
    nextPlayerHp = Math.max(1, Math.round(nextPlayerHp - overloadSelfDamage));
  }

  let healFromCrit = 0;
  if (isCritical && mods?.healRatioOnCritical && Number.isFinite(mods.healRatioOnCritical) && mods.healRatioOnCritical > 0) {
    healFromCrit = Math.round(safeNonNeg(input.playerMaxHp) * mods.healRatioOnCritical);
    nextPlayerHp = Math.min(safeNonNeg(input.playerMaxHp), nextPlayerHp + healFromCrit);
  }

  const hitStopFrames =
    input.attackKind === 'riposte'
      ? 9
      : veilOutcome.justBroke || input.attackKind === 'plunge'
        ? 7
        : postureBroken
          ? 6
          : input.attackKind === 'light'
            ? 3
            : 5;

  return {
    finalHpDamage,
    finalPostureDamage,
    finalVeilDamage: scaledVeilDamage,
    isCritical,
    postureBroken,
    veilOutcome,
    nextTargetHp,
    nextTargetPosture,
    nextTargetVeil: veilOutcome.next,
    nextPlayerHp,
    nextPlayerInterference: addedInt.next,
    triggeredOverload: addedInt.triggeredOverload,
    overloadSelfDamage,
    healFromCrit,
    hitStopFrames,
  };
}

export function resolveEnemyHit(input: EnemyHitInput): EnemyHitResult {
  const mods = input.modifiers;
  const rawDmg = safeNonNeg(input.rawDamage);
  const playerHp = safeNonNeg(input.playerHp);
  const playerMaxHp = safeNonNeg(input.playerMaxHp);

  if (input.isInvulnerable) {
    return {
      outcome: 'dodged',
      hpDamageTaken: 0,
      nextPlayerHp: playerHp,
      playerDied: false,
      nextPlayerInterference: input.playerInterference,
      nextPlayerStamina: input.playerStamina,
      nextEnemyVeil: input.enemyVeil,
      hitStopFrames: 0,
    };
  }

  if (input.isDeflecting && input.parryable) {
    const deflectRes = resolveDeflect(input.playerInterference, 24);
    let nextPlayerHp = playerHp;
    let selfDmg = 0;
    if (deflectRes.outcome.triggeredOverload) {
      const ovMult = safeNonNeg(mods?.overloadSelfDamageMultiplier ?? 1.0, 1.0);
      selfDmg = Math.round(playerMaxHp * input.playerInterference.overloadSelfDamageRatio * ovMult);
      nextPlayerHp = Math.max(1, playerHp - selfDmg);
    }

    let enemyVeilOutcome: VeilDamageOutcome | undefined;
    let nextEnemyVeil = input.enemyVeil;
    if (input.enemyVeil) {
      const veilMult = safePos(input.classVeilBreakMultiplier ?? 1.0, 1.0);
      const deflectVeilDmg = Math.round((34 + deflectRes.outcome.dischargedAmount * 0.5) * veilMult);
      const rawEnemyVeil = applyVeilDamage(input.enemyVeil, deflectVeilDmg);
      const extended = extendVeilBreakDuration(
        rawEnemyVeil.next,
        rawEnemyVeil.justBroke,
        mods?.veilBreakDurationBonusSec,
      );
      enemyVeilOutcome = extended === rawEnemyVeil.next ? rawEnemyVeil : { ...rawEnemyVeil, next: extended };
      nextEnemyVeil = enemyVeilOutcome.next;
    }

    return {
      outcome: 'deflected',
      hpDamageTaken: selfDmg,
      nextPlayerHp,
      playerDied: false,
      nextPlayerInterference: deflectRes.next,
      nextPlayerStamina: input.playerStamina,
      deflectOutcome: deflectRes.outcome,
      enemyVeilOutcome,
      nextEnemyVeil,
      hitStopFrames: enemyVeilOutcome?.justBroke ? 7 : deflectRes.outcome.hitStopFrames,
    };
  }

  if (input.isGuarding && input.damageKind === 'physical') {
    const staminaCostMult = safePos(mods?.staminaCostMultiplier ?? 1.0, 1.0);
    const guardCost = input.playerStamina.config.guardCostPerHit;
    const stamRes = spendStamina(input.playerStamina, guardCost, {
      allowDebtExhaust: true,
      costMultiplier: staminaCostMult,
    });
    const chipReduction = Math.max(0, Math.min(1, safeNonNeg(mods?.guardChipReduction ?? 0)));
    const baseChipRatio = stamRes.exhaustedJustTriggered ? 0.5 : 0.2;
    const chipDamage = Math.round(rawDmg * baseChipRatio * (1 - chipReduction));
    const nextHp = Math.max(0, playerHp - chipDamage);
    const nextInt = stamRes.exhaustedJustTriggered
      ? input.playerInterference
      : openGuardCounterWindow(input.playerInterference, 20);

    return {
      outcome: stamRes.exhaustedJustTriggered ? 'guard_broken' : 'guarded',
      hpDamageTaken: chipDamage,
      nextPlayerHp: nextHp,
      playerDied: nextHp === 0,
      nextPlayerInterference: nextInt,
      nextPlayerStamina: stamRes.next,
      nextEnemyVeil: input.enemyVeil,
      hitStopFrames: stamRes.exhaustedJustTriggered ? 5 : 3,
    };
  }

  let effectiveDamage = rawDmg;
  if (input.damageKind === 'radiation') {
    const clampedResist = Math.max(0, Math.min(0.9, safeNonNeg(input.playerRadiationResist)));
    effectiveDamage = Math.round(rawDmg * (1 - clampedResist));
  } else {
    effectiveDamage = Math.round(rawDmg);
  }

  const nextHp = Math.max(0, playerHp - effectiveDamage);
  return {
    outcome: 'hit',
    hpDamageTaken: effectiveDamage,
    nextPlayerHp: nextHp,
    playerDied: nextHp === 0,
    nextPlayerInterference: input.playerInterference,
    nextPlayerStamina: input.playerStamina,
    nextEnemyVeil: input.enemyVeil,
    hitStopFrames: 4,
  };
}

export function resolveRiteEffect(input: RiteEffectInput): RiteEffectResult {
  const { rite, modifiers } = input;
  const playerHp = safeNonNeg(input.playerHp);
  const playerMaxHp = safeNonNeg(input.playerMaxHp);
  const targetHp = safeNonNeg(input.targetHp);
  const targetPosture = safeNonNeg(input.targetPosture);

  // Do not waste interference on a pure heal rite while already at full HP
  if (rite.kind === 'heal' && rite.hpDamage <= 0 && rite.veilDamage <= 0 && playerHp >= playerMaxHp) {
    return {
      castSucceeded: false,
      failureReason: 'already_full_hp',
      targetInRange: false,
      interferenceSpent: 0,
      healApplied: 0,
      poiseFramesGranted: 0,
      hpDamageDealt: 0,
      postureDamageDealt: 0,
      veilDamageDealt: 0,
      interruptedCast: false,
      postureBroken: false,
      nextPlayerHp: playerHp,
      nextPlayerInterference: input.playerInterference,
      nextTargetHp: targetHp,
      nextTargetPosture: targetPosture,
      nextTargetVeil: input.targetVeil,
      hitStopFrames: 0,
    };
  }

  const rawDelta = modifiers?.riteCostDelta ?? modifiers?.signalArtCostDelta ?? 0;
  const costDelta = Number.isFinite(rawDelta) ? rawDelta : 0;
  const effectiveCost = Math.max(0, rite.interferenceCost + costDelta);
  const spent = spendInterference(input.playerInterference, effectiveCost);

  if (!spent.ok) {
    return {
      castSucceeded: false,
      failureReason: 'insufficient_interference',
      targetInRange: false,
      interferenceSpent: 0,
      healApplied: 0,
      poiseFramesGranted: 0,
      hpDamageDealt: 0,
      postureDamageDealt: 0,
      veilDamageDealt: 0,
      interruptedCast: false,
      postureBroken: false,
      nextPlayerHp: playerHp,
      nextPlayerInterference: input.playerInterference,
      nextTargetHp: targetHp,
      nextTargetPosture: targetPosture,
      nextTargetVeil: input.targetVeil,
      hitStopFrames: 0,
    };
  }

  const healAmount = safeNonNeg(rite.healHp);
  const nextPlayerHp = Math.min(playerMaxHp, playerHp + healAmount);
  const healApplied = nextPlayerHp - playerHp;
  const poiseFramesGranted = Math.floor(safeNonNeg(rite.poiseFrames));

  const maxReach = Math.max(safeNonNeg(rite.rangePx), safeNonNeg(rite.aoeRadiusPx));
  const safeDist = Number.isFinite(input.distancePx) ? Math.max(0, input.distancePx) : Number.POSITIVE_INFINITY;
  const hasOffensivePayload = rite.hpDamage > 0 || rite.veilDamage > 0 || rite.postureDamage > 0;
  const targetInRange = hasOffensivePayload && safeDist <= maxReach && targetHp > 0;

  if (!targetInRange) {
    return {
      castSucceeded: true,
      targetInRange: false,
      interferenceSpent: effectiveCost,
      healApplied,
      poiseFramesGranted,
      hpDamageDealt: 0,
      postureDamageDealt: 0,
      veilDamageDealt: 0,
      interruptedCast: false,
      postureBroken: false,
      nextPlayerHp,
      nextPlayerInterference: spent.next,
      nextTargetHp: targetHp,
      nextTargetPosture: targetPosture,
      nextTargetVeil: input.targetVeil,
      hitStopFrames: 0,
    };
  }

  const veilMult = safePos(input.classVeilBreakMultiplier, 1.0);
  const veilDamageDealt = Math.round(safeNonNeg(rite.veilDamage) * veilMult);
  const rawVeilOutcome = applyVeilDamage(input.targetVeil, veilDamageDealt);
  const nextTargetVeil = extendVeilBreakDuration(
    rawVeilOutcome.next,
    rawVeilOutcome.justBroke,
    modifiers?.veilBreakDurationBonusSec,
  );
  const veilOutcome: VeilDamageOutcome =
    nextTargetVeil === rawVeilOutcome.next ? rawVeilOutcome : { ...rawVeilOutcome, next: nextTargetVeil };

  const hpDamageDealt = Math.round(safeNonNeg(rite.hpDamage) * veilOutcome.damageMultiplier);
  const nextTargetHp = Math.max(0, targetHp - hpDamageDealt);

  const postureDamageDealt = Math.round(safeNonNeg(rite.postureDamage));
  const nextTargetPosture = Math.max(0, targetPosture - postureDamageDealt);
  const postureBroken = targetPosture > 0 && nextTargetPosture === 0;

  const interruptedCast =
    Boolean(input.targetIsInterruptibleCasting) &&
    (rite.kind === 'pulse' || rite.kind === 'aoe_shatter' || rite.kind === 'projectile');

  const hitStopFrames = veilOutcome.justBroke || interruptedCast ? 7 : hpDamageDealt > 0 ? 4 : 0;

  return {
    castSucceeded: true,
    targetInRange: true,
    interferenceSpent: effectiveCost,
    healApplied,
    poiseFramesGranted,
    hpDamageDealt,
    postureDamageDealt,
    veilDamageDealt,
    interruptedCast,
    postureBroken,
    veilOutcome,
    nextPlayerHp,
    nextPlayerInterference: spent.next,
    nextTargetHp,
    nextTargetPosture,
    nextTargetVeil: veilOutcome.next,
    hitStopFrames,
  };
}
