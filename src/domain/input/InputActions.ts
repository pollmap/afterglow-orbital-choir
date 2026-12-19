export type InputDeviceKind = 'kbm' | 'gamepad' | 'touch';

export type TouchControlsMode = 'auto' | 'always' | 'off';

export function sanitizeTouchControlsMode(raw: unknown): TouchControlsMode {
  if (raw === 'always' || raw === 'off' || raw === 'auto') {
    return raw;
  }
  return 'auto';
}

export type GameAction =
  | 'move_left'
  | 'move_right'
  | 'move_up'
  | 'move_down'
  | 'jump'
  | 'dodge'
  | 'light_attack'
  | 'heavy_attack'
  | 'guard_parry'
  | 'rite'
  | 'heal'
  | 'interact'
  | 'world_map'
  | 'equipment_menu'
  | 'astrolabe_tier'
  | 'pause';

export const ALL_GAME_ACTIONS: readonly GameAction[] = [
  'move_left',
  'move_right',
  'move_up',
  'move_down',
  'jump',
  'dodge',
  'light_attack',
  'heavy_attack',
  'guard_parry',
  'rite',
  'heal',
  'interact',
  'world_map',
  'equipment_menu',
  'astrolabe_tier',
  'pause',
];

export type InputSource =
  | { readonly kind: 'key'; readonly code: string }
  | { readonly kind: 'mouse'; readonly button: 0 | 1 | 2 }
  | { readonly kind: 'gamepad_button'; readonly index: number };

export interface ActionBindingEntry {
  readonly primary: InputSource;
  readonly secondary?: InputSource;
}

export type ActionBindingMap = Record<GameAction, ActionBindingEntry>;

export const DEFAULT_ACTION_BINDINGS: Readonly<ActionBindingMap> = {
  move_left: {
    primary: { kind: 'key', code: 'KeyA' },
    secondary: { kind: 'key', code: 'ArrowLeft' },
  },
  move_right: {
    primary: { kind: 'key', code: 'KeyD' },
    secondary: { kind: 'key', code: 'ArrowRight' },
  },
  move_up: {
    primary: { kind: 'key', code: 'KeyW' },
    secondary: { kind: 'key', code: 'ArrowUp' },
  },
  move_down: {
    primary: { kind: 'key', code: 'KeyS' },
    secondary: { kind: 'key', code: 'ArrowDown' },
  },
  jump: {
    primary: { kind: 'key', code: 'Space' },
  },
  dodge: {
    primary: { kind: 'key', code: 'ShiftLeft' },
    secondary: { kind: 'key', code: 'ShiftRight' },
  },
  light_attack: {
    primary: { kind: 'mouse', button: 0 },
    secondary: { kind: 'key', code: 'KeyF' },
  },
  heavy_attack: {
    primary: { kind: 'key', code: 'KeyC' },
    secondary: { kind: 'mouse', button: 1 },
  },
  guard_parry: {
    primary: { kind: 'mouse', button: 2 },
    secondary: { kind: 'key', code: 'KeyV' },
  },
  rite: {
    primary: { kind: 'key', code: 'KeyQ' },
  },
  heal: {
    primary: { kind: 'key', code: 'KeyR' },
  },
  interact: {
    primary: { kind: 'key', code: 'KeyE' },
  },
  world_map: {
    primary: { kind: 'key', code: 'KeyM' },
  },
  equipment_menu: {
    primary: { kind: 'key', code: 'Tab' },
    secondary: { kind: 'key', code: 'KeyI' },
  },
  astrolabe_tier: {
    primary: { kind: 'key', code: 'F1' },
    secondary: { kind: 'key', code: 'Backquote' },
  },
  pause: {
    primary: { kind: 'key', code: 'Escape' },
  },
};

export function inputSourceEquals(a: InputSource | undefined, b: InputSource | undefined): boolean {
  if (!a || !b || a.kind !== b.kind) return false;
  if (a.kind === 'key' && b.kind === 'key') return a.code === b.code;
  if (a.kind === 'mouse' && b.kind === 'mouse') return a.button === b.button;
  if (a.kind === 'gamepad_button' && b.kind === 'gamepad_button') return a.index === b.index;
  return false;
}

export function isValidInputSource(raw: unknown): raw is InputSource {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return false;
  const rec = raw as Record<string, unknown>;
  if (rec.kind === 'key') {
    return typeof rec.code === 'string' && rec.code.length > 0;
  }
  if (rec.kind === 'mouse') {
    return rec.button === 0 || rec.button === 1 || rec.button === 2;
  }
  if (rec.kind === 'gamepad_button') {
    return typeof rec.index === 'number' && Number.isInteger(rec.index) && rec.index >= 0 && rec.index <= 31;
  }
  return false;
}

export function cloneActionBindingMap(map: Readonly<ActionBindingMap>): ActionBindingMap {
  const out = {} as ActionBindingMap;
  for (const action of ALL_GAME_ACTIONS) {
    const entry = map[action] ?? DEFAULT_ACTION_BINDINGS[action];
    out[action] = entry.secondary
      ? { primary: { ...entry.primary }, secondary: { ...entry.secondary } }
      : { primary: { ...entry.primary } };
  }
  return out;
}

export function createDefaultActionBindings(): ActionBindingMap {
  return cloneActionBindingMap(DEFAULT_ACTION_BINDINGS);
}

/**
 * Pure conflict-safe rebinding:
 * - Updates `action`'s primary binding to `newSource`.
 * - If `newSource` matches another action's primary binding, swaps that action's primary
 *   with `action`'s previous primary so neither action becomes stranded/unbound.
 * - If `newSource` matches another action's secondary binding, clears that conflicting secondary
 *   (or swaps if same action).
 * - Guarantees `pause` always retains a valid primary binding (never empty).
 */
export function rebindAction(
  map: Readonly<ActionBindingMap>,
  action: GameAction,
  newSource: InputSource,
): ActionBindingMap {
  if (!isValidInputSource(newSource)) {
    return cloneActionBindingMap(map);
  }

  const next = cloneActionBindingMap(map);
  const targetEntry = next[action];
  const prevPrimary = targetEntry.primary;

  if (inputSourceEquals(prevPrimary, newSource)) {
    return next;
  }

  // If newSource was this action's own secondary, promote it and demote prevPrimary to secondary
  if (inputSourceEquals(targetEntry.secondary, newSource)) {
    next[action] = {
      primary: { ...newSource },
      secondary: { ...prevPrimary },
    };
    return next;
  }

  // Resolve conflicts across all other actions
  for (const other of ALL_GAME_ACTIONS) {
    if (other === action) continue;
    const otherEntry = next[other];
    if (inputSourceEquals(otherEntry.primary, newSource)) {
      // Swap conflicting primary with prevPrimary so no action is stranded
      const nextOtherSecondary = inputSourceEquals(otherEntry.secondary, prevPrimary)
        ? undefined
        : otherEntry.secondary;
      next[other] = nextOtherSecondary
        ? { primary: { ...prevPrimary }, secondary: { ...nextOtherSecondary } }
        : { primary: { ...prevPrimary } };
    } else if (inputSourceEquals(otherEntry.secondary, newSource)) {
      next[other] = { primary: { ...otherEntry.primary } };
    }
  }

  const nextTargetSecondary = inputSourceEquals(targetEntry.secondary, newSource)
    ? undefined
    : targetEntry.secondary;
  next[action] = nextTargetSecondary
    ? { primary: { ...newSource }, secondary: { ...nextTargetSecondary } }
    : { primary: { ...newSource } };

  // Safety invariant: pause must always have a valid primary binding
  if (!isValidInputSource(next.pause?.primary)) {
    next.pause = { ...DEFAULT_ACTION_BINDINGS.pause };
  }

  return next;
}

export function sanitizeActionBindingMap(raw: unknown): ActionBindingMap {
  const base = createDefaultActionBindings();
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return base;
  }
  const rec = raw as Record<string, unknown>;
  let result = base;
  for (const action of ALL_GAME_ACTIONS) {
    const rawEntry = rec[action];
    if (typeof rawEntry !== 'object' || rawEntry === null || Array.isArray(rawEntry)) continue;
    const entryRec = rawEntry as Record<string, unknown>;
    if (isValidInputSource(entryRec.primary)) {
      result = rebindAction(result, action, entryRec.primary);
    }
    if (isValidInputSource(entryRec.secondary) && !inputSourceEquals(result[action].primary, entryRec.secondary)) {
      const usedElsewhere = ALL_GAME_ACTIONS.some(
        (other) =>
          other !== action &&
          (inputSourceEquals(result[other].primary, entryRec.secondary as InputSource) ||
            inputSourceEquals(result[other].secondary, entryRec.secondary as InputSource)),
      );
      if (!usedElsewhere) {
        result[action] = {
          primary: result[action].primary,
          secondary: { ...entryRec.secondary },
        };
      }
    }
  }
  if (!isValidInputSource(result.pause?.primary)) {
    result.pause = { ...DEFAULT_ACTION_BINDINGS.pause };
  }
  return result;
}

export function formatInputSourceLabel(source: InputSource): string {
  if (source.kind === 'mouse') {
    if (source.button === 0) return 'LMB';
    if (source.button === 1) return 'MMB';
    return 'RMB';
  }
  if (source.kind === 'gamepad_button') {
    const padLabels: Record<number, string> = {
      0: 'Pad A',
      1: 'Pad B',
      2: 'Pad X',
      3: 'Pad Y',
      4: 'LB',
      5: 'RB',
      6: 'LT',
      7: 'RT',
      8: 'Select',
      9: 'Start',
      10: 'L3',
      11: 'R3',
      12: 'D-Up',
      13: 'D-Down',
      14: 'D-Left',
      15: 'D-Right',
    };
    return padLabels[source.index] ?? `Pad ${source.index}`;
  }

  const code = source.code;
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  const special: Record<string, string> = {
    Space: 'Space',
    ShiftLeft: 'Shift',
    ShiftRight: 'R-Shift',
    ControlLeft: 'Ctrl',
    ControlRight: 'R-Ctrl',
    AltLeft: 'Alt',
    Tab: 'Tab',
    Escape: 'Esc',
    Backquote: '`',
    ArrowLeft: '←',
    ArrowRight: '→',
    ArrowUp: '↑',
    ArrowDown: '↓',
  };
  return special[code] ?? code;
}
