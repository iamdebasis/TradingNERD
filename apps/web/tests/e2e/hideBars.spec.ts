import type { Page } from '@playwright/test';
import { chartState, expect, openChart, test } from './fixtures';

/**
 * Hiding the symbol's bars, milestone D3c3 (docs/SPEC.md §5.27): the Object tree's eye on the
 * symbol's row hides them; no candles and no price label, the scale as it was; the legend's title
 * grays and a crossed eye there shows them again (TradingView's Help Center, Candles have
 * disappeared from the chart, and its GIF of October 2025). Kept across reloads.
 */

const treePanel = (page: Page) => page.getByRole('complementary', { name: 'Object tree panel' });
const symbolRow = (page: Page) =>
  treePanel(page).getByRole('tree', { name: 'Objects' }).locator('[data-row="symbol"]');
const legend = (page: Page) => page.locator('[data-book]');

async function openTree(page: Page): Promise<void> {
  await page
    .getByRole('navigation', { name: 'Panels' })
    .getByRole('button', { name: 'Object tree and data window' })
    .click();
  await expect(treePanel(page)).toBeVisible();
}

/** How many of the chart pane's pixels are the up candles' exact green (#089981). */
async function greenPixels(page: Page): Promise<number> {
  const pane = await page.getByRole('main', { name: 'Chart' }).boundingBox();
  if (!pane) throw new Error('no chart');
  const shot = await page.screenshot({
    clip: { x: pane.x, y: pane.y + 40, width: pane.width - 80, height: pane.height - 80 },
  });
  return page.evaluate(
    async (bytes) => {
      const blob = new Blob([new Uint8Array(bytes)], { type: 'image/png' });
      const bitmap = await createImageBitmap(blob);
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext('2d');
      if (!context) return -1;
      context.drawImage(bitmap, 0, 0);
      const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
      let count = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] === 8 && data[i + 1] === 153 && data[i + 2] === 129) count++;
      }
      return count;
    },
    [...shot],
  );
}

test('hides the bars from the symbol’s row: no candles, no price label, the scale as it was', async ({
  page,
}) => {
  const before = await openChart(page);
  expect(before.seriesVisible).toBe(true);
  expect(before.lastPriceLabel).not.toBeNull();
  expect(await greenPixels(page)).toBeGreaterThan(100);
  await openTree(page);
  await symbolRow(page).hover();
  await symbolRow(page).getByRole('button', { name: 'Hide' }).click();

  await expect.poll(async () => (await chartState(page)).seriesVisible).toBe(false);
  const hidden = await chartState(page);
  expect(hidden.lastPriceLabel).toBeNull();
  expect(hidden.priceRange).toEqual(before.priceRange);
  expect(await greenPixels(page)).toBe(0);
  // The row grays, its crossed eye shown without the pointer.
  await page.mouse.move(2, 2);
  await expect(symbolRow(page)).toHaveAttribute('data-hidden', 'true');
  await expect(symbolRow(page).getByRole('button', { name: 'Show' })).toBeVisible();
  // The legend: its title grayed, no OHLC, a crossed eye.
  await expect(legend(page)).toHaveAttribute('data-series-hidden', 'true');
  await expect(legend(page).locator('[data-field="open"]')).toBeHidden();
  await expect(legend(page).getByRole('button', { name: 'Show' })).toBeVisible();
});

test('keeps the bars hidden across a reload; the legend’s eye shows them again', async ({
  page,
}) => {
  await openChart(page);
  await openTree(page);
  await symbolRow(page).hover();
  await symbolRow(page).getByRole('button', { name: 'Hide' }).click();
  await expect.poll(async () => (await chartState(page)).seriesVisible).toBe(false);

  await page.reload();
  await openChart(page);
  await expect.poll(async () => (await chartState(page)).seriesVisible).toBe(false);
  expect((await chartState(page)).lastPriceLabel).toBeNull();

  await legend(page).getByRole('button', { name: 'Show' }).click();
  await expect.poll(async () => (await chartState(page)).seriesVisible).toBe(true);
  await expect.poll(async () => (await chartState(page)).lastPriceLabel).not.toBeNull();
  await expect(legend(page)).not.toHaveAttribute('data-series-hidden', /.*/);
  await expect(legend(page).locator('[data-field="open"]')).toBeVisible();
  expect(await greenPixels(page)).toBeGreaterThan(100);
});
