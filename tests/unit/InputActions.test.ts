import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ALL_GAME_ACTIONS,
  createDefaultActionBindings,
  DEFAULT_ACTION_BINDINGS,
  formatInputSourceLabel,
  inputSourceEquals,
  rebindAction,
  sanitizeActionBindingMap,
  sanitizeTouchControlsMode,
  type InputDeviceKind,
  type TouchControlsMode,
} from '../../src/domain/input/InputActions';
import {
  DEFAULT_INPUT_BINDINGS_STORAGE_KEY,
  DEFAULT_TOUCH_CONTROLS_STORAGE_KEY,
  loadTouchControlsMode,
  saveTouchControlsMode,
} from '../../src/infrastructure/input/InputBindingsRepository';
import { InputManager, isInteractiveUiTarget } from '../../src/infrastructure/input/InputManager';

describe('InputActions (Universal PC Bindings & Conflict-Safe Rebinding)', () => {
  it('replaces legacy J/K/L/G with universal Mouse+WASD bindings and separates M (world_map) from F1 (astrolabe_tier)', () => {
    const defaults = createDefaultActionBindings();
    expect(defaults.move_left.primary).toEqual({ kind: 'key', code: 'KeyA' });
    expect(defaults.move_right.primary).toEqual({ kind: 'key', code: 'KeyD' });
    expect(defaults.light_attack.primary).toEqual({ kind: 'mouse', button: 0 });
    expect(defaults.light_attack.secondary).toEqual({ kind: 'key', code: 'KeyF' });
    expect(defaults.heavy_attack.primary).toEqual({ kind: 'key', code: 'KeyC' });
    expect(defaults.guard_parry.primary).toEqual({ kind: 'mouse', button: 2 });
    expect(defaults.rite.primary).toEqual({ kind: 'key', code: 'KeyQ' });
    expect(defaults.heal.primary).toEqual({ kind: 'key', code: 'KeyR' });
    expect(defaults.interact.primary).toEqual({ kind: 'key', code: 'KeyE' });
    expect(defaults.world_map.primary).toEqual({ kind: 'key', code: 'KeyM' });
    expect(defaults.equipment_menu.primary).toEqual({ kind: 'key', code: 'Tab' });
    expect(defaults.astrolabe_tier.primary).toEqual({ kind: 'key', code: 'F1' });
    expect(defaults.pause.primary).toEqual({ kind: 'key', code: 'Escape' });

    // Ensure no legacy J/K/L/G keys appear anywhere in default bindings
    for (const action of ALL_GAME_ACTIONS) {
      const entry = defaults[action];
      for (const src of [entry.primary, entry.secondary]) {
        if (src?.kind === 'key') {
          expect(['KeyJ', 'KeyK', 'KeyL', 'KeyG']).not.toContain(src.code);
        }
      }
    }
  });

  it('swaps conflicting primary bindings cleanly on rebindAction so no action is stranded', () => {
    const map = createDefaultActionBindings();
    // Rebind heal (KeyR) to KeyQ (currently rite's primary)
    const updated = rebindAction(map, 'heal', { kind: 'key', code: 'KeyQ' });
    expect(updated.heal.primary).toEqual({ kind: 'key', code: 'KeyQ' });
    expect(updated.rite.primary).toEqual({ kind: 'key', code: 'KeyR' });

    // Pause remains bound even if someone swaps Escape with another key
    const pauseSwapped = rebindAction(updated, 'world_map', { kind: 'key', code: 'Escape' });
    expect(pauseSwapped.world_map.primary).toEqual({ kind: 'key', code: 'Escape' });
    expect(pauseSwapped.pause.primary).toEqual({ kind: 'key', code: 'KeyM' });
  });

  it('sanitizes corrupt persisted binding payloads back to valid defaults and formats readable labels', () => {
    const sanitized = sanitizeActionBindingMap({
      jump: { primary: { kind: 'key', code: 'KeyZ' } },
      pause: { primary: { kind: 'invalid' } },
      light_attack: 'corrupt',
    });
    expect(sanitized.jump.primary).toEqual({ kind: 'key', code: 'KeyZ' });
    expect(sanitized.pause.primary).toEqual(DEFAULT_ACTION_BINDINGS.pause.primary);
    expect(sanitized.light_attack.primary).toEqual(DEFAULT_ACTION_BINDINGS.light_attack.primary);

    expect(formatInputSourceLabel({ kind: 'mouse', button: 0 })).toBe('LMB');
    expect(formatInputSourceLabel({ kind: 'mouse', button: 2 })).toBe('RMB');
    expect(formatInputSourceLabel({ kind: 'key', code: 'Space' })).toBe('Space');
    expect(formatInputSourceLabel({ kind: 'key', code: 'KeyE' })).toBe('E');
    expect(formatInputSourceLabel({ kind: 'gamepad_button', index: 4 })).toBe('LB');
    expect(formatInputSourceLabel({ kind: 'gamepad_button', index: 10 })).toBe('L3');
    expect(formatInputSourceLabel({ kind: 'gamepad_button', index: 11 })).toBe('R3');
    expect(formatInputSourceLabel({ kind: 'gamepad_button', index: 12 })).toBe('D-Up');
    expect(inputSourceEquals({ kind: 'key', code: 'KeyA' }, { kind: 'key', code: 'KeyA' })).toBe(true);
    expect(inputSourceEquals({ kind: 'key', code: 'KeyA' }, { kind: 'mouse', button: 0 })).toBe(false);

    // Conflict-safe rebinding for equipment_menu & astrolabe_tier
    const map = createDefaultActionBindings();
    const reboundEquip = rebindAction(map, 'equipment_menu', { kind: 'gamepad_button', index: 10 });
    expect(reboundEquip.equipment_menu.primary).toEqual({ kind: 'gamepad_button', index: 10 });
    const reboundTier = rebindAction(reboundEquip, 'astrolabe_tier', { kind: 'gamepad_button', index: 11 });
    expect(reboundTier.astrolabe_tier.primary).toEqual({ kind: 'gamepad_button', index: 11 });
  });

  it('supports TouchControlsMode persistence under afterglow_v4_touch_controls_v1 while preserving bindings key', () => {
    expect(DEFAULT_INPUT_BINDINGS_STORAGE_KEY).toBe('afterglow_v4_input_bindings_v1');
    expect(DEFAULT_TOUCH_CONTROLS_STORAGE_KEY).toBe('afterglow_v4_touch_controls_v1');

    const devices: InputDeviceKind[] = ['kbm', 'gamepad', 'touch'];
    const modes: TouchControlsMode[] = ['auto', 'always', 'off'];
    expect(devices).toHaveLength(3);
    expect(modes).toHaveLength(3);

    expect(sanitizeTouchControlsMode('always')).toBe('always');
    expect(sanitizeTouchControlsMode('off')).toBe('off');
    expect(sanitizeTouchControlsMode('auto')).toBe('auto');
    expect(sanitizeTouchControlsMode('invalid')).toBe('auto');

    const store = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
      },
    });

    expect(loadTouchControlsMode()).toBe('auto');
    saveTouchControlsMode('always');
    expect(store.get(DEFAULT_TOUCH_CONTROLS_STORAGE_KEY)).toBe('always');
    expect(loadTouchControlsMode()).toBe('always');
    saveTouchControlsMode('off');
    expect(loadTouchControlsMode()).toBe('off');
    store.set(DEFAULT_TOUCH_CONTROLS_STORAGE_KEY, 'corrupt_mode');
    expect(loadTouchControlsMode()).toBe('auto');
  });
});

interface MockWindowEnv {
  dispatch: (type: string, ev?: Record<string, unknown>) => void;
  setViewport: (w: number, h: number, coarse?: boolean, maxTouchPoints?: number) => void;
}

function createMockBrowserEnv(
  initialW = 1280,
  initialH = 720,
  initialCoarse = false,
  initialMaxTouchPoints = 0,
): MockWindowEnv {
  const winListeners = new Map<string, Set<(ev: Record<string, unknown>) => void>>();
  const docListeners = new Map<string, Set<(ev: Record<string, unknown>) => void>>();
  const store = new Map<string, string>();

  let width = initialW;
  let height = initialH;
  let coarse = initialCoarse;
  let maxTouchPoints = initialMaxTouchPoints;
  let hidden = false;

  const mockWindow = {
    get innerWidth() {
      return width;
    },
    get innerHeight() {
      return height;
    },
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    },
    matchMedia: (query: string) => ({
      matches: query.includes('coarse') ? coarse : false,
    }),
    addEventListener: (type: string, fn: (ev: Record<string, unknown>) => void) => {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type)!.add(fn);
    },
    removeEventListener: (type: string, fn: (ev: Record<string, unknown>) => void) => {
      winListeners.get(type)?.delete(fn);
    },
  };

  const mockDocument = {
    get hidden() {
      return hidden;
    },
    getElementById: () => null,
    addEventListener: (type: string, fn: (ev: Record<string, unknown>) => void) => {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type)!.add(fn);
    },
    removeEventListener: (type: string, fn: (ev: Record<string, unknown>) => void) => {
      docListeners.get(type)?.delete(fn);
    },
  };

  const mockNavigator = {
    get maxTouchPoints() {
      return maxTouchPoints;
    },
    getGamepads: () => [],
  };

  vi.stubGlobal('window', mockWindow);
  vi.stubGlobal('document', mockDocument);
  vi.stubGlobal('navigator', mockNavigator);

  return {
    dispatch: (type: string, ev: Record<string, unknown> = {}) => {
      if (type === 'visibilitychange') {
        hidden = Boolean(ev.hidden);
        for (const fn of docListeners.get(type) ?? []) {
          fn(ev);
        }
        return;
      }
      for (const fn of winListeners.get(type) ?? []) {
        fn({ preventDefault: () => {}, ...ev });
      }
    },
    setViewport: (w: number, h: number, isCoarse = false, touchPoints = 0) => {
      width = w;
      height = h;
      coarse = isCoarse;
      maxTouchPoints = touchPoints;
    },
  };
}

describe('InputManager (Touch Unification, Synthetic Mouse Suppression & Safety Clears)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('merges touch axis deadzones and multi-touch actions alongside activeDevice', () => {
    createMockBrowserEnv(390, 844, true, 5);
    let now = 1000;
    const mgr = new InputManager({ nowMs: () => now });

    expect(mgr.isTouchUiVisible()).toBe(true);

    // Deadzone: |x| < 0.18 and |y| <= 0.45 should not trigger movement
    mgr.setTouchAxis(0.15, 0.4);
    let frame = mgr.pollFrame(1);
    expect(frame.moveX).toBe(0);
    expect(frame.moveY).toBe(0);

    // Active horizontal + jump + light_attack simultaneously
    mgr.setTouchAxis(0.85, -0.6);
    mgr.setTouchAction('jump', true);
    mgr.setTouchAction('light_attack', true);
    frame = mgr.pollFrame(1);
    expect(frame.activeDevice).toBe('touch');
    expect(frame.moveX).toBe(1);
    expect(frame.moveY).toBe(-1);
    expect(frame.held.move_right).toBe(true);
    expect(frame.held.move_up).toBe(true);
    expect(frame.held.jump).toBe(true);
    expect(frame.justPressed.jump).toBe(true);
    expect(frame.held.light_attack).toBe(true);
    expect(frame.justPressed.light_attack).toBe(true);

    // Holding jump continues while releasing light_attack produces justReleased
    mgr.setTouchAction('light_attack', false);
    frame = mgr.pollFrame(1);
    expect(frame.held.jump).toBe(true);
    expect(frame.justPressed.jump).toBe(false);
    expect(frame.held.light_attack).toBe(false);
    expect(frame.justReleased.light_attack).toBe(true);

    mgr.destroy();
  });

  it('merges simultaneous KBM KeyD and Touch jump inputs without overwriting either', () => {
    const env = createMockBrowserEnv(1280, 720, false, 0);
    const mgr = new InputManager();

    env.dispatch('keydown', { code: 'KeyD', repeat: false, target: null });
    mgr.setTouchAction('jump', true);

    const frame = mgr.pollFrame(1);
    expect(frame.moveX).toBe(1);
    expect(frame.held.move_right).toBe(true);
    expect(frame.held.jump).toBe(true);
    expect(frame.justPressed.jump).toBe(true);

    env.dispatch('keyup', { code: 'KeyD', target: null });
    mgr.setTouchAction('jump', false);
    const released = mgr.pollFrame(1);
    expect(released.moveX).toBe(0);
    expect(released.held.move_right).toBe(false);
    expect(released.held.jump).toBe(false);
    expect(released.justReleased.jump).toBe(true);

    mgr.destroy();
  });

  it('refreshes 650 ms synthetic mouse suppression when a >650 ms touch hold is released', () => {
    const env = createMockBrowserEnv(390, 844, true, 5);
    let now = 1000;
    const mgr = new InputManager({ nowMs: () => now });

    // Start holding jump via touch (e.g., 900 ms buoyancy glide > 650 ms)
    env.dispatch('touchstart');
    mgr.setTouchAction('jump', true);
    mgr.pollFrame(1);

    // Release after 900 ms (both setTouchAction(false) and browser touchend)
    now = 1900;
    mgr.setTouchAction('jump', false);
    env.dispatch('touchend');

    // Synthetic mousedown 100 ms after release must still be suppressed
    now = 2000;
    env.dispatch('mousedown', { button: 0, target: null });
    let frame = mgr.pollFrame(1);
    expect(frame.activeDevice).toBe('touch');
    expect(frame.lmbJustPressed).toBe(false);

    // Genuine mousedown >= 650 ms after release restores KBM
    now = 2550;
    env.dispatch('mousedown', { button: 0, target: null });
    frame = mgr.pollFrame(1);
    expect(frame.activeDevice).toBe('kbm');
    expect(frame.lmbJustPressed).toBe(true);

    mgr.destroy();
  });

  it('suppresses synthetic mouse events for 650 ms after touchstart or touch pointerdown', () => {
    const env = createMockBrowserEnv(1280, 720, false, 0);
    let now = 5000;
    const mgr = new InputManager({ nowMs: () => now });

    expect(mgr.isTouchUiVisible()).toBe(false);

    env.dispatch('touchstart');
    expect(mgr.getActiveDevice()).toBe('touch');

    // Synthetic mousedown at +120ms must be suppressed (no kbm flip, no LMB swing)
    now = 5120;
    env.dispatch('mousedown', { button: 0, target: null });
    let frame = mgr.pollFrame(1);
    expect(frame.activeDevice).toBe('touch');
    expect(frame.lmbJustPressed).toBe(false);
    expect(frame.held.heavy_attack).toBe(false);

    // Synthetic pointerType === 'touch' also re-arms 650ms window
    now = 5600;
    env.dispatch('pointerdown', { pointerType: 'touch' });
    now = 6249; // 649ms after 5600 -> still suppressed
    env.dispatch('mousedown', { button: 0, target: null });
    frame = mgr.pollFrame(1);
    expect(frame.activeDevice).toBe('touch');
    expect(frame.lmbJustPressed).toBe(false);

    // At >= 650ms later, genuine mouse click works again
    now = 6250;
    env.dispatch('mousedown', { button: 0, target: null });
    frame = mgr.pollFrame(1);
    expect(frame.activeDevice).toBe('kbm');
    expect(frame.lmbJustPressed).toBe(true);

    mgr.destroy();
  });

  it('clears touch inputs on gameplayBlocked, blur, visibilitychange, and pointercancel', () => {
    const env = createMockBrowserEnv(390, 844, true, 5);
    const mgr = new InputManager();

    // 1. setGameplayBlocked(true)
    mgr.setTouchAxis(-0.9, 0.8);
    mgr.setTouchAction('jump', true);
    mgr.setGameplayBlocked(true);
    mgr.setGameplayBlocked(false);
    let frame = mgr.pollFrame(1);
    expect(frame.moveX).toBe(0);
    expect(frame.moveY).toBe(0);
    expect(frame.held.jump).toBe(false);

    // 2. blur
    mgr.setTouchAxis(0.9, 0);
    mgr.setTouchAction('guard_parry', true);
    env.dispatch('blur');
    frame = mgr.pollFrame(1);
    expect(frame.moveX).toBe(0);
    expect(frame.held.guard_parry).toBe(false);

    // 3. visibilitychange (hidden)
    mgr.setTouchAction('dodge', true);
    env.dispatch('visibilitychange', { hidden: true });
    frame = mgr.pollFrame(1);
    expect(frame.held.dodge).toBe(false);

    // 4. pointercancel
    mgr.setTouchAxis(-0.7, 0);
    mgr.setTouchAction('rite', true);
    env.dispatch('pointercancel');
    frame = mgr.pollFrame(1);
    expect(frame.moveX).toBe(0);
    expect(frame.held.rite).toBe(false);

    mgr.destroy();
  });

  it('respects TouchControlsMode auto/always/off across desktop and mobile viewports and excludes touch UI targets', () => {
    const env = createMockBrowserEnv(1280, 720, false, 0);
    const mgr = new InputManager();

    expect(mgr.getTouchControlsMode()).toBe('auto');
    expect(mgr.isTouchUiVisible()).toBe(false);

    mgr.setTouchControlsMode('always');
    expect(mgr.isTouchUiVisible()).toBe(true);

    mgr.setTouchControlsMode('off');
    expect(mgr.isTouchUiVisible()).toBe(false);

    env.setViewport(390, 844, true, 5);
    expect(mgr.isTouchUiVisible()).toBe(false);

    mgr.setTouchControlsMode('auto');
    expect(mgr.isTouchUiVisible()).toBe(true);

    // Check touch UI hit target exclusion with minimal Element stub
    class FakeElement {
      private readonly matchSelector: string;
      constructor(matchSelector: string) {
        this.matchSelector = matchSelector;
      }
      closest(selector: string): FakeElement | null {
        return selector.includes(this.matchSelector) ? this : null;
      }
    }
    vi.stubGlobal('Element', FakeElement);

    for (const sel of [
      '[data-touch-ui]',
      '.ag-touch-layer',
      '.ag-touch-joystick',
      '.ag-touch-btn',
      '.ag-interact-pill',
    ]) {
      expect(isInteractiveUiTarget(new FakeElement(sel) as unknown as EventTarget)).toBe(true);
    }
    expect(isInteractiveUiTarget(new FakeElement('.game-canvas') as unknown as EventTarget)).toBe(false);

    mgr.destroy();
  });
});
