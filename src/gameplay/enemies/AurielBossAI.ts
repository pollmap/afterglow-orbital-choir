import Phaser from 'phaser';
import { getAttackPhase, getTotalAttackFrames, type AttackWindow } from '../../domain/combat/AttackTimeline';
import {
  createVeilState,
  tickVeilBreak,
  type VeilState,
} from '../../domain/combat/VeilBreakSystem';
import { type AstrolabeTier } from '../../domain/quests/StoryState';
import {
  getBossAnimKey,
  getBossTextureKey,
  GOTHIC_PALETTE,
} from '../vfx/GothicTileIndices';
import { type GothicVfxManager } from '../vfx/GothicVfx';
import { applyPhaser4LightingSafe } from '../vfx/ParallaxLighting';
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

export interface BossStepOptions {
  readonly playerProtectedInSanctuary?: boolean;
}

export interface AurielBossAIOptions {
  readonly bossId?: string;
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

const BOSSES: readonly BossData[] = enemiesData.bosses;
const BOSS_BODY_W = 56;
const BOSS_BODY_H = 112;
const BOSS_SPRITE_SIZE = 160;
const BOSS_ORIGIN_Y = 0.92;
const VEIL_BREAK_STUN_TICKS = 54;
const POSTURE_STAGGER_TICKS = 135;
const PARRY_STAGGER_TICKS = 96;
const PHASE2_ROAR_TICKS = 50;

export class AurielBossAI {
  public readonly id: string;
  public readonly def: BossData;
  public readonly sprite: Phaser.Physics.Arcade.Sprite;

  private readonly scene: Phaser.Scene;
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

  private hp: number;
  private posture: number;
  private veil: VeilState;
  private firstVeilBreakFired = false;

  private readonly specialAttack: BossAttackData | undefined;
  private activeAttack: BossAttackData | null = null;
  private attackFrame = 0;
  private attackSwingSeq = 0;
  private patternCursor = 0;
  private attackCooldownTicks = 30;
  private railSurgeCooldownTicks = 0;
  private railSurgeTickSeq = 0;
  private pendingRailSurgeTick: BossRailSurgeTick | null = null;

  private stateTimerTicks = 0;
  private riposteConsumed = false;
  private hurtFlashTicks = 0;
  private engaged = false;
  private currentAnimKey = '';

  private readonly hurtboxScratch = new Phaser.Geom.Rectangle(0, 0, BOSS_BODY_W, BOSS_BODY_H);
  private readonly attackHitboxScratch = new Phaser.Geom.Rectangle(0, 0, 0, 0);
  private destroyed = false;

  constructor(scene: Phaser.Scene, options: AurielBossAIOptions) {
    this.scene = scene;
    const requestedId = options.bossId ?? 'auriel_warden_04';
    const def = BOSSES.find((b) => b.id === requestedId) ?? BOSSES[0]!;
    this.def = def;
    this.id = def.id;
    this.specialAttack = def.attacks.find(
      (a) => a.tickIntervalFrames !== undefined || a.phaseMin >= 2,
    );

    this.vfx = options.vfx;
    this.audio = options.audio;
    this.onFirstVeilBreakCallback = options.onFirstVeilBreak;
    this.onPhase2StartCallback = options.onPhase2Start;
    this.onDefeatedCallback = options.onDefeated;

    this.hp = def.maxHp;
    this.posture = def.maxPosture;
    this.veil = createVeilState(
      def.maxVeil,
      Math.round(def.veilBrokenDurationSec * 60),
      Math.round(def.disruptionResistanceCooldownSec * 60),
    );

    const texKey = getBossTextureKey(def.id);
    const spriteTex = scene.textures.exists(texKey) ? texKey : '__missing__';

    this.sprite = scene.physics.add.sprite(options.x, options.y, spriteTex);
    this.sprite.setOrigin(0.5, BOSS_ORIGIN_Y);
    this.sprite.setDepth(options.depth ?? 24);
    this.sprite.setCollideWorldBounds(true);
    this.sprite.setDragX(1100);

    const body = this.getBody();
    body.setSize(BOSS_BODY_W, BOSS_BODY_H);
    body.setOffset(
      (BOSS_SPRITE_SIZE - BOSS_BODY_W) * 0.5,
      BOSS_SPRITE_SIZE * BOSS_ORIGIN_Y - BOSS_BODY_H,
    );

    applyPhaser4LightingSafe(scene, this.sprite, true);

    this.conduitRails =
      options.conduitRails && options.conduitRails.length > 0
        ? options.conduitRails
        : [new Phaser.Geom.Rectangle(options.x - 360, options.y - 14, 720, 20)];

    this.railGraphics = scene.add.graphics().setDepth((options.depth ?? 24) - 2);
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

  public isRiposteVulnerable(): boolean {
    return this.isAlive() && this.isStaggered() && !this.riposteConsumed;
  }

  public consumeRiposteVulnerability(): void {
    if (!this.isAlive()) return;
    this.riposteConsumed = true;
    this.posture = this.def.maxPosture;
    this.stateTimerTicks = Math.min(this.stateTimerTicks, 24);
  }

  public isRailSurgeActive(): boolean {
    return (
      (this.state === 'telegraph' || this.state === 'attack') &&
      Boolean(this.activeAttack && (this.activeAttack.tickIntervalFrames !== undefined || this.activeAttack.id === this.specialAttack?.id))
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
      this.activeAttack.tickIntervalFrames !== undefined
    ) {
      return null;
    }

    const body = this.getBody();
    const reach = this.activeAttack.rangePx;
    const isSlam =
      this.activeAttack.id.includes('slam') ||
      this.activeAttack.id.includes('skyfall') ||
      this.activeAttack.id.includes('cleave');
    const w = isSlam ? reach * 1.15 : reach;
    const cx = this.sprite.x + this.facing * Math.round(reach * 0.48);
    const topY = isSlam ? body.center.y - 44 : body.center.y - 38;
    const h = isSlam ? 96 : 76;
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

  public stepTick(
    playerX: number,
    playerY: number,
    timeSec: number,
    options: BossStepOptions = {},
  ): void {
    if (this.destroyed) return;
    this.pendingRailSurgeTick = null;

    if (this.state === 'dead') {
      this.railGraphics.clear();
      return;
    }

    this.veil = tickVeilBreak(this.veil);
    if (this.hurtFlashTicks > 0) this.hurtFlashTicks -= 1;
    if (this.attackCooldownTicks > 0) this.attackCooldownTicks -= 1;
    if (this.railSurgeCooldownTicks > 0) this.railSurgeCooldownTicks -= 1;

    if (
      this.phase === 1 &&
      this.isAlive() &&
      this.hp <= Math.round(this.def.maxHp * this.def.phase2HpRatio) &&
      this.state !== 'staggered' &&
      this.state !== 'veil_stunned'
    ) {
      this.triggerPhase2Transition();
    }

    const body = this.getBody();
    const dx = playerX - this.sprite.x;
    const dist = Math.hypot(dx, playerY - body.center.y);

    switch (this.state) {
      case 'dormant': {
        this.sprite.setVelocityX(0);
        if (!options.playerProtectedInSanctuary && dist <= this.def.aggroRangePx) {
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
          if (this.specialAttack) {
            this.startAttack(this.specialAttack);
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
          this.riposteConsumed = false;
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
        } else if (this.attackCooldownTicks === 0 && this.veil.isBroken && dist <= 160) {
          const basic =
            this.def.attacks.find((a) => a.phaseMin <= 1 && a.tickIntervalFrames === undefined) ??
            this.def.attacks[0];
          if (basic) {
            this.startAttack(basic);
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
        const atkPhase = getAttackPhase(atk, this.attackFrame);
        const isSlam =
          atk.id.includes('slam') || atk.id.includes('skyfall') || atk.id.includes('cleave');
        const isLunge =
          atk.id.includes('thrust') || atk.id.includes('sweep') || atk.id.includes('lash');
        const isSpecial =
          atk.tickIntervalFrames !== undefined || atk.id === this.specialAttack?.id;

        if (atkPhase === 'startup') {
          this.state = 'telegraph';
          if (this.attackFrame < 12) {
            this.facing = dx >= 0 ? 1 : -1;
          }
          if (isSlam && this.attackFrame === Math.floor(atk.startupFrames * 0.45)) {
            this.sprite.setVelocity(this.facing * 240, -340);
          } else {
            this.sprite.setVelocityX(0);
          }
        } else if (atkPhase === 'active') {
          this.state = 'attack';
          if (isLunge && this.attackFrame === atk.startupFrames) {
            this.sprite.setVelocityX(this.facing * 420);
          } else if (isSlam && this.attackFrame === atk.startupFrames) {
            this.sprite.setVelocityY(480);
            this.vfx?.shakeCamera(140, 0.0045);
          } else if (isSpecial) {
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
              this.emitBossSpecialVfx();
            }
          }
        } else if (atkPhase === 'recovery') {
          this.state = 'recover';
          this.sprite.setVelocityX(0);
        }

        this.attackFrame += 1;
        if (this.attackFrame >= getTotalAttackFrames(atk)) {
          if (isSpecial) {
            this.railSurgeCooldownTicks = 300;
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
    this.updateSpritePresentation(timeSec);
  }

  private emitBossSpecialVfx(): void {
    const body = this.getBody();
    if (this.id === 'drainer_02') {
      this.vfx?.triggerRiteEffect('rite_cistern_ward', this.sprite.x, body.center.y, this.facing, {
        aoeRadiusPx: 170,
      });
    } else if (this.id === 'orchard_prime') {
      this.vfx?.triggerRiteEffect('rite_sunburst_cleave', this.sprite.x, body.center.y, this.facing, {
        aoeRadiusPx: 180,
      });
    } else if (this.id === 'vigil_nexus' || this.id === 'golden_shepherd_crown') {
      this.vfx?.triggerRiteEffect('rite_abyssal_choir', this.sprite.x, body.center.y, this.facing, {
        aoeRadiusPx: 210,
      });
    }
  }

  private chooseAttack(distToPlayer: number): BossAttackData | null {
    if (this.phase === 2 && this.specialAttack && this.railSurgeCooldownTicks === 0 && distToPlayer <= 460) {
      return this.specialAttack;
    }

    const meleePool = this.def.attacks.filter(
      (a) => a.id !== this.specialAttack?.id && a.phaseMin <= this.phase,
    );
    if (meleePool.length === 0) return null;

    if (distToPlayer <= Math.max(175, this.def.attackRangePx + 20)) {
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
    this.vfx?.triggerRiteEffect('aoe_shatter', this.sprite.x, this.getBody().center.y - 12, this.facing, {
      aoeRadiusPx: 185,
    });
    this.vfx?.shakeCamera(320, 0.009);
    this.onPhase2StartCallback?.();
  }

  public interruptRailSurge(): boolean {
    if (!this.isAlive() || !this.isInterruptibleCasting()) return false;
    const staggerFrames = this.activeAttack?.pulseInterruptStaggerFrames ?? 150;
    this.activeAttack = null;
    this.attackFrame = 0;
    this.railSurgeCooldownTicks = 360;
    this.state = 'staggered';
    this.stateTimerTicks = Math.max(this.stateTimerTicks, staggerFrames);
    this.riposteConsumed = false;
    this.sprite.setVelocity(0, 0);
    this.audio?.playDeflect();
    this.vfx?.triggerParryRing(this.sprite.x, this.getBody().center.y - 16);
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
      this.riposteConsumed = false;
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
    this.riposteConsumed = false;
    this.sprite.setVelocityX(0);
  }

  private handleVeilShatter(): void {
    this.activeAttack = null;
    this.attackFrame = 0;
    this.state = 'veil_stunned';
    this.stateTimerTicks = VEIL_BREAK_STUN_TICKS;
    this.riposteConsumed = false;
    this.sprite.setVelocity(0, 0);

    this.vfx?.triggerVeilBreakBurst(this.sprite.x, this.getBody().center.y - 24, {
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
    const body = this.getBody();
    const burstY = body.center.y - 20;
    body.enable = false;
    this.sprite.setVelocity(0, 0);
    this.railGraphics.clear();

    const deathKey = getBossAnimKey(this.id, 'death');
    if (this.scene.anims.exists(deathKey)) {
      this.sprite.play(deathKey, true);
      this.currentAnimKey = deathKey;
    }
    this.scene.tweens.add({
      targets: this.sprite,
      alpha: 0,
      duration: 650,
      delay: 260,
      onComplete: () => {
        if (!this.destroyed && this.sprite.scene) {
          this.sprite.setVisible(false);
        }
      },
    });

    this.vfx?.triggerVeilBreakBurst(this.sprite.x, burstY, {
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
    const fillCol =
      this.id === 'drainer_02'
        ? GOTHIC_PALETTE.crimsonHazard
        : this.id === 'golden_shepherd_crown'
          ? GOTHIC_PALETTE.radiantGold
          : isActive
            ? GOTHIC_PALETTE.telemetryCyan
            : GOTHIC_PALETTE.radiantGold;
    const edgeCol = isActive ? GOTHIC_PALETTE.telemetryCyanBright : GOTHIC_PALETTE.crimsonHazard;

    for (const rail of this.conduitRails) {
      g.fillStyle(fillCol, (isActive ? 0.52 : 0.24) * pulse);
      g.fillRect(rail.x, rail.y - (isActive ? 14 : 4), rail.width, rail.height + (isActive ? 14 : 4));
      g.lineStyle(isActive ? 3 : 2, edgeCol, 0.85 * pulse);
      g.lineBetween(rail.x, rail.y, rail.right, rail.y);
      if (isActive) {
        const steps = Math.max(4, Math.floor(rail.width / 48));
        g.lineStyle(2, 0xffffff, 0.8 * pulse);
        for (let i = 0; i < steps; i += 1) {
          const sx = rail.x + (i + 0.5) * (rail.width / steps);
          const spikeH = 18 + ((i * 19 + Math.floor(timeSec * 30)) % 22);
          g.lineBetween(sx, rail.y, sx + (i % 2 === 0 ? 1 : -1) * 7, rail.y - spikeH);
        }
      }
    }
  }

  private resolveDesiredAnim(): string {
    if (this.state === 'dead') return 'death';
    if (this.state === 'phase2_transition') return 'phase2_roar';
    if (this.state === 'veil_stunned' || (this.isStaggered() && this.veil.isBroken)) {
      return 'veil_broken';
    }
    if (this.isStaggered()) return 'stagger';
    if (this.state === 'telegraph') {
      return this.veil.isBroken ? 'veil_broken' : 'telegraph';
    }
    if (this.state === 'attack') {
      if (this.veil.isBroken) return 'veil_broken_attack';
      if (this.activeAttack?.tickIntervalFrames !== undefined || this.activeAttack?.phaseMin === 2) {
        return 'attack_special';
      }
      return 'attack_melee';
    }
    if (this.veil.isBroken) return 'veil_broken';
    if (this.state === 'chase' && Math.abs(this.getBody().velocity.x) > 16) {
      return 'move';
    }
    return 'idle';
  }

  private updateSpritePresentation(timeSec: number): void {
    this.sprite.setFlipX(this.facing === -1);

    if (this.hurtFlashTicks > 0) {
      this.sprite.setTint(0xff9aa6);
    } else if (this.state === 'phase2_transition') {
      this.sprite.setTint(0xfde047);
    } else if (this.veil.isBroken) {
      const pulse = 0.5 + 0.5 * Math.sin(timeSec * 14);
      this.sprite.setTint(pulse > 0.5 ? 0xe0f7ff : 0x8be9fd);
    } else if (this.isStaggered()) {
      const pulse = 0.5 + 0.5 * Math.sin(timeSec * 14);
      this.sprite.setTint(pulse > 0.5 ? 0xfde68a : 0x93c5fd);
    } else if (this.state === 'telegraph') {
      this.sprite.setTint(0xfbbf24);
    } else {
      this.sprite.clearTint();
    }

    const animName = this.resolveDesiredAnim();
    const animKey = getBossAnimKey(this.id, animName);
    if (this.currentAnimKey !== animKey) {
      if (this.scene.anims.exists(animKey)) {
        this.sprite.play(animKey, true);
        this.currentAnimKey = animKey;
      } else {
        const fallback = getBossAnimKey(this.id, 'idle');
        if (this.scene.anims.exists(fallback)) {
          this.sprite.play(fallback, true);
          this.currentAnimKey = fallback;
        }
      }
    }
  }

  public getBossHudState(astrolabeTier: AstrolabeTier): BossHudState {
    const revealed = astrolabeTier >= 2 || this.veil.isBroken;
    return {
      id: this.id,
      name: revealed ? this.def.techName : this.def.mythName,
      subtitle: revealed
        ? `${this.def.mythName} [외피 노출]`
        : this.phase === 2
          ? '제2위상 각성'
          : '수호 위계',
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
    this.railGraphics.destroy();
    this.sprite.destroy();
  }
}
