import type { Page } from '@playwright/test';
import {
  chartBars,
  chartCall,
  chartState,
  DAY,
  dispatchWheel,
  expect,
  LAST_DAY,
  openChart,
  paneOrigin,
  settle,
  spacingOf,
  test,
} from './fixtures';

const MINUS = '−';
const field = (page: Page, name: string) => page.locator(`[data-field="${name}"]`);
const legend = (page: Page) => page.locator('[data-book]');

test('opens on the latest bars with TradingView defaults', async ({ page, market }) => {
  const state = await openChart(page);
  expect(state.barCount).toBe(1_000);
  expect(state.lastBar?.time).toBe(LAST_DAY);
  expect(state.scrollPosition).toBeCloseTo(10); // 10-bar right margin
  expect(state.autoScale).toBe(true);
  expect(state.priceAxisWidth).toBe(72);
  if (!state.logicalRange) throw new Error('no visible range');
  expect(spacingOf(state.logicalRange, state.width)).toBeCloseTo(6); // 6 px bars
  expect(market.barRequests).toHaveLength(1);
  expect(market.barRequests[0]?.get('countBack')).toBe('1000');
  expect(market.barRequests[0]?.has('to')).toBe(false);
});

test('the legend shows the symbol and the latest bar with its change', async ({ page }) => {
  await openChart(page);
  await expect(field(page, 'title')).toHaveText('XRP / TetherUS · 1D · Binance');
  await expect(field(page, 'open')).toHaveText('1.3115');
  await expect(field(page, 'high')).toHaveText('1.3126');
  await expect(field(page, 'low')).toHaveText('1.2902');
  await expect(field(page, 'close')).toHaveText('1.2955');
  await expect(field(page, 'change')).toHaveText(`${MINUS}0.0160 (${MINUS}1.22%)`);
  await expect(legend(page)).toHaveAttribute('data-direction', 'down');
  await expect(legend(page)).toHaveAttribute('data-status', 'live');
});

test('the last-price label shows the price and the countdown to the daily close', async ({
  page,
}) => {
  await openChart(page);
  // The clock is pinned to 16:09:54 UTC, like the reference screenshot's 07:50:06.
  await expect
    .poll(async () => (await chartState(page)).lastPriceLabel)
    .toEqual({ price: 1.2955, text: '1.2955', countdown: '07:50:06', color: '#F23645' });
});

test('the legend follows the crosshair and returns to the latest bar', async ({ page, market }) => {
  await openChart(page);
  const index = 1_000 - 1 - 20; // 20 bars before the latest
  const x = await chartCall<number>(page, 'barX', index);
  const origin = await paneOrigin(page);
  await page.mouse.move(origin.x + x, origin.y + 300);
  const hovered = market.bars[market.bars.length - 1 - 20];
  await expect(field(page, 'close')).toHaveText(hovered?.close.toFixed(4) ?? '');
  await page.mouse.move(origin.x + x, origin.y - 20); // up into the toolbar
  await expect(field(page, 'close')).toHaveText('1.2955');
});

test('live updates move the last bar, the legend and the price label', async ({ page, market }) => {
  await openChart(page);
  await market.sendBar({
    time: LAST_DAY,
    open: 1.3115,
    high: 1.3226,
    low: 1.2902,
    close: 1.32,
    volume: 2e7,
  });
  await expect(field(page, 'close')).toHaveText('1.3200');
  await expect(field(page, 'high')).toHaveText('1.3226');
  await expect(legend(page)).toHaveAttribute('data-direction', 'up');
  await expect.poll(async () => (await chartState(page)).lastPriceLabel?.color).toBe('#089981');

  await market.sendBar({
    time: LAST_DAY + DAY,
    open: 1.32,
    high: 1.33,
    low: 1.31,
    close: 1.325,
    volume: 1,
  });
  await expect.poll(async () => (await chartState(page)).barCount).toBe(1_001);
  await expect(field(page, 'open')).toHaveText('1.3200');
});

test('a late correction rewrites an earlier bar instead of adding one', async ({
  page,
  market,
}) => {
  await openChart(page);
  await market.sendBar({
    time: LAST_DAY + DAY,
    open: 1.3,
    high: 1.31,
    low: 1.29,
    close: 1.3,
    volume: 1,
  });
  await expect.poll(async () => (await chartState(page)).barCount).toBe(1_001);
  await market.sendBar(
    { time: LAST_DAY, open: 1.3115, high: 1.3126, low: 1.2902, close: 1.2999, volume: 3e7 },
    true,
  );
  const x = await chartCall<number>(page, 'barX', 999);
  const origin = await paneOrigin(page);
  await page.mouse.move(origin.x + x, origin.y + 300);
  await expect(field(page, 'close')).toHaveText('1.2999');
  expect((await chartState(page)).barCount).toBe(1_001);
});

test('Sell and Buy show the best bid and ask with the spread', async ({ page, market }) => {
  await openChart(page);
  await expect(legend(page)).toHaveAttribute('data-book', 'false');
  await market.sendBook(1.2955, 1.2956);
  await expect(field(page, 'bid')).toHaveText('1.2955');
  await expect(field(page, 'ask')).toHaveText('1.2956');
  await expect(field(page, 'spread')).toHaveText('0.0001');
  await expect(legend(page)).toHaveAttribute('data-book', 'true');
  // The reference's boxes: 65.5 px each, 51 px apart.
  const width = async (name: string) => (await field(page, name).boundingBox())?.width ?? 0;
  expect(await width('sell')).toBeCloseTo(65.5, 1);
  expect(await width('buy')).toBeCloseTo(65.5, 1);
  expect(await width('spread')).toBeCloseTo(51, 1);
});

test('a long price widens Sell and Buy to fit, as TradingView does (XRPBTC in screenshot 20)', async ({
  page,
  market,
}) => {
  await openChart(page, '/?symbol=BINANCE:SHIBUSDT&interval=1D');
  await market.sendBook(0.0000159, 0.00001591);
  await expect(field(page, 'bid')).toHaveText('0.00001590');
  await expect(field(page, 'spread')).toHaveText('0.00000001');
  const box = async (name: string) => (await field(page, name).boundingBox()) ?? { x: 0, width: 0 };
  const [sell, spread, buy] = [await box('sell'), await box('spread'), await box('buy')];
  // TradingView's: 97 px boxes, 78 px apart; the price stays inside its box.
  expect(sell.width).toBeGreaterThan(92);
  expect(sell.width).toBeLessThan(102);
  expect(buy.width).toBeCloseTo(sell.width, 0);
  expect(spread.width).toBeGreaterThan(74);
  expect(spread.width).toBeLessThan(82);
  expect(spread.x).toBeGreaterThanOrEqual(sell.x + sell.width - 0.5);
  expect(buy.x).toBeGreaterThanOrEqual(spread.x + spread.width - 0.5);
  const price = (await field(page, 'bid').boundingBox()) ?? { x: 0, width: 0 };
  expect(price.x).toBeGreaterThan(sell.x);
  expect(price.x + price.width).toBeLessThan(sell.x + sell.width);
});

test('scrolling back loads older history, page by page, until the listing', async ({
  page,
  market,
}) => {
  await openChart(page);
  await chartCall(page, 'scrollBars', -900);
  await expect.poll(async () => (await chartState(page)).barCount).toBe(2_000);
  const older = market.barRequests[1];
  expect(older?.get('to')).toBe(String(LAST_DAY - 999 * DAY));
  expect(older?.get('countBack')).toBe('1000');

  await chartCall(page, 'scrollBars', -1_000);
  await expect.poll(async () => (await chartState(page)).barCount).toBe(2_500);
  await chartCall(page, 'scrollBars', -1_000);
  await page.waitForTimeout(300);
  expect(market.barRequests).toHaveLength(3); // the start of history was reached
  expect((await chartState(page)).firstBarTime).toBe(market.bars[0]?.time);
});

/**
 * Holds the chart's pages of older history (GET /api/bars with a `to`), each until a `release()`
 * lets it on to the market, so a test can read the view while one is on its way; `asked` counts
 * the pages asked for.
 */
async function holdOlderPages(page: Page) {
  const waiting: (() => void)[] = [];
  const pages = { asked: 0, release: () => waiting.shift()?.() };
  await page.route(/\/api\/bars\?(.*&)?to=\d/, async (route) => {
    pages.asked += 1;
    await new Promise<void>((resolve) => waiting.push(resolve));
    await route.fallback();
  });
  return pages;
}

/** The visible range, the time of the bar in the middle of the view, and how many bars there are. */
async function view(page: Page) {
  await settle(page);
  const state = await chartState(page);
  const range = state.logicalRange;
  if (!range) throw new Error('no visible range');
  const bars = await chartBars(page);
  const middle = bars[Math.round((range.from + range.to) / 2)]?.time ?? null;
  return { range, middle, count: state.barCount };
}

/**
 * Scrolls back to just short of the bars that ask for older history, then crosses it with a
 * gesture; the page of older bars waits, and the view is read before and after it lands.
 */
async function landOlderPage(page: Page, gesture: () => Promise<void>) {
  const pages = await holdOlderPages(page);
  const start = await view(page);
  // The chart asks for older bars once fewer than twice its visible bars are left of the view.
  const visible = start.range.to - start.range.from;
  await chartCall(page, 'scrollBars', -Math.floor(start.range.from - visible * 2 - 5));
  await settle(page);
  expect(pages.asked).toBe(0);
  await gesture();
  await expect.poll(() => pages.asked).toBe(1);
  const before = await view(page);
  await page.waitForTimeout(200); // no gliding left over from the gesture
  expect(await view(page)).toEqual(before);
  pages.release();
  await expect.poll(async () => (await chartState(page)).barCount).toBe(2_000);
  return { before, after: await view(page), pages };
}

for (const [name, gesture] of [
  [
    '⌘← (the keys)',
    async (page: Page) => {
      for (let i = 0; i < 2; i++) await page.keyboard.press('ControlOrMeta+ArrowLeft');
    },
  ],
  ['a sideways wheel', (page: Page) => dispatchWheel(page, 600, 400, [{ deltaX: -150 }])],
  [
    'a drag',
    async (page: Page) => {
      const origin = await paneOrigin(page);
      await page.mouse.move(origin.x + 600, origin.y + 400);
      await page.mouse.down();
      // A slow drag, so no flick momentum is added.
      for (let i = 1; i <= 30; i++) {
        await page.mouse.move(origin.x + 600 + i * 4, origin.y + 400);
        await page.waitForTimeout(25);
      }
      await page.waitForTimeout(150);
      await page.mouse.up();
    },
  ],
] as const) {
  test(`older history arriving after ${name} keeps the view on its bars (SPEC §11, item 291)`, async ({
    page,
  }) => {
    await openChart(page);
    const { before, after, pages } = await landOlderPage(page, () => gesture(page));
    expect(before.count).toBe(1_000);
    // The same bars in view: 1,000 more on the left, nothing else moved.
    expect(after.range.from).toBeCloseTo(before.range.from + 1_000, 6);
    expect(after.range.to).toBeCloseTo(before.range.to + 1_000, 6);
    expect(after.middle).toBe(before.middle);
    // Still far enough from the oldest bar: no other page asked for.
    expect(pages.asked).toBe(1);
  });
}

test('a scroll asked for as older history lands moves from the bars in view (SPEC §11, item 291)', async ({
  page,
}) => {
  await openChart(page);
  // The page lands between two scrolls of one frame: a held key or a trackpad's stream.
  await page.evaluate(() => {
    type Prepending = {
      prependBars(...args: unknown[]): void;
      scrollBars(bars: number): void;
    };
    const chart = (window as unknown as { __tradingNerd: { chart: Prepending } }).__tradingNerd
      .chart;
    const prepend = chart.prependBars;
    chart.prependBars = (...args: unknown[]) => {
      chart.scrollBars(-10);
      prepend.apply(chart, args);
      chart.scrollBars(-10);
    };
  });
  const { before, after, pages } = await landOlderPage(page, () =>
    page.keyboard.press('ControlOrMeta+ArrowLeft'),
  );
  // 20 bars back from the bars in view, counted in the new numbering.
  expect(after.range.from).toBeCloseTo(before.range.from + 1_000 - 20, 6);
  expect(after.range.to).toBeCloseTo(before.range.to + 1_000 - 20, 6);
  expect(pages.asked).toBe(1);
});

test('with a script on the chart, scrolling back asks for the most bars a page holds', async ({
  page,
  market,
}) => {
  // Each page of history runs the chart's scripts again over every bar: fewer, bigger pages.
  await page.addInitScript(() => {
    const script = { source: '//@version=6\nindicator("Close")\nplot(close)', scriptId: null };
    const list = [{ id: 'script-1', kind: 'script', hidden: false, settings: {}, script }];
    localStorage.setItem(
      'tn.chart.indicators',
      JSON.stringify({ version: 2, list, folded: false }),
    );
  });
  await openChart(page);
  await chartCall(page, 'scrollBars', -900);
  await expect.poll(async () => (await chartState(page)).barCount).toBe(2_500);
  expect(market.barRequests[1]?.get('countBack')).toBe('5000');
  expect(market.barRequests).toHaveLength(2); // the rest of history in one page
});

test('after the connection drops, it reconnects and refills recent bars', async ({
  page,
  market,
}) => {
  await openChart(page);
  await market.subscribed('bars');
  await expect(legend(page)).toHaveAttribute('data-status', 'live');
  const requestsBefore = market.barRequests.length;

  await market.drop();
  await expect(legend(page)).toHaveAttribute('data-status', 'reconnecting');
  await expect.poll(() => market.connections()).toBe(2);
  await expect(legend(page)).toHaveAttribute('data-status', 'live');
  await expect.poll(() => market.barRequests.length).toBe(requestsBefore + 1);
  expect(market.barRequests.at(-1)?.has('to')).toBe(false);
});

test('an exchange outage: the chart says so, then fills in what it missed', async ({
  page,
  market,
}) => {
  await openChart(page);
  await expect(legend(page)).toHaveAttribute('data-status', 'live');
  const requestsBefore = market.barRequests.length;
  // The gateway lost the exchange (docs/SPEC.md §8, M5), while this page's link stayed up.
  await market.sendBarsState('reconnecting');
  await expect(legend(page)).toHaveAttribute('data-status', 'reconnecting');
  await market.sendBarsState('live');
  await expect(legend(page)).toHaveAttribute('data-status', 'live');
  await expect.poll(() => market.barRequests.length).toBe(requestsBefore + 1);
  expect(market.barRequests.at(-1)?.has('to')).toBe(false); // the latest bars, through the gap
  expect(market.barRequests.at(-1)?.get('countBack')).toBe('1000');
  expect(market.connections()).toBe(1);
});

test('an unknown symbol shows a clear error', async ({ page, consoleGuard }) => {
  consoleGuard.allow(/status of 404/);
  await page.goto('/?symbol=BINANCE:NOPE');
  await expect(field(page, 'message')).toHaveText('Binance does not list this symbol');
  await expect(legend(page)).toHaveAttribute('data-status', 'error');
});

test('the URL picks symbol and interval in TradingView format', async ({ page, market }) => {
  await openChart(page, '/?symbol=binance:xrpusdt&interval=60');
  await expect(field(page, 'title')).toHaveText('XRP / TetherUS · 1h · Binance');
  expect(market.barRequests[0]?.get('resolution')).toBe('60');
  expect(market.barRequests[0]?.get('symbol')).toBe('BINANCE:XRPUSDT');
});
