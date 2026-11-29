import type { Locator, Page } from '@playwright/test';
import { type Bar, type Drawing, newDrawing } from '@tradingnerd/core';
import { chartBars, chartState, expect, openChart, test } from './fixtures';

/**
 * "Manage layout drawings", milestone D3c3 (docs/SPEC.md §5.27): opened from the Object tree's
 * toolbar; every symbol with drawings, most first, each with its count; a symbol opened lists its
 * drawings with their name and last change, sorted by its menu; "Remove all drawings for this
 * symbol" asks "Remove drawings?" first, "Remove drawing" doesn't; another symbol's drawings go at
 * the gateway, the chart's own as an edit undo brings back. The dates are read in Paris, as
 * TradingView's image writes them ("GMT+1").
 */

test.use({ timezoneId: 'Europe/Paris' });

const SYMBOL = 'BINANCE:XRPUSDT';
const BTC = 'BINANCE:BTCUSDT';
const AAPL = 'NASDAQ:AAPL';
const NOV_18 = Date.UTC(2026, 10, 18, 10, 19);
const NOV_20 = Date.UTC(2026, 10, 20, 8, 5);

interface DrawingsDebug {
  drawings: Drawing[];
}

type DebugWindow = {
  __tradingNerd?: { chart: { debugDrawings(): DrawingsDebug } | null };
};

async function drawingsOf(page: Page): Promise<Drawing[]> {
  const state = await page.evaluate(
    () => (window as unknown as DebugWindow).__tradingNerd?.chart?.debugDrawings() ?? null,
  );
  if (!state) throw new Error('The chart is not mounted');
  return state.drawings;
}

/** A trend line somewhere on another symbol's chart: only its id, name and time matter here. */
const elsewhere = (id: string, name: string, modified: number | null): Drawing => ({
  ...newDrawing(id, 'trend-line', [
    { time: 1_700_000_000, price: 10 },
    { time: 1_700_086_400, price: 11 },
  ]),
  name,
  modified,
});

/** The chart's symbol with two drawings, BTC with three and AAPL with one. */
async function openWithLayout(page: Page, market: { drawings: Map<string, Drawing[]> }) {
  await openChart(page);
  const bars = await chartBars(page);
  const state = await chartState(page);
  const range = state.logicalRange;
  const prices = state.priceRange;
  if (!range || !prices) throw new Error('The chart has no range yet');
  const bar = (share: number) => bars[Math.round(range.from + (range.to - range.from) * share)];
  const price = (share: number) => prices.from + (prices.to - prices.from) * share;
  const line = (id: string, a: number, b: number) =>
    newDrawing(id, 'horizontal-line', [{ time: (bar(a) as Bar).time, price: price(b) }]);
  market.drawings.set(SYMBOL, [line('a', 0.3, 0.3), line('b', 0.6, 0.7)]);
  market.drawings.set(BTC, [
    elsewhere('x', 'Support', NOV_18),
    elsewhere('y', '', NOV_20),
    elsewhere('z', 'Alpha', null),
  ]);
  market.drawings.set(AAPL, [elsewhere('q', '', NOV_18)]);
  await page.reload();
  await openChart(page);
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(2);
}

const treePanel = (page: Page) => page.getByRole('complementary', { name: 'Object tree panel' });

async function openDialog(page: Page): Promise<Locator> {
  const panel = treePanel(page);
  if (!(await panel.isVisible())) {
    await page
      .getByRole('navigation', { name: 'Panels' })
      .getByRole('button', { name: 'Object tree and data window' })
      .click();
  }
  await panel.getByRole('button', { name: 'Manage layout drawings' }).click();
  const dialog = page.getByRole('dialog', { name: 'Manage layout drawings' });
  await expect(dialog).toBeVisible();
  return dialog;
}

const symbolRow = (dialog: Locator, symbol: string) =>
  dialog.locator(`[data-symbol="${symbol}"]`).locator('[class*="symbolRow"]');
const drawingNames = (dialog: Locator, symbol: string) =>
  dialog.locator(`[data-symbol="${symbol}"] [data-id] [class*="_name_"]`);

test('lists every symbol with drawings, most first, with its count, from the Object tree', async ({
  page,
  market,
}) => {
  await openWithLayout(page, market);
  const dialog = await openDialog(page);
  await expect(dialog.locator('[data-symbol]')).toHaveCount(3);
  const symbols = await dialog
    .locator('[data-symbol]')
    .evaluateAll((items) => items.map((item) => item.getAttribute('data-symbol')));
  expect(symbols).toEqual([BTC, SYMBOL, AAPL]);
  await expect(symbolRow(dialog, BTC)).toContainText('3 drawings');
  await expect(symbolRow(dialog, SYMBOL)).toContainText('2 drawings');
  await expect(symbolRow(dialog, AAPL)).toContainText('1 drawing');
  // One chart and one layout here: no sync tabs.
  await expect(dialog.getByText('Synced in layout')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('opens a symbol: its drawings by name and last change, newest first, sorted by its menu', async ({
  page,
  market,
}) => {
  await openWithLayout(page, market);
  let dialog = await openDialog(page);
  await symbolRow(dialog, BTC)
    .getByRole('button', { name: /BINANCE:BTCUSDT/ })
    .click();
  await expect(drawingNames(dialog, BTC)).toHaveText(['Trendline', 'Support', 'Alpha']);
  const support = dialog.locator(`[data-symbol="${BTC}"] [data-id="x"]`);
  await expect(support).toContainText('Nov 18, 2026 11:19 GMT+1');
  // Never changed since protocol 19: no date.
  await expect(dialog.locator(`[data-symbol="${BTC}"] [data-id="z"]`)).not.toContainText('GMT');

  await symbolRow(dialog, BTC).hover();
  await symbolRow(dialog, BTC).getByRole('button', { name: 'Sort drawings' }).click();
  const menu = page.getByRole('menu', { name: 'Sort drawings' });
  await expect(menu.getByRole('menuitemradio')).toHaveText([
    'Name (A to Z)',
    'Name (Z to A)',
    'Date modified (oldest first)',
    'Date modified (newest first)',
  ]);
  await expect(
    menu.getByRole('menuitemradio', { name: 'Date modified (newest first)' }),
  ).toHaveAttribute('aria-checked', 'true');
  await menu.getByRole('menuitemradio', { name: 'Name (A to Z)' }).click();
  await expect(drawingNames(dialog, BTC)).toHaveText(['Alpha', 'Support', 'Trendline']);

  // Kept for the next time.
  await dialog.getByRole('button', { name: 'Close' }).click();
  dialog = await openDialog(page);
  await symbolRow(dialog, BTC)
    .getByRole('button', { name: /BINANCE:BTCUSDT/ })
    .click();
  await expect(drawingNames(dialog, BTC)).toHaveText(['Alpha', 'Support', 'Trendline']);
});

test('removes one drawing of another symbol at once, and a whole symbol’s after asking', async ({
  page,
  market,
}) => {
  await openWithLayout(page, market);
  const dialog = await openDialog(page);
  await symbolRow(dialog, BTC)
    .getByRole('button', { name: /BINANCE:BTCUSDT/ })
    .click();
  const support = dialog.locator(`[data-symbol="${BTC}"] [data-id="x"]`);
  await support.hover();
  await support.getByRole('button', { name: 'Remove drawing' }).click();
  await expect(support).toHaveCount(0);
  await expect(symbolRow(dialog, BTC)).toContainText('2 drawings');
  expect(market.drawingRemovals).toEqual([{ symbol: BTC, ids: ['x'] }]);
  expect(market.drawings.get(BTC)?.map((d) => d.id)).toEqual(['y', 'z']);

  await symbolRow(dialog, AAPL).hover();
  await symbolRow(dialog, AAPL)
    .getByRole('button', { name: 'Remove all drawings for this symbol' })
    .click();
  const question = page.getByRole('alertdialog', { name: 'Remove drawings?' });
  await expect(question).toContainText(
    "Doing this will remove 1 drawing on NASDAQ:AAPL. This can't be undone and your drawings will be gone forever.",
  );
  await question.getByRole('button', { name: 'Cancel' }).click();
  await expect(question).toBeHidden();
  expect(market.drawingRemovals).toHaveLength(1);

  await symbolRow(dialog, AAPL).hover();
  await symbolRow(dialog, AAPL)
    .getByRole('button', { name: 'Remove all drawings for this symbol' })
    .click();
  // Escape answers the question, not the dialog under it.
  await page.keyboard.press('Escape');
  await expect(question).toBeHidden();
  await expect(dialog).toBeVisible();
  await symbolRow(dialog, AAPL).hover();
  await symbolRow(dialog, AAPL)
    .getByRole('button', { name: 'Remove all drawings for this symbol' })
    .click();
  await question.getByRole('button', { name: 'Remove' }).click();
  await expect(dialog.locator(`[data-symbol="${AAPL}"]`)).toHaveCount(0);
  expect(market.drawingRemovals.at(-1)).toEqual({ symbol: AAPL, ids: null });
  expect(market.drawings.get(AAPL)).toEqual([]);
});

test('removes the chart’s own drawings as an edit, which undo brings back', async ({
  page,
  market,
}) => {
  await openWithLayout(page, market);
  const dialog = await openDialog(page);
  await symbolRow(dialog, SYMBOL).hover();
  await symbolRow(dialog, SYMBOL)
    .getByRole('button', { name: 'Remove all drawings for this symbol' })
    .click();
  await page
    .getByRole('alertdialog', { name: 'Remove drawings?' })
    .getByRole('button', { name: 'Remove' })
    .click();
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(0);
  await expect(dialog.locator(`[data-symbol="${SYMBOL}"]`)).toHaveCount(0);
  // Saved as the chart's edit, not removed at the gateway.
  expect(market.drawingRemovals).toEqual([]);
  await expect.poll(() => market.drawings.get(SYMBOL)?.length).toBe(0);
  await dialog.getByRole('button', { name: 'Close' }).click();
  await page.keyboard.press('ControlOrMeta+KeyZ');
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(2);
});

test('lists a drawing just drawn with the time of its save', async ({ page, market }) => {
  await openWithLayout(page, market);
  const before = Date.now();
  // A drawing's change saved by the page is stamped as the gateway stamps it.
  const moved = (await drawingsOf(page)).map((d) => d.id);
  expect(moved).toEqual(['a', 'b']);
  await page
    .getByRole('navigation', { name: 'Panels' })
    .getByRole('button', { name: 'Object tree and data window' })
    .click();
  const row = treePanel(page).locator('[data-row="d:a"]');
  await row.hover();
  await row.getByRole('button', { name: 'Lock' }).click();
  await expect
    .poll(() => market.drawings.get(SYMBOL)?.[0]?.modified ?? 0)
    .toBeGreaterThanOrEqual(before);
  const dialog = await openDialog(page);
  await symbolRow(dialog, SYMBOL)
    .getByRole('button', { name: /BINANCE:XRPUSDT/ })
    .click();
  const locked = dialog.locator(`[data-symbol="${SYMBOL}"] [data-id="a"]`);
  await expect(locked).toContainText(/GMT\+1$/);
  // Newest first: the one just locked leads.
  await expect(dialog.locator(`[data-symbol="${SYMBOL}"] [data-id]`).first()).toHaveAttribute(
    'data-id',
    'a',
  );
});
