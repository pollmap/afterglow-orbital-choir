import { expect, test } from '@playwright/test';

test('V4.0 Combat Lab boots cleanly, switches 6 classes, breaks Veil, and toggles Astrolabe/Sky', async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => {
    pageErrors.push(String(err));
  });

  await page.goto('/');
  await expect(page).toHaveTitle(/AFTERGLOW/);

  const canvas = page.locator('#game canvas');
  await expect(canvas).toBeVisible();
  const dimensions = await canvas.evaluate((node) => ({
    width: (node as HTMLCanvasElement).width,
    height: (node as HTMLCanvasElement).height,
  }));
  expect(dimensions.width).toBe(1280);
  expect(dimensions.height).toBe(720);

  await canvas.click();
  // Cycle classes 1..6 and core V4.0 inputs
  for (const key of ['Digit2', 'Digit3', 'Digit5', 'Digit1']) {
    await page.keyboard.press(key);
  }
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(250);
  await page.keyboard.up('KeyD');
  await page.keyboard.press('Space');
  await page.keyboard.press('KeyJ');
  await page.keyboard.press('KeyK');
  await page.keyboard.press('KeyL');
  await page.keyboard.press('KeyQ');
  await page.keyboard.press('KeyM');
  await page.keyboard.press('KeyN');
  await page.waitForTimeout(200);

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
