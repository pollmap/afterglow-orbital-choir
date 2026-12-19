import Phaser from 'phaser';
import { getAttackPhase, getTotalAttackFrames, type AttackWindow } from '../../domain/combat/AttackTimeline';
import {
  createVeilState,
  tickVeilBreak,
  type VeilState,
} from '../../domain/combat/VeilBreakSystem';
import { GOTHIC_PALETTE } from '../vfx/GothicTileIndices';
import {
  drawGothicEnemyRig,
  type GothicVfxManager,
  type RigAttackPhase,
} from '../vfx/GothicVfx';
import { type GothicAudioEngine } from '../../infrastructure/audio/GothicAudioEngine';
import enemiesData from '../../data/enemies/vertical-slice-enemies.json';

export interface StandardEnemyAttackData extends AttackWindow {
  readonly id: string;
  readonly nameKo: string;
  readonly damage: number;
  readonly postureDamage: number;
  readonly rangePx: number;
  readonly isProjectile: boolean;
  readonly projectileSpeedPx?: number;
  readonly parryable: boolean;
  readonly interruptibleByPulse: boolean;
  readonly telegraphCues: readonly string[];
}

export interface StandardEnemyData {
  readonly id: string;
  readonly mythName: string;
  readonly techName: string;
  readonly role: string;
  readonly maxHp: number;
  readonly maxPosture: number;
  readonly maxVeil: number;
  readonly veilBrokenDurationSec: number;
  readonly moveSpeedPx: number;
  readonly aggroRangePx: number;
  readonly attackRangePx: number;
  readonly residueDrop: number;
  readonly attacks: readonly StandardEnemyAttackData[];
}

export type EnemyState =
  | 'idle'
  | 'patrol'
  | 'aggro_chase'
  | 'telegraph'
  | 'attack'
  | 'recover'
  | 'staggered'
  | 'dead';

export interface EnemyAttackHitbox {
  readonly swingId: number;
  readonly attack: StandardEnemyAttackData;
  readonly rect: Phaser.Geom.Rectangle;
  readonly sourceX: number;
}

export interface EnemyProjectile {
  readonly id: number;
  readonly attack: StandardEnemyAttackData;
  x: number;
  y: number;
  readonly vx: number;
  readonly vy: number;
  remainingTicks: number;
  active: boolean;
}

export interface EnemyAIOptions {
  readonly enemyId: string;
  readonly x: number;
  readonly y: number;
  readonly patrolRadiusPx?: number;
  readonly vfx?: GothicVfxManager;
  readonly audio?: GothicAudioEngine;
  readonly depth?: number;
  readonly onDeath?: (enemy: EnemyAI, residueDrop: number) => void;
}

const STANDARD_ENEMIES: readonly StandardEnemyData[] = enemiesData.standardEnemies;
const ENEMY_DISRUPTION_RESIST_FRAMES = 120; // 2.0s @ 60Hz for standard enemies
const ENEMY_STAGGER_FRAMES = 120;
const PARRY_STAGGER_FRAMES = 105;

export class EnemyAI {
  public readonly id: string;
  public readonly def: StandardEnemyData;
  public readonly sprite: Phaser.Physics.Arcade.Sprite;

  private readonly rigGraphics: Phaser.GameObjects.Graphics;
  private readonly projectileGraphics: Phaser.GameObjects.Graphics;
  private readonly vfx?: GothicVfxManager;
  private readonly audio?: GothicAudioEngine;
  private readonly onDeathCallback?: (enemy: EnemyAI, residueDrop: number) => void;

  private readonly spawnX: number;
  private readonly spawnY: number;
  private readonly patrolRadiusPx: number;
  private readonly isFloating: boolean;

  private state: EnemyState = 'patrol';
  private facing: 1 | -1 = -1;
  private patrolDir: 1 | -1 = 1;

  private hp: number;
  private posture: number;
  private veil: VeilState;

  private activeAttack: StandardEnemyAttackData | null = null;
  private attackFrame = 0;
  private attackIndex = 0;
  private attackSwingSeq = 0;
  private projectileFiredForSwing = false;
  private attackCooldownTicks = 0;
  private staggerTicks = 0;
  private hurtFlashTicks = 0;

  private projectiles: EnemyProjectile[] = [];
  private nextProjectileId = 1;
  private readonly hurtboxScratch = new Phaser.Geom.Rectangle(0, 0, 38, 60);
  private readonly attackHitboxScratch = new Phaser.Geom.Rectangle(0, 0, 0, 0);
  private destroyed = false;

  constructor(scene: Phaser.Scene, options: EnemyAIOptions) {
    const def = STANDARD_ENEMIES.find((e) => e.id === options.enemyId) ?? STANDARD_ENEMIES[0]!;
    this.def = def;
    this.id = def.id;
    this.spawnX = options.x;
    this.spawnY = options.y;
    this.patrolRadiusPx = options.patrolRadiusPx ?? 130;
    this.isFloating = def.id === 'causeway_watcher';
    this.vfx = options.vfx;
    this.audio = options.audio;
    this.onDeathCallback = options.onDeath;

    this.hp = def.maxHp;
    this.posture = def.maxPosture;
    this.veil = createVeilState(
      def.maxVeil,
      Math.round(def.veilBrokenDurationSec * 60),
      ENEMY_DISRUPTION_RESIST_FRAMES,
    );

    const bodyW = this.isFloating ? 36 : 38;
    const bodyH = this.isFloating ? 44 : 62;
    const texKey = this.isFloating ? '__watcher_hitbox__' : '__sentinel_hitbox__';
    if (!scene.textures.exists(texKey)) {
      const g = scene.make.graphics({ x: 0, y: 0 }, false);
      g.fillStyle(0xffffff, 1).fillRect(0, 0, bodyW, bodyH);
      g.generateTexture(texKey, bodyW, bodyH);
      g.destroy();
    }

    this.sprite = scene.physics.add.sprite(options.x, options.y, texKey);
    this.sprite.setVisible(false);
    this.sprite.setCollideWorldBounds(true);
    this.sprite.setDragX(900);
    const body = this.getBody();
    body.setSize(bodyW, bodyH);
    if (this.isFloating) {
      body.setAllowGravity(false);
    }

    const depth = options.depth ?? 22;
    this.rigGraphics = scene.add.graphics().setDepth(depth);
    this.projectileGraphics = scene.add.graphics().setDepth(depth + 3);
  }

  public getBody(): Phaser.Physics.Arcade.Body {
    const body = this.sprite.body;
    if (!(body instanceof Phaser.Physics.Arcade.Body)) {
      throw new Error('EnemyAI Arcade.Body is not initialized');
    }
    return body;
  }

  public isAlive(): boolean {
    return this.state !== 'dead' && this.hp > 0;
  }

  public isStaggered(): boolean {
    return this.state === 'staggered';
  }

  public isInterruptibleCasting(): boolean {
    return (
      (this.state === 'telegraph' || this.state === 'attack') &&
      Boolean(this.activeAttack?.interruptibleByPulse)
    );
  }

  public getState(): EnemyState {
    return this.state;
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

  public getActiveProjectiles(): readonly EnemyProjectile[] {
    return this.projectiles;
  }

  public getActiveAttackHitbox(): EnemyAttackHitbox | null {
    if (!this.isAlive() || this.state !== 'attack' || !this.activeAttack || this.activeAttack.isProjectile) {
      return null;
    }
    const reach = this.activeAttack.rangePx;
    const cx = this.sprite.x + this.facing * Math.round(reach * 0.52);
    this.attackHitboxScratch.setTo(cx - reach / 2, this.sprite.y - 26, reach, 54);
    return {
      swingId: this.attackSwingSeq,
      attack: this.activeAttack,
      rect: this.attackHitboxScratch,
      sourceX: this.sprite.x,
    };
  }

  public stepTick(playerX: number, playerY: number, timeSec: number): void {
    if (this.destroyed) return;

    this.stepProjectiles();

    if (this.state === 'dead') {
      this.rigGraphics.clear();
      return;
    }

    this.veil = tickVeilBreak(this.veil);
    if (this.hurtFlashTicks > 0) this.hurtFlashTicks -= 1;
    if (this.attackCooldownTicks > 0) this.attackCooldownTicks -= 1;

    const dx = playerX - this.sprite.x;
    const dy = playerY - this.sprite.y;
    const dist = Math.hypot(dx, dy);

    if (this.isFloating) {
      // Gentle hover stabilization around spawnY
      const targetY = this.spawnY + Math.sin(timeSec * 3.1) * 8;
      this.sprite.setVelocityY((targetY - this.sprite.y) * 3.5);
    }

    switch (this.state) {
      case 'staggered': {
        this.sprite.setVelocityX(0);
        this.staggerTicks -= 1;
        if (this.staggerTicks <= 0) {
          this.posture = this.def.maxPosture;
          this.state = 'aggro_chase';
        }
        break;
      }

      case 'idle':
      case 'patrol': {
        if (dist <= this.def.aggroRangePx) {
          this.state = 'aggro_chase';
          break;
        }
        const offset = this.sprite.x - this.spawnX;
        if (offset >= this.patrolRadiusPx) this.patrolDir = -1;
        else if (offset <= -this.patrolRadiusPx) this.patrolDir = 1;
        this.facing = this.patrolDir;
        this.sprite.setVelocityX(this.patrolDir * this.def.moveSpeedPx * 0.55);
        break;
      }

      case 'aggro_chase': {
        if (dist > this.def.aggroRangePx * 1.45) {
          this.state = 'patrol';
          break;
        }
        this.facing = dx >= 0 ? 1 : -1;

        if (dist <= this.def.attackRangePx && this.attackCooldownTicks === 0 && this.def.attacks.length > 0) {
          this.startAttack();
          break;
        }

        // Ranged watcher keeps comfortable firing distance; melee sentinel closes in
        const desiredGap = this.isFloating ? this.def.attackRangePx * 0.65 : this.def.attackRangePx * 0.72;
        if (Math.abs(dx) > desiredGap) {
          this.sprite.setVelocityX(this.facing * this.def.moveSpeedPx);
        } else {
          this.sprite.setVelocityX(0);
        }
        break;
      }

      case 'telegraph':
      case 'attack':
      case 'recover': {
        this.sprite.setVelocityX(0);
        if (!this.activeAttack) {
          this.state = 'aggro_chase';
          break;
        }
        const phase = getAttackPhase(this.activeAttack, this.attackFrame);
        if (phase === 'startup') {
          this.state = 'telegraph';
        } else if (phase === 'active') {
          this.state = 'attack';
          if (this.activeAttack.isProjectile && !this.projectileFiredForSwing) {
            this.projectileFiredForSwing = true;
            this.fireProjectile(this.activeAttack, playerX, playerY);
          }
        } else if (phase === 'recovery') {
          this.state = 'recover';
        }

        this.attackFrame += 1;
        if (this.attackFrame >= getTotalAttackFrames(this.activeAttack)) {
          this.activeAttack = null;
          this.attackFrame = 0;
          this.attackCooldownTicks = this.isFloating ? 52 : 36;
          this.state = 'aggro_chase';
        }
        break;
      }
    }

    this.drawVisuals(timeSec);
  }

  private startAttack(): void {
    const atk = this.def.attacks[this.attackIndex % this.def.attacks.length]!;
    this.attackIndex += 1;
    this.activeAttack = atk;
    this.attackFrame = 0;
    this.attackSwingSeq += 1;
    this.projectileFiredForSwing = false;
    this.state = 'telegraph';
    this.sprite.setVelocityX(0);
    this.audio?.playEnemyTelegraph();
  }

  private fireProjectile(attack: StandardEnemyAttackData, targetX: number, targetY: number): void {
    const speed = (attack.projectileSpeedPx ?? 460) / 60;
    const angle = Math.atan2(targetY - (this.sprite.y - 12), targetX - this.sprite.x);
    this.projectiles.push({
      id: this.nextProjectileId++,
      attack,
      x: this.sprite.x + this.facing * 16,
      y: this.sprite.y - 12,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      remainingTicks: 110,
      active: true,
    });
  }

  private stepProjectiles(): void {
    const pg = this.projectileGraphics;
    pg.clear();
    for (let i = this.projectiles.length - 1; i >= 0; i -= 1) {
      const p = this.projectiles[i]!;
      if (!p.active) {
        this.projectiles.splice(i, 1);
        continue;
      }
      p.x += p.vx;
      p.y += p.vy;
      p.remainingTicks -= 1;
      if (p.remainingTicks <= 0) {
        p.active = false;
        this.projectiles.splice(i, 1);
        continue;
      }
      pg.fillStyle(GOTHIC_PALETTE.crimsonHazard, 0.9);
      pg.fillCircle(p.x, p.y, 6);
      pg.fillStyle(GOTHIC_PALETTE.radiantGold, 1);
      pg.fillCircle(p.x, p.y, 3);
    }
  }

  public applyResolvedDamage(params: {
    readonly nextHp: number;
    readonly nextPosture: number;
    readonly nextVeil: VeilState;
    readonly veilJustBroke: boolean;
    readonly postureBroken: boolean;
    readonly interruptedCast?: boolean;
    readonly knockbackFromX?: number;
  }): void {
    if (!this.isAlive()) return;
    this.hp = Math.max(0, Math.round(params.nextHp));
    this.posture = Math.max(0, Math.round(params.nextPosture));
    this.veil = params.nextVeil;
    this.hurtFlashTicks = 8;

    if (params.veilJustBroke) {
      this.vfx?.triggerVeilBreakBurst(this.sprite.x, this.sprite.y - 16, { isBoss: false });
      this.audio?.playVeilBreak();
      this.enterStagger(ENEMY_STAGGER_FRAMES);
    } else if (params.postureBroken || params.interruptedCast) {
      this.enterStagger(ENEMY_STAGGER_FRAMES);
    } else if (params.knockbackFromX !== undefined && !this.isFloating) {
      const dir = this.sprite.x >= params.knockbackFromX ? 1 : -1;
      this.sprite.setVelocityX(dir * 130);
    }

    if (this.hp <= 0) {
      this.die();
    }
  }

  public onParried(nextVeil?: VeilState, bonusPostureDamage = 24): void {
    if (!this.isAlive()) return;
    const prevBroken = this.veil.isBroken;
    if (nextVeil) {
      this.veil = nextVeil;
      if (!prevBroken && nextVeil.isBroken) {
        this.vfx?.triggerVeilBreakBurst(this.sprite.x, this.sprite.y - 16, { isBoss: false });
        this.audio?.playVeilBreak();
      }
    }
    this.posture = Math.max(0, this.posture - bonusPostureDamage);
    this.enterStagger(PARRY_STAGGER_FRAMES);
  }

  private enterStagger(frames: number): void {
    this.activeAttack = null;
    this.attackFrame = 0;
    this.state = 'staggered';
    this.staggerTicks = Math.max(this.staggerTicks, frames);
    this.sprite.setVelocityX(0);
  }

  private die(): void {
    this.state = 'dead';
    this.activeAttack = null;
    this.sprite.setVelocity(0, 0);
    this.sprite.disableBody(true, true);
    this.rigGraphics.clear();
    this.onDeathCallback?.(this, this.def.residueDrop);
  }

  private drawVisuals(timeSec: number): void {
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

    drawGothicEnemyRig(g, {
      x: this.sprite.x,
      y: body.bottom,
      enemyId: this.id,
      facing: this.facing,
      timeSec,
      veilRatio: this.veil.currentIntegrity / this.veil.maxIntegrity,
      veilBroken: this.veil.isBroken,
      attackPhase: rigPhase,
      attackProgress: rigProgress,
      isStaggered: this.state === 'staggered',
      isHurt: this.hurtFlashTicks > 0,
      anchor: 'bottom',
    });

    // Subtle overhead HP + Golden/Cyan Veil bar when engaged or damaged
    if (this.hp < this.def.maxHp || this.veil.currentIntegrity < this.veil.maxIntegrity || this.veil.isBroken) {
      const barW = 44;
      const bx = this.sprite.x - barW / 2;
      const by = body.top - 16;
      g.fillStyle(0x0b0e14, 0.85);
      g.fillRect(bx - 1, by - 1, barW + 2, 10);
      g.fillStyle(GOTHIC_PALETTE.liturgicalCrimson, 1);
      g.fillRect(bx, by, barW * (this.hp / this.def.maxHp), 4);
      const veilCol = this.veil.isBroken ? GOTHIC_PALETTE.telemetryCyan : GOTHIC_PALETTE.radiantGold;
      const veilRatio = this.veil.isBroken
        ? this.veil.brokenRemainingFrames / this.veil.brokenDurationFrames
        : this.veil.currentIntegrity / this.veil.maxIntegrity;
      g.fillStyle(veilCol, 1);
      g.fillRect(bx, by + 5, barW * veilRatio, 3);
    }
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.projectiles = [];
    this.rigGraphics.destroy();
    this.projectileGraphics.destroy();
    this.sprite.destroy();
  }
}
