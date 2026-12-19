import Phaser from 'phaser';
import circuitData from '../data/progression/astrolabe-circuit-nodes.json';
import {
  extractCombatModifiers,
  type CombatModifiers,
} from '../domain/combat/HitResolver';
import { applyVeilDamage } from '../domain/combat/VeilBreakSystem';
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
  hydrateStoryState,
  recordAurielDefeated,
  recordAurielVeilBreak,
  recordS01TabletFound,
  recordSpokeMarcusIntro,
  unlockZ1Lift,
  type AstrolabeTier,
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
import { AurielBossAI } from '../gameplay/enemies/AurielBossAI';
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
import {
  createDefaultSaveData,
  SaveRepository,
  type EquippedRelicPlacement,
  type ResidueDropRecord,
  type SaveGameData,
} from '../infrastructure/save/SaveRepository';
import { AltarModal, type RelicBoardPlacement } from '../ui/AltarModal';
import {
  DialogueOverlay,
  type DialogueNpcId,
  type L07BranchChoice,
} from '../ui/DialogueOverlay';
import {
  HudController,
  type HudBossSnapshot,
  type HudSnapshot,
} from '../ui/HudController';
import {
  AUDIO_REGISTRY_KEY,
  ROOM_SCENE_KEY,
  type RoomSceneStartData,
} from './TitleClassSelectScene';

export interface RoomSceneInitData extends Partial<RoomSceneStartData> {
  readonly roomId?: string;
  readonly doorId?: string;
}

export interface RoomE2eStateSnapshot {
  readonly scene: typeof ROOM_SCENE_KEY;
  readonly simulationTick: number;
  readonly roomId: string;
  readonly roomDisplayNameKo: string;
  readonly classId: string;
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
  readonly activeModal: 'none' | 'dialogue' | 'altar' | 'death' | 'victory';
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
const VS_OBTAINABLE_RELICS: readonly string[] = [
  'hv_capacitor',
  'gold_bus_bar',
  'signal_amp_coil',
];
const CIRCUIT_SPEC = circuitData as unknown as CircuitBoardSpec;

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

function isDebugQueryEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('debug') === '1';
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
  if (rawId === 'marcus_ash_friar' || rawId === 'lina_glasswright' || rawId === 'cassian_unbound') {
    return rawId;
  }
  return null;
}

/**
 * RoomScene — Full 10-room Vertical Slice Gameplay Scene for
 * AFTERGLOW: GILDED ENCLOSURE (`잔광 — 천궁의 울타리`).
 *
 * Orchestrates Tiled room loading, 60Hz fixed-step combat (`PlayerController`,
 * `EnemyAI`, `AurielBossAI`, `CombatCoordinator`), environmental hazards (`HazardController`),
 * `L08` Firelink freight lift (`LiftController`), Gothic parallax & Lights2D,
 * procedural Web Audio, diegetic Tier 0->3 UI (`HudController`, `DialogueOverlay`, `AltarModal`),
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
  private storyState: StoryState = createStoryState();
  private skyAlert: SkyAlertState = createSkyAlertState(0);
  private collectedRelics: string[] = [];
  private relicPlacements: RelicBoardPlacement[] = [];
  private circuitWires: GridCoord[] = [];
  private combatModifiers: CombatModifiers = {};
  private residueCount = 0;
  private residueDrop: ResidueDropRecord | null = null;
  private playTimeSec = 0;

  // Core scene systems
  private audio!: GothicAudioEngine;
  private detachAutoUnlock: (() => void) | null = null;
  private vfx!: GothicVfxManager;
  private parallax!: ParallaxLightingController;
  private hud!: HudController;
  private dialogueOverlay!: DialogueOverlay;
  private altarModal!: AltarModal;
  private player!: PlayerController;
  private combatCoordinator!: CombatCoordinator;

  // Current room instances
  private loadedRoom: LoadedRoom | null = null;
  private enemies: EnemyAI[] = [];
  private boss: AurielBossAI | null = null;
  private hazardController: HazardController | null = null;
  private residueMarkerGfx: Phaser.GameObjects.Graphics | null = null;
  private lastHazardResult: HazardTickResult | null = null;
  private lastLiftSnapshot: LiftSnapshot | null = null;
  private currentInteractPrompt: string | null = null;

  // Keyboard handles owned by RoomScene (non-overlapping with PlayerController JustDown keys)
  private keyE?: Phaser.Input.Keyboard.Key;
  private keyM?: Phaser.Input.Keyboard.Key;
  private keyF1?: Phaser.Input.Keyboard.Key;
  private keyN?: Phaser.Input.Keyboard.Key;
  private keyF2?: Phaser.Input.Keyboard.Key;
  private keyEsc?: Phaser.Input.Keyboard.Key;
  private keyW?: Phaser.Input.Keyboard.Key;
  private keyS?: Phaser.Input.Keyboard.Key;
  private keyUp?: Phaser.Input.Keyboard.Key;
  private keyDown?: Phaser.Input.Keyboard.Key;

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

    this.loadedRoom = null;
    this.enemies = [];
    this.boss = null;
    this.hazardController = null;
    this.residueMarkerGfx = null;
    this.lastHazardResult = null;
    this.lastLiftSnapshot = null;
    this.currentInteractPrompt = null;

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

    this.hydrateSessionState();
  }

  public create(): void {
    this.cameras.main.setBackgroundColor('#0d0c11');

    // 1. Reuse shared GothicAudioEngine from TitleClassSelectScene registry if present
    const existingAudio = this.registry.get(AUDIO_REGISTRY_KEY) as GothicAudioEngine | undefined;
    if (existingAudio) {
      this.audio = existingAudio;
    } else {
      this.audio = new GothicAudioEngine();
      this.registry.set(AUDIO_REGISTRY_KEY, this.audio);
    }
    this.detachAutoUnlock = this.audio.attachAutoUnlock();
    this.audio.setSkyAmbience(this.skyAlert.stage);

    // 2. Parallax backdrop & Phaser 4.3 Lights2D manager + VFX manager
    this.parallax = new ParallaxLightingController(this, {
      worldWidth: 1600,
      worldHeight: 720,
      indoor: false,
    });
    this.vfx = new GothicVfxManager(this, 38);

    // 3. Gothic HUD + Dialogue + Altar UI overlays mounted inside `#game`
    this.hud = new HudController({
      container: '#game',
      onToggleMute: () => {
        this.audio.toggleMute();
        this.syncHud();
      },
      onCycleAstrolabeTier: () => {
        this.handleCycleAstrolabeTier();
      },
    });
    this.dialogueOverlay = new DialogueOverlay({
      container: this.hud.getRootElement(),
    });
    this.altarModal = new AltarModal({
      container: this.hud.getRootElement(),
    });

    // 4. Recompute initial MORA circuit modifiers and instantiate PlayerController
    this.combatModifiers = this.computeCircuitModifiers();
    this.player = new PlayerController(this, {
      x: 240,
      y: 480,
      classId: this.initialClassId,
      hp: this.initialHp,
      vfx: this.vfx,
      audio: this.audio,
      modifiers: this.combatModifiers,
      depth: 22,
      onDeath: () => {
        this.handlePlayerDeath();
      },
      onForbiddenRiteCast: (skyHeatDelta) => {
        this.escalateSkyAlertWithAudio(skyHeatDelta);
      },
    });
    this.player.bindKeyboard();

    // 5. CombatCoordinator bridging PlayerController, EnemyAI[], and AurielBossAI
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
        onBossDefeated: (_bossId, residueDrop) => {
          this.handleBossDefeated(residueDrop);
        },
        onPlayerDied: () => {
          this.handlePlayerDeath();
        },
      },
    });

    // 6. Bind RoomScene-specific hotkeys (non-colliding with PlayerController)
    this.bindRoomKeys();

    // 7. Load initial room, attach camera follow, and start 60Hz worldstep loop
    this.enterRoom(this.currentRoomId, this.currentDoorId, true);

    this.physics.world.on('worldstep', this.handleWorldStep, this);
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

    // 1. Always process RoomScene Escape fallback & M/F1/N/F2 hotkeys when appropriate
    this.pollSceneHotkeys(paused);

    // 2. Manage hit-stop countdown & modal pause synchronization with Arcade Physics world
    if (paused) {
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
      this.player.setInputLocked(this.isTransitioning);
      if (this.physics.world.isPaused && !this.isTransitioning) {
        this.physics.world.resume();
      }
      if (!this.isTransitioning) {
        this.player.pollKeyboard();
        this.pollInteractAndLiftKeys();
      }
    }

    // 3. Visual effects, parallax lighting, and dropped residue lantern pulse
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

    // 4. Sync Gothic HUD & frozen read-only E2E state
    this.syncHud();
    this.publishE2eState();
  }

  private handleWorldStep(): void {
    if (this.cleanedUp || !this.loadedRoom || this.isGameplayPaused() || this.isTransitioning || this.hitStopTicks > 0) {
      return;
    }

    this.simTick += 1;
    this.simTimeSec += FIXED_DT_SEC;
    this.playTimeSec += FIXED_DT_SEC;

    if (this.doorTransitionGraceTicks > 0) this.doorTransitionGraceTicks -= 1;
    if (this.interactCooldownTicks > 0) this.interactCooldownTicks -= 1;
    if (this.blockedFeedbackCooldownTicks > 0) this.blockedFeedbackCooldownTicks -= 1;

    // 1. Advance SkyAlert 60Hz clock + slow passive cooling outside combat
    const prevStage = this.skyAlert.stage;
    this.skyAlert = tickSkyAlert(this.skyAlert);
    const inActiveCombat =
      this.isBossFightActive() ||
      this.enemies.some((enemy) => enemy.isAlive());
    if (!inActiveCombat && this.skyAlert.heat > 0) {
      this.skyAlert = tickSkyDecay(this.skyAlert, FIXED_DT_SEC, 1.4);
    }
    if (this.skyAlert.stage !== prevStage) {
      this.audio.setSkyAmbience(this.skyAlert.stage);
    }

    // 2. Advance 60Hz combat simulation (PlayerController + EnemyAI[] + AurielBossAI + HitResolver)
    this.combatCoordinator.stepTick(this.simTimeSec);

    // 3. Update L08 freight elevator controller when present
    const playerBody = this.player.sprite.body as Phaser.Physics.Arcade.Body;
    if (this.loadedRoom.liftController) {
      this.lastLiftSnapshot = this.loadedRoom.liftController.update(
        this.simTimeSec * 1000,
        FIXED_DT_MS,
        playerBody,
        {
          interactJustPressed: this.pendingLiftInteractJustPressed,
          upJustPressed: this.pendingLiftUpJustPressed,
          downJustPressed: this.pendingLiftDownJustPressed,
          upHeld: Boolean(this.keyW?.isDown || this.keyUp?.isDown),
          downHeld: Boolean(this.keyS?.isDown || this.keyDown?.isDown),
        },
      );
    } else {
      this.lastLiftSnapshot = null;
    }
    this.pendingLiftUpJustPressed = false;
    this.pendingLiftDownJustPressed = false;
    this.pendingLiftInteractJustPressed = false;

    // 4. Update environmental hazards (electrified puddles, pruning beam, radiation grates, B01 floor rails)
    if (this.hazardController) {
      const playerSnap = this.player.getSnapshot();
      const railSurgeActive = Boolean(this.boss?.isAlive() && this.boss.isRailSurgeActive());
      this.hazardController.setConduitSurgeActive(railSurgeActive);
      this.lastHazardResult = this.hazardController.stepTick({
        skyAlert: this.skyAlert,
        playerRect: this.player.getHurtbox(),
        playerCenterX: this.player.sprite.x,
        playerCenterY: this.player.sprite.y,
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

    // 5. Update ShortcutController visual states (doors/portcullises/fog gates)
    this.loadedRoom.shortcutController.update(
      this.simTimeSec * 1000,
      FIXED_DT_MS,
      this.storyState,
      { bossFightActive: this.isBossFightActive() },
    );

    // 6. Compute contextual interactable prompt & check walk-through side doors
    this.currentInteractPrompt = this.resolveCurrentInteractPrompt();
    this.checkSideEdgeDoorWalkthrough(playerBody);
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
      this.storyState = hydrateStoryState({
        astrolabeTier: save.astrolabeTier,
        maxUnlockedTier: save.maxUnlockedTier,
        l07Choice: save.l07Choice,
        factions: save.factions,
        flags: {
          ...save.flags,
          flag_auriel_defeated: Boolean(save.bossDefeated || save.flags.flag_auriel_defeated),
        },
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

    // Fresh journey initialization
    this.initialClassId = this.initData.classId ?? DEFAULT_CLASS_ID;
    this.currentRoomId =
      this.initData.roomId && ROOM_MAP_BY_ID[this.initData.roomId]
        ? this.initData.roomId
        : DEFAULT_HUB_ROOM_ID;
    this.currentDoorId = this.initData.doorId ?? 'spawn_hub';
    this.checkpointRoomId = DEFAULT_HUB_ROOM_ID;
    this.relayAnchorRoomId = null;
    this.initialHp = undefined;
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

  private bindRoomKeys(): void {
    const kb = this.input.keyboard;
    if (!kb) return;
    this.keyE = kb.addKey(Phaser.Input.Keyboard.KeyCodes.E, false);
    this.keyM = kb.addKey(Phaser.Input.Keyboard.KeyCodes.M, false);
    this.keyF1 = kb.addKey(Phaser.Input.Keyboard.KeyCodes.F1, false);
    this.keyN = kb.addKey(Phaser.Input.Keyboard.KeyCodes.N, false);
    this.keyF2 = kb.addKey(Phaser.Input.Keyboard.KeyCodes.F2, false);
    this.keyEsc = kb.addKey(Phaser.Input.Keyboard.KeyCodes.ESC, false);
    this.keyW = kb.addKey(Phaser.Input.Keyboard.KeyCodes.W, false);
    this.keyS = kb.addKey(Phaser.Input.Keyboard.KeyCodes.S, false);
    this.keyUp = kb.addKey(Phaser.Input.Keyboard.KeyCodes.UP, false);
    this.keyDown = kb.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN, false);
  }

  private pollSceneHotkeys(paused: boolean): void {
    // Esc fallback to close modals cleanly if Phaser keyboard captured Escape
    if (this.keyEsc && Phaser.Input.Keyboard.JustDown(this.keyEsc)) {
      if (this.dialogueOverlay.isOpen()) {
        this.dialogueOverlay.close();
        this.interactCooldownTicks = 12;
        return;
      }
      if (this.altarModal.isOpen()) {
        this.altarModal.close();
        this.interactCooldownTicks = 12;
        return;
      }
      this.hud.setControlsLegendOpen(false);
    }

    if (paused) return;

    // M / F1 — Cycle unlocked Astrolabe diagnostic tiers (or 0..3 under ?debug=1)
    if (
      (this.keyM && Phaser.Input.Keyboard.JustDown(this.keyM)) ||
      (this.keyF1 && Phaser.Input.Keyboard.JustDown(this.keyF1))
    ) {
      this.handleCycleAstrolabeTier();
    }

    // N / F2 — Cycle SkyAlert stage (Grace -> Gaze -> Pruning) for testing & atmosphere
    if (
      (this.keyN && Phaser.Input.Keyboard.JustDown(this.keyN)) ||
      (this.keyF2 && Phaser.Input.Keyboard.JustDown(this.keyF2))
    ) {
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

  private pollInteractAndLiftKeys(): void {
    const upJust =
      Boolean(this.keyW && Phaser.Input.Keyboard.JustDown(this.keyW)) ||
      Boolean(this.keyUp && Phaser.Input.Keyboard.JustDown(this.keyUp));
    const downJust =
      Boolean(this.keyS && Phaser.Input.Keyboard.JustDown(this.keyS)) ||
      Boolean(this.keyDown && Phaser.Input.Keyboard.JustDown(this.keyDown));
    const eJust = Boolean(this.keyE && Phaser.Input.Keyboard.JustDown(this.keyE));

    if (upJust) this.pendingLiftUpJustPressed = true;
    if (downJust) this.pendingLiftDownJustPressed = true;

    if (!eJust || this.interactCooldownTicks > 0) return;

    // Priority 1: Reclaim dropped residue in this room
    if (this.isNearDroppedResidue()) {
      this.reclaimDroppedResidue();
      this.interactCooldownTicks = 12;
      return;
    }

    // Priority 2: If standing on the L08 lift cage, route [E] to the LiftController
    if (this.loadedRoom?.liftController && this.lastLiftSnapshot?.playerOnCage) {
      this.pendingLiftInteractJustPressed = true;
      this.interactCooldownTicks = 10;
      return;
    }

    // Priority 3: Nearest room interactable (NPC, Altar, Relay Anchor, Relic, Tablet, Lever, L07 Console, Door/Gate)
    const nearest = this.findNearestActiveInteractable();
    if (nearest) {
      this.triggerInteractable(nearest);
      this.interactCooldownTicks = 12;
      return;
    }

    // Priority 4: Call L08 lift from a landing platform when not beside a door
    if (this.loadedRoom?.liftController && this.lastLiftSnapshot?.promptTextKo) {
      this.pendingLiftInteractJustPressed = true;
      this.interactCooldownTicks = 10;
    }
  }

  private enterRoom(roomId: string, entryDoorId?: string, isInitialEntry = false): void {
    const targetRoomId = ROOM_MAP_BY_ID[roomId] ? roomId : DEFAULT_HUB_ROOM_ID;

    // 1. Cleanly tear down previous room entities & tilemaps
    this.destroyCurrentRoomEntities();

    // 2. Load Tiled room + parallax Lights2D + ShortcutController + optional L08 LiftController
    const room = loadRoom(this, targetRoomId, this.storyState, {
      entryDoorId,
      enableLighting: true,
      renderPropVisuals: true,
      parallax: this.parallax,
      collectedRelics: this.collectedRelics,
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

    // Ensure already-picked S01 black sand tablet does not reappear
    if (this.storyState.flags.flag_s01_tablet_found) {
      for (const item of room.interactables) {
        if (item.kind === 'tablet_pickup') {
          room.consumeInteractable(item.id);
        }
      }
    }

    this.loadedRoom = room;
    this.currentRoomId = targetRoomId;
    this.currentDoorId = entryDoorId ?? 'default';
    this.lastLiftSnapshot = null;
    this.lastHazardResult = null;
    this.doorTransitionGraceTicks = 32;

    // Resolve deferred B01 death residue coordinates outside fog gate in L05_RELAY_YARD
    if (
      this.residueDrop &&
      this.residueDrop.roomId === targetRoomId &&
      (this.residueDrop.x < 0 || this.residueDrop.y < 0)
    ) {
      const bossGate = room.doors.find((d) => d.doorId === 'boss_gate' || d.targetRoomId === 'B01_WARDEN_ARENA');
      const fallback = room.defaultSpawn;
      this.residueDrop = {
        ...this.residueDrop,
        x: bossGate ? Math.max(96, bossGate.centerX - 88) : fallback.x,
        y: bossGate ? bossGate.bottomY - 28 : fallback.y,
      };
    }

    // 3. Configure physics bounds, camera bounds & player spawn + colliders
    this.physics.world.setBounds(0, 0, room.widthInPixels, room.heightInPixels);
    this.cameras.main.setBounds(0, 0, room.widthInPixels, room.heightInPixels);

    const spawn = room.getSpawnPoint(entryDoorId);
    const facing: 1 | -1 = spawn.x > room.widthInPixels * 0.65 ? -1 : 1;
    this.player.setPosition(spawn.x, spawn.y, facing);
    this.player.setLadderZones(room.ladderRects);
    room.attachActorColliders(asDynamicBodyActor(this.player.sprite), {
      isDroppingThrough: () => this.player.isDroppingThrough(),
      isClimbingLadder: () => this.player.getSnapshot().isClimbing,
      attachLift: true,
    });

    this.cameras.main.startFollow(this.player.sprite, true, 0.14, 0.14);
    this.cameras.main.centerOn(spawn.x, spawn.y);

    // 4. Spawn room enemies & Auriel boss (if not yet defeated)
    const spawnedEnemies: EnemyAI[] = [];
    let spawnedBoss: AurielBossAI | null = null;

    for (const desc of room.enemies) {
      if (desc.isBoss) {
        if (!this.storyState.flags.flag_auriel_defeated) {
          spawnedBoss = new AurielBossAI(this, {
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
              this.hud.showToast(
                this.storyState.astrolabeTier >= 2 ? 'WARDEN-04 · 제2위상 가동' : '아우리엘 · 제2위상',
                '바닥 황동 도관에 고압 전류가 흐릅니다! [Q] 기도 파동으로 영창을 끊으십시오.',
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
        const enemy = new EnemyAI(this, {
          enemyId: desc.enemyId,
          x: desc.x,
          y: desc.y,
          patrolRadiusPx: desc.patrolRadiusPx,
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
        spawnedEnemies.push(enemy);
      }
    }

    this.enemies = spawnedEnemies;
    this.boss = spawnedBoss;
    this.combatCoordinator.setEnemies(this.enemies);
    this.combatCoordinator.setBoss(this.boss);

    // 5. Instantiate HazardController & recoverable residue marker graphics
    this.hazardController = new HazardController(this, room);
    this.residueMarkerGfx = this.add.graphics().setDepth(26);

    // 6. Display Gothic Area Banner & persist progress
    const subtitle = ZONE_SUBTITLE_KO[room.zone] ?? room.zone;
    this.hud.showAreaBanner(room.displayNameKo, subtitle);

    if (!isInitialEntry) {
      this.cameras.main.fadeIn(220, 10, 9, 14);
    }

    this.saveCurrentProgress();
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
  }

  private checkSideEdgeDoorWalkthrough(playerBody: Phaser.Physics.Arcade.Body): void {
    if (!this.loadedRoom || this.isTransitioning || this.doorTransitionGraceTicks > 0) return;
    if (this.lastLiftSnapshot?.playerOnCage || this.lastLiftSnapshot?.isMoving) return;

    const vx = playerBody.velocity.x;
    if (Math.abs(vx) < 40) return;

    const playerRect = this.player.getHurtbox();
    const roomW = this.loadedRoom.widthInPixels;

    for (const trigger of this.loadedRoom.doorTriggers) {
      const spec = trigger.spec;
      if (spec.objectType !== 'door') continue;
      // Exclude vertical floor grates / hatches from horizontal auto-walkthrough
      if (spec.doorId === 'floor_grate_down' || spec.doorId === 'up_to_road' || spec.doorId === 'drain_hatch') {
        continue;
      }

      const isLeftEdge = spec.centerX < roomW * 0.22;
      const isRightEdge = spec.centerX > roomW * 0.78;
      if (!isLeftEdge && !isRightEdge) continue;
      if (isLeftEdge && vx > -40) continue;
      if (isRightEdge && vx < 40) continue;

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
    return nearest;
  }

  private resolveCurrentInteractPrompt(): string | null {
    if (!this.loadedRoom) return null;

    if (this.isNearDroppedResidue() && this.residueDrop) {
      return `[E] 떨어진 잔재 회수 (${this.residueDrop.amount})`;
    }

    if (this.lastLiftSnapshot?.playerOnCage && this.lastLiftSnapshot.promptTextKo) {
      return this.lastLiftSnapshot.promptTextKo;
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
        return evalRes.promptTextKo;
      }
      if (nearest.kind === 'relic') {
        const name =
          this.storyState.astrolabeTier >= 2
            ? (nearest.techName ?? nearest.labelKo)
            : (nearest.mythName ?? nearest.labelKo);
        return `[E] ${name} 회수`;
      }
      if (nearest.kind === 'shortcut_lever' && this.storyState.flags.flag_z1_lift_unlocked) {
        return '화물 승강기 빗장이 이미 열려 있다';
      }
      return nearest.promptTextKo;
    }

    if (this.lastLiftSnapshot?.promptTextKo) {
      return this.lastLiftSnapshot.promptTextKo;
    }

    return null;
  }

  private triggerInteractable(item: InteractablePoint): void {
    if (!this.loadedRoom) return;

    switch (item.kind) {
      case 'npc': {
        const npcId = resolveDialogueNpcId(item.npcId);
        if (!npcId) return;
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
              this.hud.showToast(
                '성좌의 진단 Lv.1 해금',
                '리나가 검은 모래 석판의 광학 렌즈를 장착했습니다. [M] 키로 진단 층위를 전환할 수 있습니다.',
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
            '접지 제단(H01 / L04)의 4×4 성좌 회로판에 장착해 전투 능력을 강화할 수 있습니다.',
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
          // Grounding station replaces temporary emergency relay anchor
          this.relayAnchorRoomId = null;
        } else {
          this.relayAnchorRoomId = this.currentRoomId;
        }
        this.saveCurrentProgress();
        this.audio.playBellToll(mode === 'relay' ? 1.15 : 0.95);

        const snap = this.player.getSnapshot();
        this.altarModal.open(mode, {
          roomId: this.currentRoomId,
          roomDisplayNameKo: this.loadedRoom.displayNameKo,
          currentClassId: snap.classId,
          storyState: this.storyState,
          collectedRelics: this.collectedRelics,
          initialRelicPlacements: this.relicPlacements,
          initialWires: this.circuitWires,
          onRest: () => {
            this.player.restAtAltar();
            this.skyAlert = createSkyAlertState(0);
            this.audio.setSkyAmbience('grace');
            this.audio.playBellToll(1.0);
            this.hud.showToast(
              mode === 'relay' ? '비상 릴레이 앵커 동기화' : '접지 제단 휴식 완료',
              '체력·성수·기력이 모두 회복되었으며 하늘의 경계가 가라앉았습니다.',
              mode === 'relay' ? 'cyan' : 'gold',
            );
            this.saveCurrentProgress();
          },
          onSelectClass:
            this.currentRoomId === DEFAULT_HUB_ROOM_ID
              ? (classId) => {
                  this.player.switchClass(classId);
                  this.player.setCombatModifiers(this.combatModifiers);
                  this.audio.playBellToll(1.1);
                  this.hud.showToast(
                    '출신 직군 변경',
                    `${this.player.getSnapshot().classNameKo} 무장으로 전환했습니다.`,
                    'gold',
                  );
                  this.saveCurrentProgress();
                }
              : undefined,
          onCircuitChange: (placements, wires, solvedEffects) => {
            this.relicPlacements = placements.map((p) => ({ ...p }));
            this.circuitWires = wires.map((w) => ({ ...w }));
            persistStoredWires(this.circuitWires);
            this.combatModifiers = extractCombatModifiers(solvedEffects);
            this.player.setCombatModifiers(this.combatModifiers);
            this.saveCurrentProgress();
          },
          onClose: () => {
            this.interactCooldownTicks = 12;
          },
        });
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

  private handleShortcutFlagUnlocked(flagName: string): void {
    if (flagName !== 'flag_z1_lift_unlocked') return;
    if (this.storyState.flags.flag_z1_lift_unlocked) return;

    this.storyState = unlockZ1Lift(this.storyState);
    this.audio.playBellToll(0.92);
    this.hud.showToast(
      '화물 승강기 지름길 개통',
      '화물 승강 수직갱(L08)이 접지 제단(L04)과 종루 마을(H01) 서쪽 승강구로 직통 연결되었습니다!',
      'gold',
    );
    this.saveCurrentProgress();
  }

  private handleFirstAurielVeilBreak(): void {
    const res = recordAurielVeilBreak(this.storyState);
    this.storyState = res.next;
    if (res.unlockedNewTier) {
      this.audio.playTierUnlock();
      this.hud.showToast(
        '장막 파쇄 · 성좌의 진단 Lv.2 해금',
        '황금 외피가 부서지며 WARDEN-04의 냉혹한 기계 골격과 청록 텔레메트리가 드러났습니다!',
        'cyan',
      );
    }
    this.saveCurrentProgress();
  }

  private handleBossDefeated(residueDrop: number): void {
    const res = recordAurielDefeated(this.storyState);
    this.storyState = res.next;
    if (residueDrop > 0) {
      this.residueCount += residueDrop;
    }
    this.audio.playBellToll(0.7);
    this.hud.showToast(
      '수호천사 아우리엘 격파',
      `중계 권선(Relay Spool)과 잔재 ${residueDrop}을 획득했습니다. 동쪽 성문 내실(L07)이 열립니다.`,
      'cyan',
    );
    this.saveCurrentProgress();
  }

  private handlePlayerDeath(): void {
    if (this.deathOverlayVisible || this.cleanedUp) return;
    this.deathOverlayVisible = true;
    this.hitStopTicks = 0;

    // Drop carried residue: outside B01 fog gate (in L05_RELAY_YARD) if dying to Auriel, else at death spot
    if (this.residueCount > 0) {
      const amount = this.residueCount;
      this.residueCount = 0;
      if (this.currentRoomId === 'B01_WARDEN_ARENA') {
        this.residueDrop = {
          roomId: 'L05_RELAY_YARD',
          x: -1,
          y: -1,
          amount,
        };
      } else {
        this.residueDrop = {
          roomId: this.currentRoomId,
          x: Math.round(this.player.sprite.x),
          y: Math.round(this.player.sprite.y),
          amount,
        };
      }
    }

    this.audio.playBellToll(0.58);
    this.saveCurrentProgress();

    const respawnTarget = this.relayAnchorRoomId ?? this.checkpointRoomId;
    const respawnSub =
      this.currentRoomId === 'B01_WARDEN_ARENA'
        ? '떨어진 잔재는 성문 앞 안뜰(L05) 안개문 앞에 남았습니다.'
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

    const respawnRoomId =
      this.relayAnchorRoomId && ROOM_MAP_BY_ID[this.relayAnchorRoomId]
        ? this.relayAnchorRoomId
        : ROOM_MAP_BY_ID[this.checkpointRoomId]
          ? this.checkpointRoomId
          : DEFAULT_HUB_ROOM_ID;

    this.player.restAtAltar();
    this.skyAlert = createSkyAlertState(0);
    this.audio.setSkyAmbience('grace');
    this.enterRoom(respawnRoomId, 'default', false);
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
      this.deathOverlayVisible ||
      this.victoryOverlayVisible
    );
  }

  private getActiveModalKind(): RoomE2eStateSnapshot['activeModal'] {
    if (this.deathOverlayVisible) return 'death';
    if (this.victoryOverlayVisible) return 'victory';
    if (this.dialogueOverlay.isOpen()) return 'dialogue';
    if (this.altarModal.isOpen()) return 'altar';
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
    });
    this.saveRepo.save(data);
  }

  private syncHud(): void {
    if (!this.loadedRoom) return;
    const snap: PlayerSnapshot = this.player.getSnapshot();
    const tier = this.storyState.astrolabeTier;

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

    const hudSnapshot: HudSnapshot = {
      classId: snap.classId,
      classNameKo: snap.classNameKo,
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
      interactPrompt: this.isGameplayPaused() ? null : this.currentInteractPrompt,
      boss: bossHud,
      audioMuted: this.audio.isMuted(),
    };

    this.hud.update(hudSnapshot);
  }

  private publishE2eState(): void {
    if (typeof window === 'undefined' || !this.loadedRoom) return;
    const snap = this.player.getSnapshot();
    const tier = this.storyState.astrolabeTier;
    const bossHud = this.boss && this.boss.isAlive() ? this.boss.getBossHudState(tier) : null;

    const state: RoomE2eStateSnapshot = Object.freeze({
      scene: ROOM_SCENE_KEY,
      simulationTick: this.simTick,
      roomId: this.currentRoomId,
      roomDisplayNameKo: this.loadedRoom.displayNameKo,
      classId: snap.classId,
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
      enemiesCount: this.combatCoordinator.getAliveEnemyCount(),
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
        this.handleBossDefeated(350);
        this.syncHud();
        this.publishE2eState();
        return true;
      },
    });
    (window as unknown as AfterglowWindow).__AFTERGLOW_DEBUG__ = bridge;
  }

  private handleShutdown(): void {
    if (this.cleanedUp) return;
    this.cleanedUp = true;

    this.physics.world.off('worldstep', this.handleWorldStep, this);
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

    this.destroyCurrentRoomEntities();
    this.combatCoordinator?.destroy();
    this.player?.destroy();
    this.dialogueOverlay?.destroy();
    this.altarModal?.destroy();
    this.hud?.destroy();
    this.vfx?.destroy();
    this.parallax?.destroy();
  }
}
