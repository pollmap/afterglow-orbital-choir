export interface AttackWindow {
  readonly startupFrames: number;
  readonly activeFrames: number;
  readonly recoveryFrames: number;
}

export type AttackPhase = 'startup' | 'active' | 'recovery' | 'complete';

export function validateAttackWindow(window: AttackWindow): void {
  const { startupFrames, activeFrames, recoveryFrames } = window;
  if (
    !Number.isInteger(startupFrames) ||
    !Number.isInteger(activeFrames) ||
    !Number.isInteger(recoveryFrames) ||
    startupFrames < 0 ||
    activeFrames < 0 ||
    recoveryFrames < 0
  ) {
    throw new RangeError('Attack frame counts must be non-negative finite integers');
  }
}

export function getTotalAttackFrames(window: AttackWindow): number {
  validateAttackWindow(window);
  return window.startupFrames + window.activeFrames + window.recoveryFrames;
}

export function getAttackPhase(window: AttackWindow, elapsedFrames: number): AttackPhase {
  if (!Number.isInteger(elapsedFrames) || elapsedFrames < 0) {
    throw new RangeError('elapsedFrames must be a non-negative integer');
  }
  validateAttackWindow(window);
  if (elapsedFrames < window.startupFrames) return 'startup';
  if (elapsedFrames < window.startupFrames + window.activeFrames) return 'active';
  if (elapsedFrames < window.startupFrames + window.activeFrames + window.recoveryFrames) return 'recovery';
  return 'complete';
}

export function isHitboxActive(window: AttackWindow, elapsedFrames: number): boolean {
  return getAttackPhase(window, elapsedFrames) === 'active';
}
