import {
  ALL_GAME_ACTIONS,
  formatInputSourceLabel,
  inputSourceEquals,
  rebindAction,
  type ActionBindingMap,
  type GameAction,
  type InputSource,
} from '../../domain/input/InputActions';
import { InputBindingsRepository } from './InputBindingsRepository';

export type InputDeviceKind = 'kbm' | 'gamepad';

export interface InputFrameSnapshot {
  readonly moveX: -1 | 0 | 1;
  readonly moveY: -1 | 0 | 1;
  readonly held: Record<GameAction, boolean>;
  readonly justPressed: Record<GameAction, boolean>;
  readonly justReleased: Record<GameAction, boolean>;
  readonly activeDevice: InputDeviceKind;
  readonly lmbChargeRatio: number;
  readonly lmbJustPressed: boolean;
  readonly lmbTapReleased: boolean;
  readonly lmbChargeStarted: boolean;
  readonly lmbChargeReleased: boolean;
}

export interface UiEdgeSnapshot {
  readonly pause: boolean;
  readonly worldMap: boolean;
  readonly equipmentMenu: boolean;
}

export interface InputManagerOptions {
  readonly targetElement?: HTMLElement | null;
  readonly repository?: InputBindingsRepository;
}

const GAMEPAD_STICK_DEADZONE = 0.2;
const LMB_TAP_MAX_TICKS = 10;
const LMB_CHARGE_START_TICK = 11;
const LMB_CHARGE_FULL_TICKS = 48;

const DEFAULT_GAMEPAD_ACTION_BUTTONS: Readonly<Partial<Record<GameAction, number>>> = {
  jump: 0,
  dodge: 1,
  light_attack: 2,
  heavy_attack: 3,
  guard_parry: 4,
  rite: 5,
  heal: 6,
  interact: 7,
  world_map: 8,
  pause: 9,
  equipment_menu: 10,
  astrolabe_tier: 11,
  move_up: 12,
  move_down: 13,
  move_left: 14,
  move_right: 15,
};

const GAMEPAD_PROMPT_LABELS: Readonly<Partial<Record<GameAction, string>>> = {
  move_left: 'L-Stick / ←',
  move_right: 'L-Stick / →',
  move_up: 'L-Stick / ↑',
  move_down: 'L-Stick / ↓',
  jump: 'Pad A',
  dodge: 'Pad B',
  light_attack: 'Pad X',
  heavy_attack: 'Pad Y',
  guard_parry: 'LB',
  rite: 'RB',
  heal: 'LT',
  interact: 'RT',
  world_map: 'Select',
  pause: 'Start',
  equipment_menu: 'L3',
  astrolabe_tier: 'R3',
};

function createActionBoolRecord(initial = false): Record<GameAction, boolean> {
  const out = {} as Record<GameAction, boolean>;
  for (const action of ALL_GAME_ACTIONS) {
    out[action] = initial;
  }
  return out;
}

function isInteractiveUiTarget(target: EventTarget | null): boolean {
  if (typeof Element === 'undefined' || !(target instanceof Element)) return false;
  return Boolean(
    target.closest(
      'button, input, select, textarea, a, [role="dialog"], .ag-top-actions, .ag-zone-cluster, .ag-controls-legend',
    ),
  );
}

function isTextInputTarget(target: EventTarget | null): boolean {
  if (typeof Element === 'undefined' || !(target instanceof Element)) return false;
  return Boolean(target.closest('input, textarea, select'));
}

export class InputManager {
  private readonly repo: InputBindingsRepository;
  private readonly targetElement: HTMLElement | null;
  private bindings: ActionBindingMap;

  private readonly keysDown = new Set<string>();
  private readonly mouseDown = new Set<number>();
  private readonly pendingKeyJustPressed = new Set<string>();
  private readonly pendingMouseJustPressed = new Set<number>();
  private readonly pendingUiKeys = new Set<string>();

  private prevActionHeld = createActionBoolRecord(false);
  private prevGamepadButtons = new Map<number, boolean>();
  private prevUiPadButtons = new Set<number>();
  private prevUiHeld = {
    pause: false,
    worldMap: false,
    equipmentMenu: false,
  };

  private activeDevice: InputDeviceKind = 'kbm';
  private gameplayBlocked = false;
  private destroyed = false;

  // Mouse0 tap-vs-charge tracking
  private lmbDown = false;
  private lmbPendingStart = false;
  private lmbQueuedQuickTap = false;
  private lmbHoldTicks = 0;
  private lmbCharging = false;
  private lmbCancelledForPlunge = false;

  private readonly boundKeyDown: (ev: KeyboardEvent) => void;
  private readonly boundKeyUp: (ev: KeyboardEvent) => void;
  private readonly boundMouseDown: (ev: MouseEvent) => void;
  private readonly boundMouseUp: (ev: MouseEvent) => void;
  private readonly boundContextMenu: (ev: MouseEvent) => void;
  private readonly boundBlur: () => void;

  constructor(options: InputManagerOptions = {}) {
    this.repo = options.repository ?? new InputBindingsRepository();
    this.bindings = this.repo.load();
    this.targetElement =
      options.targetElement ??
      (typeof document !== 'undefined' ? document.getElementById('game') : null);

    this.boundKeyDown = (ev: KeyboardEvent): void => {
      if (this.destroyed) return;
      if (ev.code === 'Tab' && !this.gameplayBlocked && !isTextInputTarget(ev.target)) {
        ev.preventDefault();
      }
      if (isTextInputTarget(ev.target)) return;
      if (ev.code) {
        this.keysDown.add(ev.code);
        this.activeDevice = 'kbm';
        if (!ev.repeat) {
          this.pendingUiKeys.add(ev.code);
          if (!this.gameplayBlocked) {
            this.pendingKeyJustPressed.add(ev.code);
          }
        }
      }
    };

    this.boundKeyUp = (ev: KeyboardEvent): void => {
      if (this.destroyed) return;
      if (ev.code) {
        this.keysDown.delete(ev.code);
      }
    };

    this.boundMouseDown = (ev: MouseEvent): void => {
      if (this.destroyed) return;
      if (isInteractiveUiTarget(ev.target)) return;
      const btn = ev.button;
      if (btn !== 0 && btn !== 1 && btn !== 2) return;
      this.activeDevice = 'kbm';
      if (this.gameplayBlocked) return;

      this.mouseDown.add(btn);
      this.pendingMouseJustPressed.add(btn);
      if (btn === 0) {
        this.lmbDown = true;
        this.lmbPendingStart = true;
        this.lmbQueuedQuickTap = true;
        this.lmbHoldTicks = 0;
        this.lmbCharging = false;
        this.lmbCancelledForPlunge = false;
      }
    };

    this.boundMouseUp = (ev: MouseEvent): void => {
      if (this.destroyed) return;
      const btn = ev.button;
      this.mouseDown.delete(btn);
      if (btn === 0) {
        this.lmbDown = false;
      }
    };

    this.boundContextMenu = (ev: MouseEvent): void => {
      if (this.destroyed) return;
      ev.preventDefault();
    };

    this.boundBlur = (): void => {
      this.clearAllInputs();
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.boundKeyDown);
      window.addEventListener('keyup', this.boundKeyUp);
      window.addEventListener('mousedown', this.boundMouseDown);
      window.addEventListener('mouseup', this.boundMouseUp);
      window.addEventListener('blur', this.boundBlur);
    }
    if (this.targetElement) {
      this.targetElement.addEventListener('contextmenu', this.boundContextMenu);
    } else if (typeof window !== 'undefined') {
      window.addEventListener('contextmenu', this.boundContextMenu);
    }

    this.snapshotHeldIntoPrev();
  }

  private clearPendingAndLmb(): void {
    this.pendingKeyJustPressed.clear();
    this.pendingMouseJustPressed.clear();
    this.pendingUiKeys.clear();
    this.lmbDown = false;
    this.lmbPendingStart = false;
    this.lmbQueuedQuickTap = false;
    this.lmbHoldTicks = 0;
    this.lmbCharging = false;
    this.lmbCancelledForPlunge = false;
  }

  private clearAllInputs(): void {
    this.keysDown.clear();
    this.mouseDown.clear();
    this.prevActionHeld = createActionBoolRecord(false);
    this.prevUiHeld = { pause: false, worldMap: false, equipmentMenu: false };
    this.clearPendingAndLmb();
  }

  private snapshotHeldIntoPrev(): void {
    this.clearPendingAndLmb();
    const padState = this.readGamepadState(false);
    for (const action of ALL_GAME_ACTIONS) {
      this.prevActionHeld[action] = this.isActionHeldRaw(
        action,
        padState.buttonsDown,
        padState.stickMoveX,
        padState.stickMoveY,
      );
    }
    this.snapshotUiHeld(padState.buttonsDown);
  }

  private snapshotUiHeld(padButtons?: ReadonlySet<number>): void {
    const buttons = padButtons ?? this.readRawGamepadButtons();
    this.prevUiHeld.pause = this.isUiActionHeld('pause', buttons);
    this.prevUiHeld.worldMap = this.isUiActionHeld('world_map', buttons);
    this.prevUiHeld.equipmentMenu = this.isUiActionHeld('equipment_menu', buttons);
    this.prevUiPadButtons = new Set(buttons);
  }

  public reset(): void {
    this.keysDown.clear();
    this.mouseDown.clear();
    this.snapshotHeldIntoPrev();
  }

  public setGameplayBlocked(blocked: boolean): void {
    const wasBlocked = this.gameplayBlocked;
    this.gameplayBlocked = blocked;
    if (blocked && !wasBlocked) {
      this.clearPendingAndLmb();
      this.prevActionHeld = createActionBoolRecord(false);
      this.snapshotUiHeld();
    } else if (!blocked && wasBlocked) {
      this.snapshotHeldIntoPrev();
    }
  }

  public isGameplayBlocked(): boolean {
    return this.gameplayBlocked;
  }

  public consumeLmbPlunge(): void {
    this.lmbCancelledForPlunge = true;
    this.lmbCharging = false;
    this.lmbPendingStart = false;
    this.lmbQueuedQuickTap = false;
  }

  public getBindings(): ActionBindingMap {
    return this.bindings;
  }

  public setBinding(action: GameAction, source: InputSource): ActionBindingMap {
    this.bindings = rebindAction(this.bindings, action, source);
    this.repo.save(this.bindings);
    this.snapshotUiHeld();
    return this.bindings;
  }

  public resetBindings(): ActionBindingMap {
    this.bindings = this.repo.resetToDefaults();
    this.snapshotUiHeld();
    return this.bindings;
  }

  public getActiveDevice(): InputDeviceKind {
    return this.activeDevice;
  }

  public getPromptLabel(action: GameAction): string {
    const entry = this.bindings[action];
    if (this.activeDevice === 'gamepad') {
      if (entry.primary.kind === 'gamepad_button') {
        return formatInputSourceLabel(entry.primary);
      }
      if (entry.secondary?.kind === 'gamepad_button') {
        return formatInputSourceLabel(entry.secondary);
      }
      const padLabel = GAMEPAD_PROMPT_LABELS[action];
      if (padLabel) return padLabel;
    }
    return formatInputSourceLabel(entry.primary);
  }

  private isSourceActiveKbm(source: InputSource | undefined): boolean {
    if (!source) return false;
    if (source.kind === 'key') {
      return this.keysDown.has(source.code);
    }
    if (source.kind === 'mouse') {
      return this.mouseDown.has(source.button);
    }
    return false;
  }

  private isSourceLatched(source: InputSource | undefined, ignoreMouse0 = false): boolean {
    if (!source) return false;
    if (source.kind === 'key') {
      return this.pendingKeyJustPressed.has(source.code);
    }
    if (source.kind === 'mouse') {
      if (ignoreMouse0 && source.button === 0) return false;
      return this.pendingMouseJustPressed.has(source.button);
    }
    return false;
  }

  private readRawGamepadButtons(): Set<number> {
    const buttonsDown = new Set<number>();
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return buttonsDown;
    }
    let pads: (Gamepad | null)[] = [];
    try {
      pads = Array.from(navigator.getGamepads() ?? []);
    } catch {
      return buttonsDown;
    }
    const pad = pads.find((p): p is Gamepad => Boolean(p && p.connected));
    if (!pad) return buttonsDown;

    pad.buttons.forEach((btn, idx) => {
      if (btn && (btn.pressed || btn.value > 0.5)) {
        buttonsDown.add(idx);
      }
    });
    return buttonsDown;
  }

  private readGamepadState(updatePrev = true): {
    stickMoveX: -1 | 0 | 1;
    stickMoveY: -1 | 0 | 1;
    buttonsDown: Set<number>;
    anyGamepadInput: boolean;
  } {
    const buttonsDown = new Set<number>();
    let stickMoveX: -1 | 0 | 1 = 0;
    let stickMoveY: -1 | 0 | 1 = 0;
    let anyGamepadInput = false;

    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return { stickMoveX, stickMoveY, buttonsDown, anyGamepadInput };
    }

    let pads: (Gamepad | null)[] = [];
    try {
      pads = Array.from(navigator.getGamepads() ?? []);
    } catch {
      return { stickMoveX, stickMoveY, buttonsDown, anyGamepadInput };
    }

    const pad = pads.find((p): p is Gamepad => Boolean(p && p.connected));
    if (!pad) {
      if (updatePrev) {
        this.prevGamepadButtons.clear();
      }
      return { stickMoveX, stickMoveY, buttonsDown, anyGamepadInput };
    }

    // Radial deadzone on Left Stick (axes[0], axes[1])
    const ax = pad.axes[0] ?? 0;
    const ay = pad.axes[1] ?? 0;
    const mag = Math.hypot(ax, ay);
    if (mag >= GAMEPAD_STICK_DEADZONE) {
      const scaled = Math.min(1, (mag - GAMEPAD_STICK_DEADZONE) / (1 - GAMEPAD_STICK_DEADZONE));
      const nx = (ax / mag) * scaled;
      const ny = (ay / mag) * scaled;
      if (nx > 0.22) stickMoveX = 1;
      else if (nx < -0.22) stickMoveX = -1;
      if (ny > 0.22) stickMoveY = 1;
      else if (ny < -0.22) stickMoveY = -1;
      if (stickMoveX !== 0 || stickMoveY !== 0) {
        anyGamepadInput = true;
      }
    }

    pad.buttons.forEach((btn, idx) => {
      if (btn && (btn.pressed || btn.value > 0.5)) {
        buttonsDown.add(idx);
        if (!this.prevGamepadButtons.get(idx)) {
          anyGamepadInput = true;
        }
      }
    });

    if (updatePrev) {
      this.prevGamepadButtons.clear();
      for (const idx of buttonsDown) {
        this.prevGamepadButtons.set(idx, true);
      }
    }

    return { stickMoveX, stickMoveY, buttonsDown, anyGamepadInput };
  }

  private isActionHeldRaw(
    action: GameAction,
    gamepadButtons: ReadonlySet<number>,
    stickMoveX: -1 | 0 | 1,
    stickMoveY: -1 | 0 | 1,
  ): boolean {
    const entry = this.bindings[action];
    const checkSource = (src: InputSource | undefined): boolean => {
      if (!src) return false;
      if (src.kind === 'gamepad_button') {
        return gamepadButtons.has(src.index);
      }
      return this.isSourceActiveKbm(src);
    };

    if (checkSource(entry.primary) || checkSource(entry.secondary)) {
      return true;
    }

    const defaultPadBtn = DEFAULT_GAMEPAD_ACTION_BUTTONS[action];
    if (defaultPadBtn !== undefined && gamepadButtons.has(defaultPadBtn)) {
      return true;
    }

    if (action === 'move_left' && stickMoveX < 0) return true;
    if (action === 'move_right' && stickMoveX > 0) return true;
    if (action === 'move_up' && stickMoveY < 0) return true;
    if (action === 'move_down' && stickMoveY > 0) return true;

    return false;
  }

  private isUiActionHeld(action: 'pause' | 'world_map' | 'equipment_menu', padButtons: ReadonlySet<number>): boolean {
    const entry = this.bindings[action];
    const checkSource = (src: InputSource | undefined): boolean => {
      if (!src) return false;
      if (src.kind === 'key') return this.keysDown.has(src.code);
      if (src.kind === 'gamepad_button') return padButtons.has(src.index);
      return false;
    };
    if (checkSource(entry.primary) || checkSource(entry.secondary)) {
      return true;
    }
    const defaultPadBtn = DEFAULT_GAMEPAD_ACTION_BUTTONS[action];
    return defaultPadBtn !== undefined && padButtons.has(defaultPadBtn);
  }

  private isUiActionLatched(action: 'pause' | 'world_map' | 'equipment_menu'): boolean {
    const entry = this.bindings[action];
    return (
      (entry.primary.kind === 'key' && this.pendingUiKeys.has(entry.primary.code)) ||
      (entry.secondary?.kind === 'key' && this.pendingUiKeys.has(entry.secondary.code))
    );
  }

  /**
   * Evaluates bound `pause`, `world_map`, and `equipment_menu` KBM + Gamepad edges
   * independently of `gameplayBlocked` so rebound UI keys/buttons can close active modals.
   */
  public pollUiEdges(): UiEdgeSnapshot {
    if (this.destroyed) {
      return { pause: false, worldMap: false, equipmentMenu: false };
    }

    const padButtons = this.readRawGamepadButtons();
    for (const btn of padButtons) {
      if (!this.prevUiPadButtons.has(btn)) {
        this.activeDevice = 'gamepad';
        break;
      }
    }
    this.prevUiPadButtons = padButtons;

    const pauseHeld = this.isUiActionHeld('pause', padButtons);
    const mapHeld = this.isUiActionHeld('world_map', padButtons);
    const equipHeld = this.isUiActionHeld('equipment_menu', padButtons);

    const pause = (pauseHeld && !this.prevUiHeld.pause) || this.isUiActionLatched('pause');
    const worldMap = (mapHeld && !this.prevUiHeld.worldMap) || this.isUiActionLatched('world_map');
    const equipmentMenu =
      (equipHeld && !this.prevUiHeld.equipmentMenu) || this.isUiActionLatched('equipment_menu');

    this.prevUiHeld.pause = pauseHeld;
    this.prevUiHeld.worldMap = mapHeld;
    this.prevUiHeld.equipmentMenu = equipHeld;
    this.pendingUiKeys.clear();

    return { pause, worldMap, equipmentMenu };
  }

  public pollFrame(dtTicks = 1): InputFrameSnapshot {
    const safeTicks = Number.isFinite(dtTicks) && dtTicks > 0 ? dtTicks : 1;
    const held = createActionBoolRecord(false);
    const justPressed = createActionBoolRecord(false);
    const justReleased = createActionBoolRecord(false);

    if (this.destroyed || this.gameplayBlocked) {
      return {
        moveX: 0,
        moveY: 0,
        held,
        justPressed,
        justReleased,
        activeDevice: this.activeDevice,
        lmbChargeRatio: 0,
        lmbJustPressed: false,
        lmbTapReleased: false,
        lmbChargeStarted: false,
        lmbChargeReleased: false,
      };
    }

    const padState = this.readGamepadState(true);
    if (padState.anyGamepadInput) {
      this.activeDevice = 'gamepad';
    }

    const mouse0IsLight =
      inputSourceEquals(this.bindings.light_attack.primary, { kind: 'mouse', button: 0 }) ||
      inputSourceEquals(this.bindings.light_attack.secondary, { kind: 'mouse', button: 0 });

    for (const action of ALL_GAME_ACTIONS) {
      let isHeld = this.isActionHeldRaw(
        action,
        padState.buttonsDown,
        padState.stickMoveX,
        padState.stickMoveY,
      );

      // When Mouse0 is bound to light_attack, defer Mouse0 from raw `held.light_attack`
      // so tap-vs-hold discrimination controls light_attack vs heavy_charge cleanly,
      // while dedicated keys (KeyF / Gamepad X) still fire light_attack at 0-frame delay!
      if (action === 'light_attack' && mouse0IsLight && this.mouseDown.has(0)) {
        const entry = this.bindings.light_attack;
        const nonMouse0Primary =
          entry.primary.kind !== 'mouse' || entry.primary.button !== 0
            ? this.isSourceActiveKbm(entry.primary) ||
              (entry.primary.kind === 'gamepad_button' && padState.buttonsDown.has(entry.primary.index))
            : false;
        const nonMouse0Secondary =
          entry.secondary && (entry.secondary.kind !== 'mouse' || entry.secondary.button !== 0)
            ? this.isSourceActiveKbm(entry.secondary) ||
              (entry.secondary.kind === 'gamepad_button' &&
                padState.buttonsDown.has(entry.secondary.index))
            : false;
        const padBtn = DEFAULT_GAMEPAD_ACTION_BUTTONS.light_attack;
        const padHeld = padBtn !== undefined && padState.buttonsDown.has(padBtn);
        isHeld = nonMouse0Primary || nonMouse0Secondary || padHeld;
      }

      const entry = this.bindings[action];
      const ignoreMouse0Latch = action === 'light_attack' && mouse0IsLight;
      const latched =
        this.isSourceLatched(entry.primary, ignoreMouse0Latch) ||
        this.isSourceLatched(entry.secondary, ignoreMouse0Latch);

      const wasHeld = this.prevActionHeld[action];
      held[action] = isHeld;
      justPressed[action] = (isHeld && !wasHeld) || latched;
      justReleased[action] = (!isHeld && wasHeld) || (latched && !isHeld);
      this.prevActionHeld[action] = isHeld;
    }

    // Mouse0 tap vs hold-to-charge state machine
    let lmbJustPressed = this.pendingMouseJustPressed.has(0);
    let lmbTapReleased = false;
    let lmbChargeStarted = false;
    let lmbChargeReleased = false;
    let lmbChargeRatio = 0;

    if (mouse0IsLight) {
      if (this.lmbPendingStart) {
        lmbJustPressed = true;
        this.lmbPendingStart = false;
      }

      if (this.lmbDown && !this.lmbCancelledForPlunge) {
        this.lmbQueuedQuickTap = false;
        this.lmbHoldTicks += safeTicks;
        if (!this.lmbCharging && this.lmbHoldTicks >= LMB_CHARGE_START_TICK) {
          this.lmbCharging = true;
          lmbChargeStarted = true;
          justPressed.heavy_attack = true;
        }
        if (this.lmbCharging) {
          held.heavy_attack = true;
          lmbChargeRatio = Math.min(
            1,
            Math.max(0, (this.lmbHoldTicks - LMB_CHARGE_START_TICK) / (LMB_CHARGE_FULL_TICKS - LMB_CHARGE_START_TICK)),
          );
        }
      } else if (!this.lmbDown && (this.lmbQueuedQuickTap || this.lmbHoldTicks > 0 || this.lmbCharging)) {
        if (!this.lmbCancelledForPlunge) {
          if (this.lmbCharging || this.lmbHoldTicks >= LMB_CHARGE_START_TICK) {
            lmbChargeReleased = true;
            justReleased.heavy_attack = true;
            lmbChargeRatio = Math.min(
              1,
              Math.max(
                0,
                (this.lmbHoldTicks - LMB_CHARGE_START_TICK) / (LMB_CHARGE_FULL_TICKS - LMB_CHARGE_START_TICK),
              ),
            );
          } else if (this.lmbQueuedQuickTap || this.lmbHoldTicks <= LMB_TAP_MAX_TICKS) {
            lmbTapReleased = true;
            justPressed.light_attack = true;
          }
        }
        this.lmbQueuedQuickTap = false;
        this.lmbHoldTicks = 0;
        this.lmbCharging = false;
        this.lmbCancelledForPlunge = false;
      }
    }

    // Consume pending latches and keep UI edge tracking synchronized while unblocked
    this.pendingKeyJustPressed.clear();
    this.pendingMouseJustPressed.clear();
    this.pendingUiKeys.clear();
    this.prevUiHeld.pause = held.pause;
    this.prevUiHeld.worldMap = held.world_map;
    this.prevUiHeld.equipmentMenu = held.equipment_menu;
    this.prevUiPadButtons = new Set(padState.buttonsDown);

    const moveX: -1 | 0 | 1 = held.move_left && !held.move_right ? -1 : held.move_right && !held.move_left ? 1 : 0;
    const moveY: -1 | 0 | 1 = held.move_up && !held.move_down ? -1 : held.move_down && !held.move_up ? 1 : 0;

    return {
      moveX,
      moveY,
      held,
      justPressed,
      justReleased,
      activeDevice: this.activeDevice,
      lmbChargeRatio,
      lmbJustPressed,
      lmbTapReleased,
      lmbChargeStarted,
      lmbChargeReleased,
    };
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.clearAllInputs();
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.boundKeyDown);
      window.removeEventListener('keyup', this.boundKeyUp);
      window.removeEventListener('mousedown', this.boundMouseDown);
      window.removeEventListener('mouseup', this.boundMouseUp);
      window.removeEventListener('blur', this.boundBlur);
      window.removeEventListener('contextmenu', this.boundContextMenu);
    }
    if (this.targetElement) {
      this.targetElement.removeEventListener('contextmenu', this.boundContextMenu);
    }
  }
}
