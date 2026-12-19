import Phaser from 'phaser';
import '../ui/styles/gothic-hud.css';
import classesData from '../data/progression/starting-classes.json';
import weaponsData from '../data/combat/weapons-and-rites.json';
import worldGraphData from '../data/world/world-graph.json';
import { GOTHIC_PALETTE } from '../gameplay/vfx/GothicTileIndices';
import { drawGothicCharacterRig, type RigAttackPhase } from '../gameplay/vfx/GothicVfx';
import { GothicAudioEngine } from '../infrastructure/audio/GothicAudioEngine';
import {
  SaveRepository,
  createDefaultSaveData,
  type SaveGameData,
} from '../infrastructure/save/SaveRepository';
import {
  COMBAT_LAB_SCENE_KEY,
  TITLE_CLASS_SELECT_SCENE_KEY,
} from './BootScene';

export const ROOM_SCENE_KEY = 'RoomScene' as const;
export const AUDIO_REGISTRY_KEY = 'gothicAudioEngine' as const;

export interface RoomSceneStartData {
  readonly classId: string;
  readonly saveData: SaveGameData | null;
  readonly isNewGame: boolean;
}

export interface TitleE2eStateSnapshot {
  readonly scene: typeof TITLE_CLASS_SELECT_SCENE_KEY;
  readonly selectedClassId: string;
  readonly hasSave: boolean;
  readonly astrolabeTier: 0;
}

interface StartingClassRecord {
  readonly id: string;
  readonly nameKo: string;
  readonly nameEn: string;
  readonly archetype: string;
  readonly summary: string;
  readonly baseHp: number;
  readonly baseStamina: number;
  readonly baseMaxInterference: number;
  readonly veilBreakMultiplier: number;
  readonly critMultiplier: number;
  readonly radiationResist: number;
  readonly startingWeaponId: string;
  readonly startingRiteId: string;
  readonly tintHex: string;
}

interface WeaponRecord {
  readonly id: string;
  readonly mythName: string;
  readonly reachPx: number;
  readonly lightAttack: { readonly damage: number; readonly postureDamage: number };
  readonly heavyAttack: { readonly damage: number; readonly postureDamage: number };
}

interface RiteRecord {
  readonly id: string;
  readonly mythName: string;
  readonly interferenceCost: number;
  readonly cooldownFrames: number;
  readonly tier0DescKo: string;
}

interface RoomNameRecord {
  readonly id: string;
  readonly displayNameKo: string;
}

interface EmberParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  alpha: number;
  phase: number;
}

const CLASSES = classesData.classes as readonly StartingClassRecord[];

const WEAPON_MAP = new Map<string, WeaponRecord>(
  (weaponsData.weapons as readonly WeaponRecord[]).map((w) => [w.id, w]),
);

const RITE_MAP = new Map<string, RiteRecord>(
  (weaponsData.ritesAndMiracles as readonly RiteRecord[]).map((r) => [r.id, r]),
);

const ROOM_NAME_MAP = new Map<string, string>(
  (worldGraphData.rooms as readonly RoomNameRecord[]).map((r) => [r.id, r.displayNameKo]),
);

const CLASS_NAME_MAP = new Map<string, string>(CLASSES.map((c) => [c.id, c.nameKo]));

const ARCHETYPE_EPITHET_KO: Readonly<Record<string, string>> = {
  balanced_melee: '균형형 근접 · 정밀 쳐내기',
  faith_miracles: '성가 치유 · 높은 체간 파괴',
  astral_sorcery: '원거리 성술 · 빠른 장막 파쇄',
  reach_posture: '장병 중거리 · 금단의 파열 비술',
  heavy_tank: '중장갑 고행 · 높은 오염 저항',
  agile_crit: '신속 쌍단도 · 치명 일격 특화',
};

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

function writeWindowE2eState(snapshot: TitleE2eStateSnapshot): void {
  if (typeof window === 'undefined') return;
  (window as unknown as { __AFTERGLOW_STATE__?: TitleE2eStateSnapshot }).__AFTERGLOW_STATE__ =
    Object.freeze({ ...snapshot });
}

/**
 * TitleClassSelectScene — Atmospheric Dark Medieval Gothic Title & 6-Class Picker.
 * Pure Tier 0 diegetic presentation (zero sci-fi spoilers) with live animated
 * `drawGothicCharacterRig` pedestal preview, storm-lit Golden Seraph silhouette,
 * full keyboard + mouse controls, and SaveRepository Continue flow.
 */
export class TitleClassSelectScene extends Phaser.Scene {
  private readonly saveRepo = new SaveRepository();
  private audio: GothicAudioEngine | null = null;
  private detachAutoUnlock: (() => void) | null = null;

  private backdropGfx: Phaser.GameObjects.Graphics | null = null;
  private rigGfx: Phaser.GameObjects.Graphics | null = null;
  private embers: EmberParticle[] = [];

  private overlayRoot: HTMLDivElement | null = null;
  private classButtons: HTMLButtonElement[] = [];
  private plateKoEl: HTMLDivElement | null = null;
  private plateEnEl: HTMLDivElement | null = null;
  private summaryEl: HTMLParagraphElement | null = null;
  private statsEl: HTMLDivElement | null = null;
  private loadoutEl: HTMLDivElement | null = null;
  private continueBtnEl: HTMLButtonElement | null = null;
  private continueSubEl: HTMLSpanElement | null = null;

  private selectedIndex = 0;
  private existingSave: SaveGameData | null = null;
  private elapsedSec = 0;
  private showcaseRemainingSec = 0;
  private hasTransitioned = false;
  private boundKeyDown: ((ev: KeyboardEvent) => void) | null = null;

  constructor() {
    super({ key: TITLE_CLASS_SELECT_SCENE_KEY });
  }

  public init(): void {
    this.selectedIndex = 0;
    this.existingSave = this.saveRepo.load();
    this.elapsedSec = 0;
    this.showcaseRemainingSec = 0.45;
    this.hasTransitioned = false;
    this.classButtons = [];
    this.embers = [];

    if (this.existingSave) {
      const savedIdx = CLASSES.findIndex((c) => c.id === this.existingSave?.classId);
      if (savedIdx >= 0) {
        this.selectedIndex = savedIdx;
      }
    }
  }

  public create(): void {
    const { width, height } = this.scale;
    this.cameras.main.setBackgroundColor('#0d0c11');

    // Share a single GothicAudioEngine across Title -> RoomScene so the bell toll rings out cleanly
    const existingAudio = this.registry.get(AUDIO_REGISTRY_KEY) as GothicAudioEngine | undefined;
    this.audio = existingAudio ?? new GothicAudioEngine();
    if (!existingAudio) {
      this.registry.set(AUDIO_REGISTRY_KEY, this.audio);
    }
    this.detachAutoUnlock = this.audio.attachAutoUnlock();

    this.initEmbers(width, height);
    this.backdropGfx = this.add.graphics().setDepth(1);
    this.rigGfx = this.add.graphics().setDepth(5);

    this.mountOverlay();
    this.renderSelectedClass();
    this.bindKeyboardControls();
    this.drawBackdrop(width, height, 0);
    this.drawCharacterPreview(width, height, 0);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.cleanupScene();
    });
  }

  public override update(_time: number, delta: number): void {
    const dtSec = Math.min(0.05, Math.max(0.001, delta / 1000));
    this.elapsedSec += dtSec;
    if (this.showcaseRemainingSec > 0) {
      this.showcaseRemainingSec = Math.max(0, this.showcaseRemainingSec - dtSec);
    }

    const { width, height } = this.scale;
    this.stepEmbers(dtSec, width, height);
    this.drawBackdrop(width, height, this.elapsedSec);
    this.drawCharacterPreview(width, height, this.elapsedSec);
  }

  private initEmbers(width: number, height: number): void {
    this.embers = [];
    const count = 34;
    for (let i = 0; i < count; i += 1) {
      const seed = (i * 137.5) % 100;
      this.embers.push({
        x: ((i * 73 + 41) % width),
        y: ((i * 97 + 29) % height),
        vx: -8 + ((seed % 16) - 8) * 0.9,
        vy: -(16 + (i % 6) * 6),
        radius: 1.2 + (i % 3) * 0.65,
        alpha: 0.25 + (i % 5) * 0.12,
        phase: i * 0.7,
      });
    }
  }

  private stepEmbers(dtSec: number, width: number, height: number): void {
    for (const ember of this.embers) {
      ember.x += (ember.vx + Math.sin(this.elapsedSec * 1.8 + ember.phase) * 9) * dtSec;
      ember.y += ember.vy * dtSec;
      if (ember.y < -12) {
        ember.y = height + 10;
        ember.x = ((ember.x + 193) % width + width) % width;
      }
      if (ember.x < -12) ember.x = width + 8;
      if (ember.x > width + 12) ember.x = -8;
    }
  }

  private drawBackdrop(width: number, height: number, t: number): void {
    const g = this.backdropGfx;
    if (!g) return;
    g.clear();

    // Storm-lit obsidian cathedral sky bands
    g.fillStyle(0x09080e, 1);
    g.fillRect(0, 0, width, height);
    g.fillStyle(0x111019, 0.85);
    g.fillRect(0, Math.round(height * 0.22), width, Math.round(height * 0.45));
    g.fillStyle(0x181620, 0.65);
    g.fillRect(0, Math.round(height * 0.56), width, Math.round(height * 0.44));

    // Distant atmospheric storm clouds & faint lightning pulse
    const stormPulse = Math.max(0, Math.sin(t * 0.45) * Math.sin(t * 2.1 - 0.8));
    const seraphX = Math.round(width * 0.22);
    const seraphY = Math.round(height * 0.34);

    g.fillStyle(0xb89352, 0.04 + stormPulse * 0.05);
    g.fillCircle(seraphX, seraphY, 210);
    g.fillStyle(0xd4a24c, 0.05 + stormPulse * 0.06);
    g.fillCircle(seraphX, seraphY, 125);

    // Subtle Golden Seraph silhouette high in the storm clouds (pure mythic Tier 0 silhouette)
    const wingBeat = Math.sin(t * 1.15) * 9;
    const haloAlpha = 0.22 + stormPulse * 0.14;
    g.lineStyle(1.6, GOTHIC_PALETTE.tarnishedGold, haloAlpha);
    g.strokeCircle(seraphX, seraphY - 32, 34);
    g.lineStyle(1, GOTHIC_PALETTE.radiantGold, haloAlpha * 0.75);
    g.strokeCircle(seraphX, seraphY - 32, 52);

    // Six sculpted golden seraph wing silhouettes
    for (const side of [-1, 1] as const) {
      const wingTiers: ReadonlyArray<readonly [number, number, number]> = [
        [-28, 128, -54],
        [-10, 150, -14],
        [10, 118, 28],
      ];
      wingTiers.forEach(([yOff, span, lift], idx) => {
        const wAlpha = (0.14 - idx * 0.025) + stormPulse * 0.06;
        g.fillStyle(GOTHIC_PALETTE.tarnishedGold, wAlpha);
        g.beginPath();
        g.moveTo(seraphX + side * 12, seraphY + yOff);
        g.lineTo(seraphX + side * (span * 0.62), seraphY + yOff + lift * 0.6 + wingBeat * 0.6);
        g.lineTo(seraphX + side * span, seraphY + yOff + lift + wingBeat);
        g.lineTo(seraphX + side * (span * 0.52), seraphY + yOff + 22);
        g.closePath();
        g.fillPath();
      });
    }

    // Distant gothic cathedral spire silhouettes along horizon
    const horizonY = Math.round(height * 0.72);
    g.fillStyle(0x0c0b11, 0.92);
    g.fillRect(0, horizonY, width, height - horizonY);
    const spires: ReadonlyArray<readonly [number, number, number]> = [
      [0.06, 62, 165],
      [0.14, 46, 120],
      [0.22, 74, 215],
      [0.31, 48, 130],
      [0.39, 54, 150],
    ];
    for (const [rx, sw, sh] of spires) {
      const sx = Math.round(width * rx);
      g.fillStyle(0x0e0d15, 0.94);
      g.fillRect(sx - sw * 0.35, horizonY - sh * 0.62, sw * 0.7, sh * 0.62);
      g.fillTriangle(sx - sw * 0.42, horizonY - sh * 0.62, sx + sw * 0.42, horizonY - sh * 0.62, sx, horizonY - sh);
    }

    // Weathered Gothic stone pedestal on left-center stage for the live class rig
    const pedX = Math.round(width * 0.22);
    const pedTopY = Math.round(height * 0.73);

    // Warm altar brazier glow behind hero pedestal
    const candleFlicker = 0.88 + Math.sin(t * 6.5) * 0.12;
    g.fillStyle(0xd4a24c, 0.08 * candleFlicker);
    g.fillCircle(pedX, pedTopY - 68, 120);
    g.fillStyle(0xffa64d, 0.05 * candleFlicker);
    g.fillCircle(pedX, pedTopY - 46, 72);

    // Stepped ashlar stone plinth
    g.fillStyle(0x1b1a23, 1);
    g.fillRect(pedX - 118, pedTopY, 236, 18);
    g.fillStyle(0x131219, 1);
    g.fillRect(pedX - 140, pedTopY + 18, 280, 30);
    g.lineStyle(1.5, 0xb89352, 0.72);
    g.lineBetween(pedX - 118, pedTopY, pedX + 118, pedTopY);
    g.lineStyle(1, 0x7c6134, 0.5);
    g.strokeRect(pedX - 118, pedTopY, 236, 18);

    // Drifting golden cathedral embers
    for (const ember of this.embers) {
      const twinkle = 0.65 + 0.35 * Math.sin(t * 4.5 + ember.phase);
      g.fillStyle(GOTHIC_PALETTE.radiantGold, ember.alpha * twinkle);
      g.fillCircle(ember.x, ember.y, ember.radius);
    }
  }

  private drawCharacterPreview(width: number, height: number, t: number): void {
    const g = this.rigGfx;
    if (!g) return;
    g.clear();

    const selected = this.getSelectedClass();
    const pedX = Math.round(width * 0.22);
    const pedTopY = Math.round(height * 0.73);

    // Soft grounded shadow ellipse on the stone plinth
    g.fillStyle(0x050508, 0.72);
    g.fillEllipse(pedX, pedTopY + 2, 92, 18);

    // Crisp weapon flourish animation right after selecting a class
    let attackPhase: RigAttackPhase = 'none';
    let attackProgress = 0;
    if (this.showcaseRemainingSec > 0) {
      const elapsed = 0.45 - this.showcaseRemainingSec;
      if (elapsed < 0.14) {
        attackPhase = 'startup';
        attackProgress = elapsed / 0.14;
      } else if (elapsed < 0.26) {
        attackPhase = 'active';
        attackProgress = (elapsed - 0.14) / 0.12;
      } else {
        attackPhase = 'recovery';
        attackProgress = (elapsed - 0.26) / 0.19;
      }
    }

    drawGothicCharacterRig(g, {
      x: pedX,
      y: pedTopY,
      classId: selected.id,
      facing: 1,
      timeSec: t,
      vx: 0,
      vy: 0,
      onGround: true,
      attackPhase,
      attackKind: 'heavy',
      attackProgress,
      anchor: 'bottom',
      scale: 2.05,
    });
  }

  private mountOverlay(): void {
    const container = document.getElementById('game') ?? document.body;
    const root = document.createElement('div');
    root.className = 'ag-ui-root theme-tier-0';
    root.dataset.uiStyle = 'gothic_parchment';

    root.innerHTML = `
      <div class="ag-title-overlay" data-el="title-overlay">
        <header class="ag-title-topbar">
          <div class="ag-title-brand">
            <h1 class="ag-title-heading">잔광 — 천궁의 울타리</h1>
            <div class="ag-title-sub">AFTERGLOW : GILDED ENCLOSURE</div>
          </div>
          <button type="button" class="ag-title-lab-btn" data-testid="btn-combat-lab">
            전투 실험실 (Combat Lab)
          </button>
        </header>

        <div class="ag-title-main">
          <div class="ag-title-stage" aria-hidden="true">
            <div class="ag-title-pedestal-plate">
              <div class="ag-title-plate-ko" data-el="plate-ko"></div>
              <div class="ag-title-plate-en" data-el="plate-en"></div>
            </div>
          </div>

          <section class="ag-frame ag-title-panel" aria-label="순례자 출신 선택">
            <div class="ag-title-panel-head">
              <span class="ag-title-panel-label">출신 선택 · 여섯 순례자의 길</span>
              <span class="ag-title-panel-hint">종루 마을 접지 제단에서도 자유롭게 전환 가능</span>
            </div>

            <div class="ag-title-class-grid" data-el="class-grid" role="radiogroup" aria-label="시작 출신 목록"></div>

            <div class="ag-title-dossier">
              <p class="ag-title-summary" data-el="class-summary"></p>
              <div class="ag-title-stats" data-el="class-stats"></div>
              <div class="ag-title-loadout" data-el="class-loadout"></div>
            </div>

            <div class="ag-title-actions">
              <button type="button" class="ag-btn is-primary ag-title-cta" data-testid="btn-start-journey">
                여정 시작 (Start Journey)
              </button>
              <button type="button" class="ag-btn ag-title-continue" data-testid="btn-continue-journey">
                <span>여정 이어하기 (Continue)</span>
                <span class="ag-title-continue-sub" data-el="continue-sub">저장된 기록 없음</span>
              </button>
            </div>

            <div class="ag-title-footer-hint">
              <span>[A·D / ←·→ / 1–6] 출신 선택 · [Enter / Space] 여정 시작</span>
              <span>종루 마을에서 시작</span>
            </div>
          </section>
        </div>
      </div>
    `;

    container.appendChild(root);
    this.overlayRoot = root;

    this.plateKoEl = root.querySelector<HTMLDivElement>('[data-el="plate-ko"]');
    this.plateEnEl = root.querySelector<HTMLDivElement>('[data-el="plate-en"]');
    this.summaryEl = root.querySelector<HTMLParagraphElement>('[data-el="class-summary"]');
    this.statsEl = root.querySelector<HTMLDivElement>('[data-el="class-stats"]');
    this.loadoutEl = root.querySelector<HTMLDivElement>('[data-el="class-loadout"]');
    this.continueBtnEl = root.querySelector<HTMLButtonElement>('[data-testid="btn-continue-journey"]');
    this.continueSubEl = root.querySelector<HTMLSpanElement>('[data-el="continue-sub"]');

    const classGrid = root.querySelector<HTMLDivElement>('[data-el="class-grid"]');
    if (classGrid) {
      this.classButtons = CLASSES.map((cls, idx) => {
        const weapon = WEAPON_MAP.get(cls.startingWeaponId);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ag-title-class-btn';
        btn.setAttribute('role', 'radio');
        btn.dataset.classId = cls.id;
        btn.dataset.testid = `class-card-${cls.id}`;

        btn.innerHTML = `
          <div class="ag-title-class-emblem">${getClassEmblemSvg(cls.id)}</div>
          <div class="ag-title-class-meta">
            <div class="ag-title-class-top">
              <span class="ag-keycap">${idx + 1}</span>
              <span class="ag-title-class-name">${cls.nameKo}</span>
            </div>
            <div class="ag-title-class-weapon">${weapon?.mythName ?? cls.startingWeaponId}</div>
          </div>
        `;

        btn.addEventListener('click', () => {
          this.selectClassByIndex(idx);
        });

        classGrid.appendChild(btn);
        return btn;
      });
    }

    const startBtn = root.querySelector<HTMLButtonElement>('[data-testid="btn-start-journey"]');
    startBtn?.addEventListener('click', () => {
      this.startNewJourney();
    });

    this.continueBtnEl?.addEventListener('click', () => {
      this.continueJourney();
    });

    const labBtn = root.querySelector<HTMLButtonElement>('[data-testid="btn-combat-lab"]');
    labBtn?.addEventListener('click', () => {
      this.openCombatLab();
    });

    this.syncContinueButton();
  }

  private syncContinueButton(): void {
    const hasSave = this.existingSave !== null;
    if (this.continueBtnEl) {
      this.continueBtnEl.disabled = !hasSave;
    }
    if (this.continueSubEl) {
      if (this.existingSave) {
        const savedRoom =
          ROOM_NAME_MAP.get(this.existingSave.roomId) ?? this.existingSave.roomId;
        const savedClass =
          CLASS_NAME_MAP.get(this.existingSave.classId) ?? this.existingSave.classId;
        this.continueSubEl.textContent = `${savedClass} · ${savedRoom}`;
      } else {
        this.continueSubEl.textContent = '저장된 기록 없음';
      }
    }
  }

  private getSelectedClass(): StartingClassRecord {
    return CLASSES[this.selectedIndex] ?? CLASSES[0]!;
  }

  private selectClassByIndex(index: number): void {
    const normalized = ((index % CLASSES.length) + CLASSES.length) % CLASSES.length;
    if (normalized === this.selectedIndex) {
      this.showcaseRemainingSec = 0.45;
      return;
    }
    this.selectedIndex = normalized;
    this.showcaseRemainingSec = 0.45;
    this.audio?.unlock();
    this.audio?.playSlash(
      this.getSelectedClass().id === 'leaden_penitent' ? 'heavy' : 'light',
    );
    this.renderSelectedClass();
  }

  private renderSelectedClass(): void {
    const selected = this.getSelectedClass();
    const weapon = WEAPON_MAP.get(selected.startingWeaponId);
    const rite = RITE_MAP.get(selected.startingRiteId);

    this.classButtons.forEach((btn, idx) => {
      const active = idx === this.selectedIndex;
      btn.classList.toggle('is-selected', active);
      btn.setAttribute('aria-checked', String(active));
    });

    if (this.plateKoEl) {
      this.plateKoEl.textContent = selected.nameKo;
    }
    if (this.plateEnEl) {
      const epithet = ARCHETYPE_EPITHET_KO[selected.archetype] ?? selected.nameEn;
      this.plateEnEl.textContent = `${selected.nameEn} · ${epithet}`;
    }
    if (this.summaryEl) {
      this.summaryEl.textContent = selected.summary;
    }

    if (this.statsEl) {
      const radPct = Math.round(selected.radiationResist * 100);
      const hpBar = Math.min(100, Math.round((selected.baseHp / 140) * 100));
      const stamBar = Math.min(100, Math.round((selected.baseStamina / 130) * 100));
      const resBar = Math.min(100, Math.round((selected.baseMaxInterference / 135) * 100));
      const radBar = Math.min(100, Math.round((radPct / 65) * 100));

      this.statsEl.innerHTML = `
        <div class="ag-title-stat">
          <div class="ag-title-stat-row">
            <span class="ag-title-stat-label">생명력</span>
            <span class="ag-title-stat-val">${selected.baseHp}</span>
          </div>
          <div class="ag-title-stat-bar"><div class="ag-title-stat-fill is-hp" style="width:${hpBar}%"></div></div>
        </div>
        <div class="ag-title-stat">
          <div class="ag-title-stat-row">
            <span class="ag-title-stat-label">기력</span>
            <span class="ag-title-stat-val">${selected.baseStamina}</span>
          </div>
          <div class="ag-title-stat-bar"><div class="ag-title-stat-fill is-stam" style="width:${stamBar}%"></div></div>
        </div>
        <div class="ag-title-stat">
          <div class="ag-title-stat-row">
            <span class="ag-title-stat-label">신앙 공명</span>
            <span class="ag-title-stat-val">${selected.baseMaxInterference}</span>
          </div>
          <div class="ag-title-stat-bar"><div class="ag-title-stat-fill is-res" style="width:${resBar}%"></div></div>
        </div>
        <div class="ag-title-stat">
          <div class="ag-title-stat-row">
            <span class="ag-title-stat-label">오염 저항</span>
            <span class="ag-title-stat-val">${radPct}%</span>
          </div>
          <div class="ag-title-stat-bar"><div class="ag-title-stat-fill is-rad" style="width:${radBar}%"></div></div>
        </div>
      `;
    }

    if (this.loadoutEl) {
      const weaponDesc = weapon
        ? `사거리 ${weapon.reachPx}px · 약 ${weapon.lightAttack.damage} / 강 ${weapon.heavyAttack.damage} · 치명 ×${selected.critMultiplier.toFixed(2)}`
        : '';
      const riteCdSec = rite ? (rite.cooldownFrames / 60).toFixed(1) : '3.0';
      const riteMeta = rite
        ? `${rite.tier0DescKo} (공명 소모 ${rite.interferenceCost} · 재사용 ${riteCdSec}초)`
        : '';

      this.loadoutEl.innerHTML = `
        <div class="ag-title-gear-box">
          <span class="ag-title-gear-kicker">시작 무장</span>
          <span class="ag-title-gear-name">${weapon?.mythName ?? selected.startingWeaponId}</span>
          <span class="ag-title-gear-desc">${weaponDesc}</span>
        </div>
        <div class="ag-title-gear-box">
          <span class="ag-title-gear-kicker">시작 기도 · 비술 [Q]</span>
          <span class="ag-title-gear-name">${rite?.mythName ?? selected.startingRiteId}</span>
          <span class="ag-title-gear-desc">${riteMeta}</span>
        </div>
      `;
    }

    writeWindowE2eState({
      scene: TITLE_CLASS_SELECT_SCENE_KEY,
      selectedClassId: selected.id,
      hasSave: this.existingSave !== null,
      astrolabeTier: 0,
    });
  }

  private bindKeyboardControls(): void {
    this.boundKeyDown = (ev: KeyboardEvent): void => {
      if (this.hasTransitioned) return;
      if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLTextAreaElement) return;

      if (ev.key === 'ArrowLeft' || ev.key === 'a' || ev.key === 'A') {
        ev.preventDefault();
        this.selectClassByIndex(this.selectedIndex - 1);
      } else if (ev.key === 'ArrowRight' || ev.key === 'd' || ev.key === 'D') {
        ev.preventDefault();
        this.selectClassByIndex(this.selectedIndex + 1);
      } else if (ev.key >= '1' && ev.key <= '6') {
        ev.preventDefault();
        this.selectClassByIndex(Number(ev.key) - 1);
      } else if (ev.key === 'Enter' || ev.key === ' ') {
        const activeEl = document.activeElement as HTMLElement | null;
        if (activeEl?.dataset.testid === 'btn-continue-journey' && this.existingSave) {
          ev.preventDefault();
          this.continueJourney();
          return;
        }
        if (activeEl?.dataset.testid === 'btn-combat-lab') {
          ev.preventDefault();
          this.openCombatLab();
          return;
        }
        ev.preventDefault();
        this.startNewJourney();
      }
    };

    window.addEventListener('keydown', this.boundKeyDown);
  }

  private startNewJourney(): void {
    if (this.hasTransitioned) return;
    this.hasTransitioned = true;

    const selected = this.getSelectedClass();
    this.audio?.unlock();
    this.audio?.playBellToll(1.0);

    const freshSave = createDefaultSaveData({
      classId: selected.id,
      roomId: 'H01_BELLWETHER_HUB',
      doorId: 'spawn_hub',
      checkpointRoomId: 'H01_BELLWETHER_HUB',
      hp: selected.baseHp,
      maxHp: selected.baseHp,
      astrolabeTier: 0,
      maxUnlockedTier: 0,
      skyAlertStage: 'grace',
      skyHeat: 0,
      l07Choice: 'none',
      factions: {
        ash_friars: 10,
        glasswrights: 5,
        see_of_the_choir: 0,
        the_unbound: 0,
      },
    });
    this.saveRepo.save(freshSave);

    const payload: RoomSceneStartData = {
      classId: selected.id,
      saveData: null,
      isNewGame: true,
    };
    this.scene.start(ROOM_SCENE_KEY, payload);
  }

  private continueJourney(): void {
    if (this.hasTransitioned) return;
    const loaded = this.saveRepo.load();
    if (!loaded) {
      this.existingSave = null;
      this.syncContinueButton();
      return;
    }

    this.hasTransitioned = true;
    this.audio?.unlock();
    this.audio?.playBellToll(0.92);

    const payload: RoomSceneStartData = {
      classId: loaded.classId,
      saveData: loaded,
      isNewGame: false,
    };
    this.scene.start(ROOM_SCENE_KEY, payload);
  }

  private openCombatLab(): void {
    if (this.hasTransitioned) return;
    this.hasTransitioned = true;
    this.scene.start(COMBAT_LAB_SCENE_KEY);
  }

  private cleanupScene(): void {
    if (this.boundKeyDown) {
      window.removeEventListener('keydown', this.boundKeyDown);
      this.boundKeyDown = null;
    }
    if (this.detachAutoUnlock) {
      this.detachAutoUnlock();
      this.detachAutoUnlock = null;
    }
    if (this.overlayRoot) {
      this.overlayRoot.remove();
      this.overlayRoot = null;
    }
    this.classButtons = [];
    this.backdropGfx = null;
    this.rigGfx = null;
  }
}
