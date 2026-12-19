import {
  createDefaultActionBindings,
  sanitizeActionBindingMap,
  type ActionBindingMap,
} from '../../domain/input/InputActions';

export const DEFAULT_INPUT_BINDINGS_STORAGE_KEY = 'afterglow_v4_input_bindings_v1';

export class InputBindingsRepository {
  private readonly storageKey: string;

  constructor(storageKey = DEFAULT_INPUT_BINDINGS_STORAGE_KEY) {
    this.storageKey = storageKey;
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
