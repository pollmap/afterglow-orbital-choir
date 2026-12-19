export type BufferedCombatAction =
  | 'light_attack'
  | 'heavy_attack'
  | 'heavy_charge'
  | 'plunge_attack'
  | 'dodge'
  | 'deflect'
  | 'guard'
  | 'jump'
  | 'rite';

export interface BufferedEntry {
  readonly action: BufferedCombatAction;
  readonly expiresAtTick: number;
  readonly pushedAtTick: number;
}

const ACTION_PRIORITY: Record<BufferedCombatAction, number> = {
  deflect: 8,
  dodge: 7,
  guard: 6,
  rite: 5,
  plunge_attack: 4,
  heavy_charge: 3,
  heavy_attack: 2,
  light_attack: 1,
  jump: 0,
};

export class InputBuffer {
  private entries: BufferedEntry[] = [];
  private readonly defaultWindowFrames: number;

  constructor(defaultWindowFrames = 8) {
    if (!Number.isInteger(defaultWindowFrames) || defaultWindowFrames < 1) {
      throw new RangeError('defaultWindowFrames must be a positive integer');
    }
    this.defaultWindowFrames = defaultWindowFrames;
  }

  push(action: BufferedCombatAction, currentTick: number, windowFrames = this.defaultWindowFrames): void {
    if (!Number.isInteger(currentTick) || currentTick < 0) {
      throw new RangeError('currentTick must be a non-negative integer');
    }
    if (!Number.isInteger(windowFrames) || windowFrames < 1) {
      throw new RangeError('windowFrames must be a positive integer');
    }
    this.prune(currentTick);
    // Strict half-open interval [currentTick, currentTick + windowFrames) => exactly windowFrames ticks
    const expiresAtTick = currentTick + windowFrames;
    const existingIndex = this.entries.findIndex((e) => e.action === action);
    if (existingIndex >= 0) {
      this.entries[existingIndex] = { action, expiresAtTick, pushedAtTick: currentTick };
    } else {
      this.entries.push({ action, expiresAtTick, pushedAtTick: currentTick });
    }
  }

  prune(currentTick: number): void {
    if (!Number.isInteger(currentTick) || currentTick < 0) {
      throw new RangeError('currentTick must be a non-negative integer');
    }
    this.entries = this.entries.filter((e) => currentTick < e.expiresAtTick);
  }

  /**
   * Consumes the highest-priority buffered action allowed by the caller's filter,
   * clearing the consumed action and any lower-priority stale entries so old queued
   * inputs do not unexpectedly auto-fire after a defensive override.
   */
  consume(
    currentTick: number,
    canExecute: (action: BufferedCombatAction) => boolean = () => true,
  ): BufferedCombatAction | null {
    this.prune(currentTick);
    const candidates = this.entries
      .filter((e) => canExecute(e.action))
      .sort((a, b) => {
        const prioDiff = ACTION_PRIORITY[b.action] - ACTION_PRIORITY[a.action];
        return prioDiff !== 0 ? prioDiff : b.pushedAtTick - a.pushedAtTick;
      });

    const chosen = candidates[0];
    if (!chosen) return null;

    const chosenPriority = ACTION_PRIORITY[chosen.action];
    this.entries = this.entries.filter(
      (e) => e.action !== chosen.action && ACTION_PRIORITY[e.action] > chosenPriority,
    );
    return chosen.action;
  }

  peekActions(currentTick: number): BufferedCombatAction[] {
    this.prune(currentTick);
    return this.entries.map((e) => e.action);
  }

  clear(): void {
    this.entries = [];
  }
}
