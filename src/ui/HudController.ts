import './styles/gothic-hud.css';
import './styles/gothic-polish.css';
import classesData from '../data/progression/starting-classes.json';
import weaponsData from '../data/combat/weapons-and-rites.json';
import diagnosticTiersData from '../data/lore/astrolabe-diagnostic-tiers.json';
import worldGraphData from '../data/world/world-graph.json';
import {
  DEFAULT_ACTION_BINDINGS,
  formatInputSourceLabel,
  type GameAction,
} from '../domain/input/InputActions';
import {
  parseInteractPromptParts,
  stripEnglishSuffix,
} from '../domain/narrative/KoreanText';
import { selectTieredText, type AstrolabeTier } from '../domain/quests/StoryState';
import type { SkyAlertStage } from '../domain/world/SkyAlertSystem';
import { resolveAssetUrl } from '../infrastructure/assets/resolveAssetUrl';
import { GamepadUiNav } from './GamepadUiNav';

export type ToastVariant = 'gold' | 'cyan' | 'crimson';

export interface HudBossSnapshot {
  readonly id: string;
  readonly nameKo?: string;
  readonly hp: number;
  readonly maxHp: number;
  readonly posture?: number;
  readonly maxPosture?: number;
  readonly veilIntegrity: number;
  readonly maxVeil: number;
  readonly veilBroken: boolean;
  readonly veilBrokenRemainingSec?: number;
  readonly veilBrokenDurationSec?: number;
  readonly veilResisting?: boolean;
  readonly phase?: 1 | 2;
}

export interface HudSnapshot {
  readonly classId: string;
  readonly classNameKo?: string;
  readonly level?: number;
  readonly weaponId?: string;
  readonly weaponNameKo?: string;
  readonly hp: number;
  readonly maxHp: number;
  readonly stamina: number;
  readonly maxStamina: number;
  readonly staminaExhausted?: boolean;
  readonly interference: number;
  readonly maxInterference: number;
  readonly isOverloaded?: boolean;
  readonly riteId: string;
  readonly riteNameKo?: string;
  readonly riteCost?: number;
  readonly riteCooldownRemainingSec?: number;
  readonly riteCooldownTotalSec?: number;
  readonly flaskCharges?: number;
  readonly maxFlaskCharges?: number;
  readonly residueCount: number;
  readonly roomId: string;
  readonly roomDisplayNameKo?: string;
  readonly astrolabeTier: AstrolabeTier;
  readonly maxUnlockedTier: AstrolabeTier;
  readonly allowDebugTierToggle?: boolean;
  readonly skyAlertStage: SkyAlertStage;
  readonly skyHeat?: number;
  readonly orbitalBeamTelegraphRatio?: number;
  readonly orbitalBeamActive?: boolean;
  readonly interactPrompt?: string | null;
  readonly ripostePrompt?: string | null;
  readonly boss?: HudBossSnapshot | null;
  readonly audioMuted?: boolean;
  readonly activeDevice?: 'kbm' | 'gamepad' | 'touch';
  readonly promptLabels?: Partial<Record<GameAction, string>>;
}

export interface HudControllerOptions {
  readonly container?: HTMLElement | string;
  readonly onToggleMute?: () => void;
  readonly onCycleAstrolabeTier?: () => void;
  readonly onOpenWorldMap?: () => void;
  readonly onOpenEquipment?: () => void;
  readonly onOpenSettings?: () => void;
  readonly getPromptLabel?: (action: GameAction) => string;
  readonly initialLegendOpen?: boolean;
  readonly onUiHover?: () => void;
  readonly onUiConfirm?: () => void;
}

interface ClassRecord {
  readonly id: string;
  readonly nameKo: string;
  readonly startingWeaponId: string;
  readonly startingRiteId: string;
}

interface WeaponRecord {
  readonly id: string;
  readonly mythName: string;
  readonly techName: string;
}

interface RiteRecord {
  readonly id: string;
  readonly kind: string;
  readonly mythName: string;
  readonly techName: string;
  readonly interferenceCost: number;
  readonly cooldownFrames: number;
}

interface DiagnosticEntry {
  readonly id: string;
  readonly tier0: { readonly title: string; readonly desc: string };
  readonly tier1: { readonly title: string; readonly desc: string };
  readonly tier2: { readonly title: string; readonly desc: string };
  readonly tier3: { readonly title: string; readonly desc: string };
}

interface RoomRecord {
  readonly id: string;
  readonly displayNameKo: string;
}

const CLASS_MAP = new Map<string, ClassRecord>(
  (classesData.classes as readonly ClassRecord[]).map((c) => [c.id, c]),
);

const WEAPON_MAP = new Map<string, WeaponRecord>(
  (weaponsData.weapons as readonly WeaponRecord[]).map((w) => [w.id, w]),
);

const RITE_MAP = new Map<string, RiteRecord>(
  (weaponsData.ritesAndMiracles as readonly RiteRecord[]).map((r) => [r.id, r]),
);

const DIAGNOSTIC_MAP = new Map<string, DiagnosticEntry>(
  (diagnosticTiersData.entries as readonly DiagnosticEntry[]).map((e) => [e.id, e]),
);

const ROOM_NAME_MAP = new Map<string, string>(
  (worldGraphData.rooms as readonly RoomRecord[]).map((r) => [r.id, r.displayNameKo]),
);

const UI_STYLE_BY_TIER: Readonly<Record<AstrolabeTier, string>> = {
  0: 'gothic_parchment',
  1: 'astrolabe_blueprint',
  2: 'telemetry_cyan',
  3: 'oscilloscope_terminal',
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

const CLASS_DIAG_TIER2_KO: Readonly<Record<string, string>> = {
  wayfarer_knight: '위상 개체 · 유랑검',
  choir_cleric: '위상 개체 · 성가 사제',
  star_reader: '위상 개체 · 성좌 관측',
  inquisitor: '위상 개체 · 심문 장병',
  leaden_penitent: '위상 개체 · 납갑 차폐',
  excommunicated_blade: '위상 개체 · 파문 은신',
};

const CLASS_DIAG_TIER3_KO: Readonly<Record<string, string>> = {
  wayfarer_knight: '지상 표본 · 순례 기사',
  choir_cleric: '지상 표본 · 공명 치유',
  star_reader: '지상 표본 · 광학 해독',
  inquisitor: '지상 표본 · 절연 창병',
  leaden_penitent: '지상 표본 · 방호 고행',
  excommunicated_blade: '지상 표본 · 궤도 일탈',
};

const BOSS_DIAG_TIER2_KO: Readonly<Record<string, string>> = {
  auriel_warden_04: '경비 기체 04호',
  drainer_02: '배수 통제기 02호',
  orchard_prime: '온실 관리 중추',
  vigil_nexus: '고원 표적 중계기',
  golden_shepherd_crown: '궤도 하향 중계핵',
};

function resolveWeaponIconUrl(weaponId: string): string {
  return resolveAssetUrl(WEAPON_ICON_MAP[weaponId] ?? 'assets/sprites/weapons/wayfarer_longsword.png');
}

function clampPct(current: number, max: number): number {
  if (!Number.isFinite(current) || !Number.isFinite(max) || max <= 0) return 0;
  return Math.max(0, Math.min(100, (current / max) * 100));
}

function resolveContainer(target?: HTMLElement | string): HTMLElement {
  if (typeof target === 'string') {
    const found = document.querySelector<HTMLElement>(target);
    if (found) return found;
  } else if (target) {
    return target;
  }
  return document.getElementById('game') ?? document.body;
}

function getClassEmblemSvg(classId: string): string {
  switch (classId) {
    case 'choir_cleric':
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M6 9h12M8 15c1.5 2 6.5 2 8 0"/></svg>';
    case 'star_reader':
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7"/><path d="M12 2v20M2 12h20M6 6l12 12"/></svg>';
    case 'inquisitor':
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v20M7 7l5-4 5 4-5 5-5-5zM9 17h6"/></svg>';
    case 'leaden_penitent':
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5h14v7c0 5-3.5 8-7 9-3.5-1-7-4-7-9V5z"/><path d="M12 5v15"/></svg>';
    case 'excommunicated_blade':
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20L19 5M14 5h5v5M7 13l4 4"/></svg>';
    case 'wayfarer_knight':
    default:
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v15M8 14h8M10 20h4M7 7l5-4 5 4"/></svg>';
  }
}

function getRiteIconSvg(kind: string): string {
  switch (kind) {
    case 'heal':
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/><circle cx="12" cy="12" r="8"/></svg>';
    case 'projectile':
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h16M14 6l6 6-6 6M7 9l3 3-3 3"/></svg>';
    case 'aoe_shatter':
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="12,3 15,9 21,12 15,15 12,21 9,15 3,12 9,9"/></svg>';
    case 'poise_buff':
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h12v7c0 4.5-3 7.5-6 9-3-1.5-6-4.5-6-9V4z"/><path d="M9 11l3 3 3-3"/></svg>';
    case 'blink_slash':
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 18L19 5M5 9l14 6M15 5h4v4"/></svg>';
    case 'pulse':
    default:
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="7" stroke-dasharray="3 2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>';
  }
}

function getSkyIconSvg(stage: SkyAlertStage): string {
  switch (stage) {
    case 'gaze':
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="3"/></svg>';
    case 'pruning':
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v20M7 4l5 5 5-5M5 19h14M8 14h8"/></svg>';
    case 'grace':
    default:
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2.2 2.2M16.8 16.8L19 19M19 5l-2.2 2.2M7.2 16.8L5 19"/></svg>';
  }
}

function getSpeakerIconSvg(muted: boolean): string {
  if (muted) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5L6 9H3v6h3l5 4V5zM16 9l5 6M21 9l-5 6"/></svg>';
  }
  return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5L6 9H3v6h3l5 4V5zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>';
}

/**
 * Pure DOM/HTML HUD overlay mounted over `#game`.
 * Dirty-checks every visual sub-group to avoid redundant DOM writes at 60Hz.
 */
export class HudController {
  private readonly root: HTMLDivElement;
  private readonly options: HudControllerOptions;
  private readonly timers = new Set<number>();
  private destroyed = false;
  private legendOpen: boolean;

  private readonly classEmblemEl: HTMLDivElement;
  private readonly classNameEl: HTMLSpanElement;
  private readonly levelBadgeEl: HTMLSpanElement;
  private readonly classDiagTagEl: HTMLSpanElement;
  private readonly weaponIconEl: HTMLImageElement;
  private readonly weaponLabelEl: HTMLSpanElement;

  private readonly hpValEl: HTMLSpanElement;
  private readonly hpFillEl: HTMLDivElement;
  private readonly hpTrailEl: HTMLDivElement;

  private readonly stamRowEl: HTMLDivElement;
  private readonly stamValEl: HTMLSpanElement;
  private readonly stamFillEl: HTMLDivElement;

  private readonly resRowEl: HTMLDivElement;
  private readonly resLabelEl: HTMLSpanElement;
  private readonly resOverloadBadgeEl: HTMLSpanElement;
  private readonly resValEl: HTMLSpanElement;
  private readonly resFillEl: HTMLDivElement;

  private readonly riteSlotEl: HTMLDivElement;
  private readonly riteIconEl: HTMLDivElement;
  private readonly riteKeycapEl: HTMLSpanElement;
  private readonly riteSweepEl: HTMLDivElement;
  private readonly riteCdNumEl: HTMLDivElement;
  private readonly riteNameEl: HTMLSpanElement;
  private readonly riteCostEl: HTMLDivElement;

  private readonly flaskValEl: HTMLSpanElement;
  private readonly flaskSubEl: HTMLSpanElement;
  private readonly residueValEl: HTMLSpanElement;
  private readonly residueSubEl: HTMLSpanElement;

  private readonly roomNameEl: HTMLDivElement;
  private readonly tierBadgeEl: HTMLButtonElement;
  private readonly tierTextEl: HTMLSpanElement;
  private readonly tierHintEl: HTMLSpanElement;
  private readonly skyAlertEl: HTMLDivElement;
  private readonly skyIconEl: HTMLSpanElement;
  private readonly skyLabelEl: HTMLSpanElement;
  private readonly skySubEl: HTMLSpanElement;
  private readonly skyDiagEl: HTMLSpanElement;

  private readonly mapBtnEl: HTMLButtonElement;
  private readonly mapKeyEl: HTMLSpanElement;
  private readonly equipBtnEl: HTMLButtonElement;
  private readonly equipKeyEl: HTMLSpanElement;
  private readonly settingsBtnEl: HTMLButtonElement;
  private readonly settingsKeyEl: HTMLSpanElement;
  private readonly muteBtnEl: HTMLButtonElement;
  private readonly muteIconEl: HTMLSpanElement;
  private readonly muteLabelEl: HTMLSpanElement;
  private readonly legendBtnEl: HTMLButtonElement;
  private readonly legendPanelEl: HTMLDivElement;
  private readonly legendRowsEl: HTMLDivElement;

  private readonly interactPromptEl: HTMLDivElement;
  private readonly interactKeyEl: HTMLSpanElement;
  private readonly interactLabelEl: HTMLSpanElement;

  private readonly ripostePromptEl: HTMLDivElement;
  private readonly riposteKeyEl: HTMLSpanElement;
  private readonly riposteLabelEl: HTMLSpanElement;

  private readonly bossBarEl: HTMLDivElement;
  private readonly bossNameEl: HTMLSpanElement;
  private readonly bossPhaseEl: HTMLSpanElement;
  private readonly bossDiagEl: HTMLSpanElement;
  private readonly bossHpNumEl: HTMLSpanElement;
  private readonly bossHpFillEl: HTMLDivElement;
  private readonly bossHpTrailEl: HTMLDivElement;
  private readonly bossVeilLabelEl: HTMLSpanElement;
  private readonly bossVeilValEl: HTMLSpanElement;
  private readonly bossVeilFillEl: HTMLDivElement;
  private readonly bossPostureFillEl: HTMLDivElement;

  private readonly areaBannerEl: HTMLDivElement;
  private readonly areaBannerTitleEl: HTMLDivElement;
  private readonly areaBannerSubEl: HTMLDivElement;
  private areaBannerTimer: number | null = null;

  private readonly toastRegionEl: HTMLDivElement;

  private readonly deathOverlayEl: HTMLDivElement;
  private readonly deathSubEl: HTMLDivElement;
  private readonly deathBtnEl: HTMLButtonElement;
  private deathCallback: (() => void) | null = null;

  private readonly victoryOverlayEl: HTMLDivElement;
  private readonly victoryTitleEl: HTMLDivElement;
  private readonly victorySummaryEl: HTMLDivElement;
  private readonly victoryBtnEl: HTMLButtonElement;
  private victoryCallback: (() => void) | null = null;
  private readonly gamepadNav: GamepadUiNav;

  // Dirty-checking cache keys
  private prevThemeTier: AstrolabeTier | null = null;
  private prevIdentityKey = '';
  private prevHpKey = '';
  private prevStamKey = '';
  private prevResKey = '';
  private prevRiteKey = '';
  private prevCountersKey = '';
  private prevZoneKey = '';
  private prevSkyKey = '';
  private prevInteractKey = '';
  private prevRiposteKey = '';
  private prevPromptsKey = '';
  private prevBossKey = '';
  private prevMuted: boolean | null = null;

  private readonly boundKeyDown: (ev: KeyboardEvent) => void;

  constructor(options: HudControllerOptions = {}) {
    this.options = options;
    this.legendOpen = options.initialLegendOpen ?? false;

    const container = resolveContainer(options.container);
    this.root = document.createElement('div');
    this.root.className = 'ag-ui-root theme-tier-0';
    this.root.dataset.uiStyle = UI_STYLE_BY_TIER[0];

    this.root.innerHTML = `
      <section class="ag-vitals" aria-label="순례자 상태">
        <div class="ag-frame ag-vitals-header">
          <div class="ag-class-emblem" data-el="class-emblem"></div>
          <div class="ag-class-identity">
            <div class="ag-class-row">
              <span class="ag-class-name" data-el="class-name">유랑 기사</span>
              <span class="ag-level-badge" data-el="level-badge">Lv.1</span>
              <span class="ag-diag-tag" data-el="class-diag"></span>
            </div>
            <div class="ag-weapon-row">
              <img class="ag-weapon-thumb" data-el="weapon-icon" src="${resolveAssetUrl('assets/sprites/weapons/wayfarer_longsword.png')}" alt="장착 무기" />
              <span class="ag-weapon-label" data-el="weapon-label">유랑 기사의 장검</span>
            </div>
          </div>
        </div>

        <div class="ag-frame ag-bars-stack">
          <div class="ag-meter-row ag-bar-hp">
            <div class="ag-meter-meta">
              <span class="ag-meter-label">생명력</span>
              <span class="ag-meter-value" data-el="hp-val">110 / 110</span>
            </div>
            <div class="ag-bar-track">
              <div class="ag-bar-trail" data-el="hp-trail" style="width:100%"></div>
              <div class="ag-bar-fill" data-el="hp-fill" style="width:100%"></div>
            </div>
          </div>

          <div class="ag-meter-row ag-bar-stamina" data-el="stam-row">
            <div class="ag-meter-meta">
              <span class="ag-meter-label">기력</span>
              <span class="ag-meter-value" data-el="stam-val">100 / 100</span>
            </div>
            <div class="ag-bar-track is-slim">
              <div class="ag-bar-fill" data-el="stam-fill" style="width:100%"></div>
            </div>
          </div>

          <div class="ag-meter-row ag-bar-resonance" data-el="res-row">
            <div class="ag-meter-meta">
              <span class="ag-meter-label">
                <span data-el="res-label">신앙 공명</span>
                <span class="ag-overload-badge" data-el="res-overload">과열</span>
              </span>
              <span class="ag-meter-value" data-el="res-val">0 / 100</span>
            </div>
            <div class="ag-bar-track">
              <div class="ag-bar-threshold-tick" aria-hidden="true"></div>
              <div class="ag-bar-fill" data-el="res-fill" style="width:0%"></div>
            </div>
          </div>
        </div>

        <div class="ag-quickslots">
          <div class="ag-frame ag-rite-slot is-unready" data-el="rite-slot">
            <div class="ag-rite-icon-wrap">
              <div data-el="rite-icon"></div>
              <div class="ag-rite-cd-sweep" data-el="rite-sweep" style="--cd-pct:0"></div>
              <div class="ag-rite-cd-num" data-el="rite-cd-num"></div>
            </div>
            <div class="ag-rite-info">
              <div class="ag-rite-top">
                <span class="ag-keycap" data-el="rite-keycap">Q</span>
                <span class="ag-rite-name" data-el="rite-name">종소리의 파동</span>
              </div>
              <div class="ag-rite-cost" data-el="rite-cost">공명 30</div>
            </div>
          </div>

          <div class="ag-frame ag-mini-slot" aria-label="치유 성유">
            <div class="ag-mini-slot-top">
              <img class="ag-ui-icon" src="${resolveAssetUrl('assets/ui/icon_chalice.png')}" alt="치유 성유" />
              <span class="ag-mini-slot-val" data-el="flask-val">3</span>
            </div>
            <span class="ag-mini-slot-sub" data-el="flask-sub">[R] 성유</span>
          </div>

          <div class="ag-frame ag-mini-slot" aria-label="잔재">
            <div class="ag-mini-slot-top">
              <img class="ag-ui-icon" src="${resolveAssetUrl('assets/ui/icon_remnant.png')}" alt="잔재" />
              <span class="ag-mini-slot-val" data-el="residue-val">0</span>
            </div>
            <span class="ag-mini-slot-sub" data-el="residue-sub">잔재</span>
          </div>
        </div>
      </section>

      <section class="ag-zone-cluster" aria-label="구역 및 하늘 경보">
        <div class="ag-frame ag-zone-card">
          <div class="ag-room-name" data-el="room-name">종루 마을</div>
          <div class="ag-zone-badges">
            <button type="button" class="ag-tier-badge" data-el="tier-badge">
              <span data-el="tier-text">성좌의 Lv.0</span>
              <span class="ag-tier-hint" data-el="tier-hint" hidden>[F1]</span>
            </button>
          </div>
        </div>

        <div class="ag-frame ag-sky-alert is-grace" data-el="sky-alert">
          <span data-el="sky-icon"></span>
          <div class="ag-sky-text">
            <span class="ag-sky-label" data-el="sky-label">은총</span>
            <span class="ag-sky-sub" data-el="sky-sub">고요한 하늘</span>
          </div>
          <span class="ag-diag-tag" data-el="sky-diag"></span>
        </div>

        <div class="ag-top-actions">
          <button type="button" class="ag-icon-btn" data-el="map-btn" title="세계 지도 열기">
            <img class="ag-ui-icon-sm" src="${resolveAssetUrl('assets/ui/icon_map.png')}" alt="지도" />
            <span class="ag-keycap" data-el="map-key">M</span>
            <span>지도</span>
          </button>
          <button type="button" class="ag-icon-btn" data-el="equip-btn" title="장비 및 상태 열기">
            <img class="ag-ui-icon-sm" src="${resolveAssetUrl('assets/ui/icon_equip.png')}" alt="장비" />
            <span class="ag-keycap" data-el="equip-key">Tab</span>
            <span>장비</span>
          </button>
          <button type="button" class="ag-icon-btn" data-el="legend-btn" aria-expanded="false">
            <span class="ag-keycap">H</span>
            <span>조작</span>
          </button>
          <button type="button" class="ag-icon-btn" data-el="settings-btn" title="설정 및 키 변경">
            <img class="ag-ui-icon-sm" src="${resolveAssetUrl('assets/ui/icon_altar.png')}" alt="설정" />
            <span class="ag-keycap" data-el="settings-key">Esc</span>
            <span>설정</span>
          </button>
          <button type="button" class="ag-icon-btn" data-el="mute-btn" aria-pressed="false" title="오디오 음소거 전환">
            <span data-el="mute-icon"></span>
            <span data-el="mute-label">음향</span>
          </button>
        </div>
      </section>

      <div class="ag-frame ag-riposte-prompt" data-el="riposte-prompt" role="status" aria-live="polite">
        <span class="ag-keycap" data-el="riposte-key">LMB / F</span>
        <span data-el="riposte-label">치명타</span>
      </div>

      <div class="ag-frame ag-interact-prompt" data-el="interact-prompt" role="status" aria-live="polite">
        <span class="ag-keycap" data-el="interact-key">E</span>
        <span data-el="interact-label"></span>
      </div>

      <section class="ag-frame ag-boss-bar" data-el="boss-bar" aria-label="우두머리 전투 정보">
        <div class="ag-boss-header">
          <div class="ag-boss-title-wrap">
            <span class="ag-boss-name" data-el="boss-name"></span>
            <span class="ag-boss-phase-tag" data-el="boss-phase" hidden>제2위상</span>
            <span class="ag-diag-tag" data-el="boss-diag"></span>
          </div>
          <span class="ag-boss-hp-num" data-el="boss-hp-num"></span>
        </div>
        <div class="ag-boss-hp-track">
          <div class="ag-bar-trail" data-el="boss-hp-trail" style="width:100%"></div>
          <div class="ag-boss-hp-fill" data-el="boss-hp-fill" style="width:100%"></div>
        </div>
        <div class="ag-boss-veil-wrap">
          <div class="ag-boss-veil-meta">
            <span data-el="boss-veil-label">황금 장막</span>
            <span data-el="boss-veil-val">100%</span>
          </div>
          <div class="ag-boss-veil-track">
            <div class="ag-boss-veil-fill" data-el="boss-veil-fill" style="width:100%"></div>
          </div>
          <div class="ag-boss-posture-track" aria-hidden="true">
            <div class="ag-boss-posture-fill" data-el="boss-posture-fill" style="width:100%"></div>
          </div>
        </div>
      </section>

      <aside class="ag-frame ag-controls-legend" data-el="legend-panel" aria-label="조작 안내">
        <div class="ag-legend-title">순례 조작 안내</div>
        <div data-el="legend-rows"></div>
      </aside>

      <div class="ag-area-banner" data-el="area-banner" aria-live="polite">
        <div class="ag-area-banner-title" data-el="area-title"></div>
        <div class="ag-area-banner-rule"></div>
        <div class="ag-area-banner-sub" data-el="area-sub"></div>
      </div>

      <div class="ag-toast-region" data-el="toast-region" aria-live="polite"></div>

      <div class="ag-state-overlay is-death" data-el="death-overlay" role="dialog" aria-modal="true" aria-label="사망 안내">
        <div class="ag-state-band">
          <div class="ag-state-title">순례가 끊어졌다</div>
          <div class="ag-state-summary" data-el="death-sub">가장 가까운 접지 제단 또는 비상 앵커로 복귀합니다. 떨어뜨린 잔재는 그 자리에 남습니다.</div>
        </div>
        <button type="button" class="ag-btn is-danger" data-el="death-btn">제단에서 다시 일어나기</button>
      </div>

      <div class="ag-state-overlay is-victory" data-el="victory-overlay" role="dialog" aria-modal="true" aria-label="승리 안내">
        <div class="ag-state-band">
          <div class="ag-state-title" data-el="victory-title">대성문의 심판자를 넘어섰다</div>
          <div class="ag-state-summary" data-el="victory-summary"></div>
        </div>
        <button type="button" class="ag-btn is-primary" data-el="victory-btn">여정을 계속한다</button>
      </div>
    `;

    container.appendChild(this.root);

    this.classEmblemEl = this.q<HTMLDivElement>('class-emblem');
    this.classNameEl = this.q<HTMLSpanElement>('class-name');
    this.levelBadgeEl = this.q<HTMLSpanElement>('level-badge');
    this.classDiagTagEl = this.q<HTMLSpanElement>('class-diag');
    this.weaponIconEl = this.q<HTMLImageElement>('weapon-icon');
    this.weaponLabelEl = this.q<HTMLSpanElement>('weapon-label');

    this.hpValEl = this.q<HTMLSpanElement>('hp-val');
    this.hpFillEl = this.q<HTMLDivElement>('hp-fill');
    this.hpTrailEl = this.q<HTMLDivElement>('hp-trail');

    this.stamRowEl = this.q<HTMLDivElement>('stam-row');
    this.stamValEl = this.q<HTMLSpanElement>('stam-val');
    this.stamFillEl = this.q<HTMLDivElement>('stam-fill');

    this.resRowEl = this.q<HTMLDivElement>('res-row');
    this.resLabelEl = this.q<HTMLSpanElement>('res-label');
    this.resOverloadBadgeEl = this.q<HTMLSpanElement>('res-overload');
    this.resValEl = this.q<HTMLSpanElement>('res-val');
    this.resFillEl = this.q<HTMLDivElement>('res-fill');

    this.riteSlotEl = this.q<HTMLDivElement>('rite-slot');
    this.riteIconEl = this.q<HTMLDivElement>('rite-icon');
    this.riteKeycapEl = this.q<HTMLSpanElement>('rite-keycap');
    this.riteSweepEl = this.q<HTMLDivElement>('rite-sweep');
    this.riteCdNumEl = this.q<HTMLDivElement>('rite-cd-num');
    this.riteNameEl = this.q<HTMLSpanElement>('rite-name');
    this.riteCostEl = this.q<HTMLDivElement>('rite-cost');

    this.flaskValEl = this.q<HTMLSpanElement>('flask-val');
    this.flaskSubEl = this.q<HTMLSpanElement>('flask-sub');
    this.residueValEl = this.q<HTMLSpanElement>('residue-val');
    this.residueSubEl = this.q<HTMLSpanElement>('residue-sub');

    this.roomNameEl = this.q<HTMLDivElement>('room-name');
    this.tierBadgeEl = this.q<HTMLButtonElement>('tier-badge');
    this.tierTextEl = this.q<HTMLSpanElement>('tier-text');
    this.tierHintEl = this.q<HTMLSpanElement>('tier-hint');
    this.skyAlertEl = this.q<HTMLDivElement>('sky-alert');
    this.skyIconEl = this.q<HTMLSpanElement>('sky-icon');
    this.skyLabelEl = this.q<HTMLSpanElement>('sky-label');
    this.skySubEl = this.q<HTMLSpanElement>('sky-sub');
    this.skyDiagEl = this.q<HTMLSpanElement>('sky-diag');

    this.mapBtnEl = this.q<HTMLButtonElement>('map-btn');
    this.mapKeyEl = this.q<HTMLSpanElement>('map-key');
    this.equipBtnEl = this.q<HTMLButtonElement>('equip-btn');
    this.equipKeyEl = this.q<HTMLSpanElement>('equip-key');
    this.settingsBtnEl = this.q<HTMLButtonElement>('settings-btn');
    this.settingsKeyEl = this.q<HTMLSpanElement>('settings-key');
    this.muteBtnEl = this.q<HTMLButtonElement>('mute-btn');
    this.muteIconEl = this.q<HTMLSpanElement>('mute-icon');
    this.muteLabelEl = this.q<HTMLSpanElement>('mute-label');
    this.legendBtnEl = this.q<HTMLButtonElement>('legend-btn');
    this.legendPanelEl = this.q<HTMLDivElement>('legend-panel');
    this.legendRowsEl = this.q<HTMLDivElement>('legend-rows');

    this.interactPromptEl = this.q<HTMLDivElement>('interact-prompt');
    this.interactKeyEl = this.q<HTMLSpanElement>('interact-key');
    this.interactLabelEl = this.q<HTMLSpanElement>('interact-label');

    this.ripostePromptEl = this.q<HTMLDivElement>('riposte-prompt');
    this.riposteKeyEl = this.q<HTMLSpanElement>('riposte-key');
    this.riposteLabelEl = this.q<HTMLSpanElement>('riposte-label');

    this.bossBarEl = this.q<HTMLDivElement>('boss-bar');
    this.bossNameEl = this.q<HTMLSpanElement>('boss-name');
    this.bossPhaseEl = this.q<HTMLSpanElement>('boss-phase');
    this.bossDiagEl = this.q<HTMLSpanElement>('boss-diag');
    this.bossHpNumEl = this.q<HTMLSpanElement>('boss-hp-num');
    this.bossHpFillEl = this.q<HTMLDivElement>('boss-hp-fill');
    this.bossHpTrailEl = this.q<HTMLDivElement>('boss-hp-trail');
    this.bossVeilLabelEl = this.q<HTMLSpanElement>('boss-veil-label');
    this.bossVeilValEl = this.q<HTMLSpanElement>('boss-veil-val');
    this.bossVeilFillEl = this.q<HTMLDivElement>('boss-veil-fill');
    this.bossPostureFillEl = this.q<HTMLDivElement>('boss-posture-fill');

    this.areaBannerEl = this.q<HTMLDivElement>('area-banner');
    this.areaBannerTitleEl = this.q<HTMLDivElement>('area-title');
    this.areaBannerSubEl = this.q<HTMLDivElement>('area-sub');

    this.toastRegionEl = this.q<HTMLDivElement>('toast-region');

    this.deathOverlayEl = this.q<HTMLDivElement>('death-overlay');
    this.deathSubEl = this.q<HTMLDivElement>('death-sub');
    this.deathBtnEl = this.q<HTMLButtonElement>('death-btn');

    this.victoryOverlayEl = this.q<HTMLDivElement>('victory-overlay');
    this.victoryTitleEl = this.q<HTMLDivElement>('victory-title');
    this.victorySummaryEl = this.q<HTMLDivElement>('victory-summary');
    this.victoryBtnEl = this.q<HTMLButtonElement>('victory-btn');

    this.weaponIconEl.addEventListener('error', () => {
      if (!this.weaponIconEl.src.endsWith('wayfarer_longsword.png')) {
        this.weaponIconEl.src = resolveAssetUrl('assets/sprites/weapons/wayfarer_longsword.png');
      }
    });

    // Initial icons and toggle state
    this.classEmblemEl.innerHTML = getClassEmblemSvg('wayfarer_knight');
    this.riteIconEl.innerHTML = getRiteIconSvg('pulse');
    this.skyIconEl.innerHTML = getSkyIconSvg('grace');
    this.muteIconEl.innerHTML = getSpeakerIconSvg(false);
    this.renderLegendRows(undefined);
    this.applyLegendState();

    // Event bindings
    this.mapBtnEl.addEventListener('click', () => {
      this.options.onOpenWorldMap?.();
    });

    this.equipBtnEl.addEventListener('click', () => {
      this.options.onOpenEquipment?.();
    });

    this.settingsBtnEl.addEventListener('click', () => {
      this.options.onOpenSettings?.();
    });

    this.muteBtnEl.addEventListener('click', () => {
      this.options.onToggleMute?.();
    });

    this.legendBtnEl.addEventListener('click', () => {
      this.setControlsLegendOpen(!this.legendOpen);
    });

    this.tierBadgeEl.addEventListener('click', () => {
      if (this.tierBadgeEl.classList.contains('is-toggleable')) {
        this.options.onCycleAstrolabeTier?.();
      }
    });

    this.deathBtnEl.addEventListener('click', () => {
      this.options.onUiConfirm?.();
      const cb = this.deathCallback;
      this.hideDeathOverlay();
      cb?.();
    });

    this.victoryBtnEl.addEventListener('click', () => {
      this.options.onUiConfirm?.();
      const cb = this.victoryCallback;
      this.hideVictoryBanner();
      cb?.();
    });

    this.gamepadNav = new GamepadUiNav({
      rootEl: this.root,
      isActive: () =>
        !this.destroyed &&
        (this.deathOverlayEl.classList.contains('is-visible') ||
          this.victoryOverlayEl.classList.contains('is-visible')),
      getFocusables: () =>
        this.deathOverlayEl.classList.contains('is-visible')
          ? [this.deathBtnEl]
          : this.victoryOverlayEl.classList.contains('is-visible')
            ? [this.victoryBtnEl]
            : [],
      onConfirm: (el) => {
        if (!el) return false;
        el.click();
        return true;
      },
      onStart: (el) => {
        if (!el) return false;
        el.click();
        return true;
      },
      onHoverAudio: () => this.options.onUiHover?.(),
      onConfirmAudio: () => this.options.onUiConfirm?.(),
    });

    this.boundKeyDown = (ev: KeyboardEvent): void => {
      if (this.destroyed) return;
      if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLTextAreaElement) return;
      if ((ev.key === 'h' || ev.key === 'H') && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
        this.setControlsLegendOpen(!this.legendOpen);
      } else if ((ev.key === 'Enter' || ev.key === ' ') && this.deathOverlayEl.classList.contains('is-visible')) {
        ev.preventDefault();
        this.deathBtnEl.click();
      } else if ((ev.key === 'Enter' || ev.key === ' ') && this.victoryOverlayEl.classList.contains('is-visible')) {
        ev.preventDefault();
        this.victoryBtnEl.click();
      }
    };
    window.addEventListener('keydown', this.boundKeyDown);
  }

  private q<T extends HTMLElement>(name: string): T {
    const el = this.root.querySelector<T>(`[data-el="${name}"]`);
    if (!el) {
      throw new Error(`HudController missing required DOM node: ${name}`);
    }
    return el;
  }

  private resolveActionLabel(action: GameAction, snapshot?: HudSnapshot): string {
    return (
      snapshot?.promptLabels?.[action] ??
      this.options.getPromptLabel?.(action) ??
      formatInputSourceLabel(DEFAULT_ACTION_BINDINGS[action].primary)
    );
  }

  private renderLegendRows(snapshot?: HudSnapshot): void {
    if (snapshot?.activeDevice === 'touch') {
      const touchRows: ReadonlyArray<readonly [string, string]> = [
        ['이동 / 사다리', '좌측 부유 패드'],
        ['도약 / 공중 부유', '도약 · 착지 전 길게 누름'],
        ['약공격 / 강공격', '우측 주 버튼 · 길게 누름'],
        ['방어·패리 / 회피', '우측 보조 호 버튼'],
        ['성술 / 치유 성유', '우측 상단 호 버튼'],
        ['상호작용 / 메뉴', '근접 버튼 / 상단 아이콘'],
      ];
      this.legendRowsEl.innerHTML = touchRows
        .map(
          ([label, keys]) =>
            `<div class="ag-legend-row"><span>${label}</span><span class="ag-legend-keys">${keys}</span></div>`,
        )
        .join('');
      return;
    }

    const left = this.resolveActionLabel('move_left', snapshot);
    const right = this.resolveActionLabel('move_right', snapshot);
    const down = this.resolveActionLabel('move_down', snapshot);
    const jump = this.resolveActionLabel('jump', snapshot);
    const dodge = this.resolveActionLabel('dodge', snapshot);
    const light = this.resolveActionLabel('light_attack', snapshot);
    const heavy = this.resolveActionLabel('heavy_attack', snapshot);
    const guard = this.resolveActionLabel('guard_parry', snapshot);
    const rite = this.resolveActionLabel('rite', snapshot);
    const heal = this.resolveActionLabel('heal', snapshot);
    const interact = this.resolveActionLabel('interact', snapshot);
    const mapKey = this.resolveActionLabel('world_map', snapshot);
    const equipKey = this.resolveActionLabel('equipment_menu', snapshot);
    const tierKey = this.resolveActionLabel('astrolabe_tier', snapshot);

    const rows: ReadonlyArray<readonly [string, string]> = [
      ['이동 / 도약', `${left}·${right} / ${jump}`],
      ['약공격 / 치명타', `${light} (3연타)`],
      ['강공격 / 낙하공격', `${heavy} · ${light} 길게 / 공중 ${down}+${light}`],
      ['방어·패리 / 회피', `${guard} / ${dodge}`],
      ['기도·비술 / 성유', `${rite} / ${heal}`],
      ['상호작용 / 지도·장비', `${interact} / ${mapKey}·${equipKey}`],
      ['성좌의 / 조작 안내', `${tierKey} / H`],
    ];

    this.legendRowsEl.innerHTML = rows
      .map(
        ([label, keys]) =>
          `<div class="ag-legend-row"><span>${label}</span><span class="ag-legend-keys">${keys}</span></div>`,
      )
      .join('');
  }

  public getRootElement(): HTMLElement {
    return this.root;
  }

  public setControlsLegendOpen(open: boolean): void {
    if (this.destroyed) return;
    this.legendOpen = open;
    this.applyLegendState();
  }

  private applyLegendState(): void {
    this.legendPanelEl.classList.toggle('is-open', this.legendOpen);
    this.legendBtnEl.classList.toggle('is-active', this.legendOpen);
    this.legendBtnEl.setAttribute('aria-expanded', String(this.legendOpen));
  }

  public update(snapshot: HudSnapshot): void {
    if (this.destroyed) return;

    const tier = snapshot.astrolabeTier;
    this.syncTheme(tier);
    this.syncPrompts(snapshot);
    this.syncIdentity(snapshot, tier);
    this.syncHp(snapshot);
    this.syncStamina(snapshot);
    this.syncResonance(snapshot, tier);
    this.syncRite(snapshot, tier);
    this.syncCounters(snapshot, tier);
    this.syncZoneAndTier(snapshot, tier);
    this.syncSkyAlert(snapshot, tier);
    this.syncInteractPrompt(snapshot.interactPrompt ?? null, snapshot);
    this.syncRipostePrompt(snapshot.ripostePrompt ?? null, snapshot);
    this.syncBossBar(snapshot.boss ?? null, tier);
    this.syncMute(Boolean(snapshot.audioMuted));
  }

  private syncTheme(tier: AstrolabeTier): void {
    if (this.prevThemeTier === tier) return;
    this.root.classList.remove('theme-tier-0', 'theme-tier-1', 'theme-tier-2', 'theme-tier-3');
    this.root.classList.add(`theme-tier-${tier}`);
    this.root.dataset.uiStyle = UI_STYLE_BY_TIER[tier];
    this.prevThemeTier = tier;
  }

  private syncPrompts(snapshot: HudSnapshot): void {
    const riteKey = this.resolveActionLabel('rite', snapshot);
    const healKey = this.resolveActionLabel('heal', snapshot);
    const mapKey = this.resolveActionLabel('world_map', snapshot);
    const equipKey = this.resolveActionLabel('equipment_menu', snapshot);
    const tierKey = this.resolveActionLabel('astrolabe_tier', snapshot);
    const pauseKey = this.resolveActionLabel('pause', snapshot);
    const lightKey = this.resolveActionLabel('light_attack', snapshot);
    const device = snapshot.activeDevice ?? 'kbm';

    const key = [riteKey, healKey, mapKey, equipKey, tierKey, pauseKey, lightKey, device].join('|');
    if (key === this.prevPromptsKey) return;
    this.prevPromptsKey = key;

    const isTouch = device === 'touch';
    this.root.classList.toggle('is-touch-device', isTouch);
    this.riteKeycapEl.textContent = isTouch ? '터치' : riteKey;
    this.riteKeycapEl.classList.toggle('is-touch-keycap', isTouch);
    this.flaskSubEl.textContent = isTouch ? '치유 성유' : `[${healKey}] 성유`;
    this.mapKeyEl.textContent = mapKey;
    this.equipKeyEl.textContent = equipKey;
    this.tierHintEl.textContent = isTouch ? '전환' : `[${tierKey}]`;
    this.settingsKeyEl.textContent = pauseKey;
    this.renderLegendRows(snapshot);
  }

  private syncIdentity(snapshot: HudSnapshot, tier: AstrolabeTier): void {
    const classRec = CLASS_MAP.get(snapshot.classId);
    const className = snapshot.classNameKo ?? classRec?.nameKo ?? snapshot.classId;
    const level = Math.max(1, Math.floor(snapshot.level ?? 1));
    const resolvedWeaponId = snapshot.weaponId ?? classRec?.startingWeaponId ?? 'wayfarer_longsword';
    const weaponRec = WEAPON_MAP.get(resolvedWeaponId);
    const rawWeaponName =
      snapshot.weaponNameKo ??
      (weaponRec ? (tier >= 2 ? weaponRec.techName : weaponRec.mythName) : resolvedWeaponId);
    const weaponName = tier >= 2 ? stripEnglishSuffix(rawWeaponName) : rawWeaponName;
    const diagText =
      tier >= 3
        ? (CLASS_DIAG_TIER3_KO[snapshot.classId] ?? '지상 표본 · 순례자')
        : tier >= 2
          ? (CLASS_DIAG_TIER2_KO[snapshot.classId] ?? '위상 개체 · 순례자')
          : '';

    const key = `${snapshot.classId}|${level}|${className}|${resolvedWeaponId}|${weaponName}|${tier}`;
    if (key === this.prevIdentityKey) return;
    this.prevIdentityKey = key;

    this.classEmblemEl.innerHTML = getClassEmblemSvg(snapshot.classId);
    this.classNameEl.textContent = className;
    this.levelBadgeEl.textContent = `Lv.${level}`;
    this.weaponIconEl.src = resolveWeaponIconUrl(resolvedWeaponId);
    this.weaponIconEl.alt = weaponName;
    this.weaponLabelEl.textContent = weaponName;
    this.classDiagTagEl.textContent = diagText;
  }

  private syncHp(snapshot: HudSnapshot): void {
    const cur = Math.max(0, Math.round(snapshot.hp));
    const max = Math.max(1, Math.round(snapshot.maxHp));
    const pct = clampPct(cur, max).toFixed(2);
    const key = `${cur}/${max}`;
    if (key === this.prevHpKey) return;
    this.prevHpKey = key;

    this.hpValEl.textContent = `${cur} / ${max}`;
    this.hpFillEl.style.width = `${pct}%`;
    this.hpTrailEl.style.width = `${pct}%`;
  }

  private syncStamina(snapshot: HudSnapshot): void {
    const cur = Math.max(0, Math.round(snapshot.stamina));
    const max = Math.max(1, Math.round(snapshot.maxStamina));
    const exhausted = Boolean(snapshot.staminaExhausted);
    const key = `${cur}/${max}|${exhausted ? 1 : 0}`;
    if (key === this.prevStamKey) return;
    this.prevStamKey = key;

    const pct = clampPct(cur, max).toFixed(2);
    this.stamValEl.textContent = `${cur} / ${max}`;
    this.stamFillEl.style.width = `${pct}%`;
    this.stamRowEl.classList.toggle('is-exhausted', exhausted);
  }

  private syncResonance(snapshot: HudSnapshot, tier: AstrolabeTier): void {
    const cur = Math.max(0, Math.round(snapshot.interference));
    const max = Math.max(1, Math.round(snapshot.maxInterference));
    const ratio = cur / max;
    const dischargeReady = ratio >= 0.5;
    const overloaded = Boolean(snapshot.isOverloaded);
    const overloadWarn = !overloaded && ratio >= 0.82;
    const key = `${cur}/${max}|${overloaded ? 2 : overloadWarn ? 1 : 0}|${dischargeReady ? 1 : 0}|${tier}`;
    if (key === this.prevResKey) return;
    this.prevResKey = key;

    const pct = clampPct(cur, max).toFixed(2);
    this.resLabelEl.textContent = tier >= 2 ? '공명 간섭' : '신앙 공명';
    this.resOverloadBadgeEl.textContent =
      tier >= 2 ? (overloaded ? '간섭 과부하' : '열폭주 임박') : overloaded ? '공명 폭주' : '과열 경고';
    this.resValEl.textContent = `${cur} / ${max}`;
    this.resFillEl.style.width = `${pct}%`;
    this.resRowEl.classList.toggle('is-discharge-ready', dischargeReady);
    this.resRowEl.classList.toggle('is-overload-warn', overloadWarn);
    this.resRowEl.classList.toggle('is-overloaded', overloaded);
  }

  private syncRite(snapshot: HudSnapshot, tier: AstrolabeTier): void {
    const riteRec = RITE_MAP.get(snapshot.riteId);
    const kind = riteRec?.kind ?? 'pulse';
    const rawName = snapshot.riteNameKo ?? (riteRec ? (tier >= 2 ? riteRec.techName : riteRec.mythName) : snapshot.riteId);
    const name = tier >= 2 ? stripEnglishSuffix(rawName) : rawName;
    const cost = Math.max(0, Math.round(snapshot.riteCost ?? riteRec?.interferenceCost ?? 0));
    const cdRem = Math.max(0, snapshot.riteCooldownRemainingSec ?? 0);
    const defaultCdTotal = riteRec ? riteRec.cooldownFrames / 60 : 3;
    const cdTotal = Math.max(0.1, snapshot.riteCooldownTotalSec ?? defaultCdTotal);
    const cdPct = cdRem > 0 ? Math.min(100, (cdRem / cdTotal) * 100) : 0;
    const hasGauge = snapshot.interference >= cost && !snapshot.isOverloaded;
    const isReady = hasGauge && cdRem <= 0.01;
    const cdText = cdRem > 0.05 ? `${cdRem.toFixed(1)}` : '';

    const key = `${snapshot.riteId}|${name}|${cost}|${Math.round(cdPct)}|${cdText}|${isReady ? 1 : 0}|${tier}`;
    if (key === this.prevRiteKey) return;
    this.prevRiteKey = key;

    this.riteIconEl.innerHTML = getRiteIconSvg(kind);
    this.riteNameEl.textContent = name;
    this.riteCostEl.textContent = tier >= 2 ? `간섭 ${cost}` : `공명 ${cost}`;
    this.riteSweepEl.style.setProperty('--cd-pct', cdPct.toFixed(1));
    this.riteCdNumEl.textContent = cdText;
    this.riteSlotEl.classList.toggle('is-ready', isReady);
    this.riteSlotEl.classList.toggle('is-unready', !isReady);
  }

  private syncCounters(snapshot: HudSnapshot, tier: AstrolabeTier): void {
    const flask = Math.max(0, Math.floor(snapshot.flaskCharges ?? 3));
    const residue = Math.max(0, Math.floor(snapshot.residueCount));
    const key = `${flask}|${residue}|${tier}`;
    if (key === this.prevCountersKey) return;
    this.prevCountersKey = key;

    this.flaskValEl.textContent = String(flask);
    this.residueValEl.textContent = String(residue);
    this.residueSubEl.textContent = tier >= 3 ? '공명 잔재' : '잔재';
  }

  private syncZoneAndTier(snapshot: HudSnapshot, tier: AstrolabeTier): void {
    const roomLabel = snapshot.roomDisplayNameKo ?? ROOM_NAME_MAP.get(snapshot.roomId) ?? snapshot.roomId;
    const canToggle = snapshot.maxUnlockedTier >= 1 || Boolean(snapshot.allowDebugTierToggle);
    const key = `${roomLabel}|${tier}|${snapshot.maxUnlockedTier}|${canToggle ? 1 : 0}`;
    if (key === this.prevZoneKey) return;
    this.prevZoneKey = key;

    this.roomNameEl.textContent = roomLabel;
    this.tierTextEl.textContent = `성좌의 Lv.${tier}`;
    this.tierHintEl.hidden = !canToggle;
    this.tierBadgeEl.classList.toggle('is-toggleable', canToggle);
    this.tierBadgeEl.disabled = !canToggle;
  }

  private syncSkyAlert(snapshot: HudSnapshot, tier: AstrolabeTier): void {
    const stage = snapshot.skyAlertStage;
    const beamActive = Boolean(snapshot.orbitalBeamActive);
    const telegraphPct = Math.round(Math.max(0, Math.min(1, snapshot.orbitalBeamTelegraphRatio ?? 0)) * 100);
    const heatRounded = Math.round(snapshot.skyHeat ?? 0);
    const key = `${stage}|${tier}|${beamActive ? 1 : 0}|${Math.floor(telegraphPct / 10)}|${Math.floor(heatRounded / 5)}`;
    if (key === this.prevSkyKey) return;
    this.prevSkyKey = key;

    this.skyAlertEl.classList.remove('is-grace', 'is-gaze', 'is-pruning');
    this.skyAlertEl.classList.add(`is-${stage}`);
    this.skyIconEl.innerHTML = getSkyIconSvg(stage);

    if (stage === 'grace') {
      this.skyLabelEl.textContent = '은총';
      this.skySubEl.textContent = tier >= 2 ? `대기 안정 · ${heatRounded}%` : '고요한 하늘';
      this.skyDiagEl.textContent = tier >= 3 ? '궤도 침묵' : tier >= 2 ? '대기 안정' : '';
    } else if (stage === 'gaze') {
      this.skyLabelEl.textContent = '응시의 식';
      this.skySubEl.textContent = tier >= 2 ? `전도성 폭우 · ${heatRounded}%` : '먹구름과 푸른 번개';
      this.skyDiagEl.textContent = tier >= 3 ? '표적 추적 중' : tier >= 2 ? '응시 포착' : '';
    } else {
      this.skyLabelEl.textContent = '가지치기의 천벌';
      this.skySubEl.textContent = beamActive
        ? tier >= 2
          ? '직하 열선 투사 중'
          : '하늘의 불기둥 강림'
        : tier >= 2
          ? `열선 집속 ${telegraphPct}%`
          : '천벌이 내려옵니다';
      this.skyDiagEl.textContent = tier >= 2 ? (beamActive ? '열선 투사' : '집속 경보') : '';
    }
  }

  private syncInteractPrompt(prompt: string | null, snapshot: HudSnapshot): void {
    const normalized = prompt ? prompt.trim() : '';
    const device = snapshot.activeDevice ?? 'kbm';
    const isTouch = device === 'touch';
    const cacheKey = `${normalized}|${device}`;
    if (cacheKey === this.prevInteractKey) return;
    this.prevInteractKey = cacheKey;

    if (!normalized) {
      this.interactPromptEl.classList.remove('is-visible', 'is-touch-prompt');
      return;
    }

    const parsed = parseInteractPromptParts(normalized, this.resolveActionLabel('interact', snapshot));
    const displayLabel = isTouch
      ? parsed.label.replace(/\[[^\]]+\]\s*/g, '').replace(/\s{2,}/g, ' ').trim()
      : parsed.label;
    this.interactPromptEl.classList.toggle('is-touch-prompt', isTouch);
    this.interactKeyEl.hidden = isTouch;
    this.interactKeyEl.textContent = isTouch ? '' : parsed.key;
    this.interactLabelEl.textContent = displayLabel;
    this.interactPromptEl.classList.add('is-visible');
  }

  private syncRipostePrompt(prompt: string | null, snapshot: HudSnapshot): void {
    const normalized = prompt ? prompt.trim() : '';
    const device = snapshot.activeDevice ?? 'kbm';
    const isTouch = device === 'touch';
    const cacheKey = `${normalized}|${device}`;
    if (cacheKey === this.prevRiposteKey) return;
    this.prevRiposteKey = cacheKey;

    if (!normalized) {
      this.ripostePromptEl.classList.remove('is-visible', 'is-touch-prompt');
      return;
    }

    const lightKey = this.resolveActionLabel('light_attack', snapshot);
    const parsed = parseInteractPromptParts(normalized, lightKey);
    this.ripostePromptEl.classList.toggle('is-touch-prompt', isTouch);
    this.riposteKeyEl.hidden = isTouch;
    this.riposteKeyEl.textContent = isTouch ? '' : parsed.key;
    this.riposteLabelEl.textContent = stripEnglishSuffix(parsed.label);
    this.ripostePromptEl.classList.add('is-visible');
  }

  private syncBossBar(boss: HudBossSnapshot | null, tier: AstrolabeTier): void {
    if (!boss) {
      if (this.prevBossKey !== 'none') {
        this.prevBossKey = 'none';
        this.bossBarEl.classList.remove('is-visible', 'is-veil-broken', 'is-veil-resisting');
      }
      return;
    }

    const hp = Math.max(0, Math.round(boss.hp));
    const maxHp = Math.max(1, Math.round(boss.maxHp));
    const hasPosture =
      boss.posture !== undefined && boss.maxPosture !== undefined && boss.maxPosture > 0;
    const posturePct = hasPosture ? clampPct(boss.posture!, boss.maxPosture!) : 0;
    const veilBroken = boss.veilBroken;
    const veilResisting = Boolean(boss.veilResisting);
    const brokenRem = Math.max(0, boss.veilBrokenRemainingSec ?? 0);
    const brokenDur = Math.max(0.1, boss.veilBrokenDurationSec ?? 3.0);
    const veilPct = veilBroken
      ? clampPct(brokenRem, brokenDur)
      : clampPct(boss.veilIntegrity, Math.max(1, boss.maxVeil));

    const entry = DIAGNOSTIC_MAP.get(boss.id);
    const resolvedTitle =
      boss.nameKo ??
      (entry
        ? selectTieredText(entry, tier).title
        : tier >= 3
          ? '출입 통제·안전 검사 장치 WARDEN-04'
          : '성문의 수호천사, 아우리엘');

    const key = [
      boss.id,
      resolvedTitle,
      hp,
      maxHp,
      Math.round(posturePct),
      Math.round(veilPct),
      veilBroken ? 1 : 0,
      veilResisting ? 1 : 0,
      brokenRem.toFixed(1),
      boss.phase ?? 1,
      tier,
    ].join('|');

    if (key === this.prevBossKey) return;
    this.prevBossKey = key;

    this.bossBarEl.classList.add('is-visible');
    this.bossBarEl.classList.toggle('is-veil-broken', veilBroken);
    this.bossBarEl.classList.toggle('is-veil-resisting', !veilBroken && veilResisting);

    this.bossNameEl.textContent = resolvedTitle;
    this.bossPhaseEl.hidden = boss.phase !== 2;
    this.bossPhaseEl.textContent = tier >= 2 ? '제2위상 · 과부하 방출' : '제2위상';
    this.bossDiagEl.textContent =
      tier >= 2 ? (veilBroken ? '강철 심핵 노출' : (BOSS_DIAG_TIER2_KO[boss.id] ?? '고위 경비 개체')) : '';

    const hpPct = clampPct(hp, maxHp).toFixed(2);
    this.bossHpNumEl.textContent = `${hp} / ${maxHp}`;
    this.bossHpFillEl.style.width = `${hpPct}%`;
    this.bossHpTrailEl.style.width = `${hpPct}%`;

    if (veilBroken) {
      this.bossVeilLabelEl.textContent =
        tier >= 2 ? '강철 심핵 노출 (피해 1.5×)' : '장막 붕괴 · 약점 노출 (피해 1.5×)';
      this.bossVeilValEl.textContent = `${brokenRem.toFixed(1)}s`;
    } else if (veilResisting) {
      this.bossVeilLabelEl.textContent = tier >= 2 ? '외피 안정화 (저항 중)' : '황금 장막 안정화';
      this.bossVeilValEl.textContent = `${Math.round(veilPct)}%`;
    } else {
      this.bossVeilLabelEl.textContent = tier >= 2 ? '광학 투영 외피' : '황금 장막';
      this.bossVeilValEl.textContent = `${Math.round(veilPct)}%`;
    }

    this.bossVeilFillEl.style.width = `${veilPct.toFixed(2)}%`;
    this.bossPostureFillEl.style.width = `${posturePct.toFixed(2)}%`;
  }

  private syncMute(muted: boolean): void {
    if (this.prevMuted === muted) return;
    this.prevMuted = muted;

    this.muteIconEl.innerHTML = getSpeakerIconSvg(muted);
    this.muteLabelEl.textContent = muted ? '음소거' : '음향';
    this.muteBtnEl.classList.toggle('is-active', muted);
    this.muteBtnEl.setAttribute('aria-pressed', String(muted));
  }

  public showAreaBanner(titleKo: string, subtitleKo = ''): void {
    if (this.destroyed) return;
    if (this.areaBannerTimer !== null) {
      window.clearTimeout(this.areaBannerTimer);
      this.timers.delete(this.areaBannerTimer);
      this.areaBannerTimer = null;
    }

    this.areaBannerTitleEl.textContent = titleKo;
    this.areaBannerSubEl.textContent = subtitleKo;
    this.areaBannerSubEl.hidden = subtitleKo.trim().length === 0;
    this.areaBannerEl.classList.add('is-visible');

    const id = window.setTimeout(() => {
      this.timers.delete(id);
      this.areaBannerTimer = null;
      if (!this.destroyed) {
        this.areaBannerEl.classList.remove('is-visible');
      }
    }, 2400);
    this.timers.add(id);
    this.areaBannerTimer = id;
  }

  public showToast(title: string, body: string, variant: ToastVariant = 'gold'): void {
    if (this.destroyed) return;
    const toast = document.createElement('div');
    toast.className = `ag-toast is-${variant}`;

    const titleEl = document.createElement('div');
    titleEl.className = 'ag-toast-title';
    titleEl.textContent = title;

    const bodyEl = document.createElement('div');
    bodyEl.className = 'ag-toast-body';
    bodyEl.textContent = body;

    toast.append(titleEl, bodyEl);
    this.toastRegionEl.appendChild(toast);

    while (this.toastRegionEl.children.length > 3) {
      this.toastRegionEl.firstElementChild?.remove();
    }

    const id = window.setTimeout(() => {
      this.timers.delete(id);
      toast.remove();
    }, 3600);
    this.timers.add(id);
  }

  public showDeathOverlay(onRespawn: () => void, subtitleKo?: string): void {
    if (this.destroyed) return;
    this.deathCallback = onRespawn;
    if (subtitleKo) {
      this.deathSubEl.textContent = subtitleKo;
    }
    this.deathOverlayEl.classList.add('is-visible');
    this.gamepadNav.snapshotButtons();
    this.gamepadNav.syncFocus(false);
    this.deathBtnEl.focus();
  }

  public hideDeathOverlay(): void {
    this.deathCallback = null;
    this.deathOverlayEl.classList.remove('is-visible');
    this.gamepadNav.clearHighlight();
  }

  public showVictoryBanner(choiceSummary: string, onContinue: () => void, titleKo?: string): void {
    if (this.destroyed) return;
    this.victoryCallback = onContinue;
    if (titleKo) {
      this.victoryTitleEl.textContent = titleKo;
    }
    this.victorySummaryEl.textContent = choiceSummary;
    this.victoryOverlayEl.classList.add('is-visible');
    this.gamepadNav.snapshotButtons();
    this.gamepadNav.syncFocus(false);
    this.victoryBtnEl.focus();
  }

  public hideVictoryBanner(): void {
    this.victoryCallback = null;
    this.victoryOverlayEl.classList.remove('is-visible');
    this.gamepadNav.clearHighlight();
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.gamepadNav.destroy();
    window.removeEventListener('keydown', this.boundKeyDown);
    for (const id of this.timers) {
      window.clearTimeout(id);
    }
    this.timers.clear();
    this.deathCallback = null;
    this.victoryCallback = null;
    this.root.remove();
  }
}
