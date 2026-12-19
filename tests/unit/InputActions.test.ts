import { describe, expect, it } from 'vitest';
import {
  ALL_GAME_ACTIONS,
  createDefaultActionBindings,
  DEFAULT_ACTION_BINDINGS,
  formatInputSourceLabel,
  inputSourceEquals,
  rebindAction,
  sanitizeActionBindingMap,
} from '../../src/domain/input/InputActions';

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
});
