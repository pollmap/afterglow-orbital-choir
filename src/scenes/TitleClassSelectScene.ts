import Phaser from 'phaser';
import '../ui/styles/gothic-hud.css';
import classesData from '../data/progression/starting-classes.json';
import weaponsData from '../data/combat/weapons-and-rites.json';
import worldGraphData from '../data/world/world-graph.json';
import {
  getPlayerAnimKey,
  getPlayerTextureKey,
  TITLE_KEY_ART_ASSET,
} from '../gameplay/vfx/GothicTileIndices';
import { rebindAction, type TouchControlsMode } from '../domain/input/InputActions';
import { GothicAudioEngine } from '../infrastructure/audio/GothicAudioEngine';
import { InputBindingsRepository } from '../infrastructure/input/InputBindingsRepository';
import {
  SaveRepository,
  createDefaultSaveData,
  type SaveGameData,
} from '../infrastructure/save/SaveRepository';
import { SettingsModal, type SettingsModalContext } from '../ui/SettingsModal';
import { GamepadUiNav } from '../ui/GamepadUiNav';
import {
  COMBAT_LAB_SCENE_KEY,
  TITLE_CLASS_SELECT_SCENE_KEY,
} from './BootScene';

export const ROOM_SCENE_KEY = 'RoomScene' as const;
export const AUDIO_REGISTRY_KEY = 'gothicAudioEngine' as const;
const REDUCE_SHAKE_STORAGE_KEY = 'afterglow_v4_reduce_shake_v1';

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
  readonly activeDevice: 'kbm' | 'gamepad' | 'touch';
  readonly touchUiVisible: boolean;
  readonly isFloating: boolean;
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
    // Ignore private storage errors
  }
}

function detectTouchViewport(mode: TouchControlsMode, touchObserved: boolean): boolean {
  if (mode === 'always') return true;
  if (mode === 'off') return false;
  if (typeof window === 'undefined') return false;
  const coarse =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const maxTouch = typeof navigator !== 'undefined' && (navigator.maxTouchPoints ?? 0) > 0;
  const narrow = window.innerWidth <= 960 || window.innerHeight <= 540;
  return Boolean(coarse || maxTouch || touchObserved || narrow);
}

/**
 * TitleClassSelectScene — Atmospheric Dark Medieval Gothic Title & 6-Class Picker.
 * Features cover-scaled `title_seraph_key` key art, real animated hero `Phaser.GameObjects.Sprite`
 * previews, floating ember particles, `SettingsModal` keybind/audio configuration,
 * and `SaveRepository` Continue flow.
 */
export class TitleClassSelectScene extends Phaser.Scene {
  private readonly saveRepo = new SaveRepository();
  private readonly bindingsRepo = new InputBindingsRepository();
  private audio: GothicAudioEngine | null = null;
  private detachAutoUnlock: (() => void) | null = null;

  private keyArtImage: Phaser.GameObjects.Image | null = null;
  private previewSprite: Phaser.GameObjects.Sprite | null = null;
  private previewHalo: Phaser.GameObjects.Image | null = null;
  private emberEmitter: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  private settingsModal: SettingsModal | null = null;
  private gamepadNav: GamepadUiNav | null = null;

  private overlayRoot: HTMLDivElement | null = null;
  private titleOverlayEl: HTMLDivElement | null = null;
  private classButtons: HTMLButtonElement[] = [];
  private plateKoEl: HTMLDivElement | null = null;
  private plateEnEl: HTMLDivElement | null = null;
  private summaryEl: HTMLParagraphElement | null = null;
  private statsEl: HTMLDivElement | null = null;
  private loadoutEl: HTMLDivElement | null = null;
  private continueBtnEl: HTMLButtonElement | null = null;
  private continueSubEl: HTMLSpanElement | null = null;
  private footerKeysEl: HTMLSpanElement | null = null;

  private selectedIndex = 0;
  private existingSave: SaveGameData | null = null;
  private hasTransitioned = false;
  private reduceShake = false;
  private touchControlsMode: TouchControlsMode = 'auto';
  private touchObserved = false;
  private activeDevice: 'kbm' | 'gamepad' | 'touch' = 'kbm';
  private boundKeyDown: ((ev: KeyboardEvent) => void) | null = null;
  private boundPointerDown: ((ev: PointerEvent) => void) | null = null;
  private boundTouchStart: (() => void) | null = null;
  private boundResize: ((gameSize: Phaser.Structs.Size) => void) | null = null;

  constructor() {
    super({ key: TITLE_CLASS_SELECT_SCENE_KEY });
  }

  public init(): void {
    this.selectedIndex = 0;
    this.existingSave = this.saveRepo.load();
    this.hasTransitioned = false;
    this.reduceShake = loadReduceShake();
    this.touchControlsMode = this.bindingsRepo.loadTouchControlsMode();
    this.touchObserved =
      typeof navigator !== 'undefined' && (navigator.maxTouchPoints ?? 0) > 0;
    this.activeDevice = this.isTouchViewport() ? 'touch' : 'kbm';
    this.classButtons = [];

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

    const existingAudio = this.registry.get(AUDIO_REGISTRY_KEY) as GothicAudioEngine | undefined;
    this.audio = existingAudio ?? new GothicAudioEngine();
    if (!existingAudio) {
      this.registry.set(AUDIO_REGISTRY_KEY, this.audio);
    }
    this.detachAutoUnlock = this.audio.attachAutoUnlock();
    this.audio.setMusicState('title', 1.0);

    this.createKeyArtAndStage(width, height);
    this.mountOverlay();
    this.settingsModal = new SettingsModal({
      container: this.overlayRoot ?? document.body,
      onUiHover: () => this.audio?.playUiHover(),
      onUiConfirm: () => this.audio?.playUiConfirm(),
    });

    this.renderSelectedClass(false);
    this.syncTouchUiDisplay();
    this.bindKeyboardControls();
    this.bindPointerDeviceTracking();
    this.bindGamepadNavigation();

    this.boundResize = (gameSize: Phaser.Structs.Size): void => {
      this.layoutTitleStage(gameSize.width, gameSize.height);
      this.syncTouchUiDisplay();
      this.publishStateSnapshot();
    };
    this.scale.on(Phaser.Scale.Events.RESIZE, this.boundResize);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.cleanupScene();
    });
  }

  private createKeyArtAndStage(width: number, height: number): void {
    if (this.textures.exists(TITLE_KEY_ART_ASSET.key)) {
      this.keyArtImage = this.add
        .image(width * 0.5, height * 0.5, TITLE_KEY_ART_ASSET.key)
        .setOrigin(0.5, 0.5)
        .setDepth(1);
    }

    if (this.textures.exists('seraph_halo')) {
      this.previewHalo = this.add
        .image(width * 0.21, height * 0.68, 'seraph_halo')
        .setOrigin(0.5, 0.5)
        .setDepth(3)
        .setAlpha(0.24)
        .setScale(0.92);
    }

    const initialClass = this.getSelectedClass();
    const texKey = getPlayerTextureKey(initialClass.id);
    if (this.textures.exists(texKey)) {
      this.previewSprite = this.add
        .sprite(width * 0.21, height * 0.805, texKey)
        .setOrigin(0.5, 0.92)
        .setScale(2.15)
        .setDepth(6);
    }

    if (this.textures.exists('particle_ember')) {
      this.emberEmitter = this.add.particles(0, 0, 'particle_ember', {
        x: { min: 0, max: width },
        y: height + 10,
        lifespan: 4200,
        speedY: { min: -58, max: -22 },
        speedX: { min: -14, max: 14 },
        scale: { start: 0.45, end: 0.08 },
        alpha: { start: 0.65, end: 0 },
        frequency: 150,
        quantity: 1,
      });
      this.emberEmitter.setDepth(4);
    }

    this.layoutTitleStage(width, height);
  }

  private layoutTitleStage(width: number, height: number): void {
    if (this.keyArtImage) {
      const texImg = this.textures.get(TITLE_KEY_ART_ASSET.key).getSourceImage() as {
        width?: number;
        height?: number;
      };
      const texW = Math.max(1, texImg?.width ?? 1280);
      const texH = Math.max(1, texImg?.height ?? 720);
      // Exact cover framing preserves the Cathedral & Golden Seraph across landscape and portrait aspect ratios
      const coverScale = Math.max(width / texW, height / texH);
      this.keyArtImage.setPosition(width * 0.5, height * 0.5).setScale(coverScale);
    }

    const isPortrait = width < height;
    const isCompactLandscape = !isPortrait && height <= 520;
    const pedX = isPortrait
      ? Math.round(width * 0.5)
      : Math.round(width * (isCompactLandscape ? 0.17 : 0.21));
    const pedTopY = isPortrait
      ? Math.round(Math.min(height * 0.27, Math.max(185, height * 0.25)))
      : Math.round(height * (isCompactLandscape ? 0.78 : 0.805));
    const spriteScale = isPortrait ? 1.56 : isCompactLandscape ? 1.65 : 2.15;
    const haloScale = isPortrait ? 0.7 : isCompactLandscape ? 0.74 : 0.92;
    const haloOffsetY = isPortrait ? 58 : isCompactLandscape ? 64 : 84;

    this.previewSprite?.setPosition(pedX, pedTopY).setScale(spriteScale);
    this.previewHalo?.setPosition(pedX, pedTopY - haloOffsetY).setScale(haloScale);
    this.emberEmitter?.updateConfig({
      x: { min: 0, max: width },
      y: height + 10,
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
          <div class="ag-title-topbar-actions">
            <button type="button" class="ag-title-lab-btn" data-testid="btn-title-settings" data-gp-key="title-settings">
              설정 / 조작
            </button>
            <button type="button" class="ag-title-lab-btn" data-testid="btn-combat-lab" data-gp-key="title-lab">
              전투 실험실 (Combat Lab)
            </button>
          </div>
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
              <span data-el="title-footer-keys">[A·D / ←·→ / 1–6] 출신 선택 · [Enter / Space] 여정 시작</span>
              <span>종루 마을에서 시작</span>
            </div>
          </section>
        </div>
      </div>
    `;

    container.appendChild(root);
    this.overlayRoot = root;
    this.titleOverlayEl = root.querySelector<HTMLDivElement>('[data-el="title-overlay"]');

    this.plateKoEl = root.querySelector<HTMLDivElement>('[data-el="plate-ko"]');
    this.plateEnEl = root.querySelector<HTMLDivElement>('[data-el="plate-en"]');
    this.summaryEl = root.querySelector<HTMLParagraphElement>('[data-el="class-summary"]');
    this.statsEl = root.querySelector<HTMLDivElement>('[data-el="class-stats"]');
    this.loadoutEl = root.querySelector<HTMLDivElement>('[data-el="class-loadout"]');
    this.continueBtnEl = root.querySelector<HTMLButtonElement>('[data-testid="btn-continue-journey"]');
    this.continueSubEl = root.querySelector<HTMLSpanElement>('[data-el="continue-sub"]');
    this.footerKeysEl = root.querySelector<HTMLSpanElement>('[data-el="title-footer-keys"]');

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
        btn.dataset.gpKey = `class:${cls.id}`;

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

    root.querySelector<HTMLButtonElement>('[data-testid="btn-start-journey"]')?.addEventListener('click', () => {
      this.startNewJourney();
    });

    this.continueBtnEl?.addEventListener('click', () => {
      this.continueJourney();
    });

    root.querySelector<HTMLButtonElement>('[data-testid="btn-combat-lab"]')?.addEventListener('click', () => {
      this.openCombatLab();
    });

    root.querySelector<HTMLButtonElement>('[data-testid="btn-title-settings"]')?.addEventListener('click', () => {
      this.openSettings();
    });

    this.syncContinueButton();
  }

  private openSettings(): void {
    if (!this.settingsModal) return;
    this.audio?.unlock();
    this.audio?.playUiConfirm();
    const settingsCtx: SettingsModalContext = {
      bindings: this.bindingsRepo.load(),
      masterVolume: this.audio?.getMasterVolume() ?? 0.68,
      muted: this.audio?.isMuted() ?? false,
      reduceShake: this.reduceShake,
      touchControlsMode: this.touchControlsMode,
      activeDevice: this.activeDevice,
      onTouchControlsModeChange: (mode) => {
        this.touchControlsMode = mode;
        this.bindingsRepo.saveTouchControlsMode(mode);
        this.syncTouchUiDisplay();
        this.renderSelectedClass(false);
        this.audio?.playUiConfirm();
      },
      onRebind: (action, source) => {
        const next = rebindAction(this.bindingsRepo.load(), action, source);
        this.bindingsRepo.save(next);
        this.audio?.playUiConfirm();
        return next;
      },
      onResetBindings: () => {
        const next = this.bindingsRepo.resetToDefaults();
        this.audio?.playUiConfirm();
        return next;
      },
      onVolumeChange: (vol) => {
        this.audio?.setMasterVolume(vol);
      },
      onToggleMute: () => {
        return this.audio?.toggleMute() ?? false;
      },
      onToggleReduceShake: (reduce) => {
        this.reduceShake = reduce;
        saveReduceShake(reduce);
      },
      onClose: () => {
        this.audio?.playUiHover();
      },
    };
    this.settingsModal.open(settingsCtx);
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
      this.playPreviewFlourish(this.getSelectedClass().id);
      return;
    }
    this.selectedIndex = normalized;
    this.audio?.unlock();
    this.audio?.playSlash(
      this.getSelectedClass().id === 'leaden_penitent' ? 'heavy' : 'light',
    );
    this.renderSelectedClass(true);
  }

  private getStageTargetScales(): { sprite: number; halo: number } {
    const w = this.scale.width || 1280;
    const h = this.scale.height || 720;
    if (w < h) return { sprite: 1.56, halo: 0.7 };
    if (h <= 520) return { sprite: 1.65, halo: 0.74 };
    return { sprite: 2.15, halo: 0.92 };
  }

  private playPreviewFlourish(classId: string): void {
    if (!this.previewSprite) return;
    const targetScales = this.getStageTargetScales();
    const idleKey = getPlayerAnimKey(classId, 'idle');
    this.previewSprite.removeAllListeners(Phaser.Animations.Events.ANIMATION_COMPLETE);
    if (this.anims.exists(idleKey)) {
      this.previewSprite.play(idleKey, true);
    }
    this.tweens.killTweensOf(this.previewSprite);
    this.previewSprite.setScale(targetScales.sprite * 0.94).setAlpha(0.82);
    this.tweens.add({
      targets: this.previewSprite,
      scale: targetScales.sprite,
      alpha: 1,
      duration: 210,
      ease: 'Cubic.easeOut',
    });
    if (this.previewHalo) {
      this.tweens.killTweensOf(this.previewHalo);
      this.previewHalo.setAlpha(0.42).setScale(targetScales.halo * 1.12);
      this.tweens.add({
        targets: this.previewHalo,
        alpha: 0.24,
        scale: targetScales.halo,
        duration: 360,
        ease: 'Quad.easeOut',
      });
    }
  }

  private renderSelectedClass(flourish = true): void {
    const selected = this.getSelectedClass();
    const weapon = WEAPON_MAP.get(selected.startingWeaponId);
    const rite = RITE_MAP.get(selected.startingRiteId);

    if (this.previewSprite) {
      const texKey = getPlayerTextureKey(selected.id);
      if (this.textures.exists(texKey)) {
        this.previewSprite.setTexture(texKey);
        if (flourish) {
          this.playPreviewFlourish(selected.id);
        } else {
          const idleKey = getPlayerAnimKey(selected.id, 'idle');
          if (this.anims.exists(idleKey)) {
            this.previewSprite.play(idleKey, true);
          }
        }
      }
    }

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

      const riteKicker = this.isTouchViewport() ? '시작 기도 · 비술' : '시작 기도 · 비술 [Q]';

      this.loadoutEl.innerHTML = `
        <div class="ag-title-gear-box">
          <span class="ag-title-gear-kicker">시작 무장</span>
          <span class="ag-title-gear-name">${weapon?.mythName ?? selected.startingWeaponId}</span>
          <span class="ag-title-gear-desc">${weaponDesc}</span>
        </div>
        <div class="ag-title-gear-box">
          <span class="ag-title-gear-kicker">${riteKicker}</span>
          <span class="ag-title-gear-name">${rite?.mythName ?? selected.startingRiteId}</span>
          <span class="ag-title-gear-desc">${riteMeta}</span>
        </div>
      `;
    }

    this.publishStateSnapshot();
  }

  private isTouchViewport(): boolean {
    return detectTouchViewport(this.touchControlsMode, this.touchObserved);
  }

  private syncTouchUiDisplay(): void {
    const touchActive = this.isTouchViewport();
    if (this.titleOverlayEl) {
      this.titleOverlayEl.classList.toggle('is-touch-ui', touchActive);
    }
    if (this.footerKeysEl) {
      this.footerKeysEl.textContent = touchActive
        ? '카드를 터치해 출신 선택 · 여정 시작 버튼으로 출발'
        : '[A·D / ←·→ / 1–6] 출신 선택 · [Enter / Space] 여정 시작';
    }
  }

  private publishStateSnapshot(): void {
    const selected = this.getSelectedClass();
    writeWindowE2eState({
      scene: TITLE_CLASS_SELECT_SCENE_KEY,
      selectedClassId: selected.id,
      hasSave: this.existingSave !== null,
      astrolabeTier: 0,
      activeDevice: this.activeDevice,
      touchUiVisible: this.isTouchViewport(),
      isFloating: false,
    });
  }

  private bindPointerDeviceTracking(): void {
    if (typeof window === 'undefined') return;
    this.boundTouchStart = (): void => {
      this.touchObserved = true;
      this.activeDevice = 'touch';
      this.syncTouchUiDisplay();
      this.renderSelectedClass(false);
    };
    this.boundPointerDown = (ev: PointerEvent): void => {
      if (ev.pointerType === 'touch') {
        this.touchObserved = true;
        this.activeDevice = 'touch';
        this.syncTouchUiDisplay();
        this.renderSelectedClass(false);
      } else if (ev.pointerType === 'mouse' && !this.touchObserved) {
        this.activeDevice = 'kbm';
        this.publishStateSnapshot();
      }
    };
    window.addEventListener('touchstart', this.boundTouchStart, { passive: true });
    window.addEventListener('pointerdown', this.boundPointerDown);
  }

  private bindKeyboardControls(): void {
    this.boundKeyDown = (ev: KeyboardEvent): void => {
      if (this.hasTransitioned || this.settingsModal?.isOpen()) return;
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

  private bindGamepadNavigation(): void {
    if (!this.overlayRoot) return;
    this.gamepadNav?.destroy();
    const root = this.overlayRoot;

    this.gamepadNav = new GamepadUiNav({
      rootEl: root,
      isActive: () =>
        !this.hasTransitioned && !this.settingsModal?.isOpen() && Boolean(this.overlayRoot),
      getFocusables: () => {
        const startBtn = root.querySelector<HTMLButtonElement>('[data-testid="btn-start-journey"]');
        const contBtn = root.querySelector<HTMLButtonElement>('[data-testid="btn-continue-journey"]');
        const settingsBtn = root.querySelector<HTMLButtonElement>('[data-testid="btn-title-settings"]');
        const labBtn = root.querySelector<HTMLButtonElement>('[data-testid="btn-combat-lab"]');
        const list: HTMLElement[] = [...this.classButtons];
        if (startBtn) list.push(startBtn);
        if (contBtn && !contBtn.disabled) list.push(contBtn);
        if (settingsBtn) list.push(settingsBtn);
        if (labBtn) list.push(labBtn);
        return list;
      },
      onFocusChanged: (el) => {
        if (!el) return;
        this.audio?.unlock();
        const classId = el.dataset.classId;
        if (classId) {
          const idx = CLASSES.findIndex((c) => c.id === classId);
          if (idx >= 0 && idx !== this.selectedIndex) {
            this.selectClassByIndex(idx);
          }
        }
      },
      onConfirm: (el) => {
        this.audio?.unlock();
        const testId = el?.dataset.testid;
        if (testId === 'btn-continue-journey' && this.existingSave) {
          this.continueJourney();
          return true;
        }
        if (testId === 'btn-title-settings') {
          this.openSettings();
          return true;
        }
        if (testId === 'btn-combat-lab') {
          this.openCombatLab();
          return true;
        }
        this.startNewJourney();
        return true;
      },
      onStart: (el) => {
        this.audio?.unlock();
        if (el?.dataset.testid === 'btn-continue-journey' && this.existingSave) {
          this.continueJourney();
          return true;
        }
        this.startNewJourney();
        return true;
      },
      onAltX: () => {
        this.audio?.unlock();
        this.openSettings();
        return true;
      },
      onAltY: () => {
        this.audio?.unlock();
        this.openCombatLab();
        return true;
      },
      onHoverAudio: () => this.audio?.playUiHover(),
      onConfirmAudio: () => this.audio?.playUiConfirm(),
    });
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
    this.audio?.unlock();
    this.audio?.playUiConfirm();
    this.scene.start(COMBAT_LAB_SCENE_KEY);
  }

  private cleanupScene(): void {
    this.gamepadNav?.destroy();
    this.gamepadNav = null;
    if (this.boundKeyDown) {
      window.removeEventListener('keydown', this.boundKeyDown);
      this.boundKeyDown = null;
    }
    if (this.boundPointerDown) {
      window.removeEventListener('pointerdown', this.boundPointerDown);
      this.boundPointerDown = null;
    }
    if (this.boundTouchStart) {
      window.removeEventListener('touchstart', this.boundTouchStart);
      this.boundTouchStart = null;
    }
    if (this.boundResize) {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.boundResize);
      this.boundResize = null;
    }
    if (this.detachAutoUnlock) {
      this.detachAutoUnlock();
      this.detachAutoUnlock = null;
    }
    this.settingsModal?.destroy();
    this.settingsModal = null;
    this.emberEmitter?.destroy();
    this.emberEmitter = null;
    this.previewSprite?.destroy();
    this.previewSprite = null;
    this.previewHalo?.destroy();
    this.previewHalo = null;
    this.keyArtImage?.destroy();
    this.keyArtImage = null;
    if (this.overlayRoot) {
      this.overlayRoot.remove();
      this.overlayRoot = null;
    }
    this.titleOverlayEl = null;
    this.footerKeysEl = null;
    this.classButtons = [];
  }
}
