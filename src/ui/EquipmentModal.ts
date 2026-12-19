import './styles/gothic-hud.css';
import './styles/gothic-polish.css';
import classesData from '../data/progression/starting-classes.json';
import weaponsData from '../data/combat/weapons-and-rites.json';
import worldGraphData from '../data/world/world-graph.json';
import {
  computeDerivedStats,
  type PlayerLevelStats,
} from '../domain/progression/LevelingSystem';
import type { AstrolabeTier } from '../domain/quests/StoryState';
import { resolveAssetUrl } from '../infrastructure/assets/resolveAssetUrl';
import { GamepadUiNav } from './GamepadUiNav';

export interface EquipmentModalContext {
  readonly classId: string;
  readonly stats: PlayerLevelStats;
  readonly unlockedWeapons: readonly string[];
  readonly unlockedRites: readonly string[];
  readonly equippedWeaponId: string;
  readonly equippedRiteId: string;
  readonly astrolabeTier?: AstrolabeTier;
  readonly activeDevice?: 'kbm' | 'gamepad' | 'touch';
  readonly onEquipWeapon: (id: string) => void;
  readonly onEquipRite: (id: string) => void;
  readonly onUiHover?: () => void;
  readonly onUiConfirm?: () => void;
  readonly onClose?: () => void;
}

export interface EquipmentModalOptions {
  readonly container?: HTMLElement | string;
  readonly onUiHover?: () => void;
  readonly onUiConfirm?: () => void;
}

interface StartingClassRecord {
  readonly id: string;
  readonly nameKo: string;
  readonly baseHp: number;
  readonly baseStamina: number;
  readonly baseMaxInterference: number;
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
    readonly veilDamage: number;
    readonly staminaCost: number;
  };
  readonly heavyAttack: {
    readonly damage: number;
    readonly postureDamage: number;
  };
}

interface RiteRecord {
  readonly id: string;
  readonly category: string;
  readonly mythName: string;
  readonly techName: string;
  readonly unlockRoomId: string | null;
  readonly interferenceCost: number;
  readonly cooldownFrames: number;
  readonly tier0DescKo: string;
  readonly tier2DescKo: string;
}

interface RoomNameRecord {
  readonly id: string;
  readonly displayNameKo: string;
}

const CLASSES = classesData.classes as readonly StartingClassRecord[];
const WEAPONS = weaponsData.weapons as readonly WeaponRecord[];
const RITES = weaponsData.ritesAndMiracles as readonly RiteRecord[];
const ROOM_NAME_MAP = new Map<string, string>(
  (worldGraphData.rooms as readonly RoomNameRecord[]).map((r) => [r.id, r.displayNameKo]),
);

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

export class EquipmentModal {
  private readonly options: EquipmentModalOptions;
  private readonly hostRoot: HTMLElement;
  private readonly ownsHostRoot: boolean;
  private readonly backdropEl: HTMLDivElement;
  private readonly subtitleEl: HTMLDivElement;
  private readonly bodyEl: HTMLDivElement;
  private readonly closeBtnEl: HTMLButtonElement;
  private readonly gamepadNav: GamepadUiNav;

  private openFlag = false;
  private context: EquipmentModalContext | null = null;
  private activeWeaponId = '';
  private activeRiteId = '';
  private openedAtMs = 0;
  private destroyed = false;

  private readonly boundKeyDown: (ev: KeyboardEvent) => void;

  constructor(options: EquipmentModalOptions = {}) {
    this.options = options;
    const preExisting =
      options.container instanceof HTMLElement && options.container.classList.contains('ag-ui-root');
    const resolved = resolveMountParent(options.container);
    this.hostRoot = resolved;
    this.ownsHostRoot = !preExisting && resolved.children.length === 0;

    this.backdropEl = document.createElement('div');
    this.backdropEl.className = 'ag-modal-backdrop';
    this.backdropEl.setAttribute('role', 'dialog');
    this.backdropEl.setAttribute('aria-modal', 'true');
    this.backdropEl.setAttribute('aria-label', '장비 및 순례자 상태');

    this.backdropEl.innerHTML = `
      <div class="ag-frame ag-modal-shell">
        <header class="ag-altar-header">
          <div class="ag-altar-title-group">
            <div class="ag-altar-title">무장 및 순례자 상태</div>
            <div class="ag-altar-subtitle" data-el="subtitle">[Tab / I / Esc] 닫기 · 해금한 무기와 성술을 즉시 교체합니다</div>
          </div>
          <button type="button" class="ag-btn" data-el="close-btn" data-gp-key="equip-close">[Esc] 닫기</button>
        </header>
        <div class="ag-modal-body" data-el="body"></div>
      </div>
    `;

    this.hostRoot.appendChild(this.backdropEl);

    this.subtitleEl = this.q<HTMLDivElement>('subtitle');
    this.bodyEl = this.q<HTMLDivElement>('body');
    this.closeBtnEl = this.q<HTMLButtonElement>('close-btn');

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

      if (ev.key === 'Escape' || ev.key === 'Tab' || ev.key === 'i' || ev.key === 'I') {
        ev.preventDefault();
        ev.stopPropagation();
        this.close();
      }
    };

    window.addEventListener('keydown', this.boundKeyDown, true);

    this.gamepadNav = new GamepadUiNav({
      rootEl: this.backdropEl,
      isActive: () => !this.destroyed && this.openFlag,
      getFocusables: () => {
        const cards = Array.from(
          this.bodyEl.querySelectorAll<HTMLElement>('.ag-equip-card:not(:disabled)'),
        );
        return [...cards, this.closeBtnEl];
      },
      onBack: () => {
        this.close();
        return true;
      },
      onStart: () => {
        this.close();
        return true;
      },
      onHoverAudio: () => (this.context?.onUiHover ?? this.options.onUiHover)?.(),
      onConfirmAudio: () => (this.context?.onUiConfirm ?? this.options.onUiConfirm)?.(),
    });
  }

  private q<T extends HTMLElement>(name: string): T {
    const el = this.backdropEl.querySelector<T>(`[data-el="${name}"]`);
    if (!el) throw new Error(`EquipmentModal missing DOM element: ${name}`);
    return el;
  }

  public isOpen(): boolean {
    return this.openFlag;
  }

  public open(ctx: EquipmentModalContext): void {
    if (this.destroyed) return;
    this.context = ctx;
    this.openFlag = true;
    this.activeWeaponId = ctx.equippedWeaponId;
    this.activeRiteId = ctx.equippedRiteId;
    this.openedAtMs = performance.now();

    if (this.ownsHostRoot) {
      const tier = ctx.astrolabeTier ?? 0;
      this.hostRoot.classList.remove('theme-tier-0', 'theme-tier-1', 'theme-tier-2', 'theme-tier-3');
      this.hostRoot.classList.add(`theme-tier-${tier}`);
    }

    const isTouch =
      ctx.activeDevice === 'touch' ||
      (ctx.activeDevice === undefined && this.hostRoot.classList.contains('is-touch-device'));
    this.subtitleEl.textContent = isTouch
      ? '해금한 무기와 성술을 눌러 즉시 교체합니다'
      : '[Tab / I / Esc] 닫기 · 해금한 무기와 성술을 즉시 교체합니다';
    this.closeBtnEl.textContent = isTouch ? '닫기' : '[Esc] 닫기';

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

  private render(): void {
    const ctx = this.context;
    if (!ctx) return;

    const tier = ctx.astrolabeTier ?? 0;
    const cls = CLASSES.find((c) => c.id === ctx.classId) ?? CLASSES[0]!;
    const derived = computeDerivedStats(
      {
        baseHp: cls.baseHp,
        baseStamina: cls.baseStamina,
        baseMaxInterference: cls.baseMaxInterference,
      },
      ctx.stats,
    );

    const unlockedWeaponsSet = new Set(ctx.unlockedWeapons);
    unlockedWeaponsSet.add(this.activeWeaponId);
    const unlockedRitesSet = new Set(ctx.unlockedRites);
    unlockedRitesSet.add(this.activeRiteId);

    this.bodyEl.innerHTML = '';

    const layout = document.createElement('div');
    layout.className = 'ag-equipment-layout';

    // Left column: Pilgrim Stats Summary
    const summaryCard = document.createElement('aside');
    summaryCard.className = 'ag-stats-summary-card';
    summaryCard.innerHTML = `
      <div class="ag-section-label">순례자 능력치</div>
      <div class="ag-stat-line"><span class="ag-stat-line-k">출신</span><span class="ag-stat-line-v">${cls.nameKo}</span></div>
      <div class="ag-stat-line"><span class="ag-stat-line-k">레벨</span><span class="ag-stat-line-v">Lv.${ctx.stats.level}</span></div>
      <div class="ag-stat-line"><span class="ag-stat-line-k">생명력 (Vigor)</span><span class="ag-stat-line-v">${ctx.stats.vigor}</span></div>
      <div class="ag-stat-line"><span class="ag-stat-line-k">지구력 (Endurance)</span><span class="ag-stat-line-v">${ctx.stats.endurance}</span></div>
      <div class="ag-stat-line"><span class="ag-stat-line-k">완력 (Might)</span><span class="ag-stat-line-v">${ctx.stats.might}</span></div>
      <div class="ag-stat-line"><span class="ag-stat-line-k">공명 (Resonance)</span><span class="ag-stat-line-v">${ctx.stats.resonance}</span></div>
      <div class="ag-section-label" style="margin-top:6px;">파생 전투 지표</div>
      <div class="ag-stat-line"><span class="ag-stat-line-k">최대 생명력</span><span class="ag-stat-line-v">${derived.maxHp}</span></div>
      <div class="ag-stat-line"><span class="ag-stat-line-k">최대 기력</span><span class="ag-stat-line-v">${derived.maxStamina}</span></div>
      <div class="ag-stat-line"><span class="ag-stat-line-k">물리 공격 배율</span><span class="ag-stat-line-v">×${derived.mightMultiplier.toFixed(2)}</span></div>
      <div class="ag-stat-line"><span class="ag-stat-line-k">${tier >= 2 ? '최대 간섭' : '최대 공명'}</span><span class="ag-stat-line-v">${derived.maxInterference}</span></div>
      <div class="ag-stat-line"><span class="ag-stat-line-k">성술 위력 배율</span><span class="ag-stat-line-v">×${derived.ritePowerMultiplier.toFixed(2)}</span></div>
    `;

    // Right column: Weapons & Rites
    const rightCol = document.createElement('div');
    rightCol.className = 'ag-equipment-columns';

    const weaponLabel = document.createElement('h3');
    weaponLabel.className = 'ag-section-label';
    weaponLabel.textContent = '무기 교체';
    rightCol.appendChild(weaponLabel);

    const weaponGrid = document.createElement('div');
    weaponGrid.className = 'ag-equip-grid';

    for (const weapon of WEAPONS) {
      const owned = unlockedWeaponsSet.has(weapon.id);
      const isEquipped = weapon.id === this.activeWeaponId;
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
        if (!owned || this.activeWeaponId === weapon.id) return;
        this.activeWeaponId = weapon.id;
        ctx.onEquipWeapon(weapon.id);
        this.render();
      });

      weaponGrid.appendChild(card);
    }
    rightCol.appendChild(weaponGrid);

    const riteLabel = document.createElement('h3');
    riteLabel.className = 'ag-section-label';
    riteLabel.textContent = '성술 및 비술 교체';
    rightCol.appendChild(riteLabel);

    const riteGrid = document.createElement('div');
    riteGrid.className = 'ag-equip-grid';

    for (const rite of RITES) {
      const owned = unlockedRitesSet.has(rite.id);
      const isEquipped = rite.id === this.activeRiteId;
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
        if (!owned || this.activeRiteId === rite.id) return;
        this.activeRiteId = rite.id;
        ctx.onEquipRite(rite.id);
        this.render();
      });

      riteGrid.appendChild(card);
    }
    rightCol.appendChild(riteGrid);

    layout.append(summaryCard, rightCol);
    this.bodyEl.appendChild(layout);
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
