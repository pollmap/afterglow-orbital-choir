import Phaser from 'phaser';
import {
  getRemainingCharterGuardians,
  isBossDefeated,
  type StoryFlags,
  type StoryState,
} from '../../domain/quests/StoryState';
import {
  GOTHIC_PALETTE,
  GOTHIC_SPRITE_ASSETS,
  WORLD_PROP_ASSETS,
} from '../vfx/GothicTileIndices';
import { applyPhaser4LightingSafe } from '../vfx/ParallaxLighting';

export type DoorGateKind =
  | 'open'
  | 'optional_pocket'
  | 'one_way_shortcut'
  | 'gated_by_flag'
  | 'gated_by_ability'
  | 'sealed_preview'
  | 'risky_early_access';

export type DoorVisualState =
  | 'open_arch'
  | 'portcullis_closed'
  | 'portcullis_raised'
  | 'fog_gate_passable'
  | 'fog_gate_sealed'
  | 'sealed_iron_grate';

export interface DoorGateSpec {
  readonly id: string;
  readonly doorId?: string;
  readonly objectType: 'door' | 'sealed_gate' | 'boss_fog_gate';
  readonly targetRoomId: string;
  readonly targetDoorId?: string;
  readonly targetDisplayNameKo: string;
  readonly kind: DoorGateKind;
  readonly graphKind?: string;
  readonly unlockedByFlag?: string;
  readonly unlocksFlag?: string;
  readonly requiredFlag?: string;
  readonly requiredAbility?: string;
  readonly bossId?: string;
  readonly sealsDuringBossFight?: boolean;
  readonly sightlineKo?: string;
  readonly labelKo: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly centerX: number;
  readonly bottomY: number;
}

export interface ShortcutLeverSpec {
  readonly id: string;
  readonly leverId: string;
  readonly unlocksFlag: string;
  readonly labelKo: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly centerX: number;
  readonly bottomY: number;
}

export interface DoorEvaluationOptions {
  readonly bossFightActive?: boolean;
  readonly acquiredAbilities?: ReadonlySet<string> | readonly string[];
}

export interface DoorLockEvaluation {
  readonly passable: boolean;
  readonly reason:
    | 'open'
    | 'unlocked'
    | 'one_way_locked'
    | 'flag_locked'
    | 'ability_locked'
    | 'boss_sealed'
    | 'sealed_preview';
  readonly promptTextKo: string;
  readonly blockedMessageKo: string;
  readonly visualState: DoorVisualState;
  readonly unlocksFlagOnTraverse?: string;
}

export interface ShortcutFeedbackCallbacks {
  readonly onUnlockAudio?: () => void;
  readonly onBlockedAudio?: () => void;
}

function hasStoryFlag(storyState: StoryState, flagName: string | undefined): boolean {
  if (!flagName) return false;
  const flags = storyState.flags as unknown as Record<string, boolean | undefined>;
  return Boolean(flags[flagName]);
}

function hasAbility(
  storyState: StoryState,
  abilityName: string | undefined,
  acquiredAbilities?: ReadonlySet<string> | readonly string[],
): boolean {
  if (!abilityName) return true;
  if (acquiredAbilities) {
    if (Array.isArray(acquiredAbilities)) {
      if (acquiredAbilities.includes(abilityName)) return true;
    } else if ((acquiredAbilities as ReadonlySet<string>).has(abilityName)) {
      return true;
    }
  }
  if (abilityName === 'relay_spool') {
    return storyState.flags.flag_relay_spool_acquired;
  }
  const flagKey = `flag_${abilityName}_acquired` as keyof StoryFlags;
  return hasStoryFlag(storyState, flagKey);
}

const GUARDIAN_NAME_KO: Readonly<Record<string, string>> = {
  auriel_warden_04: '아우리엘',
  drainer_02: '드레이너',
  orchard_prime: '오차드',
  vigil_nexus: '넥서스',
};

function formatFlagBlockedMessage(door: DoorGateSpec, storyState: StoryState): string {
  if (door.requiredFlag === 'flag_charter_mandates_ready') {
    const remaining = getRemainingCharterGuardians(storyState);
    if (remaining.length > 0) {
      const names = remaining.map((id) => GUARDIAN_NAME_KO[id] ?? id).join(', ');
      return `백탑의 봉인이 굳게 닫혀 있다. 남은 구역 수호자(${names})를 모두 격파해야 열린다.`;
    }
  }
  if (door.requiredFlag === 'flag_drainer_defeated') {
    return door.sightlineKo ?? '수몰 지하당의 배수 심판관 드레이너를 격파해야 수문이 열린다.';
  }
  if (door.requiredFlag === 'flag_orchard_defeated') {
    return door.sightlineKo ?? '유리 온실의 가시 성녀 오차드를 격파해야 고가교 문이 열린다.';
  }
  return door.sightlineKo ?? '굳게 잠긴 대성문이다. 수호자를 격파해야 열린다.';
}

function formatOneWayBlockedMessage(door: DoorGateSpec): string {
  if (door.sightlineKo) return door.sightlineKo;
  if (door.unlockedByFlag === 'flag_z2_drain_sluice_open') {
    return '반대편 수몰 지하당(F03)에서 배수 수문을 열어야 통과할 수 있다.';
  }
  if (door.unlockedByFlag === 'flag_z4_belltower_ladder_kicked') {
    return '잿빛 고원 고가교(A04) 위쪽에서 사다리를 걷어차 내려야 오를 수 있다.';
  }
  return '반대편에서 작동하지 않는다.';
}

/**
 * Pure domain-aligned evaluator for door lock states against StoryState.
 */
export function evaluateDoorLockState(
  door: DoorGateSpec,
  storyState: StoryState,
  options: DoorEvaluationOptions = {},
): DoorLockEvaluation {
  const bossFightActive = Boolean(options.bossFightActive);

  // 1. Sealed preview gates (only when explicitly marked sealed_preview)
  if (door.kind === 'sealed_preview' || door.objectType === 'sealed_gate') {
    const blockedMessageKo =
      door.sightlineKo ?? `${door.targetDisplayNameKo} 방향은 굳게 봉인되어 있다.`;
    return {
      passable: false,
      reason: 'sealed_preview',
      promptTextKo: `[E] ${door.labelKo} 살펴보기`,
      blockedMessageKo,
      visualState: 'sealed_iron_grate',
    };
  }

  // 2. Boss fog gate locked during an active boss encounter
  if (door.sealsDuringBossFight && bossFightActive) {
    return {
      passable: false,
      reason: 'boss_sealed',
      promptTextKo: '황금 안개문이 퇴로를 막고 있다',
      blockedMessageKo: '수호자의 황금 안개문이 닫혀 물러설 수 없다.',
      visualState: 'fog_gate_sealed',
    };
  }

  // 3. Boss Fog Gate (parameterized by door.bossId via isBossDefeated)
  if (door.objectType === 'boss_fog_gate') {
    const bossDefeated = isBossDefeated(storyState, door.bossId ?? 'auriel_warden_04');
    return {
      passable: true,
      reason: bossDefeated ? 'unlocked' : 'open',
      promptTextKo: bossDefeated
        ? `[E] ${door.labelKo} 이동`
        : `[E] 황금 안개문 통과 — ${door.targetDisplayNameKo}`,
      blockedMessageKo: '',
      visualState: bossDefeated ? 'open_arch' : 'fog_gate_passable',
    };
  }

  // 4. One-way shortcut doors (Dark Souls Firelink style)
  if (door.kind === 'one_way_shortcut') {
    if (door.unlockedByFlag) {
      const unlocked = hasStoryFlag(storyState, door.unlockedByFlag);
      if (!unlocked) {
        return {
          passable: false,
          reason: 'one_way_locked',
          promptTextKo: `[E] ${door.labelKo} (잠김)`,
          blockedMessageKo: formatOneWayBlockedMessage(door),
          visualState: 'portcullis_closed',
        };
      }
      return {
        passable: true,
        reason: 'unlocked',
        promptTextKo: `[E] ${door.labelKo} 이동`,
        blockedMessageKo: '',
        visualState: 'portcullis_raised',
      };
    }

    // Unlocking side of a one-way shortcut (e.g., L08 -> L04 / H01, F03 -> S01, A04 -> H01)
    return {
      passable: true,
      reason: 'open',
      promptTextKo: `[E] ${door.labelKo} 이동`,
      blockedMessageKo: '',
      visualState: 'open_arch',
      unlocksFlagOnTraverse: door.unlocksFlag,
    };
  }

  // 5. Flag-gated doors (e.g., B01 -> L07, F03 -> G01, G01 -> A04, A04 -> C01)
  if (door.kind === 'gated_by_flag' || door.requiredFlag) {
    const unlocked = hasStoryFlag(storyState, door.requiredFlag);
    if (!unlocked) {
      return {
        passable: false,
        reason: 'flag_locked',
        promptTextKo: `[E] ${door.labelKo} (봉인됨)`,
        blockedMessageKo: formatFlagBlockedMessage(door, storyState),
        visualState: 'portcullis_closed',
      };
    }
    return {
      passable: true,
      reason: 'unlocked',
      promptTextKo: `[E] ${door.labelKo} 이동`,
      blockedMessageKo: '',
      visualState: 'portcullis_raised',
    };
  }

  // 6. Ability-gated doors (e.g., L07 -> G01 requires `relay_spool`)
  if (door.kind === 'gated_by_ability' || door.requiredAbility) {
    const unlocked = hasAbility(storyState, door.requiredAbility, options.acquiredAbilities);
    if (!unlocked) {
      return {
        passable: false,
        reason: 'ability_locked',
        promptTextKo: `[E] ${door.labelKo} (능력 필요)`,
        blockedMessageKo: door.sightlineKo ?? '성좌 중계 도구가 필요하다.',
        visualState: 'portcullis_closed',
      };
    }
    return {
      passable: true,
      reason: 'unlocked',
      promptTextKo: `[E] ${door.labelKo} 이동`,
      blockedMessageKo: '',
      visualState: 'portcullis_raised',
    };
  }

  // 7. Standard open door / optional pocket
  return {
    passable: true,
    reason: 'open',
    promptTextKo: `[E] ${door.labelKo} 이동`,
    blockedMessageKo: '',
    visualState: 'open_arch',
  };
}

interface ManagedDoorVisual {
  readonly spec: DoorGateSpec;
  readonly graphics: Phaser.GameObjects.Graphics;
  readonly fogSprite: Phaser.GameObjects.Image | null;
  lastState: DoorVisualState | null;
  portcullisOpenRatio: number; // 0 = closed, 1 = fully raised
}

interface ManagedLeverVisual {
  readonly spec: ShortcutLeverSpec;
  readonly sprite: Phaser.GameObjects.Sprite | null;
  readonly graphics: Phaser.GameObjects.Graphics | null;
  pulledRatio: number; // 0 = upright/locked, 1 = pulled/unlocked
  flashTimerMs: number;
}

/**
 * Evaluates and renders diegetic Gothic gates (wrought-iron portcullises,
 * shimmering golden boss fog gates, sealed iron grates) and shortcut levers.
 */
export class ShortcutController {
  private readonly scene: Phaser.Scene;
  private readonly callbacks: ShortcutFeedbackCallbacks;
  private readonly doorVisuals = new Map<string, ManagedDoorVisual>();
  private readonly leverVisuals = new Map<string, ManagedLeverVisual>();
  private readonly fxGraphics: Phaser.GameObjects.Graphics;
  private readonly sparks: Array<{
    x: number;
    y: number;
    vx: number;
    vy: number;
    lifeMs: number;
    maxLifeMs: number;
    color: number;
  }> = [];
  private destroyed = false;

  constructor(
    scene: Phaser.Scene,
    doors: readonly DoorGateSpec[],
    levers: readonly ShortcutLeverSpec[] = [],
    callbacks: ShortcutFeedbackCallbacks = {},
  ) {
    this.scene = scene;
    this.callbacks = callbacks;
    this.fxGraphics = scene.add.graphics().setDepth(22);

    const hasFogTexture = scene.textures.exists(GOTHIC_SPRITE_ASSETS.fogGate.key);
    const hasLeverTexture = scene.textures.exists(WORLD_PROP_ASSETS.shortcutLever.key);

    for (const spec of doors) {
      const graphics = scene.add.graphics().setDepth(4);
      let fogSprite: Phaser.GameObjects.Image | null = null;
      if (spec.objectType === 'boss_fog_gate' && hasFogTexture) {
        fogSprite = scene.add
          .image(spec.centerX, spec.bottomY, GOTHIC_SPRITE_ASSETS.fogGate.key)
          .setOrigin(0.5, 1)
          .setDisplaySize(Math.max(48, spec.width), Math.max(128, spec.height))
          .setDepth(5)
          .setAlpha(0.86);
      }
      this.doorVisuals.set(spec.id, {
        spec,
        graphics,
        fogSprite,
        lastState: null,
        portcullisOpenRatio: 0,
      });
    }

    for (const lever of levers) {
      let sprite: Phaser.GameObjects.Sprite | null = null;
      let graphics: Phaser.GameObjects.Graphics | null = null;
      if (hasLeverTexture) {
        sprite = scene.add
          .sprite(lever.centerX, lever.bottomY, WORLD_PROP_ASSETS.shortcutLever.key, 0)
          .setOrigin(0.5, 1)
          .setDepth(6);
        applyPhaser4LightingSafe(scene, sprite, true);
      } else {
        graphics = scene.add.graphics().setDepth(6);
      }
      this.leverVisuals.set(lever.id, {
        spec: lever,
        sprite,
        graphics,
        pulledRatio: 0,
        flashTimerMs: 0,
      });
    }
  }

  public evaluateDoor(
    doorIdOrSpec: string | DoorGateSpec,
    storyState: StoryState,
    options: DoorEvaluationOptions = {},
  ): DoorLockEvaluation {
    const spec =
      typeof doorIdOrSpec === 'string'
        ? this.findDoorSpec(doorIdOrSpec)
        : doorIdOrSpec;
    if (!spec) {
      return {
        passable: false,
        reason: 'flag_locked',
        promptTextKo: '알 수 없는 문',
        blockedMessageKo: '통과할 수 없는 문이다.',
        visualState: 'portcullis_closed',
      };
    }
    return evaluateDoorLockState(spec, storyState, options);
  }

  public findDoorSpec(doorIdOrId: string): DoorGateSpec | undefined {
    const direct = this.doorVisuals.get(doorIdOrId);
    if (direct) return direct.spec;
    for (const entry of this.doorVisuals.values()) {
      if (entry.spec.doorId === doorIdOrId) return entry.spec;
    }
    return undefined;
  }

  /**
   * Triggers diegetic unlock animation, brass/gold spark burst, subtle camera rumble,
   * and optional audio feedback when a shortcut lever is pulled or shortcut flag flips.
   */
  public triggerLeverUnlock(leverIdOrFlag: string, x?: number, y?: number): void {
    if (this.destroyed) return;
    let fxX = x;
    let fxY = y;

    for (const entry of this.leverVisuals.values()) {
      if (
        entry.spec.id === leverIdOrFlag ||
        entry.spec.leverId === leverIdOrFlag ||
        entry.spec.unlocksFlag === leverIdOrFlag
      ) {
        entry.flashTimerMs = 650;
        fxX ??= entry.spec.centerX;
        fxY ??= entry.spec.bottomY - 28;
      }
    }

    if (fxX !== undefined && fxY !== undefined) {
      this.spawnSparks(fxX, fxY, GOTHIC_PALETTE.radiantGold, 18);
      this.spawnSparks(fxX, fxY - 8, GOTHIC_PALETTE.telemetryCyanBright, 8);
    }

    this.scene.cameras.main?.shake(140, 0.0025);
    this.callbacks.onUnlockAudio?.();
  }

  /** Triggers subtle iron rattle feedback when player interacts with a locked gate. */
  public triggerBlockedFeedback(doorIdOrId: string): void {
    if (this.destroyed) return;
    const entry = this.doorVisuals.get(doorIdOrId) ?? [...this.doorVisuals.values()].find((e) => e.spec.doorId === doorIdOrId);
    if (entry) {
      this.spawnSparks(entry.spec.centerX, entry.spec.bottomY - entry.spec.height * 0.45, GOTHIC_PALETTE.ironHighlight, 8);
    }
    this.scene.cameras.main?.shake(80, 0.0014);
    this.callbacks.onBlockedAudio?.();
  }

  public update(
    timeMs: number,
    deltaMs: number,
    storyState: StoryState,
    options: DoorEvaluationOptions = {},
  ): void {
    if (this.destroyed) return;
    const dt = Math.min(0.05, Math.max(0, deltaMs / 1000));
    const timeSec = timeMs * 0.001;

    for (const entry of this.doorVisuals.values()) {
      const evaluation = evaluateDoorLockState(entry.spec, storyState, options);
      const targetOpen =
        evaluation.visualState === 'portcullis_raised' || evaluation.visualState === 'open_arch' ? 1 : 0;

      // Detect live unlock transition to emit celebratory portcullis spark burst
      if (
        entry.lastState === 'portcullis_closed' &&
        (evaluation.visualState === 'portcullis_raised' || evaluation.visualState === 'open_arch')
      ) {
        this.spawnSparks(entry.spec.centerX, entry.spec.bottomY - 24, GOTHIC_PALETTE.radiantGold, 14);
      }
      entry.lastState = evaluation.visualState;

      entry.portcullisOpenRatio = Phaser.Math.Linear(entry.portcullisOpenRatio, targetOpen, Math.min(1, dt * 5.5));
      this.renderDoorVisual(entry, evaluation.visualState, timeSec, storyState.astrolabeTier);
    }

    for (const leverEntry of this.leverVisuals.values()) {
      const isUnlocked = hasStoryFlag(storyState, leverEntry.spec.unlocksFlag);
      const targetPull = isUnlocked ? 1 : 0;
      leverEntry.pulledRatio = Phaser.Math.Linear(leverEntry.pulledRatio, targetPull, Math.min(1, dt * 8));
      if (leverEntry.flashTimerMs > 0) {
        leverEntry.flashTimerMs = Math.max(0, leverEntry.flashTimerMs - deltaMs);
      }
      this.renderLeverVisual(leverEntry, isUnlocked, timeSec);
    }

    this.updateSparks(dt);
  }

  private renderDoorVisual(
    entry: ManagedDoorVisual,
    visualState: DoorVisualState,
    timeSec: number,
    astrolabeTier: number,
  ): void {
    const g = entry.graphics;
    g.clear();
    const { x, y, width, height, centerX, bottomY } = entry.spec;

    // Update optional boss fog sprite visibility & shimmer
    if (entry.fogSprite) {
      const showFog = visualState === 'fog_gate_passable' || visualState === 'fog_gate_sealed';
      entry.fogSprite.setVisible(showFog);
      if (showFog) {
        const pulse = 0.78 + 0.18 * Math.sin(timeSec * 3.4);
        entry.fogSprite.setAlpha(visualState === 'fog_gate_sealed' ? 0.96 : pulse);
        entry.fogSprite.setTint(
          visualState === 'fog_gate_sealed'
            ? GOTHIC_PALETTE.crimsonHazard
            : astrolabeTier >= 2
              ? GOTHIC_PALETTE.telemetryCyanBright
              : GOTHIC_PALETTE.radiantGold,
        );
      }
    }

    if (visualState === 'open_arch') {
      // Subtle inviting threshold amber glow along floor & pointed jambs
      const glow = 0.14 + 0.06 * Math.sin(timeSec * 2.5 + x * 0.01);
      g.fillStyle(GOTHIC_PALETTE.amberShaft, glow);
      g.fillRect(x + 6, y + 18, width - 12, height - 18);
      g.lineStyle(1.5, GOTHIC_PALETTE.tarnishedGold, 0.35 + glow);
      g.lineBetween(x + 4, bottomY - 2, x + width - 4, bottomY - 2);
      return;
    }

    if (visualState === 'fog_gate_passable' || visualState === 'fog_gate_sealed') {
      // Procedural golden/crimson veil shimmer (works cleanly even without fogSprite texture)
      const col =
        visualState === 'fog_gate_sealed'
          ? GOTHIC_PALETTE.crimsonHazard
          : astrolabeTier >= 2
            ? GOTHIC_PALETTE.telemetryCyan
            : GOTHIC_PALETTE.radiantGold;
      const pulse = 0.5 + 0.5 * Math.sin(timeSec * 4.2);
      g.fillStyle(col, visualState === 'fog_gate_sealed' ? 0.36 : 0.24 + pulse * 0.12);
      g.fillRect(x + 6, y + 6, width - 12, height - 6);
      g.lineStyle(2.2, GOTHIC_PALETTE.ivoryHighlight, 0.45 + pulse * 0.3);
      for (let i = 0; i < 4; i += 1) {
        const sway = Math.sin(timeSec * 2.6 + i * 1.4) * 6;
        const bx = x + 12 + ((width - 24) * i) / 3;
        g.lineBetween(bx + sway * 0.4, y + 10, bx - sway, bottomY - 4);
      }
      return;
    }

    if (visualState === 'portcullis_closed' || visualState === 'portcullis_raised') {
      // Animated wrought-iron portcullis sliding upward into arch header
      const visibleHeight = Math.max(18, height * (1 - entry.portcullisOpenRatio * 0.84));
      const gateBottom = y + visibleHeight;

      // Dark archway recess
      g.fillStyle(GOTHIC_PALETTE.obsidianDeep, 0.55 * (1 - entry.portcullisOpenRatio * 0.7));
      g.fillRect(x + 4, y + 4, width - 8, height - 4);

      // Vertical forged iron spears with spiked tips
      const barCount = Math.max(4, Math.floor(width / 12));
      for (let i = 0; i < barCount; i += 1) {
        const bx = x + 6 + ((width - 12) * i) / Math.max(1, barCount - 1);
        g.fillStyle(GOTHIC_PALETTE.ironDark, 0.96);
        g.fillRect(bx - 2, y + 2, 4, visibleHeight - 4);
        g.fillStyle(GOTHIC_PALETTE.ironHighlight, 0.7);
        g.fillRect(bx - 2, y + 2, 1.5, visibleHeight - 4);
        // Bottom portcullis spear tip
        g.fillStyle(GOTHIC_PALETTE.ironHighlight, 0.9);
        g.fillTriangle(bx - 3, gateBottom - 6, bx + 3, gateBottom - 6, bx, gateBottom + 2);
      }

      // Horizontal riveted crossbeams
      for (const frac of [0.22, 0.55, 0.85]) {
        const cy = y + visibleHeight * frac;
        g.fillStyle(GOTHIC_PALETTE.ironDark, 0.95);
        g.fillRect(x + 3, cy - 3, width - 6, 6);
        g.fillStyle(GOTHIC_PALETTE.tarnishedGold, 0.65);
        g.fillRect(x + 5, cy - 1, width - 10, 1.5);
      }

      // Central brass lock seal when closed
      if (visualState === 'portcullis_closed') {
        g.fillStyle(GOTHIC_PALETTE.tarnishedGold, 0.9);
        g.fillCircle(centerX, y + visibleHeight * 0.55, 6);
        g.fillStyle(GOTHIC_PALETTE.liturgicalCrimson, 0.9);
        g.fillCircle(centerX, y + visibleHeight * 0.55, 2.5);
      }
      return;
    }

    // `sealed_iron_grate`: weathered heavy preview grate with faint cyan/amber sightline glimmer
    g.fillStyle(GOTHIC_PALETTE.obsidianDeep, 0.68);
    g.fillRect(x + 4, y + 4, width - 8, height - 4);
    const shimmer = 0.16 + 0.08 * Math.sin(timeSec * 2.1 + x * 0.02);
    const tint = astrolabeTier >= 2 ? GOTHIC_PALETTE.telemetryCyan : GOTHIC_PALETTE.radiationGreen;
    g.fillStyle(tint, shimmer);
    g.fillRect(x + 8, y + 10, width - 16, height - 14);

    // Heavy iron grate lattice
    const bars = Math.max(4, Math.floor(width / 14));
    for (let i = 0; i < bars; i += 1) {
      const bx = x + 6 + ((width - 12) * i) / Math.max(1, bars - 1);
      g.fillStyle(GOTHIC_PALETTE.ironDark, 0.95);
      g.fillRect(bx - 2, y + 2, 4, height - 2);
    }
    for (let row = 1; row <= 3; row += 1) {
      const cy = y + (height * row) / 4;
      g.fillStyle(GOTHIC_PALETTE.ironDark, 0.92);
      g.fillRect(x + 3, cy - 2, width - 6, 4);
    }
    g.lineStyle(2, GOTHIC_PALETTE.tarnishedGold, 0.45);
    g.strokeRect(x + 3, y + 3, width - 6, height - 6);
  }

  private renderLeverVisual(
    entry: ManagedLeverVisual,
    isUnlocked: boolean,
    timeSec: number,
  ): void {
    if (entry.sprite) {
      entry.sprite.setFrame(isUnlocked ? 1 : 0);
      if (entry.flashTimerMs > 0) {
        entry.sprite.setTint(GOTHIC_PALETTE.ivoryHighlight);
      } else {
        entry.sprite.clearTint();
      }
      return;
    }

    const g = entry.graphics;
    if (!g) return;
    g.clear();
    const cx = entry.spec.centerX;
    const by = entry.spec.bottomY;

    // Stone pedestal base
    g.fillStyle(GOTHIC_PALETTE.stoneDark, 1);
    g.fillRoundedRect(cx - 14, by - 12, 28, 12, 3);
    g.lineStyle(1.5, GOTHIC_PALETTE.tarnishedGold, 0.75);
    g.strokeRoundedRect(cx - 14, by - 12, 28, 12, 3);

    // Articulated iron lever handle (-0.52 rad locked -> +0.52 rad unlocked)
    const angle = Phaser.Math.Linear(-0.52, 0.52, entry.pulledRatio);
    const tipX = cx + Math.sin(angle) * 34;
    const tipY = by - 10 - Math.cos(angle) * 34;

    g.lineStyle(4, GOTHIC_PALETTE.ironHighlight, 1);
    g.lineBetween(cx, by - 10, tipX, tipY);

    // Glowing handle orb
    const pulse = 0.75 + 0.25 * Math.sin(timeSec * 5.2);
    const orbCol =
      entry.flashTimerMs > 0
        ? GOTHIC_PALETTE.ivoryHighlight
        : isUnlocked
          ? GOTHIC_PALETTE.telemetryCyanBright
          : GOTHIC_PALETTE.radiantGold;
    g.fillStyle(orbCol, 0.26 * pulse);
    g.fillCircle(tipX, tipY, 10);
    g.fillStyle(orbCol, 0.95);
    g.fillCircle(tipX, tipY, 4.5);
  }

  private spawnSparks(x: number, y: number, color: number, count: number): void {
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Phaser.Math.TAU + (i % 3) * 0.25;
      const spd = 65 + (i % 5) * 32;
      this.sparks.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 45,
        lifeMs: 420 + (i % 4) * 70,
        maxLifeMs: 420 + (i % 4) * 70,
        color,
      });
    }
  }

  private updateSparks(dt: number): void {
    this.fxGraphics.clear();
    for (let i = this.sparks.length - 1; i >= 0; i -= 1) {
      const p = this.sparks[i];
      p.lifeMs -= dt * 1000;
      if (p.lifeMs <= 0) {
        this.sparks.splice(i, 1);
        continue;
      }
      p.vy += 260 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const alpha = Phaser.Math.Clamp(p.lifeMs / p.maxLifeMs, 0, 1);
      this.fxGraphics.fillStyle(p.color, alpha);
      this.fxGraphics.fillCircle(p.x, p.y, 2.5 * alpha + 0.8);
    }
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    for (const entry of this.doorVisuals.values()) {
      entry.graphics.destroy();
      entry.fogSprite?.destroy();
    }
    this.doorVisuals.clear();
    for (const entry of this.leverVisuals.values()) {
      entry.sprite?.destroy();
      entry.graphics?.destroy();
    }
    this.leverVisuals.clear();
    this.fxGraphics.destroy();
    this.sparks.length = 0;
  }
}
