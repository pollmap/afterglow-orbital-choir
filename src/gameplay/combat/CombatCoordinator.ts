import Phaser from 'phaser';
import {
  resolvePlayerHit,
  resolveRiteEffect,
  type EnemyHitOutcomeKind,
} from '../../domain/combat/HitResolver';
import { type PlayerController, type PendingRitePayload } from '../player/PlayerController';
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
 * Coordinates 60Hz fixed-step combat interactions inside RoomScene between
 * PlayerController, standard EnemyAI instances, and AurielBossAI through HitResolver.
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

  /**
   * Advances all combat entities and resolves hits/parries/rites/projectiles at 60Hz.
   */
  public stepTick(timeSec: number): void {
    if (this.destroyed) return;

    this.player.stepTick(timeSec);

    const px = this.player.sprite.x;
    const py = this.player.sprite.y;

    for (const enemy of this.enemies) {
      enemy.stepTick(px, py, timeSec);
    }
    if (this.boss) {
      this.boss.stepTick(px, py, timeSec);
    }

    if (this.player.isAlive()) {
      this.resolvePlayerMeleeAttacks();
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

    // Check against standard enemies
    for (const enemy of this.enemies) {
      if (!enemy.isAlive() || this.hitTargetsInCurrentSwing.has(enemy)) continue;
      if (!Phaser.Geom.Intersects.RectangleToRectangle(activeMelee.rect, enemy.getHurtbox())) continue;

      this.hitTargetsInCurrentSwing.add(enemy);
      const isBackstab =
        (activeMelee.facing === 1 && this.player.sprite.x < enemy.sprite.x && enemy.getBody().velocity.x > 0) ||
        (activeMelee.facing === -1 && this.player.sprite.x > enemy.sprite.x && enemy.getBody().velocity.x < 0);

      const hit = resolvePlayerHit({
        attackKind: activeMelee.kind,
        baseDamage: activeMelee.spec.damage,
        basePostureDamage: activeMelee.spec.postureDamage,
        baseVeilDamage: activeMelee.spec.veilDamage,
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

      this.audio?.playHit(hit.isCritical);
      this.vfx?.triggerHitFlash(enemy.sprite.x, enemy.sprite.y - 10, hit.isCritical, activeMelee.facing);
      this.spawnDamageNumber(enemy.sprite.x, enemy.sprite.y - 36, hit.finalHpDamage, hit.isCritical, hit.veilOutcome.resisted);
      this.callbacks.onHitStop?.(hit.hitStopFrames);
    }

    // Check against Auriel boss
    if (this.boss && this.boss.isAlive() && !this.hitTargetsInCurrentSwing.has(this.boss)) {
      if (Phaser.Geom.Intersects.RectangleToRectangle(activeMelee.rect, this.boss.getHurtbox())) {
        this.hitTargetsInCurrentSwing.add(this.boss);
        const hit = resolvePlayerHit({
          attackKind: activeMelee.kind,
          baseDamage: activeMelee.spec.damage,
          basePostureDamage: activeMelee.spec.postureDamage,
          baseVeilDamage: activeMelee.spec.veilDamage,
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

        this.audio?.playHit(hit.isCritical);
        this.vfx?.triggerHitFlash(this.boss.sprite.x, this.boss.sprite.y - 26, hit.isCritical, activeMelee.facing);
        this.spawnDamageNumber(
          this.boss.sprite.x,
          this.boss.sprite.y - 68,
          hit.finalHpDamage,
          hit.isCritical,
          hit.veilOutcome.resisted,
        );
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
    // Cost already paid on PlayerController.executeRite; pass zero-cost copy into HitResolver per target
    const zeroCostRite = { ...payload.rite, interferenceCost: 0 };

    // 1. Standard enemies
    for (const enemy of this.enemies) {
      if (!enemy.isAlive()) continue;
      const hitByBlink =
        payload.blinkPathRect !== undefined &&
        Phaser.Geom.Intersects.RectangleToRectangle(payload.blinkPathRect, enemy.getHurtbox());
      const dist = Phaser.Math.Distance.Between(
        payload.targetCenterX,
        payload.targetCenterY,
        enemy.sprite.x,
        enemy.sprite.y,
      );
      if (!hitByBlink && dist > Math.max(payload.aoeRadiusPx, payload.rangePx)) continue;

      const res = resolveRiteEffect({
        rite: zeroCostRite,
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
          this.spawnDamageNumber(enemy.sprite.x, enemy.sprite.y - 36, res.hpDamageDealt, Boolean(res.veilOutcome?.justBroke), false);
        }
        if (res.hitStopFrames > 0) this.callbacks.onHitStop?.(res.hitStopFrames);
      }
    }

    // 2. Auriel Boss (including Pulse / Rite interruption against energized P2 floor rails!)
    if (this.boss && this.boss.isAlive()) {
      const bossDist = Phaser.Math.Distance.Between(
        payload.targetCenterX,
        payload.targetCenterY,
        this.boss.sprite.x,
        this.boss.sprite.y,
      );
      const hitByBlink =
        payload.blinkPathRect !== undefined &&
        Phaser.Geom.Intersects.RectangleToRectangle(payload.blinkPathRect, this.boss.getHurtbox());

      // Check if player pulsed an energized P2 brass floor conduit rail!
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
          rite: zeroCostRite,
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
              this.boss.sprite.y - 68,
              res.hpDamageDealt,
              Boolean(res.veilOutcome?.justBroke || res.interruptedCast),
              Boolean(res.veilOutcome?.resisted),
            );
          }
          if (res.hitStopFrames > 0) this.callbacks.onHitStop?.(res.hitStopFrames);
        }
      } else if (hitChargedFloorRail) {
        // Player interrupted the charged floor conduit rail from across the arena with Pulse!
        if (this.boss.interruptRailSurge()) {
          this.spawnLabel(this.boss.sprite.x, this.boss.sprite.y - 84, 'PULSE INTERRUPT!', '#38bdf8');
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
    const projRect = new Phaser.Geom.Rectangle(0, 0, 32, 16);

    for (const proj of projectiles) {
      if (!proj.active) continue;
      projRect.setTo(proj.x - 16, proj.y - 8, 32, 16);
      const zeroCostRite = { ...proj.rite, interferenceCost: 0 };

      let consumed = false;
      for (const enemy of this.enemies) {
        if (!enemy.isAlive()) continue;
        if (!Phaser.Geom.Intersects.RectangleToRectangle(projRect, enemy.getHurtbox())) continue;

        const res = resolveRiteEffect({
          rite: zeroCostRite,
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
        this.vfx?.triggerHitFlash(enemy.sprite.x, enemy.sprite.y - 10, Boolean(res.veilOutcome?.justBroke), proj.facing);
        this.spawnDamageNumber(enemy.sprite.x, enemy.sprite.y - 36, res.hpDamageDealt, Boolean(res.veilOutcome?.justBroke), false);
        if (res.hitStopFrames > 0) this.callbacks.onHitStop?.(res.hitStopFrames);
        proj.active = false;
        consumed = true;
        break;
      }

      if (!consumed && this.boss && this.boss.isAlive()) {
        if (Phaser.Geom.Intersects.RectangleToRectangle(projRect, this.boss.getHurtbox())) {
          const res = resolveRiteEffect({
            rite: zeroCostRite,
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
          this.vfx?.triggerHitFlash(this.boss.sprite.x, this.boss.sprite.y - 26, Boolean(res.veilOutcome?.justBroke), proj.facing);
          this.spawnDamageNumber(
            this.boss.sprite.x,
            this.boss.sprite.y - 68,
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

      // 1. Melee attack hitbox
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
            this.spawnLabel(this.player.sprite.x, this.player.sprite.y - 44, 'DEFLECT', '#fbbf24');
          }
          if (outcome.hitStopFrames > 0) this.callbacks.onHitStop?.(outcome.hitStopFrames);
          this.callbacks.onPlayerDamaged?.(outcome.hpDamageTaken, outcome.outcome);
          if (outcome.playerDied) {
            this.callbacks.onPlayerDied?.();
            return;
          }
        }
      }

      // 2. Ranged projectiles (causeway_watcher)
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
          this.spawnLabel(this.player.sprite.x, this.player.sprite.y - 44, 'DEFLECT', '#fbbf24');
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

    // 1. Melee attacks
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
          this.spawnLabel(this.player.sprite.x, this.player.sprite.y - 44, 'DEFLECT', '#fbbf24');
        }
        if (outcome.hitStopFrames > 0) this.callbacks.onHitStop?.(outcome.hitStopFrames);
        this.callbacks.onPlayerDamaged?.(outcome.hpDamageTaken, outcome.outcome);
        if (outcome.playerDied) {
          this.callbacks.onPlayerDied?.();
          return;
        }
      }
    }

    // 2. Phase 2 Hallowed Rail Surge periodic floor conduit ticks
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
        fontFamily: 'Georgia, serif',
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
