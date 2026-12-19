import Phaser from 'phaser';
import {
  getAttackPhase,
  getTotalAttackFrames,
  isHitboxActive,
  type AttackWindow,
} from '../../domain/combat/AttackTimeline';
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
  drawGothicCharacterRig,
  type GothicVfxManager,
  type RigAttackPhase,
} from '../vfx/GothicVfx';
import { type GothicAudioEngine } from '../../infrastructure/audio/GothicAudioEngine';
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
  readonly depth?: number;
  readonly onDeath?: () => void;
  readonly onForbiddenRiteCast?: (skyHeatDelta: number) => void;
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
const WALK_MAX_SPEED = 265;
const WALK_ACCEL = 2050;
const WALK_DRAG = 1500;
const GUARD_SPEED_SCALE = 0.45;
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
const PROJECTILE_SPEED_PX_PER_TICK = 13; // 780 px/s @ 60Hz

export class PlayerController {
  public readonly sprite: Phaser.Physics.Arcade.Sprite;
  private readonly scene: Phaser.Scene;
  private readonly rigGraphics: Phaser.GameObjects.Graphics;
  private readonly projectileGraphics: Phaser.GameObjects.Graphics;
  private readonly vfx?: GothicVfxManager;
  private readonly audio?: GothicAudioEngine;
  private readonly onDeathCallback?: () => void;
  private readonly onForbiddenRiteCallback?: (skyHeatDelta: number) => void;

  private activeClass: StartingClassData = CLASSES[0]!;
  private activeWeapon: WeaponData = WEAPONS[0]!;
  private activeRite: RiteData = RITES[0]!;
  private modifiers: CombatModifiers = {};

  private hp = CLASSES[0]!.baseHp;
  private maxHp = CLASSES[0]!.baseHp;
  private healCharges = MAX_HEAL_CHARGES;
  private stamina: StaminaState = createStaminaState(CLASSES[0]!.baseStamina, STAMINA_CONFIG);
  private interference: InterferenceState = createInterferenceState(CLASSES[0]!.baseMaxInterference);

  private readonly inputBuffer = new InputBuffer(PLATFORM_METRICS.jumpBufferFrames);
  private ladderZones: readonly Phaser.Geom.Rectangle[] = [];

  // Keyboard bindings (optional, attached via bindKeyboard)
  private cursors?: Phaser.Types.Input.Keyboard.CursorKeys;
  private keyA?: Phaser.Input.Keyboard.Key;
  private keyD?: Phaser.Input.Keyboard.Key;
  private keyW?: Phaser.Input.Keyboard.Key;
  private keyS?: Phaser.Input.Keyboard.Key;
  private keyJ?: Phaser.Input.Keyboard.Key;
  private keyK?: Phaser.Input.Keyboard.Key;
  private keyL?: Phaser.Input.Keyboard.Key;
  private keyG?: Phaser.Input.Keyboard.Key;
  private keyQ?: Phaser.Input.Keyboard.Key;
  private keyR?: Phaser.Input.Keyboard.Key;
  private keySpace?: Phaser.Input.Keyboard.Key;
  private keyShift?: Phaser.Input.Keyboard.Key;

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

  private isDodging = false;
  private dodgeRemainingTicks = 0;
  private dodgeCooldownTicks = 0;

  private isDeflecting = false;
  private deflectRemainingTicks = 0;
  private deflectCooldownTicks = 0;
  private isGuarding = false;

  private attackFrame = -1;
  private attackKind: PlayerAttackKind = 'light';
  private currentAttack: WeaponAttackData = WEAPONS[0]!.lightAttack;
  private swingSequence = 0;

  private riteCast: RiteCastProgress | null = null;
  private riteCooldownTicks = 0;
  private poiseBuffTicks = 0;
  private veilStepCritMarkTicks = 0;

  private hurtFlashTicks = 0;
  private hurtInvulnTicks = 0;
  private hitstunTicks = 0;
  private dead = false;
  private lastAction = 'idle';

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

    if (!scene.textures.exists('__player_hitbox__')) {
      const g = scene.make.graphics({ x: 0, y: 0 }, false);
      g.fillStyle(0xffffff, 1).fillRect(0, 0, PLAYER_BODY_W, PLAYER_BODY_H);
      g.generateTexture('__player_hitbox__', PLAYER_BODY_W, PLAYER_BODY_H);
      g.destroy();
    }

    this.sprite = scene.physics.add.sprite(options.x, options.y, '__player_hitbox__');
    this.sprite.setVisible(false);
    this.sprite.setCollideWorldBounds(true);
    this.sprite.setDragX(WALK_DRAG);
    this.sprite.setMaxVelocity(WALK_MAX_SPEED, 960);

    const body = this.getBody();
    body.setSize(PLAYER_BODY_W, PLAYER_BODY_H);
    body.setGravityY(0); // Uses world gravity (1250 px/s^2)

    const depth = options.depth ?? 25;
    this.rigGraphics = scene.add.graphics().setDepth(depth);
    this.projectileGraphics = scene.add.graphics().setDepth(depth + 4);

    this.switchClass(options.classId ?? CLASSES[0]!.id);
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

  public bindKeyboard(): void {
    const kb = this.scene.input.keyboard;
    if (!kb) return;
    kb.addCapture([
      Phaser.Input.Keyboard.KeyCodes.SPACE,
      Phaser.Input.Keyboard.KeyCodes.UP,
      Phaser.Input.Keyboard.KeyCodes.DOWN,
      Phaser.Input.Keyboard.KeyCodes.LEFT,
      Phaser.Input.Keyboard.KeyCodes.RIGHT,
    ]);
    this.cursors = kb.createCursorKeys();
    this.keyA = kb.addKey(Phaser.Input.Keyboard.KeyCodes.A);
    this.keyD = kb.addKey(Phaser.Input.Keyboard.KeyCodes.D);
    this.keyW = kb.addKey(Phaser.Input.Keyboard.KeyCodes.W);
    this.keyS = kb.addKey(Phaser.Input.Keyboard.KeyCodes.S);
    this.keyJ = kb.addKey(Phaser.Input.Keyboard.KeyCodes.J);
    this.keyK = kb.addKey(Phaser.Input.Keyboard.KeyCodes.K);
    this.keyL = kb.addKey(Phaser.Input.Keyboard.KeyCodes.L);
    this.keyG = kb.addKey(Phaser.Input.Keyboard.KeyCodes.G);
    this.keyQ = kb.addKey(Phaser.Input.Keyboard.KeyCodes.Q);
    this.keyR = kb.addKey(Phaser.Input.Keyboard.KeyCodes.R);
    this.keySpace = kb.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
    this.keyShift = kb.addKey(Phaser.Input.Keyboard.KeyCodes.SHIFT);
  }

  public setInputLocked(locked: boolean): void {
    this.inputLocked = locked;
    if (locked) {
      this.holdLeft = false;
      this.holdRight = false;
      this.holdUp = false;
      this.holdDown = false;
      this.holdGuard = false;
      this.holdDeflectKey = false;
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
    if (facing) this.facing = facing;
  }

  public setCombatModifiers(modifiers: CombatModifiers): void {
    this.modifiers = modifiers;
    const bonusMax =
      modifiers.maxInterferenceBonus && Number.isFinite(modifiers.maxInterferenceBonus)
        ? modifiers.maxInterferenceBonus
        : 0;
    const targetMaxInt = Math.max(10, this.activeClass.baseMaxInterference + bonusMax);
    if (this.interference.max !== targetMaxInt) {
      this.interference = {
        ...this.interference,
        max: targetMaxInt,
        current: Math.min(this.interference.current, targetMaxInt),
      };
    }
  }

  public switchClass(classId: string): void {
    const chosen = CLASSES.find((c) => c.id === classId) ?? CLASSES[0]!;
    this.activeClass = chosen;
    this.activeWeapon = WEAPONS.find((w) => w.id === chosen.startingWeaponId) ?? WEAPONS[0]!;
    this.activeRite = RITES.find((r) => r.id === chosen.startingRiteId) ?? RITES[0]!;

    const bonusMax =
      this.modifiers.maxInterferenceBonus && Number.isFinite(this.modifiers.maxInterferenceBonus)
        ? this.modifiers.maxInterferenceBonus
        : 0;
    this.maxHp = chosen.baseHp;
    this.hp = chosen.baseHp;
    this.stamina = createStaminaState(chosen.baseStamina, STAMINA_CONFIG);
    this.interference = createInterferenceState(Math.max(10, chosen.baseMaxInterference + bonusMax));
    this.currentAttack = this.activeWeapon.lightAttack;
    this.attackFrame = -1;
    this.riteCast = null;
    this.riteCooldownTicks = 0;
    this.poiseBuffTicks = 0;
    this.veilStepCritMarkTicks = 0;
    this.dead = false;
    this.lastAction = `class:${chosen.id}`;
  }

  public restAtAltar(): void {
    this.hp = this.maxHp;
    this.healCharges = MAX_HEAL_CHARGES;
    this.stamina = createStaminaState(this.activeClass.baseStamina, STAMINA_CONFIG);
    const bonusMax =
      this.modifiers.maxInterferenceBonus && Number.isFinite(this.modifiers.maxInterferenceBonus)
        ? this.modifiers.maxInterferenceBonus
        : 0;
    this.interference = createInterferenceState(Math.max(10, this.activeClass.baseMaxInterference + bonusMax));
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
    this.riteCast = null;
    this.riteCooldownTicks = 0;
    this.attackFrame = -1;
    this.inputBuffer.clear();
    this.sprite.setMaxVelocity(WALK_MAX_SPEED, 960);
    this.sprite.setDragX(WALK_DRAG);
    this.lastAction = 'rest_altar';
  }

  /** Programmatic action buffer helper (for E2E/test harnesses or custom input). */
  public queueAction(action: BufferedCombatAction): void {
    if (this.dead || this.inputLocked) return;
    this.inputBuffer.push(action, this.tickCount);
  }

  /** Programmatic held-state helper for scripted/E2E movement. */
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

  /** Polls Phaser keyboard once per render frame in Scene.update(). */
  public pollKeyboard(): void {
    if (this.destroyed || this.dead || this.inputLocked || !this.cursors) return;

    this.holdLeft = Boolean(this.keyA?.isDown || this.cursors.left.isDown);
    this.holdRight = Boolean(this.keyD?.isDown || this.cursors.right.isDown);
    this.holdUp = Boolean(this.keyW?.isDown || this.cursors.up.isDown);
    this.holdDown = Boolean(this.keyS?.isDown || this.cursors.down.isDown);
    this.holdJump = Boolean(this.keySpace?.isDown);
    this.holdGuard = Boolean(this.keyG?.isDown);
    this.holdDeflectKey = Boolean(this.keyL?.isDown);

    if (this.keySpace && Phaser.Input.Keyboard.JustDown(this.keySpace)) {
      if (this.holdDown && this.getBody().blocked.down && !this.isClimbing) {
        this.dropThroughTicks = DROP_THROUGH_TICKS;
        this.sprite.setY(this.sprite.y + 4);
        this.lastAction = 'drop_through';
      } else {
        this.inputBuffer.push('jump', this.tickCount);
      }
    }
    if (this.keyJ && Phaser.Input.Keyboard.JustDown(this.keyJ)) {
      this.inputBuffer.push('light_attack', this.tickCount);
    }
    if (this.keyK && Phaser.Input.Keyboard.JustDown(this.keyK)) {
      this.inputBuffer.push('heavy_attack', this.tickCount);
    }
    if (this.keyL && Phaser.Input.Keyboard.JustDown(this.keyL)) {
      this.inputBuffer.push('deflect', this.tickCount);
    }
    if (this.keyShift && Phaser.Input.Keyboard.JustDown(this.keyShift)) {
      this.inputBuffer.push('dodge', this.tickCount);
    }
    if (this.keyQ && Phaser.Input.Keyboard.JustDown(this.keyQ)) {
      this.inputBuffer.push('rite', this.tickCount);
    }
    if (this.keyR && Phaser.Input.Keyboard.JustDown(this.keyR)) {
      this.useHealFlask();
    }
  }

  public useHealFlask(): boolean {
    if (this.dead || this.healCharges <= 0 || this.hp >= this.maxHp) return false;
    this.healCharges -= 1;
    this.hp = Math.min(this.maxHp, this.hp + FLASK_HEAL_AMOUNT);
    this.vfx?.triggerRiteEffect('heal', this.sprite.x, this.sprite.y, this.facing);
    this.audio?.playRite('heal');
    this.lastAction = 'heal_flask';
    return true;
  }

  /**
   * Advances PlayerController by one fixed 60Hz tick (invoked by RoomScene on physics 'worldstep').
   */
  public stepTick(timeSec: number): void {
    if (this.destroyed) return;
    this.tickCount += 1;

    if (this.dead) {
      this.sprite.setAccelerationX(0);
      this.drawVisuals(timeSec);
      return;
    }

    // 1. Tick resources & status timers
    this.stamina = tickStamina(this.stamina, 60);
    this.interference = tickInterferenceTimers(this.interference);
    if (!this.interference.isOverloaded && this.attackFrame < 0 && !this.riteCast) {
      const decayMult = this.modifiers.decayMultiplier ?? 1.0;
      this.interference = tickPassiveDecay(this.interference, 1 / 60, 4.5, decayMult);
    }

    if (this.dropThroughTicks > 0) this.dropThroughTicks -= 1;
    if (this.dodgeCooldownTicks > 0) this.dodgeCooldownTicks -= 1;
    if (this.deflectCooldownTicks > 0) this.deflectCooldownTicks -= 1;
    if (this.riteCooldownTicks > 0) this.riteCooldownTicks -= 1;
    if (this.poiseBuffTicks > 0) this.poiseBuffTicks -= 1;
    if (this.veilStepCritMarkTicks > 0) this.veilStepCritMarkTicks -= 1;
    if (this.hurtFlashTicks > 0) this.hurtFlashTicks -= 1;
    if (this.hurtInvulnTicks > 0) this.hurtInvulnTicks -= 1;
    if (this.hitstunTicks > 0) this.hitstunTicks -= 1;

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

    // Variable jump height cut when jump key released while ascending
    if (!this.holdJump && this.prevHoldJump && body.velocity.y < -220 && !this.isClimbing) {
      this.sprite.setVelocityY(body.velocity.y * 0.52);
    }
    this.prevHoldJump = this.holdJump;

    // 2. Ladder climbing state
    this.stepLadderMovement(body);

    // 3. Hold-Guard state (explicit G key OR holding L past active deflect window)
    const canDefend =
      !this.isDodging &&
      !this.isClimbing &&
      !this.interference.isOverloaded &&
      this.hitstunTicks === 0 &&
      this.attackFrame < 0 &&
      !this.riteCast;
    this.isGuarding = canDefend && !this.isDeflecting && (this.holdGuard || this.holdDeflectKey);

    // 4. Horizontal movement kinematics (strictly suspended during dodge/hitstun/climb)
    if (!this.isDodging && !this.isClimbing) {
      const canMove = !this.interference.isOverloaded && this.hitstunTicks === 0 && !this.riteCast;
      const accelScale = this.isGuarding ? GUARD_SPEED_SCALE : this.attackFrame >= 0 ? 0.3 : 1.0;
      if (canMove && this.holdLeft) {
        this.sprite.setAccelerationX(-WALK_ACCEL * accelScale);
        if (this.attackFrame < 0) this.facing = -1;
      } else if (canMove && this.holdRight) {
        this.sprite.setAccelerationX(WALK_ACCEL * accelScale);
        if (this.attackFrame < 0) this.facing = 1;
      } else {
        this.sprite.setAccelerationX(0);
      }
    }

    // 5. Consume buffered combat / movement actions
    this.stepActionBuffer();

    // 6. Advance active melee attack, rite cast, and moving projectiles
    this.stepAttackTimeline();
    this.stepRiteCast();
    this.stepProjectiles();

    // 7. Render Gothic character rig & projectiles
    this.drawVisuals(timeSec);
  }

  private stepLadderMovement(body: Phaser.Physics.Arcade.Body): void {
    const overlappingLadder = this.findOverlappingLadder();
    if (!overlappingLadder) {
      if (this.isClimbing) this.exitLadder();
      return;
    }

    if (!this.isClimbing && !this.isDodging && this.attackFrame < 0 && !this.riteCast && (this.holdUp || this.holdDown)) {
      if (this.holdDown && body.blocked.down) {
        // Only grab ladder going down if ladder extends below current feet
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
    const body = this.getBody();
    body.setAllowGravity(false);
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
    if (this.interference.isOverloaded || this.hitstunTicks > 0 || this.riteCast !== null) return;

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
      if (act === 'light_attack') {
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
    } else if (action === 'light_attack' || action === 'heavy_attack') {
      if (action === 'light_attack' && this.interference.guardCounterWindowFrames > 0) {
        this.attackKind = 'guard_counter';
        this.currentAttack = this.activeWeapon.guardCounter;
        this.interference = consumeGuardCounterWindow(this.interference);
      } else if (action === 'heavy_attack') {
        this.attackKind = 'heavy';
        this.currentAttack = this.activeWeapon.heavyAttack;
      } else {
        this.attackKind = 'light';
        this.currentAttack = this.activeWeapon.lightAttack;
      }
      const spent = spendStamina(this.stamina, this.currentAttack.staminaCost, { costMultiplier: stamMult });
      if (spent.ok) {
        this.stamina = spent.next;
        this.attackFrame = 0;
        this.swingSequence += 1;
        this.audio?.playSlash(this.attackKind === 'light' ? 'light' : 'heavy');
        this.lastAction = `attack:${this.attackKind}`;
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
      this.hp = Math.min(this.maxHp, this.hp + rite.healHp);
    }
    if (rite.poiseFrames > 0) {
      this.poiseBuffTicks = Math.max(this.poiseBuffTicks, rite.poiseFrames);
    }
    if (rite.category === 'forbidden_rite') {
      this.onForbiddenRiteCallback?.(6);
    }

    this.audio?.playRite(rite.kind);

    const originX = this.sprite.x;
    const originY = this.sprite.y;

    if (rite.kind === 'heal') {
      this.vfx?.triggerRiteEffect('heal', originX, originY, this.facing);
      this.lastAction = `rite_exec:${rite.id}`;
      return;
    }

    if (rite.kind === 'projectile') {
      this.projectiles.push({
        id: this.nextProjectileId++,
        rite,
        x: originX + this.facing * 22,
        y: originY - 6,
        vx: this.facing * PROJECTILE_SPEED_PX_PER_TICK,
        remainingDistance: rite.rangePx,
        facing: this.facing,
        active: true,
      });
      this.vfx?.triggerRiteEffect('projectile', originX, originY - 6, this.facing, { rangePx: rite.rangePx });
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

    // pulse / aoe_shatter / poise_buff shockwave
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
    this.vfx?.triggerRiteEffect(rite.kind, targetCenterX, originY, this.facing, {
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
        this.projectiles.splice(i, 1);
        continue;
      }
      p.x += p.vx;
      p.remainingDistance -= Math.abs(p.vx);
      if (p.remainingDistance <= 0 || p.x < bounds.x - 16 || p.x > bounds.right + 16) {
        p.active = false;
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
    // Frame was incremented at end of tick; evaluate previous frame index for active check
    const evalFrame = Math.max(0, this.attackFrame - 1);
    if (!isHitboxActive(this.currentAttack, evalFrame)) return null;

    const reach = this.activeWeapon.reachPx;
    const w = this.attackKind === 'heavy' ? Math.round(reach * 1.15) : reach;
    const px = this.sprite.x + this.facing * Math.round(w * 0.58);
    this.attackHitboxScratch.setTo(px - w / 2, this.sprite.y - 30, w, 54);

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
    };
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

  /**
   * Resolves an incoming attack or environmental hazard via pure HitResolver.resolveEnemyHit.
   */
  public takeDamage(params: {
    readonly rawDamage: number;
    readonly damageKind: IncomingDamageKind;
    readonly parryable: boolean;
    readonly sourceX: number;
    readonly enemyVeil?: VeilState;
  }): EnemyHitResult {
    const invulnerable = this.dead || this.isDodging || (this.hurtInvulnTicks > 0 && params.damageKind === 'physical');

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

    if (res.outcome === 'deflected') {
      this.audio?.playDeflect();
      this.vfx?.triggerDeflectSparks(this.sprite.x + this.facing * 18, this.sprite.y - 6, this.facing);
      this.lastAction = 'deflect_success';
    } else if (res.outcome === 'guarded' || res.outcome === 'guard_broken') {
      this.audio?.playGuardBlock();
      const knockDir = this.sprite.x >= params.sourceX ? 1 : -1;
      this.sprite.setVelocityX(knockDir * (res.outcome === 'guard_broken' ? 240 : 120));
      if (res.outcome === 'guard_broken') {
        this.hitstunTicks = 24;
      }
      this.lastAction = res.outcome;
    } else if (res.outcome === 'hit') {
      this.audio?.playHit(false);
      this.vfx?.triggerHitFlash(this.sprite.x, this.sprite.y - 8, false, this.facing);
      this.hurtFlashTicks = 10;
      if (params.damageKind === 'physical') {
        this.hurtInvulnTicks = HURT_INVULN_TICKS;
      }
      // Poise hyper-armor (rite_iron_vow) prevents hitstun & knockback interruption
      if (this.poiseBuffTicks === 0 && params.damageKind === 'physical') {
        const knockDir = this.sprite.x >= params.sourceX ? 1 : -1;
        this.sprite.setVelocity(knockDir * 220, -160);
        this.hitstunTicks = HITSTUN_TICKS;
        this.attackFrame = -1;
        this.riteCast = null;
      }
      this.lastAction = `hurt:${params.damageKind}`;
    }

    if (res.playerDied && !this.dead) {
      this.dead = true;
      this.sprite.setVelocity(0, 0);
      this.sprite.setAcceleration(0, 0);
      this.lastAction = 'dead';
      this.onDeathCallback?.();
    }

    return res;
  }

  private drawVisuals(timeSec: number): void {
    const g = this.rigGraphics;
    g.clear();

    const body = this.getBody();
    let rigPhase: RigAttackPhase = 'none';
    let rigProgress = 0;

    if (this.attackFrame >= 0) {
      const f = Math.max(0, this.attackFrame - 1);
      const phase = getAttackPhase(this.currentAttack, f);
      if (phase === 'startup') {
        rigPhase = 'startup';
        rigProgress = this.currentAttack.startupFrames > 0 ? f / this.currentAttack.startupFrames : 1;
      } else if (phase === 'active') {
        rigPhase = 'active';
        rigProgress =
          this.currentAttack.activeFrames > 0
            ? (f - this.currentAttack.startupFrames) / this.currentAttack.activeFrames
            : 1;
      } else if (phase === 'recovery') {
        rigPhase = 'recovery';
        rigProgress =
          this.currentAttack.recoveryFrames > 0
            ? (f - this.currentAttack.startupFrames - this.currentAttack.activeFrames) /
              this.currentAttack.recoveryFrames
            : 1;
      }
    }

    drawGothicCharacterRig(g, {
      x: this.sprite.x,
      y: body.bottom,
      classId: this.activeClass.id,
      facing: this.facing,
      timeSec,
      vx: body.velocity.x,
      vy: body.velocity.y,
      onGround: body.blocked.down,
      attackPhase: rigPhase,
      attackKind: this.attackKind,
      attackProgress: rigProgress,
      isGuarding: this.isGuarding,
      isDeflecting: this.isDeflecting,
      isDodging: this.isDodging,
      isHurt: this.hurtFlashTicks > 0,
      hasPoiseBuff: this.poiseBuffTicks > 0,
      interferenceRatio: this.interference.current / this.interference.max,
      anchor: 'bottom',
    });

    // Draw moving Starlight Lance projectiles
    const pg = this.projectileGraphics;
    pg.clear();
    for (const p of this.projectiles) {
      if (!p.active) continue;
      pg.lineStyle(7, 0x38bdf8, 0.55);
      pg.lineBetween(p.x - p.facing * 26, p.y, p.x + p.facing * 18, p.y);
      pg.lineStyle(2.6, 0xf0fdff, 0.98);
      pg.lineBetween(p.x - p.facing * 20, p.y, p.x + p.facing * 20, p.y);
      pg.fillStyle(0xffffff, 1);
      pg.fillCircle(p.x + p.facing * 18, p.y, 4);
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
      lastAction: this.lastAction,
    };
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.pendingRitePayloads = [];
    this.projectiles = [];
    this.rigGraphics.destroy();
    this.projectileGraphics.destroy();
    this.sprite.destroy();
  }
}
