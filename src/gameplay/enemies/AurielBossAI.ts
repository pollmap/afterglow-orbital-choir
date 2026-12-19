import Phaser from 'phaser';
import { getAttackPhase, getTotalAttackFrames, type AttackWindow } from '../../domain/combat/AttackTimeline';
import {
  createVeilState,
  tickVeilBreak,
  type VeilState,
} from '../../domain/combat/VeilBreakSystem';
import { type AstrolabeTier } from '../../domain/quests/StoryState';
import { GOTHIC_PALETTE } from '../vfx/GothicTileIndices';
import {
  drawAurielDualRig,
  type GothicVfxManager,
  type RigAttackPhase,
} from '../vfx/GothicVfx';
import { type GothicAudioEngine } from '../../infrastructure/audio/GothicAudioEngine';
import enemiesData from '../../data/enemies/vertical-slice-enemies.json';

export interface BossAttackData extends AttackWindow {
  readonly id: string;
  readonly nameKo: string;
  readonly phaseMin: number;
  readonly damage: number;
  readonly postureDamage: number;
  readonly rangePx: number;
  readonly isProjectile: boolean;
  readonly tickIntervalFrames?: number;
  readonly parryable: boolean;
  readonly interruptibleByPulse: boolean;
  readonly pulseInterruptStaggerFrames?: number;
  readonly exposesMechanicalCoreOnVeilBreak?: boolean;
  readonly telegraphCues: readonly string[];
}

export interface BossData {
  readonly id: string;
  readonly mythName: string;
  readonly techName: string;
  readonly arenaRoomId: string;
  readonly maxHp: number;
  readonly maxPosture: number;
  readonly maxVeil: number;
  readonly veilBrokenDurationSec: number;
  readonly phase2HpRatio: number;
  readonly disruptionResistanceCooldownSec: number;
  readonly moveSpeedPx: number;
  readonly aggroRangePx: number;
  readonly attackRangePx: number;
  readonly residueDrop: number;
  readonly rewards: readonly string[];
  readonly attacks: readonly BossAttackData[];
}

export type AurielState =
  | 'dormant'
  | 'chase'
  | 'telegraph'
  | 'attack'
  | 'recover'
  | 'phase2_transition'
  | 'veil_stunned'
  | 'staggered'
  | 'dead';

export interface BossAttackHitbox {
  readonly swingId: number;
  readonly attack: BossAttackData;
  readonly rect: Phaser.Geom.Rectangle;
  readonly sourceX: number;
}

export interface BossRailSurgeTick {
  readonly tickId: number;
  readonly damage: number;
  readonly rails: readonly Phaser.Geom.Rectangle[];
  readonly sourceX: number;
}

export interface BossHudState {
  readonly id: string;
  readonly name: string;
  readonly subtitle: string;
  readonly hp: number;
  readonly maxHp: number;
  readonly posture: number;
  readonly maxPosture: number;
  readonly veil: number;
  readonly maxVeil: number;
  readonly isVeilBroken: boolean;
  readonly veilBrokenRemainingFrames: number;
  readonly veilResistFrames: number;
  readonly phase: 1 | 2;
  readonly isStaggered: boolean;
  readonly isRailSurgeActive: boolean;
  readonly isAlive: boolean;
}

export interface AurielBossAIOptions {
  readonly x: number;
  readonly y: number;
  readonly conduitRails?: readonly Phaser.Geom.Rectangle[];
  readonly vfx?: GothicVfxManager;
  readonly audio?: GothicAudioEngine;
  readonly depth?: number;
  readonly onFirstVeilBreak?: () => void;
  readonly onPhase2Start?: () => void;
  readonly onDefeated?: (boss: AurielBossAI, residueDrop: number) => void;
}

const AURIEL_DEF: BossData =
  enemiesData.bosses.find((b) => b.id === 'auriel_warden_04') ?? enemiesData.bosses[0]!;

const BOSS_BODY_W = 56;
const BOSS_BODY_H = 112;
const VEIL_BREAK_STUN_TICKS = 54;
const POSTURE_STAGGER_TICKS = 135;
const PARRY_STAGGER_TICKS = 96;
const PHASE2_ROAR_TICKS = 50;

export class AurielBossAI {
  public readonly id: string = AURIEL_DEF.id;
  public readonly def: BossData = AURIEL_DEF;
  public readonly sprite: Phaser.Physics.Arcade.Sprite;

  private readonly scene: Phaser.Scene;
  private readonly rigGraphics: Phaser.GameObjects.Graphics;
  private readonly railGraphics: Phaser.GameObjects.Graphics;
  private readonly vfx?: GothicVfxManager;
  private readonly audio?: GothicAudioEngine;
  private readonly onFirstVeilBreakCallback?: () => void;
  private readonly onPhase2StartCallback?: () => void;
  private readonly onDefeatedCallback?: (boss: AurielBossAI, residueDrop: number) => void;

  private conduitRails: readonly Phaser.Geom.Rectangle[];
  private state: AurielState = 'dormant';
  private phase: 1 | 2 = 1;
  private facing: 1 | -1 = -1;

  private hp: number = AURIEL_DEF.maxHp;
  private posture: number = AURIEL_DEF.maxPosture;
  private veil: VeilState;
  private firstVeilBreakFired = false;

  private activeAttack: BossAttackData | null = null;
  private attackFrame = 0;
  private attackSwingSeq = 0;
  private patternCursor = 0;
  private attackCooldownTicks = 30;
  private railSurgeCooldownTicks = 0;
  private railSurgeTickSeq = 0;
  private pendingRailSurgeTick: BossRailSurgeTick | null = null;

  private stateTimerTicks = 0;
  private hurtFlashTicks = 0;
  private engaged = false;

  private readonly hurtboxScratch = new Phaser.Geom.Rectangle(0, 0, BOSS_BODY_W, BOSS_BODY_H);
  private readonly attackHitboxScratch = new Phaser.Geom.Rectangle(0, 0, 0, 0);
  private destroyed = false;

  constructor(scene: Phaser.Scene, options: AurielBossAIOptions) {
    this.scene = scene;
    this.vfx = options.vfx;
    this.audio = options.audio;
    this.onFirstVeilBreakCallback = options.onFirstVeilBreak;
    this.onPhase2StartCallback = options.onPhase2Start;
    this.onDefeatedCallback = options.onDefeated;

    this.veil = createVeilState(
      AURIEL_DEF.maxVeil,
      Math.round(AURIEL_DEF.veilBrokenDurationSec * 60),
      Math.round(AURIEL_DEF.disruptionResistanceCooldownSec * 60),
    );

    if (!scene.textures.exists('__auriel_hitbox__')) {
      const g = scene.make.graphics({ x: 0, y: 0 }, false);
      g.fillStyle(0xffffff, 1).fillRect(0, 0, BOSS_BODY_W, BOSS_BODY_H);
      g.generateTexture('__auriel_hitbox__', BOSS_BODY_W, BOSS_BODY_H);
      g.destroy();
    }

    this.sprite = scene.physics.add.sprite(options.x, options.y, '__auriel_hitbox__');
    this.sprite.setVisible(false);
    this.sprite.setCollideWorldBounds(true);
    this.sprite.setDragX(1100);
    this.getBody().setSize(BOSS_BODY_W, BOSS_BODY_H);

    this.conduitRails =
      options.conduitRails && options.conduitRails.length > 0
        ? options.conduitRails
        : [new Phaser.Geom.Rectangle(options.x - 360, options.y + BOSS_BODY_H / 2 - 14, 720, 20)];

    const depth = options.depth ?? 24;
    this.railGraphics = scene.add.graphics().setDepth(depth - 2);
    this.rigGraphics = scene.add.graphics().setDepth(depth);
  }

  public getBody(): Phaser.Physics.Arcade.Body {
    const body = this.sprite.body;
    if (!(body instanceof Phaser.Physics.Arcade.Body)) {
      throw new Error('AurielBossAI Arcade.Body is not initialized');
    }
    return body;
  }

  public setConduitRails(rails: readonly Phaser.Geom.Rectangle[]): void {
    if (rails.length > 0) {
      this.conduitRails = rails;
    }
  }

  public getConduitRails(): readonly Phaser.Geom.Rectangle[] {
    return this.conduitRails;
  }

  public isAlive(): boolean {
    return this.state !== 'dead' && this.hp > 0;
  }

  public isEngaged(): boolean {
    return this.engaged && this.isAlive();
  }

  public isStaggered(): boolean {
    return this.state === 'staggered' || this.state === 'veil_stunned';
  }

  public isRailSurgeActive(): boolean {
    return (
      (this.state === 'telegraph' || this.state === 'attack') &&
      this.activeAttack?.id === 'hallowed_rail_surge'
    );
  }

  public isInterruptibleCasting(): boolean {
    return (
      (this.state === 'telegraph' || this.state === 'attack') &&
      Boolean(this.activeAttack?.interruptibleByPulse)
    );
  }

  public getState(): AurielState {
    return this.state;
  }

  public getPhase(): 1 | 2 {
    return this.phase;
  }

  public getHp(): number {
    return this.hp;
  }

  public getPosture(): number {
    return this.posture;
  }

  public getVeilState(): VeilState {
    return this.veil;
  }

  public getHurtbox(): Phaser.Geom.Rectangle {
    const body = this.getBody();
    this.hurtboxScratch.setTo(body.x, body.y, body.width, body.height);
    return this.hurtboxScratch;
  }

  public getActiveAttackHitbox(): BossAttackHitbox | null {
    if (
      !this.isAlive() ||
      this.state !== 'attack' ||
      !this.activeAttack ||
      this.activeAttack.id === 'hallowed_rail_surge'
    ) {
      return null;
    }

    const reach = this.activeAttack.rangePx;
    const isSlam = this.activeAttack.id === 'judgment_gate_slam';
    const w = isSlam ? reach * 1.15 : reach;
    const cx = this.sprite.x + this.facing * Math.round(reach * 0.48);
    const topY = isSlam ? this.sprite.y - 36 : this.sprite.y - 44;
    const h = isSlam ? 92 : 76;
    this.attackHitboxScratch.setTo(cx - w / 2, topY, w, h);

    return {
      swingId: this.attackSwingSeq,
      attack: this.activeAttack,
      rect: this.attackHitboxScratch,
      sourceX: this.sprite.x,
    };
  }

  public consumeRailSurgeTick(): BossRailSurgeTick | null {
    const out = this.pendingRailSurgeTick;
    this.pendingRailSurgeTick = null;
    return out;
  }

  public stepTick(playerX: number, playerY: number, timeSec: number): void {
    if (this.destroyed) return;
    this.pendingRailSurgeTick = null;

    if (this.state === 'dead') {
      this.rigGraphics.clear();
      this.railGraphics.clear();
      return;
    }

    this.veil = tickVeilBreak(this.veil);
    if (this.hurtFlashTicks > 0) this.hurtFlashTicks -= 1;
    if (this.attackCooldownTicks > 0) this.attackCooldownTicks -= 1;
    if (this.railSurgeCooldownTicks > 0) this.railSurgeCooldownTicks -= 1;

    // Trigger Phase 2 transition once HP <= 40%
    if (this.phase === 1 && this.hp <= Math.round(this.def.maxHp * this.def.phase2HpRatio)) {
      this.triggerPhase2Transition();
    }

    const dx = playerX - this.sprite.x;
    const dist = Math.hypot(dx, playerY - this.sprite.y);

    switch (this.state) {
      case 'dormant': {
        this.sprite.setVelocityX(0);
        if (dist <= this.def.aggroRangePx) {
          this.engaged = true;
          this.state = 'chase';
          this.audio?.playBellToll(0.82);
        }
        break;
      }

      case 'phase2_transition': {
        this.sprite.setVelocityX(0);
        this.stateTimerTicks -= 1;
        if (this.stateTimerTicks <= 0) {
          // Immediately open Phase 2 with signature Hallowed Rail Surge!
          const surge = this.def.attacks.find((a) => a.id === 'hallowed_rail_surge');
          if (surge) {
            this.startAttack(surge);
          } else {
            this.state = 'chase';
          }
        }
        break;
      }

      case 'veil_stunned':
      case 'staggered': {
        this.sprite.setVelocityX(0);
        this.stateTimerTicks -= 1;
        if (this.stateTimerTicks <= 0) {
          if (this.state === 'staggered') {
            this.posture = this.def.maxPosture;
          }
          this.state = 'chase';
          this.attackCooldownTicks = 24;
        }
        break;
      }

      case 'chase': {
        this.facing = dx >= 0 ? 1 : -1;
        const speedScale = this.veil.isBroken ? 0.72 : this.phase === 2 ? 1.15 : 1.0;

        if (this.attackCooldownTicks === 0 && !this.veil.isBroken) {
          const chosen = this.chooseAttack(dist);
          if (chosen) {
            this.startAttack(chosen);
            break;
          }
        } else if (this.attackCooldownTicks === 0 && this.veil.isBroken && dist <= 150) {
          // While exposed (Veil Broken), angelic patterns are disabled; only basic defensive thrust if cornered
          const thrust = this.def.attacks.find((a) => a.id === 'sanctified_thrust');
          if (thrust) {
            this.startAttack(thrust);
            break;
          }
        }

        if (Math.abs(dx) > 105) {
          this.sprite.setVelocityX(this.facing * this.def.moveSpeedPx * speedScale);
        } else {
          this.sprite.setVelocityX(0);
        }
        break;
      }

      case 'telegraph':
      case 'attack':
      case 'recover': {
        if (!this.activeAttack) {
          this.state = 'chase';
          break;
        }
        const atk = this.activeAttack;
        const phase = getAttackPhase(atk, this.attackFrame);

        if (phase === 'startup') {
          this.state = 'telegraph';
          if (this.attackFrame < 12) {
            this.facing = dx >= 0 ? 1 : -1;
          }
          if (atk.id === 'judgment_gate_slam' && this.attackFrame === Math.floor(atk.startupFrames * 0.45)) {
            // Leap upward toward player before crashing down
            this.sprite.setVelocity(this.facing * 240, -340);
          } else {
            this.sprite.setVelocityX(0);
          }
        } else if (phase === 'active') {
          this.state = 'attack';
          if (atk.id === 'sanctified_thrust' && this.attackFrame === atk.startupFrames) {
            this.sprite.setVelocityX(this.facing * 420);
          } else if (atk.id === 'judgment_gate_slam' && this.attackFrame === atk.startupFrames) {
            this.sprite.setVelocityY(480);
            if (this.scene.cameras.main) {
              this.scene.cameras.main.shake(140, 0.0045);
            }
          } else if (atk.id === 'hallowed_rail_surge') {
            this.sprite.setVelocityX(0);
            const activeElapsed = this.attackFrame - atk.startupFrames;
            const interval = atk.tickIntervalFrames ?? 18;
            if (activeElapsed % interval === 0) {
              this.railSurgeTickSeq += 1;
              this.pendingRailSurgeTick = {
                tickId: this.railSurgeTickSeq,
                damage: atk.damage,
                rails: this.conduitRails,
                sourceX: this.sprite.x,
              };
            }
          }
        } else if (phase === 'recovery') {
          this.state = 'recover';
          this.sprite.setVelocityX(0);
        }

        this.attackFrame += 1;
        if (this.attackFrame >= getTotalAttackFrames(atk)) {
          if (atk.id === 'hallowed_rail_surge') {
            this.railSurgeCooldownTicks = 300; // 5s cooldown between surges
          }
          this.activeAttack = null;
          this.attackFrame = 0;
          this.attackCooldownTicks = this.phase === 2 ? 32 : 44;
          this.state = 'chase';
        }
        break;
      }
    }

    this.drawRailVisuals(timeSec);
    this.drawBossVisuals(timeSec);
  }

  private chooseAttack(distToPlayer: number): BossAttackData | null {
    // Phase 2 prioritizes Hallowed Rail Surge whenever off cooldown
    if (this.phase === 2 && this.railSurgeCooldownTicks === 0 && distToPlayer <= 440) {
      const surge = this.def.attacks.find((a) => a.id === 'hallowed_rail_surge');
      if (surge) return surge;
    }

    const meleePool = this.def.attacks.filter((a) => a.id !== 'hallowed_rail_surge' && a.phaseMin <= this.phase);
    if (meleePool.length === 0) return null;

    if (distToPlayer <= 175) {
      const chosen = meleePool[this.patternCursor % meleePool.length]!;
      this.patternCursor += 1;
      return chosen;
    }
    return null;
  }

  private startAttack(attack: BossAttackData): void {
    this.activeAttack = attack;
    this.attackFrame = 0;
    this.attackSwingSeq += 1;
    this.state = 'telegraph';
    this.sprite.setVelocityX(0);
    this.audio?.playEnemyTelegraph();
  }

  private triggerPhase2Transition(): void {
    this.phase = 2;
    this.activeAttack = null;
    this.attackFrame = 0;
    this.state = 'phase2_transition';
    this.stateTimerTicks = PHASE2_ROAR_TICKS;
    this.railSurgeCooldownTicks = 0;
    this.sprite.setVelocity(0, 0);
    this.audio?.playBossPhase2();
    this.vfx?.triggerRiteEffect('aoe_shatter', this.sprite.x, this.sprite.y - 24, this.facing, {
      aoeRadiusPx: 185,
    });
    if (this.scene.cameras.main) {
      this.scene.cameras.main.shake(320, 0.009);
    }
    this.onPhase2StartCallback?.();
  }

  /**
   * Immediately cancels Phase 2 Hallowed Rail Surge when struck by Bell Pulse or interruptible Rite,
   * opening a massive 150-frame (2.5s) stagger / riposte vulnerability!
   */
  public interruptRailSurge(): boolean {
    if (!this.isAlive() || !this.isInterruptibleCasting()) return false;
    const staggerFrames = this.activeAttack?.pulseInterruptStaggerFrames ?? 150;
    this.activeAttack = null;
    this.attackFrame = 0;
    this.railSurgeCooldownTicks = 360;
    this.state = 'staggered';
    this.stateTimerTicks = Math.max(this.stateTimerTicks, staggerFrames);
    this.sprite.setVelocity(0, 0);
    this.audio?.playDeflect();
    this.vfx?.triggerParryRing(this.sprite.x, this.sprite.y - 30);
    return true;
  }

  public applyResolvedDamage(params: {
    readonly nextHp: number;
    readonly nextPosture: number;
    readonly nextVeil: VeilState;
    readonly veilJustBroke: boolean;
    readonly postureBroken: boolean;
    readonly interruptedCast?: boolean;
  }): void {
    if (!this.isAlive()) return;
    this.engaged = true;
    this.hp = Math.max(0, Math.round(params.nextHp));
    this.posture = Math.max(0, Math.round(params.nextPosture));
    this.veil = params.nextVeil;
    this.hurtFlashTicks = 8;

    if (params.veilJustBroke) {
      this.handleVeilShatter();
    } else if (params.interruptedCast) {
      this.interruptRailSurge();
    } else if (params.postureBroken) {
      this.activeAttack = null;
      this.attackFrame = 0;
      this.state = 'staggered';
      this.stateTimerTicks = Math.max(this.stateTimerTicks, POSTURE_STAGGER_TICKS);
      this.sprite.setVelocityX(0);
    }

    if (this.hp <= 0) {
      this.die();
    }
  }

  public onParried(nextVeil?: VeilState, bonusPostureDamage = 28): void {
    if (!this.isAlive()) return;
    const prevBroken = this.veil.isBroken;
    if (nextVeil) {
      this.veil = nextVeil;
      if (!prevBroken && nextVeil.isBroken) {
        this.handleVeilShatter();
        return;
      }
    }
    this.posture = Math.max(0, this.posture - bonusPostureDamage);
    this.activeAttack = null;
    this.attackFrame = 0;
    this.state = 'staggered';
    this.stateTimerTicks = Math.max(this.stateTimerTicks, PARRY_STAGGER_TICKS);
    this.sprite.setVelocityX(0);
  }

  private handleVeilShatter(): void {
    this.activeAttack = null;
    this.attackFrame = 0;
    this.state = 'veil_stunned';
    this.stateTimerTicks = VEIL_BREAK_STUN_TICKS;
    this.sprite.setVelocity(0, 0);

    this.vfx?.triggerVeilBreakBurst(this.sprite.x, this.sprite.y - 36, {
      isBoss: true,
      shardCount: 34,
      shakeCamera: true,
    });
    this.audio?.playVeilBreak();

    if (!this.firstVeilBreakFired) {
      this.firstVeilBreakFired = true;
      this.onFirstVeilBreakCallback?.();
    }
  }

  private die(): void {
    this.state = 'dead';
    this.activeAttack = null;
    this.sprite.setVelocity(0, 0);
    this.sprite.disableBody(true, true);
    this.rigGraphics.clear();
    this.railGraphics.clear();
    this.vfx?.triggerVeilBreakBurst(this.sprite.x, this.sprite.y - 40, {
      isBoss: true,
      shardCount: 44,
      shakeCamera: true,
    });
    this.audio?.playBellToll(0.65);
    this.onDefeatedCallback?.(this, this.def.residueDrop);
  }

  private drawRailVisuals(timeSec: number): void {
    const g = this.railGraphics;
    g.clear();
    if (!this.isRailSurgeActive()) return;

    const isActive = this.state === 'attack';
    const pulse = 0.55 + 0.45 * Math.sin(timeSec * (isActive ? 34 : 18));
    const fillCol = isActive ? GOTHIC_PALETTE.telemetryCyan : GOTHIC_PALETTE.radiantGold;
    const edgeCol = isActive ? GOTHIC_PALETTE.telemetryCyanBright : GOTHIC_PALETTE.crimsonHazard;

    for (const rail of this.conduitRails) {
      g.fillStyle(fillCol, (isActive ? 0.52 : 0.24) * pulse);
      g.fillRect(rail.x, rail.y - (isActive ? 14 : 4), rail.width, rail.height + (isActive ? 14 : 4));
      g.lineStyle(isActive ? 3 : 2, edgeCol, 0.85 * pulse);
      g.lineBetween(rail.x, rail.y, rail.right, rail.y);
      if (isActive) {
        // Arcing electric discharge spikes along brass floor conduit
        const steps = Math.max(4, Math.floor(rail.width / 48));
        g.lineStyle(2, 0xffffff, 0.8 * pulse);
        for (let i = 0; i < steps; i += 1) {
          const sx = rail.x + (i + 0.5) * (rail.width / steps);
          const spikeH = 18 + ((i * 19 + Math.floor(timeSec * 30)) % 22);
          g.lineBetween(sx, rail.y, sx + ((i % 2 === 0 ? 1 : -1) * 7), rail.y - spikeH);
        }
      }
    }
  }

  private drawBossVisuals(timeSec: number): void {
    const g = this.rigGraphics;
    g.clear();
    const body = this.getBody();

    let rigPhase: RigAttackPhase = 'none';
    let rigProgress = 0;
    if (this.activeAttack) {
      if (this.state === 'telegraph') {
        rigPhase = 'startup';
        rigProgress = this.activeAttack.startupFrames > 0 ? this.attackFrame / this.activeAttack.startupFrames : 1;
      } else if (this.state === 'attack') {
        rigPhase = 'active';
        rigProgress =
          this.activeAttack.activeFrames > 0
            ? (this.attackFrame - this.activeAttack.startupFrames) / this.activeAttack.activeFrames
            : 1;
      } else if (this.state === 'recover') {
        rigPhase = 'recovery';
        rigProgress =
          this.activeAttack.recoveryFrames > 0
            ? (this.attackFrame - this.activeAttack.startupFrames - this.activeAttack.activeFrames) /
              this.activeAttack.recoveryFrames
            : 1;
      }
    }

    drawAurielDualRig(g, {
      x: this.sprite.x,
      y: body.bottom,
      facing: this.facing,
      timeSec,
      veilRatio: this.veil.currentIntegrity / this.veil.maxIntegrity,
      veilBroken: this.veil.isBroken,
      phase: this.phase,
      attackId: this.activeAttack?.id ?? null,
      attackPhase: rigPhase,
      attackProgress: rigProgress,
      isStaggered: this.isStaggered(),
      isHurt: this.hurtFlashTicks > 0,
      anchor: 'bottom',
      scale: 1.05,
    });
  }

  public getBossHudState(astrolabeTier: AstrolabeTier): BossHudState {
    const revealed = astrolabeTier >= 2 || this.veil.isBroken;
    return {
      id: this.id,
      name: revealed ? 'WARDEN-04 · 성문의 수호천사' : '성문의 수호천사, 아우리엘',
      subtitle: revealed
        ? '출입 통제·안전 검사 장치 [외피 노출]'
        : this.phase === 2
          ? '대성문의 심판자 · 제2위상'
          : '외곽 성벽로의 대천사',
      hp: this.hp,
      maxHp: this.def.maxHp,
      posture: this.posture,
      maxPosture: this.def.maxPosture,
      veil: this.veil.currentIntegrity,
      maxVeil: this.veil.maxIntegrity,
      isVeilBroken: this.veil.isBroken,
      veilBrokenRemainingFrames: this.veil.brokenRemainingFrames,
      veilResistFrames: this.veil.disruptionResistanceRemainingFrames,
      phase: this.phase,
      isStaggered: this.isStaggered(),
      isRailSurgeActive: this.isRailSurgeActive(),
      isAlive: this.isAlive(),
    };
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.rigGraphics.destroy();
    this.railGraphics.destroy();
    this.sprite.destroy();
  }
}
