import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const SCREENSHOT_DIR = path.resolve(process.cwd(), 'reports', 'screenshots');
const SAVE_STORAGE_KEY = 'afterglow_v4_save_slot_1';
const BINDINGS_STORAGE_KEY = 'afterglow_v4_input_bindings_v1';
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
  externalRequests: string[];
  assertClean: () => void;
}

function attachStrictMonitors(page: Page): StrictMonitors {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const httpFailures: string[] = [];
  const externalRequests: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });

  page.on('pageerror', (err) => {
    pageErrors.push(String(err));
  });

  page.on('request', (req) => {
    const url = req.url();
    if (
      !url.startsWith('http://127.0.0.1:4174') &&
      !url.startsWith('http://localhost:4174') &&
      !url.startsWith('data:') &&
      !url.startsWith('blob:')
    ) {
      externalRequests.push(url);
    }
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
    externalRequests,
    assertClean: () => {
      expect(externalRequests, `Unexpected external network requests: ${externalRequests.join('; ')}`).toEqual([]);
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

async function readAudio<T = {
  currentBgm: string | null;
  bgmTransitions: Array<{ track: string; timestampMs: number }>;
  lastSfx: string | null;
  sfxCount: number;
  sfxHistory: string[];
  muted: boolean;
  contextState: string;
}>(page: Page): Promise<T | null> {
  return page.evaluate(() => {
    const win = window as unknown as { __AFTERGLOW_AUDIO__?: unknown };
    return (win.__AFTERGLOW_AUDIO__ ?? null) as T | null;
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
    await page.evaluate(
      () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
    );
  }
}

async function waitForSimTicks(page: Page, deltaTicks: number, maxMs = 10_000): Promise<number> {
  const initial = (await readState<{ simulationTick?: number }>(page))?.simulationTick ?? 0;
  const target = initial + deltaTicks;
  const start = Date.now();
  while (Date.now() - start < maxMs) {
    const cur = (await readState<{ simulationTick?: number }>(page))?.simulationTick ?? 0;
    if (cur >= target) return cur;
    await page.waitForTimeout(35);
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
        if (Math.abs(diff) < 65) {
          // Pulse-step near target so velocity never overshoots narrow tolerances
          if (heldKey) {
            await page.keyboard.up(heldKey);
            heldKey = null;
          }
          await page.keyboard.down(desiredKey);
          await page.waitForTimeout(30);
          await page.keyboard.up(desiredKey);
          await page.waitForTimeout(30);
          continue;
        }
        if (heldKey !== desiredKey) {
          if (heldKey) await page.keyboard.up(heldKey);
          await page.keyboard.down(desiredKey);
          heldKey = desiredKey;
        }
      }
      await page.waitForTimeout(35);
    }
  } finally {
    if (heldKey) {
      await page.keyboard.up(heldKey);
    }
  }

  const finalState = await readState<{ player?: { x: number } }>(page);
  return finalState?.player?.x ?? Number.NaN;
}

async function faceDummyRight(page: Page, targetX = 842): Promise<void> {
  await walkToX(page, targetX, 26, 12_000);
  await page.keyboard.down('KeyD');
  await waitForSimTicks(page, 2);
  await page.keyboard.up('KeyD');
}

async function assertViewportAndImagesClean(
  page: Page,
  expectedWidth: number,
  expectedHeight: number,
  options: { checkModalBounds?: boolean } = {},
): Promise<void> {
  await page.evaluate(async () => {
    const imgs = Array.from(document.querySelectorAll('img')).filter((img) => {
      const style = window.getComputedStyle(img);
      return style.display !== 'none' && style.visibility !== 'hidden';
    });
    await Promise.all(
      imgs.map(
        (img) =>
          new Promise<void>((resolve) => {
            if (img.complete) {
              resolve();
              return;
            }
            const timer = window.setTimeout(resolve, 4000);
            const done = (): void => {
              window.clearTimeout(timer);
              resolve();
            };
            img.addEventListener('load', done, { once: true });
            img.addEventListener('error', done, { once: true });
          }),
      ),
    );
  });

  const metrics = await page.evaluate((checkModalBounds) => {
    const de = document.documentElement;
    const game = document.getElementById('game')?.getBoundingClientRect();
    const brokenImages: string[] = [];
    for (const img of Array.from(document.querySelectorAll('img'))) {
      const style = window.getComputedStyle(img);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      if (!img.complete || img.naturalWidth <= 0) {
        brokenImages.push(img.getAttribute('src') ?? img.alt ?? 'unknown-img');
      }
    }

    const modalBoundsFailures: string[] = [];
    if (checkModalBounds) {
      for (const el of Array.from(
        document.querySelectorAll('.ag-modal-backdrop.is-open .ag-modal-shell, .ag-dialogue-layer.is-open .ag-dialogue-box'),
      )) {
        const r = el.getBoundingClientRect();
        if (r.left < -2 || r.top < -2 || r.right > window.innerWidth + 2 || r.bottom > window.innerHeight + 2) {
          modalBoundsFailures.push(
            `modal(${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)}) > viewport(${window.innerWidth}x${window.innerHeight})`,
          );
        }
      }
    }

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
      brokenImages,
      modalBoundsFailures,
    };
  }, Boolean(options.checkModalBounds));

  expect(metrics.scrollW).toBeLessThanOrEqual(expectedWidth);
  expect(metrics.scrollH).toBeLessThanOrEqual(expectedHeight);
  expect(metrics.scrollW).toBeLessThanOrEqual(metrics.clientW);
  expect(metrics.scrollH).toBeLessThanOrEqual(metrics.clientH);
  expect(metrics.gameLeft).toBeGreaterThanOrEqual(-1);
  expect(metrics.gameTop).toBeGreaterThanOrEqual(-1);
  expect(metrics.gameRight).toBeLessThanOrEqual(expectedWidth + 1);
  expect(metrics.gameBottom).toBeLessThanOrEqual(expectedHeight + 1);
  expect(metrics.gameWidth).toBeGreaterThanOrEqual(expectedWidth - 4);
  expect(metrics.gameHeight).toBeGreaterThanOrEqual(expectedHeight - 4);
  expect(metrics.brokenImages, `Broken images detected: ${metrics.brokenImages.join(', ')}`).toEqual([]);
  expect(
    metrics.modalBoundsFailures,
    `Modal clipping detected: ${metrics.modalBoundsFailures.join('; ')}`,
  ).toEqual([]);
}

async function assertBundledFontsLoaded(page: Page): Promise<void> {
  const fontStatus = await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([
      document.fonts.load('400 16px AfterglowSerif'),
      document.fonts.load('700 16px AfterglowSerif'),
      document.fonts.load('400 16px AfterglowSans'),
      document.fonts.load('600 16px AfterglowSans'),
    ]);
    const loadedFamilies = new Set<string>();
    for (const face of document.fonts) {
      if (face.status === 'loaded') {
        loadedFamilies.add(face.family.replace(/['"]/g, ''));
      }
    }
    return [...loadedFamilies];
  });
  expect(fontStatus).toContain('AfterglowSerif');
  expect(fontStatus).toContain('AfterglowSans');
}

async function assertEquipmentModalCardsClean(page: Page): Promise<void> {
  const result = await page.evaluate(() => {
    const cardOverflows: string[] = [];
    const badgeOverflows: string[] = [];
    const iconStatus: Record<string, number> = {};

    const cards = Array.from(
      document.querySelectorAll<HTMLElement>('.ag-modal-backdrop.is-open .ag-equip-card'),
    );
    for (const card of cards) {
      const cardRect = card.getBoundingClientRect();
      const label =
        card.querySelector('.ag-equip-name')?.textContent?.trim() ?? card.textContent?.trim().slice(0, 24) ?? 'card';
      if (card.scrollWidth > card.clientWidth + 1) {
        cardOverflows.push(`${label}: scrollWidth(${card.scrollWidth}) > clientWidth(${card.clientWidth}) + 1`);
      }
      const badge = card.querySelector<HTMLElement>('.ag-equip-badge');
      if (badge) {
        const badgeRect = badge.getBoundingClientRect();
        if (badgeRect.right > cardRect.right + 1) {
          badgeOverflows.push(
            `${label}: badgeRect.right(${badgeRect.right.toFixed(1)}) > cardRect.right(${cardRect.right.toFixed(1)}) + 1`,
          );
        }
      }
    }

    const requiredIcons = [
      'cistern_flail.png',
      'cloister_twinblade.png',
      'meridian_greataxe.png',
      'seraphic_estoc.png',
      'rite_bell_pulse.png',
    ];
    const imgs = Array.from(
      document.querySelectorAll<HTMLImageElement>('.ag-modal-backdrop.is-open img'),
    );
    for (const file of requiredIcons) {
      const found = imgs.find((img) => img.src.includes(file));
      iconStatus[file] = found && found.complete ? found.naturalWidth : 0;
    }

    return {
      cardCount: cards.length,
      cardOverflows,
      badgeOverflows,
      iconStatus,
    };
  });

  expect(result.cardCount).toBeGreaterThanOrEqual(10);
  expect(result.cardOverflows, `Equipment card horizontal overflow: ${result.cardOverflows.join('; ')}`).toEqual([]);
  expect(result.badgeOverflows, `Equipment badge clipping: ${result.badgeOverflows.join('; ')}`).toEqual([]);
  for (const file of [
    'cistern_flail.png',
    'cloister_twinblade.png',
    'meridian_greataxe.png',
    'seraphic_estoc.png',
    'rite_bell_pulse.png',
  ]) {
    expect(result.iconStatus[file], `Equipment/Rite icon ${file} must load with naturalWidth > 0`).toBeGreaterThan(0);
  }
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(() => {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
});

test('1. Bundled Fonts, Zero External Network, Real Sprites/UI & Responsive Layouts (1280x720 & 1920x1080)', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  const monitors = attachStrictMonitors(page);

  await page.goto('/');
  await expect
    .poll(async () => (await readState<{ scene?: string }>(page))?.scene, { timeout: 20_000 })
    .toBe('TitleClassSelectScene');

  await assertBundledFontsLoaded(page);

  // Zero Tier-0 sci-fi spoilers
  const titleText = await page.title();
  const visibleBodyText = await page.evaluate(() => document.body.innerText);
  const combinedText = `${titleText}\n${visibleBodyText}`;
  for (const forbidden of ['ORBITAL CHOIR', 'VIGIL', 'CCTV', 'CANTICLE', 'WARDEN-04']) {
    expect(combinedText.toUpperCase()).not.toContain(forbidden.toUpperCase());
  }

  // Cycle all 6 starting classes
  for (let i = 0; i < CLASS_IDS.length; i++) {
    await page.keyboard.press(`Digit${i + 1}`);
    await expect
      .poll(async () => (await readState<{ selectedClassId?: string }>(page))?.selectedClassId)
      .toBe(CLASS_IDS[i]);
  }
  await page.locator('[data-testid="class-card-wayfarer_knight"]').click();
  await expect
    .poll(async () => (await readState<{ selectedClassId?: string }>(page))?.selectedClassId)
    .toBe('wayfarer_knight');

  await assertViewportAndImagesClean(page, 1280, 720);
  expect((await readState<{ touchUiVisible?: boolean }>(page))?.touchUiVisible).toBe(false);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '01_title_class_select_1280.png') });

  // Open Settings / Keybind modal on Title & inspect layout
  await page.locator('[data-testid="btn-title-settings"]').click();
  await expect(page.locator('.ag-modal-backdrop.is-open')).toBeVisible();
  await assertViewportAndImagesClean(page, 1280, 720, { checkModalBounds: true });
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '02_settings_keybind_1280.png') });
  await page.locator('.ag-modal-backdrop.is-open [data-el="close-btn"]').click();
  await expect(page.locator('.ag-modal-backdrop.is-open')).toHaveCount(0);

  // Start journey into H01 Hub (1280x720)
  await page.locator('[data-testid="btn-start-journey"]').click();
  await expect
    .poll(async () => (await readState<{ scene?: string; roomId?: string }>(page))?.roomId, {
      timeout: 20_000,
    })
    .toBe('H01_BELLWETHER_HUB');
  await waitForSimTicks(page, 10);
  await assertViewportAndImagesClean(page, 1280, 720);
  expect((await readState<{ touchUiVisible?: boolean }>(page))?.touchUiVisible).toBe(false);
  await expect(page.locator('[data-testid="touch-controls"].is-visible')).toHaveCount(0);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '03_h01_hub_1280.png') });

  // Open Equipment Modal (Tab) & verify icons/layout + zero card/badge clipping
  await tapKey(page, 'Tab');
  await expect
    .poll(async () => (await readState<{ activeModal?: string }>(page))?.activeModal, { timeout: 6000 })
    .toBe('equipment');
  await assertViewportAndImagesClean(page, 1280, 720, { checkModalBounds: true });
  await assertEquipmentModalCardsClean(page);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '06_equipment_modal_1280.png') });
  await tapKey(page, 'Escape');
  await expect
    .poll(async () => (await readState<{ activeModal?: string }>(page))?.activeModal, { timeout: 6000 })
    .toBe('none');

  // Open World Map Modal (KeyM) & verify backdrop + node layout
  await waitForSimTicks(page, 14);
  await tapKey(page, 'KeyM');
  await expect
    .poll(async () => (await readState<{ activeModal?: string }>(page))?.activeModal, { timeout: 6000 })
    .toBe('world_map');
  await assertViewportAndImagesClean(page, 1280, 720, { checkModalBounds: true });
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '07_world_map_modal_1280.png') });
  await tapKey(page, 'Escape');
  await expect
    .poll(async () => (await readState<{ activeModal?: string }>(page))?.activeModal, { timeout: 6000 })
    .toBe('none');

  // Verify 1920x1080 responsive layout on Hub, EquipmentModal, WorldMap & Title
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.waitForTimeout(250);
  await assertViewportAndImagesClean(page, 1920, 1080);
  expect((await readState<{ touchUiVisible?: boolean }>(page))?.touchUiVisible).toBe(false);
  await expect(page.locator('[data-testid="touch-controls"].is-visible')).toHaveCount(0);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '16_hub_1920x1080.png') });

  await tapKey(page, 'Tab');
  await expect
    .poll(async () => (await readState<{ activeModal?: string }>(page))?.activeModal, { timeout: 6000 })
    .toBe('equipment');
  await assertViewportAndImagesClean(page, 1920, 1080, { checkModalBounds: true });
  await assertEquipmentModalCardsClean(page);
  await tapKey(page, 'Escape');
  await expect
    .poll(async () => (await readState<{ activeModal?: string }>(page))?.activeModal, { timeout: 6000 })
    .toBe('none');
  await waitForSimTicks(page, 14);

  await tapKey(page, 'KeyM');
  await expect
    .poll(async () => (await readState<{ activeModal?: string }>(page))?.activeModal, { timeout: 6000 })
    .toBe('world_map');
  await assertViewportAndImagesClean(page, 1920, 1080, { checkModalBounds: true });
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '17_world_map_1920x1080.png') });
  await tapKey(page, 'Escape');

  await page.goto('/');
  await expect
    .poll(async () => (await readState<{ scene?: string }>(page))?.scene, { timeout: 20_000 })
    .toBe('TitleClassSelectScene');
  await page.waitForTimeout(200);
  await assertViewportAndImagesClean(page, 1920, 1080);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '15_title_1920x1080.png') });

  monitors.assertClean();
});

test('2. Universal PC Controls, Legacy J/K/L/G Removal, 3-Hit Combo, Charged Heavy, Plunge, Mouse2 Parry/Guard & 1-Use Riposte (/?scene=lab)', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  const monitors = attachStrictMonitors(page);

  await page.goto('/?scene=lab');
  await expect
    .poll(async () => (await readState<{ scene?: string }>(page))?.scene, { timeout: 20_000 })
    .toBe('CombatLab');

  await assertBundledFontsLoaded(page);

  // Switch across all 6 classes via Digit1..6, then choose wayfarer_knight
  for (let i = 0; i < CLASS_IDS.length; i++) {
    await tapKey(page, `Digit${i + 1}`);
    await expect
      .poll(async () => (await readState<{ classId?: string }>(page))?.classId)
      .toBe(CLASS_IDS[i]);
  }
  await tapKey(page, 'Digit1');
  await expect.poll(async () => (await readState<{ classId?: string }>(page))?.classId).toBe('wayfarer_knight');

  // Platform reachability test (WASD + Space)
  await waitForSimTicks(page, 6);
  await walkToX(page, 230, 24, 15_000);
  await page.keyboard.down('KeyD');
  await page.keyboard.down('Space');
  try {
    await expect
      .poll(async () => (await readState<{ player: { y: number } }>(page))?.player.y ?? 999, { timeout: 8000 })
      .toBeLessThan(570);
  } finally {
    await page.keyboard.up('Space');
    await page.keyboard.up('KeyD');
  }
  await waitForSimTicks(page, 20);

  // Stand outside dummy's 145px swing range (x=660) to verify legacy J/K/L/G, Dodge, and Mouse2 Parry/Guard without taking hits
  await faceDummyRight(page, 660);

  const preLegacy = await readState<{
    enemy: { hp: number; veilIntegrity: number };
    player: { isDeflecting: boolean };
  }>(page);
  for (const legacyKey of ['KeyJ', 'KeyK', 'KeyL', 'KeyG']) {
    await tapKey(page, legacyKey);
    await waitForSimTicks(page, 4);
  }
  const postLegacy = await readState<{
    enemy: { hp: number; veilIntegrity: number };
    player: { isDeflecting: boolean };
  }>(page);
  expect(postLegacy!.enemy.hp).toBe(preLegacy!.enemy.hp);
  expect(postLegacy!.enemy.veilIntegrity).toBe(preLegacy!.enemy.veilIntegrity);
  expect(postLegacy!.player.isDeflecting).toBe(false);

  // Dodge check (ShiftLeft)
  await tapKey(page, 'ShiftLeft');
  await waitForSimTicks(page, 28);
  expect((await readState<{ player: { isDodging: boolean } }>(page))!.player.isDodging).toBe(false);

  // Dodge moves +165px right into Auriel's swing range; step back to x=660 before Mouse2 Parry -> Hold Guard
  await faceDummyRight(page, 660);

  // Verify contextmenu is prevented on #game canvas & Mouse2 Parry -> Hold Guard
  const ctxPrevented = await page.evaluate(() => {
    const el = document.querySelector('#game canvas') ?? document.getElementById('game');
    if (!el) return false;
    const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 });
    return !el.dispatchEvent(ev);
  });
  expect(ctxPrevented).toBe(true);

  await page.mouse.move(640, 360);
  await page.mouse.down({ button: 'right' });
  await expect
    .poll(
      async () => {
        const s = await readState<{ lastAction?: string; player: { isDeflecting: boolean } }>(page);
        return Boolean(s && (s.player.isDeflecting || s.lastAction === 'deflect_stance'));
      },
      { intervals: [20, 35], timeout: 3000 },
    )
    .toBe(true);
  await waitForSimTicks(page, 12);
  await expect
    .poll(async () => (await readState<{ player: { isGuarding: boolean } }>(page))?.player.isGuarding, {
      intervals: [25, 40],
      timeout: 3000,
    })
    .toBe(true);
  await page.mouse.up({ button: 'right' });
  await waitForSimTicks(page, 4);

  // Sub-frame fast Mouse0 tap responsiveness: zero-delay click & same-frame mousedown+mouseup must not drop light_attack
  // Wait 30 ticks at spawn (x=240) so walking to x=845 (~115 ticks) arrives cleanly after dummy's tick-120 swing
  await tapKey(page, 'Backspace');
  await waitForSimTicks(page, 30);
  await faceDummyRight(page, 845);
  await page.mouse.click(640, 360);
  await expect
    .poll(
      async () => (await readState<{ comboStep: number; lastAttackKind: string }>(page)),
      { intervals: [20, 35], timeout: 2000 },
    )
    .toMatchObject({ comboStep: 1, lastAttackKind: 'light' });

  // Let comboStep expire back to 0 without leaving x=845, then test zero-delay same-frame mousedown+mouseup
  await expect
    .poll(async () => (await readState<{ comboStep: number }>(page))?.comboStep, { timeout: 3000 })
    .toBe(0);
  await faceDummyRight(page, 845);
  await page.evaluate(() => {
    window.dispatchEvent(
      new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, clientX: 640, clientY: 360 }),
    );
    window.dispatchEvent(
      new MouseEvent('mouseup', { bubbles: true, cancelable: true, button: 0, clientX: 640, clientY: 360 }),
    );
  });
  await expect
    .poll(async () => (await readState<{ comboStep: number; lastAttackKind: string }>(page)), {
      intervals: [20, 35],
      timeout: 2000,
    })
    .toMatchObject({ comboStep: 1, lastAttackKind: 'light' });

  await tapKey(page, 'Backspace');
  await waitForSimTicks(page, 4);

  // 3-hit Light Combo using Mouse0 tap + KeyF (arrives right after dummy tick-120 swing; shifts phase on retry)
  let comboCompleted = false;
  for (let attempt = 0; attempt < 4 && !comboCompleted; attempt++) {
    const preSnap = await readState<{ player: { hp: number; healCharges: number } }>(page);
    if (preSnap && preSnap.player.hp <= 60 && preSnap.player.healCharges > 0) {
      await tapKey(page, 'KeyR');
      await waitForSimTicks(page, 6);
    }
    await faceDummyRight(page, 845);
    await page.mouse.click(640, 360);
    try {
      await expect
        .poll(async () => (await readState<{ comboStep: number; lastAttackKind: string }>(page)), {
          intervals: [20, 35],
          timeout: 1800,
        })
        .toMatchObject({ comboStep: 1, lastAttackKind: 'light' });

      await waitForSimTicks(page, 24);
      await tapKey(page, 'KeyF');
      await expect
        .poll(async () => (await readState<{ comboStep: number }>(page))?.comboStep, {
          intervals: [20, 35],
          timeout: 1800,
        })
        .toBe(2);

      await waitForSimTicks(page, 24);
      await tapKey(page, 'KeyF');
      await expect
        .poll(async () => (await readState<{ comboStep: number; lastAction: string }>(page)), {
          intervals: [20, 35],
          timeout: 1800,
        })
        .toMatchObject({ comboStep: 0, lastAction: 'attack:light3' });
      comboCompleted = true;
    } catch {
      await waitForSimTicks(page, 48);
    }
  }
  expect(comboCompleted).toBe(true);
  await waitForSimTicks(page, 30);

  // Helper to execute a charged heavy (KeyC or Mouse0) reliably without phase-locking to dummy's 140-tick swing
  const performHeavyAndVerifyDamage = async (mode: 'keyC' | 'lmb', minExpectedHpDropFrom: number): Promise<void> => {
    let landed = false;
    for (let attempt = 0; attempt < 5 && !landed; attempt++) {
      const snap = (await readState<{ player: { hp: number; healCharges: number } }>(page))!;
      if (snap.player.hp <= 65 && snap.player.healCharges > 0) {
        await tapKey(page, 'KeyR');
        await waitForSimTicks(page, 6);
      }
      await faceDummyRight(page, 845);

      if (mode === 'keyC') {
        await page.keyboard.down('KeyC');
        await waitForSimTicks(page, 18);
        await page.keyboard.up('KeyC');
      } else {
        await page.mouse.down({ button: 'left' });
        await waitForSimTicks(page, 18);
        await page.mouse.up({ button: 'left' });
      }
      await waitForSimTicks(page, 34);

      const post = (await readState<{ lastAttackKind: string; enemy: { hp: number } }>(page))!;
      if (post.lastAttackKind === 'heavy' && post.enemy.hp < minExpectedHpDropFrom) {
        landed = true;
      } else {
        // Shift phase by 23 ticks (so full loop period avoids locking onto dummy's 140-tick cycle)
        await waitForSimTicks(page, 23);
      }
    }
    expect(landed).toBe(true);
  };

  // Charged Heavy Attack via KeyC hold AND Mouse0 hold
  await tapKey(page, 'Backspace');
  await waitForSimTicks(page, 30);
  const hpBeforeKeyCHeavy = (await readState<{ enemy: { hp: number } }>(page))!.enemy.hp;
  await performHeavyAndVerifyDamage('keyC', hpBeforeKeyCHeavy);
  const afterKeyCHeavy = await readState<{ lastAttackKind: string; enemy: { hp: number } }>(page);
  expect(afterKeyCHeavy!.lastAttackKind).toBe('heavy');
  expect(afterKeyCHeavy!.enemy.hp).toBeLessThan(hpBeforeKeyCHeavy);

  // Reset lab cleanly before Mouse0 hold-to-charge so dummy cycle is fresh (arrives at x=845 right after tick 120)
  await tapKey(page, 'Backspace');
  await waitForSimTicks(page, 30);
  await performHeavyAndVerifyDamage('lmb', 1100);
  const afterLmbHeavy = await readState<{ lastAttackKind: string; enemy: { hp: number } }>(page);
  expect(afterLmbHeavy!.lastAttackKind).toBe('heavy');
  expect(afterLmbHeavy!.enemy.hp).toBeLessThan(1100);

  // Reset lab cleanly for fresh HP before Plunge -> Rite -> Veil-Break -> 1-Use Riposte
  await tapKey(page, 'Backspace');
  await waitForSimTicks(page, 8);

  // Airborne Plunge Attack: jump at x=845 -> hold S + press F
  await faceDummyRight(page, 845);
  await page.keyboard.down('Space');
  await expect
    .poll(async () => (await readState<{ player: { y: number } }>(page))?.player.y ?? 999, { timeout: 5000 })
    .toBeLessThan(585);
  await page.keyboard.up('Space');
  await page.keyboard.down('KeyS');
  await tapKey(page, 'KeyF');
  await page.keyboard.up('KeyS');
  await expect
    .poll(async () => (await readState<{ lastAttackKind: string }>(page))?.lastAttackKind, { timeout: 5000 })
    .toBe('plunge');
  await waitForSimTicks(page, 26);

  // Rite cast (KeyQ) & Charged Heavy (KeyC) -> Veil-Break -> 1-Use Riposte consumption
  for (let round = 0; round < 10; round++) {
    const snap = await readState<{
      player: { x: number; hp: number; healCharges: number; interference: number };
      enemy: { isStaggered: boolean; isRiposteVulnerable: boolean; totalVeilBreaks: number };
    }>(page);
    if (snap && snap.enemy.isStaggered && snap.enemy.isRiposteVulnerable) {
      break;
    }
    if (snap && snap.player.hp <= 55 && snap.player.healCharges > 0) {
      await tapKey(page, 'KeyR');
      await waitForSimTicks(page, 6);
    }
    if (!snap || snap.player.x < 820 || snap.player.x > 875) {
      await faceDummyRight(page, 845);
    } else {
      await page.keyboard.down('KeyD');
      await waitForSimTicks(page, 2);
      await page.keyboard.up('KeyD');
    }
    if (snap && snap.player.interference >= 30) {
      await tapKey(page, 'KeyQ');
      await waitForSimTicks(page, 24);
    } else {
      await page.keyboard.down('KeyC');
      await waitForSimTicks(page, 12);
      await page.keyboard.up('KeyC');
      await waitForSimTicks(page, 32);
    }
  }

  const preRiposte = await readState<{
    enemy: { hp: number; isStaggered: boolean; isRiposteVulnerable: boolean; totalVeilBreaks: number };
  }>(page);
  expect(preRiposte!.enemy.isStaggered).toBe(true);
  expect(preRiposte!.enemy.isRiposteVulnerable).toBe(true);

  // Position well within 88px Euclidean Riposte range (dx <= 82px around x=900) and let heavy recovery finish
  await walkToX(page, 858, 20, 8000);
  await page.keyboard.down('KeyD');
  await waitForSimTicks(page, 2);
  await page.keyboard.up('KeyD');
  await waitForSimTicks(page, 18);
  await tapKey(page, 'KeyF');
  await waitForSimTicks(page, 18);

  const postRiposte = await readState<{
    lastAttackKind: string;
    enemy: { hp: number; isRiposteVulnerable: boolean };
  }>(page);
  expect(postRiposte!.lastAttackKind).toBe('riposte');
  expect(postRiposte!.enemy.hp).toBeLessThan(preRiposte!.enemy.hp);
  // Anti-spam lock: single Riposte consumes vulnerability immediately
  expect(postRiposte!.enemy.isRiposteVulnerable).toBe(false);

  // Reset lab cleanly via Backspace before SkyAlert (F2) -> Puddle damage -> Heal Flask (KeyR) & F1 Tier cycle
  await tapKey(page, 'Backspace');
  await waitForSimTicks(page, 8);

  const seenStages: string[] = [];
  seenStages.push((await readState<{ skyAlert: { stage: string } }>(page))!.skyAlert.stage);
  for (let i = 0; i < 2; i++) {
    await tapKey(page, 'F2');
    seenStages.push((await readState<{ skyAlert: { stage: string } }>(page))!.skyAlert.stage);
  }
  expect(seenStages).toEqual(['grace', 'gaze', 'pruning']);

  // Cycle back to 'gaze' (electrified puddle) and step on puddle (x=550) so hp < maxHp, then step off & press KeyR
  await tapKey(page, 'F2'); // -> grace
  await tapKey(page, 'F2'); // -> gaze
  await walkToX(page, 550, 24, 10_000);
  await expect
    .poll(
      async () => {
        const s = await readState<{ player: { hp: number; maxHp: number } }>(page);
        return s ? s.player.hp < s.player.maxHp : false;
      },
      { timeout: 10_000 },
    )
    .toBe(true);
  await walkToX(page, 360, 30, 8000);
  const preHeal = await readState<{ player: { hp: number; healCharges: number } }>(page);
  await tapKey(page, 'KeyR');
  await waitForSimTicks(page, 8);
  const postHeal = await readState<{ player: { hp: number; healCharges: number } }>(page);
  expect(postHeal!.player.healCharges).toBe(preHeal!.player.healCharges - 1);
  expect(postHeal!.player.hp).toBeGreaterThan(preHeal!.player.hp);

  // Astrolabe Tier (F1): 0 -> 1 -> 2 -> 3
  const seenTiers: number[] = [];
  seenTiers.push((await readState<{ astrolabeTier: number }>(page))!.astrolabeTier);
  for (let i = 0; i < 3; i++) {
    await tapKey(page, 'F1');
    seenTiers.push((await readState<{ astrolabeTier: number }>(page))!.astrolabeTier);
  }
  expect(seenTiers).toEqual([0, 1, 2, 3]);

  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '08_combat_lab_veil_break_1280.png') });
  monitors.assertClean();
});

test('3. Key Rebinding Persistence Across Reload & Gamepad Input Simulation', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  const monitors = attachStrictMonitors(page);

  // Part A: Key Rebinding Persistence
  await page.goto('/');
  await expect
    .poll(async () => (await readState<{ scene?: string }>(page))?.scene, { timeout: 20_000 })
    .toBe('TitleClassSelectScene');

  await page.locator('[data-testid="btn-title-settings"]').click();
  await expect(page.locator('.ag-modal-backdrop.is-open')).toBeVisible();

  const riteRow = page.locator('[data-action="rite"]');
  await riteRow.locator('button.ag-tool-btn').click();
  await page.waitForTimeout(120);
  await page.keyboard.press('KeyT');
  await expect(riteRow.locator('.ag-keycap').first()).toHaveText('T');

  await page.locator('.ag-modal-backdrop.is-open [data-el="close-btn"]').click();
  await expect(page.locator('.ag-modal-backdrop.is-open')).toHaveCount(0);

  // Reload & verify persisted binding in localStorage + RoomScene HUD + CombatLab execution
  await page.reload();
  await expect
    .poll(async () => (await readState<{ scene?: string }>(page))?.scene, { timeout: 20_000 })
    .toBe('TitleClassSelectScene');

  const storedBindings = await page.evaluate((k) => window.localStorage.getItem(k), BINDINGS_STORAGE_KEY);
  expect(storedBindings).not.toBeNull();
  expect(JSON.parse(storedBindings!).rite.primary).toEqual({ kind: 'key', code: 'KeyT' });

  await page.locator('[data-testid="btn-start-journey"]').click();
  await expect
    .poll(async () => (await readState<{ roomId?: string }>(page))?.roomId, { timeout: 20_000 })
    .toBe('H01_BELLWETHER_HUB');
  await expect(page.locator('[data-el="rite-keycap"]')).toHaveText('T');

  // Verify rebound key (KeyT) actually triggers Rite in CombatLab while old KeyQ does not
  await page.goto('/?scene=lab');
  await expect
    .poll(async () => (await readState<{ scene?: string }>(page))?.scene, { timeout: 20_000 })
    .toBe('CombatLab');
  await faceDummyRight(page, 842);

  // Switch to Star Reader (Digit3: reachPx=84, heavyAttack 38-tick +6 interference, riteCost=30)
  await tapKey(page, 'Backspace');
  await waitForSimTicks(page, 6);
  await tapKey(page, 'Digit3');
  await expect.poll(async () => (await readState<{ classId?: string }>(page))?.classId).toBe('star_reader');
  await faceDummyRight(page, 840);

  for (let i = 0; i < 24; i++) {
    const snap = (await readState<{
      player: { x: number; hp: number; healCharges: number; interference: number };
    }>(page))!;
    if (snap.player.interference >= 52) break;
    if (snap.player.hp <= 55 && snap.player.healCharges > 0) {
      await tapKey(page, 'KeyR');
      await waitForSimTicks(page, 6);
    }
    if (snap.player.x < 810 || snap.player.x > 875) {
      await faceDummyRight(page, 840);
    } else {
      await page.keyboard.down('KeyD');
      await waitForSimTicks(page, 1);
      await page.keyboard.up('KeyD');
    }
    // Star Reader heavy is 38 frames + hit-stop (~42 ticks); wait 42 ticks so every hit lands cleanly
    await tapKey(page, 'KeyC');
    await waitForSimTicks(page, 42);
  }

  // Step safely outside dummy's 145px swing range (x=720) before testing old KeyQ vs rebound KeyT projectile
  await faceDummyRight(page, 720);
  const beforeOldQ = (await readState<{ player: { interference: number } }>(page))!.player.interference;
  expect(beforeOldQ).toBeGreaterThanOrEqual(31);

  await tapKey(page, 'KeyQ');
  await waitForSimTicks(page, 14);
  const afterOldQ = (await readState<{ player: { interference: number } }>(page))!.player.interference;
  expect(afterOldQ).toBeGreaterThanOrEqual(beforeOldQ - 3);

  await tapKey(page, 'KeyT');
  await waitForSimTicks(page, 22);
  const afterNewT = (await readState<{
    player: { interference: number };
    lastAction: string;
  }>(page))!;
  expect(afterNewT.player.interference).toBeLessThan(afterOldQ - 20);
  expect(afterNewT.lastAction).toContain('rite_');

  // Reset bindings cleanly back to defaults
  await page.goto('/');
  await expect
    .poll(async () => (await readState<{ scene?: string }>(page))?.scene, { timeout: 20_000 })
    .toBe('TitleClassSelectScene');
  await page.locator('[data-testid="btn-title-settings"]').click();
  await page.getByRole('button', { name: '조작 키 기본값 복원' }).click();
  await expect(page.locator('[data-action="rite"] .ag-keycap').first()).toHaveText('Q');
  await page.locator('.ag-modal-backdrop.is-open [data-el="close-btn"]').click();

  monitors.assertClean();

  // Part B: Gamepad Input Simulation in isolated browser context
  const padContext = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const padPage = await padContext.newPage();
  const padMonitors = attachStrictMonitors(padPage);

  try {
    await padPage.addInitScript(() => {
      const state = {
        connected: false,
        axes: [0, 0, 0, 0],
        pressed: new Set<number>(),
      };

      (window as unknown as Record<string, unknown>).__SET_MOCK_PAD__ = (next: {
        connected?: boolean;
        axes?: number[];
        buttons?: number[];
      }) => {
        if (next.connected !== undefined) state.connected = next.connected;
        if (next.axes) state.axes = next.axes;
        if (next.buttons) state.pressed = new Set(next.buttons);
      };

      const makeBtn = (idx: number) => ({
        pressed: state.pressed.has(idx),
        touched: state.pressed.has(idx),
        value: state.pressed.has(idx) ? 1 : 0,
      });

      Object.defineProperty(navigator, 'getGamepads', {
        configurable: true,
        value: () => {
          if (!state.connected) return [null, null, null, null];
          const buttons = Array.from({ length: 16 }, (_, i) => makeBtn(i));
          return [
            {
              id: 'Mock XInput Standard Gamepad',
              index: 0,
              connected: true,
              mapping: 'standard',
              timestamp: performance.now(),
              axes: state.axes,
              buttons,
              hapticActuators: [],
              vibrationActuator: null,
            },
            null,
            null,
            null,
          ];
        },
      });
    });

    await padPage.goto('http://127.0.0.1:4174/?scene=lab');
    await expect
      .poll(async () => (await readState<{ scene?: string }>(padPage))?.scene, { timeout: 20_000 })
      .toBe('CombatLab');

    expect((await readState<{ activeDevice: string }>(padPage))!.activeDevice).toBe('kbm');
    const startPadX = (await readState<{ player: { x: number } }>(padPage))!.player.x;

    // Push left stick right (axes[0] = 1)
    await padPage.evaluate(() => {
      const fn = (window as unknown as { __SET_MOCK_PAD__: (v: unknown) => void }).__SET_MOCK_PAD__;
      fn({ connected: true, axes: [1, 0, 0, 0], buttons: [] });
    });

    await expect
      .poll(async () => {
        const s = await readState<{ activeDevice: string; player: { x: number } }>(padPage);
        return s ? { dev: s.activeDevice, moved: s.player.x > startPadX + 40 } : null;
      })
      .toEqual({ dev: 'gamepad', moved: true });

    // Walk with stick until in front of dummy (x >= 845)
    await expect
      .poll(async () => (await readState<{ player: { x: number } }>(padPage))?.player.x ?? 0, {
        intervals: [25, 40],
        timeout: 12_000,
      })
      .toBeGreaterThanOrEqual(845);

    // Center stick, press Pad A (button 0 -> Jump), then Pad X (button 2 -> Light Attack)
    const prePadJumpY = (await readState<{ player: { y: number } }>(padPage))!.player.y;
    await padPage.evaluate(() => {
      const fn = (window as unknown as { __SET_MOCK_PAD__: (v: unknown) => void }).__SET_MOCK_PAD__;
      fn({ connected: true, axes: [0, 0, 0, 0], buttons: [0] });
    });
    await expect
      .poll(async () => (await readState<{ player: { y: number } }>(padPage))?.player.y ?? prePadJumpY, {
        timeout: 5000,
      })
      .toBeLessThan(prePadJumpY - 30);

    await padPage.evaluate(() => {
      const fn = (window as unknown as { __SET_MOCK_PAD__: (v: unknown) => void }).__SET_MOCK_PAD__;
      fn({ connected: true, axes: [0, 0, 0, 0], buttons: [] });
    });
    await expect
      .poll(async () => (await readState<{ player: { y: number } }>(padPage))?.player.y ?? 0, {
        timeout: 6000,
      })
      .toBeGreaterThan(prePadJumpY - 10);

    const prePadHp = (await readState<{ enemy: { hp: number } }>(padPage))!.enemy.hp;
    let padAttackLanded = false;
    for (let attempt = 0; attempt < 4 && !padAttackLanded; attempt++) {
      // Ensure player sits in strike window left of dummy (840 <= x <= 875) and faces right via stick axis
      const px = (await readState<{ player: { x: number } }>(padPage))?.player.x ?? 845;
      if (px > 875) {
        await padPage.evaluate(() => {
          const fn = (window as unknown as { __SET_MOCK_PAD__: (v: unknown) => void }).__SET_MOCK_PAD__;
          fn({ connected: true, axes: [-1, 0, 0, 0], buttons: [] });
        });
        await waitForSimTicks(padPage, 6);
      } else if (px < 840) {
        await padPage.evaluate(() => {
          const fn = (window as unknown as { __SET_MOCK_PAD__: (v: unknown) => void }).__SET_MOCK_PAD__;
          fn({ connected: true, axes: [1, 0, 0, 0], buttons: [] });
        });
        await expect
          .poll(async () => (await readState<{ player: { x: number } }>(padPage))?.player.x ?? 0, {
            intervals: [20, 35],
            timeout: 4000,
          })
          .toBeGreaterThanOrEqual(840);
      }
      await padPage.evaluate(() => {
        const fn = (window as unknown as { __SET_MOCK_PAD__: (v: unknown) => void }).__SET_MOCK_PAD__;
        fn({ connected: true, axes: [1, 0, 0, 0], buttons: [] });
      });
      await waitForSimTicks(padPage, 2);
      await padPage.evaluate(() => {
        const fn = (window as unknown as { __SET_MOCK_PAD__: (v: unknown) => void }).__SET_MOCK_PAD__;
        fn({ connected: true, axes: [0, 0, 0, 0], buttons: [2] });
      });
      await waitForSimTicks(padPage, 22);
      await padPage.evaluate(() => {
        const fn = (window as unknown as { __SET_MOCK_PAD__: (v: unknown) => void }).__SET_MOCK_PAD__;
        fn({ connected: true, axes: [0, 0, 0, 0], buttons: [] });
      });
      const postPadAtk = await readState<{ lastAttackKind: string; enemy: { hp: number } }>(padPage);
      if (postPadAtk && postPadAtk.lastAttackKind === 'light' && postPadAtk.enemy.hp < prePadHp) {
        padAttackLanded = true;
      } else {
        await waitForSimTicks(padPage, 35);
      }
    }
    const postPadAtk = await readState<{ activeDevice: string; lastAttackKind: string; enemy: { hp: number } }>(padPage);
    expect(postPadAtk!.activeDevice).toBe('gamepad');
    expect(postPadAtk!.lastAttackKind).toBe('light');
    expect(postPadAtk!.enemy.hp).toBeLessThan(prePadHp);

    padMonitors.assertClean();
  } finally {
    await padContext.close();
  }
});

test('4. Runtime Audio Telemetry (window.__AFTERGLOW_AUDIO__) Across Title -> Hub -> Causeway -> Boss P1 -> Veil-Break P2', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  const monitors = attachStrictMonitors(page);

  await page.goto('/?debug=1');
  await expect
    .poll(async () => (await readState<{ scene?: string }>(page))?.scene, { timeout: 20_000 })
    .toBe('TitleClassSelectScene');

  const titleAudio = await readAudio(page);
  expect(titleAudio).not.toBeNull();
  expect(titleAudio!.currentBgm).toBe('title');

  // Start journey -> H01 Hub ('bellwether')
  await page.locator('[data-testid="btn-start-journey"]').click();
  await expect
    .poll(async () => (await readState<{ roomId?: string }>(page))?.roomId, { timeout: 20_000 })
    .toBe('H01_BELLWETHER_HUB');
  expect((await readAudio(page))!.currentBgm).toBe('bellwether');

  // Walk east to L01 -> L02 ('causeway') and capture Exploration screenshot
  await waitForSimTicks(page, 12);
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
  expect((await readAudio(page))!.currentBgm).toBe('causeway');

  // Warp to L02_RING_ROAD to capture standard exploration zone screenshot
  await page.evaluate(() => {
    const win = window as unknown as {
      __AFTERGLOW_DEBUG__?: { warpToRoom: (roomId: string, doorId?: string) => boolean };
    };
    win.__AFTERGLOW_DEBUG__?.warpToRoom('L02_RING_ROAD', 'west_gate');
  });
  await expect.poll(async () => (await readState<{ roomId?: string }>(page))?.roomId).toBe('L02_RING_ROAD');
  await waitForSimTicks(page, 14);
  await assertViewportAndImagesClean(page, 1280, 720);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '09_l02_exploration_1280.png') });

  // Warp to B01_WARDEN_ARENA & approach boss so boss engages -> 'boss_p1'
  await page.evaluate(() => {
    const win = window as unknown as {
      __AFTERGLOW_DEBUG__?: { warpToRoom: (roomId: string, doorId?: string) => boolean };
    };
    win.__AFTERGLOW_DEBUG__?.warpToRoom('B01_WARDEN_ARENA', 'west_yard');
  });
  await expect.poll(async () => (await readState<{ roomId?: string }>(page))?.roomId).toBe('B01_WARDEN_ARENA');

  await walkToX(page, 640, 40, 10_000);
  await expect.poll(async () => (await readAudio(page))?.currentBgm, { timeout: 10_000 }).toBe('boss_p1');

  // Trigger Veil-Break -> 'boss_p2_veil_break'
  await page.evaluate(() => {
    const win = window as unknown as {
      __AFTERGLOW_DEBUG__?: { triggerBossVeilBreak: () => boolean };
    };
    win.__AFTERGLOW_DEBUG__?.triggerBossVeilBreak();
  });
  await expect
    .poll(async () => (await readAudio(page))?.currentBgm, { timeout: 8000 })
    .toBe('boss_p2_veil_break');

  // Trigger an extra combat SFX & check sfxCount + bgmTransitions sequence
  await tapKey(page, 'KeyF');
  await waitForSimTicks(page, 10);

  const finalAudio = (await readAudio(page))!;
  expect(finalAudio.contextState).toBe('running');
  expect(finalAudio.sfxCount).toBeGreaterThan(0);
  expect(finalAudio.sfxHistory.length).toBeGreaterThan(0);
  expect(finalAudio.bgmTransitions.length).toBeGreaterThan(0);
  const trackNames = finalAudio.bgmTransitions.map((t) => t.track);
  for (const expectedTrack of ['title', 'bellwether', 'causeway', 'boss_p1', 'boss_p2_veil_break']) {
    expect(trackNames).toContain(expectedTrack);
  }

  monitors.assertClean();
});

test('5. RPG Loop: Hub NPC Portrait, Altar Rest Enemy Respawn, Remnant Level-Up, 4x4 Circuit, Weapon/Rite Swap & World Map Fast Travel', async ({
  page,
}) => {
  test.setTimeout(150_000);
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

  await waitForSimTicks(page, 8);

  // Talk to Marcus (x=600) & verify NPC portrait renders cleanly
  await walkToX(page, 624, 34);
  await tapKey(page, 'KeyE');
  await expect
    .poll(async () => (await readState<{ activeModal?: string }>(page))?.activeModal, { timeout: 6000 })
    .toBe('dialogue');
  await assertViewportAndImagesClean(page, 1280, 720, { checkModalBounds: true });
  await page.waitForTimeout(150);
  await tapKey(page, 'Escape');
  await expect
    .poll(async () => (await readState<{ activeModal?: string }>(page))?.activeModal, { timeout: 6000 })
    .toBe('none');

  // Grant relics & defeat Auriel in B01 so we earn 350 residue + unlock rite_sunburst_cleave pickup
  await page.evaluate(() => {
    const win = window as unknown as {
      __AFTERGLOW_DEBUG__?: {
        grantAllVsRelics: () => readonly string[];
        warpToRoom: (roomId: string, doorId?: string) => boolean;
        defeatBoss: () => boolean;
      };
    };
    win.__AFTERGLOW_DEBUG__?.grantAllVsRelics();
    win.__AFTERGLOW_DEBUG__?.warpToRoom('B01_WARDEN_ARENA', 'west_yard');
  });
  await expect.poll(async () => (await readState<{ roomId?: string }>(page))?.roomId).toBe('B01_WARDEN_ARENA');
  await page.evaluate(() => {
    const win = window as unknown as { __AFTERGLOW_DEBUG__?: { defeatBoss: () => boolean } };
    win.__AFTERGLOW_DEBUG__?.defeatBoss();
  });
  await expect
    .poll(async () => (await readState<{ residueCount: number }>(page))?.residueCount ?? 0)
    .toBeGreaterThanOrEqual(350);

  // Pick up rite_sunburst_cleave (x=1180) in B01
  await walkToX(page, 1180, 32, 15_000);
  await tapKey(page, 'KeyE');
  await expect
    .poll(async () => (await readState<{ unlockedRites: string[] }>(page))?.unlockedRites)
    .toContain('rite_sunburst_cleave');

  // Warp to G01_ORCHARD_CANOPY (has Altar at x=240, cloister_stalker at x=420, orchard_prime boss, cloister_twinblade at x=1300)
  await page.evaluate(() => {
    const win = window as unknown as {
      __AFTERGLOW_DEBUG__?: { warpToRoom: (roomId: string, doorId?: string) => boolean };
    };
    win.__AFTERGLOW_DEBUG__?.warpToRoom('G01_ORCHARD_CANOPY', 'default');
  });
  await expect.poll(async () => (await readState<{ roomId?: string }>(page))?.roomId).toBe('G01_ORCHARD_CANOPY');

  // Engage orchard_prime (at x=1020, aggroRangePx=560) so bossFightActive becomes true, then test west_control seal
  await walkToX(page, 640, 40, 10_000);
  await waitForSimTicks(page, 6);
  await walkToX(page, 128, 24, 10_000);
  await expect
    .poll(async () => {
      const s = await readState<{
        roomId?: string;
        boss?: { isAlive: boolean } | null;
        interactablePrompt?: string | null;
      }>(page);
      return s?.boss?.isAlive ? s.interactablePrompt : null;
    })
    .toBe('황금 안개문이 퇴로를 막고 있다');
  await tapKey(page, 'KeyE');
  await waitForSimTicks(page, 4);
  expect((await readState<{ roomId?: string }>(page))?.roomId).toBe('G01_ORCHARD_CANOPY');
  await expect(page.locator('.ag-toast-region')).toContainText('황금 안개문이 닫혀 물러설 수 없다');

  // Defeat boss orchard_prime cleanly -> exit unseals & only non-boss cloister_stalker remains (enemyCount === 1)
  await page.evaluate(() => {
    const win = window as unknown as { __AFTERGLOW_DEBUG__?: { defeatBoss: () => boolean } };
    win.__AFTERGLOW_DEBUG__?.defeatBoss();
  });
  await expect.poll(async () => (await readState<{ enemyCount: number }>(page))?.enemyCount).toBe(1);
  for (let i = 0; i < 6; i++) {
    const cur = await readState<{ player: { x: number }; interactablePrompt?: string | null }>(page);
    if (cur?.interactablePrompt?.includes('성문 내실 제단 (L07)')) break;
    if (cur && cur.player.x < 120) {
      await page.keyboard.down('KeyD');
      await page.waitForTimeout(90);
      await page.keyboard.up('KeyD');
      await waitForSimTicks(page, 4);
    } else {
      await waitForSimTicks(page, 4);
    }
  }
  await expect
    .poll(async () => (await readState<{ interactablePrompt?: string | null }>(page))?.interactablePrompt)
    .toContain('성문 내실 제단 (L07)');

  // Defeat the non-boss cloister_stalker FIRST (spawns at x=420 and rushes toward x=240) before exploring east
  await walkToX(page, 340, 34, 10_000);
  for (let round = 0; round < 16; round++) {
    const snap = await readState<{
      enemyCount: number;
      player: { hp: number; chaliceCharges?: number; interference: number };
      chaliceCharges?: number;
      activeModal?: string;
    }>(page);
    if (!snap || snap.enemyCount === 0) break;
    if (snap.player.hp <= 70 && (snap.chaliceCharges ?? 0) > 0) {
      await tapKey(page, 'KeyR');
      await waitForSimTicks(page, 4);
    }
    await page.keyboard.down('KeyD');
    await waitForSimTicks(page, 2);
    await page.keyboard.up('KeyD');
    if (snap.player.interference >= 30) {
      await tapKey(page, 'KeyQ');
      await waitForSimTicks(page, 18);
    } else {
      await tapKey(page, 'KeyF');
      await waitForSimTicks(page, 18);
    }
    const midCount = (await readState<{ enemyCount: number }>(page))?.enemyCount ?? 0;
    if (midCount === 0) break;
    await page.keyboard.down('KeyA');
    await waitForSimTicks(page, 2);
    await page.keyboard.up('KeyA');
    await tapKey(page, 'KeyF');
    await waitForSimTicks(page, 18);
  }
  await expect.poll(async () => (await readState<{ enemyCount: number }>(page))?.enemyCount).toBe(0);

  // Now safely pick up cloister_twinblade at x=1300
  await walkToX(page, 1300, 34, 15_000);
  await tapKey(page, 'KeyE');
  await expect
    .poll(async () => (await readState<{ unlockedWeapons: string[] }>(page))?.unlockedWeapons)
    .toContain('cloister_twinblade');

  // Walk to G01 Altar (x=240) in two steps so high-speed KeyA doesn't overshoot into west_control door (x=128)
  await walkToX(page, 380, 40, 12_000);
  await waitForSimTicks(page, 6);
  await walkToX(page, 240, 20, 8_000);
  await tapKey(page, 'KeyE');
  await expect
    .poll(async () => (await readState<{ activeModal?: string }>(page))?.activeModal, { timeout: 6000 })
    .toBe('altar');

  // Rest at Altar -> non-boss enemy respawns (enemyCount becomes 1 while boss stays defeated)!
  await page.getByRole('button', { name: /제단 휴식 · 회복/ }).click();
  await expect.poll(async () => (await readState<{ enemyCount: number }>(page))?.enemyCount).toBe(1);

  // Remnant Level-Up tab -> upgrade Vigor -> verify level & maxHp increase
  const preLevel = (await readState<{ level: number; maxHp: number }>(page))!;
  await page.locator('[data-tab="levelup"]').click();
  await assertViewportAndImagesClean(page, 1280, 720, { checkModalBounds: true });
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '04_h01_altar_levelup_1280.png') });

  await page.locator('[data-attr="vigor"] button').click();
  await expect
    .poll(async () => {
      const s = await readState<{ level: number; maxHp: number }>(page);
      return s ? { level: s.level, maxHp: s.maxHp } : null;
    })
    .toEqual({ level: preLevel.level + 1, maxHp: preLevel.maxHp + 12 });

  // 4x4 Circuit tab
  await page.locator('[data-tab="circuit"]').click();
  await expect(page.locator('.ag-cell-coord')).toHaveCount(16);
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '05_h01_altar_circuit_1280.png') });

  await tapKey(page, 'Escape');
  await expect
    .poll(async () => (await readState<{ activeModal?: string }>(page))?.activeModal, { timeout: 6000 })
    .toBe('none');

  // Sanctuary protection check after G01 Altar onRest: stationary player at Altar remains unharmed for 60+ ticks
  const hpAfterRest = (await readState<{ player: { hp: number; maxHp: number } }>(page))!.player;
  expect(hpAfterRest.hp).toBe(hpAfterRest.maxHp);
  await waitForSimTicks(page, 65);
  const hpAfterSanctuaryWait = (await readState<{ player: { hp: number } }>(page))!.player.hp;
  expect(hpAfterSanctuaryWait).toBe(hpAfterRest.hp);

  // Swap Weapon & Rite live via EquipmentModal (Tab)
  await waitForSimTicks(page, 14);
  await tapKey(page, 'Tab');
  await expect
    .poll(async () => (await readState<{ activeModal?: string }>(page))?.activeModal, { timeout: 6000 })
    .toBe('equipment');

  await page.locator('.ag-equip-card', { hasText: /유리 수도원의 쌍날검|Quartz Twinblade/ }).click();
  await page.locator('.ag-equip-card', { hasText: /치천사의 심판 파쇄|Seraphic Shatter/ }).click();
  await expect
    .poll(async () => {
      const s = await readState<{ equippedWeaponId: string; equippedRiteId: string }>(page);
      return s ? { w: s.equippedWeaponId, r: s.equippedRiteId } : null;
    })
    .toEqual({ w: 'cloister_twinblade', r: 'rite_sunburst_cleave' });

  await tapKey(page, 'Escape');
  await expect
    .poll(async () => (await readState<{ activeModal?: string }>(page))?.activeModal, { timeout: 6000 })
    .toBe('none');

  // Interactive World Map (KeyM) -> Fast Travel back to H01_BELLWETHER_HUB!
  await waitForSimTicks(page, 14);
  await tapKey(page, 'KeyM');
  await expect
    .poll(async () => (await readState<{ activeModal?: string }>(page))?.activeModal, { timeout: 6000 })
    .toBe('world_map');

  await page.locator('[data-room-id="H01_BELLWETHER_HUB"]').click();
  await page.getByRole('button', { name: '이 접지 제단으로 빠른 이동' }).click();
  await expect
    .poll(async () => (await readState<{ roomId?: string }>(page))?.roomId, { timeout: 15_000 })
    .toBe('H01_BELLWETHER_HUB');

  monitors.assertClean();
});

test('6. Full 6-Zone Campaign Progression, 5 Bosses, L07 Tier 3, L08 Lift, C01 3-Ending Choice & Save/Reload', async ({
  page,
}) => {
  test.setTimeout(150_000);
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

  // 1) B01 Auriel: Golden -> Veil-Break (Tier 2 unlock) -> 1920x1080 Boss Screenshot -> Defeat
  await page.evaluate(() => {
    const win = window as unknown as {
      __AFTERGLOW_DEBUG__?: { warpToRoom: (roomId: string, doorId?: string) => boolean };
    };
    win.__AFTERGLOW_DEBUG__?.warpToRoom('B01_WARDEN_ARENA', 'west_yard');
  });
  await expect
    .poll(async () => {
      const s = await readState<{ roomId?: string; boss?: { isAlive: boolean; maxHp: number } | null }>(page);
      return s?.roomId === 'B01_WARDEN_ARENA' && s.boss?.isAlive ? s.boss : null;
    })
    .toMatchObject({ isAlive: true, maxHp: 1100 });
  await page.waitForTimeout(220);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '10_boss_auriel_golden_1280.png') });

  await page.evaluate(() => {
    const win = window as unknown as { __AFTERGLOW_DEBUG__?: { triggerBossVeilBreak: () => boolean } };
    win.__AFTERGLOW_DEBUG__?.triggerBossVeilBreak();
  });
  await expect
    .poll(async () => {
      const s = await readState<{ boss?: { veilBroken: boolean } | null; story?: { maxUnlockedTier: number } }>(
        page,
      );
      return s ? { veilBroken: s.boss?.veilBroken, maxTier: s.story?.maxUnlockedTier } : null;
    })
    .toMatchObject({ veilBroken: true, maxTier: 2 });
  await page.waitForTimeout(220);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '11_boss_auriel_veil_broken_tier2_1280.png') });

  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.waitForTimeout(200);
  await assertViewportAndImagesClean(page, 1920, 1080);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '18_boss_1920x1080.png') });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForTimeout(150);

  await page.evaluate(() => {
    const win = window as unknown as { __AFTERGLOW_DEBUG__?: { defeatBoss: () => boolean } };
    win.__AFTERGLOW_DEBUG__?.defeatBoss();
  });
  await expect
    .poll(async () => (await readState<{ defeatedBosses: string[] }>(page))?.defeatedBosses)
    .toContain('auriel_warden_04');

  // 2) L07 Control Altar -> Restore -> Tier 3 + Victory Banner
  await page.evaluate(() => {
    const win = window as unknown as {
      __AFTERGLOW_DEBUG__?: { warpToRoom: (roomId: string, doorId?: string) => boolean };
    };
    win.__AFTERGLOW_DEBUG__?.warpToRoom('L07_RELAY_CONTROL', 'west_arena');
  });
  await expect.poll(async () => (await readState<{ roomId?: string }>(page))?.roomId).toBe('L07_RELAY_CONTROL');
  await walkToX(page, 720, 26);
  await tapKey(page, 'KeyE');
  await expect
    .poll(async () => (await readState<{ activeModal?: string }>(page))?.activeModal, { timeout: 6000 })
    .toBe('dialogue');

  const restoreCard = page.locator('.ag-choice-card.is-restore');
  for (let i = 0; i < 6; i++) {
    if (await restoreCard.isVisible()) break;
    await page.waitForTimeout(140);
    await page.locator('[data-el="next-btn"]').click();
  }
  await expect(restoreCard).toBeVisible({ timeout: 5000 });
  await restoreCard.click();

  await expect
    .poll(async () => {
      const s = await readState<{ story?: { maxUnlockedTier: number; l07Choice: string } }>(page);
      return s ? { maxTier: s.story?.maxUnlockedTier, choice: s.story?.l07Choice } : null;
    })
    .toEqual({ maxTier: 3, choice: 'restore' });

  for (let i = 0; i < 5; i++) {
    const s = await readState<{ activeModal?: string }>(page);
    if (s?.activeModal === 'victory') break;
    await page.waitForTimeout(150);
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
  await page.waitForTimeout(180);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '12_l07_tier3_victory_1280.png') });
  await page.locator('[data-el="victory-btn"]').click();
  await expect
    .poll(async () => (await readState<{ activeModal?: string }>(page))?.activeModal, { timeout: 5000 })
    .toBe('none');

  // 3) L08 Vertical Lift top -> mid -> bottom
  await page.evaluate(() => {
    const win = window as unknown as {
      __AFTERGLOW_DEBUG__?: { warpToRoom: (roomId: string, doorId?: string) => boolean };
    };
    win.__AFTERGLOW_DEBUG__?.warpToRoom('L08_SHORTCUT_LIFT', 'top_control');
  });
  await expect
    .poll(async () => {
      const s = await readState<{ roomId?: string; lift?: { currentStop: string } | null }>(page);
      return s?.roomId === 'L08_SHORTCUT_LIFT' ? s.lift?.currentStop : null;
    })
    .toBe('top');
  const topY = (await readState<{ player: { y: number } }>(page))!.player.y;
  await walkToX(page, 640, 32, 15_000);
  await expect
    .poll(async () => (await readState<{ lift?: { playerOnCage: boolean } | null }>(page))?.lift?.playerOnCage, {
      timeout: 8000,
    })
    .toBe(true);
  await tapKey(page, 'KeyS');
  await expect
    .poll(
      async () => {
        const s = await readState<{
          player: { y: number };
          lift?: { currentStop: string; isMoving: boolean; playerOnCage: boolean } | null;
        }>(page);
        return s?.lift && !s.lift.isMoving
          ? `${s.lift.currentStop}:seated=${s.lift.playerOnCage}`
          : 'moving';
      },
      { timeout: 25_000 },
    )
    .toBe('mid:seated=true');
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
          ? `${s.lift.currentStop}:seated=${s.lift.playerOnCage}`
          : 'moving';
      },
      { timeout: 25_000 },
    )
    .toBe('bottom:seated=true');
  expect((await readState<{ player: { y: number } }>(page))!.player.y).toBeGreaterThan(topY + 1200);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '13_l08_vertical_lift_1280.png') });

  // 4) Remaining 3 Zone Guardians: F03 (drainer_02), G01 (orchard_prime), A04 (vigil_nexus)
  for (const [roomId, bossId] of [
    ['F03_PUMP_CONDUIT', 'drainer_02'],
    ['G01_ORCHARD_CANOPY', 'orchard_prime'],
    ['A04_HIGH_VIADUCT', 'vigil_nexus'],
  ] as const) {
    await page.evaluate((r) => {
      const win = window as unknown as {
        __AFTERGLOW_DEBUG__?: { warpToRoom: (roomId: string, doorId?: string) => boolean };
      };
      win.__AFTERGLOW_DEBUG__?.warpToRoom(r, 'default');
    }, roomId);
    await expect.poll(async () => (await readState<{ roomId?: string }>(page))?.roomId).toBe(roomId);
    await page.evaluate(() => {
      const win = window as unknown as { __AFTERGLOW_DEBUG__?: { defeatBoss: () => boolean } };
      win.__AFTERGLOW_DEBUG__?.defeatBoss();
    });
    await expect
      .poll(async () => (await readState<{ defeatedBosses: string[] }>(page))?.defeatedBosses)
      .toContain(bossId);
  }

  // All 4 zone guardians defeated -> flag_charter_mandates_ready automatically unlocks!
  await expect
    .poll(async () => (await readState<{ story?: { flags: { flag_charter_mandates_ready: boolean } } }>(page))?.story?.flags.flag_charter_mandates_ready)
    .toBe(true);

  // 5) Final Zone C01_CROWN_DOWNLINK: defeat Golden Shepherd Crown -> C01 3-ending choice -> new_covenant
  await page.evaluate(() => {
    const win = window as unknown as {
      __AFTERGLOW_DEBUG__?: { warpToRoom: (roomId: string, doorId?: string) => boolean };
    };
    win.__AFTERGLOW_DEBUG__?.warpToRoom('C01_CROWN_DOWNLINK', 'south_viaduct');
  });
  await expect.poll(async () => (await readState<{ roomId?: string }>(page))?.roomId).toBe('C01_CROWN_DOWNLINK');
  await page.evaluate(() => {
    const win = window as unknown as { __AFTERGLOW_DEBUG__?: { defeatBoss: () => boolean } };
    win.__AFTERGLOW_DEBUG__?.defeatBoss();
  });

  await expect
    .poll(async () => (await readState<{ activeModal?: string }>(page))?.activeModal, { timeout: 8000 })
    .toBe('dialogue');

  const covenantCard = page.locator('.ag-choice-card.is-ending-covenant');
  for (let i = 0; i < 6; i++) {
    if (await covenantCard.isVisible()) break;
    await page.waitForTimeout(140);
    await page.locator('[data-el="next-btn"]').click();
  }
  await expect(covenantCard).toBeVisible({ timeout: 5000 });
  await assertViewportAndImagesClean(page, 1280, 720, { checkModalBounds: true });
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '14_c01_crown_ending_1280.png') });
  await covenantCard.click();

  await expect
    .poll(async () => (await readState<{ endingId?: string | null }>(page))?.endingId, { timeout: 6000 })
    .toBe('new_covenant');

  // Advance epilogue & dismiss final victory banner
  for (let i = 0; i < 6; i++) {
    const s = await readState<{ activeModal?: string }>(page);
    if (s?.activeModal === 'victory') break;
    await page.waitForTimeout(140);
    const nextBtn = page.locator('[data-el="next-btn"]');
    if (await nextBtn.isVisible()) {
      await nextBtn.click();
    } else {
      await page.keyboard.press('Escape');
    }
  }
  await expect
    .poll(async () => (await readState<{ activeModal?: string }>(page))?.activeModal, { timeout: 6000 })
    .toBe('victory');
  await page.locator('[data-el="victory-btn"]').click();
  await expect
    .poll(async () => (await readState<{ activeModal?: string }>(page))?.activeModal, { timeout: 6000 })
    .toBe('none');

  // 6) Reload '/' (normal mode) -> Continue Journey -> verify full V4.0 save continuity!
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
          roomId?: string;
          endingId?: string | null;
          defeatedBosses?: string[];
          story?: { maxUnlockedTier: number; l07Choice: string };
        }>(page);
        return s?.scene === 'RoomScene'
          ? {
              roomId: s.roomId,
              endingId: s.endingId,
              bossCount: s.defeatedBosses?.length ?? 0,
              maxTier: s.story?.maxUnlockedTier,
              choice: s.story?.l07Choice,
            }
          : null;
      },
      { timeout: 20_000 },
    )
    .toEqual({
      roomId: 'C01_CROWN_DOWNLINK',
      endingId: 'new_covenant',
      bossCount: 5,
      maxTier: 3,
      choice: 'restore',
    });

  // Confirm raw localStorage has schemaVersion 4.0 and discoveredRooms
  const rawSave = await page.evaluate((k) => window.localStorage.getItem(k), SAVE_STORAGE_KEY);
  expect(rawSave).not.toBeNull();
  const parsed = JSON.parse(rawSave!) as {
    schemaVersion?: string;
    discoveredRooms?: string[];
    defeatedBosses?: string[];
    endingId?: string | null;
  };
  expect(parsed.schemaVersion).toBe('4.0');
  expect(parsed.endingId).toBe('new_covenant');
  expect(parsed.defeatedBosses?.length).toBe(5);
  expect(parsed.discoveredRooms).toEqual(
    expect.arrayContaining([
      'H01_BELLWETHER_HUB',
      'B01_WARDEN_ARENA',
      'L07_RELAY_CONTROL',
      'L08_SHORTCUT_LIFT',
      'F03_PUMP_CONDUIT',
      'G01_ORCHARD_CANOPY',
      'A04_HIGH_VIADUCT',
      'C01_CROWN_DOWNLINK',
    ]),
  );

  monitors.assertClean();
});

async function assertMobileTouchLayoutClean(
  page: Page,
  width: number,
  height: number,
  options: { checkModalBounds?: boolean; sceneKind: 'title' | 'gameplay' | 'modal' } = { sceneKind: 'gameplay' },
): Promise<void> {
  await assertViewportAndImagesClean(page, width, height, { checkModalBounds: options.checkModalBounds });

  const check = await page.evaluate((sceneKind) => {
    const overlaps = (a: DOMRect, b: DOMRect): boolean => {
      if (a.width <= 0 || a.height <= 0 || b.width <= 0 || b.height <= 0) return false;
      const xOverlap = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const yOverlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      return xOverlap > 1 && yOverlap > 1;
    };

    const vitals = document.querySelector<HTMLElement>('.ag-vitals');
    const zone = document.querySelector<HTMLElement>('.ag-zone-cluster');
    const hudOverlap = vitals && zone ? overlaps(vitals.getBoundingClientRect(), zone.getBoundingClientRect()) : false;

    const clippedControls: string[] = [];
    for (const el of Array.from(
      document.querySelectorAll<HTMLElement>(
        '.ag-title-cta, .ag-title-continue, .ag-title-lab-btn, .ag-icon-btn, [data-testid="touch-joystick"], [data-testid="touch-actions"] .ag-touch-btn',
      ),
    )) {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      if (el.closest('.ag-touch-layer.is-hidden')) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.left < -1 || r.top < -1 || r.right > window.innerWidth + 1 || r.bottom > window.innerHeight + 1) {
        clippedControls.push(
          `${el.dataset.testid ?? el.textContent?.trim() ?? 'btn'}(${Math.round(r.left)},${Math.round(r.top)}..${Math.round(r.right)},${Math.round(r.bottom)})`,
        );
      }
    }

    let titleIssues: string[] = [];
    if (sceneKind === 'title') {
      const pedestal = document.querySelector<HTMLElement>('.ag-title-pedestal-plate');
      if (!pedestal || pedestal.getBoundingClientRect().width <= 0 || pedestal.getBoundingClientRect().height <= 0) {
        titleIssues.push('hero pedestal preview missing on mobile title');
      }
      const sub = document.querySelector<HTMLElement>('.ag-title-sub');
      const panel = document.querySelector<HTMLElement>('.ag-title-panel');
      if (sub && panel && overlaps(sub.getBoundingClientRect(), panel.getBoundingClientRect())) {
        titleIssues.push('title subtitle overlaps class selection panel');
      }
      const visibleText = document.body.innerText;
      if (visibleText.includes('[A·D') || visibleText.includes('[Q]')) {
        titleIssues.push(`keycap leak detected on mobile title: ${visibleText.slice(0, 120)}`);
      }
    }

    let touchIssues: string[] = [];
    const visibleTouchLayers = document.querySelectorAll('[data-testid="touch-controls"].is-visible').length;
    if (sceneKind === 'gameplay') {
      if (visibleTouchLayers !== 1) {
        touchIssues.push(`expected 1 visible touch-controls layer, got ${visibleTouchLayers}`);
      }
      const joy = document.querySelector<HTMLElement>('[data-testid="touch-joystick"]');
      const actions = document.querySelector<HTMLElement>('[data-testid="touch-actions"]');
      if (!joy || !actions) {
        touchIssues.push('missing touch-joystick or touch-actions');
      } else {
        const jr = joy.getBoundingClientRect();
        if (jr.width < 44 || jr.height < 44) {
          touchIssues.push(`joystick hit target too small: ${jr.width}x${jr.height}`);
        }
        const btns = Array.from(actions.querySelectorAll<HTMLElement>('.ag-touch-btn'));
        if (btns.length < 7) {
          touchIssues.push(`expected >= 7 touch action buttons, got ${btns.length}`);
        }
        for (const b of btns) {
          const br = b.getBoundingClientRect();
          if (br.width < 44 || br.height < 44) {
            touchIssues.push(`button ${b.dataset.touchAction} hit target < 44px (${br.width}x${br.height})`);
          }
        }
        if (overlaps(jr, actions.getBoundingClientRect())) {
          touchIssues.push('joystick overlaps action cluster');
        }
        if (vitals && overlaps(jr, vitals.getBoundingClientRect())) {
          touchIssues.push('joystick overlaps HUD vitals');
        }
        if (zone && overlaps(actions.getBoundingClientRect(), zone.getBoundingClientRect())) {
          touchIssues.push('touch actions overlap HUD zone cluster');
        }
      }
    } else if (sceneKind === 'modal') {
      if (visibleTouchLayers !== 0) {
        touchIssues.push(`touch-controls leaked over open modal (${visibleTouchLayers})`);
      }
    }

    return { hudOverlap, clippedControls, titleIssues, touchIssues };
  }, options.sceneKind);

  expect(check.hudOverlap, 'HUD vitals and zone cluster must not overlap').toBe(false);
  expect(check.clippedControls, `Clipped controls: ${check.clippedControls.join(', ')}`).toEqual([]);
  expect(check.titleIssues, `Mobile title layout issues: ${check.titleIssues.join('; ')}`).toEqual([]);
  expect(check.touchIssues, `Mobile touch UI issues: ${check.touchIssues.join('; ')}`).toEqual([]);
}

test('7. Mobile Portrait (390x844, 360x800), Tablet (768x1024) & Mobile Landscape (844x390) Viewports + Floating Touch UI', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const mobileCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await mobileCtx.newPage();
  const monitors = attachStrictMonitors(page);

  try {
    for (const vp of [
      { width: 390, height: 844, slug: 'mobile_portrait_390x844', fullModalPass: true },
      { width: 844, height: 390, slug: 'mobile_landscape_844x390', fullModalPass: true },
      { width: 360, height: 800, slug: 'mobile_small_360x800', fullModalPass: false },
      { width: 768, height: 1024, slug: 'tablet_portrait_768x1024', fullModalPass: false },
    ] as const) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/');
      await expect
        .poll(async () => (await readState<{ scene?: string }>(page))?.scene, { timeout: 20_000 })
        .toBe('TitleClassSelectScene');
      await assertBundledFontsLoaded(page);
      expect((await readState<{ touchUiVisible?: boolean }>(page))?.touchUiVisible).toBe(true);
      await assertMobileTouchLayoutClean(page, vp.width, vp.height, { sceneKind: 'title' });

      if (vp.fullModalPass) {
        if (vp.width === 844 && vp.height === 390) {
          const startRect = await page.locator('[data-testid="btn-start-journey"]').boundingBox();
          expect(startRect, 'Start Journey CTA must be visible on 844x390').not.toBeNull();
          expect(startRect!.y + startRect!.height).toBeLessThanOrEqual(386);
        }
        await page.screenshot({ path: path.join(SCREENSHOT_DIR, `19_title_${vp.slug}.png`) });
        await page.locator('[data-testid="btn-title-settings"]').tap();
        await expect(page.locator('.ag-modal-backdrop.is-open')).toBeVisible();
        await assertMobileTouchLayoutClean(page, vp.width, vp.height, { checkModalBounds: true, sceneKind: 'modal' });
        await page.locator('.ag-modal-backdrop.is-open [data-el="close-btn"]').tap();
        await expect(page.locator('.ag-modal-backdrop.is-open')).toHaveCount(0);
      }

      await page.locator('[data-testid="btn-start-journey"]').tap();
      await expect
        .poll(async () => (await readState<{ roomId?: string }>(page))?.roomId, { timeout: 20_000 })
        .toBe('H01_BELLWETHER_HUB');
      await waitForSimTicks(page, 10);
      expect((await readState<{ touchUiVisible?: boolean }>(page))?.touchUiVisible).toBe(true);
      await assertMobileTouchLayoutClean(page, vp.width, vp.height, { sceneKind: 'gameplay' });

      if (vp.fullModalPass) {
        await page.screenshot({ path: path.join(SCREENSHOT_DIR, `20_hub_${vp.slug}.png`) });

        // EquipmentModal via mobile HUD button
        await page.locator('[data-el="equip-btn"]').tap();
        await expect
          .poll(async () => (await readState<{ activeModal?: string }>(page))?.activeModal, { timeout: 6000 })
          .toBe('equipment');
        await assertMobileTouchLayoutClean(page, vp.width, vp.height, { checkModalBounds: true, sceneKind: 'modal' });
        await assertEquipmentModalCardsClean(page);
        await page.locator('.ag-modal-backdrop.is-open [data-el="close-btn"]').tap();
        await expect
          .poll(async () => (await readState<{ activeModal?: string }>(page))?.activeModal, { timeout: 6000 })
          .toBe('none');
        await waitForSimTicks(page, 12);

        // WorldMapModal via mobile HUD button
        await page.locator('[data-el="map-btn"]').tap();
        await expect
          .poll(async () => (await readState<{ activeModal?: string }>(page))?.activeModal, { timeout: 6000 })
          .toBe('world_map');
        await assertMobileTouchLayoutClean(page, vp.width, vp.height, { checkModalBounds: true, sceneKind: 'modal' });
        await page.locator('.ag-modal-backdrop.is-open [data-el="close-btn"]').tap();
        await expect
          .poll(async () => (await readState<{ activeModal?: string }>(page))?.activeModal, { timeout: 6000 })
          .toBe('none');
        await waitForSimTicks(page, 12);

        // AltarModal (H01 Altar at x=816) via contextual touch interact pill
        await walkToX(page, 816, 26, 12_000);
        const touchInteract = page.locator('[data-testid="touch-interact"]');
        await expect(touchInteract).toBeVisible({ timeout: 6000 });
        const pillBox = await touchInteract.boundingBox();
        expect(pillBox).not.toBeNull();
        await page.touchscreen.tap(pillBox!.x + pillBox!.width * 0.5, pillBox!.y + pillBox!.height * 0.5);
        await expect
          .poll(async () => (await readState<{ activeModal?: string }>(page))?.activeModal, { timeout: 6000 })
          .toBe('altar');
        await assertMobileTouchLayoutClean(page, vp.width, vp.height, { checkModalBounds: true, sceneKind: 'modal' });
        await page.locator('[data-tab="circuit"]').tap();
        await assertMobileTouchLayoutClean(page, vp.width, vp.height, { checkModalBounds: true, sceneKind: 'modal' });
        await page.locator('.ag-altar-backdrop.is-open [data-el="close-btn"]').tap();
        await expect
          .poll(async () => (await readState<{ activeModal?: string }>(page))?.activeModal, { timeout: 6000 })
          .toBe('none');
      }
    }

    const mobileAudio = (await readAudio(page))!;
    expect(mobileAudio.contextState).toBe('running');
    expect(mobileAudio.bgmTransitions.length).toBeGreaterThan(0);
    expect(mobileAudio.sfxCount).toBeGreaterThan(0);

    monitors.assertClean();
  } finally {
    await mobileCtx.close();
  }
});

test('8. Full Gamepad UI Navigation Across Title, Settings, Equipment, WorldMap, Dialogue & Altar', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const padContext = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const padPage = await padContext.newPage();
  const monitors = attachStrictMonitors(padPage);

  try {
    await padPage.addInitScript(() => {
      const state = {
        connected: true,
        axes: [0, 0, 0, 0],
        pressed: new Set<number>(),
      };

      (window as unknown as Record<string, unknown>).__SET_MOCK_PAD__ = (next: {
        connected?: boolean;
        axes?: number[];
        buttons?: number[];
      }) => {
        if (next.connected !== undefined) state.connected = next.connected;
        if (next.axes) state.axes = next.axes;
        if (next.buttons) state.pressed = new Set(next.buttons);
      };

      const makeBtn = (idx: number) => ({
        pressed: state.pressed.has(idx),
        touched: state.pressed.has(idx),
        value: state.pressed.has(idx) ? 1 : 0,
      });

      Object.defineProperty(navigator, 'getGamepads', {
        configurable: true,
        value: () => {
          if (!state.connected) return [null, null, null, null];
          const buttons = Array.from({ length: 16 }, (_, i) => makeBtn(i));
          return [
            {
              id: 'Mock XInput Standard Gamepad',
              index: 0,
              connected: true,
              mapping: 'standard',
              timestamp: performance.now(),
              axes: state.axes,
              buttons,
              hapticActuators: [],
              vibrationActuator: null,
            },
            null,
            null,
            null,
          ];
        },
      });
    });

    const pressPadButtons = async (buttons: number[], holdMs = 85): Promise<void> => {
      await padPage.evaluate((btns) => {
        const fn = (window as unknown as { __SET_MOCK_PAD__: (v: unknown) => void }).__SET_MOCK_PAD__;
        fn({ connected: true, axes: [0, 0, 0, 0], buttons: btns });
      }, buttons);
      await padPage.waitForTimeout(holdMs);
      await padPage.evaluate(() => {
        const fn = (window as unknown as { __SET_MOCK_PAD__: (v: unknown) => void }).__SET_MOCK_PAD__;
        fn({ connected: true, axes: [0, 0, 0, 0], buttons: [] });
      });
      await padPage.waitForTimeout(65);
    };

    await padPage.goto('http://127.0.0.1:4174/?debug=1');
    await expect
      .poll(async () => (await readState<{ scene?: string }>(padPage))?.scene, { timeout: 20_000 })
      .toBe('TitleClassSelectScene');
    await padPage.waitForTimeout(120);

    // D-pad Right (button 15) moves class from wayfarer_knight -> choir_cleric
    await pressPadButtons([15]);
    await expect
      .poll(async () => (await readState<{ selectedClassId?: string }>(padPage))?.selectedClassId, {
        timeout: 5000,
      })
      .toBe('choir_cleric');

    // Pad X (button 2) opens SettingsModal on Title
    await pressPadButtons([2]);
    await expect(padPage.locator('.ag-modal-backdrop.is-open')).toBeVisible({ timeout: 5000 });
    await expect(padPage.locator('.ag-modal-backdrop.is-open .is-gp-focused')).toHaveCount(1);

    // Pad A (button 0) toggles Mute -> audio.muted becomes true -> Pad B (button 1) closes Settings
    await pressPadButtons([0]);
    await expect.poll(async () => (await readAudio(padPage))?.muted, { timeout: 5000 }).toBe(true);
    await pressPadButtons([0]); // unmute back
    await expect.poll(async () => (await readAudio(padPage))?.muted, { timeout: 5000 }).toBe(false);
    await pressPadButtons([1]);
    await expect(padPage.locator('.ag-modal-backdrop.is-open')).toHaveCount(0);

    // Pad A (button 0) launches journey into H01 Hub
    await pressPadButtons([0]);
    await expect
      .poll(async () => (await readState<{ roomId?: string }>(padPage))?.roomId, { timeout: 20_000 })
      .toBe('H01_BELLWETHER_HUB');
    await waitForSimTicks(padPage, 10);

    // L3 (button 10) opens EquipmentModal -> D-pad navigates -> Pad B (button 1) closes
    await pressPadButtons([10]);
    await expect
      .poll(async () => (await readState<{ activeModal?: string }>(padPage))?.activeModal, { timeout: 6000 })
      .toBe('equipment');
    await expect(padPage.locator('.ag-modal-backdrop.is-open .is-gp-focused')).toHaveCount(1);
    await pressPadButtons([13]); // D-pad Down
    await pressPadButtons([1]); // Pad B close
    await expect
      .poll(async () => (await readState<{ activeModal?: string }>(padPage))?.activeModal, { timeout: 6000 })
      .toBe('none');
    await waitForSimTicks(padPage, 12);

    // Select (button 8) opens WorldMapModal -> D-pad navigates -> Pad B closes
    await pressPadButtons([8]);
    await expect
      .poll(async () => (await readState<{ activeModal?: string }>(padPage))?.activeModal, { timeout: 6000 })
      .toBe('world_map');
    await expect(padPage.locator('.ag-modal-backdrop.is-open .is-gp-focused')).toHaveCount(1);
    await pressPadButtons([1]);
    await expect
      .poll(async () => (await readState<{ activeModal?: string }>(padPage))?.activeModal, { timeout: 6000 })
      .toBe('none');
    await waitForSimTicks(padPage, 12);

    // Walk to Marcus (x=624) -> RT (button 7) opens DialogueOverlay -> Pad A advances -> Pad B closes
    await walkToX(padPage, 624, 34);
    await pressPadButtons([7]);
    await expect
      .poll(async () => (await readState<{ activeModal?: string }>(padPage))?.activeModal, { timeout: 6000 })
      .toBe('dialogue');
    await pressPadButtons([0]);
    await pressPadButtons([1]);
    await expect
      .poll(async () => (await readState<{ activeModal?: string }>(padPage))?.activeModal, { timeout: 6000 })
      .toBe('none');
    await waitForSimTicks(padPage, 12);

    // Walk to H01 Altar (x=816) -> RT (button 7) opens AltarModal -> RB (button 5) cycles tabs -> Pad B closes
    await walkToX(padPage, 816, 26, 12_000);
    await pressPadButtons([7]);
    await expect
      .poll(async () => (await readState<{ activeModal?: string }>(padPage))?.activeModal, { timeout: 6000 })
      .toBe('altar');
    // Cycle RB 4 times: rest -> levelup -> equipment -> travel -> circuit
    for (let i = 0; i < 4; i++) {
      await pressPadButtons([5]);
    }
    await expect(padPage.locator('[data-tab="circuit"]')).toHaveClass(/is-active/);
    // Move focus onto cell (1,0), place wire with Pad A, remove with Pad X (2), close with Pad B (1)
    await pressPadButtons([15]);
    await pressPadButtons([0]);
    await expect(padPage.locator('.ag-wire-counter')).toContainText('1 /');
    await pressPadButtons([2]);
    await expect(padPage.locator('.ag-wire-counter')).toContainText('0 /');
    await pressPadButtons([1]);
    await expect
      .poll(async () => (await readState<{ activeModal?: string }>(padPage))?.activeModal, { timeout: 6000 })
      .toBe('none');
    await waitForSimTicks(padPage, 12);

    // SettingsModal in RoomScene: binding Gamepad Start (button 9) must NOT close SettingsModal via pollUiEdges()
    await pressPadButtons([9]); // Start opens SettingsModal
    await expect
      .poll(async () => (await readState<{ activeModal?: string }>(padPage))?.activeModal, { timeout: 6000 })
      .toBe('settings');
    await padPage.locator('[data-action="pause"] button.ag-tool-btn').click();
    await padPage.waitForTimeout(160);
    await pressPadButtons([9]); // bind Start (button 9) to pause while listening
    await expect
      .poll(async () => (await readState<{ activeModal?: string }>(padPage))?.activeModal, { timeout: 4000 })
      .toBe('settings');
    await expect(padPage.locator('[data-action="pause"] .ag-keycap').first()).toHaveText('Start');
    await padPage.getByRole('button', { name: '조작 키 기본값 복원' }).click();
    await expect(padPage.locator('[data-action="pause"] .ag-keycap').first()).toHaveText('Esc');
    await pressPadButtons([1]); // Pad B closes SettingsModal
    await expect
      .poll(async () => (await readState<{ activeModal?: string }>(padPage))?.activeModal, { timeout: 6000 })
      .toBe('none');
    await waitForSimTicks(padPage, 12);

    // DialogueOverlay L07 post-choice Gamepad focus carryover regression check
    await padPage.evaluate(() => {
      const win = window as unknown as {
        __AFTERGLOW_DEBUG__?: { warpToRoom: (roomId: string, doorId?: string) => boolean };
      };
      win.__AFTERGLOW_DEBUG__?.warpToRoom('L07_RELAY_CONTROL', 'west_arena');
    });
    await expect
      .poll(async () => (await readState<{ roomId?: string }>(padPage))?.roomId, { timeout: 10_000 })
      .toBe('L07_RELAY_CONTROL');
    await walkToX(padPage, 720, 26);
    await pressPadButtons([7]); // RT opens L07 DialogueOverlay
    await expect
      .poll(async () => (await readState<{ activeModal?: string }>(padPage))?.activeModal, { timeout: 6000 })
      .toBe('dialogue');
    for (let i = 0; i < 6; i++) {
      if (await padPage.locator('.ag-choice-card.is-restore').isVisible()) break;
      await pressPadButtons([0]);
    }
    await expect(padPage.locator('.ag-choice-card.is-restore')).toBeVisible({ timeout: 5000 });
    await pressPadButtons([15]); // Move focus to index 1 (restore)
    await expect(padPage.locator('.ag-choice-card.is-restore')).toHaveClass(/is-gp-focused/);
    await pressPadButtons([0]); // Confirm choice -> enters l07_result
    await expect(padPage.locator('[data-el="next-btn"]')).toBeVisible({ timeout: 5000 });
    await expect(padPage.locator('[data-el="next-btn"]')).toHaveClass(/is-gp-focused/);
    for (let i = 0; i < 6; i++) {
      const s = await readState<{ activeModal?: string }>(padPage);
      if (s?.activeModal === 'victory') break;
      await pressPadButtons([0]);
    }
    await expect
      .poll(async () => (await readState<{ activeModal?: string }>(padPage))?.activeModal, { timeout: 6000 })
      .toBe('victory');
    await expect(padPage.locator('[data-el="victory-btn"]')).toHaveClass(/is-gp-focused/);
    await pressPadButtons([0]);
    await expect
      .poll(async () => (await readState<{ activeModal?: string }>(padPage))?.activeModal, { timeout: 6000 })
      .toBe('none');

    monitors.assertClean();
  } finally {
    await padContext.close();
  }
});

test('9. Mobile Touch Interactions: Pointer Joystick, Jump-Hold Buoyancy (isFloating), Attack/Dodge, Korean Interact Pill & Audio (hasTouch)', async ({
  browser,
}) => {
  test.setTimeout(150_000);
  const touchCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await touchCtx.newPage();
  const cdp = await touchCtx.newCDPSession(page);
  const monitors = attachStrictMonitors(page);

  const touchDragJoystick = async (dirX: -1 | 1, durationMs: number): Promise<void> => {
    const box = await page.locator('[data-testid="touch-joystick"]').boundingBox();
    expect(box).not.toBeNull();
    const cx = box!.x + box!.width * 0.5;
    const cy = box!.y + box!.height * 0.5;
    const tx = cx + dirX * box!.width * 0.36;
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: cx, y: cy, id: 1 }],
    });
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: tx, y: cy, id: 1 }],
    });
    await page.waitForTimeout(durationMs);
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    });
  };

  const touchWalkToX = async (targetX: number, tolerancePx = 28, maxMs = 15_000): Promise<number> => {
    const box = await page.locator('[data-testid="touch-joystick"]').boundingBox();
    expect(box).not.toBeNull();
    const cx = box!.x + box!.width * 0.5;
    const cy = box!.y + box!.height * 0.5;
    const start = Date.now();
    let heldDir: -1 | 0 | 1 = 0;

    try {
      while (Date.now() - start < maxMs) {
        const x = (await readState<{ player: { x: number } }>(page))?.player?.x;
        if (typeof x === 'number') {
          const diff = targetX - x;
          if (Math.abs(diff) <= tolerancePx) {
            if (heldDir !== 0) {
              await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
              heldDir = 0;
              await page.waitForTimeout(240);
              continue;
            }
            return x;
          }
          const dir: -1 | 1 = diff > 0 ? 1 : -1;
          if (Math.abs(diff) < 120) {
            if (heldDir !== 0) {
              await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
              heldDir = 0;
              await page.waitForTimeout(220);
              continue;
            }
            const tx = cx + dir * box!.width * 0.36;
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy, id: 1 }] });
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: tx, y: cy, id: 1 }] });
            await page.waitForTimeout(45);
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
            await page.waitForTimeout(200);
            continue;
          }
          if (heldDir !== dir) {
            if (heldDir !== 0) {
              await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
            }
            const tx = cx + dir * box!.width * 0.36;
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy, id: 1 }] });
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: tx, y: cy, id: 1 }] });
            heldDir = dir;
          }
        }
        await page.waitForTimeout(35);
      }
    } finally {
      if (heldDir !== 0) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      }
    }
    return (await readState<{ player: { x: number } }>(page))?.player?.x ?? Number.NaN;
  };

  const touchHoldAction = async (testId: string, holdMs: number, pollFloating = false): Promise<boolean> => {
    const box = await page.locator(`[data-testid="${testId}"]`).boundingBox();
    expect(box).not.toBeNull();
    const cx = box!.x + box!.width * 0.5;
    const cy = box!.y + box!.height * 0.5;
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: cx, y: cy, id: 2 }],
    });
    let sawFloat = false;
    const start = Date.now();
    try {
      while (Date.now() - start < holdMs) {
        if (pollFloating) {
          const st = await readState<{ isFloating?: boolean }>(page);
          if (st?.isFloating) {
            sawFloat = true;
            break;
          }
        }
        await page.waitForTimeout(30);
      }
    } finally {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchEnd',
        touchPoints: [],
      });
    }
    return sawFloat;
  };

  try {
    await page.goto('/?debug=1');
    await expect
      .poll(async () => (await readState<{ scene?: string }>(page))?.scene, { timeout: 20_000 })
      .toBe('TitleClassSelectScene');
    await page.locator('[data-testid="btn-start-journey"]').tap();
    await expect
      .poll(async () => (await readState<{ roomId?: string }>(page))?.roomId, { timeout: 20_000 })
      .toBe('H01_BELLWETHER_HUB');
    await waitForSimTicks(page, 10);

    // 1. Joystick drag moves player & switches activeDevice to 'touch'
    const startX = (await readState<{ player: { x: number } }>(page))!.player.x;
    await touchDragJoystick(1, 360);
    await expect
      .poll(async () => {
        const s = await readState<{ activeDevice?: string; player: { x: number } }>(page);
        return s ? { dev: s.activeDevice, moved: s.player.x > startX + 24 } : null;
      })
      .toEqual({ dev: 'touch', moved: true });

    // 2. Jump hold post-apex triggers buoyancy (isFloating === true)
    const floated = await touchHoldAction('touch-btn-jump', 5000, true);
    expect(floated, 'Holding touch jump button past apex must activate buoyancy (isFloating === true)').toBe(true);
    await waitForSimTicks(page, 28);

    // 3. Light attack & Dodge touch actions
    await touchHoldAction('touch-btn-light_attack', 70);
    await expect
      .poll(async () => (await readState<{ lastAttackKind?: string }>(page))?.lastAttackKind, { timeout: 3000 })
      .toBe('light');
    await waitForSimTicks(page, 24);

    const preDodgeX = (await readState<{ player: { x: number } }>(page))!.player.x;
    const preSfxCount = (await readAudio(page))?.sfxCount ?? 0;
    await touchHoldAction('touch-btn-dodge', 70);
    await waitForSimTicks(page, 22);
    const postDodgeX = (await readState<{ player: { x: number } }>(page))!.player.x;
    expect(Math.abs(postDodgeX - preDodgeX)).toBeGreaterThan(20);
    expect((await readAudio(page))?.sfxCount ?? 0).toBeGreaterThan(preSfxCount);

    // 4. Walk with touch joystick to Marcus (x=600) -> verify Korean interact pill ('마르쿠스와 대화', no '[E]')
    await touchWalkToX(612, 26, 15_000);
    const interactPill = page.locator('[data-testid="touch-interact"]');
    await expect(interactPill).toBeVisible({ timeout: 5000 });
    const pillBox = await interactPill.boundingBox();
    expect(pillBox, 'Contextual interact pill must stay within 390px viewport').not.toBeNull();
    expect(pillBox!.x).toBeGreaterThanOrEqual(0);
    expect(pillBox!.x + pillBox!.width).toBeLessThanOrEqual(390);
    const marcusText = (await interactPill.innerText()).trim();
    expect(marcusText).toContain('마르쿠스와 대화');
    expect(marcusText).not.toContain('[E]');

    // Tap contextual interact pill via CDP touch -> opens DialogueOverlay & hides touch overlay (zero leakage)
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: pillBox!.x + pillBox!.width * 0.5, y: pillBox!.y + pillBox!.height * 0.5, id: 3 }],
    });
    await page.waitForTimeout(80);
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    });
    await expect
      .poll(async () => (await readState<{ activeModal?: string }>(page))?.activeModal, { timeout: 5000 })
      .toBe('dialogue');
    await expect(page.locator('[data-testid="touch-controls"].is-visible')).toHaveCount(0);
    await page.locator('.ag-dialogue-layer.is-open [data-el="close-btn"]').tap();
    await expect
      .poll(async () => (await readState<{ activeModal?: string }>(page))?.activeModal, { timeout: 5000 })
      .toBe('none');
    await expect(page.locator('[data-testid="touch-controls"].is-visible')).toHaveCount(1);

    // 5. Warp to S01_SERVICE_TUNNEL & walk with touch joystick to Cassian (x=1160) -> verify '카시안과 대화' (proper batchim '과')
    await page.evaluate(() => {
      const win = window as unknown as {
        __AFTERGLOW_DEBUG__?: { warpToRoom: (roomId: string, doorId?: string) => boolean };
      };
      win.__AFTERGLOW_DEBUG__?.warpToRoom('S01_SERVICE_TUNNEL', 'flooded_bulkhead');
    });
    await expect.poll(async () => (await readState<{ roomId?: string }>(page))?.roomId).toBe('S01_SERVICE_TUNNEL');
    await waitForSimTicks(page, 8);
    await touchWalkToX(1170, 32, 15_000);
    await expect(interactPill).toBeVisible({ timeout: 5000 });
    const cassianPillBox = await interactPill.boundingBox();
    expect(cassianPillBox, 'Cassian interact pill must stay within 390px viewport').not.toBeNull();
    expect(cassianPillBox!.x).toBeGreaterThanOrEqual(0);
    expect(cassianPillBox!.x + cassianPillBox!.width).toBeLessThanOrEqual(390);
    const cassianText = (await interactPill.innerText()).trim();
    expect(cassianText).toContain('카시안과 대화');
    expect(cassianText).not.toContain('[E]');

    // 6. Switch to 844x390 landscape and verify touch HUD + joystick/action layout stays clean
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForTimeout(200);
    await assertMobileTouchLayoutClean(page, 844, 390, { sceneKind: 'gameplay' });

    const finalAudio = (await readAudio(page))!;
    expect(finalAudio.contextState).toBe('running');
    expect(finalAudio.bgmTransitions.length).toBeGreaterThan(0);
    expect(finalAudio.sfxCount).toBeGreaterThan(0);

    monitors.assertClean();
  } finally {
    await touchCtx.close();
  }
});
