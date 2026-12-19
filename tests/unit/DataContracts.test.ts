import { describe, expect, it } from 'vitest';
import { validateAttackWindow } from '../../src/domain/combat/AttackTimeline';
import { validateWorldGraph, type WorldGraphDef } from '../../src/domain/world/WorldGraphValidator';
import classesData from '../../src/data/progression/starting-classes.json';
import factionsData from '../../src/data/factions/human-factions.json';
import weaponsData from '../../src/data/combat/weapons-and-rites.json';
import enemiesData from '../../src/data/enemies/vertical-slice-enemies.json';
import loreData from '../../src/data/lore/astrolabe-diagnostic-tiers.json';
import circuitData from '../../src/data/progression/astrolabe-circuit-nodes.json';
import worldGraphData from '../../src/data/world/world-graph.json';
import dialoguesData from '../../src/data/dialogue/vs-dialogues.json';
import questsData from '../../src/data/quests/vs-quests.json';

const TIER0_SCIFI_SPOILER_RE =
  /홀로그램|기계|서보|CCTV|3nm|SoC|궤도|나노|EMI|ORBITAL|WARDEN|VIGIL|CANTICLE|\bAI\b/i;

describe('V4.0 Gilded Enclosure — All 9 JSON Data Contracts Integrity', () => {
  it('enforces schemaVersion 4.0 across all 9 JSON data files', () => {
    const allContracts = [
      classesData,
      factionsData,
      weaponsData,
      enemiesData,
      loreData,
      circuitData,
      worldGraphData,
      dialoguesData,
      questsData,
    ];
    expect(allContracts.length).toBe(9);
    for (const c of allContracts) {
      expect(c.schemaVersion).toBe('4.0');
    }
  });

  it('defines 6 starting classes with 1-to-1 bijection to starting weapons/rites plus discoverable campaign gear', () => {
    expect(classesData.classes.length).toBe(6);
    expect(weaponsData.weapons.length).toBeGreaterThanOrEqual(9);
    expect(weaponsData.ritesAndMiracles.length).toBeGreaterThanOrEqual(9);

    expect(classesData.staminaConfig.regenPerSec).toBeGreaterThan(0);
    expect(classesData.staminaConfig.dodgeCost).toBeGreaterThan(0);
    expect(classesData.staminaConfig.guardCostPerHit).toBeGreaterThan(0);

    const weaponIds = new Set(weaponsData.weapons.map((w) => w.id));
    const riteIds = new Set(weaponsData.ritesAndMiracles.map((r) => r.id));
    const roomIds = new Set(worldGraphData.rooms.map((r) => r.id));
    const usedWeapons = new Set<string>();
    const usedRites = new Set<string>();

    for (const c of classesData.classes) {
      expect(weaponIds.has(c.startingWeaponId)).toBe(true);
      expect(riteIds.has(c.startingRiteId)).toBe(true);
      expect(c.baseHp).toBeGreaterThan(0);
      expect(c.baseStamina).toBeGreaterThan(0);
      expect(c.baseMaxInterference).toBeGreaterThan(0);
      expect(c.critMultiplier).toBeGreaterThanOrEqual(1.0);
      expect(c.tintHex).toMatch(/^#[0-9a-fA-F]{6}$/);
      usedWeapons.add(c.startingWeaponId);
      usedRites.add(c.startingRiteId);
    }

    // Exact 6 <-> 6 <-> 6 bijection for starting loadouts
    expect(usedWeapons.size).toBe(6);
    expect(usedRites.size).toBe(6);

    const discoverableWeapons = weaponsData.weapons.filter((w) => w.unlockRoomId !== null);
    const discoverableRites = weaponsData.ritesAndMiracles.filter((r) => r.unlockRoomId !== null);
    expect(discoverableWeapons.length).toBeGreaterThanOrEqual(3);
    expect(discoverableRites.length).toBeGreaterThanOrEqual(3);

    // Every weapon attack window & every rite contract must be valid and spoiler-free at Tier 0
    for (const w of weaponsData.weapons) {
      expect(() => validateAttackWindow(w.lightAttack)).not.toThrow();
      expect(() => validateAttackWindow(w.heavyAttack)).not.toThrow();
      expect(() => validateAttackWindow(w.guardCounter)).not.toThrow();
      expect(w.lightAttack.interferenceGain).toBeGreaterThanOrEqual(1);
      expect(w.lightAttack.interferenceGain).toBeLessThanOrEqual(4);
      expect(TIER0_SCIFI_SPOILER_RE.test(w.mythName)).toBe(false);
      if (w.unlockRoomId) {
        expect(roomIds.has(w.unlockRoomId)).toBe(true);
      }
    }
    for (const r of weaponsData.ritesAndMiracles) {
      expect(r.castFrames).toBeGreaterThan(0);
      expect(r.recoveryFrames).toBeGreaterThan(0);
      expect(r.cooldownFrames).toBeGreaterThan(0);
      expect(r.tier0DescKo.length).toBeGreaterThan(10);
      expect(r.tier2DescKo.length).toBeGreaterThan(10);
      expect(TIER0_SCIFI_SPOILER_RE.test(r.mythName)).toBe(false);
      expect(TIER0_SCIFI_SPOILER_RE.test(r.tier0DescKo)).toBe(false);
      if (r.unlockRoomId) {
        expect(roomIds.has(r.unlockRoomId)).toBe(true);
      }
    }
  });

  it('defines 7 distinct human factions spanning blind devotion, complicity, and rebellion with structured zones', () => {
    expect(factionsData.factions.length).toBe(7);
    const awarenessSet = new Set(factionsData.factions.map((f) => f.truthAwareness));
    expect(awarenessSet.has('blind_devotion')).toBe(true);
    expect(awarenessSet.has('full_complicity')).toBe(true);
    expect(awarenessSet.has('rebellious_truth')).toBe(true);

    const activeVsFactions = factionsData.factions.filter((f) => f.verticalSliceActive);
    expect(activeVsFactions.length).toBeGreaterThanOrEqual(3);
    for (const f of factionsData.factions) {
      expect(f.zoneIds.length).toBeGreaterThan(0);
      expect(f.representativeId.length).toBeGreaterThan(0);
    }
  });

  it('defines all 6 standardized zone enemies and all 5 campaign bosses with valid attack windows and zero Tier 0 spoilers', () => {
    expect(enemiesData.standardEnemies.length).toBe(6);
    for (const e of enemiesData.standardEnemies) {
      expect(e.maxVeil).toBeGreaterThan(0);
      expect(e.veilBrokenDurationSec).toBeGreaterThan(0);
      expect(e.moveSpeedPx).toBeGreaterThan(0);
      expect(e.aggroRangePx).toBeGreaterThan(0);
      expect(e.attackRangePx).toBeGreaterThan(0);
      expect('desyncDurationSec' in e).toBe(false);
      expect(TIER0_SCIFI_SPOILER_RE.test(e.mythName)).toBe(false);
      for (const a of e.attacks) {
        expect(() => validateAttackWindow(a)).not.toThrow();
      }
    }

    expect(enemiesData.bosses.length).toBe(5);
    const roomIds = new Set(worldGraphData.rooms.map((r) => r.id));
    for (const boss of enemiesData.bosses) {
      expect(roomIds.has(boss.arenaRoomId)).toBe(true);
      expect(boss.maxHp).toBeGreaterThanOrEqual(1000);
      expect(boss.maxPosture).toBeGreaterThanOrEqual(180);
      expect(boss.maxVeil).toBeGreaterThanOrEqual(100);
      expect(TIER0_SCIFI_SPOILER_RE.test(boss.mythName)).toBe(false);
      for (const a of boss.attacks) {
        expect(() => validateAttackWindow(a)).not.toThrow();
      }
    }

    const auriel = enemiesData.bosses.find((b) => b.id === 'auriel_warden_04');
    expect(auriel).toBeDefined();
    expect(auriel!.maxPosture).toBe(180);
    expect(auriel!.maxVeil).toBe(100);
    expect(auriel!.phase2HpRatio).toBe(0.4);
    expect(auriel!.disruptionResistanceCooldownSec).toBe(4.0);
    const p2Pulse = auriel!.attacks.find(
      (a) => a.id === 'hallowed_rail_surge' && a.phaseMin === 2 && a.interruptibleByPulse,
    );
    expect(p2Pulse).toBeDefined();
    expect(p2Pulse!.tickIntervalFrames).toBeGreaterThan(0);
  });

  it('provides all 4 tiers (0..3) on every Astrolabe diagnostic entry with zero Tier 0 sci-fi spoilers', () => {
    expect(Object.keys(loreData.tiers).sort()).toEqual(['0', '1', '2', '3']);
    expect(loreData.entries.length).toBeGreaterThanOrEqual(13);

    const knownEntityIds = new Set([
      ...enemiesData.standardEnemies.map((e) => e.id),
      ...enemiesData.bosses.map((b) => b.id),
      ...worldGraphData.skyboxLandmarks.map((l) => l.id),
      ...circuitData.components.map((c) => c.id),
      'cistern_monolith',
    ]);

    for (const e of loreData.entries) {
      expect(knownEntityIds.has(e.id)).toBe(true);
      expect(e.tier0.title.length).toBeGreaterThan(0);
      expect(e.tier1.title.length).toBeGreaterThan(0);
      expect(e.tier2.title.length).toBeGreaterThan(0);
      expect(e.tier3.title.length).toBeGreaterThan(0);
      expect(e.tier0.title).not.toBe(e.tier3.title);
      expect(TIER0_SCIFI_SPOILER_RE.test(`${e.tier0.title} ${e.tier0.desc}`)).toBe(false);
    }
  });

  it('validates MORA circuit tradeoffs (wireBudget=6, total cells > free board cells, valid dropRoomIds)', () => {
    const roomIds = new Set(worldGraphData.rooms.map((r) => r.id));
    expect(circuitData.wireBudgetInitial).toBe(6);

    const totalGridCells = circuitData.gridSize.cols * circuitData.gridSize.rows;
    const freeCells = totalGridCells - Object.keys(circuitData.fixedNodes).length;
    const componentCells = circuitData.components.reduce((acc, c) => acc + c.size[0]! * c.size[1]!, 0);
    expect(componentCells).toBeGreaterThan(freeCells);

    const vsRelics = circuitData.components.filter((c) => c.verticalSliceObtainable);
    expect(vsRelics.length).toBe(3);
    for (const c of circuitData.components) {
      expect(roomIds.has(c.dropRoomId)).toBe(true);
    }
  });

  it('validates full 17-room campaign world-graph (mapFiles, tilesetZone, spawns, 5 bosses, zero sequence breaks) and narrative contracts', () => {
    const report = validateWorldGraph(worldGraphData as unknown as WorldGraphDef);
    expect(report.errors).toEqual([]);
    expect(report.valid).toBe(true);
    expect(report.sequenceBreakDetected).toBe(false);

    expect(worldGraphData.rooms.length).toBe(17);
    const vsRooms = worldGraphData.rooms.filter((r) => r.verticalSliceActive);
    expect(vsRooms.length).toBe(10);
    const campaignRooms = worldGraphData.rooms.filter((r) => r.campaignActive);
    expect(campaignRooms.length).toBe(17);

    for (const r of campaignRooms) {
      expect(typeof r.mapFile).toBe('string');
      expect(r.mapFile).toMatch(/\.json$/);
      expect(typeof r.tilesetZone).toBe('string');
      expect(r.tilesetZone.length).toBeGreaterThan(0);
    }

    const roomIds = new Set(worldGraphData.rooms.map((r) => r.id));
    const enemyIds = new Set([
      ...enemiesData.standardEnemies.map((e) => e.id),
      ...enemiesData.bosses.map((b) => b.id),
    ]);
    const weaponIds = new Set(weaponsData.weapons.map((w) => w.id));
    const riteIds = new Set(weaponsData.ritesAndMiracles.map((r) => r.id));
    const relicIds = new Set(circuitData.components.map((c) => c.id));
    const npcIds = new Set(dialoguesData.npcs.map((n) => n.id));
    const factionIds = new Set(factionsData.factions.map((f) => f.id));

    for (const r of worldGraphData.rooms) {
      for (const sp of r.enemySpawns ?? []) {
        expect(enemyIds.has(sp.enemyId)).toBe(true);
      }
      for (const npcId of r.npcSpawns ?? []) {
        expect(npcIds.has(npcId)).toBe(true);
      }
      for (const pk of r.pickupSpawns ?? []) {
        if (pk.kind === 'weapon') expect(weaponIds.has(pk.itemId)).toBe(true);
        if (pk.kind === 'rite') expect(riteIds.has(pk.itemId)).toBe(true);
        if (pk.kind === 'relic') expect(relicIds.has(pk.itemId)).toBe(true);
      }
    }

    // Dialogues cross-refs (all 7 faction NPCs + L07 + C01 3 endings)
    expect(dialoguesData.npcs.length).toBe(7);
    for (const npc of dialoguesData.npcs) {
      expect(factionIds.has(npc.factionId)).toBe(true);
      for (const rid of npc.rooms) {
        expect(roomIds.has(rid)).toBe(true);
      }
      expect(npc.dialogues.tier0.length).toBeGreaterThan(0);
      expect(npc.dialogues.tier1.length).toBeGreaterThan(0);
      expect(npc.dialogues.tier2.length).toBeGreaterThan(0);
      expect(npc.dialogues.tier3.length).toBeGreaterThan(0);
      for (const line of npc.dialogues.tier0) {
        expect(TIER0_SCIFI_SPOILER_RE.test(line)).toBe(false);
      }
    }
    expect(roomIds.has(dialoguesData.l07AltarChoice.roomId)).toBe(true);
    expect(dialoguesData.l07AltarChoice.options.map((o) => o.id).sort()).toEqual(['restore', 'seal']);
    expect(roomIds.has(dialoguesData.c01Endings.roomId)).toBe(true);
    expect(dialoguesData.c01Endings.options.map((o) => o.id).sort()).toEqual([
      'breaking_enclosure',
      'gilded_slumber',
      'new_covenant',
    ]);

    // Quests cross-refs
    const flagSet = new Set(questsData.worldFlags);
    expect(questsData.diegeticTierProgression.map((d) => d.tier)).toEqual([0, 1, 2, 3]);
    expect(questsData.quests.length).toBeGreaterThanOrEqual(6);
    expect(questsData.endings.length).toBe(3);
    for (const q of questsData.quests) {
      for (const st of q.stages) {
        expect(roomIds.has(st.targetRoomId)).toBe(true);
        if (st.completionFlag) {
          expect(flagSet.has(st.completionFlag)).toBe(true);
        }
      }
      if ('branchChoices' in q && q.branchChoices) {
        for (const branch of Object.values(q.branchChoices)) {
          for (const fl of branch.setsFlags) {
            expect(flagSet.has(fl)).toBe(true);
          }
          for (const fId of Object.keys(branch.factionAffinityDeltas)) {
            expect(factionIds.has(fId)).toBe(true);
          }
        }
      }
    }
  });
});
