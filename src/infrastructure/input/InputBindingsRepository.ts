import {
  createDefaultActionBindings,
  sanitizeActionBindingMap,
  sanitizeTouchControlsMode,
  type ActionBindingMap,
  type TouchControlsMode,
} from '../../domain/input/InputActions';

export const DEFAULT_INPUT_BINDINGS_STORAGE_KEY = 'afterglow_v4_input_bindings_v1';
export const DEFAULT_TOUCH_CONTROLS_STORAGE_KEY = 'afterglow_v4_touch_controls_v1';

export function loadTouchControlsMode(
  storageKey = DEFAULT_TOUCH_CONTROLS_STORAGE_KEY,
): TouchControlsMode {
  if (typeof window === 'undefined' || !window.localStorage) {
    return 'auto';
  }
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return 'auto';
    return sanitizeTouchControlsMode(raw.trim());
  } catch {
    return 'auto';
  }
}

export function saveTouchControlsMode(
  mode: TouchControlsMode,
  storageKey = DEFAULT_TOUCH_CONTROLS_STORAGE_KEY,
): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(storageKey, sanitizeTouchControlsMode(mode));
  } catch {
    // Ignore quota / private mode storage errors
  }
}

export class InputBindingsRepository {
  private readonly storageKey: string;
  private readonly touchStorageKey: string;

  constructor(
    storageKey = DEFAULT_INPUT_BINDINGS_STORAGE_KEY,
    touchStorageKey = DEFAULT_TOUCH_CONTROLS_STORAGE_KEY,
  ) {
    this.storageKey = storageKey;
    this.touchStorageKey = touchStorageKey;
  }

  public loadTouchControlsMode(): TouchControlsMode {
    return loadTouchControlsMode(this.touchStorageKey);
  }

  public saveTouchControlsMode(mode: TouchControlsMode): void {
    saveTouchControlsMode(mode, this.touchStorageKey);
  }

  public load(): ActionBindingMap {
    if (typeof window === 'undefined' || !window.localStorage) {
      return createDefaultActionBindings();
    }
    try {
      const raw = window.localStorage.getItem(this.storageKey);
      if (!raw) {
        return createDefaultActionBindings();
      }
      const parsed: unknown = JSON.parse(raw);
      return sanitizeActionBindingMap(parsed);
    } catch {
      return createDefaultActionBindings();
    }
  }

  public save(bindings: ActionBindingMap): void {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      const sanitized = sanitizeActionBindingMap(bindings);
      window.localStorage.setItem(this.storageKey, JSON.stringify(sanitized));
    } catch {
      // Ignore quota / private mode storage errors
    }
  }

  public resetToDefaults(): ActionBindingMap {
    const defaults = createDefaultActionBindings();
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.removeItem(this.storageKey);
      } catch {
        // Ignore storage errors
      }
    }
    return defaults;
  }
}
