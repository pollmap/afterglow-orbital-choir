import './styles/gothic-hud.css';
import './styles/gothic-polish.css';
import {
  ALL_GAME_ACTIONS,
  formatInputSourceLabel,
  type ActionBindingMap,
  type GameAction,
  type InputSource,
} from '../domain/input/InputActions';
import { GamepadUiNav } from './GamepadUiNav';

export type TouchControlsMode = 'auto' | 'always' | 'off';

export interface SettingsModalContext {
  readonly bindings: ActionBindingMap;
  readonly muted: boolean;
  readonly masterVolume: number;
  readonly reduceShake: boolean;
  readonly touchControlsMode?: TouchControlsMode;
  readonly activeDevice?: 'kbm' | 'gamepad' | 'touch';
  readonly onRebind: (action: GameAction, src: InputSource) => ActionBindingMap;
  readonly onResetBindings: () => ActionBindingMap;
  readonly onToggleMute: () => boolean;
  readonly onVolumeChange: (v: number) => void;
  readonly onToggleReduceShake: (v: boolean) => void;
  readonly onTouchControlsModeChange?: (mode: TouchControlsMode) => void;
  readonly onReturnToTitle?: () => void;
  readonly onUiHover?: () => void;
  readonly onUiConfirm?: () => void;
  readonly onClose?: () => void;
}

export interface SettingsModalOptions {
  readonly container?: HTMLElement | string;
  readonly onUiHover?: () => void;
  readonly onUiConfirm?: () => void;
}

const ACTION_LABEL_KO: Readonly<Record<GameAction, string>> = {
  move_left: '좌 이동',
  move_right: '우 이동',
  move_up: '위 / 사다리 오르기',
  move_down: '아래 / 낙하 공격',
  jump: '점프',
  dodge: '회피',
  light_attack: '약공격 / 치명타',
  heavy_attack: '강공격',
  guard_parry: '방어 / 정밀 패리',
  rite: '성술 / 비술',
  heal: '치유 성유',
  interact: '상호작용',
  world_map: '세계 지도',
  equipment_menu: '장비 / 상태',
  astrolabe_tier: '성좌의 진단 전환',
  pause: '일시정지 / 설정',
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

export class SettingsModal {
  private readonly options: SettingsModalOptions;
  private readonly hostRoot: HTMLElement;
  private readonly ownsHostRoot: boolean;
  private readonly backdropEl: HTMLDivElement;
  private readonly subtitleEl: HTMLDivElement;
  private readonly bodyEl: HTMLDivElement;
  private readonly closeBtnEl: HTMLButtonElement;
  private readonly gamepadNav: GamepadUiNav;

  private openFlag = false;
  private context: SettingsModalContext | null = null;
  private bindings!: ActionBindingMap;
  private muted = false;
  private masterVolume = 0.72;
  private reduceShake = false;
  private touchControlsMode: TouchControlsMode = 'auto';
  private listeningAction: GameAction | null = null;
  private listenArmedAtMs = 0;
  private listenCaptureRaf: number | null = null;
  private prevCaptureButtons = new Set<number>();
  private openedAtMs = 0;
  private destroyed = false;

  private readonly boundKeyDown: (ev: KeyboardEvent) => void;
  private readonly boundMouseDown: (ev: MouseEvent) => void;

  constructor(options: SettingsModalOptions = {}) {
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
    this.backdropEl.setAttribute('aria-label', '설정 및 조작 변경');

    this.backdropEl.innerHTML = `
      <div class="ag-frame ag-modal-shell">
        <header class="ag-altar-header">
          <div class="ag-altar-title-group">
            <div class="ag-altar-title">순례 설정 · 조작 키 변경</div>
            <div class="ag-altar-subtitle" data-el="subtitle">원하는 항목의 [변경]을 누른 뒤 새 키보드 키·마우스·게임패드 버튼을 입력하십시오</div>
          </div>
          <button type="button" class="ag-btn" data-el="close-btn" data-gp-key="settings-close">[Esc] 계속하기</button>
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
      if (ev.target === this.backdropEl && !this.listeningAction) {
        this.close();
      }
    });

    this.boundKeyDown = (ev: KeyboardEvent): void => {
      if (this.destroyed || !this.openFlag) return;
      if (performance.now() - this.openedAtMs < 100) return;

      if (this.listeningAction) {
        ev.preventDefault();
        ev.stopPropagation();
        if (ev.key === 'Escape') {
          this.listeningAction = null;
          this.render();
          return;
        }
        if (ev.code && this.context) {
          this.bindings = this.context.onRebind(this.listeningAction, { kind: 'key', code: ev.code });
          this.listeningAction = null;
          this.render();
        }
        return;
      }

      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        this.close();
      }
    };

    this.boundMouseDown = (ev: MouseEvent): void => {
      if (this.destroyed || !this.openFlag || !this.listeningAction || !this.context) return;
      if (performance.now() - this.listenArmedAtMs < 80) return;
      const btn = ev.button;
      if (btn !== 0 && btn !== 1 && btn !== 2) return;
      ev.preventDefault();
      ev.stopPropagation();
      this.bindings = this.context.onRebind(this.listeningAction, { kind: 'mouse', button: btn });
      this.listeningAction = null;
      this.render();
    };

    window.addEventListener('keydown', this.boundKeyDown, true);
    window.addEventListener('mousedown', this.boundMouseDown, true);

    this.gamepadNav = new GamepadUiNav({
      rootEl: this.backdropEl,
      isActive: () => !this.destroyed && this.openFlag,
      isSuppressed: () => this.listeningAction !== null,
      getFocusables: () => {
        const bodyControls = Array.from(
          this.bodyEl.querySelectorAll<HTMLElement>('button:not(:disabled), input[type="range"]:not(:disabled)'),
        );
        return [...bodyControls, this.closeBtnEl];
      },
      onDirection: (dir, focusedEl) => {
        if (focusedEl instanceof HTMLInputElement && focusedEl.type === 'range') {
          if (dir === 'left' || dir === 'right') {
            const cur = Number(focusedEl.value) || 0;
            const next = Math.max(0, Math.min(100, cur + (dir === 'right' ? 5 : -5)));
            if (next !== cur) {
              focusedEl.value = String(next);
              focusedEl.dispatchEvent(new Event('input', { bubbles: true }));
            }
            return true;
          }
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
      onHoverAudio: () => (this.context?.onUiHover ?? this.options.onUiHover)?.(),
      onConfirmAudio: () => (this.context?.onUiConfirm ?? this.options.onUiConfirm)?.(),
    });
  }

  private readGamepadPressedSet(): Set<number> {
    const out = new Set<number>();
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return out;
    }
    try {
      const pads = Array.from(navigator.getGamepads() ?? []);
      const pad = pads.find((p): p is Gamepad => Boolean(p && p.connected));
      if (!pad) return out;
      pad.buttons.forEach((btn, idx) => {
        if (btn && (btn.pressed || btn.value > 0.5)) {
          out.add(idx);
        }
      });
    } catch {
      // Ignore restricted gamepad reads
    }
    return out;
  }

  private stopGamepadCaptureLoop(): void {
    if (this.listenCaptureRaf !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.listenCaptureRaf);
      this.listenCaptureRaf = null;
    }
    this.prevCaptureButtons.clear();
  }

  private startGamepadCaptureLoop(): void {
    this.stopGamepadCaptureLoop();
    if (this.destroyed || typeof requestAnimationFrame !== 'function') return;
    this.prevCaptureButtons = this.readGamepadPressedSet();

    const tick = (): void => {
      if (this.destroyed || !this.openFlag || !this.listeningAction || !this.context) {
        this.stopGamepadCaptureLoop();
        return;
      }
      const pressed = this.readGamepadPressedSet();
      if (performance.now() - this.listenArmedAtMs >= 140) {
        for (const idx of pressed) {
          if (!this.prevCaptureButtons.has(idx) && idx <= 31) {
            const action = this.listeningAction;
            this.listeningAction = null;
            this.stopGamepadCaptureLoop();
            this.bindings = this.context.onRebind(action, { kind: 'gamepad_button', index: idx });
            this.gamepadNav.snapshotButtons();
            this.render();
            return;
          }
        }
      }
      this.prevCaptureButtons = pressed;
      this.listenCaptureRaf = requestAnimationFrame(tick);
    };
    this.listenCaptureRaf = requestAnimationFrame(tick);
  }

  private q<T extends HTMLElement>(name: string): T {
    const el = this.backdropEl.querySelector<T>(`[data-el="${name}"]`);
    if (!el) throw new Error(`SettingsModal missing DOM element: ${name}`);
    return el;
  }

  public isOpen(): boolean {
    return this.openFlag;
  }

  public isListening(): boolean {
    return this.listeningAction !== null;
  }

  public open(ctx: SettingsModalContext): void {
    if (this.destroyed) return;
    this.context = ctx;
    this.bindings = ctx.bindings;
    this.muted = ctx.muted;
    this.masterVolume = ctx.masterVolume;
    this.reduceShake = ctx.reduceShake;
    this.touchControlsMode = ctx.touchControlsMode ?? 'auto';
    this.listeningAction = null;
    this.openFlag = true;
    this.openedAtMs = performance.now();

    const isTouch =
      ctx.activeDevice === 'touch' ||
      (ctx.activeDevice === undefined && this.hostRoot.classList.contains('is-touch-device'));
    this.subtitleEl.textContent = isTouch
      ? '음향, 접근성, 터치 조작 표시 여부를 설정할 수 있습니다'
      : '원하는 항목의 [변경]을 누른 뒤 새 키보드 키·마우스·게임패드 버튼을 입력하십시오';
    this.closeBtnEl.textContent = isTouch ? '계속하기' : '[Esc] 계속하기';

    this.backdropEl.classList.add('is-open');
    this.gamepadNav.resetFocus();
    this.gamepadNav.snapshotButtons();
    this.render();
  }

  public close(): void {
    if (!this.openFlag) return;
    const onClose = this.context?.onClose;
    this.openFlag = false;
    this.listeningAction = null;
    this.stopGamepadCaptureLoop();
    this.gamepadNav.clearHighlight();
    this.backdropEl.classList.remove('is-open');
    this.context = null;
    onClose?.();
  }

  private render(): void {
    const ctx = this.context;
    if (!ctx) return;

    this.bodyEl.innerHTML = '';
    const layout = document.createElement('div');
    layout.className = 'ag-settings-layout';

    // Left column: Audio & Accessibility & System Actions
    const leftCol = document.createElement('div');
    leftCol.className = 'ag-codex-col';

    const audioCard = document.createElement('div');
    audioCard.className = 'ag-settings-card';
    const audioTitle = document.createElement('div');
    audioTitle.className = 'ag-section-label';
    audioTitle.textContent = '음향 및 접근성';

    const muteRow = document.createElement('div');
    muteRow.className = 'ag-setting-row';
    const muteLbl = document.createElement('span');
    muteLbl.textContent = '전체 오디오 음소거';
    const muteBtn = document.createElement('button');
    muteBtn.type = 'button';
    muteBtn.className = `ag-btn${this.muted ? ' is-danger' : ''}`;
    muteBtn.dataset.gpKey = 'settings-mute';
    muteBtn.textContent = this.muted ? '음소거 해제' : '음소거 켜기';
    muteBtn.addEventListener('click', () => {
      this.muted = ctx.onToggleMute();
      this.render();
    });
    muteRow.append(muteLbl, muteBtn);

    const volRow = document.createElement('div');
    volRow.className = 'ag-setting-row';
    const volLbl = document.createElement('span');
    volLbl.textContent = `마스터 음량 (${Math.round(this.masterVolume * 100)}%)`;
    const volInput = document.createElement('input');
    volInput.type = 'range';
    volInput.min = '0';
    volInput.max = '100';
    volInput.value = String(Math.round(this.masterVolume * 100));
    volInput.dataset.gpKey = 'settings-volume';
    volInput.style.width = '130px';
    volInput.addEventListener('input', () => {
      const nextVol = Math.max(0, Math.min(1, Number(volInput.value) / 100));
      this.masterVolume = nextVol;
      volLbl.textContent = `마스터 음량 (${Math.round(nextVol * 100)}%)`;
      ctx.onVolumeChange(nextVol);
    });
    volRow.append(volLbl, volInput);

    const shakeRow = document.createElement('div');
    shakeRow.className = 'ag-setting-row';
    const shakeLbl = document.createElement('span');
    shakeLbl.textContent = '화면 흔들림 완화';
    const shakeBtn = document.createElement('button');
    shakeBtn.type = 'button';
    shakeBtn.className = `ag-btn${this.reduceShake ? ' is-primary' : ''}`;
    shakeBtn.dataset.gpKey = 'settings-shake';
    shakeBtn.textContent = this.reduceShake ? '사용 중' : '끄기';
    shakeBtn.addEventListener('click', () => {
      this.reduceShake = !this.reduceShake;
      ctx.onToggleReduceShake(this.reduceShake);
      this.render();
    });
    shakeRow.append(shakeLbl, shakeBtn);

    const touchRow = document.createElement('div');
    touchRow.className = 'ag-setting-row is-stacked';
    const touchLbl = document.createElement('span');
    touchLbl.textContent = '터치 조작 패드';
    const touchGroup = document.createElement('div');
    touchGroup.className = 'ag-segmented-group';
    touchGroup.setAttribute('role', 'group');
    touchGroup.setAttribute('aria-label', '터치 조작 패드 표시 모드');

    const touchOptions: ReadonlyArray<{ readonly mode: TouchControlsMode; readonly label: string }> = [
      { mode: 'auto', label: '자동' },
      { mode: 'always', label: '항상 표시' },
      { mode: 'off', label: '끄기' },
    ];

    for (const opt of touchOptions) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const active = this.touchControlsMode === opt.mode;
      btn.className = `ag-seg-btn${active ? ' is-active' : ''}`;
      btn.dataset.gpKey = `settings-touch-${opt.mode}`;
      btn.dataset.touchMode = opt.mode;
      btn.setAttribute('aria-pressed', String(active));
      btn.textContent = opt.label;
      btn.addEventListener('click', () => {
        if (this.touchControlsMode === opt.mode) return;
        this.touchControlsMode = opt.mode;
        ctx.onTouchControlsModeChange?.(opt.mode);
        (ctx.onUiConfirm ?? this.options.onUiConfirm)?.();
        this.render();
      });
      touchGroup.appendChild(btn);
    }
    touchRow.append(touchLbl, touchGroup);

    audioCard.append(audioTitle, muteRow, volRow, shakeRow, touchRow);
    leftCol.appendChild(audioCard);

    const sysCard = document.createElement('div');
    sysCard.className = 'ag-settings-card';
    const sysTitle = document.createElement('div');
    sysTitle.className = 'ag-section-label';
    sysTitle.textContent = '순례 제어';

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'ag-btn';
    resetBtn.dataset.gpKey = 'settings-reset';
    resetBtn.textContent = '조작 키 기본값 복원';
    resetBtn.addEventListener('click', () => {
      this.listeningAction = null;
      this.stopGamepadCaptureLoop();
      this.bindings = ctx.onResetBindings();
      this.render();
    });
    sysCard.append(sysTitle, resetBtn);

    if (ctx.onReturnToTitle) {
      const titleBtn = document.createElement('button');
      titleBtn.type = 'button';
      titleBtn.className = 'ag-btn is-danger';
      titleBtn.dataset.gpKey = 'settings-title';
      titleBtn.textContent = '타이틀 화면으로 돌아가기';
      titleBtn.addEventListener('click', () => {
        const cb = ctx.onReturnToTitle;
        this.close();
        cb?.();
      });
      sysCard.appendChild(titleBtn);
    }

    const resumeBtn = document.createElement('button');
    resumeBtn.type = 'button';
    resumeBtn.className = 'ag-btn is-primary';
    resumeBtn.dataset.gpKey = 'settings-resume';
    resumeBtn.textContent = '순례 계속하기';
    resumeBtn.addEventListener('click', () => {
      this.close();
    });
    sysCard.appendChild(resumeBtn);
    leftCol.appendChild(sysCard);

    // Right column: Key Rebinding List
    const rightCol = document.createElement('div');
    rightCol.className = 'ag-settings-card';

    const kbTitle = document.createElement('div');
    kbTitle.className = 'ag-section-label';
    kbTitle.textContent = this.listeningAction
      ? `[${ACTION_LABEL_KO[this.listeningAction]}] 새 키 또는 마우스 버튼을 누르세요 (Esc 취소)`
      : '조작 키 배치 (키보드 · 마우스 · 게임패드 자동 전환 지원)';
    rightCol.appendChild(kbTitle);

    const list = document.createElement('div');
    list.className = 'ag-keybind-list';

    for (const action of ALL_GAME_ACTIONS) {
      const entry = this.bindings[action];
      const isListening = this.listeningAction === action;

      const row = document.createElement('div');
      row.className = `ag-keybind-row${isListening ? ' is-listening' : ''}`;
      row.dataset.action = action;

      const lbl = document.createElement('span');
      lbl.className = 'ag-keybind-label';
      lbl.textContent = ACTION_LABEL_KO[action];

      const keysWrap = document.createElement('div');
      keysWrap.className = 'ag-keybind-keys';

      const primaryCap = document.createElement('span');
      primaryCap.className = 'ag-keycap';
      primaryCap.textContent = isListening ? '...' : formatInputSourceLabel(entry.primary);
      keysWrap.appendChild(primaryCap);

      if (entry.secondary && !isListening) {
        const secCap = document.createElement('span');
        secCap.className = 'ag-keycap';
        secCap.style.opacity = '0.72';
        secCap.textContent = formatInputSourceLabel(entry.secondary);
        keysWrap.appendChild(secCap);
      }

      const rebindBtn = document.createElement('button');
      rebindBtn.type = 'button';
      rebindBtn.className = 'ag-tool-btn';
      rebindBtn.dataset.gpKey = `rebind:${action}`;
      rebindBtn.textContent = isListening ? '입력 대기' : '변경';
      rebindBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (this.listeningAction === action) {
          this.listeningAction = null;
          this.stopGamepadCaptureLoop();
        } else {
          this.listeningAction = action;
          this.listenArmedAtMs = performance.now();
          this.startGamepadCaptureLoop();
        }
        this.render();
      });

      keysWrap.appendChild(rebindBtn);
      row.append(lbl, keysWrap);
      list.appendChild(row);
    }

    rightCol.appendChild(list);
    layout.append(leftCol, rightCol);
    this.bodyEl.appendChild(layout);
    this.gamepadNav.syncFocus(false);
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.stopGamepadCaptureLoop();
    this.gamepadNav.destroy();
    window.removeEventListener('keydown', this.boundKeyDown, true);
    window.removeEventListener('mousedown', this.boundMouseDown, true);
    this.backdropEl.remove();
    if (this.ownsHostRoot) {
      this.hostRoot.remove();
    }
  }
}
