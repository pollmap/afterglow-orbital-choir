import './styles/gothic-hud.css';
import type { GameAction, TouchControlsMode } from '../domain/input/InputActions';
import type { AstrolabeTier } from '../domain/quests/StoryState';

export interface TouchInputSink {
  setTouchAxis: (x: number, y: number) => void;
  setTouchAction: (action: GameAction, pressed: boolean) => void;
  clearTouchInputs: () => void;
  isTouchUiVisible: () => boolean;
  getTouchControlsMode?: () => TouchControlsMode;
}

export interface TouchControlsOverlayOptions {
  readonly container?: HTMLElement | string;
  readonly inputManager: TouchInputSink;
}

export interface TouchOverlayUpdateState {
  readonly visible: boolean;
  readonly reduceMotion?: boolean;
  readonly astrolabeTier?: AstrolabeTier;
  readonly interactPrompt?: string | null;
  readonly riteReady?: boolean;
  readonly riteCooldownPct?: number;
  readonly healCharges?: number;
  readonly isFloating?: boolean;
  readonly floatRatio?: number;
  readonly isAirborne?: boolean;
  readonly isChargingHeavy?: boolean;
}

interface ActionButtonSpec {
  readonly action: GameAction;
  readonly label: string;
  readonly subLabel?: string;
  readonly slotClass: string;
  readonly svg: string;
}

const ACTION_BUTTON_SPECS: readonly ActionButtonSpec[] = [
  {
    action: 'light_attack',
    label: '공격',
    slotClass: 'is-primary is-attack',
    svg: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19L19 5M14 5h5v5M7 13l4 4"/></svg>',
  },
  {
    action: 'heavy_attack',
    label: '강공',
    subLabel: '차지',
    slotClass: 'is-heavy',
    svg: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20L18 6M13 4l7 7M10 14l4 4"/></svg>',
  },
  {
    action: 'jump',
    label: '도약',
    subLabel: '부유',
    slotClass: 'is-jump',
    svg: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V6M6 12l6-6 6 6"/><path d="M7 20h10" opacity="0.6"/></svg>',
  },
  {
    action: 'dodge',
    label: '회피',
    slotClass: 'is-dodge',
    svg: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h12M12 7l5 5-5 5M19 6v12"/></svg>',
  },
  {
    action: 'guard_parry',
    label: '방어',
    slotClass: 'is-guard',
    svg: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h12v7c0 4.5-3 7.5-6 9-3-1.5-6-4.5-6-9V4z"/></svg>',
  },
  {
    action: 'rite',
    label: '성술',
    slotClass: 'is-rite',
    svg: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.5"/><circle cx="12" cy="12" r="7.5" stroke-dasharray="3 2"/></svg>',
  },
  {
    action: 'heal',
    label: '성유',
    slotClass: 'is-heal',
    svg: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4h6M10 4v4l-4 7a4 4 0 0 0 3.5 5h5A4 4 0 0 0 18 15l-4-7V4"/></svg>',
  },
];

function resolveParent(target?: HTMLElement | string): HTMLElement {
  if (typeof target === 'string') {
    const found = document.querySelector<HTMLElement>(target);
    if (found) return found;
  } else if (target) {
    return target;
  }
  return document.getElementById('game') ?? document.body;
}

export function stripBracketPromptPrefix(rawPrompt: string): string {
  return rawPrompt
    .replace(/\[[^\]]+\]\s*/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export class TouchControlsOverlay {
  private readonly root: HTMLDivElement;
  private readonly inputManager: TouchInputSink;
  private readonly joystickEl: HTMLDivElement;
  private readonly thumbEl: HTMLDivElement;
  private readonly actionsEl: HTMLDivElement;
  private readonly interactPillEl: HTMLButtonElement;
  private readonly interactTextEl: HTMLSpanElement;

  private readonly actionButtons = new Map<GameAction, HTMLButtonElement>();
  private readonly riteSweepEl: HTMLDivElement | null = null;
  private readonly healBadgeEl: HTMLSpanElement | null = null;
  private readonly jumpSubEl: HTMLSpanElement | null = null;

  private activeStickPointerId: number | null = null;
  private readonly activeButtonPointers = new Map<number, { action: GameAction; el: HTMLElement }>();
  private interactTapDownAtMs = 0;
  private interactReleaseTimer: number | null = null;

  private visibleFlag = false;
  private destroyed = false;
  private prevCleanPrompt = '';
  private prevVisible = false;
  private prevTier: AstrolabeTier = 0;
  private prevReduceMotion = false;

  private readonly boundWindowBlur: () => void;
  private readonly boundVisibilityChange: () => void;

  constructor(options: TouchControlsOverlayOptions) {
    this.inputManager = options.inputManager;
    const parent = resolveParent(options.container);

    this.root = document.createElement('div');
    this.root.className = 'ag-touch-layer is-hidden theme-tier-0';
    this.root.dataset.testid = 'touch-controls';
    this.root.dataset.touchUi = 'true';
    this.root.setAttribute('aria-label', '터치 조작 오버레이');
    this.root.setAttribute('aria-hidden', 'true');

    // Left Floating Analog Pad
    this.joystickEl = document.createElement('div');
    this.joystickEl.className = 'ag-touch-joystick';
    this.joystickEl.dataset.testid = 'touch-joystick';
    this.joystickEl.dataset.touchUi = 'true';
    this.joystickEl.setAttribute('role', 'slider');
    this.joystickEl.setAttribute('aria-label', '이동 조이스틱');
    this.joystickEl.innerHTML = `
      <div class="ag-touch-joystick-shell">
        <div class="ag-touch-joystick-ring"></div>
        <span class="ag-touch-dir is-up" aria-hidden="true">▲</span>
        <span class="ag-touch-dir is-down" aria-hidden="true">▼</span>
        <span class="ag-touch-dir is-left" aria-hidden="true">◀</span>
        <span class="ag-touch-dir is-right" aria-hidden="true">▶</span>
        <div class="ag-touch-thumb" data-el="thumb"></div>
      </div>
    `;
    this.thumbEl = this.joystickEl.querySelector<HTMLDivElement>('[data-el="thumb"]')!;

    // Contextual Floating Interact Pill
    this.interactPillEl = document.createElement('button');
    this.interactPillEl.type = 'button';
    this.interactPillEl.className = 'ag-interact-pill';
    this.interactPillEl.dataset.testid = 'touch-interact';
    this.interactPillEl.dataset.touchAction = 'interact';
    this.interactPillEl.dataset.touchUi = 'true';
    this.interactPillEl.hidden = true;
    this.interactPillEl.innerHTML = `
      <span class="ag-interact-pill-sigil" aria-hidden="true">◈</span>
      <span class="ag-interact-pill-text" data-el="interact-text"></span>
    `;
    this.interactTextEl = this.interactPillEl.querySelector<HTMLSpanElement>('[data-el="interact-text"]')!;

    // Right Orbital Action Arc
    this.actionsEl = document.createElement('div');
    this.actionsEl.className = 'ag-touch-actions';
    this.actionsEl.dataset.testid = 'touch-actions';
    this.actionsEl.dataset.touchUi = 'true';

    for (const spec of ACTION_BUTTON_SPECS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `ag-touch-btn ${spec.slotClass}`;
      btn.dataset.touchAction = spec.action;
      btn.dataset.testid = `touch-btn-${spec.action}`;
      btn.dataset.touchUi = 'true';
      btn.setAttribute('aria-label', spec.label);

      const extraHtml =
        spec.action === 'rite'
          ? '<div class="ag-touch-cd-sweep" data-el="rite-sweep" style="--cd-pct:0"></div>'
          : spec.action === 'heal'
            ? '<span class="ag-touch-badge" data-el="heal-badge">3</span>'
            : spec.subLabel
              ? `<span class="ag-touch-btn-sub" data-el="btn-sub">${spec.subLabel}</span>`
              : '';

      btn.innerHTML = `
        <span class="ag-touch-btn-inner">
          ${spec.svg}
          <span class="ag-touch-btn-label">${spec.label}</span>
          ${extraHtml}
        </span>
      `;

      if (spec.action === 'rite') {
        this.riteSweepEl = btn.querySelector<HTMLDivElement>('[data-el="rite-sweep"]');
      } else if (spec.action === 'heal') {
        this.healBadgeEl = btn.querySelector<HTMLSpanElement>('[data-el="heal-badge"]');
      } else if (spec.action === 'jump') {
        this.jumpSubEl = btn.querySelector<HTMLSpanElement>('[data-el="btn-sub"]');
      }

      this.bindActionButtonEvents(btn, spec.action);
      this.actionButtons.set(spec.action, btn);
      this.actionsEl.appendChild(btn);
    }

    this.bindJoystickEvents();
    this.bindInteractPillEvents();

    this.root.appendChild(this.joystickEl);
    this.root.appendChild(this.interactPillEl);
    this.root.appendChild(this.actionsEl);
    parent.appendChild(this.root);

    this.boundWindowBlur = (): void => {
      this.releaseAllActivePointers();
    };
    this.boundVisibilityChange = (): void => {
      if (typeof document !== 'undefined' && document.hidden) {
        this.releaseAllActivePointers();
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('blur', this.boundWindowBlur);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.boundVisibilityChange);
    }
  }

  public isVisible(): boolean {
    return this.visibleFlag;
  }

  public getRootElement(): HTMLDivElement {
    return this.root;
  }

  public update(state: TouchOverlayUpdateState): void {
    if (this.destroyed) return;

    const visible = Boolean(state.visible);
    this.visibleFlag = visible;

    if (visible !== this.prevVisible) {
      this.prevVisible = visible;
      this.root.classList.toggle('is-visible', visible);
      this.root.classList.toggle('is-hidden', !visible);
      this.root.setAttribute('aria-hidden', String(!visible));
      if (!visible) {
        this.releaseAllActivePointers();
      }
    }

    const tier = state.astrolabeTier ?? 0;
    if (tier !== this.prevTier) {
      this.root.classList.remove(`theme-tier-${this.prevTier}`);
      this.root.classList.add(`theme-tier-${tier}`);
      this.prevTier = tier;
    }

    const reduceMotion = Boolean(state.reduceMotion);
    if (reduceMotion !== this.prevReduceMotion) {
      this.prevReduceMotion = reduceMotion;
      this.root.classList.toggle('is-reduce-motion', reduceMotion);
    }

    const rawPrompt = visible && state.interactPrompt ? state.interactPrompt : '';
    const cleanPrompt = rawPrompt ? stripBracketPromptPrefix(rawPrompt) : '';
    if (cleanPrompt !== this.prevCleanPrompt) {
      this.prevCleanPrompt = cleanPrompt;
      if (cleanPrompt) {
        this.interactTextEl.textContent = cleanPrompt;
        this.interactPillEl.hidden = false;
        this.interactPillEl.classList.add('is-visible');
      } else {
        this.interactPillEl.classList.remove('is-visible');
        this.interactPillEl.hidden = true;
      }
    }

    const riteBtn = this.actionButtons.get('rite');
    if (riteBtn) {
      const cdPct = Math.max(0, Math.min(100, Math.round(state.riteCooldownPct ?? 0)));
      riteBtn.classList.toggle('is-ready', Boolean(state.riteReady) && cdPct === 0);
      riteBtn.classList.toggle('is-cooldown', cdPct > 0);
      if (this.riteSweepEl) {
        this.riteSweepEl.style.setProperty('--cd-pct', String(cdPct));
      }
    }

    const healBtn = this.actionButtons.get('heal');
    if (healBtn && this.healBadgeEl) {
      const charges = Math.max(0, Math.floor(state.healCharges ?? 0));
      this.healBadgeEl.textContent = String(charges);
      healBtn.classList.toggle('is-empty', charges <= 0);
    }

    const jumpBtn = this.actionButtons.get('jump');
    if (jumpBtn) {
      const isFloating = Boolean(state.isFloating);
      const isAirborne = Boolean(state.isAirborne);
      jumpBtn.classList.toggle('is-floating', isFloating);
      jumpBtn.classList.toggle('is-airborne', isAirborne);
      if (this.jumpSubEl) {
        this.jumpSubEl.textContent = isFloating ? '부유 중' : isAirborne ? '홀드 부유' : '부유';
      }
    }

    const heavyBtn = this.actionButtons.get('heavy_attack');
    if (heavyBtn) {
      heavyBtn.classList.toggle('is-charging', Boolean(state.isChargingHeavy));
    }
  }

  private bindJoystickEvents(): void {
    const updateFromClientPos = (clientX: number, clientY: number): void => {
      const rect = this.joystickEl.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const maxRadius = Math.max(24, rect.width * 0.36);

      const dx = clientX - cx;
      const dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      const clampedDist = Math.min(dist, maxRadius);
      const angle = dist > 0.001 ? Math.atan2(dy, dx) : 0;

      const offsetX = dist > 0.001 ? Math.cos(angle) * clampedDist : 0;
      const offsetY = dist > 0.001 ? Math.sin(angle) * clampedDist : 0;

      const normX = Math.max(-1, Math.min(1, offsetX / maxRadius));
      const normY = Math.max(-1, Math.min(1, offsetY / maxRadius));

      this.thumbEl.style.setProperty('--joy-x', `${offsetX.toFixed(1)}px`);
      this.thumbEl.style.setProperty('--joy-y', `${offsetY.toFixed(1)}px`);
      this.joystickEl.classList.add('is-active');
      this.inputManager.setTouchAxis?.(normX, normY);
    };

    const resetStick = (pointerId: number): void => {
      if (this.activeStickPointerId !== pointerId) return;
      this.activeStickPointerId = null;
      this.thumbEl.style.setProperty('--joy-x', '0px');
      this.thumbEl.style.setProperty('--joy-y', '0px');
      this.joystickEl.classList.remove('is-active');
      this.inputManager.setTouchAxis?.(0, 0);
    };

    this.joystickEl.addEventListener('pointerdown', (ev: PointerEvent) => {
      if (this.destroyed || !this.visibleFlag) return;
      if (this.activeStickPointerId !== null) return;
      ev.preventDefault();
      ev.stopPropagation();
      this.activeStickPointerId = ev.pointerId;
      try {
        this.joystickEl.setPointerCapture(ev.pointerId);
      } catch {
        // Ignore synthetic pointer events without active capture target
      }
      updateFromClientPos(ev.clientX, ev.clientY);
    });

    this.joystickEl.addEventListener('pointermove', (ev: PointerEvent) => {
      if (this.destroyed || ev.pointerId !== this.activeStickPointerId) return;
      ev.preventDefault();
      updateFromClientPos(ev.clientX, ev.clientY);
    });

    this.joystickEl.addEventListener('pointerup', (ev: PointerEvent) => {
      resetStick(ev.pointerId);
    });
    this.joystickEl.addEventListener('pointercancel', (ev: PointerEvent) => {
      resetStick(ev.pointerId);
    });
    this.joystickEl.addEventListener('lostpointercapture', (ev: PointerEvent) => {
      resetStick(ev.pointerId);
    });
  }

  private bindActionButtonEvents(btn: HTMLButtonElement, action: GameAction): void {
    const releasePointer = (pointerId: number): void => {
      const entry = this.activeButtonPointers.get(pointerId);
      if (!entry) return;
      this.activeButtonPointers.delete(pointerId);

      let stillHeld = false;
      for (const other of this.activeButtonPointers.values()) {
        if (other.action === entry.action) {
          stillHeld = true;
          break;
        }
      }
      if (!stillHeld) {
        entry.el.classList.remove('is-pressed');
        this.inputManager.setTouchAction?.(entry.action, false);
      }
    };

    btn.addEventListener('pointerdown', (ev: PointerEvent) => {
      if (this.destroyed || !this.visibleFlag) return;
      ev.preventDefault();
      ev.stopPropagation();
      try {
        btn.setPointerCapture(ev.pointerId);
      } catch {
        // Ignore synthetic pointer events without active capture target
      }
      this.activeButtonPointers.set(ev.pointerId, { action, el: btn });
      btn.classList.add('is-pressed');
      this.inputManager.setTouchAction?.(action, true);
    });

    btn.addEventListener('pointerup', (ev: PointerEvent) => {
      ev.preventDefault();
      releasePointer(ev.pointerId);
    });
    btn.addEventListener('pointercancel', (ev: PointerEvent) => {
      releasePointer(ev.pointerId);
    });
    btn.addEventListener('lostpointercapture', (ev: PointerEvent) => {
      releasePointer(ev.pointerId);
    });
  }

  private bindInteractPillEvents(): void {
    const releaseInteract = (pointerId: number): void => {
      const entry = this.activeButtonPointers.get(pointerId);
      if (!entry) return;
      this.activeButtonPointers.delete(pointerId);
      this.interactPillEl.classList.remove('is-pressed');

      const elapsed = performance.now() - this.interactTapDownAtMs;
      if (elapsed < 34) {
        if (this.interactReleaseTimer !== null) {
          window.clearTimeout(this.interactReleaseTimer);
        }
        this.interactReleaseTimer = window.setTimeout(() => {
          this.interactReleaseTimer = null;
          if (!this.destroyed) {
            this.inputManager.setTouchAction?.('interact', false);
          }
        }, Math.max(16, Math.ceil(34 - elapsed)));
      } else {
        this.inputManager.setTouchAction?.('interact', false);
      }
    };

    this.interactPillEl.addEventListener('pointerdown', (ev: PointerEvent) => {
      if (this.destroyed || !this.visibleFlag || this.interactPillEl.hidden) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (this.interactReleaseTimer !== null) {
        window.clearTimeout(this.interactReleaseTimer);
        this.interactReleaseTimer = null;
      }
      this.interactTapDownAtMs = performance.now();
      try {
        this.interactPillEl.setPointerCapture(ev.pointerId);
      } catch {
        // Ignore synthetic pointer events without active capture target
      }
      this.activeButtonPointers.set(ev.pointerId, {
        action: 'interact',
        el: this.interactPillEl,
      });
      this.interactPillEl.classList.add('is-pressed');
      this.inputManager.setTouchAction?.('interact', true);
    });

    this.interactPillEl.addEventListener('pointerup', (ev: PointerEvent) => {
      ev.preventDefault();
      releaseInteract(ev.pointerId);
    });
    this.interactPillEl.addEventListener('pointercancel', (ev: PointerEvent) => {
      releaseInteract(ev.pointerId);
    });
    this.interactPillEl.addEventListener('lostpointercapture', (ev: PointerEvent) => {
      releaseInteract(ev.pointerId);
    });
  }

  private releaseAllActivePointers(): void {
    if (this.interactReleaseTimer !== null) {
      window.clearTimeout(this.interactReleaseTimer);
      this.interactReleaseTimer = null;
    }
    this.activeStickPointerId = null;
    this.thumbEl.style.setProperty('--joy-x', '0px');
    this.thumbEl.style.setProperty('--joy-y', '0px');
    this.joystickEl.classList.remove('is-active');

    for (const entry of this.activeButtonPointers.values()) {
      entry.el.classList.remove('is-pressed');
    }
    this.activeButtonPointers.clear();
    this.interactPillEl.classList.remove('is-pressed');
    this.inputManager.clearTouchInputs?.();
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener('blur', this.boundWindowBlur);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.boundVisibilityChange);
    }
    this.releaseAllActivePointers();
    this.root.remove();
  }
}
