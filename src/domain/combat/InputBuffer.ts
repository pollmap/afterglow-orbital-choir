export type BufferedCombatAction =
  | 'light_attack'
  | 'heavy_attack'
  | 'dodge'
  | 'deflect'
  | 'jump'
  | 'signal_art';

export interface BufferedEntry {
  readonly action: BufferedCombatAction;
  readonly expiresAtTick: number;
}

const ACTION_PRIORITY: Record<BufferedCombatAction, number> = {
  deflect: 5,
  dodge: 4,
  signal_art: 3,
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
    this.prune(currentTick);
    const expiresAtTick = currentTick + windowFrames;
    const existingIndex = this.entries.findIndex((e) => e.action === action);
    if (existingIndex >= 0) {
      this.entries[existingIndex] = { action, expiresAtTick };
    } else {
      this.entries.push({ action, expiresAtTick });
    }
  }

  prune(currentTick: number): void {
    this.entries = this.entries.filter((e) => e.expiresAtTick >= currentTick);
  }

  /**
   * Consumes the highest-priority buffered action allowed by the caller's filter.
   */
  consume(
    currentTick: number,
    canExecute: (action: BufferedCombatAction) => boolean = () => true,
  ): BufferedCombatAction | null {
    this.prune(currentTick);
    const candidates = this.entries
      .filter((e) => canExecute(e.action))
      .sort((a, b) => ACTION_PRIORITY[b.action] - ACTION_PRIORITY[a.action]);

    const chosen = candidates[0];
    if (!chosen) return null;

    this.entries = this.entries.filter((e) => e.action !== chosen.action);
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
