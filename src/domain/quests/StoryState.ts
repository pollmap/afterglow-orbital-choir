export type AstrolabeTier = 0 | 1 | 2 | 3;

export type L07AltarChoice = 'none' | 'seal' | 'restore';

export type CampaignEndingId = 'breaking_enclosure' | 'new_covenant' | 'gilded_slumber' | string;

export type VerticalSliceFactionId =
  | 'ash_friars'
  | 'glasswrights'
  | 'see_of_the_choir'
  | 'the_unbound';

export const ZONE_WARDEN_BOSS_IDS = [
  'auriel_warden_04',
  'drainer_02',
  'orchard_prime',
  'vigil_nexus',
] as const;

export const CAMPAIGN_BOSS_FLAG_MAP: Readonly<Record<string, keyof StoryFlags>> = {
  auriel_warden_04: 'flag_auriel_defeated',
  drainer_02: 'flag_drainer_defeated',
  orchard_prime: 'flag_orchard_defeated',
  vigil_nexus: 'flag_vigil_defeated',
  golden_shepherd_crown: 'flag_crown_defeated',
};

export interface StoryFlags {
  readonly flag_spoke_marcus_intro: boolean;
  readonly flag_s01_tablet_found: boolean;
  readonly flag_tier1_lens_unlocked: boolean;
  readonly flag_first_veil_break: boolean;
  readonly flag_auriel_defeated: boolean;
  readonly flag_relay_spool_acquired: boolean;
  readonly flag_record_current_packet_01: boolean;
  readonly flag_l07_choice_made: boolean;
  readonly flag_z1_lift_unlocked: boolean;
  readonly flag_z2_drain_sluice_open: boolean;
  readonly flag_z4_belltower_ladder_kicked: boolean;
  readonly flag_drainer_defeated: boolean;
  readonly flag_orchard_defeated: boolean;
  readonly flag_vigil_defeated: boolean;
  readonly flag_crown_defeated: boolean;
  readonly flag_charter_mandates_ready: boolean;
  readonly flag_ending_chosen: boolean;
}

export interface StoryState {
  readonly astrolabeTier: AstrolabeTier;
  readonly maxUnlockedTier: AstrolabeTier;
  readonly l07Choice: L07AltarChoice;
  readonly factionAffinity: Readonly<Record<VerticalSliceFactionId, number>>;
  readonly flags: StoryFlags;
  readonly defeatedBosses: readonly string[];
  readonly endingId: string | null;
  readonly discoveredRooms: readonly string[];
}

export interface TierUnlockResult {
  readonly next: StoryState;
  readonly unlockedNewTier: boolean;
}

export interface L07ChoiceResult {
  readonly applied: boolean;
  readonly next: StoryState;
  readonly skyHeatDelta: number;
  readonly factionDeltas: Readonly<Record<VerticalSliceFactionId, number>>;
}

export interface TieredContent<T> {
  readonly tier0: T;
  readonly tier1?: T;
  readonly tier2?: T;
  readonly tier3?: T;
}

function clampTier(t: number): AstrolabeTier {
  if (t >= 3) return 3;
  if (t === 2) return 2;
  if (t === 1) return 1;
  return 0;
}

function applyAffinityDeltas(
  base: Readonly<Record<VerticalSliceFactionId, number>>,
  deltas: Partial<Record<VerticalSliceFactionId, number>>,
): Record<VerticalSliceFactionId, number> {
  return {
    ash_friars: base.ash_friars + (deltas.ash_friars ?? 0),
    glasswrights: base.glasswrights + (deltas.glasswrights ?? 0),
    see_of_the_choir: base.see_of_the_choir + (deltas.see_of_the_choir ?? 0),
    the_unbound: base.the_unbound + (deltas.the_unbound ?? 0),
  };
}

function uniqueStrings(items: readonly string[] | undefined): string[] {
  if (!items || items.length === 0) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    if (typeof item === 'string' && item.length > 0 && !seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out;
}

function hasAllZoneWardensDefeated(defeatedSet: ReadonlySet<string>, flags: StoryFlags): boolean {
  return ZONE_WARDEN_BOSS_IDS.every((bossId) => {
    const flagKey = CAMPAIGN_BOSS_FLAG_MAP[bossId];
    return defeatedSet.has(bossId) || (flagKey ? Boolean(flags[flagKey]) : false);
  });
}

export function createStoryState(): StoryState {
  return {
    astrolabeTier: 0,
    maxUnlockedTier: 0,
    l07Choice: 'none',
    factionAffinity: {
      ash_friars: 10,
      glasswrights: 5,
      see_of_the_choir: 0,
      the_unbound: 0,
    },
    flags: {
      flag_spoke_marcus_intro: false,
      flag_s01_tablet_found: false,
      flag_tier1_lens_unlocked: false,
      flag_first_veil_break: false,
      flag_auriel_defeated: false,
      flag_relay_spool_acquired: false,
      flag_record_current_packet_01: false,
      flag_l07_choice_made: false,
      flag_z1_lift_unlocked: false,
      flag_z2_drain_sluice_open: false,
      flag_z4_belltower_ladder_kicked: false,
      flag_drainer_defeated: false,
      flag_orchard_defeated: false,
      flag_vigil_defeated: false,
      flag_crown_defeated: false,
      flag_charter_mandates_ready: false,
      flag_ending_chosen: false,
    },
    defeatedBosses: [],
    endingId: null,
    discoveredRooms: ['H01_BELLWETHER_HUB'],
  };
}

export function hydrateStoryState(input: {
  astrolabeTier?: number;
  maxUnlockedTier?: number;
  l07Choice?: L07AltarChoice;
  factions?: Readonly<Record<string, number>>;
  flags?: Readonly<Record<string, boolean>>;
  defeatedBosses?: readonly string[];
  endingId?: string | null;
  discoveredRooms?: readonly string[];
}): StoryState {
  const base = createStoryState();
  const maxUnlockedTier = clampTier(input.maxUnlockedTier ?? 0);
  const requestedTier = clampTier(input.astrolabeTier ?? 0);
  const astrolabeTier = clampTier(Math.min(requestedTier, maxUnlockedTier));
  const l07Choice: L07AltarChoice =
    input.l07Choice === 'seal' || input.l07Choice === 'restore' ? input.l07Choice : 'none';
  const endingId =
    typeof input.endingId === 'string' && input.endingId.length > 0 ? input.endingId : null;

  const defeatedList = uniqueStrings(input.defeatedBosses);
  const defeatedSet = new Set(defeatedList);

  const flagAuriel = Boolean(input.flags?.flag_auriel_defeated || defeatedSet.has('auriel_warden_04'));
  const flagDrainer = Boolean(input.flags?.flag_drainer_defeated || defeatedSet.has('drainer_02'));
  const flagOrchard = Boolean(input.flags?.flag_orchard_defeated || defeatedSet.has('orchard_prime'));
  const flagVigil = Boolean(input.flags?.flag_vigil_defeated || defeatedSet.has('vigil_nexus'));
  const flagCrown = Boolean(
    input.flags?.flag_crown_defeated || defeatedSet.has('golden_shepherd_crown') || endingId !== null,
  );

  if (flagAuriel) defeatedSet.add('auriel_warden_04');
  if (flagDrainer) defeatedSet.add('drainer_02');
  if (flagOrchard) defeatedSet.add('orchard_prime');
  if (flagVigil) defeatedSet.add('vigil_nexus');
  if (flagCrown) defeatedSet.add('golden_shepherd_crown');

  const draftFlags: StoryFlags = {
    flag_spoke_marcus_intro: Boolean(input.flags?.flag_spoke_marcus_intro),
    flag_s01_tablet_found: Boolean(input.flags?.flag_s01_tablet_found),
    flag_tier1_lens_unlocked: Boolean(
      input.flags?.flag_tier1_lens_unlocked ?? input.flags?.flag_s01_tablet_delivered,
    ),
    flag_first_veil_break: Boolean(
      input.flags?.flag_first_veil_break ?? input.flags?.flag_auriel_veil_broken_once,
    ),
    flag_auriel_defeated: flagAuriel,
    flag_relay_spool_acquired: Boolean(input.flags?.flag_relay_spool_acquired || flagAuriel),
    flag_record_current_packet_01: Boolean(input.flags?.flag_record_current_packet_01 || flagAuriel),
    flag_l07_choice_made: Boolean(input.flags?.flag_l07_choice_made || l07Choice !== 'none'),
    flag_z1_lift_unlocked: Boolean(input.flags?.flag_z1_lift_unlocked),
    flag_z2_drain_sluice_open: Boolean(input.flags?.flag_z2_drain_sluice_open),
    flag_z4_belltower_ladder_kicked: Boolean(input.flags?.flag_z4_belltower_ladder_kicked),
    flag_drainer_defeated: flagDrainer,
    flag_orchard_defeated: flagOrchard,
    flag_vigil_defeated: flagVigil,
    flag_crown_defeated: flagCrown,
    flag_charter_mandates_ready: Boolean(input.flags?.flag_charter_mandates_ready),
    flag_ending_chosen: Boolean(input.flags?.flag_ending_chosen || endingId !== null),
  };

  const charterReady =
    draftFlags.flag_charter_mandates_ready || hasAllZoneWardensDefeated(defeatedSet, draftFlags);

  const flags: StoryFlags = charterReady === draftFlags.flag_charter_mandates_ready
    ? draftFlags
    : { ...draftFlags, flag_charter_mandates_ready: true };

  const discoveredRooms = uniqueStrings(
    input.discoveredRooms && input.discoveredRooms.length > 0
      ? input.discoveredRooms
      : base.discoveredRooms,
  );

  return {
    astrolabeTier,
    maxUnlockedTier,
    l07Choice,
    factionAffinity: {
      ash_friars: input.factions?.ash_friars ?? base.factionAffinity.ash_friars,
      glasswrights: input.factions?.glasswrights ?? base.factionAffinity.glasswrights,
      see_of_the_choir: input.factions?.see_of_the_choir ?? base.factionAffinity.see_of_the_choir,
      the_unbound: input.factions?.the_unbound ?? base.factionAffinity.the_unbound,
    },
    flags,
    defeatedBosses: [...defeatedSet],
    endingId,
    discoveredRooms,
  };
}

/**
 * Sets the active Astrolabe lens tier, enforcing diegetic unlock ceiling unless debugOverride is enabled.
 */
export function setAstrolabeTier(
  state: StoryState,
  tier: AstrolabeTier,
  debugOverride = false,
): StoryState {
  const allowed = debugOverride ? tier : clampTier(Math.min(tier, state.maxUnlockedTier));
  if (allowed === state.astrolabeTier) return state;
  return {
    ...state,
    astrolabeTier: allowed,
  };
}

export function cycleUnlockedAstrolabeTier(state: StoryState, debugOverride = false): StoryState {
  const ceiling: AstrolabeTier = debugOverride ? 3 : state.maxUnlockedTier;
  if (ceiling === 0) return state;
  const nextTier = clampTier((state.astrolabeTier + 1) % (ceiling + 1));
  return {
    ...state,
    astrolabeTier: nextTier,
  };
}

export function recordSpokeMarcusIntro(state: StoryState): StoryState {
  if (state.flags.flag_spoke_marcus_intro) return state;
  return {
    ...state,
    flags: {
      ...state.flags,
      flag_spoke_marcus_intro: true,
    },
  };
}

export function recordS01TabletFound(state: StoryState): StoryState {
  if (state.flags.flag_s01_tablet_found) return state;
  return {
    ...state,
    flags: {
      ...state.flags,
      flag_s01_tablet_found: true,
    },
  };
}

/**
 * Diegetic Tier 0 -> Tier 1 unlock: delivering the forbidden black sand tablet from S01 to Lina.
 * Canonical deltas aligned to src/data/quests/vs-quests.json (glasswrights +15, see_of_the_choir -5).
 */
export function deliverTabletToLina(state: StoryState): TierUnlockResult {
  if (!state.flags.flag_s01_tablet_found || state.flags.flag_tier1_lens_unlocked) {
    return { next: state, unlockedNewTier: false };
  }
  const unlockedNewTier = state.maxUnlockedTier < 1;
  const nextMax = clampTier(Math.max(state.maxUnlockedTier, 1));
  return {
    unlockedNewTier,
    next: {
      ...state,
      maxUnlockedTier: nextMax,
      astrolabeTier: clampTier(Math.max(state.astrolabeTier, 1)),
      factionAffinity: applyAffinityDeltas(state.factionAffinity, {
        glasswrights: 15,
        see_of_the_choir: -5,
      }),
      flags: {
        ...state.flags,
        flag_tier1_lens_unlocked: true,
      },
    },
  };
}

/**
 * Diegetic Tier -> Tier 2 unlock: first time shattering Auriel's Golden Veil in B01_WARDEN_ARENA.
 */
export function recordAurielVeilBreak(state: StoryState): TierUnlockResult {
  const unlockedNewTier = state.maxUnlockedTier < 2;
  const nextMax = clampTier(Math.max(state.maxUnlockedTier, 2));
  if (state.flags.flag_first_veil_break && !unlockedNewTier) {
    return { next: state, unlockedNewTier: false };
  }
  return {
    unlockedNewTier,
    next: {
      ...state,
      maxUnlockedTier: nextMax,
      astrolabeTier: clampTier(Math.max(state.astrolabeTier, 2)),
      flags: {
        ...state.flags,
        flag_first_veil_break: true,
      },
    },
  };
}

export function isBossDefeated(state: StoryState, bossId?: string): boolean {
  const targetId = bossId && bossId.length > 0 ? bossId : 'auriel_warden_04';
  if (state.defeatedBosses.includes(targetId)) {
    return true;
  }
  const flagKey = CAMPAIGN_BOSS_FLAG_MAP[targetId];
  return flagKey ? Boolean(state.flags[flagKey]) : false;
}

export function getRemainingCharterGuardians(state: StoryState): string[] {
  return ZONE_WARDEN_BOSS_IDS.filter((bossId) => !isBossDefeated(state, bossId));
}

export function recordBossDefeated(state: StoryState, bossId: string): TierUnlockResult {
  if (!bossId || isBossDefeated(state, bossId)) {
    return { next: state, unlockedNewTier: false };
  }

  const nextDefeatedSet = new Set(state.defeatedBosses);
  nextDefeatedSet.add(bossId);

  const flagKey = CAMPAIGN_BOSS_FLAG_MAP[bossId];
  const updatedFlags: Record<keyof StoryFlags, boolean> = {
    ...state.flags,
  };
  if (flagKey) {
    updatedFlags[flagKey] = true;
  }

  let unlockedNewTier = false;
  let nextMax = state.maxUnlockedTier;
  let nextTier = state.astrolabeTier;
  let nextAffinity = state.factionAffinity;

  if (bossId === 'auriel_warden_04') {
    unlockedNewTier = state.maxUnlockedTier < 2;
    nextMax = clampTier(Math.max(state.maxUnlockedTier, 2));
    nextTier = clampTier(Math.max(state.astrolabeTier, 2));
    updatedFlags.flag_first_veil_break = true;
    updatedFlags.flag_auriel_defeated = true;
    updatedFlags.flag_relay_spool_acquired = true;
    updatedFlags.flag_record_current_packet_01 = true;
    nextAffinity = applyAffinityDeltas(state.factionAffinity, {
      glasswrights: 10,
      the_unbound: 10,
    });
  }

  if (hasAllZoneWardensDefeated(nextDefeatedSet, updatedFlags)) {
    updatedFlags.flag_charter_mandates_ready = true;
  }

  return {
    unlockedNewTier,
    next: {
      ...state,
      maxUnlockedTier: nextMax,
      astrolabeTier: nextTier,
      factionAffinity: nextAffinity,
      flags: updatedFlags,
      defeatedBosses: [...nextDefeatedSet],
    },
  };
}

export function recordAurielDefeated(state: StoryState): TierUnlockResult {
  return recordBossDefeated(state, 'auriel_warden_04');
}

export function unlockZ1Lift(state: StoryState): StoryState {
  if (state.flags.flag_z1_lift_unlocked) return state;
  return {
    ...state,
    flags: {
      ...state.flags,
      flag_z1_lift_unlocked: true,
    },
  };
}

export function recordShortcutFlag(state: StoryState, flagName: string): StoryState {
  if (
    flagName !== 'flag_z1_lift_unlocked' &&
    flagName !== 'flag_z2_drain_sluice_open' &&
    flagName !== 'flag_z4_belltower_ladder_kicked'
  ) {
    return state;
  }
  if (state.flags[flagName]) return state;
  return {
    ...state,
    flags: {
      ...state.flags,
      [flagName]: true,
    },
  };
}

export function recordEnding(state: StoryState, endingId: CampaignEndingId): StoryState {
  if (!endingId) return state;
  const nextDefeatedSet = new Set(state.defeatedBosses);
  nextDefeatedSet.add('golden_shepherd_crown');
  return {
    ...state,
    endingId,
    defeatedBosses: [...nextDefeatedSet],
    flags: {
      ...state.flags,
      flag_crown_defeated: true,
      flag_ending_chosen: true,
    },
  };
}

export function recordDiscoveredRoom(state: StoryState, roomId: string): StoryState {
  if (!roomId || state.discoveredRooms.includes(roomId)) return state;
  return {
    ...state,
    discoveredRooms: [...state.discoveredRooms, roomId],
  };
}

/**
 * Diegetic Tier -> Tier 3 unlock: branching choice at L07 Relay Control Altar ('seal' vs 'restore').
 * Canonical flags, skyHeatDelta, and factionAffinityDeltas aligned to src/data/quests/vs-quests.json.
 */
export function applyL07AltarChoice(state: StoryState, choice: 'seal' | 'restore'): L07ChoiceResult {
  const zeroDeltas: Record<VerticalSliceFactionId, number> = {
    ash_friars: 0,
    glasswrights: 0,
    see_of_the_choir: 0,
    the_unbound: 0,
  };
  if (state.l07Choice !== 'none') {
    return { applied: false, next: state, skyHeatDelta: 0, factionDeltas: zeroDeltas };
  }

  const factionDeltas: Record<VerticalSliceFactionId, number> =
    choice === 'seal'
      ? {
          ash_friars: 20,
          see_of_the_choir: 15,
          glasswrights: -5,
          the_unbound: -15,
        }
      : {
          glasswrights: 20,
          the_unbound: 20,
          ash_friars: -10,
          see_of_the_choir: -20,
        };

  const skyHeatDelta = choice === 'restore' ? 45 : -15;

  return {
    applied: true,
    skyHeatDelta,
    factionDeltas,
    next: {
      ...state,
      l07Choice: choice,
      maxUnlockedTier: 3,
      astrolabeTier: 3,
      factionAffinity: applyAffinityDeltas(state.factionAffinity, factionDeltas),
      flags: {
        ...state.flags,
        flag_l07_choice_made: true,
        flag_z1_lift_unlocked: true,
      },
    },
  };
}

/**
 * Diegetic text/label selector: strictly honors activeTier without leaking higher-tier sci-fi strings.
 */
export function selectTieredText<T>(content: TieredContent<T>, activeTier: AstrolabeTier): T {
  if (activeTier >= 3 && content.tier3 !== undefined) return content.tier3;
  if (activeTier >= 2 && content.tier2 !== undefined) return content.tier2;
  if (activeTier >= 1 && content.tier1 !== undefined) return content.tier1;
  return content.tier0;
}
