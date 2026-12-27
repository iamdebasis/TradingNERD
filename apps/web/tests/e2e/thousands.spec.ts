import type { Locator, Page } from '@playwright/test';
import { type Bar, type Drawing, type DrawingTool, newDrawing } from '@tradingnerd/core';
import {
  chartState,
  DAY,
  expect,
  LAST_DAY,
  makeBars,
  makeIntervalBars,
  openChart,
  paneOrigin,
  settle,
  test,
} from './fixtures';

/**
 * Thousands with commas (docs/SPEC.md §4.53, §5.31), on a chart of Bitcoin at 82,912.00: every
 * price the page writes or paints, a price alert's Value, and what stays plain digits, as
 * TradingView's own do ("4958.69" in its Coordinates, "79666" in an alert's placeholder).
 */

const SYMBOL = 'BITSTAMP:BTCUSD';
const cents = (value: number) => Math.round(value * 100) / 100;

/** The fixtures' bars at Bitcoin's prices. */
const bitcoins = (list: readonly Bar[]): Bar[] =>
  list.map((bar) => ({
    ...bar,
    open: cents(bar.open * 64_000),
    high: cents(bar.high * 64_000),
    low: cents(bar.low * 64_000),
    close: cents(bar.close * 64_000),
  }));

/** Its days: the last one 83,936.00 to 82,912.00. */
const bars = bitcoins(makeBars());

/** An average on the candles, and below them numbers over a thousand as a script formats them. */
const AVERAGE =
  '//@version=6\nindicator("Average", overlay = true)\nplot(ta.sma(close, 3), "MA", color.yellow)\n';
const PERCENTS =
  '//@version=6\nindicator("Percents", format = format.percent, precision = 1)\nplot(close / 40, "P", color.aqua)\n';

/** Four digits together before any point: a thousand without its comma. A year on the time axis is
 * four on its own. */
const PLAIN = /(^|[^\d.,])\d{4,}/;
const plain = (texts: readonly string[]) =>
  texts.filter((text) => PLAIN.test(text) && !/^(19|20)\d\d$/.test(text));

/** Keeps what's written on the page's canvases, as a canvas has no text to read otherwise. */
async function keepWritten(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const written: string[] = [];
    Object.assign(window, { written });
    const { fillText } = CanvasRenderingContext2D.prototype;
    CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) {
      written.push(text);
      return fillText.call(this, text, ...rest);
    };
  });
}

/** What the canvases show now: a frame's texts, painted again with the pointer on the chart. */
async function painted(page: Page, at = { x: 420, y: 200 }): Promise<string[]> {
  const origin = await paneOrigin(page);
  await page.mouse.move(origin.x + at.x, origin.y + at.y);
  await settle(page);
  await page.evaluate(() => {
    (window as unknown as { written: string[] }).written.length = 0;
  });
  await page.mouse.move(origin.x + at.x + 3, origin.y + at.y + 3);
  await settle(page);
  return page.evaluate(() => [...new Set((window as unknown as { written: string[] }).written)]);
}

const make = (
  tool: DrawingTool,
  points: readonly [number, number][],
  change: (drawing: Drawing) => void = () => {},
): Drawing => {
  const drawing = newDrawing(
    tool,
    tool,
    points.map(([daysAgo, price]) => ({ time: LAST_DAY - daysAgo * DAY, price })),
  );
  change(drawing);
  return drawing;
};

const legendOf = (page: Page, field: string) =>
  page.getByRole('main', { name: 'Chart' }).locator(`[data-field="${field}"]`).first();

const alertDialog = (page: Page) => page.getByRole('dialog', { name: 'Create alert on BTCUSD' });

async function openAlert(page: Page): Promise<Locator> {
  await page.getByRole('banner').getByRole('button', { name: 'Alert', exact: true }).click();
  const dialog = alertDialog(page);
  await expect(dialog).toBeVisible();
  return dialog;
}

/** BTCUSD's 1-minute bar at `n` minutes past the fixed clock's (16:09), all at `close`. */
const minute = (n: number, close: number) => ({
  time: Date.parse('2026-10-18T16:09:00Z') / 1000 + n * 60,
  open: close,
  high: close,
  low: close,
  close,
  volume: 10,
});

test('writes the legend, Sell and Buy, the price scale and the indicators with commas', async ({
  page,
  market,
}) => {
  market.bars = bars;
  await keepWritten(page);
  await page.addInitScript(
    (stored) => localStorage.setItem('tn.chart.indicators', stored),
    JSON.stringify({
      version: 2,
      folded: false,
      list: [AVERAGE, PERCENTS].map((source, i) => ({
        id: `script-${i + 1}`,
        kind: 'script',
        hidden: false,
        settings: {},
        script: { source },
      })),
    }),
  );
  await openChart(page, `/?symbol=${SYMBOL}`);
  await expect
    .poll(async () => (await chartState(page)).indicators.filter((i) => !i.calculating).length)
    .toBe(2);
  await market.sendBook(82_911.99, 84_012);

  await expect(legendOf(page, 'open')).toHaveText('83,936.00');
  await expect(legendOf(page, 'close')).toHaveText('82,912.00');
  await expect(legendOf(page, 'change')).toHaveText('−1,024.00 (−1.22%)');
  await expect(legendOf(page, 'bid')).toHaveText('82,911.99');
  await expect(legendOf(page, 'ask')).toHaveText('84,012.00');
  await expect(legendOf(page, 'spread')).toHaveText('1,100.01');
  // The indicators' values: "the script uses a comma as the thousands separator", percents too.
  const rows = page.locator('[data-indicator]');
  await expect(rows.nth(0)).toContainText(/\d\d,\d{3}\.\d\d/);
  await expect(rows.nth(1)).toContainText('2,072.8%');

  const texts = await painted(page);
  const state = await chartState(page);
  // The last price and the crosshair's on the scale, its numbers, and the scripts' own labels.
  expect(state.lastPriceLabel?.text).toBe('82,912.00');
  expect(texts).toContain('82,912.00');
  expect(texts.filter((text) => /^\d\d,\d{3}\.\d\d$/.test(text)).length).toBeGreaterThan(6);
  expect(texts.filter((text) => /^\d,\d{3}\.\d%$/.test(text)).length).toBeGreaterThan(1);
  expect(state.indicators.flatMap((item) => item.valueLabels)).toContain('2,072.8%');
  expect(plain(texts)).toEqual([]);
});

test('writes the drawings’ prices, percents, pips, bars and days with commas, and a Coordinates field without', async ({
  page,
  market,
}) => {
  market.bars = bars;
  market.drawings.set(SYMBOL, [
    make('fib-retracement', [
      [60, 70_000],
      [20, 90_000],
    ]),
    make('price-label', [[45, 88_500.5]]),
    make(
      'trend-line',
      [
        [1_240, 3_000],
        [10, 80_000],
      ],
      ({ style }) => {
        style.stats = { ...style.stats, priceRange: true, percentChange: true, pips: true };
        style.stats = { ...style.stats, barsRange: true, dateTimeRange: true, distance: true };
      },
    ),
    make('date-price-range', [
      [1_190, 4_000],
      [3, 92_000],
    ]),
  ]);
  await keepWritten(page);
  await openChart(page, `/?symbol=${SYMBOL}`);
  await expect.poll(async () => (await chartState(page)).barCount).toBeGreaterThan(300);
  const debug = () =>
    page.evaluate(() => {
      const { chart } = (window as unknown as { __tradingNerd: { chart: DebugChart } })
        .__tradingNerd;
      return chart.debugDrawings();
    });
  await expect.poll(async () => (await debug()).drawings.length).toBe(4);
  await page.evaluate(() => {
    const { chart } = (window as unknown as { __tradingNerd: { chart: DebugChart } }).__tradingNerd;
    chart.selectDrawings(['trend-line']);
  });

  const labels = (await debug()).shapes.find((s) => s.id === 'fib-retracement')?.levels ?? [];
  expect(labels.map((level) => level.label?.value)).toContain('0.5 (80,000.00)');
  expect((await debug()).labels['date-price-range']?.rows.slice(0, 2)).toEqual([
    '88,000.00 (2,200.00%) 8,800,000',
    '1,187 bars, 1,187d',
  ]);
  const texts = await painted(page);
  expect(texts).toContain('0.5 (80,000.00)');
  expect(texts).toContain('88,500.50');
  expect(texts).toContain('77,000.00 (2,566.67%), 7,700,000');
  expect(texts.some((text) => /^1,230 bars \(1,230d\), distance: [\d,]+ px$/.test(text))).toBe(
    true,
  );
  // The selected line's own marks on the scale.
  expect(texts).toContain('80,000.00');
  expect(plain(texts)).toEqual([]);

  // Its Coordinates, as TradingView's: "4958.69" there beside "4,958.69" on its scale.
  await page
    .getByRole('toolbar', { name: 'Drawing toolbar' })
    .getByRole('button', { name: 'Settings', exact: true })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Trendline' });
  await dialog.getByRole('tab', { name: 'Coordinates' }).click();
  await expect(dialog.getByLabel('Price 2')).toHaveValue('80000');
});

interface DebugChart {
  selectDrawings(ids: string[]): void;
  debugDrawings(): {
    drawings: { id: string }[];
    labels: Record<string, { rows: string[] }>;
    shapes: { id: string; levels: { label: { value: string } | null }[] | null }[];
  };
}

test('a price alert’s Value has commas once written, takes them typed, and is set where it says', async ({
  page,
  market,
}) => {
  market.bars = bars;
  market.setIntervalBars('1', bitcoins(makeIntervalBars('1')));
  await openChart(page, `/?symbol=${SYMBOL}`);
  const create = await openAlert(page);
  const value = create.getByLabel('Value');
  const message = create.getByLabel('Message');
  await expect(value).toHaveValue('80,344.53');
  await expect(message).toHaveValue('BTCUSD Crossing 80,344.53');

  // Typed: left alone while it's typed in, its message already right; Enter writes it.
  await value.fill('');
  await value.pressSequentially('81500.5');
  await expect(value).toHaveValue('81500.5');
  await expect(message).toHaveValue('BTCUSD Crossing 81,500.50');
  await value.press('Enter');
  await expect(value).toHaveValue('81,500.50');
  await expect(create).toBeVisible();
  // The arrows step it by a tick.
  await value.press('ArrowUp');
  await expect(value).toHaveValue('81,500.51');
  // A digit added in the middle: 81,500.51 with a 9 after its 8.
  await value.press('Home');
  await value.press('ArrowRight');
  await value.pressSequentially('9');
  await expect(value).toHaveValue('891,500.51');
  await expect(message).toHaveValue('BTCUSD Crossing 891,500.51');
  // What isn't a number is left as typed, marked, and can't be saved.
  await value.fill('1.234,56');
  await message.focus();
  await expect(value).toHaveValue('1.234,56');
  await expect(value).toHaveAttribute('aria-invalid', 'true');
  await expect(create.getByRole('button', { name: 'Create' })).toBeDisabled();

  // Pasted with its comma: seventy-seven thousand, never 77. Leaving the field writes it.
  await value.fill('77,000');
  await expect(message).toHaveValue('BTCUSD Crossing 77,000.00');
  await message.focus();
  await expect(value).toHaveValue('77,000.00');
  await create.getByRole('button', { name: 'Create' }).click();
  await expect(create).toBeHidden();

  await page
    .getByRole('navigation', { name: 'Panels' })
    .getByRole('button', { name: 'Alerts' })
    .click();
  const row = page.getByRole('listitem').filter({ hasText: 'Crossing' });
  await expect(row).toContainText('BTCUSD Crossing 77,000.00');
  await market.sendBarOn(SYMBOL, '1', minute(1, 78_000));
  await market.sendBarOn(SYMBOL, '1', minute(2, 77_100));
  await page.waitForTimeout(200);
  await expect(page.getByText('Stopped — Triggered')).toHaveCount(0);
  await market.sendBarOn(SYMBOL, '1', minute(3, 76_900));
  await expect(row).toContainText('Stopped — Triggered');
  await expect(page.getByRole('status').or(page.getByRole('alert')).first()).toContainText(
    'BTCUSD Crossing 77,000.00',
  );
});

test('an alert saved before prices had commas shows them, follows its value still, and keeps a typed message', async ({
  page,
  market,
}) => {
  market.bars = bars;
  const saved = (id: string, value: number, message: string) => ({
    id,
    name: '',
    symbol: SYMBOL,
    interval: '1D',
    script: null,
    condition: { kind: 'price', operator: 'crossing', value, precision: 2 },
    trigger: 'once',
    message,
    popup: true,
    sound: false,
    status: 'active',
    created: 1,
  });
  await page.addInitScript(
    (list) => localStorage.setItem('tn.alerts', list),
    JSON.stringify([
      saved('own', 100_000, 'BTCUSD Crossing 100000.00'),
      saved('typed', 60_000, 'Buy more under 60000'),
    ]),
  );
  await openChart(page, `/?symbol=${SYMBOL}`);
  await page
    .getByRole('navigation', { name: 'Panels' })
    .getByRole('button', { name: 'Alerts' })
    .click();
  const edit = page.getByRole('dialog', { name: 'Edit alert on BTCUSD' });
  const open = async (text: string) => {
    const row = page.getByRole('listitem').filter({ hasText: text });
    await row.hover();
    await row.getByRole('button', { name: 'Edit' }).click();
  };
  await open('BTCUSD Crossing 100,000.00');
  await expect(edit.getByLabel('Value')).toHaveValue('100,000.00');
  await expect(edit.getByLabel('Message')).toHaveValue('BTCUSD Crossing 100,000.00');
  await edit.getByLabel('Value').fill('99,000');
  await expect(edit.getByLabel('Message')).toHaveValue('BTCUSD Crossing 99,000.00');
  await edit.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: '99,000.00' })).toBeVisible();

  await open('BTCUSD Crossing 60,000.00');
  await edit.getByLabel('Value').fill('59000');
  await expect(edit.getByLabel('Message')).toHaveValue('Buy more under 60000');
});

test('a formula’s Value below zero reads back with its true minus', async ({ page }) => {
  await openChart(page, `/?symbol=${encodeURIComponent('BINANCE:XRPUSDT-BITSTAMP:BTCUSD')}`);
  await page.getByRole('banner').getByRole('button', { name: 'Alert', exact: true }).click();
  const create = page.getByRole('dialog', { name: /^Create alert/ });
  await expect(create.getByLabel('Value')).toHaveValue(/^−80,343\.\d+$/);
  await expect(create.getByLabel('Message')).toHaveValue(/Crossing −80,343\.\d+$/);
  await expect(create.getByRole('button', { name: 'Create' })).toBeEnabled();
});
