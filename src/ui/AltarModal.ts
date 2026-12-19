import './styles/gothic-hud.css';
import './styles/gothic-polish.css';
import classesData from '../data/progression/starting-classes.json';
import weaponsData from '../data/combat/weapons-and-rites.json';
import circuitData from '../data/progression/astrolabe-circuit-nodes.json';
import factionsData from '../data/factions/human-factions.json';
import diagnosticTiersData from '../data/lore/astrolabe-diagnostic-tiers.json';
import questsData from '../data/quests/vs-quests.json';
import worldGraphData from '../data/world/world-graph.json';
import { withEuro, withObject } from '../domain/narrative/KoreanText';
import {
  ALL_LEVEL_ATTRIBUTES,
  applyLevelUp,
  canLevelUp,
  computeDerivedStats,
  createInitialLevelStats,
  getNextLevelCost,
  type LevelAttribute,
  type PlayerLevelStats,
} from '../domain/progression/LevelingSystem';
import {
  solveMoraCircuitFromSpec,
  type CircuitBoardSpec,
  type CircuitComponentDef,
  type CircuitPlacement,
  type CircuitSolveResult,
  type GridCoord,
  type OutputNodeId,
} from '../domain/progression/MoraCircuitSolver';
import {
  selectTieredText,
  type AstrolabeTier,
  type StoryFlags,
  type StoryState,
  type VerticalSliceFactionId,
} from '../domain/quests/StoryState';
import { resolveAssetUrl } from '../infrastructure/assets/resolveAssetUrl';
import { GamepadUiNav } from './GamepadUiNav';

export type AltarModalMode = 'grounding' | 'relay';
export type AltarTabId = 'rest' | 'levelup' | 'equipment' | 'travel' | 'circuit' | 'codex';

export interface RelicBoardPlacement {
  readonly componentId: string;
  readonly col: number;
  readonly row: number;
}

export interface AltarModalContext {
  readonly roomId: string;
  readonly roomDisplayNameKo?: string;
  readonly currentClassId: string;
  readonly storyState: StoryState;
  readonly collectedRelics: readonly string[];
  readonly initialRelicPlacements?: readonly RelicBoardPlacement[];
  readonly initialWires?: readonly GridCoord[];
  readonly initialTab?: AltarTabId;
  readonly playerStats?: PlayerLevelStats;
  readonly residueCount?: number;
  readonly unlockedWeapons?: readonly string[];
  readonly unlockedRites?: readonly string[];
  readonly equippedWeaponId?: string;
  readonly equippedRiteId?: string;
  readonly discoveredRooms?: readonly string[];
  readonly inBossFight?: boolean;
  readonly activeDevice?: 'kbm' | 'gamepad' | 'touch';
  readonly onRest: () => void;
  readonly onSelectClass?: (classId: string) => void;
  readonly onLevelUp?: (
    attr: LevelAttribute,
  ) => { stats: PlayerLevelStats; residueCount: number } | void;
  readonly onEquipWeapon?: (weaponId: string) => void;
  readonly onEquipRite?: (riteId: string) => void;
  readonly onFastTravel?: (roomId: string) => void;
  readonly onCircuitChange?: (
    placements: RelicBoardPlacement[],
    wires: GridCoord[],
    solvedEffects: Record<string, number>,
    solveResult: CircuitSolveResult,
  ) => void;
  readonly onUiHover?: () => void;
  readonly onUiConfirm?: () => void;
  readonly onClose?: () => void;
}

export interface AltarModalOptions {
  readonly container?: HTMLElement | string;
  readonly onUiHover?: () => void;
  readonly onUiConfirm?: () => void;
}

interface StartingClassRecord {
  readonly id: string;
  readonly nameKo: string;
  readonly nameEn: string;
  readonly summary: string;
  readonly baseHp: number;
  readonly baseStamina: number;
  readonly baseMaxInterference: number;
  readonly radiationResist: number;
  readonly startingWeaponId: string;
  readonly startingRiteId: string;
}

interface WeaponRecord {
  readonly id: string;
  readonly mythName: string;
  readonly techName: string;
  readonly unlockRoomId: string | null;
  readonly reachPx: number;
  readonly lightAttack: {
    readonly damage: number;
    readonly postureDamage: number;
  };
  readonly heavyAttack: {
    readonly damage: number;
    readonly postureDamage: number;
  };
}

interface RiteRecord {
  readonly id: string;
  readonly mythName: string;
  readonly techName: string;
  readonly unlockRoomId: string | null;
  readonly interferenceCost: number;
  readonly cooldownFrames: number;
  readonly tier0DescKo: string;
  readonly tier2DescKo: string;
}

interface CircuitComponentJson extends CircuitComponentDef {
  readonly mythName: string;
  readonly techName: string;
  readonly verticalSliceObtainable: boolean;
  readonly dropRoomId: string;
}

interface CircuitSpecJson extends CircuitBoardSpec {
  readonly components: readonly CircuitComponentJson[];
}

interface FactionRecord {
  readonly id: string;
  readonly nameKo: string;
  readonly nameEn: string;
  readonly territory: string;
  readonly representative: string;
  readonly verticalSliceActive: boolean;
  readonly initialAffinity: number;
  readonly creed: string;
  readonly roleInEnclosure: string;
  readonly playerAffinityReward: string;
}

interface DiagnosticEntryRecord {
  readonly id: string;
  readonly tier0: { readonly title: string; readonly desc: string };
  readonly tier1: { readonly title: string; readonly desc: string };
  readonly tier2: { readonly title: string; readonly desc: string };
  readonly tier3: { readonly title: string; readonly desc: string };
}

interface QuestStageRecord {
  readonly stageId: string;
  readonly objectiveKo: string;
  readonly completionFlag: string | null;
}

interface QuestRecord {
  readonly id: string;
  readonly kind: string;
  readonly titleKo: string;
  readonly stages: readonly QuestStageRecord[];
}

interface RoomRecord {
  readonly id: string;
  readonly displayNameKo: string;
  readonly zone: string;
  readonly elevation: number;
  readonly hasGroundingStation: boolean;
}

const CIRCUIT_SPEC = circuitData as unknown as CircuitSpecJson;
const CLASSES = classesData.classes as readonly StartingClassRecord[];
const WEAPONS = weaponsData.weapons as readonly WeaponRecord[];
const RITES = weaponsData.ritesAndMiracles as readonly RiteRecord[];
const FACTIONS = factionsData.factions as readonly FactionRecord[];
const DIAGNOSTIC_ENTRIES = diagnosticTiersData.entries as readonly DiagnosticEntryRecord[];
const QUESTS = questsData.quests as readonly QuestRecord[];
const ROOMS = worldGraphData.rooms as readonly RoomRecord[];

const WEAPON_MAP = new Map<string, WeaponRecord>(WEAPONS.map((w) => [w.id, w]));
const RITE_MAP = new Map<string, RiteRecord>(RITES.map((r) => [r.id, r]));
const COMPONENT_MAP = new Map<string, CircuitComponentJson>(
  CIRCUIT_SPEC.components.map((c) => [c.id, c]),
);
const ROOM_NAME_MAP = new Map<string, string>(ROOMS.map((r) => [r.id, r.displayNameKo]));

const TAB_ORDER: readonly AltarTabId[] = ['rest', 'levelup', 'equipment', 'travel', 'circuit', 'codex'];
const VS_FACTION_IDS: ReadonlySet<string> = new Set<VerticalSliceFactionId>([
  'ash_friars',
  'glasswrights',
  'see_of_the_choir',
  'the_unbound',
]);

const TERRITORY_MEDIEVAL_LABEL: Readonly<Record<string, string>> = {
  see_of_the_choir: '백탑의 성채 · 외곽 성벽로',
  high_curia: '백탑 상층 성채',
  ash_friars: '종루 마을 · 외곽 성벽로',
  glasswrights: '종루 마을 지하 공방 · 잿빛 고원',
  leaden_order: '수몰 지하당 금역',
  cloister_keepers: '유리 수도원',
  the_unbound: '외곽 성벽로 폐성 · 지하 은신처',
};

const ZONE_LABEL_KO: Readonly<Record<string, string>> = {
  BELLWETHER: '종루 마을',
  OUTER_CAUSEWAY: '외곽 성벽로',
  SUNKEN_CISTERN: '수몰 지하당',
  GLASS_CLOISTER: '유리 수도원',
  ASH_MERIDIAN: '잿빛 고원',
  WHITE_SPIRE: '백탑의 성채',
};

const ATTR_META: Readonly<Record<LevelAttribute, { readonly labelKo: string; readonly descKo: string }>> = {
  vigor: { labelKo: '생명력 (Vigor)', descKo: '레벨당 최대 생명력 +12' },
  endurance: { labelKo: '지구력 (Endurance)', descKo: '레벨당 최대 기력 +7' },
  might: { labelKo: '완력 (Might)', descKo: '레벨당 물리 공격 배율 +6%' },
  resonance: { labelKo: '공명 (Resonance)', descKo: '레벨당 최대 공명 +8 · 성술 위력 +5%' },
};

const WEAPON_ICON_MAP: Readonly<Record<string, string>> = {
  wayfarer_longsword: 'assets/sprites/weapons/wayfarer_longsword.png',
  cathedral_mace: 'assets/sprites/weapons/cathedral_mace.png',
  astral_rapier: 'assets/sprites/weapons/astral_rapier.png',
  cathedral_halberd: 'assets/sprites/weapons/cathedral_halberd.png',
  leaden_greatsword: 'assets/sprites/weapons/leaden_greatsword.png',
  curved_twin_daggers: 'assets/sprites/weapons/curved_twin_daggers.png',
  cistern_flail: 'assets/sprites/weapons/cistern_flail.png',
  cloister_twinblade: 'assets/sprites/weapons/cloister_twinblade.png',
  meridian_greataxe: 'assets/sprites/weapons/meridian_greataxe.png',
  seraphic_estoc: 'assets/sprites/weapons/seraphic_estoc.png',
};

function shortRoomLabel(roomId: string | null): string {
  if (!roomId) return '초기';
  const raw = ROOM_NAME_MAP.get(roomId) ?? roomId;
  return raw.split('—')[0]!.trim();
}

function resolveWeaponIconUrl(weaponId: string): string {
  return resolveAssetUrl(WEAPON_ICON_MAP[weaponId] ?? 'assets/sprites/weapons/wayfarer_longsword.png');
}

function coordKey(col: number, row: number): string {
  return `${col},${row}`;
}

function isCanonicalFlagSet(flags: StoryFlags, flagName: string): boolean {
  switch (flagName) {
    case 'flag_spoke_marcus_intro':
      return flags.flag_spoke_marcus_intro;
    case 'flag_s01_tablet_found':
      return flags.flag_s01_tablet_found;
    case 'flag_tier1_lens_unlocked':
      return flags.flag_tier1_lens_unlocked;
    case 'flag_first_veil_break':
      return flags.flag_first_veil_break;
    case 'flag_auriel_defeated':
      return flags.flag_auriel_defeated;
    case 'flag_relay_spool_acquired':
      return flags.flag_relay_spool_acquired;
    case 'flag_l07_choice_made':
      return flags.flag_l07_choice_made;
    case 'flag_z1_lift_unlocked':
      return flags.flag_z1_lift_unlocked;
    case 'flag_z2_drain_sluice_open':
      return flags.flag_z2_drain_sluice_open;
    case 'flag_z4_belltower_ladder_kicked':
      return flags.flag_z4_belltower_ladder_kicked;
    case 'flag_drainer_defeated':
      return flags.flag_drainer_defeated;
    case 'flag_orchard_defeated':
      return flags.flag_orchard_defeated;
    case 'flag_vigil_defeated':
      return flags.flag_vigil_defeated;
    case 'flag_crown_defeated':
      return flags.flag_crown_defeated;
    case 'flag_charter_mandates_ready':
      return flags.flag_charter_mandates_ready;
    case 'flag_ending_chosen':
      return flags.flag_ending_chosen;
    default:
      return false;
  }
}

function resolveMountParent(target?: HTMLElement | string): HTMLElement {
  let host: HTMLElement | null = null;
  if (typeof target === 'string') {
    host = document.querySelector<HTMLElement>(target);
  } else if (target) {
    host = target;
  } else {
    host = document.getElementById('game') ?? document.body;
  }

  const base = host ?? document.body;
  if (base.classList.contains('ag-ui-root')) {
    return base;
  }
  const existingHudRoot = base.querySelector<HTMLElement>(':scope > .ag-ui-root');
  if (existingHudRoot) {
    return existingHudRoot;
  }

  const wrapper = document.createElement('div');
  wrapper.className = 'ag-ui-root theme-tier-0';
  base.appendChild(wrapper);
  return wrapper;
}

function formatEffectPill(stat: string, value: number, tier: AstrolabeTier): string {
  const tech = tier >= 2;
  switch (stat) {
    case 'maxInterferenceBonus':
      return tech ? `최대 간섭 한계 +${value}` : `최대 공명 +${value}`;
    case 'decayMultiplier':
      return tech ? `간섭 감쇠율 ×${value.toFixed(2)}` : `공명 감쇠 ×${value.toFixed(2)}`;
    case 'deflectWindowBonusFrames':
      return tech ? `쳐내기 동기화 +${value}프레임` : `정밀 쳐내기 판정 +${value}f`;
    case 'guardCounterPostureMultiplier':
      return tech ? `반격 충격 배율 ×${value.toFixed(2)}` : `가드 카운터 체간 ×${value.toFixed(2)}`;
    case 'riteCostDelta':
    case 'signalArtCostDelta':
      return tech
        ? `비술 부하 ${value >= 0 ? `+${value}` : value}`
        : `비술 소모 ${value >= 0 ? `+${value}` : value}`;
    case 'veilBreakDurationBonusSec':
      return tech ? `외피 붕괴 연장 +${value.toFixed(1)}초` : `장막 붕괴 지속 +${value.toFixed(1)}초`;
    case 'overloadSelfDamageMultiplier':
      return tech ? `과부하 역류 피해 ×${value.toFixed(2)}` : `과열 자해 ×${value.toFixed(2)}`;
    case 'guardChipReduction':
      return tech ? `방어 누설 차단 -${Math.round(value * 100)}%` : `방어 관통 경감 -${Math.round(value * 100)}%`;
    case 'dodgeIFrameBonus':
      return tech ? `위상 회피 프레임 +${value}f` : `회피 무적 +${value}f`;
    case 'staminaCostMultiplier':
      return tech ? `기동 소모 계수 ×${value.toFixed(2)}` : `기력 소모 ×${value.toFixed(2)}`;
    case 'criticalExecutionMultiplier':
      return tech ? `치명 타격 계수 ×${value.toFixed(2)}` : `치명 일격 ×${value.toFixed(2)}`;
    case 'healRatioOnCritical':
      return tech ? `치명 시 생체 복구 +${Math.round(value * 100)}%` : `치명 시 회복 +${Math.round(value * 100)}%`;
    default:
      return `${stat}: ${value}`;
  }
}

function getTargetOutputLabel(target: OutputNodeId | 'any' | 'all_connected', tier: AstrolabeTier): string {
  switch (target) {
    case 'output_melee':
      return tier >= 2 ? '근접 출력 단자 (3,0)' : '근접 단자 (3,0)';
    case 'output_signal':
      return tier >= 2 ? '신호 출력 단자 (3,1)' : '공명 단자 (3,1)';
    case 'output_mobility':
      return tier >= 2 ? '기동 출력 단자 (3,3)' : '기동 단자 (3,3)';
    case 'all_connected':
      return tier >= 2 ? '전 단자 동기화 (3/3)' : '3단자 모두 연결';
    case 'any':
    default:
      return tier >= 2 ? '임의 출력 단자 연결' : '임의 출력 단자';
  }
}

function getStandingLabel(affinity: number): string {
  if (affinity >= 25) return '굳건한 신뢰';
  if (affinity >= 10) return '우호';
  if (affinity > -10) return '중립';
  if (affinity > -25) return '경계';
  return '적대';
}

function getActiveQuestObjective(quest: QuestRecord, storyState: StoryState): string {
  for (const stage of quest.stages) {
    if (!stage.completionFlag) continue;
    if (!isCanonicalFlagSet(storyState.flags, stage.completionFlag)) {
      return stage.objectiveKo;
    }
  }
  return '완료됨';
}

type BrushTool = { readonly kind: 'wire' } | { readonly kind: 'relic'; readonly componentId: string };

/**
 * Interactive Grounding Station / Relay Anchor Modal.
 * Tabs:
 * 1) `rest`: Rest & H01 Class Switch
 * 2) `levelup`: Remnant Level-Up with live stat preview
 * 3) `equipment`: Weapon & Rite swap
 * 4) `travel`: Fast Travel to unlocked Grounding Altars
 * 5) `circuit`: Live 4x4 Brass Astrolabe Circuit Board
 * 6) `codex`: 7 V4 Factions, Quests & Astrolabe Diagnostic Codex
 */
export class AltarModal {
  private readonly options: AltarModalOptions;
  private readonly hostRoot: HTMLElement;
  private readonly ownsHostRoot: boolean;
  private readonly backdropEl: HTMLDivElement;
  private readonly titleEl: HTMLDivElement;
  private readonly subtitleEl: HTMLDivElement;
  private readonly tabButtons: Map<AltarTabId, HTMLButtonElement>;
  private readonly bodyEl: HTMLDivElement;
  private readonly closeBtnEl: HTMLButtonElement;
  private readonly gamepadNav: GamepadUiNav;

  private openFlag = false;
  private mode: AltarModalMode = 'grounding';
  private context: AltarModalContext | null = null;
  private activeTab: AltarTabId = 'rest';
  private currentClassId = 'wayfarer_knight';
  private playerStats: PlayerLevelStats = createInitialLevelStats();
  private residueCount = 0;
  private equippedWeaponId = 'wayfarer_longsword';
  private equippedRiteId = 'rite_bell_pulse';
  private previewHoverAttr: LevelAttribute | null = null;
  private codexInspectTier: AstrolabeTier = 0;
  private codexSection: 'factions' | 'quests' | 'archive' = 'factions';
  private restConfirmation = '';

  // Live 4x4 circuit state
  private relicPlacements: RelicBoardPlacement[] = [];
  private wires: GridCoord[] = [];
  private activeTool: BrushTool = { kind: 'wire' };
  private cursorCol = 1;
  private cursorRow = 1;
  private circuitStatusMsg = '';
  private lastSolveResult: CircuitSolveResult;

  private openedAtMs = 0;
  private destroyed = false;

  private readonly boundKeyDown: (ev: KeyboardEvent) => void;

  constructor(options: AltarModalOptions = {}) {
    this.options = options;
    const preExisting =
      options.container instanceof HTMLElement && options.container.classList.contains('ag-ui-root');
    const resolved = resolveMountParent(options.container);
    this.hostRoot = resolved;
    this.ownsHostRoot = !preExisting && resolved.children.length === 0;

    this.lastSolveResult = solveMoraCircuitFromSpec(CIRCUIT_SPEC, []);

    this.backdropEl = document.createElement('div');
    this.backdropEl.className = 'ag-altar-backdrop';
    this.backdropEl.setAttribute('role', 'dialog');
    this.backdropEl.setAttribute('aria-modal', 'true');
    this.backdropEl.setAttribute('aria-label', '접지 제단');

    this.backdropEl.innerHTML = `
      <div class="ag-frame ag-altar-modal">
        <header class="ag-altar-header">
          <div class="ag-weapon-row">
            <img class="ag-ui-icon" src="${resolveAssetUrl('assets/ui/icon_altar.png')}" alt="제단" />
            <div class="ag-altar-title-group">
              <div class="ag-altar-title" data-el="title">접지 제단</div>
              <div class="ag-altar-subtitle" data-el="subtitle"></div>
            </div>
          </div>
          <button type="button" class="ag-btn" data-el="close-btn" data-gp-key="altar-close">[Esc] 닫기</button>
        </header>

        <nav class="ag-tab-bar" role="tablist" aria-label="제단 메뉴">
          <button type="button" role="tab" class="ag-tab-btn" data-tab="rest">제단 휴식 · 출신</button>
          <button type="button" role="tab" class="ag-tab-btn" data-tab="levelup">잔재 성장</button>
          <button type="button" role="tab" class="ag-tab-btn" data-tab="equipment">무장 · 성술</button>
          <button type="button" role="tab" class="ag-tab-btn" data-tab="travel">제단 빠른 이동</button>
          <button type="button" role="tab" class="ag-tab-btn" data-tab="circuit">황동 성좌의 회로 기판</button>
          <button type="button" role="tab" class="ag-tab-btn" data-tab="codex">7대 세력 · 기록</button>
        </nav>

        <div class="ag-altar-body" data-el="body"></div>
      </div>
    `;

    this.hostRoot.appendChild(this.backdropEl);

    this.titleEl = this.q<HTMLDivElement>('title');
    this.subtitleEl = this.q<HTMLDivElement>('subtitle');
    this.bodyEl = this.q<HTMLDivElement>('body');
    this.closeBtnEl = this.q<HTMLButtonElement>('close-btn');

    this.tabButtons = new Map<AltarTabId, HTMLButtonElement>();
    for (const tabId of TAB_ORDER) {
      const btn = this.backdropEl.querySelector<HTMLButtonElement>(`[data-tab="${tabId}"]`);
      if (!btn) throw new Error(`AltarModal missing tab button: ${tabId}`);
      btn.addEventListener('click', () => {
        this.switchTab(tabId);
      });
      this.tabButtons.set(tabId, btn);
    }

    this.closeBtnEl.addEventListener('click', () => {
      this.close();
    });

    this.backdropEl.addEventListener('click', (ev) => {
      if (ev.target === this.backdropEl) {
        this.close();
      }
    });

    this.boundKeyDown = (ev: KeyboardEvent): void => {
      if (this.destroyed || !this.openFlag) return;
      if (performance.now() - this.openedAtMs < 100) return;

      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        this.close();
        return;
      }

      if (ev.key === 'Tab') {
        ev.preventDefault();
        ev.stopPropagation();
        const curIdx = TAB_ORDER.indexOf(this.activeTab);
        const dir = ev.shiftKey ? -1 : 1;
        const nextIdx = (curIdx + dir + TAB_ORDER.length) % TAB_ORDER.length;
        this.switchTab(TAB_ORDER[nextIdx]!);
        return;
      }

      if (this.activeTab === 'circuit') {
        this.handleCircuitKeyDown(ev);
      }
    };

    window.addEventListener('keydown', this.boundKeyDown, true);

    this.gamepadNav = new GamepadUiNav({
      rootEl: this.backdropEl,
      isActive: () => !this.destroyed && this.openFlag,
      getFocusables: () => {
        const bodyControls = Array.from(
          this.bodyEl.querySelectorAll<HTMLElement>('button:not(:disabled)'),
        );
        return [...bodyControls, this.closeBtnEl];
      },
      onTabPrev: () => {
        const curIdx = TAB_ORDER.indexOf(this.activeTab);
        const nextIdx = (curIdx - 1 + TAB_ORDER.length) % TAB_ORDER.length;
        this.gamepadNav.resetFocus(true);
        this.switchTab(TAB_ORDER[nextIdx]!);
        return true;
      },
      onTabNext: () => {
        const curIdx = TAB_ORDER.indexOf(this.activeTab);
        const nextIdx = (curIdx + 1) % TAB_ORDER.length;
        this.gamepadNav.resetFocus(true);
        this.switchTab(TAB_ORDER[nextIdx]!);
        return true;
      },
      onAltX: () => {
        if (this.activeTab === 'circuit') {
          this.removeAtCursor();
          return true;
        }
        return false;
      },
      onBack: () => {
        this.close();
        return true;
      },
      onStart: () => {
        this.close();
        return true;
      },
      onFocusChanged: (el) => {
        if (!el) return;
        if (this.activeTab === 'circuit' && el.dataset.col !== undefined && el.dataset.row !== undefined) {
          this.cursorCol = Number(el.dataset.col);
          this.cursorRow = Number(el.dataset.row);
          this.bodyEl.querySelectorAll('.ag-circuit-cell').forEach((cell) => {
            const c = cell as HTMLElement;
            c.classList.toggle(
              'is-cursor',
              Number(c.dataset.col) === this.cursorCol && Number(c.dataset.row) === this.cursorRow,
            );
          });
        } else if (this.activeTab === 'levelup' && el.dataset.attr) {
          const attr = el.dataset.attr as LevelAttribute;
          if (this.previewHoverAttr !== attr) {
            this.previewHoverAttr = attr;
            this.renderLevelUpTab();
          }
        }
      },
      onHoverAudio: () => this.emitUiHover(),
      onConfirmAudio: () => this.emitUiConfirm(),
    });
  }

  private emitUiHover(): void {
    (this.context?.onUiHover ?? this.options.onUiHover)?.();
  }

  private emitUiConfirm(): void {
    (this.context?.onUiConfirm ?? this.options.onUiConfirm)?.();
  }

  private q<T extends HTMLElement>(name: string): T {
    const el = this.backdropEl.querySelector<T>(`[data-el="${name}"]`);
    if (!el) throw new Error(`AltarModal missing DOM element: ${name}`);
    return el;
  }

  public isOpen(): boolean {
    return this.openFlag;
  }

  public open(mode: AltarModalMode, context: AltarModalContext): void {
    if (this.destroyed) return;

    this.mode = mode;
    this.context = context;
    this.openFlag = true;
    this.currentClassId = context.currentClassId;
    const cls = CLASSES.find((c) => c.id === context.currentClassId) ?? CLASSES[0]!;
    this.playerStats = context.playerStats ?? createInitialLevelStats();
    this.residueCount = Math.max(0, Math.floor(context.residueCount ?? 0));
    this.equippedWeaponId = context.equippedWeaponId ?? cls.startingWeaponId;
    this.equippedRiteId = context.equippedRiteId ?? cls.startingRiteId;
    this.previewHoverAttr = null;
    this.activeTab = context.initialTab ?? 'rest';
    this.codexInspectTier = context.storyState.astrolabeTier;
    this.restConfirmation = '';
    this.circuitStatusMsg = '';
    this.activeTool = { kind: 'wire' };
    this.cursorCol = 1;
    this.cursorRow = 1;
    this.openedAtMs = performance.now();

    this.relicPlacements = (context.initialRelicPlacements ?? []).map((p) => ({
      componentId: p.componentId,
      col: p.col,
      row: p.row,
    }));
    this.wires = (context.initialWires ?? []).map((w) => ({ col: w.col, row: w.row }));
    this.recomputeCircuit(false);

    if (this.ownsHostRoot) {
      this.hostRoot.classList.remove('theme-tier-0', 'theme-tier-1', 'theme-tier-2', 'theme-tier-3');
      this.hostRoot.classList.add(`theme-tier-${context.storyState.astrolabeTier}`);
    }

    const roomLabel = context.roomDisplayNameKo ?? ROOM_NAME_MAP.get(context.roomId) ?? context.roomId;
    const isHub = mode === 'grounding' && context.roomId === 'H01_BELLWETHER_HUB';
    const isTouch =
      context.activeDevice === 'touch' ||
      (context.activeDevice === undefined && this.hostRoot.classList.contains('is-touch-device'));

    this.titleEl.textContent = mode === 'relay' ? '비상 릴레이 앵커' : '접지 제단';
    this.subtitleEl.textContent = isTouch
      ? `${roomLabel} · 상단 탭을 눌러 메뉴 전환`
      : `${roomLabel} · [Tab] 탭 전환 · [Esc] 닫기`;
    this.closeBtnEl.textContent = isTouch ? '닫기' : '[Esc] 닫기';

    const restBtn = this.tabButtons.get('rest')!;
    restBtn.textContent = isHub ? '제단 휴식 · 출신 전환' : '제단 휴식';

    this.backdropEl.classList.add('is-open');
    this.gamepadNav.resetFocus();
    this.gamepadNav.snapshotButtons();
    this.render();
  }

  public close(): void {
    if (!this.openFlag) return;
    const onClose = this.context?.onClose;
    this.openFlag = false;
    this.gamepadNav.clearHighlight();
    this.backdropEl.classList.remove('is-open');
    this.context = null;
    onClose?.();
  }

  public switchTab(tabId: AltarTabId): void {
    if (!this.openFlag) return;
    this.emitUiHover();
    this.activeTab = tabId;
    this.render();
  }

  private render(): void {
    if (!this.context) return;

    for (const [id, btn] of this.tabButtons.entries()) {
      const active = id === this.activeTab;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    }

    this.bodyEl.innerHTML = '';
    if (this.activeTab === 'rest') {
      this.renderRestTab();
    } else if (this.activeTab === 'levelup') {
      this.renderLevelUpTab();
    } else if (this.activeTab === 'equipment') {
      this.renderEquipmentTab();
    } else if (this.activeTab === 'travel') {
      this.renderTravelTab();
    } else if (this.activeTab === 'circuit') {
      this.renderCircuitTab();
    } else {
      this.renderCodexTab();
    }
    this.gamepadNav.syncFocus(false);
  }

  /* ------------------------------------------------------------------------
   * Tab 1: Rest & Class Switching (Hub H01_BELLWETHER_HUB only)
   * ------------------------------------------------------------------------ */

  private renderRestTab(): void {
    const ctx = this.context;
    if (!ctx) return;

    const tier = ctx.storyState.astrolabeTier;
    const canSwitchClass = this.mode === 'grounding' && ctx.roomId === 'H01_BELLWETHER_HUB';

    const banner = document.createElement('div');
    banner.className = 'ag-rest-banner';

    const copy = document.createElement('div');
    copy.className = 'ag-rest-copy';

    const heading = document.createElement('div');
    heading.className = 'ag-rest-heading';
    heading.textContent = this.mode === 'relay' ? '비상 앵커에서 숨을 고른다' : '접지 제단에서 휴식한다';

    const desc = document.createElement('div');
    desc.className = 'ag-rest-desc';
    desc.textContent =
      this.restConfirmation ||
      (this.mode === 'relay'
        ? '생명력과 기력, 치유 성유를 모두 회복하고 축적된 공명을 가라앉히며 이곳을 부활 지점으로 삼습니다.'
        : '생명력과 기력, 치유 성유를 모두 회복하고 공명 과열을 가라앉히며 구역의 적을 재소집합니다.');

    copy.append(heading, desc);

    const restBtn = document.createElement('button');
    restBtn.type = 'button';
    restBtn.className = 'ag-btn is-primary';
    restBtn.dataset.gpKey = 'rest-btn';
    restBtn.textContent = this.mode === 'relay' ? '숨 고르기 · 회복' : '제단 휴식 · 회복';
    restBtn.addEventListener('click', () => {
      this.emitUiConfirm();
      ctx.onRest();
      this.restConfirmation = '생명력·기력·성유가 완전히 회복되었고, 몸에 맺힌 공명이 잠잠해졌습니다.';
      this.renderRestTab();
    });

    banner.append(copy, restBtn);
    this.bodyEl.appendChild(banner);

    if (!canSwitchClass) {
      const notice = document.createElement('div');
      notice.className = 'ag-relay-notice';
      notice.textContent =
        this.mode === 'relay'
          ? '비상 릴레이 앵커는 최전선 거점입니다. 휴식·잔재 성장·무장 교체 및 성좌의 회로 점검이 가능하며, 출신 전환은 종루 마을(H01) 접지 제단에서 진행할 수 있습니다.'
          : '외곽 접지 제단입니다. 출신 전환은 종루 마을(H01) 허브 제단에서만 가능합니다. 상단 탭에서 잔재 성장, 무장 교체, 빠른 이동, 회로 기판을 이용할 수 있습니다.';
      this.bodyEl.appendChild(notice);
      this.gamepadNav.syncFocus(false);
      return;
    }

    const sectionTitle = document.createElement('h3');
    sectionTitle.className = 'ag-section-label';
    sectionTitle.textContent = '종루 마을 전직 제단 — 6대 출신 선택';
    this.bodyEl.appendChild(sectionTitle);

    const grid = document.createElement('div');
    grid.className = 'ag-class-grid';

    for (const cls of CLASSES) {
      const weapon = WEAPON_MAP.get(cls.startingWeaponId);
      const rite = RITE_MAP.get(cls.startingRiteId);
      const isCurrent = cls.id === this.currentClassId;

      const card = document.createElement('button');
      card.type = 'button';
      card.className = `ag-class-card${isCurrent ? ' is-current' : ''}`;
      card.dataset.gpKey = `class:${cls.id}`;

      const weaponName = weapon ? (tier >= 2 ? weapon.techName : weapon.mythName) : cls.startingWeaponId;
      const riteName = rite ? (tier >= 2 ? rite.techName : rite.mythName) : cls.startingRiteId;
      const resLabel = tier >= 2 ? '간섭' : '공명';
      const radPct = Math.round(cls.radiationResist * 100);

      card.innerHTML = `
        <div class="ag-class-card-head">
          <span class="ag-class-card-name">${cls.nameKo}</span>
          <span class="ag-class-card-tag">${isCurrent ? '선택됨' : cls.nameEn}</span>
        </div>
        <div class="ag-class-card-gear">${weaponName} · ${riteName}</div>
        <div class="ag-class-stats-row">
          <span class="ag-stat-chip">HP ${cls.baseHp}</span>
          <span class="ag-stat-chip">기력 ${cls.baseStamina}</span>
          <span class="ag-stat-chip">${resLabel} ${cls.baseMaxInterference}</span>
          <span class="ag-stat-chip">오염저항 ${radPct}%</span>
        </div>
        <div class="ag-class-card-desc">${cls.summary}</div>
      `;

      card.addEventListener('click', () => {
        if (this.currentClassId === cls.id) return;
        this.emitUiConfirm();
        this.currentClassId = cls.id;
        this.equippedWeaponId = cls.startingWeaponId;
        this.equippedRiteId = cls.startingRiteId;
        ctx.onSelectClass?.(cls.id);
        this.restConfirmation = `${withEuro(cls.nameKo)} 출신과 무장을 전환했습니다.`;
        this.renderRestTab();
      });

      grid.appendChild(card);
    }

    this.bodyEl.appendChild(grid);
    this.gamepadNav.syncFocus(false);
  }

  /* ------------------------------------------------------------------------
   * Tab 2: Remnant Level-Up (Live Stat Preview)
   * ------------------------------------------------------------------------ */

  private renderLevelUpTab(): void {
    const ctx = this.context;
    if (!ctx) return;

    this.bodyEl.innerHTML = '';
    const tier = ctx.storyState.astrolabeTier;
    const cls = CLASSES.find((c) => c.id === this.currentClassId) ?? CLASSES[0]!;
    const classBase = {
      baseHp: cls.baseHp,
      baseStamina: cls.baseStamina,
      baseMaxInterference: cls.baseMaxInterference,
    };

    const currentDerived = computeDerivedStats(classBase, this.playerStats);
    const nextCost = getNextLevelCost(this.playerStats.level);

    const previewAttr = this.previewHoverAttr;
    const previewStats: PlayerLevelStats | null = previewAttr
      ? {
          ...this.playerStats,
          [previewAttr]: this.playerStats[previewAttr] + 1,
          level: this.playerStats.level + 1,
        }
      : null;
    const previewDerived = previewStats ? computeDerivedStats(classBase, previewStats) : null;

    const headerBanner = document.createElement('div');
    headerBanner.className = 'ag-rest-banner';
    headerBanner.innerHTML = `
      <div class="ag-rest-copy">
        <div class="ag-rest-heading">잔재 연성 — 순례자 레벨 ${this.playerStats.level}</div>
        <div class="ag-rest-desc">모은 잔재를 제단에 바쳐 육체와 공명의 한계를 끌어올립니다. 다음 강화 필요 잔재: <strong>${nextCost}</strong></div>
      </div>
      <div class="ag-weapon-row">
        <img class="ag-ui-icon" src="${resolveAssetUrl('assets/ui/icon_remnant.png')}" alt="잔재" />
        <span class="ag-wire-counter">보유 잔재 ${this.residueCount}</span>
      </div>
    `;
    this.bodyEl.appendChild(headerBanner);

    const layout = document.createElement('div');
    layout.className = 'ag-levelup-layout';

    const attrsCol = document.createElement('div');
    attrsCol.className = 'ag-levelup-attrs';

    for (const attr of ALL_LEVEL_ATTRIBUTES) {
      const check = canLevelUp(this.playerStats, attr, this.residueCount);
      const meta = ATTR_META[attr];

      const row = document.createElement('div');
      row.className = 'ag-attr-row';
      row.dataset.attr = attr;

      const info = document.createElement('div');
      info.className = 'ag-attr-info';
      const nameEl = document.createElement('div');
      nameEl.className = 'ag-attr-name';
      nameEl.textContent = meta.labelKo;
      const descEl = document.createElement('div');
      descEl.className = 'ag-attr-desc';
      descEl.textContent = meta.descKo;
      info.append(nameEl, descEl);

      const actions = document.createElement('div');
      actions.className = 'ag-attr-actions';

      const valEl = document.createElement('span');
      valEl.className = 'ag-attr-val';
      valEl.textContent = String(this.playerStats[attr]);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ag-btn is-primary';
      btn.dataset.gpKey = `attr:${attr}`;
      btn.dataset.attr = attr;
      btn.disabled = !check.canUpgrade;
      btn.textContent =
        check.reason === 'max_attribute_reached'
          ? '최대치'
          : check.canUpgrade
            ? `강화 (-${check.cost})`
            : `잔재 부족 (${check.cost})`;

      btn.addEventListener('mouseenter', () => {
        if (this.previewHoverAttr !== attr) {
          this.previewHoverAttr = attr;
          this.renderLevelUpTab();
        }
      });
      btn.addEventListener('focus', () => {
        if (this.previewHoverAttr !== attr) {
          this.previewHoverAttr = attr;
          this.renderLevelUpTab();
        }
      });
      btn.addEventListener('click', () => {
        if (!check.canUpgrade) return;
        const result = ctx.onLevelUp?.(attr);
        if (result) {
          this.playerStats = result.stats;
          this.residueCount = result.residueCount;
        } else {
          const applied = applyLevelUp(this.playerStats, attr, this.residueCount);
          if (applied.ok) {
            this.playerStats = applied.nextStats;
            this.residueCount = applied.nextResidue;
          }
        }
        this.renderLevelUpTab();
      });

      actions.append(valEl, btn);
      row.append(info, actions);
      attrsCol.appendChild(row);
    }

    const previewCard = document.createElement('aside');
    previewCard.className = 'ag-stats-summary-card';

    const formatPreviewLine = (
      label: string,
      curText: string,
      nextText: string | null,
      changed: boolean,
    ): string =>
      `<div class="ag-stat-line"><span class="ag-stat-line-k">${label}</span><span class="ag-stat-line-v">${curText}${
        changed && nextText ? `<span class="ag-stat-preview">→ ${nextText}</span>` : ''
      }</span></div>`;

    previewCard.innerHTML = [
      `<div class="ag-section-label">능력치 미리보기</div>`,
      formatPreviewLine(
        '순례자 레벨',
        `Lv.${this.playerStats.level}`,
        previewStats ? `Lv.${previewStats.level}` : null,
        Boolean(previewStats),
      ),
      formatPreviewLine(
        '최대 생명력',
        String(currentDerived.maxHp),
        previewDerived ? String(previewDerived.maxHp) : null,
        Boolean(previewDerived && previewDerived.maxHp !== currentDerived.maxHp),
      ),
      formatPreviewLine(
        '최대 기력',
        String(currentDerived.maxStamina),
        previewDerived ? String(previewDerived.maxStamina) : null,
        Boolean(previewDerived && previewDerived.maxStamina !== currentDerived.maxStamina),
      ),
      formatPreviewLine(
        '물리 공격 배율',
        `×${currentDerived.mightMultiplier.toFixed(2)}`,
        previewDerived ? `×${previewDerived.mightMultiplier.toFixed(2)}` : null,
        Boolean(previewDerived && previewDerived.mightMultiplier !== currentDerived.mightMultiplier),
      ),
      formatPreviewLine(
        tier >= 2 ? '최대 공명 간섭' : '최대 신앙 공명',
        String(currentDerived.maxInterference),
        previewDerived ? String(previewDerived.maxInterference) : null,
        Boolean(previewDerived && previewDerived.maxInterference !== currentDerived.maxInterference),
      ),
      formatPreviewLine(
        '성술 위력 배율',
        `×${currentDerived.ritePowerMultiplier.toFixed(2)}`,
        previewDerived ? `×${previewDerived.ritePowerMultiplier.toFixed(2)}` : null,
        Boolean(previewDerived && previewDerived.ritePowerMultiplier !== currentDerived.ritePowerMultiplier),
      ),
    ].join('');

    layout.append(attrsCol, previewCard);
    this.bodyEl.appendChild(layout);
    this.gamepadNav.syncFocus(false);
  }

  /* ------------------------------------------------------------------------
   * Tab 3: Equipment & Rite Swap
   * ------------------------------------------------------------------------ */

  private renderEquipmentTab(): void {
    const ctx = this.context;
    if (!ctx) return;

    this.bodyEl.innerHTML = '';
    const tier = ctx.storyState.astrolabeTier;
    const unlockedWeaponsSet = new Set(ctx.unlockedWeapons ?? [this.equippedWeaponId]);
    unlockedWeaponsSet.add(this.equippedWeaponId);
    const unlockedRitesSet = new Set(ctx.unlockedRites ?? [this.equippedRiteId]);
    unlockedRitesSet.add(this.equippedRiteId);

    const wTitle = document.createElement('h3');
    wTitle.className = 'ag-section-label';
    wTitle.textContent = '무기 교체';
    this.bodyEl.appendChild(wTitle);

    const wGrid = document.createElement('div');
    wGrid.className = 'ag-equip-grid';

    for (const weapon of WEAPONS) {
      const owned = unlockedWeaponsSet.has(weapon.id);
      const isEquipped = weapon.id === this.equippedWeaponId;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `ag-equip-card${isEquipped ? ' is-equipped' : ''}`;
      card.dataset.gpKey = `weapon:${weapon.id}`;
      card.disabled = !owned;

      const icon = document.createElement('img');
      icon.className = 'ag-equip-icon';
      icon.src = resolveWeaponIconUrl(weapon.id);
      icon.alt = weapon.mythName;
      icon.addEventListener('error', () => {
        if (!icon.src.endsWith('wayfarer_longsword.png')) {
          icon.src = resolveAssetUrl('assets/sprites/weapons/wayfarer_longsword.png');
        }
      });

      const meta = document.createElement('div');
      meta.className = 'ag-equip-meta';
      const head = document.createElement('div');
      head.className = 'ag-equip-head';
      const nameEl = document.createElement('span');
      nameEl.className = 'ag-equip-name';
      nameEl.textContent = tier >= 2 ? weapon.techName : weapon.mythName;
      const badge = document.createElement('span');
      badge.className = 'ag-equip-badge';
      badge.textContent = isEquipped
        ? '장착 중'
        : owned
          ? '교체 가능'
          : `미해금 · ${shortRoomLabel(weapon.unlockRoomId)}`;
      head.append(nameEl, badge);

      const statsEl = document.createElement('div');
      statsEl.className = 'ag-equip-stats';
      statsEl.textContent = `약공 ${weapon.lightAttack.damage} · 강공 ${weapon.heavyAttack.damage} · 체간 ${weapon.lightAttack.postureDamage} · 사거리 ${weapon.reachPx}px`;

      meta.append(head, statsEl);
      card.append(icon, meta);
      card.addEventListener('click', () => {
        if (!owned || this.equippedWeaponId === weapon.id) return;
        this.equippedWeaponId = weapon.id;
        ctx.onEquipWeapon?.(weapon.id);
        this.renderEquipmentTab();
      });
      wGrid.appendChild(card);
    }
    this.bodyEl.appendChild(wGrid);

    const rTitle = document.createElement('h3');
    rTitle.className = 'ag-section-label';
    rTitle.style.marginTop = '14px';
    rTitle.textContent = '성술 및 비술 교체';
    this.bodyEl.appendChild(rTitle);

    const rGrid = document.createElement('div');
    rGrid.className = 'ag-equip-grid';

    for (const rite of RITES) {
      const owned = unlockedRitesSet.has(rite.id);
      const isEquipped = rite.id === this.equippedRiteId;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `ag-equip-card${isEquipped ? ' is-equipped' : ''}`;
      card.dataset.gpKey = `rite:${rite.id}`;
      card.disabled = !owned;

      const icon = document.createElement('img');
      icon.className = 'ag-equip-icon';
      icon.src = resolveAssetUrl(`assets/ui/rites/${rite.id}.png`);
      icon.alt = rite.mythName;
      icon.addEventListener('error', () => {
        if (!icon.dataset.fallbackApplied) {
          icon.dataset.fallbackApplied = '1';
          icon.src = resolveAssetUrl('assets/ui/icon_altar.png');
        }
      });

      const meta = document.createElement('div');
      meta.className = 'ag-equip-meta';
      const head = document.createElement('div');
      head.className = 'ag-equip-head';
      const nameEl = document.createElement('span');
      nameEl.className = 'ag-equip-name';
      nameEl.textContent = tier >= 2 ? rite.techName : rite.mythName;
      const badge = document.createElement('span');
      badge.className = 'ag-equip-badge';
      badge.textContent = isEquipped
        ? '장착 중'
        : owned
          ? '교체 가능'
          : `미해금 · ${shortRoomLabel(rite.unlockRoomId)}`;
      head.append(nameEl, badge);

      const statsEl = document.createElement('div');
      statsEl.className = 'ag-equip-stats';
      statsEl.textContent = `${tier >= 2 ? '간섭' : '공명'} ${rite.interferenceCost} · 재사용 ${(rite.cooldownFrames / 60).toFixed(1)}s`;

      const descEl = document.createElement('div');
      descEl.className = 'ag-equip-desc';
      descEl.textContent = tier >= 2 ? rite.tier2DescKo : rite.tier0DescKo;

      meta.append(head, statsEl, descEl);
      card.append(icon, meta);
      card.addEventListener('click', () => {
        if (!owned || this.equippedRiteId === rite.id) return;
        this.equippedRiteId = rite.id;
        ctx.onEquipRite?.(rite.id);
        this.renderEquipmentTab();
      });
      rGrid.appendChild(card);
    }
    this.bodyEl.appendChild(rGrid);
    this.gamepadNav.syncFocus(false);
  }

  /* ------------------------------------------------------------------------
   * Tab 4: Fast Travel to Discovered Altars
   * ------------------------------------------------------------------------ */

  private renderTravelTab(): void {
    const ctx = this.context;
    if (!ctx) return;

    this.bodyEl.innerHTML = '';
    const discoveredSet = new Set([
      ...(ctx.discoveredRooms ?? []),
      ...ctx.storyState.discoveredRooms,
      ctx.roomId,
    ]);
    const altarRooms = ROOMS.filter((r) => r.hasGroundingStation);

    const heading = document.createElement('h3');
    heading.className = 'ag-section-label';
    heading.textContent = ctx.inBossFight
      ? '보스전 중에는 제단 간 빠른 이동을 사용할 수 없습니다'
      : '발견한 접지 제단 목록 — 빠른 이동';
    this.bodyEl.appendChild(heading);

    const grid = document.createElement('div');
    grid.className = 'ag-travel-grid';

    for (const room of altarRooms) {
      const discovered = discoveredSet.has(room.id);
      const isCurrent = room.id === ctx.roomId;
      const canTravel = discovered && !isCurrent && !ctx.inBossFight && Boolean(ctx.onFastTravel);

      const card = document.createElement('div');
      card.className = `ag-travel-card${isCurrent ? ' is-current' : ''}`;

      const info = document.createElement('div');
      info.className = 'ag-rest-copy';
      const title = document.createElement('div');
      title.className = 'ag-rest-heading';
      title.textContent = discovered ? room.displayNameKo : '미발견 접지 제단';
      const sub = document.createElement('div');
      sub.className = 'ag-rest-desc';
      sub.textContent = `${ZONE_LABEL_KO[room.zone] ?? room.zone} · 고도 ${
        room.elevation >= 0 ? `+${room.elevation}` : room.elevation
      }`;
      info.append(title, sub);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `ag-btn${canTravel ? ' is-primary' : ''}`;
      btn.dataset.gpKey = `travel:${room.id}`;
      btn.disabled = !canTravel;
      btn.textContent = isCurrent ? '현재 위치' : discovered ? '빠른 이동' : '잠김';
      btn.addEventListener('click', () => {
        if (!canTravel) return;
        this.emitUiConfirm();
        const targetRoomId = room.id;
        this.close();
        ctx.onFastTravel?.(targetRoomId);
      });

      card.append(info, btn);
      grid.appendChild(card);
    }

    this.bodyEl.appendChild(grid);
    this.gamepadNav.syncFocus(false);
  }

  /* ------------------------------------------------------------------------
   * Tab 5: 4x4 Interactive Brass Astrolabe Circuit Board
   * ------------------------------------------------------------------------ */

  private toCircuitPlacements(): CircuitPlacement[] {
    const list: CircuitPlacement[] = [];
    for (const p of this.relicPlacements) {
      list.push({
        col: p.col,
        row: p.row,
        kind: 'component',
        componentId: p.componentId,
      });
    }
    for (const w of this.wires) {
      list.push({
        col: w.col,
        row: w.row,
        kind: 'wire',
      });
    }
    return list;
  }

  private recomputeCircuit(notifyCallback: boolean): void {
    this.lastSolveResult = solveMoraCircuitFromSpec(CIRCUIT_SPEC, this.toCircuitPlacements());
    if (notifyCallback && this.context?.onCircuitChange) {
      this.context.onCircuitChange(
        this.relicPlacements.map((p) => ({ ...p })),
        this.wires.map((w) => ({ ...w })),
        { ...this.lastSolveResult.aggregatedEffects },
        this.lastSolveResult,
      );
    }
  }

  private getFixedNodeAt(col: number, row: number): 'power_core' | OutputNodeId | null {
    const fn = CIRCUIT_SPEC.fixedNodes;
    if (fn.power_core.col === col && fn.power_core.row === row) return 'power_core';
    if (fn.output_melee.col === col && fn.output_melee.row === row) return 'output_melee';
    if (fn.output_signal.col === col && fn.output_signal.row === row) return 'output_signal';
    if (fn.output_mobility.col === col && fn.output_mobility.row === row) return 'output_mobility';
    return null;
  }

  private getRelicOccupying(col: number, row: number): RelicBoardPlacement | null {
    for (const p of this.relicPlacements) {
      const def = COMPONENT_MAP.get(p.componentId);
      if (!def) continue;
      const [w, h] = def.size;
      if (col >= p.col && col < p.col + w && row >= p.row && row < p.row + h) {
        return p;
      }
    }
    return null;
  }

  private hasWireAt(col: number, row: number): boolean {
    return this.wires.some((w) => w.col === col && w.row === row);
  }

  private handleCellAction(col: number, row: number): void {
    this.cursorCol = col;
    this.cursorRow = row;

    const fixed = this.getFixedNodeAt(col, row);
    if (fixed) {
      this.circuitStatusMsg = '고정 단자 칸에는 도선이나 부품을 덮어쓸 수 없습니다.';
      this.renderCircuitTab();
      return;
    }

    if (this.activeTool.kind === 'wire') {
      const existingRelic = this.getRelicOccupying(col, row);
      if (existingRelic) {
        this.relicPlacements = this.relicPlacements.filter(
          (p) => p.componentId !== existingRelic.componentId,
        );
        const def = COMPONENT_MAP.get(existingRelic.componentId);
        const name = def ? (this.getTier() >= 2 ? def.techName : def.mythName) : existingRelic.componentId;
        this.circuitStatusMsg = `${name} 배치를 해제했습니다.`;
        this.recomputeCircuit(true);
        this.renderCircuitTab();
        return;
      }

      if (this.hasWireAt(col, row)) {
        this.wires = this.wires.filter((w) => !(w.col === col && w.row === row));
        this.circuitStatusMsg = `(${col},${row}) 구리 도선을 회수했습니다.`;
      } else {
        if (this.wires.length >= CIRCUIT_SPEC.wireBudgetInitial) {
          this.circuitStatusMsg = `구리 도선 한도(${CIRCUIT_SPEC.wireBudgetInitial}/${CIRCUIT_SPEC.wireBudgetInitial})에 도달했습니다. 기존 도선을 클릭해 회수하세요.`;
          this.renderCircuitTab();
          return;
        }
        this.wires = [...this.wires, { col, row }];
        this.circuitStatusMsg = `(${col},${row})에 구리 도선을 연결했습니다.`;
      }

      this.recomputeCircuit(true);
      this.renderCircuitTab();
      return;
    }

    const compId = this.activeTool.componentId;
    const def = COMPONENT_MAP.get(compId);
    if (!def) return;

    const [w, h] = def.size;
    if (col + w > CIRCUIT_SPEC.gridSize.cols || row + h > CIRCUIT_SPEC.gridSize.rows) {
      this.circuitStatusMsg = `크기 ${w}×${h} 부품이 (${col},${row}) 위치에서 기판 밖으로 벗어납니다.`;
      this.renderCircuitTab();
      return;
    }

    const footprintKeys = new Set<string>();
    for (let dc = 0; dc < w; dc++) {
      for (let dr = 0; dr < h; dr++) {
        const tc = col + dc;
        const tr = row + dr;
        if (this.getFixedNodeAt(tc, tr)) {
          this.circuitStatusMsg = '고정 핵심 또는 출력 단자와 겹치는 위치에는 배치할 수 없습니다.';
          this.renderCircuitTab();
          return;
        }
        const occupant = this.getRelicOccupying(tc, tr);
        if (occupant && occupant.componentId !== compId) {
          this.circuitStatusMsg = '다른 부품과 겹치는 위치에는 배치할 수 없습니다.';
          this.renderCircuitTab();
          return;
        }
        footprintKeys.add(coordKey(tc, tr));
      }
    }

    this.wires = this.wires.filter((wire) => !footprintKeys.has(coordKey(wire.col, wire.row)));
    this.relicPlacements = [
      ...this.relicPlacements.filter((p) => p.componentId !== compId),
      { componentId: compId, col, row },
    ];

    const name = this.getTier() >= 2 ? def.techName : def.mythName;
    this.circuitStatusMsg = `${withObject(name)} (${col},${row})에 장착했습니다. 핵심에서 출력 단자까지 도선을 이어 활성화하세요.`;
    this.activeTool = { kind: 'wire' };
    this.recomputeCircuit(true);
    this.renderCircuitTab();
  }

  private removeAtCursor(): void {
    const col = this.cursorCol;
    const row = this.cursorRow;
    const existingRelic = this.getRelicOccupying(col, row);
    if (existingRelic) {
      this.relicPlacements = this.relicPlacements.filter(
        (p) => p.componentId !== existingRelic.componentId,
      );
      this.circuitStatusMsg = `(${col},${row}) 부품을 회수했습니다.`;
      this.recomputeCircuit(true);
      this.renderCircuitTab();
      return;
    }
    if (this.hasWireAt(col, row)) {
      this.wires = this.wires.filter((w) => !(w.col === col && w.row === row));
      this.circuitStatusMsg = `(${col},${row}) 도선을 회수했습니다.`;
      this.recomputeCircuit(true);
      this.renderCircuitTab();
    }
  }

  private handleCircuitKeyDown(ev: KeyboardEvent): void {
    if (ev.key === 'ArrowLeft' || ev.key === 'a' || ev.key === 'A') {
      ev.preventDefault();
      ev.stopPropagation();
      this.cursorCol = (this.cursorCol + CIRCUIT_SPEC.gridSize.cols - 1) % CIRCUIT_SPEC.gridSize.cols;
      this.renderCircuitTab();
    } else if (ev.key === 'ArrowRight' || ev.key === 'd' || ev.key === 'D') {
      ev.preventDefault();
      ev.stopPropagation();
      this.cursorCol = (this.cursorCol + 1) % CIRCUIT_SPEC.gridSize.cols;
      this.renderCircuitTab();
    } else if (ev.key === 'ArrowUp' || ev.key === 'w' || ev.key === 'W') {
      ev.preventDefault();
      ev.stopPropagation();
      this.cursorRow = (this.cursorRow + CIRCUIT_SPEC.gridSize.rows - 1) % CIRCUIT_SPEC.gridSize.rows;
      this.renderCircuitTab();
    } else if (ev.key === 'ArrowDown' || ev.key === 's' || ev.key === 'S') {
      ev.preventDefault();
      ev.stopPropagation();
      this.cursorRow = (this.cursorRow + 1) % CIRCUIT_SPEC.gridSize.rows;
      this.renderCircuitTab();
    } else if (ev.key === ' ' || ev.key === 'Enter') {
      ev.preventDefault();
      ev.stopPropagation();
      this.handleCellAction(this.cursorCol, this.cursorRow);
    } else if (ev.key === 'Backspace' || ev.key === 'Delete' || ev.key === 'x' || ev.key === 'X') {
      ev.preventDefault();
      ev.stopPropagation();
      this.removeAtCursor();
    }
  }

  private getTier(): AstrolabeTier {
    return this.context?.storyState.astrolabeTier ?? 0;
  }

  private renderCircuitTab(): void {
    const ctx = this.context;
    if (!ctx) return;

    this.bodyEl.innerHTML = '';
    const tier = ctx.storyState.astrolabeTier;
    const collectedSet = new Set(ctx.collectedRelics);
    const poweredSet = new Set(this.lastSolveResult.poweredCells.map((c) => coordKey(c.col, c.row)));
    const connectedSet = new Set<OutputNodeId>(this.lastSolveResult.connectedOutputs);
    const activeCompSet = new Set<string>(this.lastSolveResult.activeComponentIds);

    const layout = document.createElement('div');
    layout.className = 'ag-circuit-layout';

    const boardPanel = document.createElement('div');
    boardPanel.className = 'ag-circuit-board-panel';

    const metaBar = document.createElement('div');
    metaBar.className = 'ag-circuit-meta-bar';
    metaBar.innerHTML = `
      <span>${tier >= 2 ? '성좌의 4×4 공명 회로' : '황동 성좌의 내부 기판 (4×4)'}</span>
      <span class="ag-wire-counter">구리 도선 ${this.lastSolveResult.wiresUsed} / ${CIRCUIT_SPEC.wireBudgetInitial}</span>
    `;
    boardPanel.appendChild(metaBar);

    const gridEl = document.createElement('div');
    gridEl.className = 'ag-circuit-grid';
    gridEl.setAttribute('role', 'grid');
    gridEl.setAttribute('aria-label', '4x4 성좌의 회로 기판');

    for (let row = 0; row < CIRCUIT_SPEC.gridSize.rows; row++) {
      for (let col = 0; col < CIRCUIT_SPEC.gridSize.cols; col++) {
        const cellBtn = document.createElement('button');
        cellBtn.type = 'button';
        cellBtn.className = 'ag-circuit-cell';
        cellBtn.dataset.gpKey = `cell:${col},${row}`;
        cellBtn.dataset.col = String(col);
        cellBtn.dataset.row = String(row);

        const key = coordKey(col, row);
        const isPowered = poweredSet.has(key);
        const isCursor = col === this.cursorCol && row === this.cursorRow;
        if (isPowered) cellBtn.classList.add('is-powered');
        if (isCursor) cellBtn.classList.add('is-cursor');

        const fixed = this.getFixedNodeAt(col, row);
        const relic = this.getRelicOccupying(col, row);
        const hasWire = this.hasWireAt(col, row);

        let titleText = '';
        let subText = '';

        if (fixed === 'power_core') {
          cellBtn.classList.add('is-core');
          titleText = tier >= 2 ? '주 동력핵' : '동력핵';
          subText = '고정';
        } else if (fixed === 'output_melee') {
          cellBtn.classList.add('is-output');
          titleText = tier >= 2 ? '근접 출력' : '근접';
          subText = connectedSet.has('output_melee') ? '통전' : '대기';
        } else if (fixed === 'output_signal') {
          cellBtn.classList.add('is-output');
          titleText = tier >= 2 ? '신호 출력' : '공명';
          subText = connectedSet.has('output_signal') ? '통전' : '대기';
        } else if (fixed === 'output_mobility') {
          cellBtn.classList.add('is-output');
          titleText = tier >= 2 ? '기동 출력' : '기동';
          subText = connectedSet.has('output_mobility') ? '통전' : '대기';
        } else if (relic) {
          cellBtn.classList.add('is-relic');
          const def = COMPONENT_MAP.get(relic.componentId);
          const fullName = def ? (tier >= 2 ? def.techName : def.mythName) : relic.componentId;
          const shortName = fullName.split('(')[0]!.trim().slice(0, 7);
          const isOrigin = relic.col === col && relic.row === row;
          titleText = isOrigin ? shortName : '├ 연결부';
          subText = activeCompSet.has(relic.componentId) ? '활성' : '경로 미완';
        } else if (hasWire) {
          cellBtn.classList.add('is-wire');
          titleText = '╋';
          subText = isPowered ? '통전 도선' : '구리 도선';
        } else {
          titleText = '·';
          subText = '';
        }

        cellBtn.innerHTML = `
          <span class="ag-cell-coord">${col},${row}</span>
          <span class="ag-cell-title">${titleText}</span>
          <span class="ag-cell-sub">${subText}</span>
        `;

        cellBtn.addEventListener('click', () => {
          this.handleCellAction(col, row);
        });

        gridEl.appendChild(cellBtn);
      }
    }

    boardPanel.appendChild(gridEl);

    const isTouch =
      ctx.activeDevice === 'touch' ||
      (ctx.activeDevice === undefined && this.hostRoot.classList.contains('is-touch-device'));
    const statusLine = document.createElement('div');
    statusLine.className = 'ag-circuit-status';
    statusLine.textContent =
      this.circuitStatusMsg ||
      (isTouch
        ? '기판 칸을 눌러 도선을 연결하거나 우측 부품을 선택해 배치하세요. 다시 누르면 회수됩니다.'
        : '클릭 또는 방향키+Space로 도선을 연결하거나 우측 부품을 선택해 배치하세요. [X] 회수.');
    boardPanel.appendChild(statusLine);

    const sidePanel = document.createElement('div');
    sidePanel.className = 'ag-circuit-side';

    const toolRow = document.createElement('div');
    toolRow.className = 'ag-tool-row';

    const wireBtn = document.createElement('button');
    wireBtn.type = 'button';
    wireBtn.className = `ag-tool-btn${this.activeTool.kind === 'wire' ? ' is-active' : ''}`;
    wireBtn.dataset.gpKey = 'tool-wire';
    wireBtn.textContent = '구리 도선 배치/회수';
    wireBtn.addEventListener('click', () => {
      this.activeTool = { kind: 'wire' };
      this.circuitStatusMsg = '도선 모드: 빈 칸을 눌러 구리 도선을 배치하거나 기존 칸을 눌러 회수하세요.';
      this.renderCircuitTab();
    });

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'ag-tool-btn';
    clearBtn.dataset.gpKey = 'tool-clear';
    clearBtn.textContent = '기판 초기화';
    clearBtn.addEventListener('click', () => {
      this.wires = [];
      this.relicPlacements = [];
      this.activeTool = { kind: 'wire' };
      this.circuitStatusMsg = '모든 도선과 부품을 회수했습니다.';
      this.recomputeCircuit(true);
      this.renderCircuitTab();
    });

    toolRow.append(wireBtn, clearBtn);
    sidePanel.appendChild(toolRow);

    const visibleRelics = CIRCUIT_SPEC.components.filter(
      (c) => c.verticalSliceObtainable || collectedSet.has(c.id),
    );

    const relicHeader = document.createElement('h3');
    relicHeader.className = 'ag-section-label';
    relicHeader.textContent = '수집한 성좌의 부품 (클릭 후 기판 칸 선택)';
    sidePanel.appendChild(relicHeader);

    const relicList = document.createElement('div');
    relicList.className = 'ag-relic-list';

    for (const comp of visibleRelics) {
      const owned = collectedSet.has(comp.id);
      const placed = this.relicPlacements.find((p) => p.componentId === comp.id);
      const isActive = activeCompSet.has(comp.id);
      const isSelected =
        this.activeTool.kind === 'relic' && this.activeTool.componentId === comp.id;

      const itemBtn = document.createElement('button');
      itemBtn.type = 'button';
      itemBtn.disabled = !owned;
      itemBtn.dataset.gpKey = `relic:${comp.id}`;
      itemBtn.className = `ag-relic-item${isSelected ? ' is-selected' : ''}${isActive ? ' is-active-circuit' : ''}`;

      const name = tier >= 2 ? comp.techName : comp.mythName;
      const sizeStr = `${comp.size[0]}×${comp.size[1]}`;
      const targetStr = getTargetOutputLabel(comp.targetOutput, tier);
      const stateTag = !owned
        ? `미수집 (${ROOM_NAME_MAP.get(comp.dropRoomId) ?? comp.dropRoomId})`
        : isActive
          ? '활성화됨'
          : placed
            ? `배치됨 (${placed.col},${placed.row}) · 연결 필요`
            : '미배치';

      const effectSummary = Object.entries(comp.effects)
        .map(([k, v]) => formatEffectPill(k, v, tier))
        .join(' · ');

      itemBtn.innerHTML = `
        <div class="ag-relic-head">
          <span class="ag-relic-name">${name}</span>
          <span class="ag-relic-badges">
            <span>${sizeStr}</span>
            <span>${stateTag}</span>
          </span>
        </div>
        <div class="ag-relic-effects">${targetStr} — ${effectSummary}</div>
      `;

      itemBtn.addEventListener('click', () => {
        if (!owned) return;
        this.activeTool = { kind: 'relic', componentId: comp.id };
        this.circuitStatusMsg = isTouch
          ? `${name}(${sizeStr}) 선택됨 — 배치할 기판 칸을 누르세요.`
          : `${name}(${sizeStr}) 선택됨 — 배치할 기판 칸을 클릭하거나 Space를 누르세요.`;
        this.renderCircuitTab();
      });

      relicList.appendChild(itemBtn);
    }

    sidePanel.appendChild(relicList);

    const effectsBox = document.createElement('div');
    effectsBox.className = 'ag-effects-box';

    const effHeading = document.createElement('div');
    effHeading.className = 'ag-section-label';
    effHeading.style.marginBottom = '2px';
    effHeading.textContent = `활성 회로 효과 (통전 출력 ${this.lastSolveResult.connectedOutputs.length}/3)`;

    const effList = document.createElement('div');
    effList.className = 'ag-effects-list';

    const entries = Object.entries(this.lastSolveResult.aggregatedEffects);
    if (entries.length === 0) {
      const empty = document.createElement('span');
      empty.className = 'ag-relic-effects';
      empty.textContent = '활성화된 부품이 없습니다. 동력핵(0,1)에서 부품을 거쳐 목표 출력 단자까지 도선을 연결하세요.';
      effList.appendChild(empty);
    } else {
      for (const [stat, val] of entries) {
        const pill = document.createElement('span');
        pill.className = 'ag-effect-pill';
        pill.textContent = formatEffectPill(stat, val, tier);
        effList.appendChild(pill);
      }
    }

    effectsBox.append(effHeading, effList);
    sidePanel.appendChild(effectsBox);

    layout.append(boardPanel, sidePanel);
    this.bodyEl.appendChild(layout);
    this.gamepadNav.syncFocus(false);
  }

  /* ------------------------------------------------------------------------
   * Tab 6: 7 Factions & Astrolabe Diagnostic Codex
   * ------------------------------------------------------------------------ */

  private renderCodexTab(): void {
    const ctx = this.context;
    if (!ctx) return;

    this.bodyEl.innerHTML = '';
    const story = ctx.storyState;
    const maxUnlocked = story.maxUnlockedTier;
    if (this.codexInspectTier > maxUnlocked) {
      this.codexInspectTier = maxUnlocked;
    }

    const toolbar = document.createElement('div');
    toolbar.className = 'ag-codex-toolbar';

    const subtabs = document.createElement('div');
    subtabs.className = 'ag-codex-subtabs';
    subtabs.setAttribute('role', 'tablist');
    subtabs.setAttribute('aria-label', '기록 분류');

    const sections: ReadonlyArray<{
      readonly id: 'factions' | 'quests' | 'archive';
      readonly label: string;
      readonly count: number;
    }> = [
      { id: 'factions', label: '7대 세력', count: FACTIONS.length },
      { id: 'quests', label: '순례 일지', count: QUESTS.length },
      { id: 'archive', label: '성좌 도감', count: DIAGNOSTIC_ENTRIES.length },
    ];

    for (const sec of sections) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.role = 'tab';
      const active = this.codexSection === sec.id;
      btn.className = `ag-codex-subtab${active ? ' is-active' : ''}`;
      btn.dataset.gpKey = `codex-sec:${sec.id}`;
      btn.dataset.codexSection = sec.id;
      btn.setAttribute('aria-selected', String(active));
      btn.innerHTML = `<span>${sec.label}</span><span class="ag-codex-count">${sec.count}</span>`;
      btn.addEventListener('click', () => {
        if (this.codexSection === sec.id) return;
        this.emitUiHover();
        this.codexSection = sec.id;
        this.renderCodexTab();
      });
      subtabs.appendChild(btn);
    }

    toolbar.appendChild(subtabs);

    if (this.codexSection === 'archive') {
      const filterRow = document.createElement('div');
      filterRow.className = 'ag-tier-filter-row';
      filterRow.style.marginBottom = '0';

      const tiers: readonly AstrolabeTier[] = [0, 1, 2, 3];
      for (const t of tiers) {
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = `ag-tier-pill${t === this.codexInspectTier ? ' is-active' : ''}`;
        pill.dataset.gpKey = `codex-tier:${t}`;
        pill.disabled = t > maxUnlocked;
        pill.textContent = t <= maxUnlocked ? `Lv.${t}` : `Lv.${t} 잠김`;
        pill.addEventListener('click', () => {
          if (t > maxUnlocked) return;
          this.codexInspectTier = t;
          this.renderCodexTab();
        });
        filterRow.appendChild(pill);
      }
      toolbar.appendChild(filterRow);
    }

    this.bodyEl.appendChild(toolbar);

    if (this.codexSection === 'factions') {
      const fTitle = document.createElement('h3');
      fTitle.className = 'ag-section-label';
      fTitle.textContent = '봉인된 영지의 7대 세력';
      this.bodyEl.appendChild(fTitle);

      const grid = document.createElement('div');
      grid.className = 'ag-codex-grid';
      const revealDeepTruth = story.astrolabeTier >= 3 && maxUnlocked >= 3;

      for (const faction of FACTIONS) {
        const isVsActive = faction.verticalSliceActive && VS_FACTION_IDS.has(faction.id);
        const card = document.createElement('article');
        card.className = `ag-faction-card${isVsActive ? '' : ' is-inactive'}`;

        const affinity = isVsActive
          ? story.factionAffinity[faction.id as VerticalSliceFactionId] ?? faction.initialAffinity
          : faction.initialAffinity;

        const head = document.createElement('div');
        head.className = 'ag-faction-head';

        const nameEl = document.createElement('span');
        nameEl.className = 'ag-faction-name';
        nameEl.textContent = faction.nameKo;

        const standingEl = document.createElement('span');
        standingEl.className = 'ag-faction-standing';
        standingEl.textContent = isVsActive
          ? `${getStandingLabel(affinity)} (${affinity >= 0 ? `+${affinity}` : affinity})`
          : '우호도 연동 구역';

        head.append(nameEl, standingEl);
        card.appendChild(head);

        if (isVsActive) {
          const clamped = Math.max(-50, Math.min(50, affinity));
          const pctWidth = Math.abs(clamped);
          const track = document.createElement('div');
          track.className = 'ag-affinity-track';

          const mid = document.createElement('div');
          mid.className = 'ag-affinity-mid';

          const fill = document.createElement('div');
          fill.className = `ag-affinity-fill${clamped < 0 ? ' is-negative' : ''}`;
          fill.style.width = `${pctWidth}%`;
          fill.style.left = clamped >= 0 ? '50%' : `${50 - pctWidth}%`;

          track.append(mid, fill);
          card.appendChild(track);
        }

        const creedEl = document.createElement('div');
        creedEl.className = 'ag-faction-creed';
        creedEl.textContent = `"${faction.creed}"`;

        const territoryLabel = TERRITORY_MEDIEVAL_LABEL[faction.id] ?? faction.territory;
        const metaEl = document.createElement('div');
        metaEl.className = 'ag-faction-meta';
        metaEl.textContent = `${faction.representative} · ${territoryLabel}`;

        card.append(creedEl, metaEl);

        if (revealDeepTruth) {
          const secretBox = document.createElement('div');
          secretBox.className = 'ag-codex-note-secret';
          const kicker = document.createElement('span');
          kicker.className = 'ag-codex-secret-kicker';
          kicker.textContent = '심층 기록';
          const truthEl = document.createElement('div');
          truthEl.className = 'ag-lore-desc';
          truthEl.textContent = faction.roleInEnclosure;
          secretBox.append(kicker, truthEl);
          card.appendChild(secretBox);
        }

        grid.appendChild(card);
      }

      this.bodyEl.appendChild(grid);
    } else if (this.codexSection === 'quests') {
      const qHeading = document.createElement('h3');
      qHeading.className = 'ag-section-label';
      qHeading.textContent = '순례 일지 — 여정과 단서';
      this.bodyEl.appendChild(qHeading);

      const grid = document.createElement('div');
      grid.className = 'ag-codex-grid';

      for (const quest of QUESTS) {
        const objective = getActiveQuestObjective(quest, story);
        const isDone = objective === '완료됨';

        const qCard = document.createElement('article');
        qCard.className = 'ag-lore-card';

        const head = document.createElement('div');
        head.className = 'ag-quest-card-head';

        const qt = document.createElement('div');
        qt.className = 'ag-lore-title';
        qt.textContent = quest.titleKo;

        const badges = document.createElement('div');
        badges.className = 'ag-quest-badges';

        const kindBadge = document.createElement('span');
        kindBadge.className = 'ag-quest-kind-badge';
        kindBadge.textContent = quest.kind === 'main' ? '주 순례' : '부 순례';

        const statusBadge = document.createElement('span');
        statusBadge.className = `ag-quest-status-badge${isDone ? ' is-done' : ''}`;
        statusBadge.textContent = isDone ? '완료' : '진행 중';

        badges.append(kindBadge, statusBadge);
        head.append(qt, badges);

        const qd = document.createElement('div');
        qd.className = 'ag-lore-desc';
        qd.textContent = isDone ? '모든 목표를 완수했습니다.' : objective;

        qCard.append(head, qd);
        grid.appendChild(qCard);
      }

      this.bodyEl.appendChild(grid);
    } else {
      const codexHeading = document.createElement('h3');
      codexHeading.className = 'ag-section-label';
      codexHeading.textContent = `황동 성좌의 도감 · 열람 Lv.${this.codexInspectTier} (해금 Lv.0 ~ Lv.${maxUnlocked})`;
      this.bodyEl.appendChild(codexHeading);

      const grid = document.createElement('div');
      grid.className = 'ag-codex-grid';

      for (const entry of DIAGNOSTIC_ENTRIES) {
        const tierContent = selectTieredText(entry, this.codexInspectTier);
        const lCard = document.createElement('article');
        lCard.className = 'ag-lore-card';

        const lt = document.createElement('div');
        lt.className = 'ag-lore-title';
        lt.textContent = tierContent.title;

        const ld = document.createElement('div');
        ld.className = 'ag-lore-desc';
        ld.textContent = tierContent.desc;

        lCard.append(lt, ld);
        grid.appendChild(lCard);
      }

      this.bodyEl.appendChild(grid);
    }

    this.gamepadNav.syncFocus(false);
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.gamepadNav.destroy();
    window.removeEventListener('keydown', this.boundKeyDown, true);
    this.backdropEl.remove();
    if (this.ownsHostRoot) {
      this.hostRoot.remove();
    }
  }
}
