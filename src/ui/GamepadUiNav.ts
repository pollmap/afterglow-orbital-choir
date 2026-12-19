export type GpDir = 'up' | 'down' | 'left' | 'right';

export interface GamepadUiNavConfig {
  readonly rootEl: HTMLElement;
  readonly isActive: () => boolean;
  readonly isSuppressed?: () => boolean;
  readonly getFocusables: () => HTMLElement[];
  readonly onDirection?: (dir: GpDir, focusedEl: HTMLElement | null) => boolean;
  readonly onConfirm?: (focusedEl: HTMLElement | null) => boolean;
  readonly onBack?: () => boolean;
  readonly onAltX?: (focusedEl: HTMLElement | null) => boolean;
  readonly onAltY?: (focusedEl: HTMLElement | null) => boolean;
  readonly onTabPrev?: () => boolean;
  readonly onTabNext?: () => boolean;
  readonly onStart?: (focusedEl: HTMLElement | null) => boolean;
  readonly onHoverAudio?: () => void;
  readonly onConfirmAudio?: () => void;
  readonly onFocusChanged?: (focusedEl: HTMLElement | null) => void;
  readonly axisDeadzone?: number;
  readonly repeatMs?: number;
  readonly wrapLinear?: boolean;
}

const DEFAULT_AXIS_DEADZONE = 0.45;
const DEFAULT_REPEAT_MS = 220;
const TRACKED_BUTTONS = [0, 1, 2, 3, 4, 5, 9, 12, 13, 14, 15] as const;

function readActiveGamepad(): Gamepad | null {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
    return null;
  }
  try {
    const pads = Array.from(navigator.getGamepads() ?? []);
    return pads.find((p): p is Gamepad => Boolean(p && p.connected)) ?? null;
  } catch {
    return null;
  }
}

function isBtnDown(pad: Gamepad, idx: number): boolean {
  const b = pad.buttons[idx];
  return Boolean(b && (b.pressed || b.value > 0.5));
}

function readPadDirection(pad: Gamepad, deadzone: number): GpDir | null {
  if (isBtnDown(pad, 12)) return 'up';
  if (isBtnDown(pad, 13)) return 'down';
  if (isBtnDown(pad, 14)) return 'left';
  if (isBtnDown(pad, 15)) return 'right';

  const ax = pad.axes[0] ?? 0;
  const ay = pad.axes[1] ?? 0;
  const mag = Math.hypot(ax, ay);
  if (mag < deadzone) return null;

  if (Math.abs(ax) >= Math.abs(ay)) {
    return ax < 0 ? 'left' : 'right';
  }
  return ay < 0 ? 'up' : 'down';
}

function getElementKey(el: HTMLElement): string | null {
  return (
    el.dataset.gpKey ??
    el.dataset.testid ??
    el.dataset.action ??
    el.dataset.roomId ??
    el.dataset.tab ??
    el.dataset.attr ??
    el.dataset.el ??
    null
  );
}

function pickSpatialNeighbor(
  focusables: readonly HTMLElement[],
  current: HTMLElement,
  dir: GpDir,
  wrapLinear: boolean,
): HTMLElement | null {
  if (focusables.length === 0) return null;
  const curIdx = focusables.indexOf(current);
  if (curIdx < 0) return focusables[0] ?? null;

  const curRect = current.getBoundingClientRect();
  const curX = curRect.left + curRect.width * 0.5;
  const curY = curRect.top + curRect.height * 0.5;

  let bestEl: HTMLElement | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const cand of focusables) {
    if (cand === current) continue;
    const r = cand.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    const cx = r.left + r.width * 0.5;
    const cy = r.top + r.height * 0.5;
    const dx = cx - curX;
    const dy = cy - curY;

    let valid = false;
    let primary = 0;
    let cross = 0;

    if (dir === 'left' && dx < -4) {
      valid = true;
      primary = -dx;
      cross = Math.abs(dy);
    } else if (dir === 'right' && dx > 4) {
      valid = true;
      primary = dx;
      cross = Math.abs(dy);
    } else if (dir === 'up' && dy < -4) {
      valid = true;
      primary = -dy;
      cross = Math.abs(dx);
    } else if (dir === 'down' && dy > 4) {
      valid = true;
      primary = dy;
      cross = Math.abs(dx);
    }

    if (!valid) continue;
    const score = primary + cross * 2.4;
    if (score < bestScore) {
      bestScore = score;
      bestEl = cand;
    }
  }

  if (bestEl) return bestEl;

  if (!wrapLinear && focusables.length <= 1) return current;
  const step = dir === 'left' || dir === 'up' ? -1 : 1;
  if (wrapLinear) {
    return focusables[(curIdx + step + focusables.length) % focusables.length] ?? current;
  }
  const clamped = Math.max(0, Math.min(focusables.length - 1, curIdx + step));
  return focusables[clamped] ?? current;
}

/**
 * Independent DOM Gamepad UI Navigator.
 * - Polls `navigator.getGamepads()` independently of `RoomScene` pause blocking.
 * - Persists logical focus key/index across `innerHTML = ''` modal re-renders.
 * - Pauses automatically when `isSuppressed()` is true (e.g. keybind capture) and
 *   snapshots held buttons on activation/unsuppression to prevent bleed-through.
 */
export class GamepadUiNav {
  private readonly config: GamepadUiNavConfig;
  private readonly deadzone: number;
  private readonly repeatMs: number;
  private readonly wrapLinear: boolean;

  private rafId: number | null = null;
  private destroyed = false;
  private wasActive = false;
  private wasSuppressed = false;

  private focusedKey: string | null = null;
  private focusedIndex = 0;
  private currentFocusedEl: HTMLElement | null = null;
  private highlightActive = false;

  private readonly prevButtons = new Map<number, boolean>();
  private heldDir: GpDir | null = null;
  private nextDirRepeatAtMs = 0;

  constructor(config: GamepadUiNavConfig) {
    this.config = config;
    this.deadzone = config.axisDeadzone ?? DEFAULT_AXIS_DEADZONE;
    this.repeatMs = config.repeatMs ?? DEFAULT_REPEAT_MS;
    this.wrapLinear = config.wrapLinear ?? true;
    this.startLoop();
  }

  private startLoop(): void {
    if (this.destroyed || typeof requestAnimationFrame !== 'function') return;
    if (this.rafId !== null) return;

    const tick = (): void => {
      if (this.destroyed) return;
      this.pollOnce();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public snapshotButtons(): void {
    const pad = readActiveGamepad();
    this.prevButtons.clear();
    if (pad) {
      for (const idx of TRACKED_BUTTONS) {
        this.prevButtons.set(idx, isBtnDown(pad, idx));
      }
      this.heldDir = readPadDirection(pad, this.deadzone);
      this.nextDirRepeatAtMs = performance.now() + this.repeatMs;
    } else {
      this.heldDir = null;
    }
  }

  public resetFocus(preserveHighlight = false): void {
    this.focusedKey = null;
    this.focusedIndex = 0;
    if (!preserveHighlight) {
      this.clearHighlight();
    }
  }

  public setFocusKey(key: string | null, showHighlight = false): void {
    this.focusedKey = key;
    if (showHighlight) {
      this.highlightActive = true;
    }
    this.syncFocus(false);
  }

  public getFocusedElement(): HTMLElement | null {
    return this.currentFocusedEl;
  }

  public clearHighlight(): void {
    this.highlightActive = false;
    this.currentFocusedEl?.classList.remove('is-gp-focused');
    this.config.rootEl
      .querySelectorAll('.is-gp-focused')
      .forEach((node) => node.classList.remove('is-gp-focused'));
    this.currentFocusedEl = null;
  }

  /**
   * Re-resolves logical focus after a modal re-renders (`innerHTML = ''`).
   */
  public syncFocus(scrollIntoView = false): HTMLElement | null {
    if (this.destroyed || !this.config.isActive()) {
      this.clearHighlight();
      return null;
    }

    const focusables = this.config.getFocusables().filter((el) => {
      if (!el.isConnected) return false;
      if ((el as HTMLButtonElement).disabled) return false;
      return true;
    });

    this.config.rootEl
      .querySelectorAll('.is-gp-focused')
      .forEach((node) => node.classList.remove('is-gp-focused'));

    if (focusables.length === 0) {
      this.currentFocusedEl = null;
      return null;
    }

    let resolved: HTMLElement | null = null;
    if (this.focusedKey) {
      resolved = focusables.find((el) => getElementKey(el) === this.focusedKey) ?? null;
    }
    if (!resolved) {
      const idx = Math.max(0, Math.min(focusables.length - 1, this.focusedIndex));
      resolved = focusables[idx] ?? focusables[0] ?? null;
    }

    if (resolved) {
      this.focusedIndex = Math.max(0, focusables.indexOf(resolved));
      this.focusedKey = getElementKey(resolved);
      if (this.highlightActive) {
        resolved.classList.add('is-gp-focused');
        if (scrollIntoView && typeof resolved.scrollIntoView === 'function') {
          resolved.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
      }
    }

    this.currentFocusedEl = resolved;
    return resolved;
  }

  private isJustPressed(pad: Gamepad, idx: number): boolean {
    const down = isBtnDown(pad, idx);
    const was = this.prevButtons.get(idx) ?? false;
    this.prevButtons.set(idx, down);
    return down && !was;
  }

  public pollOnce(nowMs = performance.now()): void {
    if (this.destroyed) return;

    const active = this.config.isActive();
    if (!active) {
      if (this.wasActive) {
        this.wasActive = false;
        this.clearHighlight();
      }
      this.wasSuppressed = false;
      return;
    }

    const pad = readActiveGamepad();

    if (!this.wasActive) {
      this.wasActive = true;
      this.snapshotButtons();
      if (pad) {
        this.highlightActive = true;
      }
      this.syncFocus(false);
      return;
    }

    const suppressed = Boolean(this.config.isSuppressed?.());
    if (suppressed) {
      this.wasSuppressed = true;
      this.snapshotButtons();
      return;
    }
    if (this.wasSuppressed) {
      this.wasSuppressed = false;
      this.snapshotButtons();
      this.syncFocus(false);
      return;
    }

    if (!pad) {
      this.prevButtons.clear();
      this.heldDir = null;
      return;
    }

    // Read directional navigation (edge-trigger + 220ms repeat throttle)
    const dir = readPadDirection(pad, this.deadzone);
    let fireDir: GpDir | null = null;
    if (dir !== null) {
      if (dir !== this.heldDir) {
        this.heldDir = dir;
        this.nextDirRepeatAtMs = nowMs + this.repeatMs;
        fireDir = dir;
      } else if (nowMs >= this.nextDirRepeatAtMs) {
        this.nextDirRepeatAtMs = nowMs + this.repeatMs;
        fireDir = dir;
      }
    } else {
      this.heldDir = null;
    }

    const justA = this.isJustPressed(pad, 0);
    const justB = this.isJustPressed(pad, 1);
    const justX = this.isJustPressed(pad, 2);
    const justY = this.isJustPressed(pad, 3);
    const justLB = this.isJustPressed(pad, 4);
    const justRB = this.isJustPressed(pad, 5);
    const justStart = this.isJustPressed(pad, 9);
    // Keep D-pad prevButtons fresh for snapshot consistency
    for (const dBtn of [12, 13, 14, 15]) {
      this.prevButtons.set(dBtn, isBtnDown(pad, dBtn));
    }

    const anyPadAction =
      fireDir !== null || justA || justB || justX || justY || justLB || justRB || justStart;
    if (anyPadAction && !this.highlightActive) {
      this.highlightActive = true;
    }

    let focused = this.syncFocus(false);

    if (justLB && this.config.onTabPrev?.()) {
      this.config.onHoverAudio?.();
      this.syncFocus(false);
      return;
    }
    if (justRB && this.config.onTabNext?.()) {
      this.config.onHoverAudio?.();
      this.syncFocus(false);
      return;
    }

    if (fireDir !== null) {
      const handled = this.config.onDirection?.(fireDir, focused) ?? false;
      if (!handled) {
        const focusables = this.config.getFocusables().filter((el) => el.isConnected && !(el as HTMLButtonElement).disabled);
        if (focusables.length > 0) {
          const cur = focused && focusables.includes(focused) ? focused : focusables[0]!;
          const next = pickSpatialNeighbor(focusables, cur, fireDir, this.wrapLinear);
          if (next) {
            this.focusedIndex = Math.max(0, focusables.indexOf(next));
            this.focusedKey = getElementKey(next);
            focused = this.syncFocus(true);
            this.config.onHoverAudio?.();
            this.config.onFocusChanged?.(focused);
          }
        }
      } else {
        this.config.onHoverAudio?.();
        focused = this.syncFocus(true);
      }
    }

    if (justB) {
      if (this.config.onBack?.()) {
        this.config.onHoverAudio?.();
        return;
      }
    }

    if (justStart) {
      if (this.config.onStart?.(focused)) {
        this.config.onConfirmAudio?.();
        return;
      }
    }

    if (justX) {
      if (this.config.onAltX?.(focused)) {
        this.config.onConfirmAudio?.();
        this.syncFocus(false);
        return;
      }
    }

    if (justY) {
      if (this.config.onAltY?.(focused)) {
        this.config.onConfirmAudio?.();
        this.syncFocus(false);
        return;
      }
    }

    if (justA) {
      if (this.config.onConfirm) {
        if (this.config.onConfirm(focused)) {
          this.config.onConfirmAudio?.();
          this.syncFocus(false);
        }
      } else if (focused && !(focused as HTMLButtonElement).disabled) {
        this.config.onConfirmAudio?.();
        focused.click();
        this.syncFocus(false);
      }
    }
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.clearHighlight();
  }
}
