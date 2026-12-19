import Phaser from 'phaser';
import {
  resolvePlayerHit,
  resolveRiteEffect,
  type EnemyHitOutcomeKind,
} from '../../domain/combat/HitResolver';
import {
  type PendingPlungeImpact,
  type PendingRitePayload,
  type PlayerController,
} from '../player/PlayerController';
import { type EnemyAI } from '../enemies/EnemyAI';
import { type AurielBossAI } from '../enemies/AurielBossAI';
import { type GothicVfxManager } from '../vfx/GothicVfx';
import { type GothicAudioEngine } from '../../infrastructure/audio/GothicAudioEngine';

export interface CombatCoordinatorCallbacks {
  readonly onHitStop?: (ticks: number) => void;
  readonly onResidueGained?: (amount: number, x: number, y: number) => void;
  readonly onEnemyKilled?: (enemyId: string, x: number, y: number) => void;
  readonly onFirstAurielVeilBreak?: () => void;
  readonly onBossDefeated?: (bossId: string, residueDrop: number) => void;
  readonly onPlayerDamaged?: (damage: number, outcome: EnemyHitOutcomeKind) => void;
  readonly onPlayerDied?: () => void;
}

interface FloatingNumber {
  readonly text: Phaser.GameObjects.Text;
  lifeTicks: number;
  readonly maxLifeTicks: number;
}

/**
 * Coordinates 60Hz fixed-step combat interactions between PlayerController,
 * standard EnemyAI instances, and parameterized BossAI instances through HitResolver.
 */
export class CombatCoordinator {
  private readonly scene: Phaser.Scene;
  private readonly player: PlayerController;
  private readonly vfx?: GothicVfxManager;
  private readonly audio?: GothicAudioEngine;
  private readonly callbacks: CombatCoordinatorCallbacks;

  private enemies: EnemyAI[] = [];
  private boss: AurielBossAI | null = null;

  private lastPlayerSwingId = -1;
  private readonly hitTargetsInCurrentSwing = new Set<object>();
  private readonly lastEnemySwingHit = new WeakMap<object, number>();
  private lastRailSurgeTickHit = -1;
  private readonly floatingNumbers: FloatingNumber[] = [];
  private destroyed = false;

  constructor(
    scene: Phaser.Scene,
    player: PlayerController,
    options: {
      readonly vfx?: GothicVfxManager;
      readonly audio?: GothicAudioEngine;
      readonly callbacks?: CombatCoordinatorCallbacks;
    } = {},
  ) {
    this.scene = scene;
    this.player = player;
    this.vfx = options.vfx;
    this.audio = options.audio;
    this.callbacks = options.callbacks ?? {};
  }

  public setEnemies(enemies: EnemyAI[]): void {
    this.enemies = enemies;
  }

  public setBoss(boss: AurielBossAI | null): void {
    this.boss = boss;
    this.lastRailSurgeTickHit = -1;
  }

  public getEnemies(): readonly EnemyAI[] {
    return this.enemies;
  }

  public getBoss(): AurielBossAI | null {
    return this.boss;
  }

  public getAliveEnemyCount(): number {
    let count = 0;
    for (const e of this.enemies) {
      if (e.isAlive()) count += 1;
    }
    if (this.boss && this.boss.isAlive()) count += 1;
    return count;
  }

  /** Finds nearest staggered/riposte-vulnerable enemy or boss within `maxDistPx` (default 88px). */
  public findRiposteTarget(maxDistPx = 88): EnemyAI | AurielBossAI | null {
    if (!this.player.isAlive()) return null;
    const playerBox = this.player.getHurtbox();
    let best: EnemyAI | AurielBossAI | null = null;
    let bestDist = maxDistPx;

    for (const enemy of this.enemies) {
      if (!enemy.isRiposteVulnerable()) continue;
      const box = enemy.getHurtbox();
      const d = Math.hypot(box.centerX - playerBox.centerX, box.centerY - playerBox.centerY);
      if (d <= bestDist) {
        bestDist = d;
        best = enemy;
      }
    }

    if (this.boss && this.boss.isRiposteVulnerable()) {
      const box = this.boss.getHurtbox();
      const d = Math.hypot(box.centerX - playerBox.centerX, box.centerY - playerBox.centerY);
      if (d <= bestDist) {
        best = this.boss;
      }
    }

    return best;
  }

  public hasRiposteTargetInRange(maxDistPx = 88): boolean {
    return this.findRiposteTarget(maxDistPx) !== null;
  }

  /**
   * Advances all combat entities and resolves hits/parries/plunges/ripostes/rites/projectiles at 60Hz.
   */
  public stepTick(
    timeSec: number,
    options: { readonly playerProtectedInSanctuary?: boolean } = {},
  ): void {
    if (this.destroyed) return;

    this.player.stepTick(timeSec);

    const px = this.player.sprite.x;
    const py = this.player.getHurtbox().centerY;
    const aiStepOpts = options.playerProtectedInSanctuary
      ? { playerProtectedInSanctuary: true }
      : undefined;

    for (const enemy of this.enemies) {
      enemy.stepTick(px, py, timeSec, aiStepOpts);
    }
    if (this.boss) {
      this.boss.stepTick(px, py, timeSec, aiStepOpts);
    }

    if (this.player.isAlive()) {
      this.resolvePlayerMeleeAttacks();
      this.resolvePlayerPlungeImpacts();
      this.resolvePlayerRitePayloads();
      this.resolvePlayerProjectiles();
      this.resolveIncomingEnemyAttacks();
      this.resolveIncomingBossAttacks();
    }

    this.stepFloatingNumbers();
  }

  private resolvePlayerMeleeAttacks(): void {
    const activeMelee = this.player.getActiveMeleeAttack();
    if (!activeMelee) return;

    if (activeMelee.swingId !== this.lastPlayerSwingId) {
      this.lastPlayerSwingId = activeMelee.swingId;
      this.hitTargetsInCurrentSwing.clear();
    }

    const cls = this.player.getClassData();
    const mods = this.player.getCombatModifiers();
    const scaledDamage = Math.max(1, Math.round(activeMelee.spec.damage * activeMelee.damageMultiplier));
    const scaledPosture = Math.max(
      0,
      Math.round(activeMelee.spec.postureDamage * activeMelee.postureMultiplier),
    );
    const scaledVeil = Math.max(0, Math.round(activeMelee.spec.veilDamage * activeMelee.veilMultiplier));

    for (const enemy of this.enemies) {
      if (!enemy.isAlive() || this.hitTargetsInCurrentSwing.has(enemy)) continue;
      const enemyBox = enemy.getHurtbox();
      if (!Phaser.Geom.Intersects.RectangleToRectangle(activeMelee.rect, enemyBox)) continue;

      this.hitTargetsInCurrentSwing.add(enemy);
      const wasRiposteTarget = activeMelee.kind === 'riposte' && enemy.isRiposteVulnerable();
      const effectiveKind = wasRiposteTarget
        ? 'riposte'
        : activeMelee.kind === 'riposte'
          ? 'heavy'
          : activeMelee.kind;

      const isBackstab =
        (activeMelee.facing === 1 && this.player.sprite.x < enemy.sprite.x && enemy.getBody().velocity.x > 0) ||
        (activeMelee.facing === -1 && this.player.sprite.x > enemy.sprite.x && enemy.getBody().velocity.x < 0);

      const hit = resolvePlayerHit({
        attackKind: effectiveKind,
        baseDamage: scaledDamage,
        basePostureDamage: scaledPosture,
        baseVeilDamage: scaledVeil,
        interferenceGain: activeMelee.spec.interferenceGain,
        classVeilBreakMultiplier: cls.veilBreakMultiplier,
        classCritMultiplier: cls.critMultiplier,
        isBackstabOrStaggered: enemy.isStaggered() || isBackstab || activeMelee.critMarkBonus,
        applyVeilBonusOnLight: activeMelee.appliesVeilBonus,
        targetHp: enemy.getHp(),
        targetPosture: enemy.getPosture(),
        targetMaxPosture: enemy.def.maxPosture,
        targetVeil: enemy.getVeilState(),
        playerHp: this.player.getHp(),
        playerMaxHp: this.player.getMaxHp(),
        playerInterference: this.player.getInterferenceState(),
        modifiers: mods,
      });

      this.player.applyHitOutcomeFromResolver(hit.nextPlayerHp, hit.nextPlayerInterference);
      enemy.applyResolvedDamage({
        nextHp: hit.nextTargetHp,
        nextPosture: hit.nextTargetPosture,
        nextVeil: hit.nextTargetVeil,
        veilJustBroke: hit.veilOutcome.justBroke,
        postureBroken: hit.postureBroken,
        knockbackFromX: this.player.sprite.x,
      });

      if (wasRiposteTarget) {
        enemy.consumeRiposteVulnerability();
        this.audio?.playRiposte();
        this.vfx?.triggerRiposteStrike(enemy.sprite.x, enemyBox.centerY, activeMelee.facing);
        this.spawnLabel(enemy.sprite.x, enemyBox.top - 24, '치명타!', '#fbbf24', '16px');
        this.callbacks.onHitStop?.(Math.max(9, hit.hitStopFrames));
      } else {
        this.audio?.playHit(hit.isCritical);
        this.vfx?.triggerHitFlash(enemy.sprite.x, enemyBox.centerY, hit.isCritical, activeMelee.facing);
        this.callbacks.onHitStop?.(hit.hitStopFrames);
      }

      this.spawnDamageNumber(
        enemy.sprite.x,
        enemyBox.top - 10,
        hit.finalHpDamage,
        hit.isCritical,
        hit.veilOutcome.resisted,
      );
    }

    if (this.boss && this.boss.isAlive() && !this.hitTargetsInCurrentSwing.has(this.boss)) {
      const bossBox = this.boss.getHurtbox();
      if (Phaser.Geom.Intersects.RectangleToRectangle(activeMelee.rect, bossBox)) {
        this.hitTargetsInCurrentSwing.add(this.boss);
        const wasRiposteTarget = activeMelee.kind === 'riposte' && this.boss.isRiposteVulnerable();
        const effectiveKind = wasRiposteTarget
          ? 'riposte'
          : activeMelee.kind === 'riposte'
            ? 'heavy'
            : activeMelee.kind;

        const hit = resolvePlayerHit({
          attackKind: effectiveKind,
          baseDamage: scaledDamage,
          basePostureDamage: scaledPosture,
          baseVeilDamage: scaledVeil,
          interferenceGain: activeMelee.spec.interferenceGain,
          classVeilBreakMultiplier: cls.veilBreakMultiplier,
          classCritMultiplier: cls.critMultiplier,
          isBackstabOrStaggered: this.boss.isStaggered() || activeMelee.critMarkBonus,
          applyVeilBonusOnLight: activeMelee.appliesVeilBonus,
          targetHp: this.boss.getHp(),
          targetPosture: this.boss.getPosture(),
          targetMaxPosture: this.boss.def.maxPosture,
          targetVeil: this.boss.getVeilState(),
          playerHp: this.player.getHp(),
          playerMaxHp: this.player.getMaxHp(),
          playerInterference: this.player.getInterferenceState(),
          modifiers: mods,
        });

        this.player.applyHitOutcomeFromResolver(hit.nextPlayerHp, hit.nextPlayerInterference);
        this.boss.applyResolvedDamage({
          nextHp: hit.nextTargetHp,
          nextPosture: hit.nextTargetPosture,
          nextVeil: hit.nextTargetVeil,
          veilJustBroke: hit.veilOutcome.justBroke,
          postureBroken: hit.postureBroken,
        });

        if (wasRiposteTarget) {
          this.boss.consumeRiposteVulnerability();
          this.audio?.playRiposte();
          this.vfx?.triggerRiposteStrike(this.boss.sprite.x, bossBox.centerY, activeMelee.facing);
          this.spawnLabel(this.boss.sprite.x, bossBox.top - 26, '치명타!', '#fbbf24', '18px');
          this.callbacks.onHitStop?.(Math.max(9, hit.hitStopFrames));
        } else {
          this.audio?.playHit(hit.isCritical);
          this.vfx?.triggerHitFlash(this.boss.sprite.x, bossBox.centerY, hit.isCritical, activeMelee.facing);
          this.callbacks.onHitStop?.(hit.hitStopFrames);
        }

        this.spawnDamageNumber(
          this.boss.sprite.x,
          bossBox.top - 10,
          hit.finalHpDamage,
          hit.isCritical,
          hit.veilOutcome.resisted,
        );
      }
    }
  }

  private resolvePlayerPlungeImpacts(): void {
    const impacts = this.player.consumePendingPlungeImpacts();
    if (impacts.length === 0) return;
    for (const impact of impacts) {
      this.applyPlungeImpact(impact);
    }
  }

  private applyPlungeImpact(impact: PendingPlungeImpact): void {
    const cls = this.player.getClassData();
    const mods = this.player.getCombatModifiers();
    const shockCircle = new Phaser.Geom.Circle(impact.x, impact.y - 24, impact.radiusPx);

    const baseDamage = Math.max(1, Math.round(impact.spec.damage * impact.damageMultiplier));
    const basePosture = Math.max(0, Math.round(impact.spec.postureDamage * impact.postureMultiplier));
    const baseVeil = Math.max(0, Math.round(impact.spec.veilDamage * impact.veilMultiplier));

    for (const enemy of this.enemies) {
      if (!enemy.isAlive()) continue;
      const box = enemy.getHurtbox();
      if (!Phaser.Geom.Intersects.CircleToRectangle(shockCircle, box)) continue;

      const hit = resolvePlayerHit({
        attackKind: 'plunge',
        baseDamage,
        basePostureDamage: basePosture,
        baseVeilDamage: baseVeil,
        interferenceGain: impact.spec.interferenceGain,
        classVeilBreakMultiplier: cls.veilBreakMultiplier,
        classCritMultiplier: cls.critMultiplier,
        isBackstabOrStaggered: enemy.isStaggered() || impact.critMarkBonus,
        applyVeilBonusOnLight: true,
        targetHp: enemy.getHp(),
        targetPosture: enemy.getPosture(),
        targetMaxPosture: enemy.def.maxPosture,
        targetVeil: enemy.getVeilState(),
        playerHp: this.player.getHp(),
        playerMaxHp: this.player.getMaxHp(),
        playerInterference: this.player.getInterferenceState(),
        modifiers: mods,
      });

      this.player.applyHitOutcomeFromResolver(hit.nextPlayerHp, hit.nextPlayerInterference);
      enemy.applyResolvedDamage({
        nextHp: hit.nextTargetHp,
        nextPosture: hit.nextTargetPosture,
        nextVeil: hit.nextTargetVeil,
        veilJustBroke: hit.veilOutcome.justBroke,
        postureBroken: hit.postureBroken,
        knockbackFromX: impact.x,
      });
      this.spawnDamageNumber(enemy.sprite.x, box.top - 10, hit.finalHpDamage, hit.isCritical, hit.veilOutcome.resisted);
      this.callbacks.onHitStop?.(hit.hitStopFrames);
    }

    if (this.boss && this.boss.isAlive()) {
      const box = this.boss.getHurtbox();
      if (Phaser.Geom.Intersects.CircleToRectangle(shockCircle, box)) {
        const hit = resolvePlayerHit({
          attackKind: 'plunge',
          baseDamage,
          basePostureDamage: basePosture,
          baseVeilDamage: baseVeil,
          interferenceGain: impact.spec.interferenceGain,
          classVeilBreakMultiplier: cls.veilBreakMultiplier,
          classCritMultiplier: cls.critMultiplier,
          isBackstabOrStaggered: this.boss.isStaggered() || impact.critMarkBonus,
          applyVeilBonusOnLight: true,
          targetHp: this.boss.getHp(),
          targetPosture: this.boss.getPosture(),
          targetMaxPosture: this.boss.def.maxPosture,
          targetVeil: this.boss.getVeilState(),
          playerHp: this.player.getHp(),
          playerMaxHp: this.player.getMaxHp(),
          playerInterference: this.player.getInterferenceState(),
          modifiers: mods,
        });

        this.player.applyHitOutcomeFromResolver(hit.nextPlayerHp, hit.nextPlayerInterference);
        this.boss.applyResolvedDamage({
          nextHp: hit.nextTargetHp,
          nextPosture: hit.nextTargetPosture,
          nextVeil: hit.nextTargetVeil,
          veilJustBroke: hit.veilOutcome.justBroke,
          postureBroken: hit.postureBroken,
        });
        this.spawnDamageNumber(this.boss.sprite.x, box.top - 10, hit.finalHpDamage, hit.isCritical, hit.veilOutcome.resisted);
        this.callbacks.onHitStop?.(hit.hitStopFrames);
      }
    }
  }

  private resolvePlayerRitePayloads(): void {
    const payloads = this.player.consumePendingRitePayloads();
    if (payloads.length === 0) return;

    for (const payload of payloads) {
      this.applyRitePayload(payload);
    }
  }

  private applyRitePayload(payload: PendingRitePayload): void {
    const cls = this.player.getClassData();
    const mods = this.player.getCombatModifiers();
    const ritePower = this.player.getRitePowerMultiplier();
    const scaledRite = {
      ...payload.rite,
      interferenceCost: 0,
      healHp: 0,
      hpDamage: Math.round(payload.rite.hpDamage * ritePower),
      veilDamage: Math.round(payload.rite.veilDamage * ritePower),
    };

    for (const enemy of this.enemies) {
      if (!enemy.isAlive()) continue;
      const box = enemy.getHurtbox();
      const hitByBlink =
        payload.blinkPathRect !== undefined &&
        Phaser.Geom.Intersects.RectangleToRectangle(payload.blinkPathRect, box);
      const dist = Phaser.Math.Distance.Between(
        payload.targetCenterX,
        payload.targetCenterY,
        box.centerX,
        box.centerY,
      );
      if (!hitByBlink && dist > Math.max(payload.aoeRadiusPx, payload.rangePx)) continue;

      const res = resolveRiteEffect({
        rite: scaledRite,
        distancePx: hitByBlink ? 0 : dist,
        classVeilBreakMultiplier: cls.veilBreakMultiplier,
        playerHp: this.player.getHp(),
        playerMaxHp: this.player.getMaxHp(),
        playerInterference: this.player.getInterferenceState(),
        targetHp: enemy.getHp(),
        targetPosture: enemy.getPosture(),
        targetVeil: enemy.getVeilState(),
        targetIsInterruptibleCasting: enemy.isInterruptibleCasting(),
        modifiers: mods,
      });

      if (res.targetInRange) {
        enemy.applyResolvedDamage({
          nextHp: res.nextTargetHp,
          nextPosture: res.nextTargetPosture,
          nextVeil: res.nextTargetVeil,
          veilJustBroke: Boolean(res.veilOutcome?.justBroke),
          postureBroken: res.postureBroken,
          interruptedCast: res.interruptedCast,
          knockbackFromX: payload.originX,
        });
        if (res.hpDamageDealt > 0) {
          this.spawnDamageNumber(enemy.sprite.x, box.top - 10, res.hpDamageDealt, Boolean(res.veilOutcome?.justBroke), false);
        }
        if (res.hitStopFrames > 0) this.callbacks.onHitStop?.(res.hitStopFrames);
      }
    }

    if (this.boss && this.boss.isAlive()) {
      const box = this.boss.getHurtbox();
      const bossDist = Phaser.Math.Distance.Between(
        payload.targetCenterX,
        payload.targetCenterY,
        box.centerX,
        box.centerY,
      );
      const hitByBlink =
        payload.blinkPathRect !== undefined &&
        Phaser.Geom.Intersects.RectangleToRectangle(payload.blinkPathRect, box);

      let hitChargedFloorRail = false;
      if (this.boss.isRailSurgeActive() && (payload.rite.kind === 'pulse' || payload.rite.kind === 'aoe_shatter')) {
        const pulseCircle = new Phaser.Geom.Circle(
          payload.targetCenterX,
          payload.targetCenterY,
          Math.max(payload.aoeRadiusPx, 120),
        );
        for (const rail of this.boss.getConduitRails()) {
          if (Phaser.Geom.Intersects.CircleToRectangle(pulseCircle, rail)) {
            hitChargedFloorRail = true;
            break;
          }
        }
      }

      const inDirectRange = hitByBlink || bossDist <= Math.max(payload.aoeRadiusPx, payload.rangePx);
      if (inDirectRange) {
        const res = resolveRiteEffect({
          rite: scaledRite,
          distancePx: hitByBlink ? 0 : bossDist,
          classVeilBreakMultiplier: cls.veilBreakMultiplier,
          playerHp: this.player.getHp(),
          playerMaxHp: this.player.getMaxHp(),
          playerInterference: this.player.getInterferenceState(),
          targetHp: this.boss.getHp(),
          targetPosture: this.boss.getPosture(),
          targetVeil: this.boss.getVeilState(),
          targetIsInterruptibleCasting: this.boss.isInterruptibleCasting(),
          modifiers: mods,
        });

        if (res.targetInRange) {
          this.boss.applyResolvedDamage({
            nextHp: res.nextTargetHp,
            nextPosture: res.nextTargetPosture,
            nextVeil: res.nextTargetVeil,
            veilJustBroke: Boolean(res.veilOutcome?.justBroke),
            postureBroken: res.postureBroken,
            interruptedCast: res.interruptedCast || hitChargedFloorRail,
          });
          if (res.hpDamageDealt > 0) {
            this.spawnDamageNumber(
              this.boss.sprite.x,
              box.top - 10,
              res.hpDamageDealt,
              Boolean(res.veilOutcome?.justBroke || res.interruptedCast),
              Boolean(res.veilOutcome?.resisted),
            );
          }
          if (res.hitStopFrames > 0) this.callbacks.onHitStop?.(res.hitStopFrames);
        }
      } else if (hitChargedFloorRail) {
        if (this.boss.interruptRailSurge()) {
          this.spawnLabel(this.boss.sprite.x, box.top - 22, 'PULSE INTERRUPT!', '#38bdf8');
          this.callbacks.onHitStop?.(7);
        }
      }
    }
  }

  private resolvePlayerProjectiles(): void {
    const projectiles = this.player.getActiveProjectiles();
    if (projectiles.length === 0) return;

    const cls = this.player.getClassData();
    const mods = this.player.getCombatModifiers();
    const ritePower = this.player.getRitePowerMultiplier();
    const projRect = new Phaser.Geom.Rectangle(0, 0, 32, 16);

    for (const proj of projectiles) {
      if (!proj.active) continue;
      projRect.setTo(proj.x - 16, proj.y - 8, 32, 16);
      const scaledRite = {
        ...proj.rite,
        interferenceCost: 0,
        healHp: 0,
        hpDamage: Math.round(proj.rite.hpDamage * ritePower),
        veilDamage: Math.round(proj.rite.veilDamage * ritePower),
      };

      let consumed = false;
      for (const enemy of this.enemies) {
        if (!enemy.isAlive()) continue;
        const box = enemy.getHurtbox();
        if (!Phaser.Geom.Intersects.RectangleToRectangle(projRect, box)) continue;

        const res = resolveRiteEffect({
          rite: scaledRite,
          distancePx: 0,
          classVeilBreakMultiplier: cls.veilBreakMultiplier,
          playerHp: this.player.getHp(),
          playerMaxHp: this.player.getMaxHp(),
          playerInterference: this.player.getInterferenceState(),
          targetHp: enemy.getHp(),
          targetPosture: enemy.getPosture(),
          targetVeil: enemy.getVeilState(),
          targetIsInterruptibleCasting: enemy.isInterruptibleCasting(),
          modifiers: mods,
        });
        enemy.applyResolvedDamage({
          nextHp: res.nextTargetHp,
          nextPosture: res.nextTargetPosture,
          nextVeil: res.nextTargetVeil,
          veilJustBroke: Boolean(res.veilOutcome?.justBroke),
          postureBroken: res.postureBroken,
          interruptedCast: res.interruptedCast,
          knockbackFromX: proj.x - proj.facing * 20,
        });
        this.vfx?.triggerHitFlash(enemy.sprite.x, box.centerY, Boolean(res.veilOutcome?.justBroke), proj.facing);
        this.spawnDamageNumber(enemy.sprite.x, box.top - 10, res.hpDamageDealt, Boolean(res.veilOutcome?.justBroke), false);
        if (res.hitStopFrames > 0) this.callbacks.onHitStop?.(res.hitStopFrames);
        proj.active = false;
        consumed = true;
        break;
      }

      if (!consumed && this.boss && this.boss.isAlive()) {
        const box = this.boss.getHurtbox();
        if (Phaser.Geom.Intersects.RectangleToRectangle(projRect, box)) {
          const res = resolveRiteEffect({
            rite: scaledRite,
            distancePx: 0,
            classVeilBreakMultiplier: cls.veilBreakMultiplier,
            playerHp: this.player.getHp(),
            playerMaxHp: this.player.getMaxHp(),
            playerInterference: this.player.getInterferenceState(),
            targetHp: this.boss.getHp(),
            targetPosture: this.boss.getPosture(),
            targetVeil: this.boss.getVeilState(),
            targetIsInterruptibleCasting: this.boss.isInterruptibleCasting(),
            modifiers: mods,
          });
          this.boss.applyResolvedDamage({
            nextHp: res.nextTargetHp,
            nextPosture: res.nextTargetPosture,
            nextVeil: res.nextTargetVeil,
            veilJustBroke: Boolean(res.veilOutcome?.justBroke),
            postureBroken: res.postureBroken,
            interruptedCast: res.interruptedCast,
          });
          this.vfx?.triggerHitFlash(this.boss.sprite.x, box.centerY, Boolean(res.veilOutcome?.justBroke), proj.facing);
          this.spawnDamageNumber(
            this.boss.sprite.x,
            box.top - 10,
            res.hpDamageDealt,
            Boolean(res.veilOutcome?.justBroke || res.interruptedCast),
            Boolean(res.veilOutcome?.resisted),
          );
          if (res.hitStopFrames > 0) this.callbacks.onHitStop?.(res.hitStopFrames);
          proj.active = false;
        }
      }
    }
  }

  private resolveIncomingEnemyAttacks(): void {
    const playerHurtbox = this.player.getHurtbox();
    const boltRect = new Phaser.Geom.Rectangle(0, 0, 14, 14);

    for (const enemy of this.enemies) {
      if (!enemy.isAlive()) continue;

      const atk = enemy.getActiveAttackHitbox();
      if (atk && this.lastEnemySwingHit.get(enemy) !== atk.swingId) {
        if (Phaser.Geom.Intersects.RectangleToRectangle(atk.rect, playerHurtbox)) {
          this.lastEnemySwingHit.set(enemy, atk.swingId);
          const outcome = this.player.takeDamage({
            rawDamage: atk.attack.damage,
            damageKind: 'physical',
            parryable: atk.attack.parryable,
            sourceX: atk.sourceX,
            enemyVeil: enemy.getVeilState(),
          });

          if (outcome.outcome === 'deflected') {
            enemy.onParried(outcome.nextEnemyVeil, outcome.deflectOutcome?.bonusPostureDamage ?? 24);
            this.spawnLabel(this.player.sprite.x, playerHurtbox.top - 18, 'DEFLECT', '#fbbf24');
          }
          if (outcome.hitStopFrames > 0) this.callbacks.onHitStop?.(outcome.hitStopFrames);
          this.callbacks.onPlayerDamaged?.(outcome.hpDamageTaken, outcome.outcome);
          if (outcome.playerDied) {
            this.callbacks.onPlayerDied?.();
            return;
          }
        }
      }

      for (const proj of enemy.getActiveProjectiles()) {
        if (!proj.active) continue;
        boltRect.setTo(proj.x - 7, proj.y - 7, 14, 14);
        if (!Phaser.Geom.Intersects.RectangleToRectangle(boltRect, playerHurtbox)) continue;

        proj.active = false;
        const outcome = this.player.takeDamage({
          rawDamage: proj.attack.damage,
          damageKind: 'physical',
          parryable: proj.attack.parryable,
          sourceX: proj.x,
          enemyVeil: enemy.getVeilState(),
        });
        if (outcome.outcome === 'deflected') {
          if (enemy.isAlive()) {
            const curPosture = enemy.getPosture();
            const bonusPosture = outcome.deflectOutcome?.bonusPostureDamage ?? 0;
            const nextPosture = Math.max(0, curPosture - bonusPosture);
            const postureBroken = curPosture > 0 && nextPosture === 0;
            enemy.applyResolvedDamage({
              nextHp: enemy.getHp(),
              nextPosture,
              nextVeil: outcome.nextEnemyVeil ?? enemy.getVeilState(),
              veilJustBroke: Boolean(outcome.enemyVeilOutcome?.justBroke),
              postureBroken,
            });
          }
          this.spawnLabel(this.player.sprite.x, playerHurtbox.top - 18, 'DEFLECT', '#fbbf24');
        }
        if (outcome.hitStopFrames > 0) this.callbacks.onHitStop?.(outcome.hitStopFrames);
        this.callbacks.onPlayerDamaged?.(outcome.hpDamageTaken, outcome.outcome);
        if (outcome.playerDied) {
          this.callbacks.onPlayerDied?.();
          return;
        }
      }
    }
  }

  private resolveIncomingBossAttacks(): void {
    if (!this.boss || !this.boss.isAlive()) return;
    const playerHurtbox = this.player.getHurtbox();

    const atk = this.boss.getActiveAttackHitbox();
    if (atk && this.lastEnemySwingHit.get(this.boss) !== atk.swingId) {
      if (Phaser.Geom.Intersects.RectangleToRectangle(atk.rect, playerHurtbox)) {
        this.lastEnemySwingHit.set(this.boss, atk.swingId);
        const outcome = this.player.takeDamage({
          rawDamage: atk.attack.damage,
          damageKind: 'physical',
          parryable: atk.attack.parryable,
          sourceX: atk.sourceX,
          enemyVeil: this.boss.getVeilState(),
        });
        if (outcome.outcome === 'deflected') {
          this.boss.onParried(outcome.nextEnemyVeil, outcome.deflectOutcome?.bonusPostureDamage ?? 28);
          this.spawnLabel(this.player.sprite.x, playerHurtbox.top - 18, 'DEFLECT', '#fbbf24');
        }
        if (outcome.hitStopFrames > 0) this.callbacks.onHitStop?.(outcome.hitStopFrames);
        this.callbacks.onPlayerDamaged?.(outcome.hpDamageTaken, outcome.outcome);
        if (outcome.playerDied) {
          this.callbacks.onPlayerDied?.();
          return;
        }
      }
    }

    const surgeTick = this.boss.consumeRailSurgeTick();
    if (surgeTick && surgeTick.tickId !== this.lastRailSurgeTickHit) {
      const hitRail = surgeTick.rails.some((rail) =>
        Phaser.Geom.Intersects.RectangleToRectangle(rail, playerHurtbox),
      );
      if (hitRail) {
        this.lastRailSurgeTickHit = surgeTick.tickId;
        const outcome = this.player.takeDamage({
          rawDamage: surgeTick.damage,
          damageKind: 'orbital_beam',
          parryable: false,
          sourceX: surgeTick.sourceX,
        });
        this.callbacks.onPlayerDamaged?.(outcome.hpDamageTaken, outcome.outcome);
        if (outcome.playerDied) {
          this.callbacks.onPlayerDied?.();
        }
      }
    }
  }

  private spawnDamageNumber(x: number, y: number, amount: number, isCrit: boolean, resisted: boolean): void {
    const label = resisted ? `${amount} [저항]` : isCrit ? `${amount}!` : `${amount}`;
    const color = isCrit ? '#fbbf24' : resisted ? '#94a3b8' : '#f8fafc';
    this.spawnLabel(x, y, label, color, isCrit ? '16px' : '13px');
  }

  private spawnLabel(x: number, y: number, content: string, color: string, fontSize = '13px'): void {
    const text = this.scene.add
      .text(x, y, content, {
        fontFamily: 'AfterglowSerif, Georgia, serif',
        fontSize,
        color,
        stroke: '#090b10',
        strokeThickness: 3,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(45);
    this.floatingNumbers.push({ text, lifeTicks: 0, maxLifeTicks: 38 });
  }

  private stepFloatingNumbers(): void {
    for (let i = this.floatingNumbers.length - 1; i >= 0; i -= 1) {
      const fn = this.floatingNumbers[i]!;
      fn.lifeTicks += 1;
      fn.text.y -= 0.75;
      fn.text.setAlpha(Math.max(0, 1 - fn.lifeTicks / fn.maxLifeTicks));
      if (fn.lifeTicks >= fn.maxLifeTicks) {
        fn.text.destroy();
        this.floatingNumbers.splice(i, 1);
      }
    }
  }

  public notifyEnemyDeath(enemyId: string, residueDrop: number, x: number, y: number): void {
    this.callbacks.onEnemyKilled?.(enemyId, x, y);
    if (residueDrop > 0) {
      this.callbacks.onResidueGained?.(residueDrop, x, y);
    }
  }

  public notifyBossDefeated(bossId: string, residueDrop: number): void {
    this.callbacks.onBossDefeated?.(bossId, residueDrop);
  }

  public notifyFirstAurielVeilBreak(): void {
    this.callbacks.onFirstAurielVeilBreak?.();
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    for (const fn of this.floatingNumbers) {
      fn.text.destroy();
    }
    this.floatingNumbers.length = 0;
    this.enemies = [];
    this.boss = null;
  }
}
