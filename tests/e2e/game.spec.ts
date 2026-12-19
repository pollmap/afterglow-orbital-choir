import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const SCREENSHOT_DIR = path.resolve(process.cwd(), 'reports', 'screenshots');
const SAVE_STORAGE_KEY = 'afterglow_v4_save_slot_1';
const CLASS_IDS = [
  'wayfarer_knight',
  'choir_cleric',
  'star_reader',
  'inquisitor',
  'leaden_penitent',
  'excommunicated_blade',
] as const;

interface StrictMonitors {
  consoleErrors: string[];
  pageErrors: string[];
  httpFailures: string[];
  assertClean: () => void;
}

function attachStrictMonitors(page: Page): StrictMonitors {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const httpFailures: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });

  page.on('pageerror', (err) => {
    pageErrors.push(String(err));
  });

  page.on('response', (res) => {
    if (res.status() >= 400) {
      httpFailures.push(`${res.status()} ${res.url()}`);
    }
  });

  return {
    consoleErrors,
    pageErrors,
    httpFailures,
    assertClean: () => {
      expect(httpFailures, `Unexpected HTTP >=400 responses: ${httpFailures.join('; ')}`).toEqual([]);
      expect(pageErrors, `Unexpected page errors: ${pageErrors.join('; ')}`).toEqual([]);
      expect(consoleErrors, `Unexpected console errors: ${consoleErrors.join('; ')}`).toEqual([]);
    },
  };
}

async function readState<T = Record<string, unknown>>(page: Page): Promise<T | null> {
  return page.evaluate(() => {
    const win = window as unknown as { __AFTERGLOW_STATE__?: unknown };
    return (win.__AFTERGLOW_STATE__ ?? null) as T | null;
  });
}

async function tapKey(page: Page, code: string): Promise<void> {
  await page.keyboard.down(code);
  try {
    await page.evaluate(
      () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    );
  } finally {
    await page.keyboard.up(code);
  }
}

async function waitForSimTicks(page: Page, deltaTicks: number, maxMs = 10_000): Promise<number> {
  const initial = (await readState<{ simulationTick?: number }>(page))?.simulationTick ?? 0;
  const target = initial + deltaTicks;
  const start = Date.now();
  while (Date.now() - start < maxMs) {
    const cur = (await readState<{ simulationTick?: number }>(page))?.simulationTick ?? 0;
    if (cur >= target) return cur;
    await page.waitForTimeout(40);
  }
  return (await readState<{ simulationTick?: number }>(page))?.simulationTick ?? initial;
}

async function walkToX(
  page: Page,
  targetX: number,
  tolerancePx = 28,
  maxMs = 15_000,
): Promise<number> {
  const start = Date.now();
  let heldKey: 'KeyA' | 'KeyD' | null = null;

  try {
    while (Date.now() - start < maxMs) {
      const state = await readState<{ player?: { x: number } }>(page);
      const x = state?.player?.x;
      if (typeof x === 'number') {
        const diff = targetX - x;
        if (Math.abs(diff) <= tolerancePx) {
          return x;
        }
        const desiredKey: 'KeyA' | 'KeyD' = diff > 0 ? 'KeyD' : 'KeyA';
        if (heldKey !== desiredKey) {
          if (heldKey) await page.keyboard.up(heldKey);
          await page.keyboard.down(desiredKey);
          heldKey = desiredKey;
        }
      }
      await page.waitForTimeout(40);
    }
  } finally {
    if (heldKey) {
      await page.keyboard.up(heldKey);
    }
  }

  const finalState = await readState<{ player?: { x: number } }>(page);
  return finalState?.player?.x ?? Number.NaN;
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(() => {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
});

test('1. Title & 6-Class Selection (1280x720) + Zero Tier-0 Spoilers', async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  const monitors = attachStrictMonitors(page);

  await page.goto('/');

  await expect
    .poll(async () => (await readState<{ scene?: string }>(page))?.scene, { timeout: 20_000 })
    .toBe('TitleClassSelectScene');

  const titleText = await page.title();
  const visibleBodyText = await page.evaluate(() => document.body.innerText);
  const combinedText = `${titleText}\n${visibleBodyText}`;

  for (const forbidden of ['ORBITAL CHOIR', 'VIGIL', 'CCTV', 'CANTICLE', 'WARDEN-04']) {
    expect(combinedText.toUpperCase()).not.toContain(forbidden.toUpperCase());
  }

  // Verify keyboard 1..6 cycles through all 6 canonical starting classes
  for (let i = 0; i < CLASS_IDS.length; i++) {
    await page.keyboard.press(`Digit${i + 1}`);
    await expect
      .poll(async () => (await readState<{ selectedClassId?: string }>(page))?.selectedClassId)
      .toBe(CLASS_IDS[i]);
  }

  // Verify clicking a class card also updates state cleanly, then return to class 1
  await page.locator('[data-testid="class-card-star_reader"]').click();
  await expect
    .poll(async () => (await readState<{ selectedClassId?: string }>(page))?.selectedClassId)
    .toBe('star_reader');

  await page.locator('[data-testid="class-card-wayfarer_knight"]').click();
  await expect
    .poll(async () => (await readState<{ selectedClassId?: string }>(page))?.selectedClassId)
    .toBe('wayfarer_knight');

  // Verify 1280x720 zero-overflow / edge-to-edge full-bleed framing (regression guard for Bug #2)
  const title1280 = await page.evaluate(() => {
    const de = document.documentElement;
    const game = document.getElementById('game')?.getBoundingClientRect();
    return {
      scrollW: de.scrollWidth,
      clientW: de.clientWidth,
      scrollH: de.scrollHeight,
      clientH: de.clientHeight,
      gameLeft: game?.left ?? -1,
      gameTop: game?.top ?? -1,
      gameRight: game?.right ?? 0,
      gameBottom: game?.bottom ?? 0,
      gameWidth: game?.width ?? 0,
      gameHeight: game?.height ?? 0,
    };
  });
  expect(title1280.scrollW).toBeLessThanOrEqual(1280);
  expect(title1280.scrollH).toBeLessThanOrEqual(720);
  expect(title1280.scrollW).toBeLessThanOrEqual(title1280.clientW);
  expect(title1280.scrollH).toBeLessThanOrEqual(title1280.clientH);
  expect(title1280.gameLeft).toBeGreaterThanOrEqual(-1);
  expect(title1280.gameTop).toBeGreaterThanOrEqual(-1);
  expect(title1280.gameRight).toBeLessThanOrEqual(1281);
  expect(title1280.gameBottom).toBeLessThanOrEqual(721);
  expect(title1280.gameWidth).toBeGreaterThanOrEqual(1278);
  expect(title1280.gameHeight).toBeGreaterThanOrEqual(718);

  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '01_title_class_select_1280.png') });

  await page.locator('[data-testid="btn-start-journey"]').click();

  await expect
    .poll(
      async () => {
        const s = await readState<{ scene?: string; roomId?: string }>(page);
        return s ? `${s.scene}:${s.roomId}` : null;
      },
      { timeout: 20_000 },
    )
    .toBe('RoomScene:H01_BELLWETHER_HUB');

  monitors.assertClean();
});

test('2. H01 Hub Gameplay: Move/Jump, NPC Dialogue, Altar 4x4 Circuit & Room Transition (H01 -> L01)', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  const monitors = attachStrictMonitors(page);

  await page.goto('/');
  await expect
    .poll(async () => (await readState<{ scene?: string }>(page))?.scene, { timeout: 20_000 })
    .toBe('TitleClassSelectScene');

  await page.locator('[data-testid="btn-start-journey"]').click();
  await expect
    .poll(async () => (await readState<{ roomId?: string }>(page))?.roomId, { timeout: 20_000 })
    .toBe('H01_BELLWETHER_HUB');

  // Wait for initial WebGL shader warmup & physics settle
  await waitForSimTicks(page, 8);
  const initial = await readState<{ player: { x: number; y: number } }>(page);
  expect(initial).not.toBeNull();
  const startX = initial!.player.x;
  const startY = initial!.player.y;

  // Move right & assert real horizontal movement
  await page.keyboard.down('KeyD');
  try {
    await expect
      .poll(async () => (await readState<{ player: { x: number } }>(page))?.player.x ?? startX, {
        timeout: 10_000,
      })
      .toBeGreaterThan(startX + 30);
  } finally {
    await page.keyboard.up('KeyD');
  }
  await waitForSimTicks(page, 6);

  // Jump & assert player physically rises upward
  const preJumpY = (await readState<{ player: { y: number } }>(page))!.player.y;
  await page.keyboard.down('Space');
  try {
    await expect
      .poll(async () => (await readState<{ player: { y: number } }>(page))?.player.y ?? preJumpY, {
        timeout: 8000,
      })
      .toBeLessThan(preJumpY - 40);
  } finally {
    await page.keyboard.up('Space');
  }
  // Wait for player to land back near floor
  await expect
    .poll(async () => (await readState<{ player: { y: number } }>(page))?.player.y ?? 0, {
      timeout: 8000,
    })
    .toBeGreaterThan(startY - 12);

  // Walk to Marcus (x=600 in H01.json) and interact via E -> dialogue modal
  await walkToX(page, 624, 34);
  await expect
    .poll(async () => (await readState<{ interactablePrompt?: string | null }>(page))?.interactablePrompt, {
      timeout: 6000,
    })
    .not.toBeNull();
  await tapKey(page, 'KeyE');
  await expect
    .poll(async () => (await readState<{ activeModal?: string }>(page))?.activeModal, { timeout: 6000 })
    .toBe('dialogue');

  // Advance and close dialogue
  await page.waitForTimeout(180);
  await page.locator('[data-el="next-btn"]').click();
  await page.waitForTimeout(180);
  await tapKey(page, 'Escape');
  await expect
    .poll(async () => (await readState<{ activeModal?: string }>(page))?.activeModal, { timeout: 6000 })
    .toBe('none');

  // Walk to H01 Grounding Altar (x=780..852, center 816) and press E -> altar modal
  await waitForSimTicks(page, 14);
  await walkToX(page, 816, 30);
  await tapKey(page, 'KeyE');
  await expect
    .poll(async () => (await readState<{ activeModal?: string }>(page))?.activeModal, { timeout: 6000 })
    .toBe('altar');

  // Switch to 4x4 Circuit tab & verify 16 grid cells render
  await page.locator('[data-tab="circuit"]').click();
  await expect(page.locator('.ag-cell-coord')).toHaveCount(16);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '02_h01_altar_circuit_1280.png') });

  // Switch to 7-Faction Codex tab & verify faction entries render
  await page.locator('[data-tab="codex"]').click();
  await expect(page.locator('.ag-altar-body')).toContainText('회색 수도회');

  // Close altar with Escape
  await page.waitForTimeout(180);
  await tapKey(page, 'Escape');
  await expect
    .poll(async () => (await readState<{ activeModal?: string }>(page))?.activeModal, { timeout: 6000 })
    .toBe('none');

  // Walk east to east_gate (x=1440..1504) -> transition into L01_LOW_RING_GATE
  await waitForSimTicks(page, 14);
  await page.keyboard.down('KeyD');
  try {
    await expect
      .poll(
        async () => {
          const s = await readState<{ roomId?: string; player?: { x: number } }>(page);
          if (s?.roomId === 'H01_BELLWETHER_HUB' && (s.player?.x ?? 0) >= 1390) {
            await tapKey(page, 'KeyE');
          }
          return s?.roomId;
        },
        { timeout: 20_000 },
      )
      .toBe('L01_LOW_RING_GATE');
  } finally {
    await page.keyboard.up('KeyD');
  }

  // Verify localStorage save persisted cleanly
  const rawSave = await page.evaluate((k) => window.localStorage.getItem(k), SAVE_STORAGE_KEY);
  expect(rawSave).not.toBeNull();
  const parsedSave = JSON.parse(rawSave!) as { schemaVersion?: string; roomId?: string };
  expect(parsedSave.schemaVersion).toBe('4.0');
  expect(parsedSave.roomId).toBe('L01_LOW_RING_GATE');

  monitors.assertClean();
});

test('3. CombatLab Real Combat, Platform Reachability, Dodge, Parry, Veil-Break & 4 Tiers (/?scene=lab)', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  const monitors = attachStrictMonitors(page);

  await page.goto('/?scene=lab');

  await expect
    .poll(async () => (await readState<{ scene?: string }>(page))?.scene, { timeout: 20_000 })
    .toBe('CombatLab');

  // Switch across all 6 classes via Digit1..Digit6
  for (let i = 0; i < CLASS_IDS.length; i++) {
    await tapKey(page, `Digit${i + 1}`);
    await expect
      .poll(async () => (await readState<{ classId?: string }>(page))?.classId)
      .toBe(CLASS_IDS[i]);
  }
  // Use Wayfarer Knight (1) for balanced combat verification
  await tapKey(page, 'Digit1');
  await expect.poll(async () => (await readState<{ classId?: string }>(page))?.classId).toBe('wayfarer_knight');

  // Jump from just left of elevated platform 1 (left edge x=291, top=562) onto the platform (y < 570 proves 144px jump works!)
  await waitForSimTicks(page, 6);
  await walkToX(page, 230, 24, 15_000);
  await page.keyboard.down('KeyD');
  await page.keyboard.down('Space');
  try {
    await expect
      .poll(async () => (await readState<{ player: { y: number } }>(page))?.player.y ?? 999, {
        timeout: 8000,
      })
      .toBeLessThan(570);
  } finally {
    await page.keyboard.up('Space');
    await page.keyboard.up('KeyD');
  }
  await waitForSimTicks(page, 20);

  // Walk into melee & deflect range of dummy (enemy at x=900; stop near x=815)
  const landedX = await walkToX(page, 815, 28, 15_000);
  expect(Math.abs(landedX - 900)).toBeLessThan(125);

  // Dodge check: ShiftLeft triggers dodge and clears cleanly (no permanent stuck state)
  await tapKey(page, 'ShiftLeft');
  await waitForSimTicks(page, 26);
  const postDodge = await readState<{ player: { isDodging: boolean; x: number } }>(page);
  expect(postDodge!.player.isDodging).toBe(false);

  // Reposition in front of enemy facing right
  await walkToX(page, 815, 28, 12_000);
  await page.keyboard.down('KeyD');
  await waitForSimTicks(page, 3);
  await page.keyboard.up('KeyD');

  // Perform real combat: Deflect (L) -> Guard Counter (J) + Light/Heavy + Rite (Q) until HP drops & Veil shatters
  let veilBrokenSeen = false;
  for (let round = 0; round < 16; round++) {
    const snap = await readState<{
      player: { x: number; interference: number };
      enemy: { hp: number; maxHp: number; veilIntegrity: number; isVeilBroken: boolean; totalVeilBreaks: number };
    }>(page);
    if (snap && snap.enemy.isVeilBroken && snap.enemy.veilIntegrity === 0 && snap.enemy.hp < snap.enemy.maxHp) {
      veilBrokenSeen = true;
      break;
    }
    if (snap && Math.abs(snap.player.x - 900) > 110) {
      await walkToX(page, 820, 26, 8000);
      await page.keyboard.down('KeyD');
      await waitForSimTicks(page, 2);
      await page.keyboard.up('KeyD');
    }

    await tapKey(page, 'KeyL'); // Deflect (builds interference & veil dmg, opens GC window)
    await waitForSimTicks(page, 10);
    await tapKey(page, 'KeyJ'); // Guard Counter / Light
    await waitForSimTicks(page, 28);
    await tapKey(page, 'KeyK'); // Heavy
    await waitForSimTicks(page, 34);

    const mid = await readState<{ player: { interference: number } }>(page);
    if (mid && mid.player.interference >= 30) {
      await tapKey(page, 'KeyQ'); // Rite burst
      await waitForSimTicks(page, 18);
    }
  }

  const combatFinal = await readState<{
    enemy: { hp: number; maxHp: number; veilIntegrity: number; isVeilBroken: boolean; totalVeilBreaks: number };
  }>(page);
  expect(combatFinal!.enemy.hp).toBeLessThan(combatFinal!.enemy.maxHp);
  expect(veilBrokenSeen || combatFinal!.enemy.totalVeilBreaks >= 1).toBe(true);

  // Cycle Astrolabe 0 -> 1 -> 2 -> 3 via KeyM
  const seenTiers: number[] = [];
  const startTier = (await readState<{ astrolabeTier: number }>(page))!.astrolabeTier;
  seenTiers.push(startTier);
  for (let i = 0; i < 3; i++) {
    await tapKey(page, 'KeyM');
    seenTiers.push((await readState<{ astrolabeTier: number }>(page))!.astrolabeTier);
  }
  expect(seenTiers).toEqual([0, 1, 2, 3]);

  // Cycle SkyAlert grace -> gaze -> pruning via KeyN
  const seenStages: string[] = [];
  seenStages.push((await readState<{ skyAlert: { stage: string } }>(page))!.skyAlert.stage);
  for (let i = 0; i < 2; i++) {
    await tapKey(page, 'KeyN');
    seenStages.push((await readState<{ skyAlert: { stage: string } }>(page))!.skyAlert.stage);
  }
  expect(seenStages).toEqual(['grace', 'gaze', 'pruning']);

  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '03_combat_lab_veil_break.png') });
  monitors.assertClean();
});

test('4. Full Vertical Slice Progression (/?debug=1): Auriel Veil-Break -> Tier 2 -> L07 -> Tier 3 -> L08 Lift -> Save/Reload', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  const monitors = attachStrictMonitors(page);

  await page.goto('/?debug=1');
  await expect
    .poll(async () => (await readState<{ scene?: string }>(page))?.scene, { timeout: 20_000 })
    .toBe('TitleClassSelectScene');

  await page.locator('[data-testid="btn-start-journey"]').click();
  await expect
    .poll(async () => (await readState<{ roomId?: string }>(page))?.roomId, { timeout: 20_000 })
    .toBe('H01_BELLWETHER_HUB');

  // Grant all 3 VS relics via debug bridge
  const relics = await page.evaluate(() => {
    const win = window as unknown as {
      __AFTERGLOW_DEBUG__?: { grantAllVsRelics: () => readonly string[] };
    };
    return win.__AFTERGLOW_DEBUG__?.grantAllVsRelics() ?? [];
  });
  expect(relics.length).toBeGreaterThanOrEqual(3);

  // Warp to Auriel Boss Arena (B01_WARDEN_ARENA)
  const warpedB01 = await page.evaluate(() => {
    const win = window as unknown as {
      __AFTERGLOW_DEBUG__?: { warpToRoom: (roomId: string, doorId?: string) => boolean };
    };
    return win.__AFTERGLOW_DEBUG__?.warpToRoom('B01_WARDEN_ARENA', 'west_yard') ?? false;
  });
  expect(warpedB01).toBe(true);

  await expect
    .poll(async () => {
      const s = await readState<{
        roomId?: string;
        boss?: { isAlive: boolean; maxHp: number; veilIntegrity: number; veilBroken: boolean } | null;
      }>(page);
      return s?.roomId === 'B01_WARDEN_ARENA' && s.boss?.isAlive ? s.boss : null;
    })
    .toMatchObject({ isAlive: true, maxHp: 1100, veilIntegrity: 100 });

  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '04_boss_auriel_golden.png') });

  // Trigger Veil-Break -> verify boss.veilBroken === true AND diegetic Tier 2 auto-unlock!
  const broke = await page.evaluate(() => {
    const win = window as unknown as {
      __AFTERGLOW_DEBUG__?: { triggerBossVeilBreak: () => boolean };
    };
    return win.__AFTERGLOW_DEBUG__?.triggerBossVeilBreak() ?? false;
  });
  expect(broke).toBe(true);

  await expect
    .poll(async () => {
      const s = await readState<{
        boss?: { veilBroken: boolean } | null;
        story?: { maxUnlockedTier: number };
      }>(page);
      return s ? { veilBroken: s.boss?.veilBroken, maxTier: s.story?.maxUnlockedTier } : null;
    })
    .toMatchObject({ veilBroken: true, maxTier: 2 });

  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '05_boss_auriel_veil_broken_tier2.png') });

  // Defeat Auriel
  const defeated = await page.evaluate(() => {
    const win = window as unknown as {
      __AFTERGLOW_DEBUG__?: { defeatBoss: () => boolean };
    };
    return win.__AFTERGLOW_DEBUG__?.defeatBoss() ?? false;
  });
  expect(defeated).toBe(true);

  await expect
    .poll(async () => (await readState<{ story?: { flags?: { flag_auriel_defeated?: boolean } } }>(page))?.story?.flags?.flag_auriel_defeated)
    .toBe(true);

  // Warp to L07_RELAY_CONTROL and interact with l07_console (x=676..764, center 720)
  const warpedL07 = await page.evaluate(() => {
    const win = window as unknown as {
      __AFTERGLOW_DEBUG__?: { warpToRoom: (roomId: string, doorId?: string) => boolean };
    };
    return win.__AFTERGLOW_DEBUG__?.warpToRoom('L07_RELAY_CONTROL', 'west_arena') ?? false;
  });
  expect(warpedL07).toBe(true);
  await expect.poll(async () => (await readState<{ roomId?: string }>(page))?.roomId).toBe('L07_RELAY_CONTROL');

  await walkToX(page, 720, 26);
  await tapKey(page, 'KeyE');
  await expect
    .poll(async () => (await readState<{ activeModal?: string }>(page))?.activeModal, { timeout: 6000 })
    .toBe('dialogue');

  // Advance prompt lines until Restore choice card appears
  const restoreCard = page.locator('.ag-choice-card.is-restore');
  for (let i = 0; i < 6; i++) {
    if (await restoreCard.isVisible()) break;
    await page.waitForTimeout(150);
    await page.locator('[data-el="next-btn"]').click();
  }
  await expect(restoreCard).toBeVisible({ timeout: 5000 });
  await restoreCard.click();

  // Verify Tier 3 unlock, restore choice, lift flag unlocked, and SkyAlert escalated beyond grace
  await expect
    .poll(async () => {
      const s = await readState<{
        story?: {
          maxUnlockedTier: number;
          l07Choice: string;
          flags: { flag_z1_lift_unlocked: boolean };
        };
        skyAlert?: { stage: string };
      }>(page);
      return s
        ? {
            maxTier: s.story?.maxUnlockedTier,
            choice: s.story?.l07Choice,
            liftFlag: s.story?.flags.flag_z1_lift_unlocked,
            notGrace: s.skyAlert?.stage !== 'grace',
          }
        : null;
    })
    .toEqual({ maxTier: 3, choice: 'restore', liftFlag: true, notGrace: true });

  // Advance result dialogue to trigger Victory Banner
  for (let i = 0; i < 5; i++) {
    const s = await readState<{ activeModal?: string }>(page);
    if (s?.activeModal === 'victory') break;
    await page.waitForTimeout(160);
    const nextBtn = page.locator('[data-el="next-btn"]');
    if (await nextBtn.isVisible()) {
      await nextBtn.click();
    } else {
      await page.keyboard.press('Escape');
    }
  }
  await expect
    .poll(async () => (await readState<{ activeModal?: string }>(page))?.activeModal, { timeout: 5000 })
    .toBe('victory');

  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '06_l07_tier3_victory.png') });

  // Dismiss Victory Banner
  await page.locator('[data-el="victory-btn"]').click();
  await expect
    .poll(async () => (await readState<{ activeModal?: string }>(page))?.activeModal, { timeout: 5000 })
    .toBe('none');

  // Warp to L08_SHORTCUT_LIFT (top_control) and ride 2-stop vertical lift down 1920px shaft!
  const warpedL08 = await page.evaluate(() => {
    const win = window as unknown as {
      __AFTERGLOW_DEBUG__?: { warpToRoom: (roomId: string, doorId?: string) => boolean };
    };
    return win.__AFTERGLOW_DEBUG__?.warpToRoom('L08_SHORTCUT_LIFT', 'top_control') ?? false;
  });
  expect(warpedL08).toBe(true);

  await expect
    .poll(async () => {
      const s = await readState<{ roomId?: string; lift?: { currentStop: string } | null }>(page);
      return s?.roomId === 'L08_SHORTCUT_LIFT' ? s.lift?.currentStop : null;
    })
    .toBe('top');

  const topY = (await readState<{ player: { y: number } }>(page))!.player.y;
  expect(topY).toBeLessThan(400);

  // Walk right onto the lift cage center (x=640)
  await walkToX(page, 640, 32, 15_000);
  await expect
    .poll(async () => (await readState<{ lift?: { playerOnCage: boolean } | null }>(page))?.lift?.playerOnCage, {
      timeout: 8000,
    })
    .toBe(true);

  // Descend top -> mid (L04, y ~ 1020) and verify rider stays seated on cage (no tunnel-through!)
  await tapKey(page, 'KeyS');
  await expect
    .poll(
      async () => {
        const s = await readState<{
          player: { y: number };
          lift?: { currentStop: string; isMoving: boolean; playerOnCage: boolean } | null;
        }>(page);
        return s?.lift && !s.lift.isMoving
          ? `${s.lift.currentStop}:seated=${s.lift.playerOnCage}:yInMid=${s.player.y > 900 && s.player.y < 1150}`
          : 'moving';
      },
      { timeout: 25_000 },
    )
    .toBe('mid:seated=true:yInMid=true');

  // Descend mid -> bottom (H01, y ~ 1724)
  await waitForSimTicks(page, 10);
  await tapKey(page, 'KeyS');
  await expect
    .poll(
      async () => {
        const s = await readState<{
          player: { y: number };
          lift?: { currentStop: string; isMoving: boolean; playerOnCage: boolean } | null;
        }>(page);
        return s?.lift && !s.lift.isMoving
          ? `${s.lift.currentStop}:seated=${s.lift.playerOnCage}:yInBot=${s.player.y > 1600}`
          : 'moving';
      },
      { timeout: 25_000 },
    )
    .toBe('bottom:seated=true:yInBot=true');

  const bottomY = (await readState<{ player: { y: number } }>(page))!.player.y;
  expect(bottomY).toBeGreaterThan(topY + 1200);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '07_l08_vertical_lift.png') });

  // Reload '/' (normal mode) -> verify Title shows hasSave === true -> Continue restores Tier 3 & L07 choice!
  await page.goto('/');
  await expect
    .poll(async () => {
      const s = await readState<{ scene?: string; hasSave?: boolean }>(page);
      return s?.scene === 'TitleClassSelectScene' ? s.hasSave : null;
    })
    .toBe(true);

  await page.locator('[data-testid="btn-continue-journey"]').click();
  await expect
    .poll(
      async () => {
        const s = await readState<{
          scene?: string;
          story?: { maxUnlockedTier: number; l07Choice: string };
        }>(page);
        return s?.scene === 'RoomScene'
          ? { maxTier: s.story?.maxUnlockedTier, choice: s.story?.l07Choice }
          : null;
      },
      { timeout: 20_000 },
    )
    .toEqual({ maxTier: 3, choice: 'restore' });

  monitors.assertClean();
});

test('5. 1920x1080 Responsive Layout & Zero Overflow Check', async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1920, height: 1080 });
  const monitors = attachStrictMonitors(page);

  await page.goto('/');
  await expect
    .poll(async () => (await readState<{ scene?: string }>(page))?.scene, { timeout: 20_000 })
    .toBe('TitleClassSelectScene');

  const titleMetrics = await page.evaluate(() => {
    const de = document.documentElement;
    const game = document.getElementById('game')?.getBoundingClientRect();
    return {
      scrollW: de.scrollWidth,
      clientW: de.clientWidth,
      scrollH: de.scrollHeight,
      clientH: de.clientHeight,
      gameRight: game?.right ?? 0,
      gameBottom: game?.bottom ?? 0,
      gameWidth: game?.width ?? 0,
      gameHeight: game?.height ?? 0,
    };
  });
  expect(titleMetrics.scrollW).toBeLessThanOrEqual(titleMetrics.clientW);
  expect(titleMetrics.scrollH).toBeLessThanOrEqual(titleMetrics.clientH);
  expect(titleMetrics.gameWidth).toBeGreaterThanOrEqual(1916);
  expect(titleMetrics.gameHeight).toBeGreaterThanOrEqual(1076);
  expect(titleMetrics.gameRight).toBeLessThanOrEqual(1921);
  expect(titleMetrics.gameBottom).toBeLessThanOrEqual(1081);

  await page.locator('[data-testid="btn-start-journey"]').click();
  await expect
    .poll(async () => (await readState<{ roomId?: string }>(page))?.roomId, { timeout: 20_000 })
    .toBe('H01_BELLWETHER_HUB');

  await page.waitForTimeout(300);

  const hubMetrics = await page.evaluate(() => {
    const de = document.documentElement;
    const game = document.getElementById('game')?.getBoundingClientRect();
    return {
      scrollW: de.scrollWidth,
      clientW: de.clientWidth,
      scrollH: de.scrollHeight,
      clientH: de.clientHeight,
      gameWidth: game?.width ?? 0,
      gameHeight: game?.height ?? 0,
      gameRight: game?.right ?? 0,
      gameBottom: game?.bottom ?? 0,
    };
  });
  expect(hubMetrics.scrollW).toBeLessThanOrEqual(hubMetrics.clientW);
  expect(hubMetrics.scrollH).toBeLessThanOrEqual(hubMetrics.clientH);
  expect(hubMetrics.gameWidth).toBeGreaterThanOrEqual(1916);
  expect(hubMetrics.gameHeight).toBeGreaterThanOrEqual(1076);
  expect(hubMetrics.gameRight).toBeLessThanOrEqual(1921);
  expect(hubMetrics.gameBottom).toBeLessThanOrEqual(1081);

  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '08_hub_1920x1080.png') });
  monitors.assertClean();
});
