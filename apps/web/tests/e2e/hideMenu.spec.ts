import type { Locator, Page } from '@playwright/test';
import { type Bar, type Drawing, newDrawing } from '@tradingnerd/core';
import { chartBars, chartState, expect, openChart, test } from './fixtures';

/**
 * The left toolbar's Hide menu, milestone D3c3 (docs/SPEC.md §5.27): the eye's tab opens "Hide
 * drawings", "Hide indicators" and "Hide all" (TradingView's Help Center GIF, November 2024); a
 * choice hides at once, the button lit blue with the mode's badge, a click or ⌘⌥H then showing
 * and hiding that; nothing's own Hide changes; a new drawing brings the drawings back; D1's kept
 * "Hide all drawings" comes back as Hide drawings, on.
 */

const SYMBOL = 'BINANCE:XRPUSDT';

interface DrawingsDebug {
  drawings: Drawing[];
  shapes: { id: string }[];
}

type DebugWindow = {
  __tradingNerd?: { chart: { debugDrawings(): DrawingsDebug } | null };
};

async function drawingsState(page: Page): Promise<DrawingsDebug> {
  const state = await page.evaluate(
    () => (window as unknown as DebugWindow).__tradingNerd?.chart?.debugDrawings() ?? null,
  );
  if (!state) throw new Error('The chart is not mounted');
  return state;
}

const shownCount = async (page: Page) =>
  new Set((await drawingsState(page)).shapes.map((shape) => shape.id)).size;

const toolbarOf = (page: Page) => page.getByRole('navigation', { name: 'Drawing tools' });
const hideButton = (page: Page) =>
  toolbarOf(page).getByRole('button', { name: /^(Hide|Show) (drawings|indicators|all) \(/ });

/** Opens the Hide menu by the eye's tab, which shows while the eye is hovered. */
async function hideMenu(page: Page): Promise<Locator> {
  const tab = toolbarOf(page).getByRole('button', {
    name: 'Hide options',
    exact: true,
    includeHidden: true,
  });
  await tab.locator('..').hover();
  await tab.click();
  const menu = page.getByRole('menu', { name: 'Hide options' });
  await expect(menu).toBeVisible();
  return menu;
}

async function choose(page: Page, item: 'Hide drawings' | 'Hide indicators' | 'Hide all') {
  const menu = await hideMenu(page);
  await menu.getByRole('menuitem', { name: item, exact: true }).click();
  await expect(menu).toBeHidden();
}

/** The chart with a horizontal line stored for its symbol and RSI on it. */
async function openWithLineAndRsi(page: Page, market: { drawings: Map<string, Drawing[]> }) {
  await openChart(page);
  const bars = await chartBars(page);
  const state = await chartState(page);
  const range = state.logicalRange;
  const prices = state.priceRange;
  if (!range || !prices) throw new Error('The chart has no range yet');
  const bar = bars[Math.round((range.from + range.to) / 2)] as Bar;
  market.drawings.set(SYMBOL, [
    newDrawing('a', 'horizontal-line', [{ time: bar.time, price: (prices.from + prices.to) / 2 }]),
  ]);
  await page.reload();
  await openChart(page);
  await page.getByRole('banner').getByRole('button', { name: 'Indicators', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Indicators, metrics, and strategies' });
  await dialog.getByRole('option', { name: 'Relative Strength Index' }).click();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => shownCount(page)).toBe(1);
  await expect
    .poll(async () => (await chartState(page)).indicators.map((i) => [i.kind, i.hidden]))
    .toContainEqual(['rsi', false]);
}

const indicatorsHidden = async (page: Page) =>
  (await chartState(page)).indicators.map((indicator) => indicator.hidden);

test('opens Hide drawings, Hide indicators and Hide all from the eye’s tab', async ({ page }) => {
  await openChart(page);
  await expect(hideButton(page)).toHaveAccessibleName(/^Hide drawings \(/);
  const menu = await hideMenu(page);
  await expect(menu.getByRole('menuitem')).toHaveText([
    'Hide drawings',
    'Hide indicators',
    'Hide all',
  ]);
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
});

test('hides the indicators, their panes and grayed rows kept, the drawings shown; ⌘⌥H shows them', async ({
  page,
  market,
}) => {
  await openWithLineAndRsi(page, market);
  const panes = (await chartState(page)).indicators.map((indicator) => indicator.pane);
  await choose(page, 'Hide indicators');
  await expect.poll(() => indicatorsHidden(page)).toEqual(panes.map(() => true));
  expect((await chartState(page)).indicators.map((indicator) => indicator.pane)).toEqual(panes);
  expect(await shownCount(page)).toBe(1);
  await expect(page.locator('[data-indicator="rsi-1"]')).toHaveAttribute('data-hidden', 'true');
  // Lit blue, named for what a click does now.
  await expect(hideButton(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(hideButton(page)).toHaveAccessibleName(/^Show indicators \(/);
  await expect(hideButton(page)).toHaveCSS('background-color', 'rgb(41, 98, 255)');

  await page.mouse.move(400, 300);
  await page.keyboard.press('ControlOrMeta+Alt+KeyH');
  await expect.poll(() => indicatorsHidden(page)).toEqual(panes.map(() => false));
  await expect(hideButton(page)).toHaveAccessibleName(/^Hide indicators \(/);
  await expect(page.locator('[data-indicator="rsi-1"]')).not.toHaveAttribute('data-hidden', /.*/);
});

test('hides drawings and indicators with Hide all; a new drawing brings them all back', async ({
  page,
  market,
}) => {
  await openWithLineAndRsi(page, market);
  await choose(page, 'Hide all');
  await expect.poll(() => shownCount(page)).toBe(0);
  await expect.poll(async () => (await indicatorsHidden(page)).every(Boolean)).toBe(true);
  await expect(hideButton(page)).toHaveAccessibleName(/^Show all \(/);

  // Draw a horizontal line: everything comes back, as TradingView's drawings do.
  const tab = toolbarOf(page).getByRole('button', {
    name: 'Trend line tools',
    exact: true,
    includeHidden: true,
  });
  await tab.locator('..').hover();
  await tab.click();
  await page
    .getByRole('menu', { name: 'Trend line tools' })
    .getByRole('menuitemradio', { name: /^Horizontal line/ })
    .click();
  const pane = await page.getByRole('main', { name: 'Chart' }).boundingBox();
  if (!pane) throw new Error('no chart');
  await page.mouse.click(pane.x + pane.width * 0.4, pane.y + pane.height * 0.3);
  await expect.poll(() => shownCount(page)).toBe(2);
  await expect.poll(async () => (await indicatorsHidden(page)).some(Boolean)).toBe(false);
  await expect(hideButton(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(hideButton(page)).toHaveAccessibleName(/^Hide all \(/);
});

test('shows the indicators again from a grayed row’s crossed eye in the legend', async ({
  page,
  market,
}) => {
  await openWithLineAndRsi(page, market);
  await choose(page, 'Hide indicators');
  const row = page.locator('[data-indicator="rsi-1"]');
  await expect(row).toHaveAttribute('data-hidden', 'true');
  await row.getByRole('button', { name: 'Show' }).click();
  await expect.poll(async () => (await indicatorsHidden(page)).some(Boolean)).toBe(false);
  await expect(hideButton(page)).toHaveAttribute('aria-pressed', 'false');
});

test('reads D1’s kept “Hide all drawings” as Hide drawings, on', async ({ page, market }) => {
  await openWithLineAndRsi(page, market);
  await page.evaluate(() =>
    window.localStorage.setItem('tn.drawings.toolbar', JSON.stringify({ hideAll: true })),
  );
  await page.reload();
  await openChart(page);
  await expect(hideButton(page)).toHaveAccessibleName(/^Show drawings \(/);
  await expect(hideButton(page)).toHaveAttribute('aria-pressed', 'true');
  expect(await shownCount(page)).toBe(0);
  expect((await indicatorsHidden(page)).some(Boolean)).toBe(false);
});
