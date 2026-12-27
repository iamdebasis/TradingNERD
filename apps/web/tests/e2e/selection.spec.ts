import type { Page } from '@playwright/test';
import { type Bar, type Drawing, type DrawingTool, newDrawing } from '@tradingnerd/core';
import { PNG } from 'pngjs';
import {
  chartBars,
  chartCall,
  chartState,
  dispatchWheel,
  expect,
  openChart,
  paneOrigin,
  settle,
  spacingOf,
  test,
} from './fixtures';

/**
 * Selecting the candles or an indicator on the chart (docs/SPEC.md §4.52, §5.30): rings on its
 * lines and a blue box round its legend row, as TradingView's own images show them (Help Center
 * 43000502344, 43000480202, 43000667881); Delete and the mouse wheel's click remove an indicator,
 * and undo brings it back; double-clicks open the settings; the Object tree shares the selection.
 */

const SYMBOL = 'BINANCE:XRPUSDT';

type Rgb = readonly [number, number, number];
const BACKGROUND: Rgb = [15, 15, 15];
/** The rings' blue, the drawings' handles'. */
const RING: Rgb = [30, 83, 229];
/** The selected row's box, and the pointed row's. */
const BOX: Rgb = [41, 98, 255];
const YELLOW: Rgb = [255, 255, 0];
const UP: Rgb = [8, 153, 129];
const DOWN: Rgb = [242, 54, 69];

interface Pt {
  x: number;
  y: number;
}
interface Selection {
  series: string | null;
  rings: { pane: number; x: number; y: number }[];
  cursor: string;
}
type DebugWindow = {
  __tradingNerd?: {
    chart: {
      barX(bar: number): number | null;
      priceToY(price: number): number | null;
      debugBars(): Bar[];
      debugSelection(): Selection;
      debugDrawings(): { drawings: Drawing[]; selection: string[]; shapes: { id: string }[] };
    } | null;
  };
};

const selection = (page: Page): Promise<Selection> =>
  page.evaluate(() => {
    const chart = (window as unknown as DebugWindow).__tradingNerd?.chart;
    if (!chart) throw new Error('The chart is not mounted');
    return chart.debugSelection();
  });
const selected = async (page: Page) => (await selection(page)).series;
const drawingsState = (page: Page) =>
  page.evaluate(() => {
    const chart = (window as unknown as DebugWindow).__tradingNerd?.chart;
    if (!chart) throw new Error('The chart is not mounted');
    const { drawings, selection } = chart.debugDrawings();
    return { ids: drawings.map((drawing) => drawing.id), picked: selection };
  });
const idsOf = async (page: Page) => (await drawingsState(page)).ids;
const pickedOf = async (page: Page) => (await drawingsState(page)).picked;

/** A thick yellow line through the candles' middles. */
const AVERAGE = [
  '//@version=6',
  'indicator("Average", overlay = true)',
  'len = input.int(1, "Length")',
  'plot(ta.sma(hl2, len), "MA", color = #FFFF00, linewidth = 4)',
  '',
].join('\n');

/** Over the candles: a line drawn clear, a stepped one, one over gaps, and dots. */
const PLOTS = [
  '//@version=6',
  'indicator("Plots", overlay = true)',
  'every = bar_index % 5 == 0',
  'plot(5.0, "Clear", color = color.new(color.yellow, 100))',
  'plot(bar_index % 2 == 0 ? 5.5 : 6.0, "Steps", color = #FFFF00, style = plot.style_stepline)',
  'plot(every ? 6.5 : na, "Joined", color = #FFFF00)',
  'plot(every ? 7.0 : na, "Dots", color = #FFFF00, style = plot.style_circles)',
  '',
].join('\n');

type Kept = 'average' | 'plots' | 'rsi' | 'volume' | { rsi: 'hidden' };
/** The chart opens with these indicators on it: "script-1", "rsi-1", "volume-1". */
async function keepIndicators(page: Page, kinds: readonly Kept[]): Promise<void> {
  const list = kinds.map((kind) => {
    if (kind === 'average' || kind === 'plots') {
      return {
        id: 'script-1',
        kind: 'script',
        hidden: false,
        settings: {},
        script: { source: kind === 'average' ? AVERAGE : PLOTS },
      };
    }
    if (typeof kind === 'object') return { id: 'rsi-1', kind: 'rsi', hidden: true };
    return { id: `${kind}-1`, kind, hidden: false };
  });
  await page.addInitScript(
    (stored) => {
      // Once: a reload keeps what the page itself has saved since.
      if (localStorage.getItem('tn.chart.indicators') !== null) return;
      localStorage.setItem('tn.chart.indicators', stored);
    },
    JSON.stringify({ version: 2, list, folded: false }),
  );
}

/** The chart, with these indicators drawn on it. */
async function openWith(page: Page, kinds: readonly Kept[]): Promise<void> {
  if (kinds.length > 0) await keepIndicators(page, kinds);
  await openChart(page);
  await drawn(page, kinds.length);
}
const drawn = (page: Page, count: number) =>
  expect
    .poll(async () => {
      const { indicators } = await chartState(page);
      return indicators.filter(
        ({ calculating, hidden, plots }) =>
          !calculating && (hidden || plots.every((plot) => plot.points > 0)),
      ).length;
    })
    .toBe(count);

async function onChart(page: Page, bar: number, price: number): Promise<Pt> {
  const origin = await paneOrigin(page);
  const x = await chartCall<number | null>(page, 'barX', bar);
  const y = await chartCall<number | null>(page, 'priceToY', price);
  if (x === null || y === null) throw new Error(`Bar ${bar} at ${price} is not on the chart`);
  return { x: origin.x + x, y: origin.y + y };
}

const middle = (bar: Bar) => (bar.high + bar.low) / 2;
const barAt = async (page: Page, share: number) => {
  const { logicalRange: range } = await chartState(page);
  if (!range) throw new Error('No range');
  return Math.round(range.from + (range.to - range.from) * share);
};
/**
 * On a candle about a share of the way across the view: in its body, at the end of it farthest
 * from its middle, where the average is.
 */
async function onCandle(page: Page, share = 0.6): Promise<Pt> {
  const index = await barAt(page, share);
  const bars = await chartBars(page);
  let best: Pt | null = null;
  let room = 0;
  for (let i = index - 12; i <= index + 12; i++) {
    const bar = bars[i];
    if (!bar) continue;
    const { y } = await onChart(page, i, middle(bar));
    for (const [end, other] of [
      [bar.open, bar.close],
      [bar.close, bar.open],
    ] as const) {
      const at = await onChart(page, i, end);
      if (Math.abs(at.y - y) <= room) continue;
      room = Math.abs(at.y - y);
      best = { x: at.x, y: at.y + (other > end ? -2 : 2) };
    }
  }
  if (!best || room < 10) throw new Error(`No candle clear of the average: ${room} px`);
  return best;
}
/** Where the average crosses the candle a share of the way across the view. */
async function onAverage(page: Page, share = 0.6): Promise<Pt> {
  const index = await barAt(page, share);
  return onChart(page, index, middle((await chartBars(page))[index] as Bar));
}
/** On the bare chart: the price pane's top right, over every candle there. */
async function onNothing(page: Page): Promise<Pt> {
  const origin = await paneOrigin(page);
  const { paneWidth } = await chartState(page);
  return { x: origin.x + paneWidth * 0.55, y: origin.y + 60 };
}
const clickAt = (page: Page, { x, y }: Pt, options?: Parameters<Page['mouse']['click']>[2]) =>
  page.mouse.click(x, y, options);
const away = (page: Page) => page.mouse.move(2, 2);

/** A pane's top on the page. */
async function paneTop(page: Page, pane: number): Promise<number> {
  const { panes } = await chartState(page);
  // A 1 px separator between two panes.
  const over = panes.slice(0, pane).reduce((sum, { height }) => sum + height + 1, 0);
  return (await paneOrigin(page)).y + over;
}

const row = (page: Page, id: string) => page.locator(`[data-indicator="${id}"]`);
/** A row's name and buttons, which its box is round. */
const rowHead = (page: Page, id: string) => row(page, id).locator('[data-field="row-head"]');
const title = (page: Page) =>
  page.getByRole('main', { name: 'Chart' }).locator('[data-field="head"]');
const seriesMenu = (page: Page, name: 'Symbol' | 'Indicator') => page.getByRole('menu', { name });

const treePanel = (page: Page) => page.getByRole('complementary', { name: 'Object tree panel' });
const treeRow = (page: Page, key: string) => treePanel(page).locator(`[data-row="${key}"]`);
async function openTree(page: Page): Promise<void> {
  await page
    .getByRole('navigation', { name: 'Panels' })
    .getByRole('button', { name: 'Object tree and data window' })
    .click();
  await expect(treePanel(page)).toBeVisible();
}

const near = (a: Rgb, b: Rgb, by: number) => a.every((c, i) => Math.abs(c - (b[i] ?? 0)) <= by);
class Shot {
  private readonly png: PNG;
  constructor(buffer: Buffer) {
    this.png = PNG.sync.read(buffer);
  }
  /** The color at a device pixel. */
  at(x: number, y: number): Rgb {
    const i = (y * this.png.width + x) * 4;
    const { data } = this.png;
    return [data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0];
  }
}
async function shoot(page: Page): Promise<Shot> {
  await settle(page);
  return new Shot(await page.screenshot());
}

/**
 * The rings on the page, but those the legends are over. Each is measured: 8 px across, its line
 * blue, the background inside and 1 px round it. What's wrong with them, for one check, and how
 * many there were.
 */
async function measureRings(page: Page): Promise<{ wrong: string[]; count: number }> {
  await away(page);
  const { rings } = await selection(page);
  const shot = await shoot(page);
  const origin = await paneOrigin(page);
  const wrong: string[] = [];
  let count = 0;
  for (const [i, ring] of rings.entries()) {
    const x = (origin.x + ring.x) * 2;
    const y = ((await paneTop(page, ring.pane)) + ring.y) * 2;
    // Under a legend, or partly behind another ring.
    if (ring.x < 420 && ring.y < 150) continue;
    if (rings.some((other, j) => j !== i && Math.hypot(other.x - ring.x, other.y - ring.y) < 11)) {
      continue;
    }
    count += 1;
    let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let py = Math.round(y) - 13; py <= y + 13; py++) {
      for (let px = Math.round(x) - 13; px <= x + 13; px++) {
        if (!near(shot.at(px, py), RING, 60)) continue;
        left = Math.min(left, px);
        right = Math.max(right, px);
        top = Math.min(top, py);
        bottom = Math.max(bottom, py);
      }
    }
    const size = [right - left + 1, bottom - top + 1];
    const centre = [(left + right + 1) / 2 - x, (top + bottom + 1) / 2 - y];
    const inside = shot.at(Math.round(x), Math.round(y));
    // The px whose middle is 8.5 to 9.5 device pixels off: past the line, which ends at 8, and
    // short of the background's edge, at 10.
    const before = (at: number) => Math.round(at - 9.5);
    const past = (at: number) => -Math.round(-(at + 8.5));
    const round = [
      shot.at(Math.round(x), before(y)),
      shot.at(Math.round(x), past(y)),
      shot.at(before(x), Math.round(y)),
      shot.at(past(x), Math.round(y)),
    ];
    if (
      size.some((px) => Math.abs(px - 16) > 1) ||
      centre.some((px) => Math.abs(px) > 1) ||
      !near(inside, BACKGROUND, 2) ||
      // A corner of one may be a hair past that edge, a tenth of what's there: never all of it.
      !round.every((color) => near(color, BACKGROUND, 40))
    ) {
      const colors = `inside ${inside} round ${round.join(' ')}`;
      wrong.push(`${ring.pane}:${ring.x},${ring.y} ${size} off ${centre} ${colors}`);
    }
  }
  return { wrong, count };
}

/** A box's outline on the page, measured from inside it: its edges, in CSS px, and its color. */
async function boxRound(page: Page, inside: Pt) {
  const shot = await shoot(page);
  const [x, y] = [Math.round(inside.x * 2), Math.round(inside.y * 2)];
  const line = (color: Rgb) => near(color, BOX, 4) || near(color, [61, 61, 61], 3);
  const find = (dx: number, dy: number) => {
    for (let i = 0; i < 900; i++) {
      const color = shot.at(x + dx * i, y + dy * i);
      if (line(color)) return { at: (dx ? x : y) + (dx + dy) * i, color };
    }
    return null;
  };
  const [top, bottom] = [find(0, -1), find(0, 1)];
  // Along the box's first row of px inside its top line, clear of the text.
  const under = top === null ? y : top.at + 5;
  const across = (dx: number) => {
    for (let i = 0; i < 1200; i++) {
      if (line(shot.at(x + dx * i, under))) return x + dx * i;
    }
    return null;
  };
  const [left, right] = [across(-1), across(1)];
  if (!top || !bottom || left === null || right === null) return null;
  return {
    color: near(top.color, BOX, 4) ? 'blue' : 'grey',
    left: left / 2,
    right: (right + 1) / 2,
    // The lines are 1 px, two device pixels, found by their inner one.
    top: (top.at - 1) / 2,
    height: (bottom.at + 2 - (top.at - 1)) / 2,
  };
}

async function stored(
  page: Page,
  id: string,
  tool: DrawingTool,
  points: [number, number][],
  more: Partial<Drawing> = {},
): Promise<Drawing> {
  const bars = await chartBars(page);
  return {
    ...newDrawing(
      id,
      tool,
      points.map(([bar, price]) => ({ time: (bars[bar] as Bar).time, price })),
    ),
    ...more,
  };
}

test('selects the candles as they’re pressed, with rings on their closes; the bare chart lets them go', async ({
  page,
}) => {
  await openWith(page, []);
  expect(await selection(page)).toMatchObject({ series: null, rings: [] });
  const at = await onCandle(page);
  await page.mouse.move(at.x, at.y);
  expect(await selected(page)).toBeNull();
  await page.mouse.down();
  // On the press, before the button is let go.
  await expect.poll(() => selected(page)).toBe('bars');
  // Over the candles the cursor stays as it is.
  expect((await selection(page)).cursor).toBe('crosshair');
  await page.mouse.up();
  const { rings } = await selection(page);
  const bars = await chartBars(page);
  const { logicalRange, paneWidth } = await chartState(page);
  if (!logicalRange) throw new Error('No range');
  const spacing = spacingOf(logicalRange, paneWidth);
  const step = Math.floor(120 / spacing + 1e-6);
  expect(rings.length).toBeGreaterThan(5);
  // One bar in so many, at most 120 px apart, on the closes. The first load's last bar is number
  // 300, and the rings half a step past the whole ones.
  const last = bars.length - 1;
  const expected: number[] = [];
  for (let bar = Math.max(0, Math.ceil(logicalRange.from)); bar <= last; bar++) {
    if ((300 - (last - bar) - Math.floor(step / 2)) % step === 0) expected.push(bar);
  }
  const places = await Promise.all(
    expected.map(async (bar) => ({
      x: await chartCall<number>(page, 'barX', bar),
      y: await chartCall<number>(page, 'priceToY', (bars[bar] as Bar).close),
    })),
  );
  expect(rings.map(({ pane, x, y }) => [pane, x, y])).toEqual(places.map(({ x, y }) => [0, x, y]));
  const { wrong, count } = await measureRings(page);
  expect(wrong).toEqual([]);
  expect(count).toBeGreaterThan(4);
  // Kept as another candle is pressed, and let go by the bare chart.
  await clickAt(page, await onCandle(page, 0.4));
  expect(await selected(page)).toBe('bars');
  await clickAt(page, await onNothing(page));
  expect(await selection(page)).toMatchObject({ series: null, rings: [] });
});

test('selects an indicator by its line, one thing at a time, a hand over it that closes as it’s pressed', async ({
  page,
}) => {
  await openWith(page, ['average', 'rsi', 'volume']);
  // The candle there is painted over the line, so the pointer is on the candle.
  const covered = await onAverage(page);
  await page.mouse.move(covered.x, covered.y);
  await settle(page);
  expect((await selection(page)).cursor).toBe('crosshair');
  // Between that candle and the next the line is seen, and the pointer is on it.
  const index = await barAt(page, 0.6);
  const bars = await chartBars(page);
  const [a, b] = [index, index + 1].map((bar) => middle(bars[bar] as Bar)) as [number, number];
  const [p, q] = [await onChart(page, index, a), await onChart(page, index + 1, b)];
  const between = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
  await page.mouse.move(between.x, between.y);
  await expect.poll(async () => (await selection(page)).cursor).toBe('pointer');
  await page.mouse.down();
  await expect
    .poll(() => selection(page))
    .toMatchObject({ series: 'script-1', cursor: 'grabbing' });
  await page.mouse.up();
  await expect.poll(async () => (await selection(page)).cursor).toBe('pointer');
  const average = await measureRings(page);
  expect(average.wrong).toEqual([]);
  expect(average.count).toBeGreaterThan(4);
  expect((await selection(page)).cursor).not.toBe('pointer');

  // RSI in its own pane: rings on both its lines at the same bars, none on its levels.
  const rsi = await chartState(page);
  const values = rsi.indicators.find(({ id }) => id === 'rsi-1')?.plots ?? [];
  expect(values).toHaveLength(2);
  await row(page, 'rsi-1').getByRole('button', { name: 'RSI' }).click();
  await expect.poll(() => selected(page)).toBe('rsi-1');
  const onRsi = (await selection(page)).rings;
  expect(new Set(onRsi.map(({ pane }) => pane))).toEqual(new Set([1]));
  const columns = [...new Set(onRsi.map(({ x }) => x))];
  expect(onRsi).toHaveLength(columns.length * 2);
  const lines = await measureRings(page);
  expect(lines.wrong).toEqual([]);
  expect(lines.count).toBeGreaterThan(4);
  // Its line on the chart, where a ring is.
  const ring = onRsi.find(({ x }) => x > 500);
  if (!ring) throw new Error('No ring');
  const top = await paneTop(page, 1);
  const { x: left } = await paneOrigin(page);
  await clickAt(page, await onNothing(page));
  expect(await selected(page)).toBeNull();
  await clickAt(page, { x: left + ring.x, y: top + ring.y });
  expect(await selected(page)).toBe('rsi-1');

  // Volume: the rings on its columns' tops.
  await row(page, 'volume-1').getByRole('button').first().click();
  await expect.poll(() => selected(page)).toBe('volume-1');
  const volume = await measureRings(page);
  expect(volume.wrong).toEqual([]);
  expect(volume.count).toBeGreaterThan(4);
  const shot = await shoot(page);
  const origin = await paneOrigin(page);
  const tops = (await selection(page)).rings.map(({ x, y }) => {
    const px = Math.round((origin.x + x) * 2);
    const at = (dy: number) => shot.at(px, Math.round((origin.y + y + dy) * 2)).join();
    // 7 px under a ring its column shows, and not over it.
    return at(7) !== at(-7);
  });
  expect(tops.filter(Boolean).length).toBeGreaterThan(tops.length / 2);
  // The candles, and the indicator is let go.
  await clickAt(page, await onCandle(page));
  expect(await selected(page)).toBe('bars');
});

test('finds an indicator’s line where it’s drawn: up its steps, over its gaps and on its dots, not where it’s clear', async ({
  page,
}) => {
  await openWith(page, ['plots']);
  // A bar with a point on every line.
  const bar = Math.floor((await barAt(page, 0.6)) / 10) * 10;
  const cursorAt = async ({ x, y }: Pt) => {
    await page.mouse.move(x, y);
    await settle(page);
    return (await selection(page)).cursor;
  };
  const at = (bars: number, price: number) => onChart(page, bar + bars, price);
  const found: Record<string, string> = {
    clear: await cursorAt(await at(0, 5)),
    'along a step': await cursorAt(await at(0, 5.5)),
    // Over half a bar from a straight line between the two points.
    'up a step': await cursorAt(await at(1, 5.6)),
    'over the line’s gap': await cursorAt(await at(2, 6.5)),
    'on a dot': await cursorAt(await at(5, 7)),
    'between two dots': await cursorAt(await at(2, 7)),
  };
  expect(found).toEqual({
    clear: 'crosshair',
    'along a step': 'pointer',
    'up a step': 'pointer',
    'over the line’s gap': 'pointer',
    'on a dot': 'pointer',
    'between two dots': 'crosshair',
  });
  // Nor does a click on the clear line select it.
  await clickAt(page, await at(0, 5));
  expect(await selected(page)).toBeNull();
  await clickAt(page, await at(2, 6.5));
  expect(await selected(page)).toBe('script-1');
  // Its rings are on the lines that show: every one is over the clear one.
  const clear = (await at(0, 5.25)).y - (await paneOrigin(page)).y;
  const { rings } = await selection(page);
  expect(rings.length).toBeGreaterThan(4);
  expect(rings.filter(({ y }) => y > clear)).toEqual([]);
});

test('pans the chart by an indicator pressed and dragged, and keeps the rings on their bars as older ones arrive', async ({
  page,
}) => {
  await openWith(page, ['rsi']);
  // The bars wider than at first, where a page of older ones is a whole number of the rings' steps.
  await dispatchWheel(page, 700, 60, [{ deltaY: -10, ctrlKey: true }]);
  await settle(page);
  await clickAt(page, await onCandle(page));
  /** The times of the bars with rings: read at once, as a drag glides on once it's let go. */
  const ringTimes = () =>
    page.evaluate(() => {
      const chart = (window as unknown as DebugWindow).__tradingNerd?.chart;
      if (!chart) throw new Error('The chart is not mounted');
      const times = new Map(chart.debugBars().map(({ time }, i) => [chart.barX(i), time]));
      return chart.debugSelection().rings.map(({ x }) => times.get(x) ?? 0);
    });
  const before = await ringTimes();
  const count = (await chartBars(page)).length;
  const from = await onCandle(page, 0.3);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 300, from.y, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => selected(page)).toBe('bars');
  const panned = await ringTimes();
  const step = (before[1] ?? 0) - (before[0] ?? 0);
  expect(step).toBeGreaterThan(0);
  expect(panned[0]).toBeLessThan(before[0] ?? 0);
  // On the same bars where both views show them, and the same way apart.
  const phase = (time: number) => (((time - (before[0] ?? 0)) % step) + step) % step;
  expect(panned.map(phase)).toEqual(panned.map(() => 0));
  // Far back, until a page of older bars has come: still the same bars.
  await chartCall(page, 'scrollBars', -count);
  await expect.poll(async () => (await chartBars(page)).length).toBeGreaterThan(count);
  await settle(page);
  const all = await chartBars(page);
  const bar = (all[1]?.time ?? 0) - (all[0]?.time ?? 0);
  expect((all.length - count) % (step / bar)).not.toBe(0);
  const older = await ringTimes();
  expect(older.length).toBeGreaterThan(4);
  expect(older.map(phase)).toEqual(older.map(() => 0));
  expect(await selected(page)).toBe('bars');
  // Zoomed in, the bars wider: more of them have rings, still at most 120 px apart.
  await dispatchWheel(
    page,
    700,
    60,
    Array.from({ length: 6 }, () => ({ deltaY: -20, ctrlKey: true })),
  );
  await settle(page);
  const { rings } = await selection(page);
  const gaps = rings.slice(1).map(({ x }, i) => x - (rings[i]?.x ?? 0));
  expect(Math.max(...gaps)).toBeLessThanOrEqual(120.5);
  expect(Math.min(...gaps)).toBeGreaterThan(60);
});

test('moves the last ring with the live candle, and keeps the others where they are as a new one opens', async ({
  page,
  market,
}) => {
  await openWith(page, ['average']);
  const last = (await chartBars(page)).length - 1;
  const bar = (await chartBars(page))[last] as Bar;
  // Zoomed in on the last candle until every one has a ring.
  const { x } = await onChart(page, last, bar.close);
  const main = await page.locator('main').boundingBox();
  const zoom = Array.from({ length: 130 }, () => ({ deltaY: -20, ctrlKey: true }));
  await dispatchWheel(page, Math.round(x - (main?.x ?? 0)), 60, zoom);
  await settle(page);
  await clickAt(page, await onChart(page, last, (bar.open + bar.close) / 2));
  await expect.poll(() => selected(page)).toBe('bars');
  /**
   * How far off each of these bars' rings is, to a thousandth of a px, from its close, or from its middle, where the
   * average's line is; null for none.
   */
  const offs = (at: 'close' | 'middle', ...of: number[]) =>
    page.evaluate(
      ({ at, of }) => {
        const chart = (window as unknown as DebugWindow).__tradingNerd?.chart;
        if (!chart) throw new Error('The chart is not mounted');
        const bars = chart.debugBars();
        const { rings } = chart.debugSelection();
        return of.map((i) => {
          const ring = rings.find((one) => one.pane === 0 && one.x === chart.barX(i));
          const { high = Number.NaN, low = Number.NaN, close = Number.NaN } = bars[i] ?? {};
          const price = at === 'close' ? close : (high + low) / 2;
          const off = Math.abs((ring?.y ?? 0) - (chart.priceToY(price) ?? Number.NaN));
          return ring ? Math.round(off * 1000) / 1000 : null;
        });
      },
      { at, of },
    );
  expect(await offs('close', last - 2, last - 1, last)).toEqual([0, 0, 0]);
  const lastRing = async () => (await selection(page)).rings.at(-1)?.y ?? 0;
  const before = await lastRing();
  const moved = { ...bar, close: bar.close * 1.03, high: Math.max(bar.high, bar.close * 1.03) };
  await market.sendBar(moved);
  await expect.poll(async () => before - (await lastRing())).toBeGreaterThan(4);
  expect(await offs('close', last - 2, last - 1, last)).toEqual([0, 0, 0]);
  // A new candle: its own ring, and the others on theirs still.
  const next = { ...moved, time: bar.time + 86_400, open: moved.close, close: moved.close * 0.99 };
  await market.sendBar(next);
  await expect.poll(async () => (await chartBars(page)).length).toBe(last + 2);
  await expect.poll(() => offs('close', last - 1, last, last + 1)).toEqual([0, 0, 0]);
  expect(await selected(page)).toBe('bars');
  // An indicator's follow its line the same way.
  await row(page, 'script-1').getByRole('button', { name: 'Average' }).click();
  await expect.poll(() => selected(page)).toBe('script-1');
  await expect.poll(() => offs('middle', last - 1, last, last + 1)).toEqual([0, 0, 0]);
  const line = await lastRing();
  await market.sendBar({ ...next, high: next.high * 1.03 });
  await expect.poll(async () => Math.abs((await lastRing()) - line)).toBeGreaterThan(2);
  await expect.poll(() => offs('middle', last - 1, last, last + 1)).toEqual([0, 0, 0]);
  expect(await selected(page)).toBe('script-1');
});

test('paints the selected indicator over the candles, and its rings over it, until it’s let go', async ({
  page,
}) => {
  await openWith(page, ['average']);
  // A candle whose body is tall round its middle, and far from every ring.
  const bars = await chartBars(page);
  const [from, to] = [await barAt(page, 0.55), await barAt(page, 0.95)];
  await row(page, 'script-1').getByRole('button', { name: 'Average' }).click();
  const { rings } = await selection(page);
  let best: { at: Pt; room: number } | null = null;
  const origin = await paneOrigin(page);
  for (let i = from; i <= to; i++) {
    const bar = bars[i];
    if (!bar) continue;
    const at = await onChart(page, i, middle(bar));
    const low = await onChart(page, i, Math.min(bar.open, bar.close));
    const high = await onChart(page, i, Math.max(bar.open, bar.close));
    const room = Math.min(low.y - at.y, at.y - high.y);
    const clear = rings.every(({ x }) => Math.abs(origin.x + x - at.x) > 12);
    if (clear && room > (best?.room ?? 4)) best = { at, room };
  }
  if (!best) throw new Error('No tall candle');
  const { at } = best;
  const color = async () => {
    await away(page);
    const rgb = (await shoot(page)).at(Math.floor(at.x * 2), Math.floor(at.y * 2));
    if (near(rgb, YELLOW, 6)) return 'line';
    return near(rgb, UP, 6) || near(rgb, DOWN, 6) ? 'candle' : rgb.join();
  };
  expect(await color()).toBe('line');
  await page.keyboard.press('Escape');
  await expect.poll(() => selected(page)).toBeNull();
  expect(await color()).toBe('candle');
  // The candles selected are over it, as ever.
  await clickAt(page, at);
  await expect.poll(() => selected(page)).toBe('bars');
  expect(await color()).toBe('candle');
});

test('covers a ring with what the pointer is on, but never with what’s selected', async ({
  page,
}) => {
  await openWith(page, ['average']);
  await row(page, 'script-1').getByRole('button', { name: 'Average' }).click();
  // A ring in a candle's body, which runs well past it, to point at under the ring.
  const { rings } = await selection(page);
  const bars = await chartBars(page);
  const { logicalRange, paneWidth } = await chartState(page);
  if (!logicalRange) throw new Error('No range');
  const spacing = spacingOf(logicalRange, paneWidth);
  const last = await chartCall<number>(page, 'barX', bars.length - 1);
  const origin = await paneOrigin(page);
  let best: { ring: Pt; foot: Pt } | null = null;
  for (const { x, y } of rings) {
    const index = Math.round(bars.length - 1 - (last - x) / spacing);
    const bar = bars[index];
    if (!bar || x < 420) continue;
    const foot = await onChart(page, index, Math.min(bar.open, bar.close));
    const head = await onChart(page, index, Math.max(bar.open, bar.close));
    const ring = { x: origin.x + x, y: origin.y + y };
    if (ring.y - head.y < 3 || foot.y - ring.y <= (best ? best.foot.y - best.ring.y : 9)) continue;
    // Not where the line, in front while it's selected, runs down the candle.
    await page.mouse.move(foot.x, foot.y - 2);
    if ((await selection(page)).cursor === 'crosshair') best = { ring, foot };
  }
  if (!best) throw new Error('No ring on a tall candle');
  const { ring, foot } = best;
  // Inside the ring, off its middle, where the crosshair goes: the background or what covers it.
  const inside = async () => {
    const rgb = (await shoot(page)).at(Math.floor(ring.x * 2) + 3, Math.floor(ring.y * 2) + 2);
    if (near(rgb, BACKGROUND, 2)) return 'ring';
    return near(rgb, UP, 6) || near(rgb, DOWN, 6) ? 'candle' : rgb.join();
  };
  await away(page);
  expect(await inside()).toBe('ring');
  // The candle pointed at covers the ring with the line, as TradingView's does (43000474299).
  await page.mouse.move(foot.x, foot.y - 2);
  await expect.poll(inside).toBe('candle');
  expect(await selected(page)).toBe('script-1');
  await away(page);
  await expect.poll(inside).toBe('ring');
  // Selected and pointed at, it's under its own rings.
  await clickAt(page, { x: foot.x, y: foot.y - 2 });
  await expect.poll(() => selected(page)).toBe('bars');
  const close = (await selection(page)).rings.find(({ x }) => Math.abs(origin.x + x - ring.x) < 1);
  if (!close) throw new Error('No ring on the candle');
  await settle(page);
  // Off the crosshair, which goes over the rings' middles as the pointer does.
  const shot = await shoot(page);
  expect(
    near(
      shot.at(Math.round(ring.x * 2) + 3, Math.round((origin.y + close.y) * 2) + 3),
      BACKGROUND,
      2,
    ),
  ).toBe(true);
});

test('puts the line the pointer is on over a selected drawing that crosses it', async ({
  page,
  market,
}) => {
  await openWith(page, ['plots']);
  const bar = Math.floor((await barAt(page, 0.6)) / 10) * 10;
  market.drawings.set(SYMBOL, [await stored(page, 'v', 'vertical-line', [[bar, 6.5]])]);
  await openWith(page, ['plots']);
  await expect.poll(() => idsOf(page)).toEqual(['v']);
  // Picked by its line, between the candles and the plots.
  await clickAt(page, await onChart(page, bar, 4));
  await expect.poll(() => pickedOf(page)).toEqual(['v']);
  const cross = await onChart(page, bar, 6.5);
  /** Down the middle of the drawing, where the line at 6.5 crosses it. */
  const crossing = async () => {
    const shot = await shoot(page);
    const column = [-3, -2, -1, 0, 1, 2, 3].map((dy) =>
      shot.at(Math.floor(cross.x * 2), Math.floor(cross.y * 2) + dy),
    );
    return column.some((color) => near(color, YELLOW, 6)) ? 'line' : 'drawing';
  };
  await away(page);
  expect(await crossing()).toBe('drawing');
  const line = await onChart(page, bar + 20, 6.5);
  await page.mouse.move(line.x, line.y);
  await expect.poll(async () => (await selection(page)).cursor).toBe('pointer');
  expect(await crossing()).toBe('line');
  expect(await pickedOf(page)).toEqual(['v']);
});

test('puts TradingView’s box round a row under the pointer, blue once selected, over its values', async ({
  page,
}) => {
  await openWith(page, ['average', 'volume']);
  for (const [id, buttons] of [
    ['script-1', 5],
    ['volume-1', 4],
  ] as const) {
    const name = row(page, id).getByRole('button').first();
    const words = await name.boundingBox();
    if (!words) throw new Error('No name');
    const values = row(page, id).locator('[data-plot]').first();
    const inside = { x: words.x + words.width + 1, y: words.y + words.height / 2 };
    await away(page);
    expect(await boxRound(page, inside), `${id} at rest`).toBeNull();
    await expect(row(page, id).getByRole('button')).toHaveCount(1);
    await name.hover();
    const pointed = await boxRound(page, inside);
    expect(pointed, id).toMatchObject({ color: 'grey', height: 24 });
    // From 5 px left of the name to its last button's end, the buttons 28 px wide with no gap.
    expect(Math.abs((pointed?.left ?? 0) - (words.x - 5))).toBeLessThanOrEqual(0.5);
    const places = await rowHead(page, id)
      .getByRole('button')
      .evaluateAll((all) => all.slice(1).map((button) => button.getBoundingClientRect().toJSON()));
    expect(places).toHaveLength(buttons);
    for (const [i, box] of (places as DOMRect[]).entries()) {
      expect([box.width, box.height]).toEqual([28, 20]);
      if (i > 0) expect(box.x - (places[i - 1] as DOMRect).x).toBeCloseTo(28, 3);
    }
    const end = places.at(-1) as DOMRect;
    expect((pointed?.right ?? 0) - end.right).toBeGreaterThan(0);
    expect((pointed?.right ?? 0) - end.right).toBeLessThanOrEqual(6);
    // Over the values: the pixels of what's under it are the background's or a button's.
    expect((await values.boundingBox())?.x ?? 0).toBeLessThan(pointed?.right ?? 0);
    await name.click();
    await expect.poll(() => selected(page)).toBe(id);
    await away(page);
    // Kept with the pointer away: the same box, blue.
    expect(await boxRound(page, inside), id).toEqual({ ...pointed, color: 'blue' });
    await expect(rowHead(page, id).getByRole('button')).toHaveCount(buttons + 1);
    await clickAt(page, await onNothing(page));
    await away(page);
    expect(await boxRound(page, inside), `${id} let go`).toBeNull();
  }
  // The title's, once the candles are selected.
  const head = await title(page).boundingBox();
  if (!head) throw new Error('No title');
  await title(page).click({ position: { x: 60, y: head.height / 2 } });
  await expect.poll(() => selected(page)).toBe('bars');
  await away(page);
  // Between its outline and the logo.
  const inside = { x: head.x - 1, y: head.y + head.height / 2 };
  expect(await boxRound(page, inside)).toMatchObject({ color: 'blue', height: 24 });
  await expect(title(page).getByRole('button', { name: 'More' })).toBeVisible();
});

test('is selected by its row’s buttons and by a right-click, and stays so through its menu and settings', async ({
  page,
}) => {
  await openWith(page, ['average', 'volume']);
  const button = (id: string, name: string) => rowHead(page, id).getByRole('button', { name });
  await row(page, 'volume-1').hover();
  await button('volume-1', 'Hide').click();
  expect(await selected(page)).toBe('volume-1');
  // Hidden, it has no rings (ours).
  await expect.poll(async () => (await selection(page)).rings).toEqual([]);
  await button('volume-1', 'Show').click();
  await expect.poll(async () => (await selection(page)).rings.length).toBeGreaterThan(4);
  await row(page, 'script-1').hover();
  await button('script-1', 'Settings').click();
  expect(await selected(page)).toBe('script-1');
  const dialog = page.getByRole('dialog', { name: 'Average' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await expect(dialog).toBeHidden();
  expect(await selected(page)).toBe('script-1');
  await row(page, 'volume-1').hover();
  await button('volume-1', 'More').click();
  await expect(seriesMenu(page, 'Indicator')).toBeVisible();
  expect(await selected(page)).toBe('volume-1');
  await page.keyboard.press('Escape');
  await expect(seriesMenu(page, 'Indicator')).toBeHidden();
  expect(await selected(page)).toBe('volume-1');
  // A right-click, on the row and on the chart: the menu's Remove names its key.
  await button('script-1', 'Average').click({ button: 'right' });
  expect(await selected(page)).toBe('script-1');
  await expect(seriesMenu(page, 'Indicator').getByRole('menuitem', { name: /^Remove/ })).toHaveText(
    /^Remove(⌫|Del)$/,
  );
  await page.keyboard.press('Escape');
  await clickAt(page, await onCandle(page), { button: 'right' });
  await expect(seriesMenu(page, 'Symbol')).toBeVisible();
  expect(await selected(page)).toBe('bars');
  await expect(seriesMenu(page, 'Symbol').getByRole('menuitem', { name: /^Remove/ })).toHaveCount(
    0,
  );
  await page.keyboard.press('Escape');
  // Escape closes what's open first, then lets go.
  await expect(seriesMenu(page, 'Symbol')).toBeHidden();
  expect(await selected(page)).toBe('bars');
  await page.keyboard.press('Escape');
  expect(await selected(page)).toBeNull();
  // From the keyboard: Tab to a row's name, and Enter.
  await button('script-1', 'Average').focus();
  await page.keyboard.press('Enter');
  expect(await selected(page)).toBe('script-1');
});

test('removes the selected indicator with Delete or Backspace; undo brings it back, settings, drawings and all', async ({
  page,
  market,
}) => {
  await openWith(page, ['average', 'rsi']);
  const left = await barAt(page, 0.3);
  market.drawings.set(SYMBOL, [
    await stored(page, 'x', 'horizontal-line', [[left, 1.3]]),
    await stored(page, 'r', 'horizontal-line', [[left, 50]], { pane: 'rsi-1' }),
  ]);
  market.drawings.set('BINANCE:LINKUSDT', [
    await stored(page, 'l', 'horizontal-line', [[left, 40]], { pane: 'rsi-1' }),
  ]);
  await page.reload();
  await openChart(page);
  await drawn(page, 2);
  await expect.poll(() => idsOf(page)).toEqual(['x', 'r']);
  // The candles can't be removed.
  await clickAt(page, await onCandle(page, 0.4));
  await page.keyboard.press('Delete');
  await page.keyboard.press('Backspace');
  expect(await selected(page)).toBe('bars');
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
  // A length of its own, to be there again after undo.
  const name = row(page, 'rsi-1').getByRole('button', { name: 'RSI' });
  await name.dblclick();
  const dialog = page.getByRole('dialog', { name: 'RSI' });
  await dialog.getByLabel('RSI Length').fill('21');
  await dialog.getByLabel('RSI Length').press('Enter');
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await expect(name).toHaveText(/21/);
  await name.click();
  const { panes } = await chartState(page);
  await page.keyboard.press('Delete');
  await expect(row(page, 'rsi-1')).toHaveCount(0);
  expect(await selection(page)).toMatchObject({ series: null, rings: [] });
  await expect.poll(async () => (await chartState(page)).panes.length).toBe(1);
  await expect.poll(() => idsOf(page)).toEqual(['x']);
  await expect.poll(() => market.drawings.get(SYMBOL)?.map((d) => d.id)).toEqual(['x']);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(name).toHaveText(/21/);
  await expect.poll(() => idsOf(page)).toEqual(['x', 'r']);
  await expect.poll(() => market.drawings.get(SYMBOL)?.map((d) => d.id)).toEqual(['x', 'r']);
  await expect.poll(async () => (await chartState(page)).panes).toEqual(panes);
  // Back, and not selected (ours).
  expect(await selected(page)).toBeNull();
  await page.getByRole('button', { name: 'Redo' }).click();
  await expect(row(page, 'rsi-1')).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+KeyZ');
  await expect(name).toHaveText(/21/);
  // Backspace too; the other symbol's drawing on its pane stays until a page load has let it go.
  await name.click();
  await page.keyboard.press('Backspace');
  await expect(row(page, 'rsi-1')).toHaveCount(0);
  expect(market.droppedPanes).toEqual([]);
  await expect.poll(() => market.drawings.get(SYMBOL)?.map((d) => d.id)).toEqual(['x']);
  await openChart(page);
  await expect.poll(() => market.droppedPanes).toEqual([['rsi-1']]);
  expect(market.drawings.get('BINANCE:LINKUSDT')).toEqual([]);
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
  await expect(row(page, 'rsi-1')).toHaveCount(0);
  await expect(row(page, 'script-1')).toHaveCount(1);
});

test('brings an indicator back before its pane is built, its drawings drawn once it is', async ({
  page,
  market,
}) => {
  await openWith(page, ['rsi']);
  const [left, right] = [await barAt(page, 0.3), await barAt(page, 0.6)];
  /** With words in it: a text box with none goes once it's let go (D5a). */
  const worded = async (
    id: string,
    tool: DrawingTool,
    bar: number,
    more: Partial<Drawing> = {},
  ) => {
    const drawing = await stored(page, id, tool, [[bar, 50]], { pane: 'rsi-1', ...more });
    drawing.style.text.value = id;
    return drawing;
  };
  market.drawings.set(SYMBOL, [
    await stored(page, 'l', 'horizontal-line', [[left, 50]], { pane: 'rsi-1' }),
    await worded('n', 'text', left, { anchored: { x: 0.5, y: 0.5 } }),
    await worded('s', 'signpost', right),
  ]);
  await page.reload();
  await openChart(page);
  await drawn(page, 1);
  const shapes = () =>
    page.evaluate(() => {
      const chart = (window as unknown as DebugWindow).__tradingNerd?.chart;
      return chart?.debugDrawings().shapes.map(({ id }) => id) ?? [];
    });
  const all = ['l', 'n', 's'];
  await expect.poll(async () => (await shapes()).sort()).toEqual(all);
  await row(page, 'rsi-1').getByRole('button', { name: 'RSI' }).click();
  await page.keyboard.press('Delete');
  await expect.poll(async () => (await chartState(page)).panes.length).toBe(1);
  await settle(page);
  // The library builds a new pane on the next frame, which is held here.
  await page.evaluate(() => {
    const frame = window.requestAnimationFrame;
    const held: FrameRequestCallback[] = [];
    window.requestAnimationFrame = (callback) => held.push(callback);
    Object.assign(window, {
      letFramesGo: () => {
        window.requestAnimationFrame = frame;
        for (const callback of held) frame(callback);
      },
    });
  });
  await page.keyboard.press('ControlOrMeta+KeyZ');
  await expect.poll(async () => (await idsOf(page)).sort()).toEqual(all);
  expect(await shapes()).toEqual([]);
  await page.evaluate(() => (window as unknown as { letFramesGo(): void }).letFramesGo());
  await expect.poll(async () => (await shapes()).sort()).toEqual(all);
  expect((await chartState(page)).panes).toHaveLength(2);
});

test('opens the settings with a double-click on the candles, on an indicator’s line or on its name', async ({
  page,
}) => {
  await openWith(page, ['rsi']);
  const settings = page.getByRole('dialog', { name: 'Chart settings' });
  const candle = await onCandle(page);
  await page.mouse.dblclick(candle.x, candle.y);
  await expect(settings).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(settings).toBeHidden();
  const rsi = page.getByRole('dialog', { name: 'RSI' });
  await row(page, 'rsi-1').getByRole('button', { name: 'RSI' }).dblclick();
  await expect(rsi).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(rsi).toBeHidden();
  // On its line, where a ring shows it.
  const ring = (await selection(page)).rings.find(({ x }) => x > 500);
  if (!ring) throw new Error('No ring');
  const { x } = await paneOrigin(page);
  await page.mouse.dblclick(x + ring.x, (await paneTop(page, 1)) + ring.y);
  await expect(rsi).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(rsi).toBeHidden();
  // On the bare chart: nothing.
  const bare = await onNothing(page);
  await page.mouse.dblclick(bare.x, bare.y);
  await settle(page);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('removes a drawing, an indicator’s line or its name with a click of the mouse wheel, never the candles', async ({
  page,
  market,
}) => {
  await openWith(page, ['average', 'rsi', 'volume']);
  const [from, to] = [await barAt(page, 0.2), await barAt(page, 0.3)];
  const { priceRange } = await chartState(page);
  if (!priceRange) throw new Error('No prices');
  const price = priceRange.from + (priceRange.to - priceRange.from) * 0.92;
  const low = priceRange.from + (priceRange.to - priceRange.from) * 0.97;
  market.drawings.set(SYMBOL, [
    await stored(page, 'a', 'trend-line', [
      [from, price],
      [to, price],
    ]),
    await stored(
      page,
      'k',
      'trend-line',
      [
        [from, low],
        [to, low],
      ],
      { locked: true },
    ),
  ]);
  await page.reload();
  await openChart(page);
  await drawn(page, 3);
  await expect.poll(() => idsOf(page)).toEqual(['a', 'k']);
  const wheel = { button: 'middle' } as const;
  const half = Math.round((from + to) / 2);
  // A text selected, which a Linux browser pastes with the wheel's click: no Text comes of it.
  await page.getByRole('button', { name: 'Symbol Search' }).click();
  await page.keyboard.type('pasted');
  await page.keyboard.press('ControlOrMeta+KeyA');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // A locked drawing stays, as with Delete.
  await clickAt(page, await onChart(page, half, low), wheel);
  await clickAt(page, await onChart(page, half, price), wheel);
  await expect.poll(() => idsOf(page)).toEqual(['k']);
  // The candles: nothing goes, and nothing is selected by the wheel.
  await clickAt(page, await onCandle(page, 0.45), wheel);
  await clickAt(page, await onNothing(page), wheel);
  expect(await selected(page)).toBeNull();
  // An indicator's name.
  await row(page, 'volume-1').getByRole('button').first().click(wheel);
  await expect(row(page, 'volume-1')).toHaveCount(0);
  // Its line: RSI's, where a ring showed it.
  await row(page, 'rsi-1').getByRole('button', { name: 'RSI' }).click();
  const ring = (await selection(page)).rings.find(({ x }) => x > 500);
  if (!ring) throw new Error('No ring');
  const { x } = await paneOrigin(page);
  const y = (await paneTop(page, 1)) + ring.y;
  await clickAt(page, await onNothing(page));
  await page.mouse.move(x + ring.x, y);
  await clickAt(page, { x: x + ring.x, y }, wheel);
  await expect(row(page, 'rsi-1')).toHaveCount(0);
  await expect(row(page, 'script-1')).toHaveCount(1);
  expect(await idsOf(page)).toEqual(['k']);
  // Each its own step back.
  for (const id of ['rsi-1', 'volume-1']) {
    await page.keyboard.press('ControlOrMeta+KeyZ');
    await expect(row(page, id)).toHaveCount(1);
  }
  await page.keyboard.press('ControlOrMeta+KeyZ');
  await expect.poll(() => idsOf(page)).toEqual(['a', 'k']);
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
});

test('shares one selection with the drawings and the Object tree', async ({ page, market }) => {
  await openWith(page, ['average', 'volume']);
  const [from, to] = [await barAt(page, 0.2), await barAt(page, 0.3)];
  const { priceRange } = await chartState(page);
  if (!priceRange) throw new Error('No prices');
  const price = priceRange.from + (priceRange.to - priceRange.from) * 0.92;
  market.drawings.set(SYMBOL, [
    await stored(page, 'a', 'trend-line', [
      [from, price],
      [to, price],
    ]),
  ]);
  await page.reload();
  await openChart(page);
  await drawn(page, 2);
  await expect.poll(() => idsOf(page)).toEqual(['a']);
  await openTree(page);
  const picked = () =>
    treePanel(page)
      .locator('[data-row][aria-selected="true"]')
      .evaluateAll((rows) => rows.map((item) => (item as HTMLElement).dataset.row));
  // From the tree to the chart.
  for (const [key, id] of [
    ['i:volume-1', 'volume-1'],
    ['symbol', 'bars'],
    ['i:script-1', 'script-1'],
  ] as const) {
    await treeRow(page, key).click();
    await expect.poll(() => selected(page)).toBe(id);
    await expect.poll(picked).toEqual([key]);
  }
  await treeRow(page, 'd:a').click();
  await expect.poll(() => pickedOf(page)).toEqual(['a']);
  expect(await selected(page)).toBeNull();
  await expect.poll(picked).toEqual(['d:a']);
  // And from the chart to the tree.
  await clickAt(page, await onCandle(page, 0.5));
  await expect.poll(picked).toEqual(['symbol']);
  expect(await pickedOf(page)).toEqual([]);
  await clickAt(page, await onChart(page, Math.round((from + to) / 2), price));
  await expect.poll(picked).toEqual(['d:a']);
  expect(await selected(page)).toBeNull();
  await row(page, 'volume-1').getByRole('button').first().click();
  await expect.poll(picked).toEqual(['i:volume-1']);
  expect(await pickedOf(page)).toEqual([]);
  await clickAt(page, await onNothing(page));
  await expect.poll(picked).toEqual([]);
  // Delete with the tree's row selected: from the panel too.
  await treeRow(page, 'i:volume-1').click();
  await expect.poll(() => selected(page)).toBe('volume-1');
  await page.keyboard.press('Delete');
  await expect(treeRow(page, 'i:volume-1')).toHaveCount(0);
  await expect(row(page, 'volume-1')).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+KeyZ');
  await expect(treeRow(page, 'i:volume-1')).toHaveCount(1);
});

test('keeps the selection over an interval and a symbol change, and gives it no presses with a tool in hand', async ({
  page,
}) => {
  await openWith(page, ['rsi']);
  await row(page, 'rsi-1').getByRole('button', { name: 'RSI' }).click();
  await expect.poll(() => selected(page)).toBe('rsi-1');
  await page.getByRole('button', { name: 'W', exact: true }).click();
  await expect.poll(async () => (await selection(page)).rings.length).toBeGreaterThan(4);
  await drawn(page, 1);
  expect(await selected(page)).toBe('rsi-1');
  await page
    .getByRole('complementary', { name: 'Watchlist' })
    .getByRole('button', { name: 'LINKUSDT', exact: true })
    .click();
  await expect(title(page)).toContainText('LINK / TetherUS');
  await drawn(page, 1);
  expect(await selected(page)).toBe('rsi-1');
  await expect.poll(async () => (await selection(page)).rings.length).toBeGreaterThan(4);
  // A trend line's clicks on the candles are the tool's.
  await clickAt(page, await onNothing(page));
  await page
    .getByRole('navigation', { name: 'Drawing tools' })
    .getByRole('button', { name: 'Trendline' })
    .click();
  await clickAt(page, await onCandle(page, 0.3));
  expect(await selected(page)).toBeNull();
  await clickAt(page, await onCandle(page, 0.6));
  await expect.poll(async () => (await idsOf(page)).length).toBe(1);
  expect(await selected(page)).toBeNull();
  // Nor does the eraser's, which takes drawings alone, select them.
  const cursors = page
    .getByRole('navigation', { name: 'Drawing tools' })
    .getByRole('button', { name: 'Cursors', exact: true, includeHidden: true });
  const pickCursor = async (name: string) => {
    await cursors.locator('..').hover();
    await cursors.click();
    await page.getByRole('menuitemradio', { name, exact: true }).click();
  };
  await pickCursor('Eraser');
  const candle = await onCandle(page, 0.8);
  await clickAt(page, candle);
  expect(await selected(page)).toBeNull();
  await pickCursor('Cross');
  await clickAt(page, candle);
  await expect.poll(() => selected(page)).toBe('bars');
});

const longTasks = (page: Page) =>
  page.evaluate(() => {
    const tasks: number[] = [];
    (window as unknown as { tasks: number[] }).tasks = tasks;
    new PerformanceObserver((entries) => {
      for (const entry of entries.getEntries()) tasks.push(entry.duration);
    }).observe({ type: 'longtask' });
  });

test('panning with an indicator selected keeps every task short', {
  tag: '@speed',
}, async ({ page }) => {
  await openWith(page, ['average', 'rsi', 'volume']);
  await row(page, 'rsi-1').getByRole('button', { name: 'RSI' }).click();
  await expect.poll(async () => (await selection(page)).rings.length).toBeGreaterThan(8);
  await longTasks(page);
  for (let i = 0; i < 30; i++) {
    await dispatchWheel(page, 700, 60, [{ deltaX: i % 2 ? 40 : -60 }]);
    await settle(page);
  }
  const tasks = await page.evaluate(() => (window as unknown as { tasks: number[] }).tasks);
  // A long task is over 50 ms; none comes near what would make the pan stutter.
  expect(Math.max(0, ...tasks), `long tasks: ${tasks.join(', ')}`).toBeLessThan(100);
  expect(await selected(page)).toBe('rsi-1');
});
