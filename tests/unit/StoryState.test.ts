import { describe, expect, it } from 'vitest';
import questsData from '../../src/data/quests/vs-quests.json';
import {
  applyL07AltarChoice,
  createStoryState,
  cycleUnlockedAstrolabeTier,
  deliverTabletToLina,
  getRemainingCharterGuardians,
  hydrateStoryState,
  isBossDefeated,
  recordAurielDefeated,
  recordAurielVeilBreak,
  recordBossDefeated,
  recordDiscoveredRoom,
  recordEnding,
  recordS01TabletFound,
  recordShortcutFlag,
  recordSpokeMarcusIntro,
  selectTieredText,
  setAstrolabeTier,
  unlockZ1Lift,
} from '../../src/domain/quests/StoryState';

describe('StoryState (Diegetic Tier 0->1->2->3 Unlock Arc & vs-quests.json SSOT Alignment)', () => {
  it('locks Astrolabe tier to 0 initially and enforces canonical vs-quests.json flags & deltas', () => {
    const s0 = createStoryState();
    expect(s0.astrolabeTier).toBe(0);
    expect(s0.maxUnlockedTier).toBe(0);
    expect(s0.factionAffinity.ash_friars).toBe(10);
    expect(s0.factionAffinity.glasswrights).toBe(5);

    // Cannot jump to Tier 3 without debug override
    expect(setAstrolabeTier(s0, 3).astrolabeTier).toBe(0);
    expect(cycleUnlockedAstrolabeTier(s0).astrolabeTier).toBe(0);
    expect(setAstrolabeTier(s0, 3, true).astrolabeTier).toBe(3);

    // Intro beat
    const spoke = recordSpokeMarcusIntro(s0);
    expect(spoke.flags.flag_spoke_marcus_intro).toBe(true);

    // Delivering tablet without finding it does nothing
    expect(deliverTabletToLina(spoke).unlockedNewTier).toBe(false);

    // Tier 0 -> 1: Find S01 tablet and deliver to Lina (matches vs-quests.json: glasswrights +15, see_of_the_choir -5)
    const found = recordS01TabletFound(spoke);
    const tier1Res = deliverTabletToLina(found);
    expect(tier1Res.unlockedNewTier).toBe(true);
    expect(tier1Res.next.flags.flag_tier1_lens_unlocked).toBe(true);
    expect(tier1Res.next.maxUnlockedTier).toBe(1);
    expect(tier1Res.next.astrolabeTier).toBe(1);
    expect(tier1Res.next.factionAffinity.glasswrights).toBe(20);
    expect(tier1Res.next.factionAffinity.see_of_the_choir).toBe(-5);

    // Tier 1 -> 2: First Auriel Veil-Break sets canonical flag_first_veil_break
    const tier2Res = recordAurielVeilBreak(tier1Res.next);
    expect(tier2Res.unlockedNewTier).toBe(true);
    expect(tier2Res.next.flags.flag_first_veil_break).toBe(true);
    expect(tier2Res.next.maxUnlockedTier).toBe(2);
    expect(tier2Res.next.astrolabeTier).toBe(2);

    // Defeating Auriel grants relay_spool
    const bossDead = recordAurielDefeated(tier2Res.next).next;
    expect(bossDead.flags.flag_auriel_defeated).toBe(true);
    expect(bossDead.flags.flag_relay_spool_acquired).toBe(true);
    const withLift = unlockZ1Lift(bossDead);
    expect(withLift.flags.flag_z1_lift_unlocked).toBe(true);

    // Tier 2 -> 3: L07 Altar choice ('restore') matches vs-quests.json branchChoices.restore
    const mainQuest = questsData.quests.find((q) => q.id === 'q_bell_that_answered')!;
    const restoreSpec = mainQuest.branchChoices!.restore;
    const choiceRes = applyL07AltarChoice(bossDead, 'restore');
    expect(choiceRes.applied).toBe(true);
    expect(choiceRes.skyHeatDelta).toBe(restoreSpec.skyHeatDelta);
    expect(choiceRes.factionDeltas).toEqual(restoreSpec.factionAffinityDeltas);
    expect(choiceRes.next.maxUnlockedTier).toBe(3);
    expect(choiceRes.next.astrolabeTier).toBe(3);
    expect(choiceRes.next.l07Choice).toBe('restore');
    expect(choiceRes.next.flags.flag_l07_choice_made).toBe(true);
    expect(choiceRes.next.flags.flag_z1_lift_unlocked).toBe(true);

    // Choice is locked once made
    const secondTry = applyL07AltarChoice(choiceRes.next, 'seal');
    expect(secondTry.applied).toBe(false);
    expect(secondTry.next.l07Choice).toBe('restore');
  });

  it('matches vs-quests.json seal branch, clamps hydrated tier, and never leaks Tier 0 text', () => {
    const mainQuest = questsData.quests.find((q) => q.id === 'q_bell_that_answered')!;
    const sealSpec = mainQuest.branchChoices!.seal;

    const sealed = applyL07AltarChoice(createStoryState(), 'seal');
    expect(sealed.applied).toBe(true);
    expect(sealed.skyHeatDelta).toBe(sealSpec.skyHeatDelta);
    expect(sealed.factionDeltas).toEqual(sealSpec.factionAffinityDeltas);
    expect(sealed.next.flags.flag_z1_lift_unlocked).toBe(true);

    const hydrated = hydrateStoryState({
      astrolabeTier: 3,
      maxUnlockedTier: 1,
      flags: { flag_s01_tablet_found: true, flag_tier1_lens_unlocked: true },
    });
    expect(hydrated.maxUnlockedTier).toBe(1);
    expect(hydrated.astrolabeTier).toBe(1);
    expect(hydrated.flags.flag_s01_tablet_found).toBe(true);
    expect(hydrated.flags.flag_tier1_lens_unlocked).toBe(true);

    const sample = {
      tier0: '성문의 수호천사, 아우리엘',
      tier1: '광학 외피 수호자',
      tier2: '기계 관절 이상 감지',
      tier3: 'WARDEN-04',
    };
    expect(selectTieredText(sample, 0)).toBe('성문의 수호천사, 아우리엘');
    expect(selectTieredText(sample, 1)).toBe('광학 외피 수호자');
    expect(selectTieredText(sample, 2)).toBe('기계 관절 이상 감지');
    expect(selectTieredText(sample, 3)).toBe('WARDEN-04');
    expect(selectTieredText({ tier0: '성상', tier1: '광학 장치' }, 3)).toBe('광학 장치');
  });

  it('tracks multi-boss defeats, auto-unlocks flag_charter_mandates_ready after all 4 zone wardens, and records endings/rooms', () => {
    let s = createStoryState();
    expect(s.discoveredRooms).toEqual(['H01_BELLWETHER_HUB']);
    expect(isBossDefeated(s, 'auriel_warden_04')).toBe(false);
    expect(getRemainingCharterGuardians(s)).toEqual([
      'auriel_warden_04',
      'drainer_02',
      'orchard_prime',
      'vigil_nexus',
    ]);

    s = recordBossDefeated(s, 'auriel_warden_04').next;
    expect(isBossDefeated(s, 'auriel_warden_04')).toBe(true);
    expect(s.flags.flag_auriel_defeated).toBe(true);
    expect(s.flags.flag_relay_spool_acquired).toBe(true);
    expect(s.flags.flag_charter_mandates_ready).toBe(false);

    s = recordBossDefeated(s, 'drainer_02').next;
    expect(s.flags.flag_drainer_defeated).toBe(true);
    expect(s.flags.flag_charter_mandates_ready).toBe(false);

    s = recordBossDefeated(s, 'orchard_prime').next;
    expect(s.flags.flag_orchard_defeated).toBe(true);
    expect(s.flags.flag_charter_mandates_ready).toBe(false);
    expect(getRemainingCharterGuardians(s)).toEqual(['vigil_nexus']);

    s = recordBossDefeated(s, 'vigil_nexus').next;
    expect(s.flags.flag_vigil_defeated).toBe(true);
    expect(s.flags.flag_charter_mandates_ready).toBe(true);
    expect(getRemainingCharterGuardians(s)).toEqual([]);

    s = recordShortcutFlag(s, 'flag_z2_drain_sluice_open');
    s = recordShortcutFlag(s, 'flag_z4_belltower_ladder_kicked');
    expect(s.flags.flag_z2_drain_sluice_open).toBe(true);
    expect(s.flags.flag_z4_belltower_ladder_kicked).toBe(true);

    s = recordDiscoveredRoom(s, 'F03_PUMP_CONDUIT');
    s = recordDiscoveredRoom(s, 'F03_PUMP_CONDUIT');
    expect(s.discoveredRooms).toEqual(['H01_BELLWETHER_HUB', 'F03_PUMP_CONDUIT']);

    s = recordEnding(s, 'new_covenant');
    expect(s.endingId).toBe('new_covenant');
    expect(s.flags.flag_crown_defeated).toBe(true);
    expect(s.flags.flag_ending_chosen).toBe(true);
    expect(isBossDefeated(s, 'golden_shepherd_crown')).toBe(true);
  });
});
