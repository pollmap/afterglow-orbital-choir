import Phaser from 'phaser';
import {
  getTotalAttackFrames,
  isHitboxActive,
  type AttackWindow,
} from '../../domain/combat/AttackTimeline';
import {
  computeBuoyancyStep,
  createInitialBuoyancyState,
  type BuoyancyState,
} from '../../domain/combat/BuoyancyPhysics';
import {
  advanceCombo,
  computeChargedHeavyMultiplier,
  createComboState,
  MAX_HEAVY_CHARGE_FRAMES,
  PLUNGE_SPEC,
  resetCombo,
  tickComboWindow,
  type ChargedHeavyMultipliers,
  type ComboState,
} from '../../domain/combat/ComboSystem';
import {
  resolveEnemyHit,
  type CombatModifiers,
  type EnemyHitResult,
  type IncomingDamageKind,
  type PlayerAttackKind,
  type RiteKind,
  type RiteSpec,
} from '../../domain/combat/HitResolver';
import { InputBuffer, type BufferedCombatAction } from '../../domain/combat/InputBuffer';
import {
  consumeGuardCounterWindow,
  createInterferenceState,
  spendInterference,
  tickInterferenceTimers,
  tickPassiveDecay,
  type InterferenceState,
} from '../../domain/combat/InterferenceCharge';
import {
  canAffordStamina,
  createStaminaState,
  spendStamina,
  tickStamina,
  type StaminaConfig,
  type StaminaState,
} from '../../domain/combat/StaminaSystem';
import { type VeilState } from '../../domain/combat/VeilBreakSystem';
import {
  computeDerivedStats,
  createInitialLevelStats,
  sanitizeLevelStats,
  type PlayerLevelStats,
} from '../../domain/progression/LevelingSystem';
import { type InputFrameSnapshot } from '../../infrastructure/input/InputManager';
import { type GothicAudioEngine } from '../../infrastructure/audio/GothicAudioEngine';
import { type GothicVfxManager } from '../vfx/GothicVfx';
import {
  getPlayerAnimKey,
  getPlayerTextureKey,
  VFX_SHEET_ASSETS,
} from '../vfx/GothicTileIndices';
import { applyPhaser4LightingSafe } from '../vfx/ParallaxLighting';
import classesData from '../../data/progression/starting-classes.json';
import weaponsData from '../../data/combat/weapons-and-rites.json';
import worldGraphData from '../../data/world/world-graph.json';

export interface WeaponAttackData extends AttackWindow {
  readonly damage: number;
  readonly postureDamage: number;
  readonly veilDamage: number;
  readonly staminaCost: number;
  readonly interferenceGain: number;
}

export interface WeaponData {
  readonly id: string;
  readonly mythName: string;
  readonly techName: string;
  readonly reachPx: number;
  readonly lightAttack: WeaponAttackData;
  readonly heavyAttack: WeaponAttackData;
  readonly guardCounter: WeaponAttackData;
}

export interface RiteData extends RiteSpec {
  readonly id: string;
  readonly category: string;
  readonly mythName: string;
  readonly techName: string;
  readonly castFrames: number;
  readonly recoveryFrames: number;
  readonly cooldownFrames: number;
  readonly tier0DescKo: string;
  readonly tier2DescKo: string;
}

export interface StartingClassData {
  readonly id: string;
  readonly nameKo: string;
  readonly nameEn: string;
  readonly archetype: string;
  readonly summary: string;
  readonly baseHp: number;
  readonly baseStamina: number;
  readonly baseMaxInterference: number;
  readonly veilBreakMultiplier: number;
  readonly veilBreakAppliesTo?: readonly string[];
  readonly critMultiplier: number;
  readonly radiationResist: number;
  readonly startingWeaponId: string;
  readonly startingRiteId: string;
  readonly tintHex: string;
}

export interface ActiveMeleeHitbox {
  readonly swingId: number;
  readonly kind: PlayerAttackKind;
  readonly spec: WeaponAttackData;
  readonly rect: Phaser.Geom.Rectangle;
  readonly facing: 1 | -1;
  readonly appliesVeilBonus: boolean;
  readonly critMarkBonus: boolean;
  readonly damageMultiplier: number;
  readonly postureMultiplier: number;
  readonly veilMultiplier: number;
}

export interface PendingPlungeImpact {
  readonly swingId: number;
  readonly x: number;
  readonly y: number;
  readonly radiusPx: number;
  readonly spec: WeaponAttackData;
  readonly facing: 1 | -1;
  readonly appliesVeilBonus: boolean;
  readonly critMarkBonus: boolean;
  readonly damageMultiplier: number;
  readonly postureMultiplier: number;
  readonly veilMultiplier: number;
}

export interface PendingRitePayload {
  readonly rite: RiteData;
  readonly originX: number;
  readonly originY: number;
  readonly targetCenterX: number;
  readonly targetCenterY: number;
  readonly facing: 1 | -1;
  readonly aoeRadiusPx: number;
  readonly rangePx: number;
  readonly blinkPathRect?: Phaser.Geom.Rectangle;
}

export interface PlayerProjectile {
  readonly id: number;
  readonly rite: RiteData;
  x: number;
  y: number;
  readonly vx: number;
  remainingDistance: number;
  readonly facing: 1 | -1;
  active: boolean;
  sprite?: Phaser.GameObjects.Sprite | null;
}

export interface PlayerSnapshot {
  readonly classId: string;
  readonly classNameKo: string;
  readonly classNameEn: string;
  readonly weaponId: string;
  readonly weaponMythName: string;
  readonly weaponTechName: string;
  readonly riteId: string;
  readonly riteKind: RiteKind;
  readonly riteMythName: string;
  readonly riteTechName: string;
  readonly riteCost: number;
  readonly riteCooldownFrames: number;
  readonly riteMaxCooldownFrames: number;
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
  readonly facing: 1 | -1;
  readonly hp: number;
  readonly maxHp: number;
  readonly stamina: number;
  readonly maxStamina: number;
  readonly interference: number;
  readonly maxInterference: number;
  readonly healCharges: number;
  readonly maxHealCharges: number;
  readonly isDodging: boolean;
  readonly isDeflecting: boolean;
  readonly isGuarding: boolean;
  readonly isClimbing: boolean;
  readonly isOverloaded: boolean;
  readonly isDead: boolean;
  readonly poiseBuffTicks: number;
  readonly guardCounterFrames: number;
  readonly radiationResist: number;
  readonly comboStep: number;
  readonly lastAttackKind: PlayerAttackKind;
  readonly isChargingHeavy: boolean;
  readonly heavyChargeRatio: number;
  readonly isPlunging: boolean;
  readonly isFloating: boolean;
  readonly floatRatio: number;
  readonly lastAction: string;
}

export interface PlayerControllerOptions {
  readonly x: number;
  readonly y: number;
  readonly classId?: string;
  readonly hp?: number;
  readonly vfx?: GothicVfxManager;
  readonly audio?: GothicAudioEngine;
  readonly modifiers?: CombatModifiers;
  readonly levelStats?: PlayerLevelStats;
  readonly depth?: number;
  readonly onDeath?: () => void;
  readonly onForbiddenRiteCast?: (skyHeatDelta: number) => void;
}

export interface FrameInputContext {
  readonly hasPlungeClearance?: boolean;
  readonly canRiposte?: boolean;
  readonly onConsumeLmbPlunge?: () => void;
}

interface RiteCastProgress {
  readonly rite: RiteData;
  elapsedFrames: number;
  executed: boolean;
}

const STAMINA_CONFIG: StaminaConfig = classesData.staminaConfig;
const CLASSES: readonly StartingClassData[] = classesData.classes;
const WEAPONS: readonly WeaponData[] = weaponsData.weapons;
const RITES: readonly RiteData[] = weaponsData.ritesAndMiracles.map((r) => ({
  ...r,
  kind: r.kind as RiteKind,
}));
const PLATFORM_METRICS = worldGraphData.platformingMetrics;

const PLAYER_BODY_W = 28;
const PLAYER_BODY_H = 52;
const PLAYER_SPRITE_SIZE = 96;
const PLAYER_ORIGIN_Y = 0.92;
const WALK_MAX_SPEED = 265;
const WALK_ACCEL = 2050;
const WALK_DRAG = 1500;
const GUARD_SPEED_SCALE = 0.45;
const CHARGE_SPEED_SCALE = 0.28;
const DODGE_SPEED = 470;
const DODGE_MAX_SPEED = 520;
const DODGE_BASE_INVULN_TICKS = 10;
const DODGE_COOLDOWN_TICKS = 24;
const DEFLECT_BASE_ACTIVE_TICKS = 8;
const DEFLECT_COOLDOWN_TICKS = 18;
const LADDER_CLIMB_SPEED = 175;
const DROP_THROUGH_TICKS = 12;
const MAX_HEAL_CHARGES = 3;
const FLASK_HEAL_AMOUNT = 38;
const HURT_INVULN_TICKS = 32;
const HITSTUN_TICKS = 14;
const PLUNGE_VELOCITY_Y = 820;
const PLUNGE_MAX_TICKS = 120;
const PLUNGE_RECOVERY_TICKS = 20;
const PROJECTILE_SPEED_PX_PER_TICK = 13;

export class PlayerController {
  public readonly sprite: Phaser.Physics.Arcade.Sprite;
  private readonly scene: Phaser.Scene;
  private readonly vfx?: GothicVfxManager;
  private readonly audio?: GothicAudioEngine;
  private readonly onDeathCallback?: () => void;
  private readonly onForbiddenRiteCallback?: (skyHeatDelta: number) => void;

  private activeClass: StartingClassData = CLASSES[0]!;
  private activeWeapon: WeaponData = WEAPONS[0]!;
  private activeRite: RiteData = RITES[0]!;
  private modifiers: CombatModifiers = {};
  private levelStats: PlayerLevelStats = createInitialLevelStats();
  private mightMultiplier = 1.0;
  private ritePowerMultiplier = 1.0;
  private baseStaminaMax = CLASSES[0]!.baseStamina;
  private baseInterferenceMax = CLASSES[0]!.baseMaxInterference;

  private hp = CLASSES[0]!.baseHp;
  private maxHp = CLASSES[0]!.baseHp;
  private healCharges = MAX_HEAL_CHARGES;
  private stamina: StaminaState = createStaminaState(CLASSES[0]!.baseStamina, STAMINA_CONFIG);
  private interference: InterferenceState = createInterferenceState(CLASSES[0]!.baseMaxInterference);

  private readonly inputBuffer = new InputBuffer(PLATFORM_METRICS.jumpBufferFrames);
  private ladderZones: readonly Phaser.Geom.Rectangle[] = [];

  private holdLeft = false;
  private holdRight = false;
  private holdUp = false;
  private holdDown = false;
  private holdJump = false;
  private prevHoldJump = false;
  private holdGuard = false;
  private holdDeflectKey = false;
  private inputLocked = false;

  private tickCount = 0;
  private facing: 1 | -1 = 1;
  private coyoteTicks = 0;
  private dropThroughTicks = 0;
  private isClimbing = false;
  private buoyancyState: BuoyancyState = createInitialBuoyancyState();
  private isFloating = false;
  private floatRatio = 1;
  private deflectResetBuoyancy = false;
  private buoyancyVfxTickCounter = 0;

  private isDodging = false;
  private dodgeRemainingTicks = 0;
  private dodgeCooldownTicks = 0;

  private isDeflecting = false;
  private deflectRemainingTicks = 0;
  private deflectCooldownTicks = 0;
  private isGuarding = false;

  private comboState: ComboState = createComboState();
  private activeComboStep: 0 | 1 | 2 = 0;
  private activeDamageMultiplier = 1.0;
  private activePostureMultiplier = 1.0;
  private activeVeilMultiplier = 1.0;

  private isChargingHeavy = false;
  private heavyChargeFrames = 0;
  private pendingHeavyMultipliers: ChargedHeavyMultipliers | null = null;

  private isPlunging = false;
  private plungeTicks = 0;
  private plungeRecoveryTicks = 0;
  private pendingPlungeImpacts: PendingPlungeImpact[] = [];

  private ripostePending = false;
  private canRiposteInContext = false;
  private attackFrame = -1;
  private attackKind: PlayerAttackKind = 'light';
  private currentAttack: WeaponAttackData = WEAPONS[0]!.lightAttack;
  private swingSequence = 0;

  private riteCast: RiteCastProgress | null = null;
  private riteCooldownTicks = 0;
  private poiseBuffTicks = 0;
  private veilStepCritMarkTicks = 0;
  private healAnimTicks = 0;

  private hurtFlashTicks = 0;
  private hurtInvulnTicks = 0;
  private hitstunTicks = 0;
  private footstepTickCounter = 0;
  private dead = false;
  private lastAction = 'idle';
  private currentAnimKey = '';

  private pendingRitePayloads: PendingRitePayload[] = [];
  private projectiles: PlayerProjectile[] = [];
  private nextProjectileId = 1;
  private readonly hurtboxScratch = new Phaser.Geom.Rectangle(0, 0, PLAYER_BODY_W, PLAYER_BODY_H);
  private readonly attackHitboxScratch = new Phaser.Geom.Rectangle(0, 0, 0, 0);
  private destroyed = false;

  constructor(scene: Phaser.Scene, options: PlayerControllerOptions) {
    this.scene = scene;
    this.vfx = options.vfx;
    this.audio = options.audio;
    this.onDeathCallback = options.onDeath;
    this.onForbiddenRiteCallback = options.onForbiddenRiteCast;
    this.modifiers = options.modifiers ?? {};
    if (options.levelStats) {
      this.levelStats = sanitizeLevelStats(options.levelStats);
    }

    const initialClassId = options.classId ?? CLASSES[0]!.id;
    const textureKey = getPlayerTextureKey(initialClassId);
    const fallbackTex = scene.textures.exists(textureKey) ? textureKey : '__missing__';

    this.sprite = scene.physics.add.sprite(options.x, options.y, fallbackTex);
    this.sprite.setOrigin(0.5, PLAYER_ORIGIN_Y);
    this.sprite.setDepth(options.depth ?? 25);
    this.sprite.setCollideWorldBounds(true);
    this.sprite.setDragX(WALK_DRAG);
    this.sprite.setMaxVelocity(WALK_MAX_SPEED, 960);

    const body = this.getBody();
    body.setSize(PLAYER_BODY_W, PLAYER_BODY_H);
    body.setOffset(
      (PLAYER_SPRITE_SIZE - PLAYER_BODY_W) * 0.5,
      PLAYER_SPRITE_SIZE * PLAYER_ORIGIN_Y - PLAYER_BODY_H,
    );
    body.setGravityY(0);

    applyPhaser4LightingSafe(scene, this.sprite, true);

    this.switchClass(initialClassId);
    if (options.hp !== undefined && Number.isFinite(options.hp) && options.hp > 0) {
      this.hp = Math.min(this.maxHp, Math.round(options.hp));
    }
  }

  public getBody(): Phaser.Physics.Arcade.Body {
    const body = this.sprite.body;
    if (!(body instanceof Phaser.Physics.Arcade.Body)) {
      throw new Error('PlayerController Arcade.Body is not initialized');
    }
    return body;
  }

  public setInputLocked(locked: boolean): void {
    this.inputLocked = locked;
    if (locked) {
      this.holdLeft = false;
      this.holdRight = false;
      this.holdUp = false;
      this.holdDown = false;
      this.holdJump = false;
      this.prevHoldJump = false;
      this.holdGuard = false;
      this.holdDeflectKey = false;
      this.isChargingHeavy = false;
      this.heavyChargeFrames = 0;
      this.ripostePending = false;
      this.canRiposteInContext = false;
      this.inputBuffer.clear();
      if (!this.destroyed) {
        this.sprite.setAccelerationX(0);
      }
    }
  }

  public setLadderZones(zones: readonly Phaser.Geom.Rectangle[]): void {
    this.ladderZones = zones;
  }

  public isDroppingThrough(): boolean {
    return this.dropThroughTicks > 0 || this.isClimbing;
  }

  public isAlive(): boolean {
    return !this.dead;
  }

  public getClassData(): StartingClassData {
    return this.activeClass;
  }

  public getWeaponData(): WeaponData {
    return this.activeWeapon;
  }

  public getRiteData(): RiteData {
    return this.activeRite;
  }

  public getCombatModifiers(): CombatModifiers {
    return this.modifiers;
  }

  public getInterferenceState(): InterferenceState {
    return this.interference;
  }

  public getLevelStats(): PlayerLevelStats {
    return this.levelStats;
  }

  public getMightMultiplier(): number {
    return this.mightMultiplier;
  }

  public getRitePowerMultiplier(): number {
    return this.ritePowerMultiplier;
  }

  public getHp(): number {
    return this.hp;
  }

  public getMaxHp(): number {
    return this.maxHp;
  }

  public getFacing(): 1 | -1 {
    return this.facing;
  }

  public setPosition(x: number, y: number, facing?: 1 | -1): void {
    if (this.destroyed) return;
    this.sprite.setPosition(x, y);
    this.sprite.setVelocity(0, 0);
    this.sprite.setAcceleration(0, 0);
    this.exitLadder();
    this.buoyancyState = createInitialBuoyancyState();
    this.isFloating = false;
    this.floatRatio = 1;
    this.deflectResetBuoyancy = false;
    this.buoyancyVfxTickCounter = 0;
    this.getBody().setGravityY(0);
    if (facing) this.facing = facing;
  }

  public setCombatModifiers(modifiers: CombatModifiers): void {
    this.modifiers = modifiers;
    const bonusMax =
      modifiers.maxInterferenceBonus && Number.isFinite(modifiers.maxInterferenceBonus)
        ? modifiers.maxInterferenceBonus
        : 0;
    const targetMaxInt = Math.max(10, this.baseInterferenceMax + bonusMax);
    if (this.interference.max !== targetMaxInt) {
      this.interference = {
        ...this.interference,
        max: targetMaxInt,
        current: Math.min(this.interference.current, targetMaxInt),
      };
    }
  }

  /** Equips a weapon live without resetting current HP/stats. */
  public equipWeapon(weaponId: string): boolean {
    const found = WEAPONS.find((w) => w.id === weaponId);
    if (!found) return false;
    this.activeWeapon = found;
    if (this.attackFrame < 0) {
      this.currentAttack = found.lightAttack;
    }
    this.comboState = resetCombo();
    this.lastAction = `equip_weapon:${found.id}`;
    return true;
  }

  /** Equips a Rite/Miracle live without resetting cooldown state unless needed. */
  public equipRite(riteId: string): boolean {
    const found = RITES.find((r) => r.id === riteId);
    if (!found) return false;
    this.activeRite = found;
    this.lastAction = `equip_rite:${found.id}`;
    return true;
  }

  /** Applies derived level attributes (`vigor`, `endurance`, `might`, `resonance`). */
  public applyLevelStats(stats: PlayerLevelStats): void {
    const sanitized = sanitizeLevelStats(stats);
    this.levelStats = sanitized;
    const derived = computeDerivedStats(
      {
        baseHp: this.activeClass.baseHp,
        baseStamina: this.activeClass.baseStamina,
        baseMaxInterference: this.activeClass.baseMaxInterference,
      },
      sanitized,
    );

    const prevMaxHp = this.maxHp;
    this.maxHp = derived.maxHp;
    if (this.maxHp > prevMaxHp) {
      this.hp = Math.min(this.maxHp, this.hp + (this.maxHp - prevMaxHp));
    } else {
      this.hp = Math.min(this.maxHp, this.hp);
    }

    this.baseStaminaMax = derived.maxStamina;
    this.stamina = {
      ...this.stamina,
      max: derived.maxStamina,
      current: Math.min(derived.maxStamina, this.stamina.current),
    };

    this.baseInterferenceMax = derived.maxInterference;
    const bonusMax =
      this.modifiers.maxInterferenceBonus && Number.isFinite(this.modifiers.maxInterferenceBonus)
        ? this.modifiers.maxInterferenceBonus
        : 0;
    const targetMaxInt = Math.max(10, this.baseInterferenceMax + bonusMax);
    this.interference = {
      ...this.interference,
      max: targetMaxInt,
      current: Math.min(targetMaxInt, this.interference.current),
    };

    this.mightMultiplier = derived.mightMultiplier;
    this.ritePowerMultiplier = derived.ritePowerMultiplier;
  }

  public switchClass(classId: string): void {
    const chosen = CLASSES.find((c) => c.id === classId) ?? CLASSES[0]!;
    this.activeClass = chosen;
    this.activeWeapon = WEAPONS.find((w) => w.id === chosen.startingWeaponId) ?? WEAPONS[0]!;
    this.activeRite = RITES.find((r) => r.id === chosen.startingRiteId) ?? RITES[0]!;

    const texKey = getPlayerTextureKey(chosen.id);
    if (this.scene.textures.exists(texKey)) {
      this.sprite.setTexture(texKey);
      this.currentAnimKey = '';
    }

    this.baseStaminaMax = chosen.baseStamina;
    this.baseInterferenceMax = chosen.baseMaxInterference;
    this.maxHp = chosen.baseHp;
    this.hp = chosen.baseHp;
    this.stamina = createStaminaState(chosen.baseStamina, STAMINA_CONFIG);
    const bonusMax =
      this.modifiers.maxInterferenceBonus && Number.isFinite(this.modifiers.maxInterferenceBonus)
        ? this.modifiers.maxInterferenceBonus
        : 0;
    this.interference = createInterferenceState(Math.max(10, chosen.baseMaxInterference + bonusMax));

    // Re-apply accumulated level progression on top of the new class base stats
    this.applyLevelStats(this.levelStats);
    this.hp = this.maxHp;
    this.stamina = createStaminaState(this.baseStaminaMax, STAMINA_CONFIG);

    this.currentAttack = this.activeWeapon.lightAttack;
    this.attackFrame = -1;
    this.comboState = createComboState();
    this.isChargingHeavy = false;
    this.heavyChargeFrames = 0;
    this.ripostePending = false;
    this.canRiposteInContext = false;
    this.isPlunging = false;
    this.plungeRecoveryTicks = 0;
    this.riteCast = null;
    this.riteCooldownTicks = 0;
    this.poiseBuffTicks = 0;
    this.veilStepCritMarkTicks = 0;
    this.buoyancyState = createInitialBuoyancyState();
    this.isFloating = false;
    this.floatRatio = 1;
    this.deflectResetBuoyancy = false;
    this.buoyancyVfxTickCounter = 0;
    this.getBody().setGravityY(0);
    this.dead = false;
    this.lastAction = `class:${chosen.id}`;
  }

  public restAtAltar(): void {
    this.hp = this.maxHp;
    this.healCharges = MAX_HEAL_CHARGES;
    this.stamina = createStaminaState(this.baseStaminaMax, STAMINA_CONFIG);
    const bonusMax =
      this.modifiers.maxInterferenceBonus && Number.isFinite(this.modifiers.maxInterferenceBonus)
        ? this.modifiers.maxInterferenceBonus
        : 0;
    this.interference = createInterferenceState(Math.max(10, this.baseInterferenceMax + bonusMax));
    this.dead = false;
    this.hitstunTicks = 0;
    this.hurtInvulnTicks = 0;
    this.hurtFlashTicks = 0;
    this.isDodging = false;
    this.dodgeRemainingTicks = 0;
    this.dodgeCooldownTicks = 0;
    this.isDeflecting = false;
    this.deflectRemainingTicks = 0;
    this.deflectCooldownTicks = 0;
    this.isChargingHeavy = false;
    this.heavyChargeFrames = 0;
    this.ripostePending = false;
    this.canRiposteInContext = false;
    this.isPlunging = false;
    this.plungeTicks = 0;
    this.plungeRecoveryTicks = 0;
    this.riteCast = null;
    this.riteCooldownTicks = 0;
    this.attackFrame = -1;
    this.comboState = createComboState();
    this.inputBuffer.clear();
    this.buoyancyState = createInitialBuoyancyState();
    this.isFloating = false;
    this.floatRatio = 1;
    this.deflectResetBuoyancy = false;
    this.buoyancyVfxTickCounter = 0;
    this.getBody().setGravityY(0);
    this.sprite.setMaxVelocity(WALK_MAX_SPEED, 960);
    this.sprite.setDragX(WALK_DRAG);
    this.lastAction = 'rest_altar';
  }

  public queueAction(action: BufferedCombatAction): void {
    if (this.dead || this.inputLocked) return;
    this.inputBuffer.push(action, this.tickCount);
  }

  public setHeldInput(input: {
    left?: boolean;
    right?: boolean;
    up?: boolean;
    down?: boolean;
    guard?: boolean;
    jump?: boolean;
  }): void {
    if (input.left !== undefined) this.holdLeft = input.left;
    if (input.right !== undefined) this.holdRight = input.right;
    if (input.up !== undefined) this.holdUp = input.up;
    if (input.down !== undefined) this.holdDown = input.down;
    if (input.guard !== undefined) this.holdGuard = input.guard;
    if (input.jump !== undefined) this.holdJump = input.jump;
  }

  private hasFallbackPlungeClearance(body: Phaser.Physics.Arcade.Body): boolean {
    if (body.blocked.down || this.isClimbing) return false;
    const worldBottom = this.scene.physics.world.bounds.bottom;
    return worldBottom - body.bottom >= 32;
  }

  private startHeavyCharge(): void {
    if (
      this.dead ||
      this.inputLocked ||
      this.isClimbing ||
      this.isDodging ||
      this.isPlunging ||
      this.attackFrame >= 0 ||
      this.riteCast !== null ||
      this.interference.isOverloaded ||
      this.hitstunTicks > 0 ||
      this.isChargingHeavy
    ) {
      return;
    }
    const stamMult = this.modifiers.staminaCostMultiplier ?? 1.0;
    if (!canAffordStamina(this.stamina, this.activeWeapon.heavyAttack.staminaCost, stamMult)) {
      return;
    }
    this.isChargingHeavy = true;
    this.heavyChargeFrames = 0;
    this.audio?.playHeavyCharge();
    this.lastAction = 'heavy_charge';
  }

  private releaseHeavyCharge(): void {
    if (!this.isChargingHeavy) return;
    this.pendingHeavyMultipliers = computeChargedHeavyMultiplier(
      this.heavyChargeFrames,
      MAX_HEAVY_CHARGE_FRAMES,
    );
    this.isChargingHeavy = false;
    this.heavyChargeFrames = 0;
    this.inputBuffer.push('heavy_attack', this.tickCount);
  }

  /**
   * Consumes unified `InputManager` frame snapshot (`WASD`, `Space`, `Shift`,
   * `Mouse0` tap/hold, `KeyF`, `KeyC`/`Mouse1`, `Mouse2`/`KeyV`, `KeyQ`, `KeyR`).
   */
  public applyFrameInput(frame: InputFrameSnapshot, context: FrameInputContext = {}): void {
    if (this.destroyed || this.dead || this.inputLocked) return;

    this.holdLeft = frame.moveX < -0.25 || frame.held.move_left;
    this.holdRight = frame.moveX > 0.25 || frame.held.move_right;
    this.holdUp = frame.moveY < -0.35 || frame.held.move_up;
    this.holdDown = frame.moveY > 0.35 || frame.held.move_down;
    this.holdJump = frame.held.jump;
    this.holdGuard = frame.held.guard_parry;
    this.holdDeflectKey = frame.held.guard_parry;
    this.canRiposteInContext = Boolean(context.canRiposte);

    const body = this.getBody();
    const onGround = body.blocked.down;

    if (frame.justPressed.jump) {
      if (this.holdDown && onGround && !this.isClimbing) {
        this.dropThroughTicks = DROP_THROUGH_TICKS;
        this.sprite.setY(this.sprite.y + 4);
        this.lastAction = 'drop_through';
      } else {
        this.inputBuffer.push('jump', this.tickCount);
      }
    }

    const canPlunge =
      !onGround &&
      !this.isClimbing &&
      this.holdDown &&
      (context.hasPlungeClearance ?? this.hasFallbackPlungeClearance(body));

    // Mouse0 / LMB tap vs hold vs plunge
    if (frame.lmbJustPressed && canPlunge) {
      context.onConsumeLmbPlunge?.();
      this.inputBuffer.push('plunge_attack', this.tickCount);
    } else if (frame.lmbChargeStarted) {
      this.startHeavyCharge();
    } else if (frame.lmbTapReleased) {
      this.ripostePending = Boolean(context.canRiposte);
      this.inputBuffer.push('light_attack', this.tickCount);
    } else if (frame.lmbChargeReleased) {
      this.releaseHeavyCharge();
    }

    // Dedicated light key (`KeyF`) / Gamepad light
    if (frame.justPressed.light_attack) {
      if (canPlunge) {
        this.ripostePending = false;
        this.inputBuffer.push('plunge_attack', this.tickCount);
      } else {
        this.ripostePending = Boolean(context.canRiposte);
        this.inputBuffer.push('light_attack', this.tickCount);
      }
    }

    // Dedicated heavy key (`KeyC` / `Mouse1`) hold-to-charge or tap
    if (frame.justPressed.heavy_attack) {
      if (canPlunge) {
        this.inputBuffer.push('plunge_attack', this.tickCount);
      } else {
        this.startHeavyCharge();
      }
    }
    if (frame.justReleased.heavy_attack) {
      this.releaseHeavyCharge();
    }

    if (frame.justPressed.guard_parry) {
      this.inputBuffer.push('deflect', this.tickCount);
    }
    if (frame.justPressed.dodge) {
      this.inputBuffer.push('dodge', this.tickCount);
    }
    if (frame.justPressed.rite) {
      this.inputBuffer.push('rite', this.tickCount);
    }
    if (frame.justPressed.heal) {
      this.useHealFlask();
    }
  }

  public useHealFlask(): boolean {
    if (this.dead || this.healCharges <= 0 || this.hp >= this.maxHp) return false;
    this.healCharges -= 1;
    this.hp = Math.min(this.maxHp, this.hp + FLASK_HEAL_AMOUNT);
    this.healAnimTicks = 22;
    this.vfx?.triggerRiteEffect('heal', this.sprite.x, this.sprite.y - 24, this.facing);
    this.audio?.playRite('heal');
    this.lastAction = 'heal_flask';
    return true;
  }

  /**
   * Advances PlayerController by one fixed 60Hz tick.
   */
  public stepTick(timeSec: number): void {
    if (this.destroyed) return;
    this.tickCount += 1;

    if (this.dead) {
      this.sprite.setAccelerationX(0);
      this.updateSpritePresentation(timeSec);
      return;
    }

    // 1. Tick resources & timers
    this.stamina = tickStamina(this.stamina, 60);
    this.interference = tickInterferenceTimers(this.interference);
    if (!this.interference.isOverloaded && this.attackFrame < 0 && !this.riteCast) {
      const decayMult = this.modifiers.decayMultiplier ?? 1.0;
      this.interference = tickPassiveDecay(this.interference, 1 / 60, 4.5, decayMult);
    }

    if (this.attackFrame < 0 && !this.isPlunging && !this.isChargingHeavy) {
      this.comboState = tickComboWindow(this.comboState);
    }

    if (this.dropThroughTicks > 0) this.dropThroughTicks -= 1;
    if (this.dodgeCooldownTicks > 0) this.dodgeCooldownTicks -= 1;
    if (this.deflectCooldownTicks > 0) this.deflectCooldownTicks -= 1;
    if (this.riteCooldownTicks > 0) this.riteCooldownTicks -= 1;
    if (this.poiseBuffTicks > 0) this.poiseBuffTicks -= 1;
    if (this.veilStepCritMarkTicks > 0) this.veilStepCritMarkTicks -= 1;
    if (this.healAnimTicks > 0) this.healAnimTicks -= 1;
    if (this.hurtFlashTicks > 0) this.hurtFlashTicks -= 1;
    if (this.hurtInvulnTicks > 0) this.hurtInvulnTicks -= 1;
    if (this.hitstunTicks > 0) this.hitstunTicks -= 1;
    if (this.plungeRecoveryTicks > 0) this.plungeRecoveryTicks -= 1;

    if (this.deflectRemainingTicks > 0) {
      this.deflectRemainingTicks -= 1;
      if (this.deflectRemainingTicks === 0) {
        this.isDeflecting = false;
      }
    }

    if (this.isDodging) {
      this.dodgeRemainingTicks -= 1;
      if (this.dodgeRemainingTicks <= 0) {
        this.endDodge();
      }
    }

    const body = this.getBody();
    const onGround = body.blocked.down;
    if (onGround) {
      this.coyoteTicks = PLATFORM_METRICS.coyoteFrames;
    } else if (this.coyoteTicks > 0) {
      this.coyoteTicks -= 1;
    }

    // Handle active Plunge Attack descent & ground impact
    if (this.isPlunging) {
      this.plungeTicks += 1;
      this.sprite.setMaxVelocity(WALK_MAX_SPEED, 960);
      this.sprite.setAccelerationX(0);
      this.sprite.setVelocityX(0);
      this.sprite.setVelocityY(PLUNGE_VELOCITY_Y);
      if (onGround) {
        this.finishPlungeImpact(body);
      } else if (this.plungeTicks >= PLUNGE_MAX_TICKS) {
        this.isPlunging = false;
        this.plungeTicks = 0;
        this.lastAction = 'plunge_timeout';
      }
    }

    // Advance Heavy Charge counter while held
    if (this.isChargingHeavy) {
      if (this.interference.isOverloaded || this.hitstunTicks > 0 || this.isClimbing || this.isDodging) {
        this.isChargingHeavy = false;
        this.heavyChargeFrames = 0;
      } else {
        this.heavyChargeFrames = Math.min(MAX_HEAVY_CHARGE_FRAMES, this.heavyChargeFrames + 1);
      }
    }

    // Variable jump height cut when jump key released while ascending
    if (!this.holdJump && this.prevHoldJump && body.velocity.y < -220 && !this.isClimbing && !this.isPlunging) {
      this.sprite.setVelocityY(body.velocity.y * 0.52);
    }
    this.prevHoldJump = this.holdJump;

    // 2. Ladder climbing state
    this.stepLadderMovement(body);

    // 2.5 Buoyancy physics (apex hang + orbital glide)
    const buoyancyResult = computeBuoyancyStep(
      this.buoyancyState,
      {
        vy: body.velocity.y,
        onGround,
        isClimbing: this.isClimbing,
        holdJump: this.holdJump,
        isPlunging: this.isPlunging,
        isDodging: this.isDodging,
        isHitstun: this.hitstunTicks > 0,
        deflectTriggered: this.deflectResetBuoyancy,
      },
      1000 / 60,
    );
    this.deflectResetBuoyancy = false;
    this.buoyancyState = buoyancyResult.nextState;
    this.isFloating = buoyancyResult.isFloating;
    this.floatRatio = buoyancyResult.floatRatio;

    if (!this.isClimbing) {
      const worldGravityY = this.scene.physics.world.gravity.y;
      body.setGravityY((buoyancyResult.gravityScale - 1) * worldGravityY);
      if (
        buoyancyResult.maxFallSpeedPxPerSec !== null &&
        body.velocity.y > buoyancyResult.maxFallSpeedPxPerSec
      ) {
        this.sprite.setVelocityY(buoyancyResult.maxFallSpeedPxPerSec);
      }
    } else {
      body.setGravityY(0);
    }

    if (this.isFloating) {
      this.buoyancyVfxTickCounter += 1;
      if (this.buoyancyVfxTickCounter % 3 === 1) {
        this.vfx?.triggerBuoyancyGlide(
          this.sprite.x,
          body.bottom,
          this.facing,
          this.floatRatio,
          {
            textureKey: this.sprite.texture.key,
            frame: this.sprite.frame?.name,
            spawnAfterimage: this.buoyancyVfxTickCounter % 6 === 1,
          },
        );
      }
    } else {
      this.buoyancyVfxTickCounter = 0;
      if (
        buoyancyResult.isApexHang &&
        !onGround &&
        !this.isClimbing &&
        !this.isPlunging &&
        this.tickCount % 6 === 0
      ) {
        this.vfx?.triggerBuoyancyMotes(
          this.sprite.x,
          body.bottom - 6,
          1,
          18,
          this.facing,
        );
      }
    }

    // 3. Hold-Guard state
    const canDefend =
      !this.isDodging &&
      !this.isClimbing &&
      !this.isPlunging &&
      !this.isChargingHeavy &&
      !this.interference.isOverloaded &&
      this.hitstunTicks === 0 &&
      this.attackFrame < 0 &&
      !this.riteCast;
    this.isGuarding = canDefend && !this.isDeflecting && (this.holdGuard || this.holdDeflectKey);

    // 4. Horizontal movement kinematics
    if (!this.isDodging && !this.isClimbing && !this.isPlunging) {
      this.sprite.setMaxVelocity(
        WALK_MAX_SPEED * buoyancyResult.airControlMultiplier,
        buoyancyResult.maxFallSpeedPxPerSec ?? 960,
      );
      const canMove =
        !this.interference.isOverloaded &&
        this.hitstunTicks === 0 &&
        this.plungeRecoveryTicks === 0 &&
        !this.riteCast;
      const accelScale = this.isChargingHeavy
        ? CHARGE_SPEED_SCALE
        : this.isGuarding
          ? GUARD_SPEED_SCALE
          : this.attackFrame >= 0
            ? 0.25
            : 1.0;
      const effectiveAccel = WALK_ACCEL * accelScale * buoyancyResult.airControlMultiplier;

      if (canMove && this.holdLeft) {
        this.sprite.setAccelerationX(-effectiveAccel);
        if (this.attackFrame < 0 && !this.isChargingHeavy) this.facing = -1;
      } else if (canMove && this.holdRight) {
        this.sprite.setAccelerationX(effectiveAccel);
        if (this.attackFrame < 0 && !this.isChargingHeavy) this.facing = 1;
      } else {
        this.sprite.setAccelerationX(0);
      }
    }

    // Subtle footstep audio cadence on ground sprint
    if (onGround && !this.isDodging && !this.isClimbing && Math.abs(body.velocity.x) > 150) {
      this.footstepTickCounter += 1;
      if (this.footstepTickCounter >= 18) {
        this.footstepTickCounter = 0;
        this.audio?.playFootstep('stone');
      }
    } else {
      this.footstepTickCounter = 12;
    }

    // 5. Consume buffered combat / movement actions
    this.stepActionBuffer();

    // 6. Advance active melee attack, rite cast, and moving projectiles
    this.stepAttackTimeline();
    this.stepRiteCast();
    this.stepProjectiles();

    // 7. Render animated sprite & projectiles
    this.updateSpritePresentation(timeSec);
  }

  private finishPlungeImpact(body: Phaser.Physics.Arcade.Body): void {
    this.isPlunging = false;
    this.plungeTicks = 0;
    this.plungeRecoveryTicks = PLUNGE_RECOVERY_TICKS;
    this.swingSequence += 1;
    this.attackKind = 'plunge';
    this.comboState = resetCombo();

    const impactX = this.sprite.x;
    const impactY = body.bottom;
    this.pendingPlungeImpacts.push({
      swingId: this.swingSequence,
      x: impactX,
      y: impactY,
      radiusPx: PLUNGE_SPEC.aoeRadiusPx,
      spec: this.activeWeapon.heavyAttack,
      facing: this.facing,
      appliesVeilBonus: true,
      critMarkBonus: this.veilStepCritMarkTicks > 0,
      damageMultiplier: PLUNGE_SPEC.dmgMult * this.mightMultiplier,
      postureMultiplier: PLUNGE_SPEC.postureMult,
      veilMultiplier: PLUNGE_SPEC.veilMult,
    });

    this.vfx?.triggerPlungeShockwave(impactX, impactY, PLUNGE_SPEC.aoeRadiusPx);
    this.audio?.playPlungeImpact();
    this.lastAction = 'plunge_impact';
  }

  private stepLadderMovement(body: Phaser.Physics.Arcade.Body): void {
    if (this.isPlunging) return;
    const overlappingLadder = this.findOverlappingLadder();
    if (!overlappingLadder) {
      if (this.isClimbing) this.exitLadder();
      return;
    }

    if (
      !this.isClimbing &&
      !this.isDodging &&
      !this.isChargingHeavy &&
      this.attackFrame < 0 &&
      !this.riteCast &&
      (this.holdUp || this.holdDown)
    ) {
      if (this.holdDown && body.blocked.down) {
        if (overlappingLadder.bottom > body.bottom + 8) {
          this.enterLadder(overlappingLadder);
        }
      } else {
        this.enterLadder(overlappingLadder);
      }
    }

    if (!this.isClimbing) return;

    this.sprite.setAcceleration(0, 0);
    if (this.holdUp) {
      this.sprite.setVelocityY(-LADDER_CLIMB_SPEED);
    } else if (this.holdDown) {
      this.sprite.setVelocityY(LADDER_CLIMB_SPEED);
      if (body.blocked.down && body.bottom >= overlappingLadder.bottom - 6) {
        this.exitLadder();
        return;
      }
    } else {
      this.sprite.setVelocityY(0);
    }

    const horiz = this.holdLeft ? -70 : this.holdRight ? 70 : 0;
    this.sprite.setVelocityX(horiz);
    if (this.holdLeft) this.facing = -1;
    else if (this.holdRight) this.facing = 1;
  }

  private findOverlappingLadder(): Phaser.Geom.Rectangle | null {
    const hurtbox = this.getHurtbox();
    for (const ladder of this.ladderZones) {
      if (Phaser.Geom.Intersects.RectangleToRectangle(hurtbox, ladder)) {
        return ladder;
      }
    }
    return null;
  }

  private enterLadder(ladder: Phaser.Geom.Rectangle): void {
    this.isClimbing = true;
    this.buoyancyState = createInitialBuoyancyState();
    this.isFloating = false;
    this.floatRatio = 1;
    const body = this.getBody();
    body.setAllowGravity(false);
    body.setGravityY(0);
    this.sprite.setVelocity(0, 0);
    this.sprite.setAcceleration(0, 0);
    this.sprite.setX(Phaser.Math.Linear(this.sprite.x, ladder.centerX, 0.35));
    this.lastAction = 'climb';
  }

  private exitLadder(): void {
    if (!this.isClimbing) return;
    this.isClimbing = false;
    this.getBody().setAllowGravity(true);
  }

  private endDodge(): void {
    this.isDodging = false;
    this.dodgeRemainingTicks = 0;
    this.sprite.setMaxVelocity(WALK_MAX_SPEED, 960);
    this.sprite.setDragX(WALK_DRAG);
  }

  private stepActionBuffer(): void {
    if (this.ripostePending && !this.inputBuffer.peekActions(this.tickCount).includes('light_attack')) {
      this.ripostePending = false;
    }

    if (
      this.interference.isOverloaded ||
      this.hitstunTicks > 0 ||
      this.riteCast !== null ||
      this.isPlunging ||
      this.plungeRecoveryTicks > 0 ||
      this.isChargingHeavy
    ) {
      return;
    }

    const canAct = this.attackFrame < 0 && !this.isDodging;
    const stamMult = this.modifiers.staminaCostMultiplier ?? 1.0;

    const action = this.inputBuffer.consume(this.tickCount, (act) => {
      if (act === 'jump') return !this.isDodging && (this.coyoteTicks > 0 || this.isClimbing);
      if (act === 'dodge') {
        return (
          canAct &&
          !this.isClimbing &&
          this.dodgeCooldownTicks === 0 &&
          canAffordStamina(this.stamina, STAMINA_CONFIG.dodgeCost, stamMult)
        );
      }
      if (act === 'deflect') return canAct && !this.isClimbing && this.deflectCooldownTicks === 0;
      if (act === 'rite') return canAct && !this.isClimbing && this.riteCooldownTicks === 0;
      if (act === 'plunge_attack') {
        return canAct && !this.isClimbing && !this.getBody().blocked.down;
      }
      if (act === 'light_attack') {
        if (this.ripostePending && this.canRiposteInContext) return canAct && !this.isClimbing;
        const spec =
          this.interference.guardCounterWindowFrames > 0
            ? this.activeWeapon.guardCounter
            : this.activeWeapon.lightAttack;
        return canAct && !this.isClimbing && canAffordStamina(this.stamina, spec.staminaCost, stamMult);
      }
      if (act === 'heavy_attack') {
        return (
          canAct &&
          !this.isClimbing &&
          canAffordStamina(this.stamina, this.activeWeapon.heavyAttack.staminaCost, stamMult)
        );
      }
      return false;
    });

    if (!action) return;

    if (action === 'jump') {
      if (this.isClimbing) this.exitLadder();
      this.sprite.setVelocityY(PLATFORM_METRICS.jumpVelocityPxPerSec);
      this.coyoteTicks = 0;
      this.lastAction = 'jump';
    } else if (action === 'dodge') {
      this.ripostePending = false;
      const spent = spendStamina(this.stamina, STAMINA_CONFIG.dodgeCost, { costMultiplier: stamMult });
      if (spent.ok) {
        this.stamina = spent.next;
        const iFrameBonus = Math.max(0, Math.floor(this.modifiers.dodgeIFrameBonus ?? 0));
        this.isDodging = true;
        this.dodgeRemainingTicks = DODGE_BASE_INVULN_TICKS + iFrameBonus;
        this.dodgeCooldownTicks = DODGE_COOLDOWN_TICKS;
        this.sprite.setMaxVelocity(DODGE_MAX_SPEED, 960);
        this.sprite.setDragX(0);
        this.sprite.setAccelerationX(0);
        this.sprite.setVelocityX(this.facing * DODGE_SPEED);
        this.vfx?.triggerDodgeAfterimage?.(
          this.sprite.x,
          this.sprite.y,
          this.sprite.texture.key,
          this.sprite.frame?.name,
          this.facing,
        );
        this.audio?.playDodge();
        this.lastAction = 'dodge';
      }
    } else if (action === 'deflect') {
      const bonusFrames = Math.max(0, Math.floor(this.modifiers.deflectWindowBonusFrames ?? 0));
      this.isDeflecting = true;
      this.deflectRemainingTicks = DEFLECT_BASE_ACTIVE_TICKS + bonusFrames;
      this.deflectCooldownTicks = DEFLECT_COOLDOWN_TICKS;
      this.lastAction = 'deflect_stance';
    } else if (action === 'rite') {
      const costDelta = this.modifiers.riteCostDelta ?? this.modifiers.signalArtCostDelta ?? 0;
      const effectiveCost = Math.max(0, this.activeRite.interferenceCost + costDelta);
      const pureHealAtFull =
        this.activeRite.kind === 'heal' &&
        this.activeRite.hpDamage === 0 &&
        this.activeRite.veilDamage === 0 &&
        this.hp >= this.maxHp;

      if (!pureHealAtFull && this.interference.current >= effectiveCost) {
        this.riteCast = { rite: this.activeRite, elapsedFrames: 0, executed: false };
        this.sprite.setAccelerationX(0);
        this.lastAction = `rite_cast:${this.activeRite.id}`;
      } else {
        this.lastAction = pureHealAtFull ? 'rite_blocked_full_hp' : 'rite_no_interference';
      }
    } else if (action === 'plunge_attack') {
      this.isPlunging = true;
      this.plungeTicks = 0;
      this.attackKind = 'plunge';
      this.comboState = resetCombo();
      this.sprite.setMaxVelocity(WALK_MAX_SPEED, 960);
      this.sprite.setVelocity(0, PLUNGE_VELOCITY_Y);
      this.audio?.playSlash('heavy');
      this.lastAction = 'attack:plunge';
    } else if (action === 'light_attack' || action === 'heavy_attack') {
      const body = this.getBody();
      const canExecuteRiposte = action === 'light_attack' && this.ripostePending && this.canRiposteInContext;
      this.ripostePending = false;
      if (canExecuteRiposte) {
        this.attackKind = 'riposte';
        this.currentAttack = {
          ...this.activeWeapon.heavyAttack,
          startupFrames: 4,
          activeFrames: 8,
          recoveryFrames: 16,
          staminaCost: 0,
        };
        this.activeDamageMultiplier = this.mightMultiplier;
        this.activePostureMultiplier = 1.0;
        this.activeVeilMultiplier = 1.0;
        this.comboState = resetCombo();
        this.attackFrame = 0;
        this.swingSequence += 1;
        this.audio?.playSlash('heavy');
        this.vfx?.triggerSlashArc(
          this.sprite.x + this.facing * 26,
          body.center.y - 4,
          this.facing,
          'riposte',
        );
        this.lastAction = 'attack:riposte';
        return;
      }

      if (action === 'light_attack' && this.interference.guardCounterWindowFrames > 0) {
        this.attackKind = 'guard_counter';
        this.currentAttack = this.activeWeapon.guardCounter;
        this.interference = consumeGuardCounterWindow(this.interference);
        this.activeDamageMultiplier = this.mightMultiplier;
        this.activePostureMultiplier = 1.0;
        this.activeVeilMultiplier = 1.0;
        this.comboState = resetCombo();
      } else if (action === 'heavy_attack') {
        this.attackKind = 'heavy';
        this.currentAttack = this.activeWeapon.heavyAttack;
        const chargeMult = this.pendingHeavyMultipliers;
        this.activeDamageMultiplier = (chargeMult?.damageMultiplier ?? 1.0) * this.mightMultiplier;
        this.activePostureMultiplier = chargeMult?.postureMultiplier ?? 1.0;
        this.activeVeilMultiplier = chargeMult?.veilMultiplier ?? 1.0;
        this.pendingHeavyMultipliers = null;
        this.comboState = resetCombo();
      } else {
        this.attackKind = 'light';
        this.currentAttack = this.activeWeapon.lightAttack;
        const advanced = advanceCombo(this.comboState);
        this.activeComboStep = advanced.currentStep;
        this.activeDamageMultiplier = advanced.multipliers.damageMultiplier * this.mightMultiplier;
        this.activePostureMultiplier = advanced.multipliers.postureMultiplier;
        this.activeVeilMultiplier = advanced.multipliers.veilMultiplier;
        this.comboState = advanced.next;
      }

      const spent = spendStamina(this.stamina, this.currentAttack.staminaCost, { costMultiplier: stamMult });
      if (spent.ok) {
        this.stamina = spent.next;
        this.attackFrame = 0;
        this.swingSequence += 1;
        if (this.attackKind === 'light') {
          this.audio?.playComboSlash((this.activeComboStep + 1) as 1 | 2 | 3, 'light');
        } else {
          this.audio?.playSlash('heavy');
        }
        this.vfx?.triggerSlashArc(
          this.sprite.x + this.facing * 26,
          body.center.y - 4,
          this.facing,
          this.attackKind,
        );
        this.lastAction =
          this.attackKind === 'light'
            ? `attack:light${this.activeComboStep + 1}`
            : `attack:${this.attackKind}`;
      }
    }
  }

  private stepAttackTimeline(): void {
    if (this.attackFrame < 0) return;
    this.attackFrame += 1;
    if (this.attackFrame >= getTotalAttackFrames(this.currentAttack)) {
      this.attackFrame = -1;
    }
  }

  private stepRiteCast(): void {
    if (!this.riteCast) return;
    this.riteCast.elapsedFrames += 1;

    if (!this.riteCast.executed && this.riteCast.elapsedFrames >= this.riteCast.rite.castFrames) {
      this.riteCast.executed = true;
      this.executeRite(this.riteCast.rite);
    }

    if (this.riteCast.elapsedFrames >= this.riteCast.rite.castFrames + this.riteCast.rite.recoveryFrames) {
      this.riteCast = null;
    }
  }

  private executeRite(rite: RiteData): void {
    const costDelta = this.modifiers.riteCostDelta ?? this.modifiers.signalArtCostDelta ?? 0;
    const effectiveCost = Math.max(0, rite.interferenceCost + costDelta);
    const spent = spendInterference(this.interference, effectiveCost);
    if (!spent.ok) return;

    this.interference = spent.next;
    this.riteCooldownTicks = rite.cooldownFrames;

    if (rite.healHp > 0) {
      this.hp = Math.min(this.maxHp, this.hp + Math.round(rite.healHp * this.ritePowerMultiplier));
    }
    if (rite.poiseFrames > 0) {
      this.poiseBuffTicks = Math.max(this.poiseBuffTicks, rite.poiseFrames);
    }
    if (rite.category === 'forbidden_rite') {
      this.onForbiddenRiteCallback?.(6);
    }

    this.audio?.playRite(rite.kind);

    const originX = this.sprite.x;
    const originY = this.getBody().center.y;

    if (rite.kind === 'heal') {
      this.vfx?.triggerRiteEffect('heal', originX, originY, this.facing);
      this.lastAction = `rite_exec:${rite.id}`;
      return;
    }

    if (rite.kind === 'projectile') {
      const boltTex = VFX_SHEET_ASSETS.projectileBolt.key;
      const boltAnim = VFX_SHEET_ASSETS.projectileBolt.animKey;
      let boltSprite: Phaser.GameObjects.Sprite | null = null;
      if (this.scene.textures.exists(boltTex)) {
        boltSprite = this.scene.add
          .sprite(originX + this.facing * 22, originY - 6, boltTex)
          .setDepth(29)
          .setFlipX(this.facing === -1);
        if (this.scene.anims.exists(boltAnim)) {
          boltSprite.play(boltAnim);
        }
      }
      this.projectiles.push({
        id: this.nextProjectileId++,
        rite,
        x: originX + this.facing * 22,
        y: originY - 6,
        vx: this.facing * PROJECTILE_SPEED_PX_PER_TICK,
        remainingDistance: rite.rangePx,
        facing: this.facing,
        active: true,
        sprite: boltSprite,
      });
      this.vfx?.triggerRiteEffect(
        rite.id === 'rite_prism_volley' ? 'rite_prism_volley' : 'projectile',
        originX,
        originY - 6,
        this.facing,
        { rangePx: rite.rangePx },
      );
      this.lastAction = `rite_fired:${rite.id}`;
      return;
    }

    if (rite.kind === 'blink_slash') {
      const bounds = this.scene.physics.world.bounds;
      const destX = Phaser.Math.Clamp(originX + this.facing * rite.rangePx, bounds.x + 24, bounds.right - 24);
      this.sprite.setX(destX);
      this.veilStepCritMarkTicks = 90;

      const minX = Math.min(originX, destX) - 20;
      const width = Math.abs(destX - originX) + 40;
      this.pendingRitePayloads.push({
        rite,
        originX,
        originY,
        targetCenterX: destX,
        targetCenterY: originY,
        facing: this.facing,
        aoeRadiusPx: Math.max(48, rite.aoeRadiusPx),
        rangePx: rite.rangePx,
        blinkPathRect: new Phaser.Geom.Rectangle(minX, originY - 34, width, 64),
      });
      this.vfx?.triggerRiteEffect('blink_slash', destX, originY, this.facing, {
        originX,
        originY,
        rangePx: rite.rangePx,
      });
      this.lastAction = `rite_exec:${rite.id}`;
      return;
    }

    const targetCenterX = rite.kind === 'aoe_shatter' ? originX + this.facing * 56 : originX;
    this.pendingRitePayloads.push({
      rite,
      originX,
      originY,
      targetCenterX,
      targetCenterY: originY,
      facing: this.facing,
      aoeRadiusPx: Math.max(64, rite.aoeRadiusPx),
      rangePx: Math.max(rite.rangePx, rite.aoeRadiusPx),
    });
    const visualKey =
      rite.id === 'rite_cistern_ward' ||
      rite.id === 'rite_sunburst_cleave' ||
      rite.id === 'rite_abyssal_choir'
        ? rite.id
        : rite.kind;
    this.vfx?.triggerRiteEffect(visualKey, targetCenterX, originY, this.facing, {
      aoeRadiusPx: rite.aoeRadiusPx,
      rangePx: rite.rangePx,
    });
    this.lastAction = `rite_exec:${rite.id}`;
  }

  private stepProjectiles(): void {
    const bounds = this.scene.physics.world.bounds;
    for (let i = this.projectiles.length - 1; i >= 0; i -= 1) {
      const p = this.projectiles[i]!;
      if (!p.active) {
        p.sprite?.destroy();
        this.projectiles.splice(i, 1);
        continue;
      }
      p.x += p.vx;
      p.remainingDistance -= Math.abs(p.vx);
      p.sprite?.setPosition(p.x, p.y);
      if (p.remainingDistance <= 0 || p.x < bounds.x - 16 || p.x > bounds.right + 16) {
        p.active = false;
        p.sprite?.destroy();
        this.projectiles.splice(i, 1);
      }
    }
  }

  public getHurtbox(): Phaser.Geom.Rectangle {
    const body = this.getBody();
    this.hurtboxScratch.setTo(body.x, body.y, body.width, body.height);
    return this.hurtboxScratch;
  }

  public getActiveMeleeAttack(): ActiveMeleeHitbox | null {
    if (this.dead || this.attackFrame < 0) return null;
    const evalFrame = Math.max(0, this.attackFrame - 1);
    if (!isHitboxActive(this.currentAttack, evalFrame)) return null;

    const body = this.getBody();
    const reach = this.activeWeapon.reachPx;
    const w =
      this.attackKind === 'heavy' || this.attackKind === 'riposte'
        ? Math.round(reach * 1.18)
        : reach;
    const px = this.sprite.x + this.facing * Math.round(w * 0.58);
    this.attackHitboxScratch.setTo(px - w / 2, body.center.y - 30, w, 54);

    const appliesVeilBonus =
      this.attackKind !== 'light' ||
      (this.activeClass.veilBreakAppliesTo !== undefined &&
        this.activeClass.veilBreakAppliesTo.includes('light'));

    return {
      swingId: this.swingSequence,
      kind: this.attackKind,
      spec: this.currentAttack,
      rect: this.attackHitboxScratch,
      facing: this.facing,
      appliesVeilBonus,
      critMarkBonus: this.veilStepCritMarkTicks > 0,
      damageMultiplier: this.activeDamageMultiplier,
      postureMultiplier: this.activePostureMultiplier,
      veilMultiplier: this.activeVeilMultiplier,
    };
  }

  public consumePendingPlungeImpacts(): PendingPlungeImpact[] {
    if (this.pendingPlungeImpacts.length === 0) return [];
    const out = this.pendingPlungeImpacts;
    this.pendingPlungeImpacts = [];
    return out;
  }

  public consumePendingRitePayloads(): PendingRitePayload[] {
    if (this.pendingRitePayloads.length === 0) return [];
    const out = this.pendingRitePayloads;
    this.pendingRitePayloads = [];
    return out;
  }

  public getActiveProjectiles(): readonly PlayerProjectile[] {
    return this.projectiles;
  }

  public applyHitOutcomeFromResolver(nextHp: number, nextInterference: InterferenceState): void {
    this.hp = Math.max(1, Math.min(this.maxHp, Math.round(nextHp)));
    this.interference = nextInterference;
  }

  public takeDamage(params: {
    readonly rawDamage: number;
    readonly damageKind: IncomingDamageKind;
    readonly parryable: boolean;
    readonly sourceX: number;
    readonly enemyVeil?: VeilState;
  }): EnemyHitResult {
    const riposteInvuln = this.attackKind === 'riposte' && this.attackFrame >= 0;
    const invulnerable =
      this.dead ||
      this.isDodging ||
      riposteInvuln ||
      (this.hurtInvulnTicks > 0 && params.damageKind === 'physical');

    const res = resolveEnemyHit({
      rawDamage: params.rawDamage,
      damageKind: params.damageKind,
      parryable: params.parryable,
      playerHp: this.hp,
      playerMaxHp: this.maxHp,
      playerRadiationResist: this.activeClass.radiationResist,
      isInvulnerable: invulnerable,
      isDeflecting: this.isDeflecting,
      isGuarding: this.isGuarding,
      playerInterference: this.interference,
      playerStamina: this.stamina,
      enemyVeil: params.enemyVeil,
      classVeilBreakMultiplier: this.activeClass.veilBreakMultiplier,
      modifiers: this.modifiers,
    });

    this.hp = res.nextPlayerHp;
    this.interference = res.nextPlayerInterference;
    this.stamina = res.nextPlayerStamina;

    const centerY = this.getBody().center.y;
    if (res.outcome === 'deflected') {
      this.deflectResetBuoyancy = true;
      this.audio?.playDeflect();
      this.vfx?.triggerDeflectSparks(this.sprite.x + this.facing * 18, centerY - 6, this.facing);
      this.lastAction = 'deflect_success';
    } else if (res.outcome === 'guarded' || res.outcome === 'guard_broken') {
      this.audio?.playGuardBlock();
      const knockDir = this.sprite.x >= params.sourceX ? 1 : -1;
      this.sprite.setVelocityX(knockDir * (res.outcome === 'guard_broken' ? 240 : 120));
      if (res.outcome === 'guard_broken') {
        this.hitstunTicks = 24;
        this.ripostePending = false;
      }
      this.lastAction = res.outcome;
    } else if (res.outcome === 'hit') {
      this.ripostePending = false;
      this.audio?.playHit(false);
      this.vfx?.triggerHitFlash(this.sprite.x, centerY - 8, false, this.facing);
      this.hurtFlashTicks = 10;
      if (params.damageKind === 'physical') {
        this.hurtInvulnTicks = HURT_INVULN_TICKS;
      }
      if (this.poiseBuffTicks === 0 && params.damageKind === 'physical') {
        const knockDir = this.sprite.x >= params.sourceX ? 1 : -1;
        this.sprite.setVelocity(knockDir * 220, -160);
        this.hitstunTicks = HITSTUN_TICKS;
        this.attackFrame = -1;
        this.riteCast = null;
        this.isChargingHeavy = false;
        this.heavyChargeFrames = 0;
        this.isPlunging = false;
      }
      this.lastAction = `hurt:${params.damageKind}`;
    }

    if (res.playerDied && !this.dead) {
      this.dead = true;
      this.ripostePending = false;
      this.sprite.setVelocity(0, 0);
      this.sprite.setAcceleration(0, 0);
      this.lastAction = 'dead';
      this.onDeathCallback?.();
    }

    return res;
  }

  private resolveDesiredAnim(): string {
    if (this.dead) return 'death';
    if (this.hurtFlashTicks > 0) return 'hurt';
    if (this.isPlunging || this.plungeRecoveryTicks > 0) return 'plunge';
    if (this.isChargingHeavy) return 'heavy_charge';
    if (this.attackFrame >= 0) {
      if (this.attackKind === 'riposte') return 'riposte';
      if (this.attackKind === 'heavy') return 'heavy_release';
      if (this.attackKind === 'guard_counter') return 'guard_counter';
      if (this.activeComboStep === 2) return 'light3';
      if (this.activeComboStep === 1) return 'light2';
      return 'light1';
    }
    if (this.riteCast !== null) return 'rite';
    if (this.healAnimTicks > 0) return 'heal';
    if (this.isDodging) return 'dodge';
    if (this.isDeflecting) return 'parry';
    if (this.isGuarding) return 'guard';
    if (this.isClimbing) return 'climb';

    const body = this.getBody();
    if (!body.blocked.down) {
      return body.velocity.y < 0 ? 'jump' : 'fall';
    }
    if (Math.abs(body.velocity.x) > 18) return 'run';
    return 'idle';
  }

  private updateSpritePresentation(timeSec: number): void {
    this.sprite.setFlipX(this.facing === -1);

    if (this.hurtFlashTicks > 0) {
      this.sprite.setTint(0xff9aa6);
    } else if (this.isChargingHeavy) {
      const pulse = 0.5 + 0.5 * Math.sin(timeSec * 16);
      this.sprite.setTint(pulse > 0.5 ? 0xffebad : 0xe0c068);
    } else if (this.poiseBuffTicks > 0) {
      this.sprite.setTint(0xf5d482);
    } else if (this.isDeflecting) {
      this.sprite.setTint(0x9beeff);
    } else {
      this.sprite.clearTint();
    }

    const animName = this.resolveDesiredAnim();
    const animKey = getPlayerAnimKey(this.activeClass.id, animName);
    if (this.currentAnimKey !== animKey) {
      if (this.scene.anims.exists(animKey)) {
        this.sprite.play(animKey, true);
        this.currentAnimKey = animKey;
      } else {
        const fallback = getPlayerAnimKey(this.activeClass.id, 'idle');
        if (this.scene.anims.exists(fallback)) {
          this.sprite.play(fallback, true);
          this.currentAnimKey = fallback;
        }
      }
    }
  }

  public getSnapshot(): PlayerSnapshot {
    const body = this.getBody();
    const costDelta = this.modifiers.riteCostDelta ?? this.modifiers.signalArtCostDelta ?? 0;
    return {
      classId: this.activeClass.id,
      classNameKo: this.activeClass.nameKo,
      classNameEn: this.activeClass.nameEn,
      weaponId: this.activeWeapon.id,
      weaponMythName: this.activeWeapon.mythName,
      weaponTechName: this.activeWeapon.techName,
      riteId: this.activeRite.id,
      riteKind: this.activeRite.kind,
      riteMythName: this.activeRite.mythName,
      riteTechName: this.activeRite.techName,
      riteCost: Math.max(0, this.activeRite.interferenceCost + costDelta),
      riteCooldownFrames: this.riteCooldownTicks,
      riteMaxCooldownFrames: this.activeRite.cooldownFrames,
      x: Math.round(this.sprite.x),
      y: Math.round(this.sprite.y),
      vx: Math.round(body.velocity.x),
      vy: Math.round(body.velocity.y),
      facing: this.facing,
      hp: this.hp,
      maxHp: this.maxHp,
      stamina: Math.round(this.stamina.current),
      maxStamina: this.stamina.max,
      interference: Math.round(this.interference.current),
      maxInterference: this.interference.max,
      healCharges: this.healCharges,
      maxHealCharges: MAX_HEAL_CHARGES,
      isDodging: this.isDodging,
      isDeflecting: this.isDeflecting,
      isGuarding: this.isGuarding,
      isClimbing: this.isClimbing,
      isOverloaded: this.interference.isOverloaded,
      isDead: this.dead,
      poiseBuffTicks: this.poiseBuffTicks,
      guardCounterFrames: this.interference.guardCounterWindowFrames,
      radiationResist: this.activeClass.radiationResist,
      comboStep: this.comboState.step,
      lastAttackKind: this.attackKind,
      isChargingHeavy: this.isChargingHeavy,
      heavyChargeRatio: this.isChargingHeavy
        ? Math.min(1, this.heavyChargeFrames / MAX_HEAVY_CHARGE_FRAMES)
        : 0,
      isPlunging: this.isPlunging,
      isFloating: this.isFloating,
      floatRatio: Number(this.floatRatio.toFixed(3)),
      lastAction: this.lastAction,
    };
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.pendingRitePayloads = [];
    this.pendingPlungeImpacts = [];
    for (const p of this.projectiles) {
      p.sprite?.destroy();
    }
    this.projectiles = [];
    this.sprite.destroy();
  }
}
