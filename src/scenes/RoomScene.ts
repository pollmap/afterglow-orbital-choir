import Phaser from 'phaser';
import circuitData from '../data/progression/astrolabe-circuit-nodes.json';
import classesData from '../data/progression/starting-classes.json';
import enemiesData from '../data/enemies/vertical-slice-enemies.json';
import weaponsData from '../data/combat/weapons-and-rites.json';
import worldGraphData from '../data/world/world-graph.json';
import {
  extractCombatModifiers,
  type CombatModifiers,
  type PlayerAttackKind,
} from '../domain/combat/HitResolver';
import { applyVeilDamage } from '../domain/combat/VeilBreakSystem';
import { type GameAction } from '../domain/input/InputActions';
import {
  applyLevelUp,
  createInitialLevelStats,
  getLevelFromStats,
  sanitizeLevelStats,
  type LevelAttribute,
  type PlayerLevelStats,
} from '../domain/progression/LevelingSystem';
import {
  solveMoraCircuitFromSpec,
  type CircuitBoardSpec,
  type CircuitPlacement,
  type GridCoord,
} from '../domain/progression/MoraCircuitSolver';
import {
  applyL07AltarChoice,
  createStoryState,
  cycleUnlockedAstrolabeTier,
  deliverTabletToLina,
  getRemainingCharterGuardians,
  hydrateStoryState,
  isBossDefeated,
  recordAurielVeilBreak,
  recordBossDefeated,
  recordDiscoveredRoom,
  recordEnding,
  recordS01TabletFound,
  recordShortcutFlag,
  recordSpokeMarcusIntro,
  type AstrolabeTier,
  type CampaignEndingId,
  type StoryState,
} from '../domain/quests/StoryState';
import {
  createSkyAlertState,
  cycleSkyStageDebug,
  escalateSkyHeat,
  getBeamTelegraphRatio,
  tickSkyAlert,
  tickSkyDecay,
  type SkyAlertStage,
  type SkyAlertState,
} from '../domain/world/SkyAlertSystem';
import { CombatCoordinator } from '../gameplay/combat/CombatCoordinator';
import { AurielBossAI, type BossData } from '../gameplay/enemies/AurielBossAI';
import { EnemyAI } from '../gameplay/enemies/EnemyAI';
import { PlayerController, type PlayerSnapshot } from '../gameplay/player/PlayerController';
import { GOTHIC_PALETTE } from '../gameplay/vfx/GothicTileIndices';
import { GothicVfxManager } from '../gameplay/vfx/GothicVfx';
import { ParallaxLightingController } from '../gameplay/vfx/ParallaxLighting';
import { HazardController, type HazardTickResult } from '../gameplay/world/HazardController';
import type { LiftSnapshot, LiftStopId } from '../gameplay/world/LiftController';
import {
  loadRoom,
  ROOM_MAP_BY_ID,
  type InteractablePoint,
  type LoadedRoom,
} from '../gameplay/world/RoomLoader';
import type { DoorGateSpec } from '../gameplay/world/ShortcutController';
import { GothicAudioEngine } from '../infrastructure/audio/GothicAudioEngine';
import { InputManager, type InputFrameSnapshot } from '../infrastructure/input/InputManager';
import {
  createDefaultSaveData,
  SaveRepository,
  type EquippedRelicPlacement,
  type ResidueDropRecord,
  type SaveGameData,
} from '../infrastructure/save/SaveRepository';
import { AltarModal, type AltarTabId, type RelicBoardPlacement } from '../ui/AltarModal';
import {
  DialogueOverlay,
  type DialogueNpcId,
  type L07BranchChoice,
} from '../ui/DialogueOverlay';
import { EquipmentModal } from '../ui/EquipmentModal';
import {
  HudController,
  type HudBossSnapshot,
  type HudSnapshot,
} from '../ui/HudController';
import { SettingsModal, type SettingsModalContext } from '../ui/SettingsModal';
import { TouchControlsOverlay } from '../ui/TouchControlsOverlay';
import { WorldMapModal } from '../ui/WorldMapModal';
import {
  AUDIO_REGISTRY_KEY,
  ROOM_SCENE_KEY,
  type RoomSceneStartData,
} from './TitleClassSelectScene';

export interface RoomSceneInitData extends Partial<RoomSceneStartData> {
  readonly roomId?: string;
  readonly doorId?: string;
}

export type ActiveModalKind =
  | 'none'
  | 'dialogue'
  | 'altar'
  | 'world_map'
  | 'equipment'
  | 'settings'
  | 'death'
  | 'victory';

export interface RoomE2eStateSnapshot {
  readonly scene: typeof ROOM_SCENE_KEY;
  readonly simulationTick: number;
  readonly roomId: string;
  readonly roomDisplayNameKo: string;
  readonly zone: string;
  readonly classId: string;
  readonly hp: number;
  readonly maxHp: number;
  readonly stamina: number;
  readonly maxStamina: number;
  readonly level: number;
  readonly stats: PlayerLevelStats;
  readonly equippedWeaponId: string;
  readonly equippedRiteId: string;
  readonly unlockedWeapons: readonly string[];
  readonly unlockedRites: readonly string[];
  readonly discoveredRooms: readonly string[];
  readonly defeatedBosses: readonly string[];
  readonly endingId: string | null;
  readonly activeDevice: 'kbm' | 'gamepad' | 'touch';
  readonly touchUiVisible: boolean;
  readonly isFloating: boolean;
  readonly comboStep: number;
  readonly lastAttackKind: PlayerAttackKind;
  readonly bossHp: number;
  readonly bossVeil: number;
  readonly bossVeilBroken: boolean;
  readonly enemyCount: number;
  readonly astrolabeTier: AstrolabeTier;
  readonly skyAlertStage: SkyAlertStage;
  readonly chaliceCharges: number;
  readonly player: {
    readonly x: number;
    readonly y: number;
    readonly hp: number;
    readonly maxHp: number;
    readonly stamina: number;
    readonly maxStamina: number;
    readonly interference: number;
    readonly maxInterference: number;
    readonly flaskCharges: number;
    readonly isDead: boolean;
    readonly isClimbing: boolean;
  };
  readonly story: {
    readonly astrolabeTier: AstrolabeTier;
    readonly maxUnlockedTier: AstrolabeTier;
    readonly l07Choice: StoryState['l07Choice'];
    readonly flags: StoryState['flags'];
    readonly factionAffinity: StoryState['factionAffinity'];
  };
  readonly skyAlert: {
    readonly stage: SkyAlertStage;
    readonly heat: number;
    readonly orbitalBeamActive: boolean;
    readonly beamTelegraphRatio: number;
  };
  readonly enemiesCount: number;
  readonly boss: {
    readonly id: string;
    readonly nameKo: string;
    readonly hp: number;
    readonly maxHp: number;
    readonly veilIntegrity: number;
    readonly maxVeil: number;
    readonly veilBroken: boolean;
    readonly phase: 1 | 2;
    readonly isAlive: boolean;
  } | null;
  readonly lift: {
    readonly currentStop: LiftStopId;
    readonly targetStop: LiftStopId;
    readonly isMoving: boolean;
    readonly playerOnCage: boolean;
  } | null;
  readonly activeModal: ActiveModalKind;
  readonly collectedRelics: readonly string[];
  readonly equippedRelicsCount: number;
  readonly residueCount: number;
  readonly residueDrop: ResidueDropRecord | null;
  readonly checkpointRoomId: string;
  readonly relayAnchorRoomId: string | null;
  readonly interactablePrompt: string | null;
}

export interface AfterglowDebugBridge {
  readonly warpToRoom: (roomId: string, doorId?: string) => boolean;
  readonly grantAllVsRelics: () => readonly string[];
  readonly triggerBossVeilBreak: () => boolean;
  readonly defeatBoss: () => boolean;
}

type AfterglowWindow = {
  __AFTERGLOW_STATE__?: RoomE2eStateSnapshot;
  __AFTERGLOW_DEBUG__?: AfterglowDebugBridge;
};

function asDynamicBodyActor(
  sprite: Phaser.Physics.Arcade.Sprite,
): Phaser.Types.Physics.Arcade.GameObjectWithDynamicBody {
  if (!(sprite.body instanceof Phaser.Physics.Arcade.Body)) {
    throw new Error('Expected Arcade.Sprite with an initialized dynamic Arcade.Body');
  }
  return sprite as Phaser.Types.Physics.Arcade.GameObjectWithDynamicBody;
}

const FIXED_DT_SEC = 1 / 60;
const FIXED_DT_MS = 1000 / 60;
const DEFAULT_HUB_ROOM_ID = 'H01_BELLWETHER_HUB';
const DEFAULT_CLASS_ID = 'wayfarer_knight';
const CIRCUIT_WIRES_STORAGE_KEY = 'afterglow_v4_circuit_wires_v1';
const REDUCE_SHAKE_STORAGE_KEY = 'afterglow_v4_reduce_shake_v1';

interface PickupBuoyancyEntry {
  readonly item: InteractablePoint;
  readonly visual: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite;
  readonly baseY: number;
  readonly glow: Phaser.GameObjects.Arc;
  readonly phase: number;
}
const VS_OBTAINABLE_RELICS: readonly string[] = [
  'hv_capacitor',
  'gold_bus_bar',
  'signal_amp_coil',
];
const CIRCUIT_SPEC = circuitData as unknown as CircuitBoardSpec;
const CLASS_LIST = classesData.classes as ReadonlyArray<{
  readonly id: string;
  readonly startingWeaponId: string;
  readonly startingRiteId: string;
}>;
const BOSS_LIST = enemiesData.bosses as readonly BossData[];
const WEAPON_NAME_MAP = new Map<string, { readonly mythName: string; readonly techName: string }>(
  (weaponsData.weapons as ReadonlyArray<{ readonly id: string; readonly mythName: string; readonly techName: string }>).map(
    (w) => [w.id, { mythName: w.mythName, techName: w.techName }],
  ),
);
const RITE_NAME_MAP = new Map<string, { readonly mythName: string; readonly techName: string }>(
  (weaponsData.ritesAndMiracles as ReadonlyArray<{ readonly id: string; readonly mythName: string; readonly techName: string }>).map(
    (r) => [r.id, { mythName: r.mythName, techName: r.techName }],
  ),
);
const WEAPON_IDS_SET = new Set(WEAPON_NAME_MAP.keys());
const RITE_IDS_SET = new Set(RITE_NAME_MAP.keys());

const ROOM_ZONE_BY_ID = new Map<string, string>(
  (worldGraphData.rooms as ReadonlyArray<{ readonly id: string; readonly zone: string }>).map(
    (r) => [r.id, r.zone],
  ),
);

const ZONE_SUBTITLE_KO: Readonly<Record<string, string>> = {
  BELLWETHER: '종루 마을 권역',
  OUTER_CAUSEWAY: '외곽 성벽로',
  SUNKEN_CISTERN: '수몰 지하당',
  GLASS_CLOISTER: '유리 수도원',
  ASH_MERIDIAN: '잿빛 고원',
  WHITE_SPIRE: '백탑의 성채',
};

const RELIC_NAMES_KO: Readonly<Record<string, { readonly myth: string; readonly tech: string }>> = {
  hv_capacitor: { myth: '황동 축전구', tech: '고압 전해 축전기 (450V)' },
  gold_bus_bar: { myth: '금사 도선', tech: '금도금 저저항 버스바' },
  signal_amp_coil: { myth: '공명 구리 고리', tech: 'RF 신호 증폭 코일' },
};

const SHORTCUT_TOAST_KO: Readonly<Record<string, { readonly title: string; readonly body: string }>> = {
  flag_z1_lift_unlocked: {
    title: '화물 승강기 지름길 개통',
    body: '화물 승강 수직갱(L08)이 접지 제단(L04)과 종루 마을(H01) 서쪽 승강구로 직통 연결되었습니다!',
  },
  flag_z2_drain_sluice_open: {
    title: '수몰 수문 개방',
    body: '배수 수문 빗장이 풀려 수몰 지하당(F01~F03) 깊은 구역으로 통행할 수 있습니다.',
  },
  flag_z4_belltower_ladder_kicked: {
    title: '성가대 망루 사다리 전개',
    body: '종루 상부에서 내려가는 단축 사다리가 고정되었습니다.',
  },
};

function isDebugQueryEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('debug') === '1';
}

function loadReduceShake(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(REDUCE_SHAKE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function saveReduceShake(value: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(REDUCE_SHAKE_STORAGE_KEY, value ? '1' : '0');
    }
  } catch {
    // Ignore storage quota restrictions
  }
}

function loadStoredWires(): GridCoord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CIRCUIT_WIRES_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: GridCoord[] = [];
    for (const item of parsed) {
      if (
        typeof item === 'object' &&
        item !== null &&
        typeof (item as { col?: unknown }).col === 'number' &&
        typeof (item as { row?: unknown }).row === 'number'
      ) {
        const col = Math.trunc((item as { col: number }).col);
        const row = Math.trunc((item as { row: number }).row);
        if (col >= 0 && col < CIRCUIT_SPEC.gridSize.cols && row >= 0 && row < CIRCUIT_SPEC.gridSize.rows) {
          out.push({ col, row });
        }
      }
    }
    return out;
  } catch {
    return [];
  }
}

function persistStoredWires(wires: readonly GridCoord[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CIRCUIT_WIRES_STORAGE_KEY, JSON.stringify(wires));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

function toRelicBoardPlacements(saved: readonly EquippedRelicPlacement[]): RelicBoardPlacement[] {
  return saved.map((entry) => ({
    componentId: entry.componentId,
    col: entry.x,
    row: entry.y,
  }));
}

function toEquippedRelicPlacements(board: readonly RelicBoardPlacement[]): EquippedRelicPlacement[] {
  return board.map((entry) => ({
    componentId: entry.componentId,
    x: entry.col,
    y: entry.row,
  }));
}

function resolveDialogueNpcId(rawId: string | undefined): DialogueNpcId | null {
  switch (rawId) {
    case 'marcus_ash_friar':
    case 'lina_glasswright':
    case 'cassian_unbound':
    case 'aurelius_inquisitor':
    case 'valerius_curia':
    case 'bert_leaden_order':
    case 'elena_cloister':
      return rawId;
    default:
      return null;
  }
}

/**
 * RoomScene — Full 6-Zone, 17-Room Campaign Gameplay Scene for
 * AFTERGLOW: GILDED ENCLOSURE (`잔광 — 천궁의 울타리`).
 *
 * Orchestrates Tiled room loading across all 6 zones & 5 bosses, `InputManager` universal PC + Gamepad controls,
 * 60Hz Soulslike combat (`PlayerController`, `EnemyAI`, `AurielBossAI`, `CombatCoordinator`),
 * 6-zone parallax & Lights2D, dynamic BGM switching, full RPG progression & UI modals
 * (`HudController`, `DialogueOverlay`, `AltarModal`, `WorldMapModal`, `EquipmentModal`, `SettingsModal`),
 * and `SaveRepository` persistence.
 */
export class RoomScene extends Phaser.Scene {
  private readonly saveRepo = new SaveRepository();

  private initData: RoomSceneInitData = {};
  private isDebugMode = false;

  // Persistent session state
  private currentRoomId = DEFAULT_HUB_ROOM_ID;
  private currentDoorId = 'default';
  private checkpointRoomId = DEFAULT_HUB_ROOM_ID;
  private relayAnchorRoomId: string | null = null;
  private initialClassId = DEFAULT_CLASS_ID;
  private initialHp: number | undefined = undefined;
  private initialWeaponId: string | undefined = undefined;
  private initialRiteId: string | undefined = undefined;
  private playerStats: PlayerLevelStats = createInitialLevelStats();
  private unlockedWeapons: string[] = [];
  private unlockedRites: string[] = [];
  private storyState: StoryState = createStoryState();
  private skyAlert: SkyAlertState = createSkyAlertState(0);
  private collectedRelics: string[] = [];
  private relicPlacements: RelicBoardPlacement[] = [];
  private circuitWires: GridCoord[] = [];
  private combatModifiers: CombatModifiers = {};
  private residueCount = 0;
  private residueDrop: ResidueDropRecord | null = null;
  private deferredBossArenaRoomId: string | null = null;
  private pendingSanctuarySpawnKind: 'altar' | 'relay_anchor' | null = null;
  private sanctuaryAltarCenter: { readonly x: number; readonly y: number } | null = null;
  private sanctuarySafeActive = false;
  private lastInputFrame: InputFrameSnapshot | null = null;
  private playTimeSec = 0;
  private reduceShake = false;

  // Core scene systems
  private audio!: GothicAudioEngine;
  private detachAutoUnlock: (() => void) | null = null;
  private inputManager!: InputManager;
  private vfx!: GothicVfxManager;
  private parallax!: ParallaxLightingController;
  private hud!: HudController;
  private dialogueOverlay!: DialogueOverlay;
  private altarModal!: AltarModal;
  private worldMapModal!: WorldMapModal;
  private equipmentModal!: EquipmentModal;
  private settingsModal!: SettingsModal;
  private touchControls!: TouchControlsOverlay;
  private player!: PlayerController;
  private combatCoordinator!: CombatCoordinator;

  // Current room instances
  private loadedRoom: LoadedRoom | null = null;
  private pickupVisuals: PickupBuoyancyEntry[] = [];
  private enemies: EnemyAI[] = [];
  private boss: AurielBossAI | null = null;
  private bossMusicPhase: 0 | 1 | 2 = 0;
  private hazardController: HazardController | null = null;
  private residueMarkerGfx: Phaser.GameObjects.Graphics | null = null;
  private lastHazardResult: HazardTickResult | null = null;
  private lastLiftSnapshot: LiftSnapshot | null = null;
  private currentInteractPrompt: string | null = null;
  private currentActiveDevice: 'kbm' | 'gamepad' | 'touch' = 'kbm';
  private debugSkyKey?: Phaser.Input.Keyboard.Key;

  // Latched inputs consumed cleanly inside 60Hz worldstep
  private pendingLiftUpJustPressed = false;
  private pendingLiftDownJustPressed = false;
  private pendingLiftInteractJustPressed = false;

  // Simulation, hit-stop, transition & overlay state
  private simTick = 0;
  private simTimeSec = 0;
  private hitStopTicks = 0;
  private hitStopAccumulatorMs = 0;
  private doorTransitionGraceTicks = 0;
  private interactCooldownTicks = 0;
  private blockedFeedbackCooldownTicks = 0;
  private isTransitioning = false;
  private deathOverlayVisible = false;
  private victoryOverlayVisible = false;
  private pendingVictoryChoice: L07BranchChoice | null = null;
  private cleanedUp = false;

  constructor() {
    super({ key: ROOM_SCENE_KEY });
  }

  public init(data?: RoomSceneInitData): void {
    this.initData = data ?? {};
    this.isDebugMode = isDebugQueryEnabled();
    this.cleanedUp = false;
    this.reduceShake = loadReduceShake();

    this.loadedRoom = null;
    this.pickupVisuals = [];
    this.enemies = [];
    this.boss = null;
    this.bossMusicPhase = 0;
    this.hazardController = null;
    this.residueMarkerGfx = null;
    this.lastHazardResult = null;
    this.lastLiftSnapshot = null;
    this.currentInteractPrompt = null;
    this.currentActiveDevice = 'kbm';

    this.simTick = 0;
    this.simTimeSec = 0;
    this.hitStopTicks = 0;
    this.hitStopAccumulatorMs = 0;
    this.doorTransitionGraceTicks = 30;
    this.interactCooldownTicks = 0;
    this.blockedFeedbackCooldownTicks = 0;
    this.isTransitioning = false;
    this.deathOverlayVisible = false;
    this.victoryOverlayVisible = false;
    this.pendingVictoryChoice = null;
    this.pendingLiftUpJustPressed = false;
    this.pendingLiftDownJustPressed = false;
    this.pendingLiftInteractJustPressed = false;
    this.pendingSanctuarySpawnKind = null;
    this.sanctuaryAltarCenter = null;
    this.sanctuarySafeActive = false;

    this.hydrateSessionState();
  }

  public create(): void {
    this.cameras.main.setBackgroundColor('#0d0c11');

    // 1. Reuse shared GothicAudioEngine
    const existingAudio = this.registry.get(AUDIO_REGISTRY_KEY) as GothicAudioEngine | undefined;
    if (existingAudio) {
      this.audio = existingAudio;
    } else {
      this.audio = new GothicAudioEngine();
      this.registry.set(AUDIO_REGISTRY_KEY, this.audio);
    }
    this.detachAutoUnlock = this.audio.attachAutoUnlock();
    this.audio.setSkyAmbience(this.skyAlert.stage);

    // 2. Unified InputManager + InputBindingsRepository
    this.inputManager = new InputManager({ targetElement: this.game.canvas });

    if (this.isDebugMode && this.input.keyboard) {
      this.debugSkyKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.F2, false);
    }

    // 3. Parallax backdrop & Phaser 4.3 Lights2D manager + VFX manager
    const initialZone = ROOM_ZONE_BY_ID.get(this.currentRoomId) ?? 'BELLWETHER';
    this.parallax = new ParallaxLightingController(this, {
      worldWidth: 1600,
      worldHeight: 720,
      indoor: false,
      zone: initialZone,
    });
    this.parallax.setReduceShake(this.reduceShake);
    this.vfx = new GothicVfxManager(this, 38);
    this.vfx.setReduceShake(this.reduceShake);

    // 4. Gothic HUD & all UI Modals mounted inside `#game`
    const uiAudioHooks = {
      onUiHover: () => this.audio?.playUiHover(),
      onUiConfirm: () => this.audio?.playUiConfirm(),
    };
    this.hud = new HudController({
      container: '#game',
      onToggleMute: () => {
        this.audio.toggleMute();
        this.syncHud();
      },
      onCycleAstrolabeTier: () => {
        this.handleCycleAstrolabeTier();
      },
      onOpenWorldMap: () => {
        this.openWorldMapModal();
      },
      onOpenEquipment: () => {
        this.openEquipmentModal();
      },
      onOpenSettings: () => {
        this.openSettingsModal();
      },
      getPromptLabel: (action) => this.inputManager.getPromptLabel(action),
      ...uiAudioHooks,
    });
    const uiRoot = this.hud.getRootElement();
    this.dialogueOverlay = new DialogueOverlay({ container: uiRoot, ...uiAudioHooks });
    this.altarModal = new AltarModal({ container: uiRoot, ...uiAudioHooks });
    this.worldMapModal = new WorldMapModal({ container: uiRoot, ...uiAudioHooks });
    this.equipmentModal = new EquipmentModal({ container: uiRoot, ...uiAudioHooks });
    this.settingsModal = new SettingsModal({ container: uiRoot, ...uiAudioHooks });
    this.touchControls = new TouchControlsOverlay({
      container: '#game',
      inputManager: this.inputManager,
    });

    // 5. Instantiate PlayerController with modifiers, stats & starting/equipped gear
    this.combatModifiers = this.computeCircuitModifiers();
    this.player = new PlayerController(this, {
      x: 240,
      y: 480,
      classId: this.initialClassId,
      hp: this.initialHp,
      vfx: this.vfx,
      audio: this.audio,
      modifiers: this.combatModifiers,
      levelStats: this.playerStats,
      depth: 22,
      onDeath: () => {
        this.handlePlayerDeath();
      },
      onForbiddenRiteCast: (skyHeatDelta) => {
        this.escalateSkyAlertWithAudio(skyHeatDelta);
      },
    });
    if (this.initialWeaponId) {
      this.player.equipWeapon(this.initialWeaponId);
    }
    if (this.initialRiteId) {
      this.player.equipRite(this.initialRiteId);
    }
    if (this.initialHp !== undefined) {
      this.player.applyHitOutcomeFromResolver(this.initialHp, this.player.getInterferenceState());
    }
    this.ensureClassStarterGearUnlocked(this.player.getClassData().id);

    // 6. CombatCoordinator
    this.combatCoordinator = new CombatCoordinator(this, this.player, {
      vfx: this.vfx,
      audio: this.audio,
      callbacks: {
        onHitStop: (ticks) => {
          this.triggerHitStop(ticks);
        },
        onResidueGained: (amount) => {
          if (amount > 0) {
            this.residueCount += amount;
          }
        },
        onEnemyKilled: () => {
          this.saveCurrentProgress();
        },
        onFirstAurielVeilBreak: () => {
          this.handleFirstAurielVeilBreak();
        },
        onBossDefeated: (bossId, residueDrop) => {
          this.handleBossDefeated(bossId, residueDrop);
        },
        onPlayerDied: () => {
          this.handlePlayerDeath();
        },
      },
    });

    // 7. Load initial room, attach camera follow, and start 60Hz worldstep loop
    this.enterRoom(this.currentRoomId, this.currentDoorId, true);

    this.physics.world.on('worldstep', this.handleWorldStep, this);
    this.scale.on(Phaser.Scale.Events.RESIZE, this.handleScaleResize, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.handleShutdown, this);
    this.events.once(Phaser.Scenes.Events.DESTROY, this.handleShutdown, this);

    // 8. Install optional ?debug=1 bridge and publish initial E2E snapshot
    this.installDebugBridge();
    this.syncHud();
    this.publishE2eState();
  }

  public update(time: number, delta: number): void {
    if (this.cleanedUp || !this.loadedRoom) return;

    const clampedDelta = Math.min(Math.max(delta, 0), 50);
    const paused = this.isGameplayPaused();
    const blocked = paused || this.isTransitioning;
    this.inputManager.setGameplayBlocked(blocked);

    if (paused) {
      const frame = this.inputManager.pollFrame(clampedDelta / FIXED_DT_MS);
      this.lastInputFrame = frame;
      this.currentActiveDevice = frame.activeDevice;
      this.handleSceneInputActions(frame, true);
      this.player.setInputLocked(true);
      if (!this.physics.world.isPaused) {
        this.physics.world.pause();
      }
    } else if (this.hitStopTicks > 0) {
      this.player.setInputLocked(false);
      if (!this.physics.world.isPaused) {
        this.physics.world.pause();
      }
      this.hitStopAccumulatorMs += clampedDelta;
      while (this.hitStopAccumulatorMs >= FIXED_DT_MS && this.hitStopTicks > 0) {
        this.hitStopTicks -= 1;
        this.hitStopAccumulatorMs -= FIXED_DT_MS;
      }
      if (this.hitStopTicks <= 0 && !this.isTransitioning) {
        this.physics.world.resume();
      }
    } else {
      const frame = this.inputManager.pollFrame(clampedDelta / FIXED_DT_MS);
      this.lastInputFrame = frame;
      this.currentActiveDevice = frame.activeDevice;
      this.handleSceneInputActions(frame, false);

      const pausedNow = this.isGameplayPaused();
      this.player.setInputLocked(this.isTransitioning || pausedNow);
      if (pausedNow) {
        if (!this.physics.world.isPaused) {
          this.physics.world.pause();
        }
      } else {
        if (this.physics.world.isPaused && !this.isTransitioning) {
          this.physics.world.resume();
        }
        if (!this.isTransitioning) {
          const canRiposte = this.combatCoordinator.hasRiposteTargetInRange(88);
          const hasPlungeClearance = this.checkPlayerPlungeClearance();
          this.player.applyFrameInput(frame, {
            hasPlungeClearance,
            canRiposte,
            onConsumeLmbPlunge: () => this.inputManager.consumeLmbPlunge(),
          });
          this.processRoomInteractAndLift(frame);
        }
      }
    }

    this.updateBossMusicState();

    this.vfx.update(clampedDelta);
    this.parallax.update(time, clampedDelta, {
      playerX: this.player.sprite.x,
      playerY: this.player.sprite.y,
      astrolabeTier: this.storyState.astrolabeTier,
      skyStage: this.skyAlert.stage,
      orbitalBeamActive: this.lastHazardResult?.orbitalBeamActive ?? this.skyAlert.orbitalBeamActive,
      beamTelegraphRatio:
        this.lastHazardResult?.orbitalBeamTelegraphRatio ?? getBeamTelegraphRatio(this.skyAlert),
      beamWorldX: this.lastHazardResult?.orbitalBeamWorldX ?? this.player.sprite.x,
    });
    this.renderResidueMarker(time * 0.001);
    this.updatePickupBuoyancy(time * 0.001);

    this.syncHud();
    this.publishE2eState();
  }

  private handleSceneInputActions(frame: InputFrameSnapshot, paused: boolean): void {
    const uiEdges = paused
      ? (
          this.inputManager as {
            pollUiEdges?: () => { pause: boolean; worldMap: boolean; equipmentMenu: boolean };
          }
        ).pollUiEdges?.()
      : undefined;

    if (
      this.settingsModal.isOpen() &&
      (this.settingsModal as { isListening?: () => boolean }).isListening?.()
    ) {
      return;
    }

    const pausePressed = uiEdges ? uiEdges.pause : frame.justPressed.pause;
    const worldMapPressed = uiEdges ? uiEdges.worldMap : frame.justPressed.world_map;
    const equipmentMenuPressed = uiEdges ? uiEdges.equipmentMenu : frame.justPressed.equipment_menu;

    // Pause / Esc closes active modal or opens SettingsModal
    if (pausePressed) {
      if (this.dialogueOverlay.isOpen()) {
        this.dialogueOverlay.close();
        this.audio.playUiConfirm();
        this.interactCooldownTicks = 12;
        return;
      }
      if (this.altarModal.isOpen()) {
        this.altarModal.close();
        this.audio.playUiConfirm();
        this.interactCooldownTicks = 12;
        return;
      }
      if (this.worldMapModal.isOpen()) {
        this.worldMapModal.close();
        this.audio.playUiConfirm();
        this.interactCooldownTicks = 12;
        return;
      }
      if (this.equipmentModal.isOpen()) {
        this.equipmentModal.close();
        this.audio.playUiConfirm();
        this.interactCooldownTicks = 12;
        return;
      }
      if (this.settingsModal.isOpen()) {
        this.settingsModal.close();
        this.audio.playUiConfirm();
        this.interactCooldownTicks = 12;
        return;
      }
      if (!paused) {
        this.hud.setControlsLegendOpen(false);
        this.openSettingsModal();
      }
      return;
    }

    if (worldMapPressed) {
      if (this.worldMapModal.isOpen()) {
        this.worldMapModal.close();
        this.audio.playUiConfirm();
        this.interactCooldownTicks = 12;
      } else if (!paused) {
        this.openWorldMapModal();
      }
      return;
    }

    if (equipmentMenuPressed) {
      if (this.equipmentModal.isOpen()) {
        this.equipmentModal.close();
        this.audio.playUiConfirm();
        this.interactCooldownTicks = 12;
      } else if (!paused) {
        this.openEquipmentModal();
      }
      return;
    }

    if (paused) return;

    if (frame.justPressed.astrolabe_tier) {
      this.handleCycleAstrolabeTier();
    }

    if (this.isDebugMode && this.debugSkyKey && Phaser.Input.Keyboard.JustDown(this.debugSkyKey)) {
      this.skyAlert = cycleSkyStageDebug(this.skyAlert);
      this.audio.setSkyAmbience(this.skyAlert.stage);
      const label =
        this.skyAlert.stage === 'grace'
          ? '은총 — 고요한 하늘'
          : this.skyAlert.stage === 'gaze'
            ? '응시의 식 — 전도성 폭우'
            : '가지치기의 천벌 — 열선 집속 경보';
      this.hud.showToast(
        '천공 경계 전환',
        label,
        this.skyAlert.stage === 'pruning' ? 'crimson' : this.skyAlert.stage === 'gaze' ? 'cyan' : 'gold',
      );
      this.saveCurrentProgress();
    }
  }

  private processRoomInteractAndLift(frame: InputFrameSnapshot): void {
    if (frame.justPressed.move_up) this.pendingLiftUpJustPressed = true;
    if (frame.justPressed.move_down) this.pendingLiftDownJustPressed = true;

    if (!frame.justPressed.interact || this.interactCooldownTicks > 0) return;

    if (this.isNearDroppedResidue()) {
      this.reclaimDroppedResidue();
      this.interactCooldownTicks = 12;
      return;
    }

    if (this.loadedRoom?.liftController && this.lastLiftSnapshot?.playerOnCage) {
      this.pendingLiftInteractJustPressed = true;
      this.interactCooldownTicks = 10;
      return;
    }

    const nearest = this.findNearestActiveInteractable();
    if (nearest) {
      this.triggerInteractable(nearest);
      this.interactCooldownTicks = 12;
      return;
    }

    if (this.loadedRoom?.liftController && this.lastLiftSnapshot?.promptTextKo) {
      this.pendingLiftInteractJustPressed = true;
      this.interactCooldownTicks = 10;
    }
  }

  private checkPlayerPlungeClearance(): boolean {
    const body = this.player.getBody();
    if (body.blocked.down) return false;
    const worldBounds = this.physics.world.bounds;
    if (worldBounds.bottom - body.bottom < 32) return false;

    const solidLayer = this.loadedRoom?.solidLayer;
    const onewayLayer = this.loadedRoom?.onewayLayer;
    if (solidLayer || onewayLayer) {
      const checkY = body.bottom + 30;
      for (const offsetX of [-10, 0, 10]) {
        const sTile = solidLayer?.getTileAtWorldXY(body.center.x + offsetX, checkY, true);
        if (sTile && sTile.collides) {
          return false;
        }
        const oTile = onewayLayer?.getTileAtWorldXY(body.center.x + offsetX, checkY, true);
        if (oTile && oTile.collides) {
          return false;
        }
      }
    }

    return true;
  }

  private handleWorldStep(): void {
    if (
      this.cleanedUp ||
      !this.loadedRoom ||
      this.isGameplayPaused() ||
      this.isTransitioning ||
      this.hitStopTicks > 0
    ) {
      return;
    }

    this.simTick += 1;
    this.simTimeSec += FIXED_DT_SEC;
    this.playTimeSec += FIXED_DT_SEC;

    if (this.doorTransitionGraceTicks > 0) this.doorTransitionGraceTicks -= 1;
    if (this.interactCooldownTicks > 0) this.interactCooldownTicks -= 1;
    if (this.blockedFeedbackCooldownTicks > 0) this.blockedFeedbackCooldownTicks -= 1;

    const prevStage = this.skyAlert.stage;
    this.skyAlert = tickSkyAlert(this.skyAlert);
    const inActiveCombat =
      this.isBossFightActive() || this.enemies.some((enemy) => enemy.isAlive());
    if (!inActiveCombat && this.skyAlert.heat > 0) {
      this.skyAlert = tickSkyDecay(this.skyAlert, FIXED_DT_SEC, 1.4);
    }
    if (this.skyAlert.stage !== prevStage) {
      this.audio.setSkyAmbience(this.skyAlert.stage);
    }

    this.combatCoordinator.stepTick(this.simTimeSec, {
      playerProtectedInSanctuary: this.isPlayerInAltarSanctuary(),
    });

    const playerBody = this.player.getBody();
    const frame = this.lastInputFrame;
    if (this.loadedRoom.liftController) {
      this.lastLiftSnapshot = this.loadedRoom.liftController.update(
        this.simTimeSec * 1000,
        FIXED_DT_MS,
        playerBody,
        {
          interactJustPressed: this.pendingLiftInteractJustPressed,
          upJustPressed: this.pendingLiftUpJustPressed,
          downJustPressed: this.pendingLiftDownJustPressed,
          upHeld: frame?.held.move_up ?? false,
          downHeld: frame?.held.move_down ?? false,
        },
      );
    } else {
      this.lastLiftSnapshot = null;
    }
    this.pendingLiftUpJustPressed = false;
    this.pendingLiftDownJustPressed = false;
    this.pendingLiftInteractJustPressed = false;

    if (this.hazardController) {
      const playerSnap = this.player.getSnapshot();
      const railSurgeActive = Boolean(this.boss?.isAlive() && this.boss.isRailSurgeActive());
      this.hazardController.setConduitSurgeActive(railSurgeActive);
      this.lastHazardResult = this.hazardController.stepTick({
        skyAlert: this.skyAlert,
        playerRect: this.player.getHurtbox(),
        playerCenterX: this.player.sprite.x,
        playerCenterY: playerBody.center.y,
        playerRadiationResist: playerSnap.radiationResist,
        playerAlive: this.player.isAlive(),
        astrolabeTier: this.storyState.astrolabeTier,
        conduitSurgeActive: railSurgeActive,
        onHazardDamage: (evt) => {
          const outcome = this.player.takeDamage({
            rawDamage: evt.rawDamage,
            damageKind: evt.damageKind,
            parryable: false,
            sourceX: evt.x - Math.sign(evt.knockbackX || 1) * 40,
          });
          if (outcome.hitStopFrames > 0) {
            this.triggerHitStop(outcome.hitStopFrames);
          }
          if (outcome.playerDied) {
            this.handlePlayerDeath();
          }
        },
        onBeamFiredAudio: () => {
          this.audio.playRite('aoe_shatter');
        },
        onPuddleDischargeAudio: () => {
          this.audio.playEnemyTelegraph();
        },
      });
    }

    this.loadedRoom.shortcutController.update(
      this.simTimeSec * 1000,
      FIXED_DT_MS,
      this.storyState,
      { bossFightActive: this.isBossFightActive() },
    );

    this.currentInteractPrompt = this.resolveCurrentInteractPrompt();
    this.checkSideEdgeDoorWalkthrough(playerBody);
  }

  private updateBossMusicState(): void {
    if (!this.boss || !this.boss.isAlive()) return;
    if (
      (this.boss.getPhase() === 2 || this.boss.getVeilState().isBroken) &&
      this.bossMusicPhase < 2
    ) {
      this.bossMusicPhase = 2;
      this.audio.setMusicState('boss_p2_veil_break', 0.5);
    } else if (this.boss.isEngaged() && this.bossMusicPhase === 0) {
      this.bossMusicPhase = 1;
      this.audio.setMusicState('boss_p1', 0.6);
    }
  }

  private hydrateSessionState(): void {
    const isNewGame = Boolean(this.initData.isNewGame);
    const save: SaveGameData | null = isNewGame
      ? null
      : (this.initData.saveData ?? this.saveRepo.load());

    if (save && !isNewGame) {
      this.initialClassId = this.initData.classId ?? save.classId ?? DEFAULT_CLASS_ID;
      this.currentRoomId =
        this.initData.roomId && ROOM_MAP_BY_ID[this.initData.roomId]
          ? this.initData.roomId
          : ROOM_MAP_BY_ID[save.roomId]
            ? save.roomId
            : DEFAULT_HUB_ROOM_ID;
      this.currentDoorId = this.initData.doorId ?? save.doorId ?? 'default';
      this.checkpointRoomId = ROOM_MAP_BY_ID[save.checkpointRoomId]
        ? save.checkpointRoomId
        : DEFAULT_HUB_ROOM_ID;
      this.relayAnchorRoomId =
        save.relayAnchorRoomId && ROOM_MAP_BY_ID[save.relayAnchorRoomId]
          ? save.relayAnchorRoomId
          : null;
      this.initialHp = save.hp > 0 ? save.hp : undefined;
      this.playerStats = sanitizeLevelStats(save.stats);
      this.initialWeaponId = save.equippedWeaponId;
      this.initialRiteId = save.equippedRiteId;
      this.unlockedWeapons = [...new Set((save.unlockedWeapons ?? []).filter((id) => WEAPON_IDS_SET.has(id)))];
      this.unlockedRites = [...new Set((save.unlockedRites ?? []).filter((id) => RITE_IDS_SET.has(id)))];
      this.storyState = hydrateStoryState({
        astrolabeTier: save.astrolabeTier,
        maxUnlockedTier: save.maxUnlockedTier,
        l07Choice: save.l07Choice,
        factions: save.factions,
        flags: {
          ...save.flags,
          flag_auriel_defeated: Boolean(save.bossDefeated || save.flags.flag_auriel_defeated),
        },
        defeatedBosses: save.defeatedBosses,
        endingId: save.endingId,
        discoveredRooms: save.discoveredRooms,
      });
      this.skyAlert = createSkyAlertState(save.skyHeat);
      this.collectedRelics = [...new Set(save.collectedRelics)];
      this.relicPlacements = toRelicBoardPlacements(save.equippedRelics);
      this.circuitWires = loadStoredWires();
      this.residueCount = Math.max(0, Math.floor(save.residueCount));
      this.residueDrop = save.residueDrop ? { ...save.residueDrop } : null;
      this.playTimeSec = Math.max(0, save.playTimeSec);
      return;
    }

    this.initialClassId = this.initData.classId ?? DEFAULT_CLASS_ID;
    this.currentRoomId =
      this.initData.roomId && ROOM_MAP_BY_ID[this.initData.roomId]
        ? this.initData.roomId
        : DEFAULT_HUB_ROOM_ID;
    this.currentDoorId = this.initData.doorId ?? 'spawn_hub';
    this.checkpointRoomId = DEFAULT_HUB_ROOM_ID;
    this.relayAnchorRoomId = null;
    this.initialHp = undefined;
    this.playerStats = createInitialLevelStats();
    this.initialWeaponId = undefined;
    this.initialRiteId = undefined;
    this.unlockedWeapons = [];
    this.unlockedRites = [];
    this.storyState = createStoryState();
    this.skyAlert = createSkyAlertState(0);
    this.collectedRelics = [];
    this.relicPlacements = [];
    this.circuitWires = [];
    persistStoredWires([]);
    this.residueCount = 0;
    this.residueDrop = null;
    this.playTimeSec = 0;
  }

  private ensureClassStarterGearUnlocked(classId: string): void {
    const cls = CLASS_LIST.find((c) => c.id === classId) ?? CLASS_LIST[0];
    if (!cls) return;
    if (!this.unlockedWeapons.includes(cls.startingWeaponId)) {
      this.unlockedWeapons.push(cls.startingWeaponId);
    }
    if (!this.unlockedRites.includes(cls.startingRiteId)) {
      this.unlockedRites.push(cls.startingRiteId);
    }
  }

  private enterRoom(roomId: string, entryDoorId?: string, isInitialEntry = false): void {
    const targetRoomId = ROOM_MAP_BY_ID[roomId] ? roomId : DEFAULT_HUB_ROOM_ID;
    this.destroyCurrentRoomEntities();

    this.storyState = recordDiscoveredRoom(this.storyState, targetRoomId);

    const room = loadRoom(this, targetRoomId, this.storyState, {
      entryDoorId,
      enableLighting: true,
      renderPropVisuals: true,
      parallax: this.parallax,
      collectedRelics: this.collectedRelics,
      collectedWeapons: this.unlockedWeapons,
      collectedRites: this.unlockedRites,
      liftCallbacks: {
        onUnlockFlag: (flagName) => {
          this.handleShortcutFlagUnlocked(flagName);
        },
        onLiftMove: () => {
          this.audio.playLiftMove();
        },
        onStopReached: (stop) => {
          this.audio.playBellToll(stop === 'bottom' ? 0.85 : 1.05);
        },
      },
      shortcutCallbacks: {
        onUnlockAudio: () => {
          this.audio.playBellToll(0.95);
        },
        onBlockedAudio: () => {
          this.audio.playGuardBlock();
        },
      },
    });

    // Consume already-unlocked items in this room
    for (const item of room.interactables) {
      if (item.kind === 'tablet_pickup' && this.storyState.flags.flag_s01_tablet_found) {
        room.consumeInteractable(item.id);
      } else if (
        item.kind === 'weapon_pickup' &&
        item.weaponId &&
        this.unlockedWeapons.includes(item.weaponId)
      ) {
        room.consumeInteractable(item.id);
      } else if (
        item.kind === 'rite_pickup' &&
        item.riteId &&
        this.unlockedRites.includes(item.riteId)
      ) {
        room.consumeInteractable(item.id);
      }
    }

    this.loadedRoom = room;
    this.currentRoomId = targetRoomId;
    this.currentDoorId = entryDoorId ?? 'default';
    this.lastLiftSnapshot = null;
    this.lastHazardResult = null;
    this.bossMusicPhase = 0;
    this.doorTransitionGraceTicks = 32;

    this.parallax.setZone(room.zone);
    this.audio.setMusicState(this.audio.getZoneMusicTrack(room.zone), 1.0);

    // Resolve deferred boss-arena death residue coordinates outside entrance door
    if (
      this.residueDrop &&
      this.residueDrop.roomId === targetRoomId &&
      (this.residueDrop.x < 0 || this.residueDrop.y < 0)
    ) {
      const targetArenaId = this.deferredBossArenaRoomId;
      const bossGate = room.doors.find(
        (d) =>
          (targetArenaId && d.targetRoomId === targetArenaId) ||
          d.doorId === 'boss_gate' ||
          d.objectType === 'boss_fog_gate',
      );
      const fallback = room.defaultSpawn;
      const rawDropX = bossGate ? Math.max(96, bossGate.centerX - 88) : fallback.x;
      const rawDropY = bossGate ? bossGate.bottomY - 28 : fallback.y;
      const safeDrop = this.snapPointToSafeFloor(room, rawDropX, rawDropY);
      this.residueDrop = {
        ...this.residueDrop,
        x: safeDrop.x,
        y: safeDrop.y,
      };
      this.deferredBossArenaRoomId = null;
    }

    this.physics.world.setBounds(0, 0, room.widthInPixels, room.heightInPixels);
    this.cameras.main.setBounds(0, 0, room.widthInPixels, room.heightInPixels);

    let spawn = room.getSpawnPoint(entryDoorId);
    const pendingSanctuary = this.pendingSanctuarySpawnKind;
    this.pendingSanctuarySpawnKind = null;
    if (pendingSanctuary) {
      const sanctuaryItem =
        room.interactables.find((item) => item.kind === pendingSanctuary) ??
        room.interactables.find((item) => item.kind === 'altar' || item.kind === 'relay_anchor');
      if (sanctuaryItem) {
        const safePt = this.snapPointToSafeFloor(room, sanctuaryItem.centerX, sanctuaryItem.bottomY - 18);
        spawn = {
          id: sanctuaryItem.id,
          x: safePt.x,
          y: safePt.y - 18,
          floorY: safePt.y + 18,
        };
      }
    }

    const facing: 1 | -1 = spawn.x > room.widthInPixels * 0.65 ? -1 : 1;
    this.player.setPosition(spawn.x, spawn.y, facing);
    this.player.setLadderZones(room.ladderRects);
    room.attachActorColliders(asDynamicBodyActor(this.player.sprite), {
      isDroppingThrough: () => this.player.isDroppingThrough(),
      isClimbingLadder: () => this.player.getSnapshot().isClimbing,
      attachLift: true,
    });

    this.cameras.main.startFollow(this.player.sprite, true, 0.14, 0.14);
    this.applyViewportCameraLayout();
    this.cameras.main.centerOn(spawn.x, spawn.y);

    this.registerPickupBuoyancy(room);
    this.spawnRoomEnemiesAndBoss(room);

    const nearbySanctuary = room.interactables.find(
      (item) =>
        (item.kind === 'altar' || item.kind === 'relay_anchor') &&
        Math.abs(spawn.x - item.centerX) <= 84 &&
        Math.abs(spawn.floorY - item.bottomY) <= 72,
    );
    if (pendingSanctuary || nearbySanctuary) {
      this.activateAltarSanctuaryBuffer(nearbySanctuary);
    }

    this.hazardController = new HazardController(this, room);
    this.residueMarkerGfx = this.add.graphics().setDepth(26);

    const subtitle = ZONE_SUBTITLE_KO[room.zone] ?? room.zone;
    this.hud.showAreaBanner(room.displayNameKo, subtitle);

    if (!isInitialEntry) {
      this.cameras.main.fadeIn(220, 10, 9, 14);
    }

    this.saveCurrentProgress();
  }

  private spawnRoomEnemiesAndBoss(room: LoadedRoom): void {
    const spawnedEnemies: EnemyAI[] = [];
    let spawnedBoss: AurielBossAI | null = null;

    for (const desc of room.enemies) {
      if (desc.isBoss) {
        if (!isBossDefeated(this.storyState, desc.enemyId)) {
          const bossDef = BOSS_LIST.find((b) => b.id === desc.enemyId);
          spawnedBoss = new AurielBossAI(this, {
            bossId: desc.enemyId,
            x: desc.x,
            y: desc.y,
            conduitRails: room.conduitRailRects,
            vfx: this.vfx,
            audio: this.audio,
            depth: 24,
            onFirstVeilBreak: () => {
              this.combatCoordinator.notifyFirstAurielVeilBreak();
            },
            onPhase2Start: () => {
              const title =
                this.storyState.astrolabeTier >= 2
                  ? `${bossDef?.techName ?? desc.enemyId} · 제2위상 가동`
                  : `${bossDef?.mythName ?? desc.enemyId} · 제2위상`;
              const isTouch =
                this.inputManager.isTouchUiVisible() || this.currentActiveDevice === 'touch';
              const riteHint = isTouch
                ? '기도 파동 비술로 영창을 끊으십시오.'
                : `[${this.inputManager.getPromptLabel('rite')}] 기도 파동으로 영창을 끊으십시오.`;
              this.hud.showToast(
                title,
                `강력한 제2위상 술식이 개방됩니다! ${riteHint}`,
                'crimson',
              );
            },
            onDefeated: (bossRef, residueDrop) => {
              this.combatCoordinator.notifyBossDefeated(bossRef.id, residueDrop);
            },
          });
          room.attachActorColliders(asDynamicBodyActor(spawnedBoss.sprite), { attachLift: false });
        }
      } else {
        const enemy = this.createStandardEnemy(room, desc.enemyId, desc.x, desc.y, desc.patrolRadiusPx);
        spawnedEnemies.push(enemy);
      }
    }

    this.enemies = spawnedEnemies;
    this.boss = spawnedBoss;
    this.combatCoordinator.setEnemies(this.enemies);
    this.combatCoordinator.setBoss(this.boss);
  }

  private createStandardEnemy(
    room: LoadedRoom,
    enemyId: string,
    x: number,
    y: number,
    patrolRadiusPx?: number,
  ): EnemyAI {
    const enemy = new EnemyAI(this, {
      enemyId,
      x,
      y,
      patrolRadiusPx,
      vfx: this.vfx,
      audio: this.audio,
      depth: 20,
      onDeath: (enemyRef, residueDrop) => {
        this.combatCoordinator.notifyEnemyDeath(
          enemyRef.id,
          residueDrop,
          enemyRef.sprite.x,
          enemyRef.sprite.y,
        );
      },
    });
    room.attachActorColliders(asDynamicBodyActor(enemy.sprite), { attachLift: false });
    return enemy;
  }

  private respawnRoomNonBossEnemies(): void {
    if (!this.loadedRoom) return;
    for (const enemy of this.enemies) {
      enemy.destroy();
    }
    const respawned: EnemyAI[] = [];
    for (const desc of this.loadedRoom.enemies) {
      if (desc.isBoss) continue;
      respawned.push(
        this.createStandardEnemy(this.loadedRoom, desc.enemyId, desc.x, desc.y, desc.patrolRadiusPx),
      );
    }
    this.enemies = respawned;
    this.combatCoordinator.setEnemies(this.enemies);
  }

  private transitionToRoom(targetRoomId: string, targetDoorId?: string): void {
    if (this.isTransitioning) return;
    if (!ROOM_MAP_BY_ID[targetRoomId]) return;

    this.isTransitioning = true;
    this.player.setInputLocked(true);
    this.player.sprite.setVelocity(0, 0);

    const cam = this.cameras.main;
    cam.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      if (this.cleanedUp) return;
      this.enterRoom(targetRoomId, targetDoorId, false);
      this.isTransitioning = false;
      this.player.setInputLocked(false);
    });
    cam.fadeOut(170, 10, 9, 14);
  }

  private destroyCurrentRoomEntities(): void {
    for (const entry of this.pickupVisuals) {
      entry.glow.destroy();
    }
    this.pickupVisuals = [];

    for (const enemy of this.enemies) {
      enemy.destroy();
    }
    this.enemies = [];

    if (this.boss) {
      this.boss.destroy();
      this.boss = null;
    }

    this.combatCoordinator?.setEnemies([]);
    this.combatCoordinator?.setBoss(null);

    if (this.hazardController) {
      this.hazardController.destroy();
      this.hazardController = null;
    }

    if (this.residueMarkerGfx) {
      this.residueMarkerGfx.destroy();
      this.residueMarkerGfx = null;
    }

    if (this.loadedRoom) {
      this.loadedRoom.destroy();
      this.loadedRoom = null;
    }
    this.sanctuaryAltarCenter = null;
    this.sanctuarySafeActive = false;
  }

  private checkSideEdgeDoorWalkthrough(playerBody: Phaser.Physics.Arcade.Body): void {
    if (!this.loadedRoom || this.isTransitioning || this.doorTransitionGraceTicks > 0) return;
    if (this.lastLiftSnapshot?.playerOnCage || this.lastLiftSnapshot?.isMoving) return;

    const vx = playerBody.velocity.x;
    if (Math.abs(vx) < 40) return;

    const playerRect = this.player.getHurtbox();
    const roomW = this.loadedRoom.widthInPixels;
    const interiorOnlyDoorIds = new Set([
      'floor_grate_down',
      'up_to_road',
      'drain_hatch',
      'root_pipe',
      'up_to_s01',
      'lift_mid_stop',
      'belltower_ladder',
      'drop_to_belltower',
      'substation_pocket',
      'south_platform9',
      'down_lift',
    ]);
    const allDoorCenters = this.loadedRoom.doors.map((d) => d.centerX);
    const minDoorX = allDoorCenters.length > 0 ? Math.min(...allDoorCenters) : 0;
    const maxDoorX = allDoorCenters.length > 0 ? Math.max(...allDoorCenters) : roomW;

    for (const trigger of this.loadedRoom.doorTriggers) {
      const spec = trigger.spec;
      if (spec.objectType !== 'door') continue;
      if (spec.doorId && interiorOnlyDoorIds.has(spec.doorId)) {
        continue;
      }

      const isOutermostLeft = spec.centerX < roomW * 0.19 && spec.centerX <= minDoorX + 8;
      const isOutermostRight = spec.centerX > roomW * 0.81 && spec.centerX >= maxDoorX - 8;
      if (!isOutermostLeft && !isOutermostRight) continue;
      if (isOutermostLeft && vx > -40) continue;
      if (isOutermostRight && vx < 40) continue;

      const bounds = trigger.zone.getBounds();
      if (!Phaser.Geom.Intersects.RectangleToRectangle(playerRect, bounds)) continue;

      this.attemptDoorTraversal(spec, false);
      return;
    }
  }

  private attemptDoorTraversal(door: DoorGateSpec, explicitInteract: boolean): void {
    if (!this.loadedRoom) return;
    const evalRes = this.loadedRoom.shortcutController.evaluateDoor(door, this.storyState, {
      bossFightActive: this.isBossFightActive(),
    });

    if (evalRes.passable) {
      if (evalRes.unlocksFlagOnTraverse) {
        this.handleShortcutFlagUnlocked(evalRes.unlocksFlagOnTraverse);
      }
      this.transitionToRoom(door.targetRoomId, door.targetDoorId);
      return;
    }

    if (!explicitInteract && this.blockedFeedbackCooldownTicks > 0) return;
    this.blockedFeedbackCooldownTicks = 48;

    this.loadedRoom.shortcutController.triggerBlockedFeedback(door.doorId ?? door.id);

    if (explicitInteract) {
      if (evalRes.reason === 'sealed_preview' || evalRes.reason === 'ability_locked') {
        this.dialogueOverlay.openNotice(
          door.labelKo,
          [evalRes.blockedMessageKo],
          door.targetDisplayNameKo,
          () => {
            this.interactCooldownTicks = 12;
          },
        );
      } else {
        this.hud.showToast(door.labelKo, evalRes.blockedMessageKo, 'crimson');
      }
    } else {
      this.hud.showToast(door.labelKo, evalRes.blockedMessageKo, 'crimson');
    }
  }

  private findNearestActiveInteractable(): InteractablePoint | null {
    if (!this.loadedRoom) return null;
    const px = this.player.sprite.x;
    const py = this.player.sprite.y;
    const nearest = this.loadedRoom.findNearestInteractable(px, py, 96);
    if (!nearest) return null;
    if (nearest.kind === 'tablet_pickup' && this.storyState.flags.flag_s01_tablet_found) {
      return null;
    }
    if (nearest.kind === 'weapon_pickup' && nearest.weaponId && this.unlockedWeapons.includes(nearest.weaponId)) {
      return null;
    }
    if (nearest.kind === 'rite_pickup' && nearest.riteId && this.unlockedRites.includes(nearest.riteId)) {
      return null;
    }
    return nearest;
  }

  private formatPromptWithBoundInteractKey(rawPrompt: string): string {
    const keyLabel = this.inputManager.getPromptLabel('interact');
    return rawPrompt.replace(/\[E\]/g, `[${keyLabel}]`);
  }

  private resolveCurrentInteractPrompt(): string | null {
    if (!this.loadedRoom) return null;
    const keyLabel = this.inputManager.getPromptLabel('interact');

    if (this.isNearDroppedResidue() && this.residueDrop) {
      return `[${keyLabel}] 떨어진 잔재 회수 (${this.residueDrop.amount})`;
    }

    if (this.lastLiftSnapshot?.playerOnCage && this.lastLiftSnapshot.promptTextKo) {
      return this.formatPromptWithBoundInteractKey(this.lastLiftSnapshot.promptTextKo);
    }

    const nearest = this.findNearestActiveInteractable();
    if (nearest) {
      if (
        (nearest.kind === 'door' || nearest.kind === 'sealed_gate' || nearest.kind === 'boss_fog_gate') &&
        nearest.door
      ) {
        const evalRes = this.loadedRoom.shortcutController.evaluateDoor(nearest.door, this.storyState, {
          bossFightActive: this.isBossFightActive(),
        });
        return this.formatPromptWithBoundInteractKey(evalRes.promptTextKo);
      }
      if (nearest.kind === 'relic') {
        const name =
          this.storyState.astrolabeTier >= 2
            ? (nearest.techName ?? nearest.labelKo)
            : (nearest.mythName ?? nearest.labelKo);
        return `[${keyLabel}] ${name} 회수`;
      }
      if (nearest.kind === 'weapon_pickup' || nearest.kind === 'rite_pickup') {
        const name =
          this.storyState.astrolabeTier >= 2
            ? (nearest.techName ?? nearest.labelKo)
            : (nearest.mythName ?? nearest.labelKo);
        return `[${keyLabel}] ${name} 획득`;
      }
      if (nearest.kind === 'shortcut_lever' && this.storyState.flags.flag_z1_lift_unlocked) {
        return '화물 승강기 빗장이 이미 열려 있다';
      }
      return this.formatPromptWithBoundInteractKey(nearest.promptTextKo);
    }

    if (this.lastLiftSnapshot?.promptTextKo) {
      return this.formatPromptWithBoundInteractKey(this.lastLiftSnapshot.promptTextKo);
    }

    return null;
  }

  private triggerInteractable(item: InteractablePoint): void {
    if (!this.loadedRoom) return;

    switch (item.kind) {
      case 'npc': {
        const npcId = resolveDialogueNpcId(item.npcId);
        if (!npcId) return;
        this.audio.playUiConfirm();
        this.dialogueOverlay.openNpcDialogue(npcId, this.storyState, {
          onSpokeNpc: (spokenId) => {
            if (spokenId === 'marcus_ash_friar' && !this.storyState.flags.flag_spoke_marcus_intro) {
              this.storyState = recordSpokeMarcusIntro(this.storyState);
              this.saveCurrentProgress();
            }
          },
          onDeliverTablet: () => {
            const res = deliverTabletToLina(this.storyState);
            this.storyState = res.next;
            if (res.unlockedNewTier) {
              this.audio.playTierUnlock();
              const tierKey = this.inputManager.getPromptLabel('astrolabe_tier');
              this.hud.showToast(
                '성좌의 진단 Lv.1 해금',
                `리나가 검은 모래 석판의 광학 렌즈를 장착했습니다. [${tierKey}] 키로 진단 층위를 전환할 수 있습니다.`,
                'gold',
              );
            }
            this.saveCurrentProgress();
            return this.storyState;
          },
          onClose: () => {
            this.interactCooldownTicks = 12;
          },
        });
        break;
      }

      case 'tablet_pickup': {
        if (!this.storyState.flags.flag_s01_tablet_found) {
          this.storyState = recordS01TabletFound(this.storyState);
          this.loadedRoom.consumeInteractable(item.id);
          this.audio.playTierUnlock();
          this.vfx.triggerParryRing(item.centerX, item.bottomY - 28);
          this.hud.showToast(
            '금지된 검은 모래 석판 획득',
            '종루 마을(H01)의 수석 렌즈공 리나에게 가져가면 황동 성좌의 렌즈를 개방할 수 있습니다.',
            'gold',
          );
          this.saveCurrentProgress();
        }
        break;
      }

      case 'weapon_pickup': {
        const weaponId = item.weaponId;
        if (weaponId && WEAPON_IDS_SET.has(weaponId)) {
          if (!this.unlockedWeapons.includes(weaponId)) {
            this.unlockedWeapons.push(weaponId);
          }
          this.loadedRoom.consumeInteractable(item.id);
          const names = WEAPON_NAME_MAP.get(weaponId);
          const displayName = names
            ? this.storyState.astrolabeTier >= 2
              ? names.techName
              : names.mythName
            : item.labelKo;
          this.audio.playTierUnlock();
          this.vfx.triggerParryRing(item.centerX, item.bottomY - 24);
          this.hud.showToast(
            `무장 획득 — ${displayName}`,
            `[${this.inputManager.getPromptLabel('equipment_menu')}] 장비창이나 접지 제단에서 장착할 수 있습니다.`,
            'gold',
          );
          this.saveCurrentProgress();
        }
        break;
      }

      case 'rite_pickup': {
        const riteId = item.riteId;
        if (riteId && RITE_IDS_SET.has(riteId)) {
          if (!this.unlockedRites.includes(riteId)) {
            this.unlockedRites.push(riteId);
          }
          this.loadedRoom.consumeInteractable(item.id);
          const names = RITE_NAME_MAP.get(riteId);
          const displayName = names
            ? this.storyState.astrolabeTier >= 2
              ? names.techName
              : names.mythName
            : item.labelKo;
          this.audio.playTierUnlock();
          this.vfx.triggerParryRing(item.centerX, item.bottomY - 24);
          this.hud.showToast(
            `기도·비술 해금 — ${displayName}`,
            `[${this.inputManager.getPromptLabel('equipment_menu')}] 장비창이나 접지 제단에서 교체할 수 있습니다.`,
            'cyan',
          );
          this.saveCurrentProgress();
        }
        break;
      }

      case 'relic': {
        const relicId = item.relicId;
        if (relicId && !this.collectedRelics.includes(relicId)) {
          this.collectedRelics.push(relicId);
          this.loadedRoom.consumeInteractable(item.id);
          const names = RELIC_NAMES_KO[relicId];
          const displayName = names
            ? this.storyState.astrolabeTier >= 2
              ? names.tech
              : names.myth
            : item.labelKo;
          this.audio.playTierUnlock();
          this.vfx.triggerParryRing(item.centerX, item.bottomY - 24);
          this.hud.showToast(
            `성좌의 부품 획득 — ${displayName}`,
            '접지 제단의 4×4 성좌 회로판에 장착해 전투 능력을 강화할 수 있습니다.',
            this.storyState.astrolabeTier >= 2 ? 'cyan' : 'gold',
          );
          this.saveCurrentProgress();
        }
        break;
      }

      case 'altar':
      case 'relay_anchor': {
        const mode = item.kind === 'relay_anchor' ? 'relay' : 'grounding';
        if (mode === 'grounding') {
          this.checkpointRoomId = this.currentRoomId;
          this.relayAnchorRoomId = null;
        } else {
          this.relayAnchorRoomId = this.currentRoomId;
        }
        this.saveCurrentProgress();
        this.audio.playBellToll(mode === 'relay' ? 1.15 : 0.95);
        this.openAltarModal(mode);
        break;
      }

      case 'shortcut_lever': {
        const flag = item.unlocksFlag ?? 'flag_z1_lift_unlocked';
        this.loadedRoom.shortcutController.triggerLeverUnlock(
          item.leverId ?? flag,
          item.centerX,
          item.bottomY - 24,
        );
        this.handleShortcutFlagUnlocked(flag);
        break;
      }

      case 'l07_console': {
        this.pendingVictoryChoice = null;
        this.audio.playUiConfirm();
        this.dialogueOverlay.openL07ControlAltar(this.storyState, {
          onL07Choice: (choice) => {
            const res = applyL07AltarChoice(this.storyState, choice);
            this.storyState = res.next;
            if (res.applied) {
              this.escalateSkyAlertWithAudio(res.skyHeatDelta);
              this.audio.playTierUnlock();
              this.pendingVictoryChoice = choice;
              this.hud.showToast(
                '성좌의 진단 Lv.3 영구 해금',
                choice === 'seal'
                  ? '성문 내실의 명령을 봉인했습니다. 화물 승강기(L08)가 개방되었습니다.'
                  : '고대 통신 복원을 개시했습니다. 하늘의 시선이 집중되며 화물 승강기(L08)가 열렸습니다.',
                'cyan',
              );
              this.saveCurrentProgress();
            }
            return this.storyState;
          },
          onClose: () => {
            this.interactCooldownTicks = 14;
            if (this.pendingVictoryChoice) {
              const choice = this.pendingVictoryChoice;
              this.pendingVictoryChoice = null;
              this.showL07VictoryBanner(choice);
            }
          },
        });
        break;
      }

      case 'door':
      case 'sealed_gate':
      case 'boss_fog_gate': {
        if (item.door) {
          this.attemptDoorTraversal(item.door, true);
        }
        break;
      }
    }
  }

  private openAltarModal(mode: 'grounding' | 'relay', initialTab?: AltarTabId): void {
    if (!this.loadedRoom) return;
    const snap = this.player.getSnapshot();
    this.altarModal.open(mode, {
      roomId: this.currentRoomId,
      roomDisplayNameKo: this.loadedRoom.displayNameKo,
      currentClassId: snap.classId,
      storyState: this.storyState,
      collectedRelics: this.collectedRelics,
      initialRelicPlacements: this.relicPlacements,
      initialWires: this.circuitWires,
      initialTab,
      playerStats: this.playerStats,
      residueCount: this.residueCount,
      unlockedWeapons: this.unlockedWeapons,
      unlockedRites: this.unlockedRites,
      equippedWeaponId: snap.weaponId,
      equippedRiteId: snap.riteId,
      discoveredRooms: this.storyState.discoveredRooms,
      inBossFight: this.isBossFightActive(),
      onRest: () => {
        this.player.restAtAltar();
        this.skyAlert = createSkyAlertState(0);
        this.audio.setSkyAmbience('grace');
        this.audio.playBellToll(1.0);
        this.respawnRoomNonBossEnemies();
        this.activateAltarSanctuaryBuffer();
        this.hud.showToast(
          mode === 'relay' ? '비상 릴레이 앵커 동기화' : '접지 제단 휴식 완료',
          '체력·성수·기력이 모두 회복되고 구역의 적들이 다시 자리잡았습니다.',
          mode === 'relay' ? 'cyan' : 'gold',
        );
        this.saveCurrentProgress();
      },
      onSelectClass:
        this.currentRoomId === DEFAULT_HUB_ROOM_ID
          ? (classId) => {
              this.player.switchClass(classId);
              this.player.setCombatModifiers(this.combatModifiers);
              this.ensureClassStarterGearUnlocked(classId);
              this.audio.playEquipSwap();
              this.audio.playBellToll(1.1);
              this.hud.showToast(
                '출신 직군 변경',
                `${this.player.getSnapshot().classNameKo} 무장으로 전환했습니다.`,
                'gold',
              );
              this.saveCurrentProgress();
            }
          : undefined,
      onLevelUp: (attr: LevelAttribute) => {
        const res = applyLevelUp(this.playerStats, attr, this.residueCount);
        if (!res.ok) return;
        this.playerStats = res.nextStats;
        this.residueCount = res.nextResidue;
        this.player.applyLevelStats(this.playerStats);
        this.audio.playLevelUp();
        this.saveCurrentProgress();
        return { stats: this.playerStats, residueCount: this.residueCount };
      },
      onEquipWeapon: (weaponId) => {
        if (!this.unlockedWeapons.includes(weaponId)) return;
        if (this.player.equipWeapon(weaponId)) {
          this.audio.playEquipSwap();
          this.saveCurrentProgress();
        }
      },
      onEquipRite: (riteId) => {
        if (!this.unlockedRites.includes(riteId)) return;
        if (this.player.equipRite(riteId)) {
          this.audio.playEquipSwap();
          this.saveCurrentProgress();
        }
      },
      onFastTravel: (targetRoomId) => {
        this.performFastTravel(targetRoomId);
      },
      onCircuitChange: (placements, wires, solvedEffects) => {
        this.relicPlacements = placements.map((p) => ({ ...p }));
        this.circuitWires = wires.map((w) => ({ ...w }));
        persistStoredWires(this.circuitWires);
        this.combatModifiers = extractCombatModifiers(solvedEffects);
        this.player.setCombatModifiers(this.combatModifiers);
        this.audio.playUiConfirm();
        this.saveCurrentProgress();
      },
      onClose: () => {
        this.interactCooldownTicks = 12;
      },
    });
  }

  private openWorldMapModal(): void {
    if (!this.loadedRoom) return;
    if (this.dialogueOverlay.isOpen() || this.altarModal.isOpen() || this.deathOverlayVisible || this.victoryOverlayVisible) {
      return;
    }
    this.audio.playUiConfirm();
    this.worldMapModal.open({
      currentRoomId: this.currentRoomId,
      discoveredRooms: this.storyState.discoveredRooms,
      defeatedBosses: this.storyState.defeatedBosses,
      inBossFight: this.isBossFightActive(),
      storyState: this.storyState,
      activeDevice: this.currentActiveDevice,
      onFastTravel: (targetRoomId) => {
        this.performFastTravel(targetRoomId);
      },
      onClose: () => {
        this.interactCooldownTicks = 12;
      },
    });
  }

  private openEquipmentModal(): void {
    if (!this.loadedRoom) return;
    if (this.dialogueOverlay.isOpen() || this.altarModal.isOpen() || this.deathOverlayVisible || this.victoryOverlayVisible) {
      return;
    }
    const snap = this.player.getSnapshot();
    this.audio.playUiConfirm();
    this.equipmentModal.open({
      classId: snap.classId,
      stats: this.playerStats,
      unlockedWeapons: this.unlockedWeapons,
      unlockedRites: this.unlockedRites,
      equippedWeaponId: snap.weaponId,
      equippedRiteId: snap.riteId,
      astrolabeTier: this.storyState.astrolabeTier,
      activeDevice: this.currentActiveDevice,
      onEquipWeapon: (weaponId) => {
        if (!this.unlockedWeapons.includes(weaponId)) return;
        if (this.player.equipWeapon(weaponId)) {
          this.audio.playEquipSwap();
          this.saveCurrentProgress();
        }
      },
      onEquipRite: (riteId) => {
        if (!this.unlockedRites.includes(riteId)) return;
        if (this.player.equipRite(riteId)) {
          this.audio.playEquipSwap();
          this.saveCurrentProgress();
        }
      },
      onClose: () => {
        this.interactCooldownTicks = 12;
      },
    });
  }

  private openSettingsModal(): void {
    this.audio.playUiConfirm();
    const settingsCtx: SettingsModalContext = {
      bindings: this.inputManager.getBindings(),
      muted: this.audio.isMuted(),
      masterVolume: this.audio.getMasterVolume(),
      reduceShake: this.reduceShake,
      touchControlsMode: this.inputManager.getTouchControlsMode(),
      activeDevice: this.currentActiveDevice,
      onTouchControlsModeChange: (mode) => {
        this.inputManager.setTouchControlsMode(mode);
        this.audio.playUiConfirm();
        this.syncHud();
        this.publishE2eState();
      },
      onRebind: (action: GameAction, src) => {
        const next = this.inputManager.setBinding(action, src);
        this.audio.playUiConfirm();
        return next;
      },
      onResetBindings: () => {
        const next = this.inputManager.resetBindings();
        this.audio.playUiConfirm();
        return next;
      },
      onToggleMute: () => {
        const nextMuted = this.audio.toggleMute();
        this.audio.playUiConfirm();
        return nextMuted;
      },
      onVolumeChange: (v) => {
        this.audio.setMasterVolume(v);
      },
      onToggleReduceShake: (reduce) => {
        this.reduceShake = reduce;
        saveReduceShake(reduce);
        this.vfx.setReduceShake(reduce);
        this.parallax.setReduceShake(reduce);
        this.audio.playUiConfirm();
      },
      onReturnToTitle: () => {
        this.audio.playUiConfirm();
        this.saveCurrentProgress();
        this.scene.start('TitleClassSelectScene');
      },
      onClose: () => {
        this.interactCooldownTicks = 12;
      },
    };
    this.settingsModal.open(settingsCtx);
  }

  private performFastTravel(targetRoomId: string): void {
    if (this.isBossFightActive()) {
      this.hud.showToast('이동 불가', '보스 전투 중에는 빠른 이동할 수 없습니다.', 'crimson');
      return;
    }
    if (!ROOM_MAP_BY_ID[targetRoomId] || targetRoomId === this.currentRoomId) return;
    if (this.altarModal.isOpen()) this.altarModal.close();
    if (this.worldMapModal.isOpen()) this.worldMapModal.close();
    this.pendingSanctuarySpawnKind = 'altar';
    this.audio.playFastTravel();
    this.transitionToRoom(targetRoomId, 'default');
  }

  private showL07VictoryBanner(choice: L07BranchChoice): void {
    const summary =
      choice === 'seal'
        ? '사흘 전의 발신 명령을 봉인하고 종루 마을을 지키기로 결단했습니다. 이제 동쪽 아래 화물 승강 수직갱(L08)을 타고 접지 제단(L04)과 종루 마을(H01)로 직통 귀환할 수 있습니다.'
        : '성좌의 관측 신호를 복원해 하늘 너머의 진실을 깨웠습니다. 이제 화물 승강 수직갱(L08)을 타고 접지 제단(L04)과 종루 마을(H01)로 내려가 변화한 세계를 확인하십시오.';
    this.victoryOverlayVisible = true;
    this.hud.showVictoryBanner(
      summary,
      () => {
        this.victoryOverlayVisible = false;
        this.interactCooldownTicks = 12;
      },
      choice === 'seal' ? '봉인의 결단 · 성좌의 Lv.3 해금' : '복원의 결단 · 성좌의 Lv.3 해금',
    );
  }

  private showC01EndingBanner(endingId: CampaignEndingId): void {
    const titles: Record<CampaignEndingId, string> = {
      breaking_enclosure: '종막 I · 울타리를 부수는 여명',
      new_covenant: '종막 II · 새로운 천궁의 언약',
      gilded_slumber: '종막 III · 황금빛 안식',
    };
    const summaries: Record<CampaignEndingId, string> = {
      breaking_enclosure:
        '천궁의 궤도 봉인을 해제하고 인간들에게 하늘을 되돌렸습니다. 잿빛 구름 너머로 여명의 빛이 비춥니다.',
      new_covenant:
        '남은 시스템과 순례자들의 목소리를 엮어 새로운 공존의 규약을 세웠습니다. 성좌의 종이 다시 울립니다.',
      gilded_slumber:
        '망가진 궤도 장막을 다시 깁고 도시를 고요한 잠에 들게 했습니다. 황금빛 황혼이 천궁을 감쌉니다.',
    };
    this.victoryOverlayVisible = true;
    this.hud.showVictoryBanner(
      summaries[endingId],
      () => {
        this.victoryOverlayVisible = false;
        this.interactCooldownTicks = 12;
      },
      titles[endingId],
    );
  }

  private handleShortcutFlagUnlocked(flagName: string): void {
    const prev = this.storyState;
    this.storyState = recordShortcutFlag(this.storyState, flagName);
    if (this.storyState === prev) return;

    this.audio.playBellToll(0.92);
    const toastCopy = SHORTCUT_TOAST_KO[flagName] ?? {
      title: '단축로 개방',
      body: '새로운 구역 통행 빗장이 열렸습니다.',
    };
    this.hud.showToast(toastCopy.title, toastCopy.body, 'gold');
    this.saveCurrentProgress();
  }

  private handleFirstAurielVeilBreak(): void {
    const res = recordAurielVeilBreak(this.storyState);
    this.storyState = res.next;
    if (res.unlockedNewTier) {
      this.audio.playTierUnlock();
      this.hud.showToast(
        '장막 파쇄 · 성좌의 진단 Lv.2 해금',
        '황금 외피가 부서지며 수호자의 냉혹한 기계 골격과 청록 텔레메트리가 드러났습니다!',
        'cyan',
      );
    }
    this.saveCurrentProgress();
  }

  private handleBossDefeated(bossId: string, residueDrop: number): void {
    const res = recordBossDefeated(this.storyState, bossId);
    this.storyState = res.next;
    if (residueDrop > 0) {
      this.residueCount += residueDrop;
    }

    const bossDef = BOSS_LIST.find((b) => b.id === bossId);
    const unlockedNames: string[] = [];
    if (bossDef) {
      for (const rewardId of bossDef.rewards) {
        if (WEAPON_IDS_SET.has(rewardId)) {
          if (!this.unlockedWeapons.includes(rewardId)) {
            this.unlockedWeapons.push(rewardId);
            unlockedNames.push(WEAPON_NAME_MAP.get(rewardId)?.mythName ?? rewardId);
          }
          this.loadedRoom?.consumeInteractable(rewardId);
        } else if (RITE_IDS_SET.has(rewardId)) {
          if (!this.unlockedRites.includes(rewardId)) {
            this.unlockedRites.push(rewardId);
            unlockedNames.push(RITE_NAME_MAP.get(rewardId)?.mythName ?? rewardId);
          }
          this.loadedRoom?.consumeInteractable(rewardId);
        } else if (rewardId === 'record_current_packet_01') {
          unlockedNames.push(
            this.storyState.astrolabeTier >= 2
              ? '신호 패킷 [3일 전 명령]'
              : '수호천사의 명패 기록',
          );
        }
      }
    }

    if (bossId === 'golden_shepherd_crown') {
      this.audio.setMusicState('victory', 0.8);
      this.saveCurrentProgress();
      this.dialogueOverlay.openC01EndingChoice(this.storyState, {
        onChooseEnding: (endingId) => {
          this.storyState = recordEnding(this.storyState, endingId);
          this.saveCurrentProgress();
          return this.storyState;
        },
        onClose: () => {
          this.interactCooldownTicks = 12;
          if (this.storyState.endingId) {
            this.showC01EndingBanner(this.storyState.endingId);
          }
        },
      });
      return;
    }

    this.audio.playBellToll(0.7);
    if (this.loadedRoom) {
      this.audio.setMusicState(this.audio.getZoneMusicTrack(this.loadedRoom.zone), 1.5);
    }

    const bossTitle = bossDef?.mythName ?? bossId;
    const remaining = getRemainingCharterGuardians(this.storyState);
    const rewardSuffix =
      unlockedNames.length > 0 ? ` 새 무장 [${unlockedNames.join(', ')}] 획득!` : '';
    const mandateSuffix =
      this.storyState.flags.flag_charter_mandates_ready
        ? ' 네 봉인 수호자가 모두 쓰러져 백탑의 성채 문이 열렸습니다!'
        : ` (남은 봉인 수호자 ${remaining.length}위)`;

    this.hud.showToast(
      `${bossTitle} 격파`,
      `잔재 ${residueDrop}을 획득했습니다.${rewardSuffix}${mandateSuffix}`,
      'cyan',
    );
    this.saveCurrentProgress();
  }

  private findUnlockedBossExitDoor(): DoorGateSpec | undefined {
    const room = this.loadedRoom;
    if (!room || room.doors.length === 0) return undefined;

    const passableDoors = room.doors.filter((door) => {
      if (!door.targetRoomId) return false;
      const evalRes = room.shortcutController.evaluateDoor(door, this.storyState, {
        bossFightActive: false,
      });
      return evalRes.passable;
    });

    const unconditionalEntrance = passableDoors.find(
      (door) => !door.requiredFlag && !door.requiredAbility,
    );
    return unconditionalEntrance ?? passableDoors[0] ?? room.doors[0];
  }

  private handlePlayerDeath(): void {
    if (this.deathOverlayVisible || this.cleanedUp) return;
    this.deathOverlayVisible = true;
    this.hitStopTicks = 0;

    const isBossRoom = Boolean(this.boss && this.boss.isAlive());
    const exitDoor = isBossRoom ? this.findUnlockedBossExitDoor() : undefined;

    if (this.residueCount > 0) {
      const amount = this.residueCount;
      this.residueCount = 0;
      if (exitDoor && exitDoor.targetRoomId) {
        this.deferredBossArenaRoomId = this.currentRoomId;
        this.residueDrop = {
          roomId: exitDoor.targetRoomId,
          x: -1,
          y: -1,
          amount,
        };
      } else {
        this.deferredBossArenaRoomId = null;
        const safePos = this.loadedRoom
          ? this.snapPointToSafeFloor(this.loadedRoom, this.player.sprite.x, this.player.sprite.y)
          : { x: Math.round(this.player.sprite.x), y: Math.round(this.player.sprite.y) };
        this.residueDrop = {
          roomId: this.currentRoomId,
          x: safePos.x,
          y: safePos.y,
          amount,
        };
      }
    }

    this.audio.playBellToll(0.58);
    this.saveCurrentProgress();

    const respawnTarget = this.relayAnchorRoomId ?? this.checkpointRoomId;
    const respawnSub = exitDoor
      ? `떨어진 잔재는 보스 방 입구 바깥(${exitDoor.targetDisplayNameKo}) 안개문 앞에 남았습니다.`
      : respawnTarget === 'L05_RELAY_YARD'
        ? '성문 앞 안뜰의 비상 릴레이 앵커에서 다시 일어납니다.'
        : '마지막으로 숨을 고른 접지 제단에서 다시 일어납니다.';

    this.hud.showDeathOverlay(() => {
      this.handleRespawn();
    }, respawnSub);
  }

  private handleRespawn(): void {
    this.deathOverlayVisible = false;
    this.interactCooldownTicks = 12;

    const useRelayAnchor = Boolean(this.relayAnchorRoomId && ROOM_MAP_BY_ID[this.relayAnchorRoomId]);
    const respawnRoomId = useRelayAnchor
      ? this.relayAnchorRoomId!
      : ROOM_MAP_BY_ID[this.checkpointRoomId]
        ? this.checkpointRoomId
        : DEFAULT_HUB_ROOM_ID;

    this.pendingSanctuarySpawnKind = useRelayAnchor ? 'relay_anchor' : 'altar';
    this.player.restAtAltar();
    this.skyAlert = createSkyAlertState(0);
    this.audio.setSkyAmbience('grace');
    this.enterRoom(respawnRoomId, 'default', false);
  }

  private activateAltarSanctuaryBuffer(anchor?: InteractablePoint): void {
    if (!this.loadedRoom) return;
    const resolved =
      anchor ??
      this.loadedRoom.interactables
        .filter((item) => item.kind === 'altar' || item.kind === 'relay_anchor')
        .sort(
          (a, b) =>
            Math.hypot(a.centerX - this.player.sprite.x, a.bottomY - this.player.sprite.y) -
            Math.hypot(b.centerX - this.player.sprite.x, b.bottomY - this.player.sprite.y),
        )[0];
    if (!resolved) {
      this.sanctuaryAltarCenter = null;
      this.sanctuarySafeActive = false;
      return;
    }
    this.sanctuaryAltarCenter = { x: resolved.centerX, y: resolved.bottomY };
    this.sanctuarySafeActive = true;
  }

  private isPlayerInAltarSanctuary(): boolean {
    if (!this.sanctuarySafeActive || !this.sanctuaryAltarCenter) return false;
    const snap = this.player.getSnapshot();
    const frame = this.lastInputFrame;
    const initiatedAttack = Boolean(
      this.player.getActiveMeleeAttack() !== null ||
        this.player.getActiveProjectiles().length > 0 ||
        snap.isChargingHeavy ||
        snap.isPlunging ||
        frame?.justPressed.light_attack ||
        frame?.justPressed.heavy_attack ||
        frame?.justPressed.rite ||
        frame?.lmbTapReleased ||
        frame?.lmbChargeStarted ||
        frame?.lmbChargeReleased,
    );
    if (initiatedAttack) {
      this.sanctuarySafeActive = false;
      return false;
    }
    const leftPlinth =
      Math.abs(this.player.sprite.x - this.sanctuaryAltarCenter.x) > 84 ||
      Math.abs(this.player.sprite.y - this.sanctuaryAltarCenter.y) > 72;
    if (leftPlinth) {
      this.sanctuarySafeActive = false;
      return false;
    }
    return true;
  }

  private snapPointToSafeFloor(
    room: LoadedRoom,
    rawX: number,
    rawY: number,
  ): { readonly x: number; readonly y: number } {
    const solid = room.solidLayer;
    const tileW = room.tileSize || 32;
    const cols = solid.layer.width;
    const rows = solid.layer.height;

    const isXBlocked = (worldX: number, floorY: number): boolean => {
      if (room.liftShaft) {
        const sx = room.liftShaft.x;
        const sr = sx + room.liftShaft.width;
        if (worldX >= sx - 8 && worldX <= sr + 8) {
          return true;
        }
      }
      for (const rad of room.radiationZones) {
        if (
          worldX >= rad.x - 10 &&
          worldX <= rad.x + rad.width + 10 &&
          Math.abs(floorY - rad.tileY * tileW) <= tileW * 2
        ) {
          return true;
        }
      }
      return false;
    };

    let bestX = Math.round(Phaser.Math.Clamp(rawX, tileW, room.widthInPixels - tileW));
    let bestY = Math.round(Phaser.Math.Clamp(rawY, tileW, room.heightInPixels - tileW));
    let bestDist = Number.POSITIVE_INFINITY;

    for (let col = 1; col < cols - 1; col += 1) {
      for (let row = 2; row < rows; row += 1) {
        const tile = solid.getTileAt(col, row);
        if (!tile || !tile.collides) continue;
        const above1 = solid.getTileAt(col, row - 1);
        const above2 = solid.getTileAt(col, row - 2);
        if ((above1 && above1.collides) || (above2 && above2.collides)) continue;

        const floorY = tile.pixelY;
        const candX = Math.round(tile.getCenterX());
        if (isXBlocked(candX, floorY)) continue;

        const candY = Math.round(floorY - 18);
        const dist = Math.hypot(candX - rawX, candY - rawY);
        if (dist < bestDist) {
          bestDist = dist;
          bestX = candX;
          bestY = candY;
        }
      }
    }

    if (!Number.isFinite(bestDist)) {
      return {
        x: Math.round(room.defaultSpawn.x),
        y: Math.round(room.defaultSpawn.floorY - 18),
      };
    }

    return { x: bestX, y: bestY };
  }

  private handleCycleAstrolabeTier(): void {
    const prevTier = this.storyState.astrolabeTier;
    const next = cycleUnlockedAstrolabeTier(this.storyState, this.isDebugMode);
    if (next.astrolabeTier === prevTier) {
      this.hud.showToast(
        '황동 성좌의',
        '아직 상위 진단 렌즈가 해금되지 않았습니다. 성벽 하부 배수로(S01)의 석판을 리나에게 전해 보십시오.',
        'gold',
      );
      return;
    }
    this.storyState = next;
    this.audio.playTierUnlock();
    this.hud.showToast(
      `황동 성좌의 Lv.${next.astrolabeTier}`,
      next.astrolabeTier >= 2
        ? '고대 텔레메트리 관측 모드가 활성화되었습니다.'
        : '성좌의 광학 진단 층위가 전환되었습니다.',
      next.astrolabeTier >= 2 ? 'cyan' : 'gold',
    );
    this.saveCurrentProgress();
  }

  private escalateSkyAlertWithAudio(delta: number): void {
    const prevStage = this.skyAlert.stage;
    this.skyAlert = escalateSkyHeat(this.skyAlert, delta);
    if (this.skyAlert.stage !== prevStage) {
      this.audio.setSkyAmbience(this.skyAlert.stage);
      if (this.skyAlert.stage === 'gaze') {
        this.hud.showToast('천공 경계 · 응시의 식', '하늘에서 전도성 폭우가 쏟아집니다. 웅덩이를 피하십시오!', 'cyan');
      } else if (this.skyAlert.stage === 'pruning') {
        this.hud.showToast('천공 경계 · 가지치기의 천벌', '궤도 열선이 조준되고 있습니다! 바닥 조준선에서 벗어나십시오!', 'crimson');
      }
    }
  }

  private isNearDroppedResidue(): boolean {
    if (!this.residueDrop || this.residueDrop.roomId !== this.currentRoomId) return false;
    if (this.residueDrop.x < 0 || this.residueDrop.y < 0) return false;
    const dist = Phaser.Math.Distance.Between(
      this.player.sprite.x,
      this.player.sprite.y,
      this.residueDrop.x,
      this.residueDrop.y,
    );
    return dist <= 74;
  }

  private reclaimDroppedResidue(): void {
    if (!this.residueDrop) return;
    const reclaimed = this.residueDrop.amount;
    const rx = this.residueDrop.x;
    const ry = this.residueDrop.y;
    this.residueCount += reclaimed;
    this.residueDrop = null;
    this.audio.playTierUnlock();
    this.vfx.triggerParryRing(rx, ry - 12);
    this.hud.showToast('잔재 회수 완료', `떨어진 잔재 ${reclaimed}을 모두 되찾았습니다.`, 'gold');
    this.saveCurrentProgress();
  }

  private renderResidueMarker(timeSec: number): void {
    const g = this.residueMarkerGfx;
    if (!g) return;
    g.clear();
    if (!this.residueDrop || this.residueDrop.roomId !== this.currentRoomId) return;
    if (this.residueDrop.x < 0 || this.residueDrop.y < 0) return;

    const rx = this.residueDrop.x;
    const ry = this.residueDrop.y + Math.sin(timeSec * 4) * 4;
    const pulse = 0.65 + 0.35 * Math.sin(timeSec * 6);

    g.fillStyle(GOTHIC_PALETTE.radiantGold, 0.2 * pulse);
    g.fillCircle(rx, ry, 24);
    g.lineStyle(2, GOTHIC_PALETTE.tarnishedGold, 0.9 * pulse);
    g.strokeCircle(rx, ry, 13);
    g.fillStyle(0xfef3c7, 0.95);
    g.beginPath();
    g.moveTo(rx, ry - 10);
    g.lineTo(rx + 7, ry);
    g.lineTo(rx, ry + 10);
    g.lineTo(rx - 7, ry);
    g.closePath();
    g.fillPath();
  }

  private computeCircuitModifiers(): CombatModifiers {
    const placements: CircuitPlacement[] = [
      ...this.relicPlacements.map((p): CircuitPlacement => ({
        col: p.col,
        row: p.row,
        kind: 'component',
        componentId: p.componentId,
      })),
      ...this.circuitWires.map((w): CircuitPlacement => ({
        col: w.col,
        row: w.row,
        kind: 'wire',
      })),
    ];
    const solved = solveMoraCircuitFromSpec(CIRCUIT_SPEC, placements);
    return extractCombatModifiers(solved.aggregatedEffects);
  }

  private triggerHitStop(ticks: number): void {
    if (ticks <= 0) return;
    this.hitStopTicks = Math.max(this.hitStopTicks, ticks);
    if (!this.physics.world.isPaused) {
      this.physics.world.pause();
    }
  }

  private isBossFightActive(): boolean {
    return Boolean(this.boss && this.boss.isAlive() && this.boss.isEngaged());
  }

  private isGameplayPaused(): boolean {
    return (
      this.dialogueOverlay.isOpen() ||
      this.altarModal.isOpen() ||
      this.worldMapModal.isOpen() ||
      this.equipmentModal.isOpen() ||
      this.settingsModal.isOpen() ||
      this.deathOverlayVisible ||
      this.victoryOverlayVisible
    );
  }

  private getActiveModalKind(): ActiveModalKind {
    if (this.deathOverlayVisible) return 'death';
    if (this.victoryOverlayVisible) return 'victory';
    if (this.dialogueOverlay.isOpen()) return 'dialogue';
    if (this.altarModal.isOpen()) return 'altar';
    if (this.worldMapModal.isOpen()) return 'world_map';
    if (this.equipmentModal.isOpen()) return 'equipment';
    if (this.settingsModal.isOpen()) return 'settings';
    return 'none';
  }

  private saveCurrentProgress(): void {
    const snap = this.player ? this.player.getSnapshot() : null;
    const data = createDefaultSaveData({
      classId: snap?.classId ?? this.initialClassId,
      roomId: this.currentRoomId,
      doorId: this.currentDoorId,
      checkpointRoomId: this.checkpointRoomId,
      relayAnchorRoomId: this.relayAnchorRoomId,
      hp: snap ? Math.max(1, snap.hp) : 100,
      maxHp: snap?.maxHp ?? 100,
      astrolabeTier: this.storyState.astrolabeTier,
      maxUnlockedTier: this.storyState.maxUnlockedTier,
      skyAlertStage: this.skyAlert.stage,
      skyHeat: this.skyAlert.heat,
      l07Choice: this.storyState.l07Choice,
      flags: { ...this.storyState.flags },
      factions: { ...this.storyState.factionAffinity },
      equippedRelics: toEquippedRelicPlacements(this.relicPlacements),
      collectedRelics: [...this.collectedRelics],
      residueDrop: this.residueDrop ? { ...this.residueDrop } : null,
      residueCount: this.residueCount,
      bossDefeated: this.storyState.flags.flag_auriel_defeated,
      playTimeSec: Math.round(this.playTimeSec),
      equippedWeaponId: snap?.weaponId,
      equippedRiteId: snap?.riteId,
      unlockedWeapons: [...this.unlockedWeapons],
      unlockedRites: [...this.unlockedRites],
      stats: { ...this.playerStats },
      discoveredRooms: [...this.storyState.discoveredRooms],
      defeatedBosses: [...this.storyState.defeatedBosses],
      endingId: this.storyState.endingId,
    });
    this.saveRepo.save(data);
  }

  private syncHud(): void {
    if (!this.loadedRoom) return;
    const snap: PlayerSnapshot = this.player.getSnapshot();
    const tier = this.storyState.astrolabeTier;
    const level = getLevelFromStats(this.playerStats);

    let bossHud: HudBossSnapshot | null = null;
    if (this.boss && this.boss.isAlive()) {
      const b = this.boss.getBossHudState(tier);
      bossHud = {
        id: b.id,
        nameKo: b.name,
        hp: b.hp,
        maxHp: b.maxHp,
        posture: b.posture,
        maxPosture: b.maxPosture,
        veilIntegrity: b.veil,
        maxVeil: b.maxVeil,
        veilBroken: b.isVeilBroken,
        veilBrokenRemainingSec: Number((b.veilBrokenRemainingFrames / 60).toFixed(2)),
        veilBrokenDurationSec: this.boss.def.veilBrokenDurationSec,
        veilResisting: b.veilResistFrames > 0,
        phase: b.phase,
      };
    }

    const paused = this.isGameplayPaused();
    const riposteTarget = !paused ? this.combatCoordinator.findRiposteTarget(88) : null;
    const ripostePrompt = riposteTarget
      ? `[${this.inputManager.getPromptLabel('light_attack')}] 치명타 (Riposte)`
      : null;

    const promptLabels: Partial<Record<GameAction, string>> = {
      light_attack: this.inputManager.getPromptLabel('light_attack'),
      heavy_attack: this.inputManager.getPromptLabel('heavy_attack'),
      guard_parry: this.inputManager.getPromptLabel('guard_parry'),
      dodge: this.inputManager.getPromptLabel('dodge'),
      rite: this.inputManager.getPromptLabel('rite'),
      heal: this.inputManager.getPromptLabel('heal'),
      interact: this.inputManager.getPromptLabel('interact'),
      world_map: this.inputManager.getPromptLabel('world_map'),
      equipment_menu: this.inputManager.getPromptLabel('equipment_menu'),
      astrolabe_tier: this.inputManager.getPromptLabel('astrolabe_tier'),
      pause: this.inputManager.getPromptLabel('pause'),
    };

    const hudSnapshot: HudSnapshot = {
      classId: snap.classId,
      classNameKo: snap.classNameKo,
      level,
      weaponId: snap.weaponId,
      weaponNameKo: tier >= 2 ? snap.weaponTechName : snap.weaponMythName,
      hp: snap.hp,
      maxHp: snap.maxHp,
      stamina: snap.stamina,
      maxStamina: snap.maxStamina,
      staminaExhausted: snap.stamina <= 0,
      interference: snap.interference,
      maxInterference: snap.maxInterference,
      isOverloaded: snap.isOverloaded,
      riteId: snap.riteId,
      riteNameKo: tier >= 2 ? snap.riteTechName : snap.riteMythName,
      riteCost: snap.riteCost,
      riteCooldownRemainingSec: snap.riteCooldownFrames / 60,
      riteCooldownTotalSec: Math.max(0.1, snap.riteMaxCooldownFrames / 60),
      flaskCharges: snap.healCharges,
      maxFlaskCharges: snap.maxHealCharges,
      residueCount: this.residueCount,
      roomId: this.currentRoomId,
      roomDisplayNameKo: this.loadedRoom.displayNameKo,
      astrolabeTier: tier,
      maxUnlockedTier: this.storyState.maxUnlockedTier,
      allowDebugTierToggle: this.isDebugMode,
      skyAlertStage: this.skyAlert.stage,
      skyHeat: this.skyAlert.heat,
      orbitalBeamTelegraphRatio:
        this.lastHazardResult?.orbitalBeamTelegraphRatio ?? getBeamTelegraphRatio(this.skyAlert),
      orbitalBeamActive: this.lastHazardResult?.orbitalBeamActive ?? this.skyAlert.orbitalBeamActive,
      interactPrompt: paused ? null : this.currentInteractPrompt,
      ripostePrompt,
      boss: bossHud,
      audioMuted: this.audio.isMuted(),
      activeDevice: this.currentActiveDevice,
      promptLabels,
    };

    this.hud.update(hudSnapshot);

    const touchUiVisible = this.inputManager.isTouchUiVisible();
    const uiRoot = this.hud.getRootElement();
    uiRoot.dataset.touchUiActive = String(touchUiVisible && !paused && !this.isTransitioning);

    const playerBody = this.player.getBody();
    this.touchControls?.update({
      visible: touchUiVisible && !paused && !this.isTransitioning,
      reduceMotion: this.reduceShake,
      astrolabeTier: tier,
      interactPrompt: paused ? null : this.currentInteractPrompt,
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
  }

  private publishE2eState(): void {
    if (typeof window === 'undefined' || !this.loadedRoom) return;
    const snap = this.player.getSnapshot();
    const tier = this.storyState.astrolabeTier;
    const bossHud = this.boss && this.boss.isAlive() ? this.boss.getBossHudState(tier) : null;
    const enemyCount = this.combatCoordinator.getAliveEnemyCount();
    const level = getLevelFromStats(this.playerStats);

    const state: RoomE2eStateSnapshot = Object.freeze({
      scene: ROOM_SCENE_KEY,
      simulationTick: this.simTick,
      roomId: this.currentRoomId,
      roomDisplayNameKo: this.loadedRoom.displayNameKo,
      zone: this.loadedRoom.zone,
      classId: snap.classId,
      hp: snap.hp,
      maxHp: snap.maxHp,
      stamina: snap.stamina,
      maxStamina: snap.maxStamina,
      level,
      stats: Object.freeze({ ...this.playerStats }),
      equippedWeaponId: snap.weaponId,
      equippedRiteId: snap.riteId,
      unlockedWeapons: Object.freeze([...this.unlockedWeapons]),
      unlockedRites: Object.freeze([...this.unlockedRites]),
      discoveredRooms: Object.freeze([...this.storyState.discoveredRooms]),
      defeatedBosses: Object.freeze([...this.storyState.defeatedBosses]),
      endingId: this.storyState.endingId,
      activeDevice: this.currentActiveDevice,
      touchUiVisible: this.inputManager.isTouchUiVisible(),
      isFloating: snap.isFloating,
      comboStep: snap.comboStep,
      lastAttackKind: snap.lastAttackKind,
      bossHp: bossHud ? bossHud.hp : 0,
      bossVeil: bossHud ? bossHud.veil : 0,
      bossVeilBroken: bossHud ? bossHud.isVeilBroken : false,
      enemyCount,
      astrolabeTier: this.storyState.astrolabeTier,
      skyAlertStage: this.skyAlert.stage,
      chaliceCharges: snap.healCharges,
      player: Object.freeze({
        x: Math.round(snap.x),
        y: Math.round(snap.y),
        hp: snap.hp,
        maxHp: snap.maxHp,
        stamina: snap.stamina,
        maxStamina: snap.maxStamina,
        interference: snap.interference,
        maxInterference: snap.maxInterference,
        flaskCharges: snap.healCharges,
        isDead: snap.isDead,
        isClimbing: snap.isClimbing,
      }),
      story: Object.freeze({
        astrolabeTier: this.storyState.astrolabeTier,
        maxUnlockedTier: this.storyState.maxUnlockedTier,
        l07Choice: this.storyState.l07Choice,
        flags: Object.freeze({ ...this.storyState.flags }),
        factionAffinity: Object.freeze({ ...this.storyState.factionAffinity }),
      }),
      skyAlert: Object.freeze({
        stage: this.skyAlert.stage,
        heat: Number(this.skyAlert.heat.toFixed(1)),
        orbitalBeamActive: this.lastHazardResult?.orbitalBeamActive ?? this.skyAlert.orbitalBeamActive,
        beamTelegraphRatio:
          this.lastHazardResult?.orbitalBeamTelegraphRatio ?? getBeamTelegraphRatio(this.skyAlert),
      }),
      enemiesCount: enemyCount,
      boss: bossHud
        ? Object.freeze({
            id: bossHud.id,
            nameKo: bossHud.name,
            hp: bossHud.hp,
            maxHp: bossHud.maxHp,
            veilIntegrity: bossHud.veil,
            maxVeil: bossHud.maxVeil,
            veilBroken: bossHud.isVeilBroken,
            phase: bossHud.phase,
            isAlive: bossHud.isAlive,
          })
        : null,
      lift: this.lastLiftSnapshot
        ? Object.freeze({
            currentStop: this.lastLiftSnapshot.currentStop,
            targetStop: this.lastLiftSnapshot.targetStop,
            isMoving: this.lastLiftSnapshot.isMoving,
            playerOnCage: this.lastLiftSnapshot.playerOnCage,
          })
        : null,
      activeModal: this.getActiveModalKind(),
      collectedRelics: Object.freeze([...this.collectedRelics]),
      equippedRelicsCount: this.relicPlacements.length,
      residueCount: this.residueCount,
      residueDrop: this.residueDrop ? Object.freeze({ ...this.residueDrop }) : null,
      checkpointRoomId: this.checkpointRoomId,
      relayAnchorRoomId: this.relayAnchorRoomId,
      interactablePrompt: this.currentInteractPrompt,
    });

    (window as unknown as AfterglowWindow).__AFTERGLOW_STATE__ = state;
  }

  private installDebugBridge(): void {
    if (!this.isDebugMode || typeof window === 'undefined') return;
    const bridge: AfterglowDebugBridge = Object.freeze({
      warpToRoom: (roomId: string, doorId?: string): boolean => {
        if (this.cleanedUp || !ROOM_MAP_BY_ID[roomId]) return false;
        if (this.dialogueOverlay.isOpen()) this.dialogueOverlay.close();
        if (this.altarModal.isOpen()) this.altarModal.close();
        if (this.worldMapModal.isOpen()) this.worldMapModal.close();
        if (this.equipmentModal.isOpen()) this.equipmentModal.close();
        if (this.settingsModal.isOpen()) this.settingsModal.close();
        this.deathOverlayVisible = false;
        this.victoryOverlayVisible = false;
        this.hud.hideDeathOverlay();
        this.hud.hideVictoryBanner();
        this.isTransitioning = false;
        this.enterRoom(roomId, doorId, true);
        this.syncHud();
        this.publishE2eState();
        return true;
      },
      grantAllVsRelics: (): readonly string[] => {
        for (const relicId of VS_OBTAINABLE_RELICS) {
          if (!this.collectedRelics.includes(relicId)) {
            this.collectedRelics.push(relicId);
          }
        }
        this.saveCurrentProgress();
        this.hud.showToast('DEBUG · 성좌 부품 지급', 'VS 성좌 부품 3종이 모두 인벤토리에 추가되었습니다.', 'cyan');
        this.publishE2eState();
        return [...this.collectedRelics];
      },
      triggerBossVeilBreak: (): boolean => {
        if (this.cleanedUp) return false;
        if (this.boss && this.boss.isAlive()) {
          const curVeil = this.boss.getVeilState();
          const outcome = applyVeilDamage(
            { ...curVeil, isBroken: false, disruptionResistanceRemainingFrames: 0 },
            curVeil.maxIntegrity * 2,
          );
          this.boss.applyResolvedDamage({
            nextHp: Math.max(1, this.boss.getHp() - 25),
            nextPosture: this.boss.getPosture(),
            nextVeil: outcome.next,
            veilJustBroke: outcome.justBroke,
            postureBroken: false,
          });
          this.syncHud();
          this.publishE2eState();
          return true;
        }
        this.handleFirstAurielVeilBreak();
        this.syncHud();
        this.publishE2eState();
        return true;
      },
      defeatBoss: (): boolean => {
        if (this.cleanedUp) return false;
        if (this.boss && this.boss.isAlive()) {
          if (!this.storyState.flags.flag_first_veil_break) {
            this.handleFirstAurielVeilBreak();
          }
          this.boss.applyResolvedDamage({
            nextHp: 0,
            nextPosture: 0,
            nextVeil: this.boss.getVeilState(),
            veilJustBroke: false,
            postureBroken: true,
          });
          this.syncHud();
          this.publishE2eState();
          return true;
        }
        this.handleBossDefeated('auriel_warden_04', 350);
        this.syncHud();
        this.publishE2eState();
        return true;
      },
    });
    (window as unknown as AfterglowWindow).__AFTERGLOW_DEBUG__ = bridge;
  }

  private handleScaleResize = (gameSize?: Phaser.Structs.Size): void => {
    if (this.cleanedUp) return;
    const w = Math.max(320, Math.round(gameSize?.width ?? this.scale.width ?? 1280));
    const h = Math.max(240, Math.round(gameSize?.height ?? this.scale.height ?? 720));
    this.applyViewportCameraLayout(w, h);
    this.parallax?.resize(w, h);
  };

  private applyViewportCameraLayout(width?: number, height?: number): void {
    const w = Math.max(320, Math.round(width ?? this.scale.width ?? 1280));
    const h = Math.max(240, Math.round(height ?? this.scale.height ?? 720));
    const isPortrait = w < h;
    const cam = this.cameras.main;
    cam.setZoom(isPortrait ? 1.12 : 1.0);
    cam.setFollowOffset(0, isPortrait ? 64 : 0);
    if (this.loadedRoom) {
      cam.setBounds(0, 0, this.loadedRoom.widthInPixels, this.loadedRoom.heightInPixels);
    }
  }

  private registerPickupBuoyancy(room: LoadedRoom): void {
    for (const entry of this.pickupVisuals) {
      entry.glow.destroy();
    }
    this.pickupVisuals = [];

    for (let idx = 0; idx < room.interactables.length; idx += 1) {
      const item = room.interactables[idx]!;
      if (
        item.kind !== 'weapon_pickup' &&
        item.kind !== 'rite_pickup' &&
        item.kind !== 'relic' &&
        item.kind !== 'tablet_pickup'
      ) {
        continue;
      }
      if (!item.active || !item.visual) continue;
      if (
        !(item.visual instanceof Phaser.GameObjects.Image) &&
        !(item.visual instanceof Phaser.GameObjects.Sprite)
      ) {
        continue;
      }

      const glowColor =
        item.kind === 'rite_pickup' || item.kind === 'relic'
          ? GOTHIC_PALETTE.telemetryCyanBright
          : GOTHIC_PALETTE.radiantGold;
      const glow = this.add
        .circle(item.centerX, item.bottomY - 16, 20, glowColor, 0.14)
        .setDepth(6);

      this.pickupVisuals.push({
        item,
        visual: item.visual,
        baseY: item.visual.y,
        glow,
        phase: idx * 1.1,
      });
    }
  }

  private updatePickupBuoyancy(timeSec: number): void {
    for (const entry of this.pickupVisuals) {
      if (!entry.item.active) {
        entry.glow.setVisible(false);
        continue;
      }
      const bobY = Math.sin(timeSec * 2.4 + entry.phase) * 5;
      entry.visual.setY(entry.baseY + bobY);
      const pulse = 0.5 + 0.5 * Math.sin(timeSec * 3.1 + entry.phase);
      entry.glow
        .setVisible(true)
        .setPosition(entry.item.centerX, entry.baseY - 16 + bobY)
        .setAlpha(0.09 + 0.08 * pulse)
        .setScale(0.92 + 0.1 * pulse);
    }
  }

  private handleShutdown(): void {
    if (this.cleanedUp) return;
    this.cleanedUp = true;

    this.physics.world.off('worldstep', this.handleWorldStep, this);
    this.scale.off(Phaser.Scale.Events.RESIZE, this.handleScaleResize, this);
    if (this.physics.world.isPaused) {
      this.physics.world.resume();
    }

    if (typeof window !== 'undefined') {
      const win = window as unknown as AfterglowWindow;
      if (win.__AFTERGLOW_DEBUG__) {
        delete win.__AFTERGLOW_DEBUG__;
      }
    }

    if (this.detachAutoUnlock) {
      this.detachAutoUnlock();
      this.detachAutoUnlock = null;
    }

    this.debugSkyKey?.destroy();
    this.debugSkyKey = undefined;
    this.touchControls?.destroy();
    this.inputManager?.destroy();
    this.destroyCurrentRoomEntities();
    this.combatCoordinator?.destroy();
    this.player?.destroy();
    this.dialogueOverlay?.destroy();
    this.altarModal?.destroy();
    this.worldMapModal?.destroy();
    this.equipmentModal?.destroy();
    this.settingsModal?.destroy();
    this.hud?.destroy();
    this.vfx?.destroy();
    this.parallax?.destroy();
  }
}
