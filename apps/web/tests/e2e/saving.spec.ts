import type { Page, Route } from '@playwright/test';
import { type Drawing, newDrawing } from '@tradingnerd/core';
import type { ClosingRequest } from './closing';
import { expect, LAST_DAY, NOW, openChart, paneOrigin, settle, test } from './fixtures';

/**
 * Edits are kept whatever the exchanges and the page do (docs/SPEC.md §4.51): look-ups leave a
 * connection free for saves, what isn't saved goes as the page closes, the browser asks before
 * the page is left when something can't be saved, and what failed is tried again.
 */

const SYMBOL = 'BINANCE:XRPUSDT';

const panel = (page: Page) => page.getByRole('complementary', { name: 'Watchlist' });
const row = (page: Page, ticker: string) =>
  panel(page).getByRole('button', { name: ticker, exact: true });

/** Requests of this kind are never answered, as with every connection held by an exchange. */
async function neverAnswered(page: Page, url: RegExp, method: string): Promise<{ count: number }> {
  const held = { count: 0 };
  await page.route(url, (route) => {
    if (route.request().method() !== method) return route.fallback();
    held.count++;
    return new Promise<void>(() => {});
  });
  return held;
}

/** A horizontal line across the chart, at a pane height. */
async function drawLine(page: Page, y: number): Promise<void> {
  const origin = await paneOrigin(page);
  await page.mouse.move(origin.x + 500, origin.y + y);
  await page.keyboard.press('Alt+h');
  await page.mouse.click(origin.x + 500, origin.y + y);
}

const drawingsOf = (page: Page): Promise<Drawing[]> =>
  page.evaluate(
    () =>
      (
        window as unknown as {
          __tradingNerd: { chart: { debugDrawings(): { drawings: Drawing[] } } };
        }
      ).__tradingNerd.chart.debugDrawings().drawings,
  );
const idsOn = async (page: Page) => (await drawingsOf(page)).map((drawing) => drawing.id);

/**
 * The last saves: what was sent to outlive the page. An ordinary save may start as the page closes
 * and be stopped at once: the browser fails the one on its way, and the next one's turn comes.
 */
const lastSaves = (market: { closingSaves: ClosingRequest[] }) =>
  market.closingSaves.filter((request) => request.outlives);

/** Whether the browser asked before the page was left; asked, `answer` is given. */
async function closing(page: Page, answer: 'leave' | 'stay'): Promise<boolean> {
  let asked = false;
  const onDialog = (dialog: {
    type(): string;
    accept(): Promise<void>;
    dismiss(): Promise<void>;
  }) =>
    void (async () => {
      asked = dialog.type() === 'beforeunload';
      await (answer === 'leave' ? dialog.accept() : dialog.dismiss());
    })();
  page.on('dialog', onDialog);
  if (answer === 'leave') await page.reload();
  else {
    await page.close({ runBeforeUnload: true });
    await expect.poll(() => asked).toBe(true);
  }
  page.off('dialog', onDialog);
  return asked;
}

test('a line drawn just before the page is left is kept, though its save was never answered', async ({
  page,
  market,
}) => {
  const old = newDrawing('old', 'horizontal-line', [{ time: LAST_DAY, price: 1.3 }]);
  market.drawings.set(SYMBOL, [old]);
  await openChart(page);
  await expect.poll(() => idsOn(page)).toEqual(['old']);
  const held = await neverAnswered(page, /\/api\/drawings$/, 'PUT');
  await drawLine(page, 200);
  await expect.poll(() => held.count).toBe(1);
  const [, added] = await idsOn(page);

  expect(await closing(page, 'leave')).toBe(false);
  await openChart(page);
  await expect.poll(() => idsOn(page)).toEqual(['old', added]);
  // Only what changed was sent, in a request that outlives the page: it may carry 64 KiB.
  expect(lastSaves(market)).toEqual([
    {
      method: 'PATCH',
      path: '/api/drawings',
      outlives: true,
      body: { symbol: SYMBOL, drawings: [expect.objectContaining({ id: added })], removed: [] },
    },
  ]);
});

test('text still being typed, a flag, a list and a template are kept as the page is left', async ({
  page,
  market,
}) => {
  await openChart(page);
  await settle(page);
  // A template first, saved from a line's floating toolbar; then none of the saves is answered.
  await drawLine(page, 200);
  await expect.poll(() => market.drawings.get(SYMBOL)?.length).toBe(1);
  for (const url of [/drawings$/, /drawing-templates$/, /flags$/, /watchlists\/watchlist$/])
    await neverAnswered(page, new RegExp(`/api/${url.source}`), 'PUT');
  await page
    .getByRole('toolbar', { name: 'Drawing toolbar' })
    .getByRole('button', { name: 'Templates' })
    .click();
  await page.getByRole('menuitem', { name: 'Save drawing template as…' }).click();
  await page.getByRole('textbox', { name: 'Template name' }).fill('Mine');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await row(page, 'LINKUSDT').hover();
  await panel(page).getByRole('button', { name: 'Flag LINKUSDT' }).click();
  await row(page, 'BATUSDT').hover();
  await panel(page).getByRole('button', { name: 'Remove from watchlist' }).click();
  await expect(row(page, 'BATUSDT')).toHaveCount(0);
  // A Text typed on the chart, its typing never ended.
  await page
    .getByRole('navigation', { name: 'Drawing tools' })
    .getByRole('button', { name: 'Text', exact: true })
    .click();
  const origin = await paneOrigin(page);
  await page.mouse.click(origin.x + 300, origin.y + 350);
  await expect(page.locator('[data-keeps-typing]').first()).toBeVisible();
  await page.keyboard.type('Weekly level');

  expect(await closing(page, 'leave')).toBe(false);
  await openChart(page);
  await expect
    .poll(async () => (await drawingsOf(page)).map((drawing) => drawing.style.text.value))
    .toEqual(['', 'Weekly level']);
  await expect(row(page, 'LINKUSDT')).toBeVisible();
  await expect(row(page, 'BATUSDT')).toHaveCount(0);
  await expect(panel(page).getByRole('button', { name: /^LINKUSDT: / })).toBeVisible();
  expect(market.templates.tools['horizontal-line']?.map((item) => item.name)).toEqual(['Mine']);
  // Each over a connection of its own, so they arrive in any order.
  const sent = lastSaves(market).map(({ method, path }) => `${method} ${path}`);
  expect(sent.sort()).toEqual([
    'PATCH /api/drawings',
    'PUT /api/drawing-templates',
    'PUT /api/flags',
    'PUT /api/watchlists/watchlist',
  ]);
});

test('nothing is sent and nothing asked when everything is saved', async ({ page, market }) => {
  await openChart(page);
  // The page has the answer: without it, the save would rightly be sent again.
  const answer = page.waitForResponse((response) => response.request().method() === 'PUT');
  await drawLine(page, 200);
  await (await answer).finished();
  await settle(page);
  expect(await closing(page, 'leave')).toBe(false);
  await openChart(page);
  expect(market.closingSaves).toEqual([]);
});

test('the browser asks before the page is left while the gateway can’t be reached', async ({
  page,
  market,
  consoleGuard,
}) => {
  consoleGuard.allow(/ERR_CONNECTION_REFUSED|Failed to load resource/);
  await openChart(page);
  market.failDrawings(true);
  await drawLine(page, 200);
  const notice = page.getByRole('status').filter({ hasText: "couldn't be saved" });
  await expect(notice).toBeVisible();
  expect(await closing(page, 'stay')).toBe(true);
  expect(await idsOn(page)).toHaveLength(1);
  // Back again, the next try saves it, and nothing is asked any more.
  market.failDrawings(false);
  await expect(notice).toBeHidden({ timeout: 10_000 });
  expect(market.drawings.get(SYMBOL)).toHaveLength(1);
  expect(await closing(page, 'leave')).toBe(false);
});

test('the browser asks when more changed than a closing page can send', async ({
  page,
  market,
}) => {
  const lines = Array.from({ length: 60 }, (_, i) =>
    newDrawing(`l${i}`, 'trend-line', [
      { time: LAST_DAY - 86_400 * 30, price: 1.2 + i / 500 },
      { time: LAST_DAY, price: 1.2 + i / 500 },
    ]),
  );
  market.drawings.set(SYMBOL, lines);
  await openChart(page);
  await expect.poll(async () => (await idsOn(page)).length).toBe(60);
  const held = await neverAnswered(page, /\/api\/drawings$/, 'PUT');
  // Every one nudged a step: about 150 KB of changes.
  await page.evaluate(
    (ids) => {
      const { chart } = (
        window as unknown as { __tradingNerd: { chart: { selectDrawings(ids: string[]): void } } }
      ).__tradingNerd;
      chart.selectDrawings(ids);
    },
    lines.map((line) => line.id),
  );
  await page.keyboard.press('ArrowUp');
  await expect.poll(() => held.count).toBe(1);
  expect(await closing(page, 'stay')).toBe(true);
  expect(await idsOn(page)).toHaveLength(60);
});

test('a watchlist edit and a flag whose saves fail are tried again every 3 s', async ({
  page,
  market,
  consoleGuard,
}) => {
  consoleGuard.allow(/ERR_CONNECTION_REFUSED|Failed to load resource/);
  await openChart(page);
  await expect(row(page, 'BATUSDT')).toBeVisible();
  await page.clock.pauseAt(NOW);
  let refused = 0;
  const refuse = (route: Route) => {
    if (route.request().method() !== 'PUT') return route.fallback();
    refused++;
    return route.abort('connectionrefused');
  };
  await page.route(/\/api\/(flags|watchlists\/watchlist)$/, refuse);
  await row(page, 'LINKUSDT').hover();
  await panel(page).getByRole('button', { name: 'Flag LINKUSDT' }).click();
  await row(page, 'BATUSDT').hover();
  await panel(page).getByRole('button', { name: 'Remove from watchlist' }).click();
  await expect.poll(() => refused).toBe(2);
  await page.unroute(/\/api\/(flags|watchlists\/watchlist)$/, refuse);
  await page.clock.runFor(2_900);
  expect([market.flagSaves.length, market.watchlistSaves.length]).toEqual([0, 0]);
  await page.clock.runFor(200);
  await expect.poll(() => Object.keys(market.flags.flags)).toEqual(['BINANCE:LINKUSDT']);
  await expect
    .poll(() => market.watchlist.sections.flatMap((section) => section.symbols))
    .not.toContain('BINANCE:BATUSDT');
});

test('a row whose exchange couldn’t be reached asks again after 30 s', async ({
  page,
  consoleGuard,
}) => {
  consoleGuard.allow(/Failed to load resource/);
  let asked = 0;
  let down = true;
  await page.route(/\/api\/symbols\/resolve\?symbol=BINANCE(:|%3A)LINKUSDT$/, (route) => {
    asked++;
    return down
      ? route.fulfill({ status: 502, json: { error: 'upstream_error', message: 'unreachable' } })
      : route.fallback();
  });
  await openChart(page);
  await expect.poll(() => asked).toBe(1);
  await settle(page);
  await page.clock.pauseAt(NOW);
  down = false;
  // The clock only pauses here: the look-up failed within the time the page has been open.
  await page.clock.runFor(20_000);
  expect(asked).toBe(1);
  await page.clock.runFor(10_000);
  await expect.poll(() => asked).toBe(2);
});

test('an exchange that never answers holds one look-up, and other rows and saves go on', async ({
  page,
  market,
}) => {
  market.watchlist = {
    sections: [
      {
        id: 's',
        title: '',
        collapsed: false,
        symbols: [
          ...['LINK', 'BAT', 'ARB', 'MANA', 'SAND', 'AXS', 'BTC', 'ETH'].map(
            (coin) => `BINANCE:${coin}USDT`,
          ),
          'BYBIT:XRPUSDT',
          'OKX:XRPUSDT',
        ],
      },
    ],
  };
  const under = new Set<string>();
  let most = 0;
  const answered: string[] = [];
  await page.route(/\/api\/symbols\/resolve\?/, async (route) => {
    const symbol = new URL(route.request().url()).searchParams.get('symbol') ?? '';
    // The chart's own symbol is answered: it's the rows that ask an exchange that hangs.
    if (symbol === SYMBOL) return route.fallback();
    under.add(symbol);
    most = Math.max(most, under.size);
    if (symbol.startsWith('BINANCE:')) return new Promise<void>(() => {});
    await new Promise((resolve) => setTimeout(resolve, 50));
    under.delete(symbol);
    answered.push(symbol);
    return route.fallback();
  });
  await openChart(page);
  await expect.poll(() => answered.sort()).toEqual(['BYBIT:XRPUSDT', 'OKX:XRPUSDT']);
  expect([...under]).toEqual(['BINANCE:LINKUSDT']);
  expect(most).toBeLessThanOrEqual(3);
  await drawLine(page, 200);
  await expect.poll(() => market.drawings.get(SYMBOL)?.length).toBe(1);
});
