export type LevelAttribute = 'vigor' | 'endurance' | 'might' | 'resonance';

export const ALL_LEVEL_ATTRIBUTES: readonly LevelAttribute[] = [
  'vigor',
  'endurance',
  'might',
  'resonance',
];

export const MIN_ATTRIBUTE_LEVEL = 1;
export const MAX_ATTRIBUTE_LEVEL = 50;

export interface PlayerLevelStats {
  readonly level: number;
  readonly vigor: number;
  readonly endurance: number;
  readonly might: number;
  readonly resonance: number;
}

export interface ClassBaseStats {
  readonly baseHp: number;
  readonly baseStamina: number;
  readonly baseMaxInterference: number;
}

export interface DerivedPlayerStats {
  readonly maxHp: number;
  readonly maxStamina: number;
  readonly mightMultiplier: number;
  readonly maxInterference: number;
  readonly ritePowerMultiplier: number;
}

export interface LevelUpResult {
  readonly ok: boolean;
  readonly reason?: 'max_attribute_reached' | 'insufficient_residue';
  readonly cost: number;
  readonly nextStats: PlayerLevelStats;
  readonly nextResidue: number;
}

function clampAttribute(val: number): number {
  if (!Number.isFinite(val)) return MIN_ATTRIBUTE_LEVEL;
  return Math.max(MIN_ATTRIBUTE_LEVEL, Math.min(MAX_ATTRIBUTE_LEVEL, Math.floor(val)));
}

export function getLevelFromStats(stats: Pick<PlayerLevelStats, LevelAttribute>): number {
  return (
    1 +
    (clampAttribute(stats.vigor) - 1) +
    (clampAttribute(stats.endurance) - 1) +
    (clampAttribute(stats.might) - 1) +
    (clampAttribute(stats.resonance) - 1)
  );
}

export function createInitialLevelStats(): PlayerLevelStats {
  return {
    level: 1,
    vigor: 1,
    endurance: 1,
    might: 1,
    resonance: 1,
  };
}

export function sanitizeLevelStats(raw: unknown): PlayerLevelStats {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return createInitialLevelStats();
  }
  const rec = raw as Record<string, unknown>;
  const vigor = clampAttribute(typeof rec.vigor === 'number' ? rec.vigor : 1);
  const endurance = clampAttribute(typeof rec.endurance === 'number' ? rec.endurance : 1);
  const might = clampAttribute(typeof rec.might === 'number' ? rec.might : 1);
  const resonance = clampAttribute(typeof rec.resonance === 'number' ? rec.resonance : 1);
  return {
    level: getLevelFromStats({ vigor, endurance, might, resonance }),
    vigor,
    endurance,
    might,
    resonance,
  };
}

export function getNextLevelCost(currentLevel: number): number {
  const safeLevel = Number.isFinite(currentLevel) && currentLevel >= 1 ? Math.floor(currentLevel) : 1;
  return Math.round(80 * Math.pow(1.22, Math.max(0, safeLevel - 1)));
}

export function canLevelUp(
  stats: PlayerLevelStats,
  attribute: LevelAttribute,
  residueCount: number,
): { readonly canUpgrade: boolean; readonly cost: number; readonly reason?: 'max_attribute_reached' | 'insufficient_residue' } {
  const currentLevel = getLevelFromStats(stats);
  const cost = getNextLevelCost(currentLevel);
  if (stats[attribute] >= MAX_ATTRIBUTE_LEVEL) {
    return { canUpgrade: false, cost, reason: 'max_attribute_reached' };
  }
  const safeResidue = Number.isFinite(residueCount) && residueCount >= 0 ? Math.floor(residueCount) : 0;
  if (safeResidue < cost) {
    return { canUpgrade: false, cost, reason: 'insufficient_residue' };
  }
  return { canUpgrade: true, cost };
}

export function applyLevelUp(
  stats: PlayerLevelStats,
  attribute: LevelAttribute,
  residueCount: number,
): LevelUpResult {
  const safeResidue = Number.isFinite(residueCount) && residueCount >= 0 ? Math.floor(residueCount) : 0;
  const check = canLevelUp(stats, attribute, safeResidue);
  if (!check.canUpgrade) {
    return {
      ok: false,
      reason: check.reason,
      cost: check.cost,
      nextStats: stats,
      nextResidue: safeResidue,
    };
  }

  const nextAttrs = {
    vigor: stats.vigor + (attribute === 'vigor' ? 1 : 0),
    endurance: stats.endurance + (attribute === 'endurance' ? 1 : 0),
    might: stats.might + (attribute === 'might' ? 1 : 0),
    resonance: stats.resonance + (attribute === 'resonance' ? 1 : 0),
  };

  return {
    ok: true,
    cost: check.cost,
    nextStats: {
      ...nextAttrs,
      level: getLevelFromStats(nextAttrs),
    },
    nextResidue: safeResidue - check.cost,
  };
}

export function computeDerivedStats(
  classBase: ClassBaseStats,
  stats: Pick<PlayerLevelStats, LevelAttribute>,
): DerivedPlayerStats {
  const vigor = clampAttribute(stats.vigor);
  const endurance = clampAttribute(stats.endurance);
  const might = clampAttribute(stats.might);
  const resonance = clampAttribute(stats.resonance);

  return {
    maxHp: Math.round(classBase.baseHp + (vigor - 1) * 12),
    maxStamina: Math.round(classBase.baseStamina + (endurance - 1) * 7),
    mightMultiplier: Number((1 + (might - 1) * 0.06).toFixed(4)),
    maxInterference: Math.round(classBase.baseMaxInterference + (resonance - 1) * 8),
    ritePowerMultiplier: Number((1 + (resonance - 1) * 0.05).toFixed(4)),
  };
}
