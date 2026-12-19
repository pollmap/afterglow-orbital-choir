import './styles/gothic-hud.css';
import worldGraphData from '../data/world/world-graph.json';
import { isBossDefeated, type StoryState } from '../domain/quests/StoryState';
import { resolveAssetUrl } from '../infrastructure/assets/resolveAssetUrl';
import { GamepadUiNav } from './GamepadUiNav';

export interface WorldMapModalContext {
  readonly currentRoomId: string;
  readonly discoveredRooms: readonly string[];
  readonly defeatedBosses: readonly string[];
  readonly inBossFight: boolean;
  readonly storyState: StoryState;
  readonly onFastTravel: (targetRoomId: string) => void;
  readonly onUiHover?: () => void;
  readonly onUiConfirm?: () => void;
  readonly onClose?: () => void;
}

export interface WorldMapModalOptions {
  readonly container?: HTMLElement | string;
  readonly onUiHover?: () => void;
  readonly onUiConfirm?: () => void;
}

interface RoomExitSpec {
  readonly doorId: string;
  readonly targetRoomId: string;
  readonly kind: string;
  readonly requiredFlag?: string;
  readonly requiredAbility?: string;
  readonly unlockedByFlag?: string;
}

interface RoomSpec {
  readonly id: string;
  readonly displayNameKo: string;
  readonly zone: string;
  readonly elevation: number;
  readonly role: string;
  readonly bossId?: string;
  readonly reward?: string;
  readonly hasGroundingStation: boolean;
  readonly hasRelayAnchor: boolean;
  readonly exits: readonly RoomExitSpec[];
}

const ROOMS = worldGraphData.rooms as readonly RoomSpec[];
const ROOM_BY_ID = new Map<string, RoomSpec>(ROOMS.map((r) => [r.id, r]));

const ZONE_LABEL_KO: Readonly<Record<string, string>> = {
  BELLWETHER: '종루 마을',
  OUTER_CAUSEWAY: '외곽 성벽로',
  SUNKEN_CISTERN: '수몰 지하당',
  GLASS_CLOISTER: '유리 수도원',
  ASH_MERIDIAN: '잿빛 고원',
  WHITE_SPIRE: '백탑의 성채',
};

const BOSS_NAME_KO: Readonly<Record<string, string>> = {
  auriel_warden_04: '성문의 수호천사, 아우리엘',
  drainer_02: '배수 심판관, 드레이너',
  orchard_prime: '가시 성녀, 오차드',
  vigil_nexus: '고원의 심판관, 넥서스',
  golden_shepherd_crown: '황금의 목자, 천상의 왕관',
};

const MAP_NODE_POS: Readonly<Record<string, { readonly x: number; readonly y: number }>> = {
  C01_CROWN_DOWNLINK: { x: 54, y: 11 },
  A04_HIGH_VIADUCT: { x: 54, y: 24 },
  L04_GROUNDING_STATION: { x: 37, y: 38 },
  L05_RELAY_YARD: { x: 54, y: 38 },
  B01_WARDEN_ARENA: { x: 71, y: 38 },
  L07_RELAY_CONTROL: { x: 89, y: 38 },
  L08_SHORTCUT_LIFT: { x: 14, y: 53 },
  L02_RING_ROAD: { x: 33, y: 53 },
  L03_SCANNER_VERGE: { x: 51, y: 53 },
  S02_FLOODED_SUBSTATION: { x: 69, y: 53 },
  G01_ORCHARD_CANOPY: { x: 88, y: 53 },
  H01_BELLWETHER_HUB: { x: 15, y: 68 },
  L01_LOW_RING_GATE: { x: 35, y: 68 },
  S03_PLATFORM_NINE: { x: 56, y: 68 },
  S01_SERVICE_TUNNEL: { x: 40, y: 78 },
  F01_DRAIN_SHAFT: { x: 22, y: 84 },
  F03_PUMP_CONDUIT: { x: 56, y: 84 },
};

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

export class WorldMapModal {
  private readonly options: WorldMapModalOptions;
  private readonly hostRoot: HTMLElement;
  private readonly ownsHostRoot: boolean;
  private readonly backdropEl: HTMLDivElement;
  private readonly subtitleEl: HTMLDivElement;
  private readonly canvasEl: HTMLDivElement;
  private readonly inspectorEl: HTMLDivElement;
  private readonly closeBtnEl: HTMLButtonElement;
  private readonly gamepadNav: GamepadUiNav;

  private openFlag = false;
  private context: WorldMapModalContext | null = null;
  private selectedRoomId = 'H01_BELLWETHER_HUB';
  private openedAtMs = 0;
  private destroyed = false;

  private readonly boundKeyDown: (ev: KeyboardEvent) => void;

  constructor(options: WorldMapModalOptions = {}) {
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
    this.backdropEl.setAttribute('aria-label', '세계 지도');

    this.backdropEl.innerHTML = `
      <div class="ag-frame ag-modal-shell">
        <header class="ag-altar-header">
          <div class="ag-altar-title-group">
            <div class="ag-altar-title">종루 권역 수직 단면 지도</div>
            <div class="ag-altar-subtitle" data-el="subtitle">[M / Esc] 닫기 · 발견한 접지 제단으로 빠른 이동</div>
          </div>
          <button type="button" class="ag-btn" data-el="close-btn" data-gp-key="map-close">[Esc] 닫기</button>
        </header>
        <div class="ag-modal-body">
          <div class="ag-map-layout">
            <div class="ag-map-canvas" data-el="canvas"></div>
            <aside class="ag-map-inspector" data-el="inspector"></aside>
          </div>
        </div>
      </div>
    `;

    this.hostRoot.appendChild(this.backdropEl);

    this.subtitleEl = this.q<HTMLDivElement>('subtitle');
    this.canvasEl = this.q<HTMLDivElement>('canvas');
    this.inspectorEl = this.q<HTMLDivElement>('inspector');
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

      if (ev.key === 'Escape' || ev.key === 'm' || ev.key === 'M') {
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
        const nodes = Array.from(
          this.canvasEl.querySelectorAll<HTMLElement>('.ag-map-node:not(.is-undiscovered)'),
        );
        const allNodes =
          nodes.length > 0
            ? nodes
            : Array.from(this.canvasEl.querySelectorAll<HTMLElement>('.ag-map-node'));
        const travelBtn = this.inspectorEl.querySelector<HTMLButtonElement>('[data-gp-key="map-travel"]:not(:disabled)');
        return travelBtn ? [...allNodes, travelBtn, this.closeBtnEl] : [...allNodes, this.closeBtnEl];
      },
      onFocusChanged: (el) => {
        if (!el || !this.context) return;
        const roomId = el.dataset.roomId;
        if (roomId && roomId !== this.selectedRoomId) {
          this.selectedRoomId = roomId;
          this.canvasEl.querySelectorAll('.ag-map-node').forEach((n) => {
            n.classList.toggle('is-selected', (n as HTMLElement).dataset.roomId === roomId);
          });
          const discoveredSet = new Set([
            ...this.context.discoveredRooms,
            ...this.context.storyState.discoveredRooms,
            this.context.currentRoomId,
          ]);
          this.renderInspector(discoveredSet);
        }
      },
      onConfirm: (el) => {
        if (!el) return false;
        if (el.dataset.roomId) {
          if (this.selectedRoomId !== el.dataset.roomId) {
            el.click();
            return true;
          }
          const travelBtn = this.inspectorEl.querySelector<HTMLButtonElement>('[data-gp-key="map-travel"]:not(:disabled)');
          if (travelBtn) {
            travelBtn.click();
            return true;
          }
          el.click();
          return true;
        }
        el.click();
        return true;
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
    if (!el) throw new Error(`WorldMapModal missing DOM element: ${name}`);
    return el;
  }

  public isOpen(): boolean {
    return this.openFlag;
  }

  public open(ctx: WorldMapModalContext): void {
    if (this.destroyed) return;
    this.context = ctx;
    this.openFlag = true;
    this.selectedRoomId = ROOM_BY_ID.has(ctx.currentRoomId) ? ctx.currentRoomId : 'H01_BELLWETHER_HUB';
    this.openedAtMs = performance.now();

    if (this.ownsHostRoot) {
      this.hostRoot.classList.remove('theme-tier-0', 'theme-tier-1', 'theme-tier-2', 'theme-tier-3');
      this.hostRoot.classList.add(`theme-tier-${ctx.storyState.astrolabeTier}`);
    }

    const discoveredCount = new Set([...ctx.discoveredRooms, ...ctx.storyState.discoveredRooms]).size;
    this.subtitleEl.textContent = `탐험 구역 ${discoveredCount} / ${ROOMS.length} · 발견한 접지 제단으로 빠른 이동 · [M / Esc] 닫기`;

    this.backdropEl.classList.add('is-open');
    this.gamepadNav.setFocusKey(`node:${this.selectedRoomId}`, false);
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

  private isBossRoomCleared(room: RoomSpec, ctx: WorldMapModalContext): boolean {
    if (!room.bossId) return false;
    return ctx.defeatedBosses.includes(room.bossId) || isBossDefeated(ctx.storyState, room.bossId);
  }

  private render(): void {
    const ctx = this.context;
    if (!ctx) return;

    const discoveredSet = new Set([...ctx.discoveredRooms, ...ctx.storyState.discoveredRooms, ctx.currentRoomId]);

    this.canvasEl.innerHTML = '';

    const backdropImg = document.createElement('img');
    backdropImg.className = 'ag-map-backdrop-img';
    backdropImg.src = resolveAssetUrl('assets/ui/world_map_backdrop.png');
    backdropImg.alt = '종루 권역 수직 단면 지도';
    this.canvasEl.appendChild(backdropImg);

    // SVG connection edges
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('class', 'ag-map-svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.setAttribute('preserveAspectRatio', 'none');

    const drawnPairs = new Set<string>();
    for (const room of ROOMS) {
      const fromPos = MAP_NODE_POS[room.id];
      if (!fromPos) continue;
      for (const exit of room.exits) {
        const toPos = MAP_NODE_POS[exit.targetRoomId];
        if (!toPos) continue;
        const pairKey = [room.id, exit.targetRoomId].sort().join('--');
        if (drawnPairs.has(pairKey)) continue;
        drawnPairs.add(pairKey);

        const line = document.createElementNS(svgNS, 'line');
        line.setAttribute('x1', String(fromPos.x));
        line.setAttribute('y1', String(fromPos.y));
        line.setAttribute('x2', String(toPos.x));
        line.setAttribute('y2', String(toPos.y));

        const bothDiscovered = discoveredSet.has(room.id) && discoveredSet.has(exit.targetRoomId);
        let stroke = bothDiscovered ? 'rgba(217, 182, 114, 0.7)' : 'rgba(184, 147, 82, 0.25)';
        let dash = '';
        if (exit.kind === 'one_way_shortcut') {
          stroke = 'rgba(89, 210, 232, 0.72)';
          dash = '2 1.5';
        } else if (exit.kind === 'gated_by_flag' || exit.kind === 'gated_by_ability') {
          stroke = 'rgba(217, 76, 78, 0.65)';
          dash = '1.5 1.5';
        }
        line.setAttribute('stroke', stroke);
        line.setAttribute('stroke-width', '0.55');
        if (dash) {
          line.setAttribute('stroke-dasharray', dash);
        }
        svg.appendChild(line);
      }
    }
    this.canvasEl.appendChild(svg);

    // Room Nodes
    for (const room of ROOMS) {
      const pos = MAP_NODE_POS[room.id];
      if (!pos) continue;

      const discovered = discoveredSet.has(room.id);
      const isCurrent = room.id === ctx.currentRoomId;
      const isSelected = room.id === this.selectedRoomId;
      const bossCleared = this.isBossRoomCleared(room, ctx);

      const nodeBtn = document.createElement('button');
      nodeBtn.type = 'button';
      nodeBtn.className = 'ag-map-node';
      if (isCurrent) nodeBtn.classList.add('is-current');
      if (isSelected) nodeBtn.classList.add('is-selected');
      if (!discovered) nodeBtn.classList.add('is-undiscovered');

      nodeBtn.style.left = `${pos.x}%`;
      nodeBtn.style.top = `${pos.y}%`;
      nodeBtn.dataset.roomId = room.id;
      nodeBtn.dataset.gpKey = `node:${room.id}`;

      const shortName = discovered ? room.displayNameKo.split('—')[0]!.trim() : '미탐험 구역';
      const titleEl = document.createElement('span');
      titleEl.textContent = shortName;
      nodeBtn.appendChild(titleEl);

      const badges: string[] = [];
      if (isCurrent) badges.push('현재 위치');
      if (room.hasGroundingStation) badges.push('제단');
      if (room.bossId) badges.push(bossCleared ? '격파됨' : '수호자');

      if (badges.length > 0) {
        const badgeRow = document.createElement('span');
        badgeRow.className = 'ag-map-node-badges';
        badgeRow.textContent = badges.join(' · ');
        nodeBtn.appendChild(badgeRow);
      }

      nodeBtn.addEventListener('click', () => {
        this.selectedRoomId = room.id;
        this.render();
      });

      this.canvasEl.appendChild(nodeBtn);
    }

    this.renderInspector(discoveredSet);
    this.gamepadNav.syncFocus(false);
  }

  private renderInspector(discoveredSet: ReadonlySet<string>): void {
    const ctx = this.context;
    if (!ctx) return;

    const room = ROOM_BY_ID.get(this.selectedRoomId) ?? ROOMS[0]!;
    const discovered = discoveredSet.has(room.id);
    const isCurrent = room.id === ctx.currentRoomId;
    const zoneLabel = ZONE_LABEL_KO[room.zone] ?? room.zone;
    const bossCleared = this.isBossRoomCleared(room, ctx);

    this.inspectorEl.innerHTML = '';

    const heading = document.createElement('div');
    heading.className = 'ag-rest-heading';
    heading.textContent = discovered ? room.displayNameKo : '미발견 구역';

    const meta = document.createElement('div');
    meta.className = 'ag-equip-badge';
    meta.style.alignSelf = 'flex-start';
    meta.textContent = `${zoneLabel} · 고도 ${room.elevation >= 0 ? `+${room.elevation}` : room.elevation}`;

    this.inspectorEl.append(heading, meta);

    if (isCurrent) {
      const curTag = document.createElement('div');
      curTag.className = 'ag-lore-desc';
      curTag.style.color = 'var(--ag-cyan)';
      curTag.textContent = '현재 순례자가 머물고 있는 구역입니다.';
      this.inspectorEl.appendChild(curTag);
    }

    if (room.bossId) {
      const bossBox = document.createElement('div');
      bossBox.className = 'ag-lore-card';
      const bt = document.createElement('div');
      bt.className = 'ag-lore-title';
      bt.textContent = BOSS_NAME_KO[room.bossId] ?? room.bossId;
      const bd = document.createElement('div');
      bd.className = 'ag-lore-desc';
      bd.textContent = bossCleared ? '상태: 수호자 격파 완료' : '상태: 수호자 생존 (봉인 구역)';
      bossBox.append(bt, bd);
      this.inspectorEl.appendChild(bossBox);
    }

    if (discovered && room.reward) {
      const rewardBox = document.createElement('div');
      rewardBox.className = 'ag-lore-card';
      const rt = document.createElement('div');
      rt.className = 'ag-lore-title';
      rt.textContent = '주요 보상 · 단서';
      const rd = document.createElement('div');
      rd.className = 'ag-lore-desc';
      rd.textContent = room.reward;
      rewardBox.append(rt, rd);
      this.inspectorEl.appendChild(rewardBox);
    }

    if (room.hasGroundingStation) {
      const canTravel = discovered && !isCurrent && !ctx.inBossFight;
      const travelBtn = document.createElement('button');
      travelBtn.type = 'button';
      travelBtn.className = 'ag-btn is-primary';
      travelBtn.dataset.gpKey = 'map-travel';
      travelBtn.disabled = !canTravel;
      travelBtn.textContent = ctx.inBossFight
        ? '보스전 중 이동 불가'
        : isCurrent
          ? '현재 제단 위치'
          : discovered
            ? '이 접지 제단으로 빠른 이동'
            : '미발견 제단';
      travelBtn.addEventListener('click', () => {
        if (!canTravel) return;
        const targetId = room.id;
        this.close();
        ctx.onFastTravel(targetId);
      });
      this.inspectorEl.appendChild(travelBtn);
    } else {
      const noAltarNote = document.createElement('div');
      noAltarNote.className = 'ag-lore-desc';
      noAltarNote.textContent = '접지 제단이 없는 구역입니다. 제단이 설치된 거점(종루 마을, 접지 제단 등)으로만 빠른 이동이 가능합니다.';
      this.inspectorEl.appendChild(noAltarNote);
    }

    const legend = document.createElement('div');
    legend.className = 'ag-lore-card';
    legend.style.marginTop = 'auto';
    legend.innerHTML = `
      <div class="ag-lore-title">범례</div>
      <div class="ag-lore-desc">실선: 개방 통로 · 청록 점선: 일방 지름길 · 붉은 점선: 수호자/열쇠 봉인</div>
    `;
    this.inspectorEl.appendChild(legend);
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
