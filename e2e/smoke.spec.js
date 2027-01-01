import { test, expect } from '@playwright/test';

// Collects anything that would show up red in the browser console.
function watchErrors(page) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
  });
  page.on('requestfailed', (req) => errors.push(`request failed: ${req.url()}`));
  return errors;
}

test('page loads with no console errors and the core controls wired', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./');

  await expect(page.locator('h1')).toHaveText("Conway's Game of Life");
  for (const id of ['board', 'play', 'step', 'random', 'clear', 'generation', 'population', 'library']) {
    await expect(page.locator(`#${id}`), `#${id}`).toBeAttached();
  }
  await expect(page.locator('#status-text')).toHaveText('Paused');
  await expect(page.locator('#generation')).toHaveText('0');
  // The pattern library is filled in by script, so an empty list means main.js did not run.
  await expect(page.locator('#library > *').first()).toBeAttached();

  expect(errors).toEqual([]);
});

test('Randomize then Step advances the generation and shows a population', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./');

  await page.locator('#random').click();
  await expect(page.locator('#population')).not.toHaveText('0');
  await page.locator('#step').click();
  await expect(page.locator('#generation')).toHaveText('1');

  expect(errors).toEqual([]);
});

test('Play runs the simulation and Pause stops it', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./');
  await page.locator('#random').click();

  await page.locator('#play').click();
  await expect(page.locator('#status-text')).not.toHaveText('Paused');
  await expect
    .poll(async () => Number(await page.locator('#generation').textContent()))
    .toBeGreaterThan(1);

  await page.locator('#play').click();
  await expect(page.locator('#status-text')).toHaveText('Paused');

  expect(errors).toEqual([]);
});

test('Clear empties the board', async ({ page }) => {
  await page.goto('./');
  await page.locator('#random').click();
  await expect(page.locator('#population')).not.toHaveText('0');

  await page.locator('#clear').click();
  await expect(page.locator('#population')).toHaveText('0');
});

test('Help and Share dialogs open and close', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./');

  await page.locator('#help-open').click();
  await expect(page.locator('#help')).toBeVisible();
  await page.locator('#help-close').click();
  await expect(page.locator('#help')).toBeHidden();

  await page.locator('#share-open').click();
  await expect(page.locator('#share')).toBeVisible();
  await page.locator('#share-close').click();
  await expect(page.locator('#share')).toBeHidden();

  expect(errors).toEqual([]);
});
