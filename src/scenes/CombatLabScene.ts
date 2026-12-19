import Phaser from 'phaser';
import {
  resolvePlayerHit,
  resolveRiteEffect,
} from '../domain/combat/HitResolver';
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
import { PlayerController } from '../gameplay/player/PlayerController';
import {
  getBossAnimKey,
  getBossTextureKey,
  GOTHIC_PALETTE,
  resolveZoneTilesetKey,
} from '../gameplay/vfx/GothicTileIndices';
import { GothicVfxManager } from '../gameplay/vfx/GothicVfx';
import {
  applyPhaser4LightingSafe,
  ParallaxLightingController,
} from '../gameplay/vfx/ParallaxLighting';
import { GothicAudioEngine } from '../infrastructure/audio/GothicAudioEngine';
import {
  InputManager,
  type InputFrameSnapshot,
} from '../infrastructure/input/InputManager';
import { TouchControlsOverlay } from '../ui/TouchControlsOverlay';
import {
  COMBAT_LAB_SCENE_KEY,
  TITLE_CLASS_SELECT_SCENE_KEY,
} from './BootScene';
import { AUDIO_REGISTRY_KEY } from './TitleClassSelectScene';
import classesData from '../data/progression/starting-classes.json';
import enemiesData from '../data/enemies/vertical-slice-enemies.json';
import diagnosticTiers from '../data/lore/astrolabe-diagnostic-tiers.json';
import worldGraphData from '../data/world/world-graph.json';

export interface AfterglowLabStateSnapshot {
  readonly scene: string;
  readonly simulationTick: number;
  readonly classId: string;
  readonly weaponId: string;
  readonly riteId: string;
  readonly astrolabeTier: AstrolabeTier;
  readonly activeDevice: 'kbm' | 'gamepad' | 'touch';
  readonly touchUiVisible: boolean;
  readonly isFloating: boolean;
  readonly comboStep: number;
  readonly lastAttackKind: string;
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
    readonly isRiposteVulnerable: boolean;
  };
  readonly skyAlert: {
    readonly stage: SkyAlertState['stage'];
    readonly heat: number;
    readonly rainElectrifiesPuddles: boolean;
    readonly orbitalBeamActive: boolean;
  };
}

export interface CombatLabDebugApi {
  readonly reset: () => void;
  readonly switchClass: (classId: string) => void;
  readonly cycleTier: () => void;
  readonly cycleSkyAlert: () => void;
}

declare global {
  interface Window {
    __AFTERGLOW_STATE__?: AfterglowLabStateSnapshot;
    __AFTERGLOW_LAB__?: CombatLabDebugApi;
  }
}

const CLASSES = classesData.classes as ReadonlyArray<{
  readonly id: string;
  readonly nameKo: string;
}>;
const PLATFORM_METRICS = worldGraphData.platformingMetrics;
const AURIEL_DEF = enemiesData.bosses.find((b) => b.id === 'auriel_warden_04') ?? enemiesData.bosses[0]!;
const AURIEL_LORE =
  diagnosticTiers.entries.find((e) => e.id === 'auriel_warden_04') ?? diagnosticTiers.entries[0]!;

const PLAYER_SPAWN_X = 180;
const PLAYER_SPAWN_Y = 640;
const ENEMY_SPAWN_X = 900;
const ENEMY_SPAWN_Y = 676;
const ENEMY_BODY_W = 56;
const ENEMY_BODY_H = 112;
const ENEMY_STAGGER_TICKS = 150;
const DEFLECT_RANGE_PX = 145;
const PUDDLE_X = 550;
const PUDDLE_Y = 673;
const PUDDLE_WIDTH = 180;
const PUDDLE_HEIGHT = 10;
const FIXED_TICK_MS = 1000 / 60;

/**
 * CombatLabScene — Real-Sprite & Parallax Combat Calibration Arena.
 * Uses `PlayerController`, `boss_auriel_warden_04` sprite, `ParallaxLightingController`,
 * `GothicVfxManager`, `GothicAudioEngine`, and `InputManager` universal PC controls
 * (`WASD`, `Space`, `Shift`, `Mouse0`/`F`, `C`/`Mouse1`, `Mouse2`/`V`, `Q`, `R`, `F1`, `F2`, `Backspace`).
 */
export class CombatLabScene extends Phaser.Scene {
  private audio!: GothicAudioEngine;
  private detachAutoUnlock: (() => void) | null = null;
  private inputManager!: InputManager;
  private touchControls!: TouchControlsOverlay;
  private parallax!: ParallaxLightingController;
  private vfx!: GothicVfxManager;
  private player!: PlayerController;

  private enemySprite!: Phaser.GameObjects.Sprite;
  private enemyLabel!: Phaser.GameObjects.Text;
  private puddleZone!: Phaser.GameObjects.Sprite;
  private puddleArcGraphics!: Phaser.GameObjects.Graphics;
  private beamTelegraph!: Phaser.GameObjects.Sprite;
  private beamGroundSigil: Phaser.GameObjects.Sprite | null = null;
  private platformVisuals: Phaser.GameObjects.TileSprite[] = [];
  private belowFloorBackdrop: Phaser.GameObjects.Graphics | null = null;
  private platformGroup!: Phaser.Physics.Arcade.StaticGroup;

  private titleText!: Phaser.GameObjects.Text;
  private subtitleText!: Phaser.GameObjects.Text;
  private statusText!: Phaser.GameObjects.Text;
  private enemyHpText!: Phaser.GameObjects.Text;
  private controlsHelpText!: Phaser.GameObjects.Text;
  private backBtnText!: Phaser.GameObjects.Text;

  private keyF2?: Phaser.Input.Keyboard.Key;
  private keyReset?: Phaser.Input.Keyboard.Key;
  private keyEsc?: Phaser.Input.Keyboard.Key;
  private classKeys: Phaser.Input.Keyboard.Key[] = [];

  private classIndex = 0;
  private astrolabeTier: AstrolabeTier = 0;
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
  private enemyRiposteConsumed = false;
  private totalEnemyVeilBreaks = 0;
  private enemyHitFlashTicks = 0;
  private enemyAttackCycleTick = 0;
  private enemyAttackActiveTicks = 0;
  private enemySwingHitResolved = false;

  private skyAlert: SkyAlertState = createSkyAlertState(0);
  private puddleHazardCooldown = 0;
  private beamHazardCooldown = 0;
  private beamX = 640;

  private simulationTick = 0;
  private simTimeSec = 0;
  private hitStopTicks = 0;
  private hitStopAccumulatorMs = 0;
  private lastSwingIdHit = -1;
  private lastDeflectProcessedTick = -1;
  private activeDevice: 'kbm' | 'gamepad' | 'touch' = 'kbm';
  private lastAction = 'reset';
  private currentEnemyAnim = '';
  private cleanedUp = false;

  private readonly enemyHurtbox = new Phaser.Geom.Rectangle(
    ENEMY_SPAWN_X - ENEMY_BODY_W / 2,
    ENEMY_SPAWN_Y - ENEMY_BODY_H,
    ENEMY_BODY_W,
    ENEMY_BODY_H,
  );

  constructor() {
    super({ key: COMBAT_LAB_SCENE_KEY });
  }

  public init(): void {
    this.cleanedUp = false;
    this.simulationTick = 0;
    this.simTimeSec = 0;
    this.hitStopTicks = 0;
    this.hitStopAccumulatorMs = 0;
    this.lastSwingIdHit = -1;
    this.lastDeflectProcessedTick = -1;
    this.platformVisuals = [];
    this.classKeys = [];
  }

  public create(): void {
    this.cameras.main.setBackgroundColor('#0b0e14');
    this.physics.world.setBounds(0, 0, 1280, 720);
    this.physics.world.gravity.y = PLATFORM_METRICS.gravityPxPerSec2;

    const existingAudio = this.registry.get(AUDIO_REGISTRY_KEY) as GothicAudioEngine | undefined;
    this.audio = existingAudio ?? new GothicAudioEngine();
    if (!existingAudio) {
      this.registry.set(AUDIO_REGISTRY_KEY, this.audio);
    }
    this.detachAutoUnlock = this.audio.attachAutoUnlock();
    this.audio.setMusicState('causeway', 0.8);

    this.inputManager = new InputManager({ targetElement: this.game.canvas });
    this.touchControls = new TouchControlsOverlay({
      container: '#game',
      inputManager: this.inputManager,
    });

    this.parallax = new ParallaxLightingController(this, {
      worldWidth: 1280,
      worldHeight: 720,
      indoor: false,
      zone: 'OUTER_CAUSEWAY',
      enableVignette: false,
    });
    this.vfx = new GothicVfxManager(this, 38);

    this.buildArenaGeometry();
    this.parallax.addTorchLight(ENEMY_SPAWN_X - 40, ENEMY_SPAWN_Y - 120, {
      radius: 360,
      color: 0xffe4b5,
      intensity: 1.9,
      flicker: true,
      glowRadius: 56,
      glowAlpha: 0.26,
    });
    this.parallax.addTorchLight(PLAYER_SPAWN_X + 60, PLAYER_SPAWN_Y - 90, {
      radius: 320,
      color: GOTHIC_PALETTE.amberTorch,
      intensity: 1.6,
      flicker: true,
      glowRadius: 48,
      glowAlpha: 0.22,
    });

    this.player = new PlayerController(this, {
      x: PLAYER_SPAWN_X,
      y: PLAYER_SPAWN_Y,
      classId: CLASSES[this.classIndex]!.id,
      vfx: this.vfx,
      audio: this.audio,
      depth: 25,
      onForbiddenRiteCast: (delta) => {
        this.skyAlert = escalateSkyHeat(this.skyAlert, delta);
        this.audio.setSkyAmbience(this.skyAlert.stage);
      },
    });
    this.physics.add.collider(this.player.sprite, this.platformGroup);

    this.spawnDummyBoss();
    this.createLabTexts();
    this.bindLabKeys();

    if (typeof window !== 'undefined') {
      window.__AFTERGLOW_LAB__ = Object.freeze({
        reset: () => this.resetLabState(),
        switchClass: (classId: string) => {
          const idx = CLASSES.findIndex((c) => c.id === classId);
          if (idx >= 0) {
            this.classIndex = idx;
            this.player.switchClass(classId);
            this.lastAction = `class:${classId}`;
          }
        },
        cycleTier: () => this.cycleTier(),
        cycleSkyAlert: () => this.cycleSkyAlert(),
      });
    }

    this.physics.world.on('worldstep', this.handleWorldStep, this);
    this.scale.on(Phaser.Scale.Events.RESIZE, this.handleScaleResize, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.handleShutdown, this);
    this.events.once(Phaser.Scenes.Events.DESTROY, this.handleShutdown, this);

    this.resetLabState();
    this.handleScaleResize();
    this.refreshVisuals();
    this.refreshHudText();
    this.updatePortraitCameraFraming();
    this.publishStateSnapshot();
  }

  private updatePortraitCameraFraming(): void {
    const w = this.scale.width || 1280;
    const h = this.scale.height || 720;
    if (w < h) {
      const midX = Math.max(540, Math.min(740, (this.player.sprite.x + ENEMY_SPAWN_X) * 0.5));
      this.cameras.main.centerOn(midX, 360);
    }
  }

  private buildArenaGeometry(): void {
    this.platformGroup = this.physics.add.staticGroup();
    const tilesetKey = resolveZoneTilesetKey('OUTER_CAUSEWAY');
    let platTexKey = tilesetKey;
    if (!this.textures.exists(platTexKey)) {
      platTexKey = '__lab_stone_tile__';
      if (!this.textures.exists(platTexKey)) {
        const g = this.make.graphics({ x: 0, y: 0 }, false);
        g.fillStyle(0x2d323e, 1).fillRect(0, 0, 64, 64);
        g.lineStyle(1, 0x475569, 0.45).strokeRect(0, 0, 64, 64);
        g.generateTexture(platTexKey, 64, 64);
        g.destroy();
      }
    }

    const addStonePlatform = (cx: number, topY: number, w: number, h: number): void => {
      const ts = this.add
        .tileSprite(cx - w / 2, topY, w, h, platTexKey)
        .setOrigin(0, 0)
        .setDepth(8);
      this.physics.add.existing(ts, true);
      this.platformGroup.add(ts);
      applyPhaser4LightingSafe(this, ts, true);
      this.platformVisuals.push(ts);
    };

    // Main floor (y=676..720) + 2 jump calibration platforms (562 & 454)
    addStonePlatform(640, 676, 1280, 44);
    addStonePlatform(470, 562, 358, 16);
    addStonePlatform(920, 454, 282, 16);

    // Subterranean stone foundation & abyssal fade below y=720 for tall portrait viewports
    const foundation = this.add
      .tileSprite(-400, 720, 2080, 960, platTexKey)
      .setOrigin(0, 0)
      .setDepth(7)
      .setTint(0x161922);
    this.platformVisuals.push(foundation);
    this.belowFloorBackdrop = this.add.graphics().setDepth(7.5);
    this.belowFloorBackdrop.fillGradientStyle(0x0b0e14, 0x0b0e14, 0x0b0e14, 0x0b0e14, 0.25, 0.25, 1, 1);
    this.belowFloorBackdrop.fillRect(-400, 720, 2080, 280);
    this.belowFloorBackdrop.fillStyle(0x0b0e14, 1);
    this.belowFloorBackdrop.fillRect(-400, 980, 2080, 2400);

    // Texture-backed rain puddle & orbital beam telegraph sprites
    if (!this.textures.exists('__lab_rain_puddle__')) {
      const pg = this.make.graphics({ x: 0, y: 0 }, false);
      pg.fillStyle(0x16324f, 0.78).fillEllipse(PUDDLE_WIDTH / 2, 9, PUDDLE_WIDTH - 6, Math.max(12, PUDDLE_HEIGHT + 4));
      pg.lineStyle(1.5, 0x67e8f9, 0.7).strokeEllipse(PUDDLE_WIDTH / 2, 9, PUDDLE_WIDTH - 18, Math.max(9, PUDDLE_HEIGHT));
      pg.lineStyle(1, 0xbae6fd, 0.55).strokeEllipse(PUDDLE_WIDTH / 2, 9, PUDDLE_WIDTH * 0.62, 7);
      pg.generateTexture('__lab_rain_puddle__', PUDDLE_WIDTH, 18);
      pg.destroy();
    }
    if (!this.textures.exists('__lab_orbital_beam__')) {
      const bg = this.make.graphics({ x: 0, y: 0 }, false);
      bg.fillStyle(0xdc2626, 0.28).fillRect(0, 0, 64, 660);
      bg.fillStyle(0xfbbf24, 0.45).fillRect(18, 0, 28, 660);
      bg.fillStyle(0xfef9c3, 0.92).fillRect(26, 0, 12, 660);
      bg.generateTexture('__lab_orbital_beam__', 64, 660);
      bg.destroy();
    }

    this.puddleZone = this.add
      .sprite(PUDDLE_X, PUDDLE_Y, '__lab_rain_puddle__')
      .setOrigin(0.5, 0.5)
      .setDepth(12);
    applyPhaser4LightingSafe(this, this.puddleZone, true);
    this.puddleArcGraphics = this.add.graphics().setDepth(13);

    this.beamTelegraph = this.add
      .sprite(this.beamX, 346, '__lab_orbital_beam__')
      .setOrigin(0.5, 0.5)
      .setDepth(15)
      .setVisible(false);

    const sigilTex = this.textures.exists('seraph_halo') ? 'seraph_halo' : '__lab_rain_puddle__';
    this.beamGroundSigil = this.add
      .sprite(this.beamX, 668, sigilTex)
      .setOrigin(0.5, 0.5)
      .setScale(1.15, 0.28)
      .setDepth(14)
      .setVisible(false);
    applyPhaser4LightingSafe(this, this.beamGroundSigil, true);
  }

  private spawnDummyBoss(): void {
    const texKey = getBossTextureKey(AURIEL_DEF.id);
    const fallback = this.textures.exists(texKey) ? texKey : '__missing__';
    this.enemySprite = this.add
      .sprite(ENEMY_SPAWN_X, ENEMY_SPAWN_Y, fallback)
      .setOrigin(0.5, 0.92)
      .setFlipX(true)
      .setDepth(22);
    applyPhaser4LightingSafe(this, this.enemySprite, true);

    this.enemyLabel = this.add
      .text(ENEMY_SPAWN_X, ENEMY_SPAWN_Y - 150, '', {
        fontFamily: 'AfterglowSerif, Georgia, serif',
        fontSize: '14px',
        color: '#f3d58d',
        stroke: '#090b10',
        strokeThickness: 3,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(30);
  }

  private createLabTexts(): void {
    this.titleText = this.add
      .text(24, 16, '', {
        fontFamily: 'AfterglowSerif, Georgia, serif',
        fontSize: '20px',
        color: '#f0dfba',
        backgroundColor: 'rgba(10, 10, 16, 0.84)',
        padding: { left: 10, right: 12, top: 5, bottom: 4 },
        stroke: '#090b10',
        strokeThickness: 3,
      })
      .setScrollFactor(0)
      .setDepth(60);

    this.subtitleText = this.add
      .text(24, 52, '', {
        fontFamily: 'AfterglowSans, sans-serif',
        fontSize: '12px',
        color: '#d8ceb8',
        backgroundColor: 'rgba(10, 10, 16, 0.80)',
        padding: { left: 10, right: 10, top: 4, bottom: 4 },
        stroke: '#090b10',
        strokeThickness: 2,
      })
      .setScrollFactor(0)
      .setDepth(60);

    this.statusText = this.add
      .text(24, 84, '', {
        fontFamily: 'AfterglowSans, monospace',
        fontSize: '13px',
        color: '#efe6d0',
        backgroundColor: 'rgba(10, 10, 16, 0.82)',
        padding: { left: 10, right: 12, top: 7, bottom: 7 },
        stroke: '#090b10',
        strokeThickness: 2,
        lineSpacing: 6,
      })
      .setScrollFactor(0)
      .setDepth(60);

    this.enemyHpText = this.add
      .text(1256, 56, '', {
        fontFamily: 'AfterglowSerif, Georgia, serif',
        fontSize: '13px',
        color: '#f0cb82',
        backgroundColor: 'rgba(10, 10, 16, 0.86)',
        padding: { left: 10, right: 12, top: 5, bottom: 5 },
        stroke: '#090b10',
        strokeThickness: 3,
      })
      .setOrigin(1, 0)
      .setScrollFactor(0)
      .setDepth(60);

    this.controlsHelpText = this.add
      .text(640, 712, '', {
        fontFamily: 'AfterglowSans, monospace',
        fontSize: '11px',
        color: '#dbe4f0',
        backgroundColor: 'rgba(10, 10, 16, 0.84)',
        padding: { left: 10, right: 10, top: 4, bottom: 4 },
        stroke: '#090b10',
        strokeThickness: 2,
      })
      .setOrigin(0.5, 1)
      .setScrollFactor(0)
      .setDepth(60);

    this.backBtnText = this.add
      .text(1248, 22, '[ESC] 타이틀로 돌아가기', {
        fontFamily: 'AfterglowSans, sans-serif',
        fontSize: '12px',
        color: '#f0dfba',
        backgroundColor: 'rgba(18, 16, 24, 0.88)',
        padding: { left: 10, right: 10, top: 6, bottom: 6 },
      })
      .setOrigin(1, 0)
      .setScrollFactor(0)
      .setDepth(61)
      .setInteractive({ useHandCursor: true });

    this.backBtnText.on('pointerdown', () => {
      this.scene.start(TITLE_CLASS_SELECT_SCENE_KEY);
    });

    this.layoutLabTexts(this.scale.width || 1280, this.scale.height || 720);
  }

  private handleScaleResize = (gameSize?: Phaser.Structs.Size): void => {
    if (this.cleanedUp) return;
    const w = Math.max(320, Math.round(gameSize?.width ?? this.scale.width ?? 1280));
    const h = Math.max(240, Math.round(gameSize?.height ?? this.scale.height ?? 720));
    const cam = this.cameras.main;
    cam.setBounds(0, 0, 1280, 720);
    cam.stopFollow();
    if (w < h) {
      const zoom = Math.max(0.65, Math.min(1.0, w / 1080));
      cam.setZoom(zoom);
      const midX = Math.max(540, Math.min(740, (this.player.sprite.x + ENEMY_SPAWN_X) * 0.5));
      cam.centerOn(midX, 360);
    } else {
      cam.setZoom(1.0);
      cam.centerOn(640, 360);
    }
    this.parallax?.resize(w, h);
    this.layoutLabTexts(w, h);
  };

  private placeHudText(
    obj: Phaser.GameObjects.Text,
    sx: number,
    sy: number,
    zoom: number,
    cx: number,
    cy: number,
  ): void {
    obj
      .setScrollFactor(0)
      .setScale(1 / zoom)
      .setPosition(cx + (sx - cx) / zoom, cy + (sy - cy) / zoom);
  }

  private layoutLabTexts(width: number, height: number): void {
    const isPortrait = width < height;
    const zoom = isPortrait ? Math.max(0.65, Math.min(1.0, width / 1080)) : 1.0;
    const cx = width * 0.5;
    const cy = height * 0.5;
    const padX = isPortrait ? 16 : 24;
    const wrapW = Math.min(540, width - padX * 2);

    this.titleText?.setWordWrapWidth(Math.max(200, width - 160));
    this.subtitleText?.setWordWrapWidth(Math.max(220, Math.min(540, width - 170)));
    this.statusText?.setWordWrapWidth(wrapW);
    this.enemyHpText?.setWordWrapWidth(wrapW);
    this.controlsHelpText?.setWordWrapWidth(Math.max(260, width - 48));

    if (this.titleText) this.placeHudText(this.titleText, padX, 14, zoom, cx, cy);
    if (this.backBtnText) this.placeHudText(this.backBtnText, width - padX, 16, zoom, cx, cy);
    const titleH = (this.titleText?.height ?? 28) / zoom;
    const subY = 14 + titleH + 6;
    if (this.subtitleText) {
      this.placeHudText(this.subtitleText, padX, subY, zoom, cx, cy);
    }
    const subH = (this.subtitleText?.height ?? 22) / zoom;
    const subBottom = subY + subH + 6;
    if (this.statusText) {
      this.placeHudText(this.statusText, padX, subBottom, zoom, cx, cy);
    }
    if (this.enemyHpText) {
      if (isPortrait) {
        this.enemyHpText.setOrigin(0, 0);
        const statusH = (this.statusText?.height ?? 62) / zoom;
        const statusBottom = subBottom + statusH + 8;
        this.placeHudText(this.enemyHpText, padX, statusBottom, zoom, cx, cy);
      } else {
        this.enemyHpText.setOrigin(1, 0);
        this.placeHudText(this.enemyHpText, width - padX, 54, zoom, cx, cy);
      }
    }

    const touchVisible = this.inputManager.isTouchUiVisible();
    if (this.controlsHelpText) {
      this.controlsHelpText.setVisible(!touchVisible);
      this.controlsHelpText.setOrigin(0.5, 1);
      this.placeHudText(this.controlsHelpText, width * 0.5, height - 8, zoom, cx, cy);
    }
  }

  private bindLabKeys(): void {
    const kb = this.input.keyboard;
    if (!kb) return;
    kb.addCapture([
      Phaser.Input.Keyboard.KeyCodes.F1,
      Phaser.Input.Keyboard.KeyCodes.F2,
      Phaser.Input.Keyboard.KeyCodes.BACKSPACE,
    ]);
    this.keyF2 = kb.addKey(Phaser.Input.Keyboard.KeyCodes.F2, false);
    this.keyReset = kb.addKey(Phaser.Input.Keyboard.KeyCodes.BACKSPACE, false);
    this.keyEsc = kb.addKey(Phaser.Input.Keyboard.KeyCodes.ESC, false);
    this.classKeys = [
      kb.addKey(Phaser.Input.Keyboard.KeyCodes.ONE, false),
      kb.addKey(Phaser.Input.Keyboard.KeyCodes.TWO, false),
      kb.addKey(Phaser.Input.Keyboard.KeyCodes.THREE, false),
      kb.addKey(Phaser.Input.Keyboard.KeyCodes.FOUR, false),
      kb.addKey(Phaser.Input.Keyboard.KeyCodes.FIVE, false),
      kb.addKey(Phaser.Input.Keyboard.KeyCodes.SIX, false),
    ];
  }

  private resetLabState(): void {
    this.astrolabeTier = 0;
    this.enemyHp = this.enemyMaxHp;
    this.enemyPosture = this.enemyMaxPosture;
    this.enemyVeil = createVeilState(
      AURIEL_DEF.maxVeil,
      Math.round(AURIEL_DEF.veilBrokenDurationSec * 60),
      Math.round(AURIEL_DEF.disruptionResistanceCooldownSec * 60),
    );
    this.enemyStaggerTicks = 0;
    this.enemyRiposteConsumed = false;
    this.totalEnemyVeilBreaks = 0;
    this.enemyHitFlashTicks = 0;
    this.enemyAttackCycleTick = 0;
    this.enemyAttackActiveTicks = 0;
    this.enemySwingHitResolved = false;

    this.skyAlert = createSkyAlertState(0);
    this.audio.setSkyAmbience('grace');
    this.puddleHazardCooldown = 0;
    this.beamHazardCooldown = 0;
    this.hitStopTicks = 0;
    this.lastSwingIdHit = -1;

    this.player.switchClass(CLASSES[this.classIndex]!.id);
    this.player.setPosition(PLAYER_SPAWN_X, PLAYER_SPAWN_Y, 1);
    this.enemySprite?.setAlpha(1).setVisible(true);
    this.lastAction = 'reset';
  }

  private cycleTier(): void {
    this.astrolabeTier = ((this.astrolabeTier + 1) % 4) as AstrolabeTier;
    this.audio.playTierUnlock();
    this.lastAction = `tier:${this.astrolabeTier}`;
  }

  private cycleSkyAlert(): void {
    this.skyAlert = cycleSkyStageDebug(this.skyAlert);
    this.audio.setSkyAmbience(this.skyAlert.stage);
    this.lastAction = `sky:${this.skyAlert.stage}`;
  }

  public override update(time: number, delta: number): void {
    if (this.cleanedUp) return;
    const clampedDelta = Math.min(Math.max(delta, 0), 50);

    if (this.keyEsc && Phaser.Input.Keyboard.JustDown(this.keyEsc)) {
      this.scene.start(TITLE_CLASS_SELECT_SCENE_KEY);
      return;
    }
    if (this.keyReset && Phaser.Input.Keyboard.JustDown(this.keyReset)) {
      this.resetLabState();
    }
    if (this.keyF2 && Phaser.Input.Keyboard.JustDown(this.keyF2)) {
      this.cycleSkyAlert();
    }

    for (let i = 0; i < this.classKeys.length; i += 1) {
      const k = this.classKeys[i];
      if (k && Phaser.Input.Keyboard.JustDown(k) && CLASSES[i]) {
        this.classIndex = i;
        this.player.switchClass(CLASSES[i]!.id);
        this.audio.playEquipSwap();
        this.lastAction = `class:${CLASSES[i]!.id}`;
      }
    }

    if (this.hitStopTicks > 0) {
      if (!this.physics.world.isPaused) {
        this.physics.world.pause();
      }
      this.hitStopAccumulatorMs += clampedDelta;
      while (this.hitStopAccumulatorMs >= FIXED_TICK_MS && this.hitStopTicks > 0) {
        this.hitStopTicks -= 1;
        this.hitStopAccumulatorMs -= FIXED_TICK_MS;
      }
      if (this.hitStopTicks <= 0) {
        this.physics.world.resume();
      }
    } else {
      if (this.physics.world.isPaused) {
        this.physics.world.resume();
      }
      const frame: InputFrameSnapshot = this.inputManager.pollFrame(clampedDelta / FIXED_TICK_MS);
      this.activeDevice = frame.activeDevice;
      if (frame.justPressed.astrolabe_tier) {
        this.cycleTier();
      }
      const canRiposte = this.isEnemyRiposteInRange(88);
      const body = this.player.getBody();
      let supportY = 676;
      if (body.right >= 291 && body.left <= 649 && 562 >= body.bottom - 4) {
        supportY = Math.min(supportY, 562);
      }
      if (body.right >= 779 && body.left <= 1061 && 454 >= body.bottom - 4) {
        supportY = Math.min(supportY, 454);
      }
      const hasPlungeClearance = !body.blocked.down && supportY - body.bottom >= 32;
      this.player.applyFrameInput(frame, {
        hasPlungeClearance,
        canRiposte,
        onConsumeLmbPlunge: () => this.inputManager.consumeLmbPlunge(),
      });
    }

    this.vfx.update(clampedDelta);
    this.parallax.update(time, clampedDelta, {
      playerX: this.player.sprite.x,
      playerY: this.player.sprite.y,
      astrolabeTier: this.astrolabeTier,
      skyStage: this.skyAlert.stage,
      orbitalBeamActive: isBeamActive(this.skyAlert),
      beamTelegraphRatio: getBeamTelegraphRatio(this.skyAlert),
      beamWorldX: this.beamX,
    });

    this.refreshVisuals();
    this.refreshHudText();
    this.updatePortraitCameraFraming();
    this.publishStateSnapshot();
  }

  private handleWorldStep = (): void => {
    if (this.cleanedUp || this.hitStopTicks > 0) return;

    this.simulationTick += 1;
    this.simTimeSec += FIXED_TICK_MS / 1000;

    this.player.stepTick(this.simTimeSec);

    if (this.enemyHitFlashTicks > 0) this.enemyHitFlashTicks -= 1;
    if (this.puddleHazardCooldown > 0) this.puddleHazardCooldown -= 1;
    if (this.beamHazardCooldown > 0) this.beamHazardCooldown -= 1;

    this.enemyVeil = tickVeilBreak(this.enemyVeil);
    if (this.enemyStaggerTicks > 0) {
      this.enemyStaggerTicks -= 1;
      if (this.enemyStaggerTicks === 0) {
        this.enemyPosture = this.enemyMaxPosture;
        this.enemyRiposteConsumed = false;
      }
    }

    this.skyAlert = tickSkyAlert(this.skyAlert);
    if (this.skyAlert.heat > 0) {
      this.skyAlert = tickSkyDecay(this.skyAlert, FIXED_TICK_MS / 1000, 1.0);
    }

    this.stepDummyAttackPattern();
    this.resolvePlayerAttacksOnDummy();
    this.resolvePlungeOnDummy();
    this.resolveRitesOnDummy();
    this.resolveLabHazards();
  };

  private isEnemyRiposteInRange(maxDistPx = 88): boolean {
    if (this.enemyHp <= 0 || this.enemyStaggerTicks <= 0 || this.enemyRiposteConsumed) {
      return false;
    }
    const pBox = this.player.getHurtbox();
    const d = Math.hypot(
      this.enemyHurtbox.centerX - pBox.centerX,
      this.enemyHurtbox.centerY - pBox.centerY,
    );
    return d <= maxDistPx;
  }

  private stepDummyAttackPattern(): void {
    if (this.enemyHp <= 0 || this.enemyStaggerTicks > 0) {
      this.enemyAttackActiveTicks = 0;
      return;
    }

    this.enemyAttackCycleTick = (this.enemyAttackCycleTick + 1) % 140;
    if (this.enemyAttackCycleTick === 90) {
      this.audio.playEnemyTelegraph();
    }
    if (this.enemyAttackCycleTick === 120) {
      this.enemyAttackActiveTicks = 10;
      this.enemySwingHitResolved = false;
    }

    if (this.enemyAttackActiveTicks > 0) {
      this.enemyAttackActiveTicks -= 1;
      const distToEnemy = Math.abs(this.player.sprite.x - ENEMY_SPAWN_X);
      if (!this.enemySwingHitResolved && distToEnemy <= DEFLECT_RANGE_PX && this.player.sprite.y > 540) {
        this.enemySwingHitResolved = true;
        this.resolveIncomingDummySwing();
      }
    }

    // Immediate deflect reaction if player timed deflect during active swing window (120..130)
    const snap = this.player.getSnapshot();
    if (
      snap.isDeflecting &&
      this.enemyAttackCycleTick >= 120 &&
      this.enemyAttackCycleTick <= 130 &&
      Math.abs(snap.x - ENEMY_SPAWN_X) <= DEFLECT_RANGE_PX &&
      this.lastDeflectProcessedTick !== this.simulationTick &&
      !this.enemySwingHitResolved
    ) {
      this.lastDeflectProcessedTick = this.simulationTick;
      this.enemySwingHitResolved = true;
      this.resolveIncomingDummySwing();
    }
  }

  private resolveIncomingDummySwing(): void {
    const outcome = this.player.takeDamage({
      rawDamage: 22,
      damageKind: 'physical',
      parryable: true,
      sourceX: ENEMY_SPAWN_X,
      enemyVeil: this.enemyVeil,
    });
    if (outcome.outcome === 'deflected') {
      const prevBroken = this.enemyVeil.isBroken;
      if (outcome.nextEnemyVeil) {
        this.enemyVeil = outcome.nextEnemyVeil;
      }
      const veilJustBroke = !prevBroken && this.enemyVeil.isBroken;
      if (veilJustBroke) {
        this.totalEnemyVeilBreaks += 1;
        this.vfx.triggerVeilBreakBurst(ENEMY_SPAWN_X, ENEMY_SPAWN_Y - 56, { isBoss: true });
        this.audio.playVeilBreak();
      }
      this.enemyPosture = Math.max(
        0,
        this.enemyPosture - (outcome.deflectOutcome?.bonusPostureDamage ?? 28),
      );
      if (this.enemyPosture === 0 || veilJustBroke) {
        this.enemyStaggerTicks = ENEMY_STAGGER_TICKS;
        this.enemyRiposteConsumed = false;
      }
      this.lastAction = veilJustBroke ? 'deflect_veil_break' : 'deflect_success';
    }
    if (outcome.hitStopFrames > 0) {
      this.hitStopTicks = Math.max(this.hitStopTicks, outcome.hitStopFrames);
    }
  }

  private resolvePlayerAttacksOnDummy(): void {
    const activeMelee = this.player.getActiveMeleeAttack();
    if (!activeMelee || this.enemyHp <= 0 || activeMelee.swingId === this.lastSwingIdHit) return;
    if (!Phaser.Geom.Intersects.RectangleToRectangle(activeMelee.rect, this.enemyHurtbox)) return;

    this.lastSwingIdHit = activeMelee.swingId;
    const cls = this.player.getClassData();
    const isRiposte = activeMelee.kind === 'riposte' && this.enemyStaggerTicks > 0 && !this.enemyRiposteConsumed;
    const effectiveKind = isRiposte ? 'riposte' : activeMelee.kind === 'riposte' ? 'heavy' : activeMelee.kind;

    const hit = resolvePlayerHit({
      attackKind: effectiveKind,
      baseDamage: Math.max(1, Math.round(activeMelee.spec.damage * activeMelee.damageMultiplier)),
      basePostureDamage: Math.max(0, Math.round(activeMelee.spec.postureDamage * activeMelee.postureMultiplier)),
      baseVeilDamage: Math.max(0, Math.round(activeMelee.spec.veilDamage * activeMelee.veilMultiplier)),
      interferenceGain: activeMelee.spec.interferenceGain,
      classVeilBreakMultiplier: cls.veilBreakMultiplier,
      classCritMultiplier: cls.critMultiplier,
      isBackstabOrStaggered: this.enemyStaggerTicks > 0 || activeMelee.critMarkBonus,
      applyVeilBonusOnLight: activeMelee.appliesVeilBonus,
      targetHp: this.enemyHp,
      targetPosture: this.enemyPosture,
      targetMaxPosture: this.enemyMaxPosture,
      targetVeil: this.enemyVeil,
      playerHp: this.player.getHp(),
      playerMaxHp: this.player.getMaxHp(),
      playerInterference: this.player.getInterferenceState(),
    });

    this.player.applyHitOutcomeFromResolver(hit.nextPlayerHp, hit.nextPlayerInterference);
    this.enemyHp = hit.nextTargetHp;
    this.enemyPosture = hit.nextTargetPosture;
    this.enemyVeil = hit.nextTargetVeil;
    this.enemyHitFlashTicks = 8;

    if (hit.veilOutcome.justBroke) {
      this.totalEnemyVeilBreaks += 1;
      this.vfx.triggerVeilBreakBurst(ENEMY_SPAWN_X, ENEMY_SPAWN_Y - 56, { isBoss: true });
      this.audio.playVeilBreak();
      this.enemyStaggerTicks = ENEMY_STAGGER_TICKS;
      this.enemyRiposteConsumed = false;
    } else if (isRiposte) {
      this.enemyRiposteConsumed = true;
      this.enemyPosture = this.enemyMaxPosture;
      this.enemyStaggerTicks = Math.min(this.enemyStaggerTicks, 24);
      this.vfx.triggerRiposteStrike(ENEMY_SPAWN_X, ENEMY_SPAWN_Y - 52, activeMelee.facing);
      this.audio.playRiposte();
    } else if (hit.postureBroken) {
      this.enemyStaggerTicks = ENEMY_STAGGER_TICKS;
      this.enemyRiposteConsumed = false;
      this.audio.playStaggerBoom();
    }

    if (!isRiposte) {
      this.audio.playHit(hit.isCritical);
      this.vfx.triggerHitFlash(ENEMY_SPAWN_X, ENEMY_SPAWN_Y - 52, hit.isCritical, activeMelee.facing);
    }

    if (hit.hitStopFrames > 0) {
      this.hitStopTicks = Math.max(this.hitStopTicks, isRiposte ? Math.max(9, hit.hitStopFrames) : hit.hitStopFrames);
    }
    this.lastAction = isRiposte
      ? 'melee_riposte'
      : hit.veilOutcome.justBroke
        ? 'melee_veil_break'
        : `melee:${effectiveKind}`;
  }

  private resolvePlungeOnDummy(): void {
    const impacts = this.player.consumePendingPlungeImpacts();
    if (impacts.length === 0 || this.enemyHp <= 0) return;
    const cls = this.player.getClassData();

    for (const impact of impacts) {
      const circle = new Phaser.Geom.Circle(impact.x, impact.y - 24, impact.radiusPx);
      if (!Phaser.Geom.Intersects.CircleToRectangle(circle, this.enemyHurtbox)) continue;

      const hit = resolvePlayerHit({
        attackKind: 'plunge',
        baseDamage: Math.max(1, Math.round(impact.spec.damage * impact.damageMultiplier)),
        basePostureDamage: Math.max(0, Math.round(impact.spec.postureDamage * impact.postureMultiplier)),
        baseVeilDamage: Math.max(0, Math.round(impact.spec.veilDamage * impact.veilMultiplier)),
        interferenceGain: impact.spec.interferenceGain,
        classVeilBreakMultiplier: cls.veilBreakMultiplier,
        classCritMultiplier: cls.critMultiplier,
        isBackstabOrStaggered: this.enemyStaggerTicks > 0 || impact.critMarkBonus,
        applyVeilBonusOnLight: true,
        targetHp: this.enemyHp,
        targetPosture: this.enemyPosture,
        targetMaxPosture: this.enemyMaxPosture,
        targetVeil: this.enemyVeil,
        playerHp: this.player.getHp(),
        playerMaxHp: this.player.getMaxHp(),
        playerInterference: this.player.getInterferenceState(),
      });

      this.player.applyHitOutcomeFromResolver(hit.nextPlayerHp, hit.nextPlayerInterference);
      this.enemyHp = hit.nextTargetHp;
      this.enemyPosture = hit.nextTargetPosture;
      this.enemyVeil = hit.nextTargetVeil;
      this.enemyHitFlashTicks = 8;
      if (hit.veilOutcome.justBroke) {
        this.totalEnemyVeilBreaks += 1;
        this.vfx.triggerVeilBreakBurst(ENEMY_SPAWN_X, ENEMY_SPAWN_Y - 56, { isBoss: true });
        this.audio.playVeilBreak();
        this.enemyStaggerTicks = ENEMY_STAGGER_TICKS;
        this.enemyRiposteConsumed = false;
      } else if (hit.postureBroken) {
        this.enemyStaggerTicks = ENEMY_STAGGER_TICKS;
        this.enemyRiposteConsumed = false;
      }
      this.hitStopTicks = Math.max(this.hitStopTicks, hit.hitStopFrames);
      this.lastAction = 'plunge_hit';
    }
  }

  private resolveRitesOnDummy(): void {
    const cls = this.player.getClassData();
    const payloads = this.player.consumePendingRitePayloads();
    for (const payload of payloads) {
      if (this.enemyHp <= 0) continue;
      const dist = Phaser.Math.Distance.Between(
        payload.targetCenterX,
        payload.targetCenterY,
        this.enemyHurtbox.centerX,
        this.enemyHurtbox.centerY,
      );
      const hitByBlink =
        payload.blinkPathRect !== undefined &&
        Phaser.Geom.Intersects.RectangleToRectangle(payload.blinkPathRect, this.enemyHurtbox);
      if (!hitByBlink && dist > Math.max(payload.aoeRadiusPx, payload.rangePx)) continue;

      const res = resolveRiteEffect({
        rite: { ...payload.rite, interferenceCost: 0 },
        distancePx: hitByBlink ? 0 : dist,
        classVeilBreakMultiplier: cls.veilBreakMultiplier,
        playerHp: this.player.getHp(),
        playerMaxHp: this.player.getMaxHp(),
        playerInterference: this.player.getInterferenceState(),
        targetHp: this.enemyHp,
        targetPosture: this.enemyPosture,
        targetVeil: this.enemyVeil,
      });

      if (res.targetInRange) {
        this.enemyHp = res.nextTargetHp;
        this.enemyPosture = res.nextTargetPosture;
        this.enemyVeil = res.nextTargetVeil;
        this.enemyHitFlashTicks = 8;
        if (res.veilOutcome?.justBroke) {
          this.totalEnemyVeilBreaks += 1;
          this.vfx.triggerVeilBreakBurst(ENEMY_SPAWN_X, ENEMY_SPAWN_Y - 56, { isBoss: true });
          this.audio.playVeilBreak();
          this.enemyStaggerTicks = ENEMY_STAGGER_TICKS;
          this.enemyRiposteConsumed = false;
        } else if (res.postureBroken) {
          this.enemyStaggerTicks = ENEMY_STAGGER_TICKS;
          this.enemyRiposteConsumed = false;
        }
        if (res.hitStopFrames > 0) this.hitStopTicks = Math.max(this.hitStopTicks, res.hitStopFrames);
        this.lastAction = res.veilOutcome?.justBroke ? `rite_veil_break:${payload.rite.id}` : `rite_exec:${payload.rite.id}`;
      }
    }

    const projectiles = this.player.getActiveProjectiles();
    const projRect = new Phaser.Geom.Rectangle(0, 0, 32, 16);
    for (const proj of projectiles) {
      if (!proj.active || this.enemyHp <= 0) continue;
      projRect.setTo(proj.x - 16, proj.y - 8, 32, 16);
      if (!Phaser.Geom.Intersects.RectangleToRectangle(projRect, this.enemyHurtbox)) continue;

      proj.active = false;
      const res = resolveRiteEffect({
        rite: { ...proj.rite, interferenceCost: 0 },
        distancePx: 0,
        classVeilBreakMultiplier: cls.veilBreakMultiplier,
        playerHp: this.player.getHp(),
        playerMaxHp: this.player.getMaxHp(),
        playerInterference: this.player.getInterferenceState(),
        targetHp: this.enemyHp,
        targetPosture: this.enemyPosture,
        targetVeil: this.enemyVeil,
      });
      this.enemyHp = res.nextTargetHp;
      this.enemyPosture = res.nextTargetPosture;
      this.enemyVeil = res.nextTargetVeil;
      this.enemyHitFlashTicks = 8;
      if (res.veilOutcome?.justBroke) {
        this.totalEnemyVeilBreaks += 1;
        this.vfx.triggerVeilBreakBurst(ENEMY_SPAWN_X, ENEMY_SPAWN_Y - 56, { isBoss: true });
        this.audio.playVeilBreak();
        this.enemyStaggerTicks = ENEMY_STAGGER_TICKS;
        this.enemyRiposteConsumed = false;
      } else if (res.postureBroken) {
        this.enemyStaggerTicks = ENEMY_STAGGER_TICKS;
        this.enemyRiposteConsumed = false;
      }
      if (res.hitStopFrames > 0) this.hitStopTicks = Math.max(this.hitStopTicks, res.hitStopFrames);
      this.lastAction = res.veilOutcome?.justBroke ? 'projectile_veil_break' : 'projectile_hit';
    }
  }

  private resolveLabHazards(): void {
    const pBox = this.player.getHurtbox();
    if (isPuddleElectrified(this.skyAlert) && this.puddleHazardCooldown === 0) {
      const puddleBounds = this.puddleZone.getBounds();
      if (Phaser.Geom.Intersects.RectangleToRectangle(pBox, puddleBounds)) {
        this.puddleHazardCooldown = 45;
        this.player.takeDamage({
          rawDamage: 14,
          damageKind: 'orbital_beam',
          parryable: false,
          sourceX: PUDDLE_X,
        });
      }
    }

    if (this.skyAlert.stage === 'pruning' && isBeamActive(this.skyAlert) && this.beamHazardCooldown === 0) {
      if (Math.abs(this.player.sprite.x - this.beamX) <= 34) {
        this.beamHazardCooldown = 45;
        this.player.takeDamage({
          rawDamage: 24,
          damageKind: 'orbital_beam',
          parryable: false,
          sourceX: this.beamX,
        });
      }
    }
  }

  private refreshVisuals(): void {
    const tierInfo = diagnosticTiers.tiers[String(this.astrolabeTier) as '0' | '1' | '2' | '3'];
    const effectiveEnemyTier: AstrolabeTier =
      this.enemyVeil.isBroken && this.astrolabeTier < 2 ? 2 : this.astrolabeTier;
    const enemyTitle = selectTieredText(AURIEL_LORE, effectiveEnemyTier).title;

    this.titleText.setText(`전투 수련장 · ${tierInfo.label}`);
    this.titleText.setColor(this.astrolabeTier >= 2 ? '#7dd3fc' : '#e6d5a9');
    const touchMode = this.inputManager.isTouchUiVisible() || this.activeDevice === 'touch';
    this.subtitleText.setText(
      touchMode
        ? this.astrolabeTier >= 2
          ? '황동 성좌의 수련장 · 터치 조작 활성'
          : '성벽 수련장 · 좌측 이동 · 우측 공격 · 도약(홀드 부유) · 방어'
        : this.astrolabeTier >= 2
          ? `황동 성좌의 수련장 — [${this.inputManager.getPromptLabel('astrolabe_tier')}] 층위 · [F2] 천공 경보 · [1-6] 직군 전환`
          : `성벽 수련장 — [1-6] 순례자 · [${this.inputManager.getPromptLabel('astrolabe_tier')}] 성좌의 관찰 · [F2] 하늘 기상`,
    );
    this.backBtnText.setText(touchMode ? '타이틀로' : '[ESC] 타이틀로 돌아가기');

    this.enemyLabel.setText(enemyTitle);

    let desiredAnim = 'idle';
    if (this.enemyHp <= 0) {
      desiredAnim = 'death';
      this.enemySprite.setAlpha(0.35);
      this.enemyLabel.setColor('#64748b');
    } else if (this.enemyVeil.isBroken) {
      desiredAnim = this.enemyAttackActiveTicks > 0 ? 'veil_broken_attack' : 'veil_broken';
      const pulse = this.enemyStaggerTicks > 0 ? 0xbef5ff : 0x9beeff;
      this.enemySprite.setAlpha(1).setTint(pulse);
      this.enemyLabel.setColor('#38bdf8');
    } else if (this.enemyStaggerTicks > 0) {
      desiredAnim = 'stagger';
      this.enemySprite.setAlpha(1).setTint(0xfde68a);
      this.enemyLabel.setColor('#fbbf24');
    } else if (this.enemyHitFlashTicks > 0) {
      this.enemySprite.setAlpha(0.8).setTint(0xff9aa6);
    } else if (this.enemyAttackCycleTick >= 90 && this.enemyAttackCycleTick < 120) {
      desiredAnim = 'telegraph';
      this.enemySprite.setAlpha(1).setTint(0xfcd34d);
      this.enemyLabel.setColor('#f3d58d');
    } else if (this.enemyAttackActiveTicks > 0) {
      desiredAnim = 'attack_melee';
      this.enemySprite.setAlpha(1).clearTint();
    } else {
      this.enemySprite.setAlpha(1).clearTint();
      this.enemyLabel.setColor('#f3d58d');
    }

    const animKey = getBossAnimKey(AURIEL_DEF.id, desiredAnim);
    if (this.currentEnemyAnim !== animKey && this.anims.exists(animKey)) {
      this.enemySprite.play(animKey, true);
      this.currentEnemyAnim = animKey;
    }

    this.puddleArcGraphics.clear();
    if (isPuddleElectrified(this.skyAlert)) {
      const pulse = 0.88 + 0.12 * Math.sin(this.simulationTick * 0.35);
      this.puddleZone.clearTint().setAlpha(pulse);
      this.puddleArcGraphics.lineStyle(1.6, GOTHIC_PALETTE.telemetryCyanBright, 0.78);
      const startX = PUDDLE_X - PUDDLE_WIDTH * 0.44;
      const endX = PUDDLE_X + PUDDLE_WIDTH * 0.44;
      const steps = 8;
      this.puddleArcGraphics.beginPath();
      for (let i = 0; i <= steps; i += 1) {
        const px = Phaser.Math.Linear(startX, endX, i / steps);
        const jitter =
          i === 0 || i === steps ? 0 : Math.sin(this.simulationTick * 1.4 + i * 2.3) * 4.5;
        const py = PUDDLE_Y - 2 + jitter;
        if (i === 0) this.puddleArcGraphics.moveTo(px, py);
        else this.puddleArcGraphics.lineTo(px, py);
      }
      this.puddleArcGraphics.strokePath();
    } else {
      this.puddleZone.clearTint().setAlpha(0.84);
    }

    const beamRatio = getBeamTelegraphRatio(this.skyAlert);
    if (this.skyAlert.stage === 'pruning' && beamRatio > 0.45) {
      const active = isBeamActive(this.skyAlert);
      this.beamTelegraph
        .setVisible(true)
        .setPosition(this.beamX, 346)
        .setTint(active ? 0xffffff : GOTHIC_PALETTE.crimsonHazard)
        .setAlpha(active ? 0.92 : 0.38);
      this.beamGroundSigil
        ?.setVisible(true)
        .setPosition(this.beamX, 668)
        .setTint(active ? GOTHIC_PALETTE.radiantGold : GOTHIC_PALETTE.crimsonHazard)
        .setAlpha(active ? 0.85 : 0.45);
    } else {
      this.beamTelegraph.setVisible(false);
      this.beamGroundSigil?.setVisible(false);
    }
  }

  private refreshHudText(): void {
    const snap = this.player.getSnapshot();
    const touchUiVisible = this.inputManager.isTouchUiVisible();
    const isTouch = touchUiVisible || this.activeDevice === 'touch';
    const skyLabelKo =
      this.skyAlert.stage === 'pruning'
        ? '가지치기의 천벌'
        : this.skyAlert.stage === 'gaze'
          ? '응시의 식'
          : '은총';
    const deviceLabelKo =
      this.activeDevice === 'touch'
        ? '터치 패드'
        : this.activeDevice === 'gamepad'
          ? '게임패드'
          : '키보드·마우스';
    const riposteHint = this.isEnemyRiposteInRange(88)
      ? isTouch
        ? '  ★ 치명타 가능'
        : `  ★ 치명타 가능 [${this.inputManager.getPromptLabel('light_attack')}]`
      : '';
    const cdSec = Math.ceil(snap.riteCooldownFrames / 60);
    const riteCooldownLabel = cdSec <= 0 ? '준비' : `재사용 ${cdSec}초`;

    this.statusText.setText([
      `출신: ${snap.classNameKo} (${snap.weaponMythName})  |  콤보: ${snap.comboStep + 1}/3  |  입력: ${deviceLabelKo}`,
      `HP: ${snap.hp}/${snap.maxHp}  기력: ${snap.stamina}/${snap.maxStamina}  공명: ${snap.interference}/${snap.maxInterference}${snap.isOverloaded ? ' [과부하!]' : ''}`,
      `성술: ${snap.riteMythName} (${riteCooldownLabel})  |  성유: ${snap.healCharges}/${snap.maxHealCharges}  |  하늘: ${skyLabelKo}${riposteHint}`,
    ]);

    this.enemyHpText.setText(
      `대상 HP: ${this.enemyHp}/${this.enemyMaxHp}  |  체간: ${this.enemyPosture}/${this.enemyMaxPosture}  |  장막: ${Math.round(this.enemyVeil.currentIntegrity)}/${this.enemyVeil.maxIntegrity}${this.enemyVeil.isBroken ? ' [장막 파열!]' : ''}`,
    );

    if (!touchUiVisible) {
      this.controlsHelpText.setText(
        `[1-6] 출신  [WASD] 이동/낙하공격  [${this.inputManager.getPromptLabel('jump')}] 점프  [${this.inputManager.getPromptLabel('dodge')}] 회피  [${this.inputManager.getPromptLabel('light_attack')}] 콤보·치명타  [${this.inputManager.getPromptLabel('heavy_attack')}] 차지강공격  [${this.inputManager.getPromptLabel('guard_parry')}] 패리·방어  [${this.inputManager.getPromptLabel('rite')}] 성술  [${this.inputManager.getPromptLabel('heal')}] 성유  [${this.inputManager.getPromptLabel('astrolabe_tier')}] 진단  [F2] 하늘  [Backspace] 초기화`,
      );
    }

    const playerBody = this.player.getBody();
    this.touchControls?.update({
      visible: touchUiVisible,
      astrolabeTier: this.astrolabeTier,
      interactPrompt: null,
      riteReady:
        !snap.isOverloaded &&
        snap.interference >= snap.riteCost &&
        snap.riteCooldownFrames === 0,
      riteCooldownPct: Math.round(
        (snap.riteCooldownFrames / Math.max(1, snap.riteMaxCooldownFrames)) * 100,
      ),
      healCharges: snap.healCharges,
      isFloating: snap.isFloating,
      isAirborne: !playerBody.blocked.down && !snap.isClimbing,
      isChargingHeavy: snap.isChargingHeavy,
    });

    this.layoutLabTexts(this.scale.width || 1280, this.scale.height || 720);
  }

  private publishStateSnapshot(): void {
    if (typeof window === 'undefined') return;
    const snap = this.player.getSnapshot();
    const state: AfterglowLabStateSnapshot = Object.freeze({
      scene: COMBAT_LAB_SCENE_KEY,
      simulationTick: this.simulationTick,
      classId: snap.classId,
      weaponId: snap.weaponId,
      riteId: snap.riteId,
      astrolabeTier: this.astrolabeTier,
      activeDevice: this.activeDevice,
      touchUiVisible: this.inputManager.isTouchUiVisible(),
      isFloating: snap.isFloating,
      comboStep: snap.comboStep,
      lastAttackKind: snap.lastAttackKind,
      lastAction: snap.lastAction !== 'idle' ? snap.lastAction : this.lastAction,
      player: Object.freeze({
        x: snap.x,
        y: snap.y,
        hp: snap.hp,
        maxHp: snap.maxHp,
        stamina: snap.stamina,
        maxStamina: snap.maxStamina,
        interference: snap.interference,
        maxInterference: snap.maxInterference,
        healCharges: snap.healCharges,
        isDodging: snap.isDodging,
        isDeflecting: snap.isDeflecting,
        isGuarding: snap.isGuarding,
        isOverloaded: snap.isOverloaded,
        poiseBuffTicks: snap.poiseBuffTicks,
        guardCounterFrames: snap.guardCounterFrames,
      }),
      enemy: Object.freeze({
        id: AURIEL_DEF.id,
        x: ENEMY_SPAWN_X,
        y: ENEMY_SPAWN_Y,
        hp: this.enemyHp,
        maxHp: this.enemyMaxHp,
        posture: this.enemyPosture,
        maxPosture: this.enemyMaxPosture,
        veilIntegrity: Math.round(this.enemyVeil.currentIntegrity),
        maxVeil: this.enemyVeil.maxIntegrity,
        isVeilBroken: this.enemyVeil.isBroken,
        veilResistFrames: this.enemyVeil.disruptionResistanceRemainingFrames,
        totalVeilBreaks: this.totalEnemyVeilBreaks,
        isStaggered: this.enemyStaggerTicks > 0,
        isRiposteVulnerable: this.enemyStaggerTicks > 0 && !this.enemyRiposteConsumed,
      }),
      skyAlert: Object.freeze({
        stage: this.skyAlert.stage,
        heat: Number(this.skyAlert.heat.toFixed(1)),
        rainElectrifiesPuddles: isPuddleElectrified(this.skyAlert),
        orbitalBeamActive: isBeamActive(this.skyAlert),
      }),
    });
    window.__AFTERGLOW_STATE__ = state;
  }

  private handleShutdown(): void {
    if (this.cleanedUp) return;
    this.cleanedUp = true;

    this.physics.world.off('worldstep', this.handleWorldStep, this);
    this.scale.off(Phaser.Scale.Events.RESIZE, this.handleScaleResize, this);
    if (this.physics.world.isPaused) {
      this.physics.world.resume();
    }

    if (typeof window !== 'undefined' && window.__AFTERGLOW_LAB__) {
      delete window.__AFTERGLOW_LAB__;
    }

    if (this.detachAutoUnlock) {
      this.detachAutoUnlock();
      this.detachAutoUnlock = null;
    }

    this.keyF2?.destroy();
    this.keyReset?.destroy();
    this.keyEsc?.destroy();
    for (const k of this.classKeys) k.destroy();
    this.classKeys = [];

    this.touchControls?.destroy();
    this.inputManager?.destroy();
    this.player?.destroy();
    this.enemySprite?.destroy();
    this.puddleZone?.destroy();
    this.puddleArcGraphics?.destroy();
    this.beamTelegraph?.destroy();
    this.beamGroundSigil?.destroy();
    this.beamGroundSigil = null;
    for (const ts of this.platformVisuals) ts.destroy();
    this.platformVisuals = [];
    this.belowFloorBackdrop?.destroy();
    this.belowFloorBackdrop = null;
    this.vfx?.destroy();
    this.parallax?.destroy();
  }
}
