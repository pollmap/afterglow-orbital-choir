import Phaser from 'phaser';
import {
  getAttackPhase,
  getTotalAttackFrames,
  isHitboxActive,
  type AttackWindow,
} from '../domain/combat/AttackTimeline';
import {
  resolveEnemyHit,
  resolvePlayerHit,
  resolveRiteEffect,
  type RiteKind,
  type RiteSpec,
} from '../domain/combat/HitResolver';
import { InputBuffer } from '../domain/combat/InputBuffer';
import {
  consumeGuardCounterWindow,
  createInterferenceState,
  tickInterferenceTimers,
  tickPassiveDecay,
  type InterferenceState,
} from '../domain/combat/InterferenceCharge';
import {
  canAffordStamina,
  createStaminaState,
  spendStamina,
  tickStamina,
  type StaminaConfig,
  type StaminaState,
} from '../domain/combat/StaminaSystem';
import {
  createVeilState,
  tickVeilBreak,
  type VeilState,
} from '../domain/combat/VeilBreakSystem';
import { selectTieredText, type AstrolabeTier } from '../domain/quests/StoryState';
import {
  createSkyAlertState,
  cycleSkyStageDebug,
  escalateSkyHeat,
  getBeamTelegraphRatio,
  isBeamActive,
  isPuddleElectrified,
  tickSkyAlert,
  tickSkyDecay,
  type SkyAlertState,
} from '../domain/world/SkyAlertSystem';
import classesData from '../data/progression/starting-classes.json';
import weaponsData from '../data/combat/weapons-and-rites.json';
import enemiesData from '../data/enemies/vertical-slice-enemies.json';
import diagnosticTiers from '../data/lore/astrolabe-diagnostic-tiers.json';
import worldGraphData from '../data/world/world-graph.json';

interface WeaponAttackSpec extends AttackWindow {
  readonly damage: number;
  readonly postureDamage: number;
  readonly veilDamage: number;
  readonly staminaCost: number;
  readonly interferenceGain: number;
}

interface WeaponDef {
  readonly id: string;
  readonly mythName: string;
  readonly techName: string;
  readonly reachPx: number;
  readonly lightAttack: WeaponAttackSpec;
  readonly heavyAttack: WeaponAttackSpec;
  readonly guardCounter: WeaponAttackSpec;
}

interface RiteDef extends RiteSpec {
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

interface ClassDef {
  readonly id: string;
  readonly nameKo: string;
  readonly nameEn: string;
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

interface ActiveProjectile {
  rect: Phaser.GameObjects.Rectangle;
  vx: number;
  remainingDistance: number;
  rite: RiteDef;
  hit: boolean;
}

interface RiteCastState {
  rite: RiteDef;
  elapsedFrames: number;
  executed: boolean;
}

export interface AfterglowLabStateSnapshot {
  readonly scene: string;
  readonly simulationTick: number;
  readonly classId: string;
  readonly weaponId: string;
  readonly riteId: string;
  readonly astrolabeTier: AstrolabeTier;
  readonly lastAction: string;
  readonly player: {
    readonly x: number;
    readonly y: number;
    readonly hp: number;
    readonly maxHp: number;
    readonly stamina: number;
    readonly maxStamina: number;
    readonly interference: number;
    readonly maxInterference: number;
    readonly healCharges: number;
    readonly isDodging: boolean;
    readonly isDeflecting: boolean;
    readonly isGuarding: boolean;
    readonly isOverloaded: boolean;
    readonly poiseBuffTicks: number;
    readonly guardCounterFrames: number;
  };
  readonly enemy: {
    readonly id: string;
    readonly x: number;
    readonly y: number;
    readonly hp: number;
    readonly maxHp: number;
    readonly posture: number;
    readonly maxPosture: number;
    readonly veilIntegrity: number;
    readonly maxVeil: number;
    readonly isVeilBroken: boolean;
    readonly veilResistFrames: number;
    readonly totalVeilBreaks: number;
    readonly isStaggered: boolean;
  };
  readonly skyAlert: {
    readonly stage: SkyAlertState['stage'];
    readonly heat: number;
    readonly rainElectrifiesPuddles: boolean;
    readonly orbitalBeamActive: boolean;
  };
}

declare global {
  interface Window {
    __AFTERGLOW_STATE__?: AfterglowLabStateSnapshot;
  }
}

const STAMINA_CONFIG: StaminaConfig = classesData.staminaConfig;
const CLASSES: readonly ClassDef[] = classesData.classes;
const WEAPONS: readonly WeaponDef[] = weaponsData.weapons;
const RITES: readonly RiteDef[] = weaponsData.ritesAndMiracles.map((r) => ({
  ...r,
  kind: r.kind as RiteKind,
}));
const PLATFORM_METRICS = worldGraphData.platformingMetrics;
const AURIEL_DEF = enemiesData.bosses.find((b) => b.id === 'auriel_warden_04') ?? enemiesData.bosses[0]!;
const AURIEL_LORE =
  diagnosticTiers.entries.find((e) => e.id === 'auriel_warden_04') ?? diagnosticTiers.entries[0]!;

const PLAYER_SPAWN_X = 180;
const PLAYER_SPAWN_Y = 580;
const ENEMY_SPAWN_X = 900;
const ENEMY_SPAWN_Y = 614;

const WALK_MAX_SPEED = 260;
const WALK_ACCEL = 1900;
const WALK_DRAG = 1450;
const DODGE_SPEED = 470;
const DODGE_MAX_SPEED = 520;
const DODGE_INVULN_TICKS = 10;
const DODGE_COOLDOWN_TICKS = 24;
const DEFLECT_ACTIVE_TICKS = 8;
const DEFLECT_COOLDOWN_TICKS = 18;
const DEFLECT_RANGE_PX = 140;
const ENEMY_STAGGER_TICKS = 150;
const PUDDLE_X = 550;
const PUDDLE_Y = 673;
const PUDDLE_WIDTH = 180;
const PUDDLE_HEIGHT = 10;
const FIXED_TICK_MS = 1000 / 60;

export class CombatLabScene extends Phaser.Scene {
  private player!: Phaser.Physics.Arcade.Sprite;
  private enemy!: Phaser.GameObjects.Rectangle;
  private arenaBg!: Phaser.GameObjects.Rectangle;
  private puddleZone!: Phaser.GameObjects.Rectangle;
  private beamTelegraph!: Phaser.GameObjects.Rectangle;
  private aoeEffect?: Phaser.GameObjects.Arc;
  private aoeFadeTicks = 0;

  private classIndex = 0;
  private activeClass: ClassDef = CLASSES[0]!;
  private activeWeapon: WeaponDef = WEAPONS[0]!;
  private activeRite: RiteDef = RITES[0]!;

  private playerHp = CLASSES[0]!.baseHp;
  private playerMaxHp = CLASSES[0]!.baseHp;
  private healCharges = 3;
  private stamina: StaminaState = createStaminaState(CLASSES[0]!.baseStamina, STAMINA_CONFIG);
  private interference: InterferenceState = createInterferenceState(CLASSES[0]!.baseMaxInterference);

  private enemyHp = AURIEL_DEF.maxHp;
  private enemyMaxHp = AURIEL_DEF.maxHp;
  private enemyPosture = AURIEL_DEF.maxPosture;
  private enemyMaxPosture = AURIEL_DEF.maxPosture;
  private enemyVeil: VeilState = createVeilState(
    AURIEL_DEF.maxVeil,
    Math.round(AURIEL_DEF.veilBrokenDurationSec * 60),
    Math.round(AURIEL_DEF.disruptionResistanceCooldownSec * 60),
  );
  private enemyStaggerTicks = 0;
  private enemyHitFlashTicks = 0;

  private skyAlert: SkyAlertState = createSkyAlertState(0);
  private puddleHazardCooldown = 0;
  private beamHazardCooldown = 0;
  private beamX = 640;

  private readonly inputBuffer = new InputBuffer(PLATFORM_METRICS.jumpBufferFrames);
  private astrolabeTier: AstrolabeTier = 0;
  private lastAction = 'boot';

  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private keyA!: Phaser.Input.Keyboard.Key;
  private keyD!: Phaser.Input.Keyboard.Key;
  private keyJ!: Phaser.Input.Keyboard.Key;
  private keyK!: Phaser.Input.Keyboard.Key;
  private keyL!: Phaser.Input.Keyboard.Key;
  private keyG!: Phaser.Input.Keyboard.Key;
  private keyQ!: Phaser.Input.Keyboard.Key;
  private keyR!: Phaser.Input.Keyboard.Key;
  private keyM!: Phaser.Input.Keyboard.Key;
  private keyN!: Phaser.Input.Keyboard.Key;
  private keyF1!: Phaser.Input.Keyboard.Key;
  private keyF2!: Phaser.Input.Keyboard.Key;
  private keySpace!: Phaser.Input.Keyboard.Key;
  private keyShift!: Phaser.Input.Keyboard.Key;
  private keyReset!: Phaser.Input.Keyboard.Key;
  private classKeys: Phaser.Input.Keyboard.Key[] = [];

  private inputLeft = false;
  private inputRight = false;
  private inputGuard = false;

  private attackFrame = -1;
  private attackKind: 'light' | 'heavy' | 'guard_counter' = 'light';
  private currentAttack: WeaponAttackSpec = WEAPONS[0]!.lightAttack;
  private attackHasHit = false;
  private facing = 1;

  private simulationTick = 0;
  private hitStopTicks = 0;
  private hitStopAccumulatorMs = 0;
  private coyoteFramesRemaining = 0;

  private isDodging = false;
  private dodgeRemainingTicks = 0;
  private dodgeCooldownTicks = 0;

  private isDeflecting = false;
  private deflectRemainingTicks = 0;
  private deflectCooldownTicks = 0;

  private poiseBuffTicks = 0;
  private riteCooldownTicks = 0;
  private riteCast: RiteCastState | null = null;
  private activeProjectile: ActiveProjectile | null = null;

  private titleText!: Phaser.GameObjects.Text;
  private subtitleText!: Phaser.GameObjects.Text;
  private enemyLabel!: Phaser.GameObjects.Text;
  private statusText!: Phaser.GameObjects.Text;
  private enemyHpText!: Phaser.GameObjects.Text;
  private debugHitbox?: Phaser.GameObjects.Rectangle;
  private readonly hitboxScratch = new Phaser.Geom.Rectangle(0, 0, 0, 0);

  private lastVisualKey = '';
  private lastTitleStr = '';
  private lastSubtitleStr = '';
  private lastStatusStr = '';
  private lastEnemyHpStr = '';

  constructor() {
    super('CombatLab');
  }

  init(): void {
    this.debugHitbox = undefined;
    this.aoeEffect = undefined;
    this.activeProjectile = null;
    this.riteCast = null;
    this.lastVisualKey = '';
    this.lastTitleStr = '';
    this.lastSubtitleStr = '';
    this.lastStatusStr = '';
    this.lastEnemyHpStr = '';
  }

  private getPlayerBody(): Phaser.Physics.Arcade.Body {
    const body = this.player.body;
    if (!(body instanceof Phaser.Physics.Arcade.Body)) {
      throw new Error('Player Arcade.Body is not initialized');
    }
    return body;
  }

  private createAurielVeilState(): VeilState {
    return createVeilState(
      AURIEL_DEF.maxVeil,
      Math.round(AURIEL_DEF.veilBrokenDurationSec * 60),
      Math.round(AURIEL_DEF.disruptionResistanceCooldownSec * 60),
    );
  }

  private triggerHitStop(ticks: number): void {
    if (ticks <= 0) return;
    this.hitStopTicks = Math.max(this.hitStopTicks, ticks);
    if (!this.physics.world.isPaused) {
      this.physics.world.pause();
    }
  }

  private applyClass(idx: number): void {
    const chosen = CLASSES[idx] ?? CLASSES[0]!;
    this.classIndex = idx;
    this.activeClass = chosen;
    this.activeWeapon = WEAPONS.find((w) => w.id === chosen.startingWeaponId) ?? WEAPONS[0]!;
    this.activeRite = RITES.find((r) => r.id === chosen.startingRiteId) ?? RITES[0]!;
    this.playerMaxHp = chosen.baseHp;
    this.playerHp = chosen.baseHp;
    this.stamina = createStaminaState(chosen.baseStamina, STAMINA_CONFIG);
    this.interference = createInterferenceState(chosen.baseMaxInterference);
    this.currentAttack = this.activeWeapon.lightAttack;
    this.attackFrame = -1;
    this.attackHasHit = false;
    this.riteCast = null;
    this.riteCooldownTicks = 0;
    this.poiseBuffTicks = 0;
    this.debugHitbox?.setVisible(false);
    this.lastAction = `class:${chosen.id}`;
    if (this.player) {
      this.player.setTint(Phaser.Display.Color.HexStringToColor(chosen.tintHex).color);
    }
  }

  private resetLabState(): void {
    if (this.physics.world.isPaused) {
      this.physics.world.resume();
    }
    this.hitStopTicks = 0;
    this.hitStopAccumulatorMs = 0;

    this.applyClass(this.classIndex);
    this.healCharges = 3;
    this.enemyHp = this.enemyMaxHp;
    this.enemyPosture = this.enemyMaxPosture;
    this.enemyVeil = this.createAurielVeilState();
    this.enemyStaggerTicks = 0;
    this.enemyHitFlashTicks = 0;
    this.skyAlert = createSkyAlertState(0);
    this.astrolabeTier = 0;
    this.puddleHazardCooldown = 0;
    this.beamHazardCooldown = 0;
    this.beamX = 640;

    this.isDodging = false;
    this.dodgeRemainingTicks = 0;
    this.dodgeCooldownTicks = 0;
    this.isDeflecting = false;
    this.deflectRemainingTicks = 0;
    this.deflectCooldownTicks = 0;
    this.coyoteFramesRemaining = 0;
    this.facing = 1;
    this.inputBuffer.clear();

    if (this.activeProjectile) {
      this.activeProjectile.rect.destroy();
      this.activeProjectile = null;
    }
    if (this.aoeEffect) {
      this.aoeEffect.setVisible(false);
      this.aoeFadeTicks = 0;
    }

    if (this.player) {
      this.player.setPosition(PLAYER_SPAWN_X, PLAYER_SPAWN_Y);
      this.player.setVelocity(0, 0);
      this.player.setAcceleration(0, 0);
      this.player.setMaxVelocity(WALK_MAX_SPEED, 950);
      this.player.setDragX(WALK_DRAG);
      this.player.setAlpha(1);
    }
    if (this.enemy) {
      this.enemy.setPosition(ENEMY_SPAWN_X, ENEMY_SPAWN_Y);
      this.enemy.setScale(1, 1);
      this.enemy.setAlpha(1);
    }
    this.lastAction = 'reset';
    this.lastVisualKey = '';
  }

  create(): void {
    this.cameras.main.setBackgroundColor('#0b0e14');
    this.physics.world.setBounds(0, 0, 1280, 720);
    this.physics.world.gravity.y = PLATFORM_METRICS.gravityPxPerSec2;

    if (!this.textures.exists('player-placeholder') || !this.textures.exists('floor-placeholder')) {
      const g = this.make.graphics({ x: 0, y: 0 }, false);
      if (!this.textures.exists('player-placeholder')) {
        g.fillStyle(0xe2e8f0, 1).fillRect(0, 0, 34, 68);
        g.generateTexture('player-placeholder', 34, 68);
      }
      if (!this.textures.exists('floor-placeholder')) {
        g.clear();
        g.fillStyle(0x333c44, 1).fillRect(0, 0, 1280, 44);
        g.generateTexture('floor-placeholder', 1280, 44);
      }
      g.destroy();
    }

    this.arenaBg = this.add.rectangle(640, 330, 1280, 660, 0x11151c).setStrokeStyle(1, 0x3b3428);

    // Rain puddle (electrified during SkyAlert Gaze/Pruning) & Orbital beam column (Pruning)
    this.puddleZone = this.add
      .rectangle(PUDDLE_X, PUDDLE_Y, PUDDLE_WIDTH, PUDDLE_HEIGHT, 0x1e3a5f, 0.55)
      .setStrokeStyle(1, 0x38bdf8, 0.35);
    this.beamTelegraph = this.add
      .rectangle(this.beamX, 340, 56, 650, 0xdc2626, 0)
      .setVisible(false);

    this.titleText = this.add.text(30, 22, '', {
      fontFamily: 'Georgia, serif',
      fontSize: '18px',
      color: '#e6d5a9',
    });
    this.subtitleText = this.add.text(30, 50, '', {
      fontFamily: 'monospace',
      fontSize: '11px',
      color: '#9c927d',
    });

    // Platform heights calibrated to 144px max jump height (floor top=676 -> plat1 top=562 -> plat2 top=454)
    const platforms = this.physics.add.staticGroup();
    (platforms.create(640, 698, 'floor-placeholder') as Phaser.Physics.Arcade.Image).refreshBody();
    (platforms.create(470, 568, 'floor-placeholder') as Phaser.Physics.Arcade.Image)
      .setScale(0.28, 0.25)
      .refreshBody();
    (platforms.create(920, 460, 'floor-placeholder') as Phaser.Physics.Arcade.Image)
      .setScale(0.22, 0.25)
      .refreshBody();

    this.player = this.physics.add.sprite(PLAYER_SPAWN_X, PLAYER_SPAWN_Y, 'player-placeholder');
    this.player.setCollideWorldBounds(true);
    this.player.setDragX(WALK_DRAG);
    this.player.setMaxVelocity(WALK_MAX_SPEED, 950);
    this.getPlayerBody().setSize(26, 60).setOffset(4, 6);
    this.physics.add.collider(this.player, platforms);

    this.enemy = this.add.rectangle(ENEMY_SPAWN_X, ENEMY_SPAWN_Y, 54, 76, 0xc89d42).setStrokeStyle(3, 0xfef08a);
    this.enemy.setOrigin(0.5, 0.5);
    this.enemyLabel = this.add.text(760, 550, '', {
      fontFamily: 'Georgia, serif',
      fontSize: '13px',
      color: '#f3d58d',
    });

    const kb = this.input.keyboard;
    if (!kb) throw new Error('Keyboard input plugin unavailable');

    kb.addCapture([
      Phaser.Input.Keyboard.KeyCodes.SPACE,
      Phaser.Input.Keyboard.KeyCodes.F1,
      Phaser.Input.Keyboard.KeyCodes.F2,
      Phaser.Input.Keyboard.KeyCodes.BACKSPACE,
      Phaser.Input.Keyboard.KeyCodes.UP,
      Phaser.Input.Keyboard.KeyCodes.DOWN,
      Phaser.Input.Keyboard.KeyCodes.LEFT,
      Phaser.Input.Keyboard.KeyCodes.RIGHT,
    ]);

    this.cursors = kb.createCursorKeys();
    this.keyA = kb.addKey(Phaser.Input.Keyboard.KeyCodes.A);
    this.keyD = kb.addKey(Phaser.Input.Keyboard.KeyCodes.D);
    this.keyJ = kb.addKey(Phaser.Input.Keyboard.KeyCodes.J);
    this.keyK = kb.addKey(Phaser.Input.Keyboard.KeyCodes.K);
    this.keyL = kb.addKey(Phaser.Input.Keyboard.KeyCodes.L);
    this.keyG = kb.addKey(Phaser.Input.Keyboard.KeyCodes.G);
    this.keyQ = kb.addKey(Phaser.Input.Keyboard.KeyCodes.Q);
    this.keyR = kb.addKey(Phaser.Input.Keyboard.KeyCodes.R);
    this.keyM = kb.addKey(Phaser.Input.Keyboard.KeyCodes.M);
    this.keyN = kb.addKey(Phaser.Input.Keyboard.KeyCodes.N);
    this.keyF1 = kb.addKey(Phaser.Input.Keyboard.KeyCodes.F1);
    this.keyF2 = kb.addKey(Phaser.Input.Keyboard.KeyCodes.F2);
    this.keySpace = kb.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
    this.keyShift = kb.addKey(Phaser.Input.Keyboard.KeyCodes.SHIFT);
    this.keyReset = kb.addKey(Phaser.Input.Keyboard.KeyCodes.BACKSPACE);

    this.classKeys = [
      kb.addKey(Phaser.Input.Keyboard.KeyCodes.ONE),
      kb.addKey(Phaser.Input.Keyboard.KeyCodes.TWO),
      kb.addKey(Phaser.Input.Keyboard.KeyCodes.THREE),
      kb.addKey(Phaser.Input.Keyboard.KeyCodes.FOUR),
      kb.addKey(Phaser.Input.Keyboard.KeyCodes.FIVE),
      kb.addKey(Phaser.Input.Keyboard.KeyCodes.SIX),
    ];

    this.statusText = this.add.text(30, 84, '', {
      fontFamily: 'monospace',
      fontSize: '13px',
      color: '#e2d8c0',
      lineSpacing: 6,
    });
    this.enemyHpText = this.add.text(30, 654, '', {
      fontFamily: 'monospace',
      fontSize: '13px',
      color: '#d9b26f',
    });

    this.add.text(
      30,
      622,
      '[1-6] CLASS  A/D/ARROWS MOVE  SPACE JUMP  SHIFT DODGE  J LIGHT/GC  K HEAVY  L DEFLECT  G GUARD  Q RITE  R HEAL  M/F1 LENS  N/F2 SKY  BACKSPACE RESET',
      { fontFamily: 'monospace', fontSize: '10px', color: '#94a3b8' },
    );

    this.physics.world.on('worldstep', this.handleWorldStep, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.handleShutdown, this);

    this.resetLabState();
    this.refreshVisuals();
    this.refreshHudText();
    this.publishStateSnapshot();
  }

  private handleShutdown(): void {
    this.physics.world.off('worldstep', this.handleWorldStep, this);
    if (this.physics.world.isPaused) {
      this.physics.world.resume();
    }
    this.debugHitbox = undefined;
    this.aoeEffect = undefined;
    this.activeProjectile = null;
  }

  private handleWorldStep = (): void => {
    if (this.hitStopTicks > 0) return;
    this.stepCombatTick();
  };

  private refreshVisuals(): void {
    const beamRatio = getBeamTelegraphRatio(this.skyAlert);
    const beamBucket = Math.floor(beamRatio * 10);
    const visualKey = [
      this.astrolabeTier,
      this.enemyVeil.isBroken ? 1 : 0,
      this.enemyStaggerTicks > 0 ? 1 : 0,
      this.enemyHitFlashTicks > 0 ? 1 : 0,
      this.enemyHp > 0 ? 1 : 0,
      this.skyAlert.stage,
      this.skyAlert.orbitalBeamActive ? 1 : 0,
      beamBucket,
      this.poiseBuffTicks > 0 ? 1 : 0,
    ].join('|');

    if (visualKey === this.lastVisualKey) return;
    this.lastVisualKey = visualKey;

    const tierInfo = diagnosticTiers.tiers[String(this.astrolabeTier) as '0' | '1' | '2' | '3'];
    const effectiveEnemyTier: AstrolabeTier =
      this.enemyVeil.isBroken && this.astrolabeTier < 2 ? 2 : this.astrolabeTier;
    const enemyTitle = selectTieredText(AURIEL_LORE, effectiveEnemyTier).title;

    const nextTitle = `AFTERGLOW // ${tierInfo.label}`;
    if (nextTitle !== this.lastTitleStr) {
      this.lastTitleStr = nextTitle;
      this.titleText.setText(nextTitle);
    }

    const nextSubtitle =
      this.astrolabeTier >= 2
        ? '황동 성좌의 공명 실험실 — [1-6] 직군 · 장막 파열(1.5x) · [M/F1] 성좌의 티어(0-3) · [N/F2] 하늘 경보'
        : '성벽 수련장 — [1-6] 순례자 선택 · 황금 장막과 성술 수련 · [M/F1] 성좌의 관찰 · [N/F2] 하늘의 기상';
    if (nextSubtitle !== this.lastSubtitleStr) {
      this.lastSubtitleStr = nextSubtitle;
      this.subtitleText.setText(nextSubtitle);
    }

    this.titleText.setColor(this.astrolabeTier >= 2 ? '#7dd3fc' : '#e6d5a9');
    this.enemyLabel.setText(enemyTitle);

    if (this.enemyVeil.isBroken) {
      this.enemy.setFillStyle(0x1e293b).setStrokeStyle(3, 0x38bdf8);
      this.enemyLabel.setColor('#38bdf8');
    } else if (this.enemyStaggerTicks > 0) {
      this.enemy.setFillStyle(0x9a6b2f).setStrokeStyle(3, 0xfbbf24);
      this.enemyLabel.setColor('#fbbf24');
    } else {
      this.enemy.setFillStyle(0xc89d42).setStrokeStyle(3, 0xfef08a);
      this.enemyLabel.setColor('#f3d58d');
    }

    if (this.enemyHp <= 0) {
      this.enemy.setAlpha(0.2);
    } else if (this.enemyHitFlashTicks > 0) {
      this.enemy.setAlpha(0.65);
    } else {
      this.enemy.setAlpha(1);
    }

    this.enemy.setScale(1, this.enemyStaggerTicks > 0 ? 0.86 : 1);

    if (this.skyAlert.stage === 'pruning') {
      this.arenaBg.setFillStyle(this.skyAlert.orbitalBeamActive ? 0x2b1418 : 0x1a1116);
    } else if (this.skyAlert.stage === 'gaze') {
      this.arenaBg.setFillStyle(0x0f1a24);
    } else {
      this.arenaBg.setFillStyle(this.astrolabeTier >= 2 ? 0x0d151d : 0x11151c);
    }

    if (isPuddleElectrified(this.skyAlert)) {
      this.puddleZone.setFillStyle(0x0ea5e9, 0.72).setStrokeStyle(2, 0x7dd3fc, 0.9);
    } else {
      this.puddleZone.setFillStyle(0x1e3a5f, 0.4).setStrokeStyle(1, 0x475569, 0.35);
    }

    if (this.skyAlert.stage === 'pruning' && beamRatio > 0.45) {
      const active = isBeamActive(this.skyAlert);
      this.beamTelegraph
        .setVisible(true)
        .setPosition(this.beamX, 340)
        .setSize(active ? 76 : 18, 650)
        .setFillStyle(active ? 0xef4444 : 0xf97316, active ? 0.45 : 0.18 + beamRatio * 0.2);
    } else {
      this.beamTelegraph.setVisible(false);
    }
  }

  private refreshHudText(): void {
    const weaponName = this.astrolabeTier >= 3 ? this.activeWeapon.techName : this.activeWeapon.mythName;
    const riteName = this.astrolabeTier >= 3 ? this.activeRite.techName : this.activeRite.mythName;

    const veilTag = this.enemyVeil.isBroken
      ? this.astrolabeTier >= 2
        ? `장막 파열 (${this.enemyVeil.brokenRemainingFrames}f · 1.5x)`
        : `황금 장막 균열 (${this.enemyVeil.brokenRemainingFrames}f)`
      : this.enemyVeil.disruptionResistanceRemainingFrames > 0
        ? `황금 장막 ${this.enemyVeil.currentIntegrity}/${this.enemyVeil.maxIntegrity} [저항 ${this.enemyVeil.disruptionResistanceRemainingFrames}f]`
        : `황금 장막 ${this.enemyVeil.currentIntegrity}/${this.enemyVeil.maxIntegrity}`;

    const skyTag =
      this.skyAlert.stage === 'pruning'
        ? this.skyAlert.orbitalBeamActive
          ? this.astrolabeTier >= 3
            ? '천벌 [ORBITAL BEAM!]'
            : '천벌 [하늘의 심판!]'
          : '천벌 (격노)'
        : this.skyAlert.stage === 'gaze'
          ? '응시의 식 (폭우 · 감전)'
          : '은총 (고요)';

    const resourceLabel = this.astrolabeTier >= 3 ? 'INTERFERENCE' : this.astrolabeTier >= 2 ? '공명 간섭' : '신앙 공명';
    const staggerTag = this.enemyStaggerTicks > 0 ? ` [경직 ${this.enemyStaggerTicks}f · 치명타 가능]` : '';

    const nextEnemyHp = `표적 체력: ${this.enemyHp}/${this.enemyMaxHp}  |  체간: ${this.enemyPosture}/${this.enemyMaxPosture}${staggerTag}  |  ${veilTag}  |  TICK: ${this.simulationTick}`;
    if (nextEnemyHp !== this.lastEnemyHpStr) {
      this.lastEnemyHpStr = nextEnemyHp;
      this.enemyHpText.setText(nextEnemyHp);
    }

    const actionState =
      this.riteCast !== null
        ? `RITE f${this.riteCast.elapsedFrames}`
        : this.attackFrame >= 0
          ? `${this.attackKind.toUpperCase()} f${this.attackFrame}`
          : this.isDodging
            ? 'DODGE'
            : this.isDeflecting
              ? 'DEFLECT'
              : this.inputGuard
                ? 'GUARD'
                : 'IDLE';

    const statusLines = [
      `직군 [${this.classIndex + 1}/6]: ${this.activeClass.nameKo} (${this.activeClass.nameEn})  |  HP: ${this.playerHp}/${this.playerMaxHp}  STAM: ${Math.round(this.stamina.current)}/${this.stamina.max}  HEAL: ${this.healCharges}`,
      `무기: ${weaponName}  |  비술(Q): ${riteName} (-${this.activeRite.interferenceCost}${this.riteCooldownTicks > 0 ? ` · CD ${this.riteCooldownTicks}f` : ''})`,
      `${resourceLabel}: ${Math.round(this.interference.current)}/${this.interference.max}${this.interference.isOverloaded ? ' [과부하 경직!]' : ''}${this.poiseBuffTicks > 0 ? ` [강인도 ${this.poiseBuffTicks}f]` : ''}  |  하늘: ${skyTag} (${Math.round(this.skyAlert.heat)})`,
      `가드 카운터: ${this.interference.guardCounterWindowFrames > 0 ? `${this.interference.guardCounterWindowFrames}f 준비 (J)` : '없음'}  |  상태: ${actionState}  |  티어: Lv.${this.astrolabeTier}`,
    ].join('\n');

    if (statusLines !== this.lastStatusStr) {
      this.lastStatusStr = statusLines;
      this.statusText.setText(statusLines);
    }
  }

  private publishStateSnapshot(): void {
    window.__AFTERGLOW_STATE__ = {
      scene: 'CombatLab',
      simulationTick: this.simulationTick,
      classId: this.activeClass.id,
      weaponId: this.activeWeapon.id,
      riteId: this.activeRite.id,
      astrolabeTier: this.astrolabeTier,
      lastAction: this.lastAction,
      player: {
        x: Math.round(this.player.x),
        y: Math.round(this.player.y),
        hp: this.playerHp,
        maxHp: this.playerMaxHp,
        stamina: Math.round(this.stamina.current),
        maxStamina: this.stamina.max,
        interference: Math.round(this.interference.current),
        maxInterference: this.interference.max,
        healCharges: this.healCharges,
        isDodging: this.isDodging,
        isDeflecting: this.isDeflecting,
        isGuarding: this.inputGuard,
        isOverloaded: this.interference.isOverloaded,
        poiseBuffTicks: this.poiseBuffTicks,
        guardCounterFrames: this.interference.guardCounterWindowFrames,
      },
      enemy: {
        id: AURIEL_DEF.id,
        x: Math.round(this.enemy.x),
        y: Math.round(this.enemy.y),
        hp: this.enemyHp,
        maxHp: this.enemyMaxHp,
        posture: this.enemyPosture,
        maxPosture: this.enemyMaxPosture,
        veilIntegrity: this.enemyVeil.currentIntegrity,
        maxVeil: this.enemyVeil.maxIntegrity,
        isVeilBroken: this.enemyVeil.isBroken,
        veilResistFrames: this.enemyVeil.disruptionResistanceRemainingFrames,
        totalVeilBreaks: this.enemyVeil.totalBreaksCount,
        isStaggered: this.enemyStaggerTicks > 0,
      },
      skyAlert: {
        stage: this.skyAlert.stage,
        heat: Math.round(this.skyAlert.heat),
        rainElectrifiesPuddles: this.skyAlert.rainElectrifiesPuddles,
        orbitalBeamActive: this.skyAlert.orbitalBeamActive,
      },
    };
  }

  update(_time: number, delta: number): void {
    // Advance hit-stop cleanly at 60Hz while Arcade Physics is paused (never increments simulationTick)
    if (this.hitStopTicks > 0) {
      this.hitStopAccumulatorMs += Math.min(delta, 50);
      while (this.hitStopAccumulatorMs >= FIXED_TICK_MS && this.hitStopTicks > 0) {
        this.hitStopAccumulatorMs -= FIXED_TICK_MS;
        this.hitStopTicks -= 1;
      }
      if (this.hitStopTicks === 0 && this.physics.world.isPaused) {
        this.hitStopAccumulatorMs = 0;
        this.physics.world.resume();
      }
    }

    for (let i = 0; i < this.classKeys.length; i++) {
      if (Phaser.Input.Keyboard.JustDown(this.classKeys[i]!)) {
        this.applyClass(i);
      }
    }

    this.inputLeft = this.keyA.isDown || this.cursors.left.isDown;
    this.inputRight = this.keyD.isDown || this.cursors.right.isDown;
    this.inputGuard = this.keyG.isDown && !this.isDodging && this.attackFrame < 0 && !this.riteCast;

    if (Phaser.Input.Keyboard.JustDown(this.keySpace)) this.inputBuffer.push('jump', this.simulationTick);
    if (Phaser.Input.Keyboard.JustDown(this.keyJ)) this.inputBuffer.push('light_attack', this.simulationTick);
    if (Phaser.Input.Keyboard.JustDown(this.keyK)) this.inputBuffer.push('heavy_attack', this.simulationTick);
    if (Phaser.Input.Keyboard.JustDown(this.keyL)) this.inputBuffer.push('deflect', this.simulationTick);
    if (Phaser.Input.Keyboard.JustDown(this.keyShift)) this.inputBuffer.push('dodge', this.simulationTick);
    if (Phaser.Input.Keyboard.JustDown(this.keyQ)) this.inputBuffer.push('rite', this.simulationTick);

    if (Phaser.Input.Keyboard.JustDown(this.keyR) && this.healCharges > 0 && this.playerHp < this.playerMaxHp) {
      this.healCharges -= 1;
      this.playerHp = Math.min(this.playerMaxHp, this.playerHp + 35);
      this.lastAction = 'heal_flask';
    }

    const f1Down = Phaser.Input.Keyboard.JustDown(this.keyF1);
    const mDown = Phaser.Input.Keyboard.JustDown(this.keyM);
    if (f1Down || mDown) {
      this.astrolabeTier = ((this.astrolabeTier + 1) % 4) as AstrolabeTier;
      this.lastAction = `astrolabe_tier:${this.astrolabeTier}`;
    }

    const f2Down = Phaser.Input.Keyboard.JustDown(this.keyF2);
    const nDown = Phaser.Input.Keyboard.JustDown(this.keyN);
    if (f2Down || nDown) {
      this.skyAlert = cycleSkyStageDebug(this.skyAlert);
      this.lastAction = `sky_alert:${this.skyAlert.stage}`;
    }

    if (Phaser.Input.Keyboard.JustDown(this.keyReset)) {
      this.resetLabState();
    }

    this.refreshVisuals();
    this.refreshHudText();
    this.publishStateSnapshot();
  }

  private stepCombatTick(): void {
    this.simulationTick += 1;

    this.stamina = tickStamina(this.stamina, 60);
    this.interference = tickInterferenceTimers(this.interference);
    if (!this.interference.isOverloaded && this.attackFrame < 0 && !this.riteCast) {
      this.interference = tickPassiveDecay(this.interference, 1 / 60, 4, 1.0);
    }
    this.enemyVeil = tickVeilBreak(this.enemyVeil);
    this.skyAlert = tickSkyAlert(this.skyAlert);
    if (this.skyAlert.stage === 'grace' || this.skyAlert.heat > 0) {
      this.skyAlert = tickSkyDecay(this.skyAlert, 1 / 60, 0.8);
    }

    if (this.enemyHitFlashTicks > 0) this.enemyHitFlashTicks -= 1;
    if (this.poiseBuffTicks > 0) this.poiseBuffTicks -= 1;
    if (this.riteCooldownTicks > 0) this.riteCooldownTicks -= 1;
    if (this.deflectCooldownTicks > 0) this.deflectCooldownTicks -= 1;
    if (this.dodgeCooldownTicks > 0) this.dodgeCooldownTicks -= 1;
    if (this.puddleHazardCooldown > 0) this.puddleHazardCooldown -= 1;
    if (this.beamHazardCooldown > 0) this.beamHazardCooldown -= 1;

    if (this.enemyStaggerTicks > 0) {
      this.enemyStaggerTicks -= 1;
      if (this.enemyStaggerTicks === 0 && this.enemyHp > 0) {
        this.enemyPosture = this.enemyMaxPosture;
      }
    }

    if (this.aoeFadeTicks > 0) {
      this.aoeFadeTicks -= 1;
      if (this.aoeEffect) {
        this.aoeEffect.setAlpha(this.aoeFadeTicks / 16);
        if (this.aoeFadeTicks === 0) this.aoeEffect.setVisible(false);
      }
    }

    if (this.deflectRemainingTicks > 0) {
      this.deflectRemainingTicks -= 1;
      if (this.deflectRemainingTicks === 0) this.isDeflecting = false;
    }

    if (this.isDodging) {
      this.dodgeRemainingTicks -= 1;
      if (this.dodgeRemainingTicks <= 0) {
        this.isDodging = false;
        this.player.setMaxVelocity(WALK_MAX_SPEED, 950);
        this.player.setDragX(WALK_DRAG);
        this.player.setAlpha(1);
      }
    }

    const body = this.getPlayerBody();
    if (body.blocked.down) {
      this.coyoteFramesRemaining = PLATFORM_METRICS.coyoteFrames;
    } else if (this.coyoteFramesRemaining > 0) {
      this.coyoteFramesRemaining -= 1;
    }

    // Horizontal movement locked to 60Hz worldstep
    if (!this.isDodging) {
      const canMove = !this.interference.isOverloaded && !this.riteCast;
      if (canMove && this.inputLeft) {
        this.player.setAccelerationX(this.inputGuard ? -WALK_ACCEL * 0.45 : -WALK_ACCEL);
        this.facing = -1;
      } else if (canMove && this.inputRight) {
        this.player.setAccelerationX(this.inputGuard ? WALK_ACCEL * 0.45 : WALK_ACCEL);
        this.facing = 1;
      } else {
        this.player.setAccelerationX(0);
      }
    }

    this.stepEnvironmentalHazards();
    this.stepActiveProjectile();
    this.stepRiteCast();

    if (!this.interference.isOverloaded && !this.riteCast) {
      const canAct = this.attackFrame < 0 && !this.isDodging;
      const action = this.inputBuffer.consume(this.simulationTick, (act) => {
        if (act === 'jump') return !this.isDodging && this.coyoteFramesRemaining > 0;
        if (act === 'dodge') {
          return (
            canAct &&
            this.dodgeCooldownTicks === 0 &&
            canAffordStamina(this.stamina, STAMINA_CONFIG.dodgeCost)
          );
        }
        if (act === 'deflect') return canAct && this.deflectCooldownTicks === 0;
        if (act === 'rite') return canAct && this.riteCooldownTicks === 0;
        if (act === 'light_attack') {
          const spec =
            this.interference.guardCounterWindowFrames > 0
              ? this.activeWeapon.guardCounter
              : this.activeWeapon.lightAttack;
          return canAct && canAffordStamina(this.stamina, spec.staminaCost);
        }
        if (act === 'heavy_attack') {
          return canAct && canAffordStamina(this.stamina, this.activeWeapon.heavyAttack.staminaCost);
        }
        return canAct;
      });

      if (action === 'jump') {
        this.player.setVelocityY(PLATFORM_METRICS.jumpVelocityPxPerSec);
        this.coyoteFramesRemaining = 0;
        this.lastAction = 'jump';
      } else if (action === 'dodge') {
        const spent = spendStamina(this.stamina, STAMINA_CONFIG.dodgeCost);
        if (spent.ok) {
          this.stamina = spent.next;
          this.isDodging = true;
          this.dodgeRemainingTicks = DODGE_INVULN_TICKS;
          this.dodgeCooldownTicks = DODGE_COOLDOWN_TICKS;
          this.player.setMaxVelocity(DODGE_MAX_SPEED, 950);
          this.player.setDragX(0);
          this.player.setAccelerationX(0);
          this.player.setVelocityX(this.facing * DODGE_SPEED);
          this.player.setAlpha(0.55);
          this.lastAction = 'dodge';
        }
      } else if (action === 'deflect') {
        this.isDeflecting = true;
        this.deflectRemainingTicks = DEFLECT_ACTIVE_TICKS;
        this.deflectCooldownTicks = DEFLECT_COOLDOWN_TICKS;
        const dist2d = Phaser.Math.Distance.Between(this.player.x, this.player.y, this.enemy.x, this.enemy.y);
        if (dist2d <= DEFLECT_RANGE_PX && this.enemyHp > 0) {
          const deflectRes = resolveEnemyHit({
            rawDamage: 18,
            damageKind: 'physical',
            parryable: true,
            playerHp: this.playerHp,
            playerMaxHp: this.playerMaxHp,
            playerRadiationResist: this.activeClass.radiationResist,
            isInvulnerable: false,
            isDeflecting: true,
            isGuarding: false,
            playerInterference: this.interference,
            playerStamina: this.stamina,
            enemyVeil: this.enemyVeil,
            classVeilBreakMultiplier: this.activeClass.veilBreakMultiplier,
          });
          this.interference = deflectRes.nextPlayerInterference;
          this.playerHp = deflectRes.nextPlayerHp;
          if (deflectRes.nextEnemyVeil) {
            this.enemyVeil = deflectRes.nextEnemyVeil;
          }
          if (deflectRes.deflectOutcome) {
            this.enemyPosture = Math.max(0, this.enemyPosture - deflectRes.deflectOutcome.bonusPostureDamage);
            if (this.enemyPosture === 0 && this.enemyStaggerTicks === 0) {
              this.enemyStaggerTicks = ENEMY_STAGGER_TICKS;
            }
          }
          this.enemyHitFlashTicks = 8;
          this.triggerHitStop(deflectRes.hitStopFrames);
          this.lastAction = deflectRes.enemyVeilOutcome?.justBroke ? 'deflect_veil_break' : 'deflect_hit';
        } else {
          // Whiffing deflect outside 2D range grants NO free Guard Counter window
          this.lastAction = 'deflect_whiff';
        }
      } else if (action === 'rite') {
        const canSpendInt = this.interference.current >= this.activeRite.interferenceCost;
        const pureHealAtFull =
          this.activeRite.kind === 'heal' &&
          this.activeRite.hpDamage === 0 &&
          this.activeRite.veilDamage === 0 &&
          this.playerHp >= this.playerMaxHp;
        if (canSpendInt && !pureHealAtFull) {
          this.riteCast = { rite: this.activeRite, elapsedFrames: 0, executed: false };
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
        const stamRes = spendStamina(this.stamina, this.currentAttack.staminaCost);
        if (stamRes.ok) {
          this.stamina = stamRes.next;
          this.attackFrame = 0;
          this.attackHasHit = false;
          this.lastAction = `attack:${this.attackKind}`;
        }
      }
    }

    this.stepMeleeAttack();
  }

  private stepEnvironmentalHazards(): void {
    // Electrified rain puddle hazard during Gaze / Pruning
    if (isPuddleElectrified(this.skyAlert) && this.puddleHazardCooldown === 0) {
      const inPuddleX = Math.abs(this.player.x - PUDDLE_X) <= PUDDLE_WIDTH / 2;
      const nearFloor = this.player.y >= 620;
      if (inPuddleX && nearFloor) {
        const res = resolveEnemyHit({
          rawDamage: 8,
          damageKind: 'radiation',
          parryable: false,
          playerHp: this.playerHp,
          playerMaxHp: this.playerMaxHp,
          playerRadiationResist: this.activeClass.radiationResist,
          isInvulnerable: this.isDodging,
          isDeflecting: false,
          isGuarding: false,
          playerInterference: this.interference,
          playerStamina: this.stamina,
        });
        this.playerHp = Math.max(1, res.nextPlayerHp);
        this.puddleHazardCooldown = 45;
      }
    }

    // Sweeping orbital thermal beam hazard during Pruning
    if (this.skyAlert.stage === 'pruning') {
      const ratio = getBeamTelegraphRatio(this.skyAlert);
      if (!isBeamActive(this.skyAlert) && ratio < 0.8) {
        // Slowly tracks player during early lock-on telegraph
        this.beamX += Math.sign(this.player.x - this.beamX) * Math.min(2.2, Math.abs(this.player.x - this.beamX));
      }
      if (isBeamActive(this.skyAlert) && this.beamHazardCooldown === 0) {
        if (Math.abs(this.player.x - this.beamX) <= 44) {
          const res = resolveEnemyHit({
            rawDamage: 14,
            damageKind: 'orbital_beam',
            parryable: false,
            playerHp: this.playerHp,
            playerMaxHp: this.playerMaxHp,
            playerRadiationResist: this.activeClass.radiationResist,
            isInvulnerable: this.isDodging,
            isDeflecting: false,
            isGuarding: false,
            playerInterference: this.interference,
            playerStamina: this.stamina,
          });
          this.playerHp = Math.max(1, res.nextPlayerHp);
          this.beamHazardCooldown = 20;
        }
      }
    }
  }

  private stepRiteCast(): void {
    if (!this.riteCast) return;
    const cast = this.riteCast;
    cast.elapsedFrames += 1;

    if (!cast.executed && cast.elapsedFrames >= cast.rite.castFrames) {
      cast.executed = true;
      this.executeRitePayload(cast.rite);
    }

    if (cast.elapsedFrames >= cast.rite.castFrames + cast.rite.recoveryFrames) {
      this.riteCast = null;
    }
  }

  private executeRitePayload(rite: RiteDef): void {
    if (rite.kind === 'blink_slash') {
      const blinkDestX = Phaser.Math.Clamp(this.player.x + this.facing * rite.rangePx, 40, 1240);
      this.player.setX(blinkDestX);
    }

    if (rite.kind === 'projectile') {
      // Spend interference upfront and launch physical lance projectile
      const preview = resolveRiteEffect({
        rite,
        distancePx: Number.POSITIVE_INFINITY,
        classVeilBreakMultiplier: this.activeClass.veilBreakMultiplier,
        playerHp: this.playerHp,
        playerMaxHp: this.playerMaxHp,
        playerInterference: this.interference,
        targetHp: this.enemyHp,
        targetPosture: this.enemyPosture,
        targetVeil: this.enemyVeil,
      });
      if (!preview.castSucceeded) return;
      this.interference = preview.nextPlayerInterference;
      this.riteCooldownTicks = rite.cooldownFrames;

      if (this.activeProjectile) {
        this.activeProjectile.rect.destroy();
      }
      const rect = this.add
        .rectangle(this.player.x + this.facing * 24, this.player.y - 8, 34, 8, 0x7dd3fc, 0.95)
        .setStrokeStyle(1, 0xffffff);
      this.activeProjectile = {
        rect,
        vx: this.facing * 12,
        remainingDistance: rite.rangePx,
        rite,
        hit: false,
      };
      this.lastAction = `rite_fired:${rite.id}`;
      return;
    }

    const dist2d = Phaser.Math.Distance.Between(this.player.x, this.player.y, this.enemy.x, this.enemy.y);
    const res = resolveRiteEffect({
      rite,
      distancePx: dist2d,
      classVeilBreakMultiplier: this.activeClass.veilBreakMultiplier,
      playerHp: this.playerHp,
      playerMaxHp: this.playerMaxHp,
      playerInterference: this.interference,
      targetHp: this.enemyHp,
      targetPosture: this.enemyPosture,
      targetVeil: this.enemyVeil,
    });

    if (!res.castSucceeded) return;

    this.interference = res.nextPlayerInterference;
    this.playerHp = res.nextPlayerHp;
    this.poiseBuffTicks = Math.max(this.poiseBuffTicks, res.poiseFramesGranted);
    this.riteCooldownTicks = rite.cooldownFrames;

    if (rite.category === 'forbidden_rite') {
      this.skyAlert = escalateSkyHeat(this.skyAlert, 6);
    }

    if (res.targetInRange) {
      this.enemyHp = res.nextTargetHp;
      this.enemyPosture = res.nextTargetPosture;
      this.enemyVeil = res.nextTargetVeil;
      this.enemyHitFlashTicks = 8;
      if (res.postureBroken && this.enemyStaggerTicks === 0) {
        this.enemyStaggerTicks = ENEMY_STAGGER_TICKS;
      }
      if (res.hitStopFrames > 0) {
        this.triggerHitStop(res.hitStopFrames);
      }
    }

    const radius = Math.max(48, rite.aoeRadiusPx);
    const ringColor = rite.kind === 'heal' ? 0xfbbf24 : rite.kind === 'poise_buff' ? 0x94a3b8 : 0x38bdf8;
    if (!this.aoeEffect) {
      this.aoeEffect = this.add.circle(this.player.x, this.player.y, radius, ringColor, 0.16).setStrokeStyle(2, ringColor);
    } else {
      this.aoeEffect
        .setPosition(this.player.x, this.player.y)
        .setRadius(radius)
        .setFillStyle(ringColor, 0.16)
        .setStrokeStyle(2, ringColor)
        .setAlpha(1)
        .setVisible(true);
    }
    this.aoeFadeTicks = 16;
    this.lastAction = res.veilOutcome?.justBroke ? `rite_veil_break:${rite.id}` : `rite_exec:${rite.id}`;
  }

  private stepActiveProjectile(): void {
    const proj = this.activeProjectile;
    if (!proj) return;

    proj.rect.x += proj.vx;
    proj.remainingDistance -= Math.abs(proj.vx);

    if (!proj.hit && this.enemyHp > 0) {
      const pBounds = proj.rect.getBounds();
      const eBounds = this.enemy.getBounds();
      if (Phaser.Geom.Intersects.RectangleToRectangle(pBounds, eBounds)) {
        proj.hit = true;
        // Apply payload with zero cost (cost already paid on launch)
        const zeroCostRite: RiteDef = { ...proj.rite, interferenceCost: 0 };
        const res = resolveRiteEffect({
          rite: zeroCostRite,
          distancePx: 0,
          classVeilBreakMultiplier: this.activeClass.veilBreakMultiplier,
          playerHp: this.playerHp,
          playerMaxHp: this.playerMaxHp,
          playerInterference: this.interference,
          targetHp: this.enemyHp,
          targetPosture: this.enemyPosture,
          targetVeil: this.enemyVeil,
        });
        this.enemyHp = res.nextTargetHp;
        this.enemyPosture = res.nextTargetPosture;
        this.enemyVeil = res.nextTargetVeil;
        this.enemyHitFlashTicks = 8;
        if (res.postureBroken && this.enemyStaggerTicks === 0) {
          this.enemyStaggerTicks = ENEMY_STAGGER_TICKS;
        }
        if (res.hitStopFrames > 0) {
          this.triggerHitStop(res.hitStopFrames);
        }
        this.lastAction = res.veilOutcome?.justBroke ? 'projectile_veil_break' : 'projectile_hit';
      }
    }

    if (proj.hit || proj.remainingDistance <= 0 || proj.rect.x < 0 || proj.rect.x > 1280) {
      proj.rect.destroy();
      this.activeProjectile = null;
    }
  }

  private stepMeleeAttack(): void {
    if (this.attackFrame < 0) return;

    const phase = getAttackPhase(this.currentAttack, this.attackFrame);
    if (isHitboxActive(this.currentAttack, this.attackFrame)) {
      const reach = this.activeWeapon.reachPx;
      const w = this.attackKind === 'heavy' ? Math.round(reach * 1.15) : reach;
      const px = this.player.x + this.facing * Math.round(w * 0.62);
      this.hitboxScratch.setTo(px - w / 2, this.player.y - 36, w, 54);

      const boxColor =
        this.attackKind === 'guard_counter' ? 0xfbbf24 : this.attackKind === 'heavy' ? 0xf97316 : 0x38bdf8;
      if (!this.debugHitbox) {
        this.debugHitbox = this.add
          .rectangle(px, this.player.y - 9, w, 54, boxColor, 0.22)
          .setStrokeStyle(2, boxColor);
      } else {
        this.debugHitbox.setSize(w, 54).setFillStyle(boxColor, 0.22).setStrokeStyle(2, boxColor);
      }
      this.debugHitbox.setPosition(px, this.player.y - 9).setVisible(true);

      const enemyBounds = this.enemy.getBounds();
      if (
        !this.attackHasHit &&
        this.enemyHp > 0 &&
        Phaser.Geom.Intersects.RectangleToRectangle(this.hitboxScratch, enemyBounds)
      ) {
        const appliesToLight =
          this.activeClass.veilBreakAppliesTo === undefined
            ? false
            : this.activeClass.veilBreakAppliesTo.includes('light');

        const hit = resolvePlayerHit({
          attackKind: this.attackKind,
          baseDamage: this.currentAttack.damage,
          basePostureDamage: this.currentAttack.postureDamage,
          baseVeilDamage: this.currentAttack.veilDamage,
          interferenceGain: this.currentAttack.interferenceGain,
          classVeilBreakMultiplier: this.activeClass.veilBreakMultiplier,
          classCritMultiplier: this.activeClass.critMultiplier,
          isBackstabOrStaggered: this.enemyStaggerTicks > 0,
          applyVeilBonusOnLight: appliesToLight,
          targetHp: this.enemyHp,
          targetPosture: this.enemyPosture,
          targetMaxPosture: this.enemyMaxPosture,
          targetVeil: this.enemyVeil,
          playerHp: this.playerHp,
          playerMaxHp: this.playerMaxHp,
          playerInterference: this.interference,
        });

        this.enemyHp = hit.nextTargetHp;
        this.enemyPosture = hit.nextTargetPosture;
        this.enemyVeil = hit.nextTargetVeil;
        this.playerHp = hit.nextPlayerHp;
        this.interference = hit.nextPlayerInterference;
        this.enemyHitFlashTicks = 8;

        if (hit.postureBroken && this.enemyStaggerTicks === 0) {
          this.enemyStaggerTicks = ENEMY_STAGGER_TICKS;
        }
        this.triggerHitStop(hit.hitStopFrames);
        this.attackHasHit = true;
        this.lastAction = hit.veilOutcome.justBroke
          ? 'melee_veil_break'
          : hit.isCritical
            ? 'melee_crit_hit'
            : 'melee_hit';
      }
    } else if (this.debugHitbox) {
      this.debugHitbox.setVisible(false);
    }

    this.attackFrame += 1;
    if (phase === 'complete' || this.attackFrame >= getTotalAttackFrames(this.currentAttack)) {
      this.attackFrame = -1;
      this.debugHitbox?.setVisible(false);
    }
  }
}
