import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { expect, openChart, settle, test } from './fixtures';

/**
 * Visual regression (docs/SPEC.md §9): the main screens, against approved screenshots in
 * visual.spec.ts-snapshots/. A change meant to alter them updates them with
 * `pnpm exec playwright test visual --update-snapshots`; look at the new images before
 * committing them. Element shots are at the Retina scale the app is built for.
 */
const DEVICE = { scale: 'device' } as const;

/**
 * A popup's shot, with the app hidden behind it (popup-only.css). Playwright crops an element's
 * screenshot at whole CSS pixels around its box (`enclosingIntRect`, 1.64.1), so a popup at a
 * fraction of a pixel took in a sliver of the chart behind it, and its shot failed whenever the
 * chart moved: the interval menu's and the Gestures popup's on the Mac on 2026-11-28, after the
 * drawings toolbar moved the chart. Now a popup's shot changes only when the popup does.
 */
const POPUP = {
  ...DEVICE,
  stylePath: fileURLToPath(new URL('./popup-only.css', import.meta.url)),
};

const watchlist = (page: Page) => page.getByRole('complementary', { name: 'Watchlist' });
const chart = (page: Page) => page.getByRole('main', { name: 'Chart' });
const toolbar = (page: Page) => page.getByRole('banner');

async function openQuiet(page: Page) {
  await openChart(page);
  await page.mouse.move(2, 2); // nothing hovered
  await settle(page);
}

test('the chart page', async ({ page }) => {
  await openQuiet(page);
  await expect(page).toHaveScreenshot('chart-page.png');
});

test('the crosshair on a bar, the legend following it', async ({ page }) => {
  await openQuiet(page);
  const pane = await chart(page).boundingBox();
  if (!pane) throw new Error('no chart');
  await page.mouse.move(pane.x + 900, pane.y + 400);
  await settle(page);
  await expect(chart(page)).toHaveScreenshot('crosshair.png', DEVICE);
});

test('a watchlist row under the mouse', async ({ page }) => {
  await openQuiet(page);
  await watchlist(page).getByRole('button', { name: 'LINKUSDT', exact: true }).hover();
  await expect(watchlist(page)).toHaveScreenshot('watchlist-hover.png', DEVICE);
});

test('flagged rows, and the flag colors open on one', async ({ page, market }) => {
  market.flags = {
    flags: {
      'BINANCE:XRPUSDT': 'red',
      'BINANCE:LINKUSDT': 'blue',
      'BINANCE:ARBUSDT': 'green',
      'BINANCE:MANAUSDT': 'yellow',
      'BINANCE:DASHUSDT': 'purple',
      'BINANCE:OPUSDT': 'cyan',
      'BINANCE:TIAUSDT': 'pink',
    },
    lastColor: 'red',
  };
  await openQuiet(page);
  await watchlist(page).getByRole('button', { name: 'ARBUSDT: Green flag' }).hover();
  await expect(page.getByRole('group', { name: 'Flag color' })).toBeVisible();
  const panel = await watchlist(page).boundingBox();
  if (!panel) throw new Error('no watchlist');
  await expect(page).toHaveScreenshot('watchlist-flags.png', {
    ...DEVICE,
    clip: { x: panel.x, y: panel.y, width: panel.width, height: 400 },
  });
});

test("a row's right-click menu", async ({ page, market }) => {
  market.flags = { flags: { 'BINANCE:LINKUSDT': 'red' }, lastColor: 'red' };
  await openQuiet(page);
  await watchlist(page).getByRole('button', { name: 'LINKUSDT', exact: true }).click({
    button: 'right',
  });
  await page.mouse.move(2, 2);
  await expect(page.getByRole('menu', { name: 'Symbol actions' })).toHaveScreenshot(
    'watchlist-row-menu.png',
    POPUP,
  );
});

test("the watchlist's ⋯ menu", async ({ page }) => {
  await openQuiet(page);
  await watchlist(page).getByRole('button', { name: 'More' }).click();
  await expect(page.getByRole('menu', { name: 'Watchlist options' })).toHaveScreenshot(
    'watchlist-menu.png',
    POPUP,
  );
});

test('the interval menu', async ({ page }) => {
  await openQuiet(page);
  await toolbar(page).getByRole('button', { name: 'Interval menu', exact: true }).click();
  await page.mouse.move(2, 2);
  await expect(page.getByRole('region', { name: 'Interval menu' })).toHaveScreenshot(
    'interval-menu.png',
    POPUP,
  );
});

test('the Gestures popup', async ({ page }) => {
  await openQuiet(page);
  await toolbar(page).getByRole('button', { name: 'Gestures' }).click();
  await page.mouse.move(2, 2);
  await expect(page.getByRole('region', { name: 'Gestures' })).toHaveScreenshot(
    'gestures-popup.png',
    POPUP,
  );
});

test('the custom interval dialog', async ({ page }) => {
  await openQuiet(page);
  await toolbar(page).getByRole('button', { name: 'Interval menu', exact: true }).click();
  await page
    .getByRole('region', { name: 'Interval menu' })
    .getByRole('button', { name: 'Add custom interval…', exact: true })
    .click();
  await expect(page.getByRole('dialog', { name: 'Add custom interval' })).toHaveScreenshot(
    'custom-interval.png',
    DEVICE,
  );
});

test('Add symbol: XRP on every exchange, one group opened', async ({ page }) => {
  await openQuiet(page);
  await watchlist(page).getByRole('button', { name: 'Add symbol' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add symbol' });
  await dialog.getByRole('combobox').fill('XRP');
  const xrp = dialog.locator('[role="option"][data-symbol="BINANCE:XRPUSDT"]');
  await xrp.getByRole('button', { name: /Show the exchanges/ }).click();
  await page.mouse.move(2, 2);
  await expect(dialog).toHaveScreenshot('add-symbol.png', DEVICE);
});

test('symbol search from the chart', async ({ page }) => {
  await openQuiet(page);
  await page.getByRole('button', { name: 'Symbol search: XRPUSDT' }).click();
  const dialog = page.getByRole('dialog', { name: 'Symbol search' });
  await expect(dialog.getByRole('option').first()).toBeVisible();
  await page.mouse.move(2, 2);
  await expect(dialog).toHaveScreenshot('symbol-search.png', DEVICE);
});

test('an exchange outage, in the legend', async ({ page, market }) => {
  await openQuiet(page);
  await market.sendBarsState('reconnecting');
  const legend = page.locator('[data-book]');
  await expect(legend).toHaveAttribute('data-status', 'reconnecting');
  await expect(legend).toHaveScreenshot('legend-reconnecting.png', DEVICE);
});

test('the coin logo prompt', async ({ page, market }) => {
  market.logoStatus = { ...market.logoStatus, promptDismissed: false };
  await openQuiet(page);
  await expect(page.getByRole('dialog', { name: 'Coin logos' })).toHaveScreenshot(
    'logo-prompt.png',
    DEVICE,
  );
});
