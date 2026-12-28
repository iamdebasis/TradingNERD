import type { Page } from '@playwright/test';
import type { Bar } from '@tradingnerd/core';
import { PNG } from 'pngjs';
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
  STOCK_NOW,
  settle,
  spacingOf,
  test,
} from './fixtures';

/**
 * Dates after the last candle (docs/SPEC.md §4.57, §5.35): the time scale's labels, its vertical
 * grid lines and the pointer's date go on into the future, as TradingView's do. A stock's coming
 * days leave weekends, holidays and closed hours out; a point placed ahead stays on its day; a
 * script's drawings by time are on their bars; and a new bar takes the first date's place.
 */

type DebugWindow = {
  __tradingNerd?: {
    chart: {
      debugDrawings(): {
        drawings: { tool: string; points: { time: number }[] }[];
        shapes: { handles: { x: number }[] }[];
      };
    } | null;
    code?: { set(source: string): void };
  };
};

const iso = (time: number | null) =>
  time === null ? null : new Date(time * 1000).toISOString().slice(0, 16);

/** The time scale's own times at bars counted from the last one, on the chart's clock. */
async function timesAt(page: Page, bars: number[]): Promise<(string | null)[]> {
  const last = (await chartState(page)).barCount - 1;
  const times: (string | null)[] = [];
  for (const n of bars)
    times.push(iso(await chartCall<number | null>(page, 'timeAtBar', last + n)));
  return times;
}

/** Pane x of a bar counted from the last one. */
async function xAt(page: Page, bars: number): Promise<number> {
  return chartCall<number>(page, 'barX', (await chartState(page)).barCount - 1 + bars);
}

/** Moves the view so that this many more bars fit after the last one. */
async function lookAhead(page: Page, bars: number) {
  await chartCall(page, 'scrollBars', bars);
  await settle(page);
}

interface Shot {
  /** A pixel's color, at chart px. */
  at(x: number, y: number): [number, number, number];
  /** The time scale's top and height, in chart px. */
  axis: { top: number; height: number };
}

async function shoot(page: Page): Promise<Shot> {
  const [origin, state] = [await paneOrigin(page), await chartState(page)];
  const box = await page.getByRole('main', { name: 'Chart' }).boundingBox();
  if (!box) throw new Error('No chart');
  const png = PNG.sync.read(await page.screenshot());
  const ratio = png.width / (page.viewportSize()?.width ?? png.width);
  return {
    at: (x, y) => {
      const i =
        (Math.floor((origin.y + y) * ratio) * png.width + Math.floor((origin.x + x) * ratio)) * 4;
      return [png.data[i] ?? 0, png.data[i + 1] ?? 0, png.data[i + 2] ?? 0];
    },
    axis: { top: state.paneHeight + 1, height: box.height - state.paneHeight - 2 },
  };
}

/** How many of the time scale's half pixels around x are as bright as its text. */
function textAround(shot: Shot, x: number, reach = 14): number {
  let bright = 0;
  for (let dx = -reach; dx <= reach; dx += 0.5) {
    for (let y = 2; y < shot.axis.height - 2; y += 0.5) {
      if (shot.at(x + dx, shot.axis.top + y)[0] > 120) bright++;
    }
  }
  return bright;
}

/** The vertical grid lines' x between two pane xs: columns lighter than both sides, all along. */
function gridLines(shot: Shot, from: number, to: number, height: number): number[] {
  const xs: number[] = [];
  const rows = Array.from({ length: 60 }, (_, i) => ((i + 0.5) * height) / 60);
  for (let x = Math.ceil(from); x < to; x++) {
    const lighter = rows.filter((y) => shot.at(x, y)[0] > shot.at(x - 3, y)[0]);
    const other = rows.filter((y) => shot.at(x, y)[0] > shot.at(x + 3, y)[0]);
    if (lighter.length > 40 && other.length > 40) xs.push(x);
  }
  return xs;
}

test('dates, grid lines and the pointer’s date go on after the last candle', async ({ page }) => {
  const { paneHeight } = await openChart(page, '/?interval=1D');
  await lookAhead(page, 60);
  // The last bar is 18 October 2026; crypto has a bar every day.
  expect(await timesAt(page, [0, 1, 2, 14, 44])).toEqual([
    '2026-10-18T00:00',
    '2026-10-19T00:00',
    '2026-10-20T00:00',
    '2026-11-01T00:00',
    '2026-12-01T00:00',
  ]);
  await page.mouse.move(5, 5);
  await settle(page);
  const shot = await shoot(page);
  const [last, november, december] = [await xAt(page, 0), await xAt(page, 14), await xAt(page, 44)];
  // Nov and Dec, on the first of each, with a grid line up from each.
  expect(textAround(shot, november)).toBeGreaterThan(40);
  expect(textAround(shot, december)).toBeGreaterThan(40);
  const lines = gridLines(shot, last + 8, december + 8, paneHeight);
  for (const x of [november, december]) {
    expect(lines.some((line) => Math.abs(line - x) <= 1)).toBe(true);
  }

  // The pointer's date: a box on the time scale, ahead as over the candles.
  const origin = await paneOrigin(page);
  const boxAt = async (x: number) => {
    await page.mouse.move(origin.x + x, origin.y + 200);
    await settle(page);
    const moved = await shoot(page);
    return [-30, -20, 20, 30].map((dx) => moved.at(x + dx, moved.axis.top + 4));
  };
  const past = await boxAt(await xAt(page, -20));
  expect(new Set(past.map(String)).size).toBe(1);
  expect(past[0]).not.toEqual(shot.at(last, shot.axis.top + 4));
  expect(await boxAt(await xAt(page, 25))).toEqual(past);
});

test('a tick chart has no dates ahead: its bars open with the trades', async ({ page }) => {
  await openChart(page, '/?interval=100T');
  await lookAhead(page, 60);
  const [now, ...ahead] = await timesAt(page, [0, 1, 2, 30]);
  expect(now).not.toBeNull();
  expect(ahead).toEqual([null, null, null]);
});

test('weeks, months and years ahead, as far as the view goes', async ({ page, market }) => {
  await openChart(page, '/?interval=1D');
  // Zoomed out as far as the wheel goes, then the last bar near the left edge.
  for (let i = 0; i < 12; i++) {
    await dispatchWheel(page, 600, 400, Array(5).fill({ deltaY: 100 }));
    await settle(page);
  }
  await lookAhead(page, 5_000);
  const reached = async () => {
    const state = await chartState(page);
    return Math.floor(state.logicalRange?.to ?? 0) - (state.barCount - 1);
  };
  const reach = await reached();
  expect(reach).toBeGreaterThan(1_250);
  expect(await timesAt(page, [reach])).toEqual([iso(LAST_DAY + reach * DAY)]);

  // A bar that comes late starts the dates again, as far as the view goes.
  const [bar] = (await chartBars(page)).slice(-1);
  await market.sendBar({ ...(bar as Bar), time: LAST_DAY + 3 * DAY });
  await expect.poll(async () => (await timesAt(page, [0]))[0]).toBe(iso(LAST_DAY + 3 * DAY));
  await settle(page);
  const far = await reached();
  expect(far).toBeGreaterThan(1_250);
  expect(await timesAt(page, [far])).toEqual([iso(LAST_DAY + (3 + far) * DAY)]);

  // On other intervals the dates are theirs.
  await page.getByRole('button', { name: 'W', exact: true }).click();
  await expect
    .poll(() => timesAt(page, [0, 1, 2, 12]))
    .toEqual(['2026-10-12T00:00', '2026-10-19T00:00', '2026-10-26T00:00', '2027-01-04T00:00']);
  await page.getByRole('button', { name: 'M', exact: true }).click();
  await expect
    .poll(() => timesAt(page, [0, 1, 2, 5]))
    .toEqual(['2026-10-01T00:00', '2026-11-01T00:00', '2026-12-01T00:00', '2027-03-01T00:00']);
});

test('a stock’s coming days leave weekends and holidays out', async ({ page }) => {
  await page.clock.setFixedTime(STOCK_NOW);
  await openChart(page, '/?symbol=NASDAQ:AAPL&interval=1D');
  await lookAhead(page, 40);
  // Monday 19 October; Thanksgiving is Thursday 26 November.
  const days = (await timesAt(page, [0, 4, 5, 27, 28, 29])).map((time) => time?.slice(0, 10));
  expect(days).toEqual([
    '2026-10-19',
    '2026-10-23',
    '2026-10-26',
    '2026-11-25',
    '2026-11-27',
    '2026-11-30',
  ]);
});

test('a stock’s coming hours leave the night out, unshaded with extended hours', async ({
  page,
}) => {
  await page.clock.setFixedTime(STOCK_NOW);
  await openChart(page, '/?symbol=NASDAQ:AAPL&interval=60');
  await lookAhead(page, 30);
  expect(await timesAt(page, [0, 5, 6, 7])).toEqual([
    '2026-10-19T10:30',
    '2026-10-19T15:30',
    '2026-10-20T09:30',
    '2026-10-20T10:30',
  ]);

  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Chart settings' });
  await dialog.getByRole('button', { name: 'Session' }).click();
  await page
    .getByRole('listbox', { name: 'Session' })
    .getByRole('option', { name: 'Extended trading hours' })
    .click();
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await expect.poll(async () => (await timesAt(page, [0]))[0]).toBe('2026-10-19T10:00');
  await settle(page);
  expect(await timesAt(page, [9, 10, 11])).toEqual([
    '2026-10-19T19:00',
    '2026-10-20T04:00',
    '2026-10-20T05:00',
  ]);
  const state = await chartState(page);
  expect(state.sessionBands.length).toBeGreaterThan(0);
  const edge = (await xAt(page, 1)) as number;
  expect(Math.max(...state.sessionBands.map((band) => band.right))).toBeLessThan(edge);
});

test('a new bar takes the first date’s place; a late one leaves no empty bars, nor moves the view', async ({
  page,
  market,
}) => {
  await openChart(page, '/?interval=1D');
  await settle(page);
  const before = { x: await xAt(page, 0), ...(await chartState(page)) };
  const last = before.lastBar as Bar;
  const send = async (days: number) => {
    const time = LAST_DAY + days * DAY;
    await market.sendBar({ ...last, time });
    await expect.poll(async () => (await chartState(page)).lastBar?.time).toBe(time);
    await settle(page);
  };
  const spacing = before.logicalRange ? spacingOf(before.logicalRange, before.width) : 0;

  // On time: the view follows it, as it follows any new bar.
  await send(1);
  expect(await xAt(page, 0)).toBeCloseTo(before.x, 3);
  expect(await timesAt(page, [-1, 0, 1])).toEqual([
    '2026-10-18T00:00',
    '2026-10-19T00:00',
    '2026-10-20T00:00',
  ]);

  // Four days without a trade: the bars stay side by side.
  await send(5);
  expect((await chartState(page)).barCount).toBe(before.barCount + 2);
  expect(await xAt(page, 0)).toBeCloseTo(before.x, 3);
  expect((await xAt(page, 0)) - (await xAt(page, -1))).toBeCloseTo(spacing, 3);
  expect(await timesAt(page, [-2, -1, 0, 1, 2])).toEqual([
    '2026-10-18T00:00',
    '2026-10-19T00:00',
    '2026-10-23T00:00',
    '2026-10-24T00:00',
    '2026-10-25T00:00',
  ]);

  // Scrolled back into history, the view stays on its bars, for a bar on time and a late one.
  await chartCall(page, 'scrollBars', -200);
  await settle(page);
  const away = (await chartState(page)).logicalRange;
  for (const days of [6, 10]) {
    await send(days);
    expect((await chartState(page)).logicalRange).toEqual(away);
  }
  expect(await timesAt(page, [-1, 0, 1])).toEqual([
    '2026-10-24T00:00',
    '2026-10-28T00:00',
    '2026-10-29T00:00',
  ]);
});

test('older bars arrive with the dates ahead in place', async ({ page }) => {
  await openChart(page, '/?interval=1D');
  const { barCount } = await chartState(page);
  await chartCall(page, 'scrollBars', -650);
  await expect.poll(async () => (await chartState(page)).barCount).toBeGreaterThan(barCount);
  await settle(page);
  await chartCall(page, 'scrollBars', 10_000);
  await settle(page);
  expect(await timesAt(page, [0, 1, 30])).toEqual([
    iso(LAST_DAY),
    iso(LAST_DAY + DAY),
    iso(LAST_DAY + 30 * DAY),
  ]);
});

test('a vertical line placed ahead on a stock is on a trading day, and stays there', async ({
  page,
  market,
}) => {
  await page.clock.setFixedTime(STOCK_NOW);
  await openChart(page, '/?symbol=NASDAQ:AAPL&interval=1D');
  await lookAhead(page, 20);
  const origin = await paneOrigin(page);
  await page.mouse.move(origin.x + (await xAt(page, 3)), origin.y + 300);
  await page.keyboard.press('Alt+v');
  const drawn = () =>
    page.evaluate(
      () => (window as unknown as DebugWindow).__tradingNerd?.chart?.debugDrawings() ?? null,
    );
  // ⌥V picks the tool; the click places the line, ten bars after the last one.
  await page.mouse.click(origin.x + (await xAt(page, 10)), origin.y + 300);
  await expect.poll(async () => (await drawn())?.drawings.length).toBe(1);
  // Ten trading days after Monday 19 October: Monday 2 November, 09:30 in New York.
  const time = (await drawn())?.drawings[0]?.points[0]?.time ?? 0;
  expect(iso(time)).toBe('2026-11-02T14:30');

  // Days go by, a weekend among them: the line keeps its day, one bar nearer with each.
  const bars = await chartBars(page);
  const last = bars.at(-1) as Bar;
  let near = 10;
  for (const day of ['20', '21', '22', '23', '26', '27']) {
    const opened = Date.parse(`2026-10-${day}T13:30:00Z`) / 1000;
    await market.sendBar({ ...last, time: opened });
    await expect.poll(async () => (await chartState(page)).lastBar?.time).toBe(opened);
    await settle(page);
    near--;
    const line = (await drawn())?.shapes[0]?.handles[0]?.x ?? Number.NaN;
    expect(line).toBeCloseTo(await xAt(page, near), 0);
  }
});

const BY_TIME = `//@version=6
indicator("By time", overlay = true)
if barstate.islast
    float top = high + 1
    line.new(time[20], top, time, top, xloc = xloc.bar_time, color = #ffff00, width = 4)
    line.new(bar_index[20], top + 1, bar_index, top + 1, color = #00ffff, width = 4)
    line.new(time, top + 2, time("", -10), top + 2, xloc = xloc.bar_time, color = #ff00ff, width = 4)
    line.new(bar_index, top + 3, bar_index + 10, top + 3, color = #ff8800, width = 4)
`;

/** The pane xs a color's pixels run between. */
async function colorSpan(page: Page, color: [number, number, number]) {
  const [shot, state] = [await shoot(page), await chartState(page)];
  let from = Number.POSITIVE_INFINITY;
  let to = Number.NEGATIVE_INFINITY;
  for (let y = 0; y < state.paneHeight; y += 1) {
    for (let x = 0; x < state.paneWidth; x += 0.5) {
      const pixel = shot.at(x, y);
      if (pixel.every((channel, i) => Math.abs(channel - (color[i] ?? 0)) < 8)) {
        from = Math.min(from, x);
        to = Math.max(to, x);
      }
    }
  }
  return { from, to };
}

for (const interval of ['1D', '60']) {
  test(`a script’s lines by time are on the bars of its lines by index, on a stock’s ${interval}`, async ({
    page,
  }) => {
    await page.clock.setFixedTime(STOCK_NOW);
    await openChart(page, `/?symbol=NASDAQ:AAPL&interval=${interval}`);
    const panels = page.getByRole('navigation', { name: 'Panels' });
    await panels.getByRole('button', { name: 'Pine Editor' }).click();
    // Monaco's first load, which the dev server compiles on first use, can take a while.
    await expect(page.locator('.monaco-editor').first()).toBeVisible({ timeout: 30_000 });
    await expect
      .poll(() =>
        page.evaluate(() => (window as unknown as DebugWindow).__tradingNerd?.code !== undefined),
      )
      .toBe(true);
    await page.evaluate(
      (source) => (window as unknown as DebugWindow).__tradingNerd?.code?.set(source),
      BY_TIME,
    );
    await page.getByRole('button', { name: 'Add to chart' }).click();
    await panels.getByRole('button', { name: 'Pine Editor' }).click();
    await expect
      .poll(async () => (await chartState(page)).indicators[0]?.drawings.painted.lines)
      .toBe(4);
    await page.mouse.move(5, 5);
    await settle(page);

    const [byTime, byIndex, aheadByTime, aheadByIndex] = [
      await colorSpan(page, [255, 255, 0]),
      await colorSpan(page, [0, 255, 255]),
      await colorSpan(page, [255, 0, 255]),
      await colorSpan(page, [255, 136, 0]),
    ];
    const [back, last, ten] = [await xAt(page, -20), await xAt(page, 0), await xAt(page, 10)];
    expect(Math.abs(byIndex.from - back)).toBeLessThan(3);
    expect(Math.abs(byIndex.to - last)).toBeLessThan(3);
    expect(byTime).toEqual(byIndex);
    expect(Math.abs(aheadByIndex.to - ten)).toBeLessThan(3);
    expect(aheadByTime).toEqual(aheadByIndex);
  });
}
