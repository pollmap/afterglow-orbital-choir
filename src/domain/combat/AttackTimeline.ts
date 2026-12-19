export interface AttackWindow {
  readonly startupFrames: number;
  readonly activeFrames: number;
  readonly recoveryFrames: number;
}

export type AttackPhase = 'startup' | 'active' | 'recovery' | 'complete';

export function getAttackPhase(window: AttackWindow, elapsedFrames: number): AttackPhase {
  if (!Number.isInteger(elapsedFrames) || elapsedFrames < 0) {
    throw new RangeError('elapsedFrames must be a non-negative integer');
  }
  if (window.startupFrames < 0 || window.activeFrames < 0 || window.recoveryFrames < 0) {
    throw new RangeError('Attack frame counts cannot be negative');
  }
  if (elapsedFrames < window.startupFrames) return 'startup';
  if (elapsedFrames < window.startupFrames + window.activeFrames) return 'active';
  if (elapsedFrames < window.startupFrames + window.activeFrames + window.recoveryFrames) return 'recovery';
  return 'complete';
}

export function isHitboxActive(window: AttackWindow, elapsedFrames: number): boolean {
  return getAttackPhase(window, elapsedFrames) === 'active';
}
