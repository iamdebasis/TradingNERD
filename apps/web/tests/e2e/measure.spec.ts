import type { Page } from '@playwright/test';
import { type Bar, type Drawing, type DrawingTool, newDrawing } from '@tradingnerd/core';
import { PNG } from 'pngjs';
import {
  chartBars,
  chartCall,
  chartState,
  expect,
  indexAtX,
  openChart,
  paneOrigin,
  settle,
  test,
} from './fixtures';

/**
 * Measuring, milestone D6a (docs/SPEC.md §5.27): the left toolbar's Measure and Zoom In, after
 * the Icons between separators, and Zoom Out after a zoom; a measurement from a Shift+click or the
 * ruler, its label of every stat (TradingView's Help Center GIF of January 2025), the ruler lit
 * and the legend hidden while measuring, gone on the next click, Escape or a right-click; Zoom
 * In's area zoomed into, across and down, and Zoom Out going back; the Forecasting and
 * measurement tools' three ranges placed with their labels, set in their settings and on their
 * floating toolbar.
 */

const SYMBOL = 'BINANCE:XRPUSDT';

interface Pt {
  x: number;
  y: number;
}

interface Point {
  time: number;
  price: number;
}

interface Label {
  rows: string[];
  left: number;
  top: number;
  width: number;
  height: number;
}

interface MeasureDebug {
  drawings: { id: string; tool: string }[];
  settings: { tool: string | null; mode: string | null };
  span: {
    kind: 'measure' | 'zoom';
    pane: number;
    state: string;
    from: Point;
    to: Point;
    box: { left: number; top: number; right: number; bottom: number } | null;
  } | null;
  labels: Record<string, Label>;
  shapes: { id: string; pane: number; lines: Pt[][] }[];
}

type DebugWindow = {
  __tradingNerd?: {
    chart: { debugDrawings(): MeasureDebug; selectDrawings(ids: string[]): void } | null;
  };
};

async function debugOf(page: Page): Promise<MeasureDebug> {
  const state = await page.evaluate(
    () => (window as unknown as DebugWindow).__tradingNerd?.chart?.debugDrawings() ?? null,
  );
  if (!state) throw new Error('The chart is not mounted');
  return state;
}

const spanOf = async (page: Page) => (await debugOf(page)).span;

const toolbarOf = (page: Page) => page.getByRole('navigation', { name: 'Drawing tools' });
const ruler = (page: Page) => toolbarOf(page).getByRole('button', { name: 'Measure', exact: true });
const zoomIn = (page: Page) =>
  toolbarOf(page).getByRole('button', { name: 'Zoom In', exact: true });
const zoomOut = (page: Page) =>
  toolbarOf(page).getByRole('button', { name: 'Zoom Out', exact: true });
const legend = (page: Page) => page.locator('[data-book]');

/** The page point of a bar and a price on the price pane. */
async function pointOf(page: Page, bar: number, price: number): Promise<Pt> {
  const origin = await paneOrigin(page);
  const x = await chartCall<number | null>(page, 'barX', bar);
  const y = await chartCall<number | null>(page, 'priceToY', price);
  if (x === null || y === null) throw new Error(`Bar ${bar} at ${price} is not on the chart`);
  return { x: origin.x + x, y: origin.y + y };
}

/** Bars and prices well inside the view. */
async function spots(page: Page) {
  const state = await chartState(page);
  const range = state.logicalRange;
  const prices = state.priceRange;
  if (!range || !prices) throw new Error('The chart has no range yet');
  const bar = (share: number) => Math.round(range.from + (range.to - range.from) * share);
  const price = (share: number) => prices.from + (prices.to - prices.from) * share;
  return { bar, price };
}

async function shiftClick(page: Page, at: Pt): Promise<void> {
  await page.mouse.move(at.x, at.y, { steps: 4 });
  await page.keyboard.down('Shift');
  await page.mouse.click(at.x, at.y);
  await page.keyboard.up('Shift');
}

/** A drawing as the gateway would hold it, at bars and prices of the chart's history. */
async function stored(
  page: Page,
  id: string,
  tool: DrawingTool,
  points: [number, number][],
): Promise<Drawing> {
  const bars = await chartBars(page);
  return newDrawing(
    id,
    tool,
    points.map(([bar, price]) => ({ time: (bars[bar] as Bar).time, price })),
  );
}

const MINUS = '\u2212';
const signed = (text: string, value: number) =>
  value < 0 && /[1-9]/.test(text) ? `${MINUS}${text}` : text;
const commas = (digits: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const trim = (text: string) => (text.includes('.') ? text.replace(/\.?0+$/, '') : text);

/** A volume as the label writes it (packages/chart/src/format.ts and ranges.ts). */
function volumeText(volume: number): string {
  let text = trim(volume.toFixed(2));
  for (const [size, unit] of [
    [1e3, 'K'],
    [1e6, 'M'],
    [1e9, 'B'],
    [1e12, 'T'],
  ] as const) {
    const scaled = (volume / size).toFixed(2);
    if (Number(scaled) >= 1) text = `${trim(scaled)}\u202F${unit}`;
  }
  return text;
}

/**
 * The rows TradingView's Measure writes for two points on XRPUSDT's daily bars (4 decimals, a
 * 0.0001 tick): the change, its percent and ticks; the bars and days; the volume of every bar
 * from one to the other, both counted.
 */
function rowsFor(bars: readonly Bar[], from: Point, to: Point): string[] {
  const change = to.price - from.price;
  const percent = (change / Math.abs(from.price)) * 100;
  const ticks = Math.round(change / 0.0001);
  const first = bars.findIndex((bar) => bar.time === from.time);
  const last = bars.findIndex((bar) => bar.time === to.time);
  const count = last - first;
  const days = Math.round((to.time - from.time) / 86_400);
  const [low, high] = first < last ? [first, last] : [last, first];
  const volume = bars.slice(low, high + 1).reduce((sum, bar) => sum + bar.volume, 0);
  return [
    `${signed(Math.abs(change).toFixed(4), change)} (${signed(Math.abs(percent).toFixed(2), percent)}%) ${signed(commas(String(Math.abs(ticks))), ticks)}`,
    `${signed(commas(String(Math.abs(count))), count)} bars, ${signed(`${Math.abs(days)}d`, days)}`,
    `Vol ${volumeText(volume)}`,
  ];
}

test('puts Measure and Zoom In after the Icons between separators, and Zoom Out only after a zoom', async ({
  page,
}) => {
  await openChart(page);
  const items = await toolbarOf(page).evaluate((nav) =>
    [...nav.children].map((child) =>
      child.tagName === 'SPAN'
        ? '|'
        : (child.querySelector('button')?.getAttribute('aria-label') ?? child.tagName),
    ),
  );
  const at = items.indexOf('Measure');
  // TradingView's 2025 and 2026 images: Icons | Measure, Zoom In | Magnet.
  expect(items.slice(at - 2, at + 4)).toEqual([
    'Emoji',
    '|',
    'Measure',
    'Zoom In',
    '|',
    'Weak magnet',
  ]);
  await expect(zoomOut(page)).toHaveCount(0);
  await expect(ruler(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(zoomIn(page)).toHaveAttribute('aria-pressed', 'false');
});

test('measures from a Shift+click to the next click, every stat in its label, the ruler lit and the legend hidden', async ({
  page,
}) => {
  await openChart(page);
  const { bar, price } = await spots(page);
  const a = await pointOf(page, bar(0.3), price(0.35));
  const b = await pointOf(page, bar(0.55), price(0.7));
  await expect(legend(page)).toBeVisible();
  await shiftClick(page, a);
  // Lit while measuring, as TradingView's GIF shows its ruler for a Shift+click; the legend
  // goes.
  await expect(ruler(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(legend(page)).toBeHidden();
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await expect.poll(async () => (await spanOf(page))?.state).toBe('following');
  const bars = await chartBars(page);
  const following = await spanOf(page);
  if (!following) throw new Error('No measurement');
  // On the bars under the pointer, at its prices.
  expect(following.from.time).toBe(bars[bar(0.3)]?.time);
  expect(following.to.time).toBe(bars[bar(0.55)]?.time);
  await expect
    .poll(async () => (await debugOf(page)).labels.measure?.rows)
    .toEqual(rowsFor(bars, following.from, following.to));
  await page.mouse.click(b.x, b.y);
  const set = await spanOf(page);
  expect(set?.state).toBe('done');
  // The ruler goes dark once it's left on the chart; the legend stays hidden while it shows.
  await expect(ruler(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(legend(page)).toBeHidden();
  const label = (await debugOf(page)).labels.measure;
  if (!label || !set?.box) throw new Error('No label');
  expect(label.rows).toEqual(rowsFor(bars, set.from, set.to));
  // A rise's label sits over its box.
  expect(label.top + label.height).toBeLessThanOrEqual(set.box.top);
  // Nothing was drawn: a measurement isn't a drawing.
  expect((await debugOf(page)).drawings).toEqual([]);
  // The next click takes it away, and the legend comes back.
  const c = await pointOf(page, bar(0.8), price(0.2));
  await page.mouse.click(c.x, c.y);
  await expect.poll(() => spanOf(page)).toBeNull();
  await expect(legend(page)).toBeVisible();
  expect((await debugOf(page)).labels.measure).toBeUndefined();
});

test('measures with the ruler from plain clicks, the ruler going off once it’s set', async ({
  page,
}) => {
  await openChart(page);
  const { bar, price } = await spots(page);
  const a = await pointOf(page, bar(0.4), price(0.6));
  const b = await pointOf(page, bar(0.6), price(0.3));
  await ruler(page).click();
  await expect(ruler(page)).toHaveAttribute('aria-pressed', 'true');
  // Its icon in TradingView's blue (#2962FF), its background as it was.
  await expect(ruler(page)).toHaveCSS('color', 'rgb(41, 98, 255)');
  await page.mouse.move(a.x, a.y, { steps: 4 });
  await page.mouse.click(a.x, a.y);
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await page.mouse.click(b.x, b.y);
  const set = await spanOf(page);
  expect(set?.state).toBe('done');
  await expect(ruler(page)).toHaveAttribute('aria-pressed', 'false');
  const bars = await chartBars(page);
  if (!set) throw new Error('No measurement');
  const label = (await debugOf(page)).labels.measure;
  expect(label?.rows).toEqual(rowsFor(bars, set.from, set.to));
  // A fall's label sits under its box.
  if (!label || !set.box) throw new Error('No label');
  expect(label.top).toBeGreaterThanOrEqual(set.box.bottom);
  // The ruler clicked while measuring lets the measurement go, and itself.
  await page.mouse.click(a.x, a.y);
  await expect.poll(() => spanOf(page)).toBeNull();
  await ruler(page).click();
  await page.mouse.click(a.x, a.y);
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await expect.poll(async () => (await spanOf(page))?.state).toBe('following');
  await ruler(page).click();
  await expect.poll(() => spanOf(page)).toBeNull();
  await expect(ruler(page)).toHaveAttribute('aria-pressed', 'false');
});

test('lets a measurement go on Escape, and on a right-click without the chart’s menu', async ({
  page,
}) => {
  await openChart(page);
  const { bar, price } = await spots(page);
  const a = await pointOf(page, bar(0.3), price(0.4));
  const b = await pointOf(page, bar(0.5), price(0.6));
  await shiftClick(page, a);
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.keyboard.press('Escape');
  await expect.poll(() => spanOf(page)).toBeNull();
  await expect(legend(page)).toBeVisible();
  await expect(ruler(page)).toHaveAttribute('aria-pressed', 'false');
  await shiftClick(page, a);
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.click(b.x, b.y, { button: 'right' });
  await expect.poll(() => spanOf(page)).toBeNull();
  await expect(page.getByRole('menu')).toHaveCount(0);
  // One left on the chart goes on Escape too.
  await shiftClick(page, a);
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.click(b.x, b.y);
  expect((await spanOf(page))?.state).toBe('done');
  await page.keyboard.press('Escape');
  await expect.poll(() => spanOf(page)).toBeNull();
});

test('zooms into the area dragged with Zoom In, across and down, and back with Zoom Out', async ({
  page,
}) => {
  const before = await openChart(page);
  const origin = await paneOrigin(page);
  const { bar, price } = await spots(page);
  const a = await pointOf(page, bar(0.3), price(0.65));
  const b = await pointOf(page, bar(0.55), price(0.35));
  const range = before.logicalRange;
  if (!range) throw new Error('No range');
  const fromIndex = indexAtX(range, before.paneWidth, a.x - origin.x);
  const toIndex = indexAtX(range, before.paneWidth, b.x - origin.x);
  const high = (await chartCall<number | null>(page, 'yToPrice', a.y - origin.y)) ?? 0;
  const low = (await chartCall<number | null>(page, 'yToPrice', b.y - origin.y)) ?? 0;
  await zoomIn(page).click();
  await expect(zoomIn(page)).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.move(a.x, a.y, { steps: 2 });
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 8 });
  // The area chosen shows as a box while it's dragged.
  await expect.poll(async () => (await spanOf(page))?.kind).toBe('zoom');
  await page.mouse.up();
  await settle(page);
  const after = await chartState(page);
  const shown = after.logicalRange;
  if (!shown) throw new Error('No range');
  // Its bars from edge to edge, and its prices: the area fills the pane (ours, §11).
  expect(indexAtX(shown, after.paneWidth, 0)).toBeCloseTo(fromIndex, 1);
  expect(indexAtX(shown, after.paneWidth, after.paneWidth - 1)).toBeCloseTo(toIndex, 1);
  expect(after.autoScale).toBe(false);
  expect((await chartCall<number | null>(page, 'priceToY', high)) ?? 0).toBeCloseTo(0, 0);
  expect((await chartCall<number | null>(page, 'priceToY', low)) ?? 0).toBeCloseTo(
    after.paneHeight - 1,
    0,
  );
  // The magnifier goes off; Zoom Out shows.
  await expect(zoomIn(page)).toHaveAttribute('aria-pressed', 'false');
  expect(await spanOf(page)).toBeNull();
  await expect(zoomOut(page)).toBeVisible();
  await zoomOut(page).click();
  await settle(page);
  const back = await chartState(page);
  expect(back.logicalRange?.from).toBeCloseTo(range.from, 3);
  expect(back.logicalRange?.to).toBeCloseTo(range.to, 3);
  expect(back.autoScale).toBe(true);
  await expect(zoomOut(page)).toHaveCount(0);
});

test('zooms in click by click, and only across for an area too flat to have prices', async ({
  page,
}) => {
  const before = await openChart(page);
  const origin = await paneOrigin(page);
  const { bar, price } = await spots(page);
  const a = await pointOf(page, bar(0.2), price(0.5));
  const b = await pointOf(page, bar(0.5), price(0.5));
  const range = before.logicalRange;
  if (!range) throw new Error('No range');
  const fromIndex = indexAtX(range, before.paneWidth, a.x - origin.x);
  const toIndex = indexAtX(range, before.paneWidth, b.x - origin.x);
  await zoomIn(page).click();
  await page.mouse.move(a.x, a.y, { steps: 2 });
  await page.mouse.click(a.x, a.y);
  await page.mouse.move(b.x, b.y + 1, { steps: 6 });
  await page.mouse.click(b.x, b.y + 1);
  await settle(page);
  const after = await chartState(page);
  if (!after.logicalRange) throw new Error('No range');
  expect(indexAtX(after.logicalRange, after.paneWidth, 0)).toBeCloseTo(fromIndex, 1);
  expect(indexAtX(after.logicalRange, after.paneWidth, after.paneWidth - 1)).toBeCloseTo(
    toIndex,
    1,
  );
  // Its prices left to the scale, which goes on fitting the bars shown.
  expect(after.autoScale).toBe(true);
  // Two zooms are two steps back.
  await zoomIn(page).click();
  const c = await pointOf(page, Math.round(fromIndex + 5), price(0.6));
  const d = await pointOf(page, Math.round(toIndex - 5), price(0.4));
  await page.mouse.move(c.x, c.y, { steps: 2 });
  await page.mouse.down();
  await page.mouse.move(d.x, d.y, { steps: 6 });
  await page.mouse.up();
  await zoomOut(page).click();
  await settle(page);
  expect((await chartState(page)).logicalRange?.from).toBeCloseTo(after.logicalRange.from, 3);
  await expect(zoomOut(page)).toBeVisible();
  await zoomOut(page).click();
  await settle(page);
  expect((await chartState(page)).logicalRange?.from).toBeCloseTo(range.from, 3);
  await expect(zoomOut(page)).toHaveCount(0);
});

test('paints a fall in TradingView’s red over the chart at 20%, its label white on red, its axes’ bands at 25%', async ({
  page,
}) => {
  const state = await openChart(page);
  const origin = await paneOrigin(page);
  const { bar } = await spots(page);
  // In the scale's top margin, where no candle is: from 2% of the pane down to 8%.
  const yAt = async (share: number) =>
    (await chartCall<number | null>(page, 'yToPrice', state.paneHeight * share)) ?? 0;
  const a = await pointOf(page, bar(0.55), await yAt(0.02));
  const b = await pointOf(page, bar(0.75), await yAt(0.08));
  const clip = {
    x: origin.x,
    y: origin.y,
    width: state.paneWidth + state.priceAxisWidth,
    height: state.paneHeight + 28,
  };
  // The legend hides while measuring: hidden in both shots, so only the measurement differs.
  await page.addStyleTag({ content: '[data-book] { visibility: hidden !important; }' });
  await page.mouse.move(b.x, b.y, { steps: 2 });
  await settle(page);
  const without = PNG.sync.read(await page.screenshot({ clip }));
  await shiftClick(page, a);
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await page.mouse.click(b.x, b.y);
  await settle(page);
  const shown = PNG.sync.read(await page.screenshot({ clip }));
  const set = await spanOf(page);
  const label = (await debugOf(page)).labels.measure;
  if (!set?.box || !label) throw new Error('No measurement');
  const device = (x: number, y: number) => ({ x: x * 2, y: y * 2 });
  const over = (alpha: number, color: [number, number, number], under: number[]) =>
    color.map((c, i) => Math.round(alpha * c + (1 - alpha) * (under[i] ?? 0)));
  const red: [number, number, number] = [0xf2, 0x36, 0x45];
  // Inside the box, off its middle lines: TradingView's GIF measures 0.20.
  for (const spot of [
    { x: set.box.left + 4, y: set.box.top + 3 },
    { x: set.box.right - 4, y: set.box.bottom - 3 },
  ]) {
    const at = device(spot.x, spot.y);
    const under = rgbAt(without, at.x, at.y);
    const now = rgbAt(shown, at.x, at.y);
    const want = over(0.2, red, under);
    for (const [i, c] of now.entries()) expect(Math.abs(c - (want[i] ?? 0))).toBeLessThanOrEqual(2);
  }
  // The label: white text on the fall's red, no shadow.
  const inLabel = device(label.left + 2, label.top + label.height / 2);
  expect(rgbAt(shown, inLabel.x, inLabel.y)).toEqual(red);
  // The time axis's band between the two bars, at its top, above its text.
  const band = device((set.box.left + set.box.right) / 2, state.paneHeight + 2);
  const bandWant = over(0.25, red, rgbAt(without, band.x, band.y));
  const bandNow = rgbAt(shown, band.x, band.y);
  for (const [i, c] of bandNow.entries())
    expect(Math.abs(c - (bandWant[i] ?? 0))).toBeLessThanOrEqual(2);
});

test('places the three ranges from the Forecasting and measurement tools, each with its label', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { bar, price } = await spots(page);
  const bars = await chartBars(page);
  const plan = [
    ['Price range', 0.2, 0.3],
    ['Date range', 0.4, 0.5],
    ['Date and price range', 0.6, 0.7],
  ] as const;
  for (const [name, from, to] of plan) {
    const tab = toolbarOf(page).getByRole('button', {
      name: 'Forecasting and measurement tools',
      exact: true,
      includeHidden: true,
    });
    await tab.locator('..').hover();
    await tab.click();
    const menu = page.getByRole('menu', { name: 'Forecasting and measurement tools' });
    await expect(menu.getByRole('heading')).toHaveText([
      'Forecasting',
      'Volume-based',
      'Measurers',
    ]);
    await menu.getByRole('menuitemradio', { name: new RegExp(`^${name}`) }).click();
    const a = await pointOf(page, bar(from), price(0.3));
    const b = await pointOf(page, bar(to), price(0.6));
    await page.mouse.move(a.x, a.y, { steps: 2 });
    await page.mouse.click(a.x, a.y);
    await page.mouse.move(b.x, b.y, { steps: 4 });
    await page.mouse.click(b.x, b.y);
  }
  await expect.poll(async () => (await debugOf(page)).drawings.length).toBe(3);
  const debug = await debugOf(page);
  const [priceRange, dateRange, both] = debug.drawings;
  if (!priceRange || !dateRange || !both) throw new Error('Not placed');
  expect([priceRange.tool, dateRange.tool, both.tool]).toEqual([
    'price-range',
    'date-range',
    'date-price-range',
  ]);
  const points = await page.evaluate(() => {
    const chart = (
      window as unknown as {
        __tradingNerd?: {
          chart: { debugDrawings(): { drawings: { points: Point[] }[] } } | null;
        };
      }
    ).__tradingNerd?.chart;
    return chart?.debugDrawings().drawings.map((d) => d.points) ?? [];
  });
  const rows = (i: number) => {
    const [from, to] = points[i] ?? [];
    if (!from || !to) throw new Error('No points');
    return rowsFor(bars, from, to);
  };
  await expect
    .poll(async () => (await debugOf(page)).labels[priceRange.id]?.rows)
    .toEqual([rows(0)[0]]);
  expect((await debugOf(page)).labels[dateRange.id]?.rows).toEqual(rows(1).slice(1));
  expect((await debugOf(page)).labels[both.id]?.rows).toEqual(rows(2));
  // Each behind the candles and over the one before it, as every drawing (docs/SPEC.md §4.46).
  await expect
    .poll(() => market.drawings.get(SYMBOL)?.map((drawing) => [drawing.tool, drawing.z < 0]))
    .toEqual([
      ['price-range', true],
      ['date-range', true],
      ['date-price-range', true],
    ]);
});

test('draws a Date range behind the candles, its label too, as TradingView’s image of August 2026', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { bar } = await spots(page);
  const bars = await chartBars(page);
  // The tallest body among the bars in the middle of the view: the label's middle row on it.
  let middle = bar(0.45);
  for (let i = bar(0.45); i <= bar(0.55); i++) {
    const body = (index: number) => {
      const b = bars[index];
      return b ? Math.abs(b.close - b.open) : 0;
    };
    if (body(i) > body(middle)) middle = i;
  }
  const candle = bars[middle] as Bar;
  const yOf = async (price: number) =>
    (await chartCall<number | null>(page, 'priceToY', price)) ?? Number.NaN;
  const priceOf = async (y: number) =>
    (await chartCall<number | null>(page, 'yToPrice', y)) ?? Number.NaN;
  const centre = await yOf((candle.open + candle.close) / 2);
  // A fall: its label 10 px under its box, 45 px tall (two rows at 12 px), so its middle 32.5 px
  // under the lower point.
  const lower = await priceOf(centre - 32.5);
  const upper = await priceOf(centre - 112.5);
  market.drawings.set(SYMBOL, [
    await stored(page, 'd', 'date-range', [
      [middle - 6, upper],
      [middle + 6, lower],
    ]),
  ]);
  await page.reload();
  const state = await openChart(page);
  await expect.poll(async () => (await debugOf(page)).labels.d).toBeTruthy();
  const label = (await debugOf(page)).labels.d as Label;
  // A body crosses the label's middle row (the data's check, before the pixels').
  const top = await yOf(Math.max(candle.open, candle.close));
  const bottom = await yOf(Math.min(candle.open, candle.close));
  const row = label.top + label.height / 2;
  expect(top, 'the body reaches above the label’s middle').toBeLessThan(row - 2);
  expect(bottom, 'the body reaches below the label’s middle').toBeGreaterThan(row + 2);
  // No crosshair and no legend over the pane.
  await page.addStyleTag({ content: '[data-book] { visibility: hidden !important; }' });
  await page.mouse.move(2, 2);
  await settle(page);
  const origin = await paneOrigin(page);
  const shot = PNG.sync.read(
    await page.screenshot({
      clip: { x: origin.x, y: origin.y, width: state.paneWidth, height: state.paneHeight },
    }),
  );
  // Inside the label, off its rounded corners: the candles' colors over it, and its own color.
  const up: [number, number, number] = [0x08, 0x99, 0x81];
  const down: [number, number, number] = [0xf2, 0x36, 0x45];
  const fill: [number, number, number] = [0x2e, 0x2e, 0x2e];
  const same = (a: number[], b: number[]) => a.every((c, i) => Math.abs(c - (b[i] ?? 0)) <= 2);
  let candles = 0;
  let own = 0;
  for (let y = Math.ceil((label.top + 4) * 2); y < (label.top + label.height - 4) * 2; y++) {
    for (let x = Math.ceil((label.left + 4) * 2); x < (label.left + label.width - 4) * 2; x++) {
      const seen = rgbAt(shot, x, y);
      if (same(seen, up) || same(seen, down)) candles++;
      else if (same(seen, fill)) own++;
    }
  }
  expect(own, 'the label’s own color').toBeGreaterThan(100);
  expect(candles, 'candle pixels over the label').toBeGreaterThan(20);
});

test('sets a range in its settings: its own Stats, its Extend to the pane’s edges, its label’s background', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { bar, price } = await spots(page);
  market.drawings.set(SYMBOL, [
    await stored(page, 'p', 'price-range', [
      [bar(0.25), price(0.3)],
      [bar(0.4), price(0.6)],
    ]),
    await stored(page, 'd', 'date-range', [
      [bar(0.55), price(0.3)],
      [bar(0.7), price(0.6)],
    ]),
  ]);
  await page.reload();
  await openChart(page);
  await expect.poll(async () => (await debugOf(page)).drawings.length).toBe(2);
  const bars = await chartBars(page);
  const [p, d] = market.drawings.get(SYMBOL) ?? [];
  if (!p || !d) throw new Error('Not seeded');
  const rows = (drawing: Drawing) => {
    const [from, to] = drawing.points;
    if (!from || !to) throw new Error('No points');
    return rowsFor(bars, from, to);
  };
  await expect.poll(async () => (await debugOf(page)).labels.p?.rows).toEqual([rows(p)[0]]);
  const filled = await labelFill(page, 'p');
  // Opened from inside its box, which takes the pointer while it's filled.
  const a = await pointOf(page, bar(0.25), price(0.3));
  const b = await pointOf(page, bar(0.4), price(0.6));
  await page.mouse.dblclick(a.x * 0.75 + b.x * 0.25, (a.y + b.y) / 2);
  const dialog = page.getByRole('dialog', { name: 'Price range' });
  await expect(dialog).toBeVisible();
  const panel = dialog.getByRole('tabpanel');
  await expect(dialog.getByRole('tab')).toHaveText(['Style', 'Text', 'Coordinates', 'Visibility']);
  // A Price range's own stats, every one ticked at first; its Extend left and right, no Border.
  const stats = panel.getByRole('button', { name: 'Stats', exact: true });
  await expect(stats).toHaveText('Price range, ...');
  await stats.click();
  const list = page.getByRole('group', { name: 'Stats' });
  await expect(list.getByRole('checkbox')).toHaveCount(3);
  await expect(list.getByRole('checkbox', { checked: true })).toHaveCount(3);
  await list.getByLabel('Change in pips').uncheck();
  await page.keyboard.press('Escape');
  await expect(list).toBeHidden();
  // Its label loses its pips at once.
  await expect
    .poll(async () => (await debugOf(page)).labels.p?.rows)
    .toEqual([(rows(p)[0] ?? '').replace(/ \S+$/, '')]);
  await expect(panel.getByLabel('Border')).toHaveCount(0);
  await expect(panel.getByLabel('Extend top')).toHaveCount(0);
  await panel.getByLabel('Extend left').check();
  // Its lines run on to the pane's left edge.
  await expect
    .poll(async () => {
      const shape = (await debugOf(page)).shapes.find((s) => s.id === 'p');
      return Math.min(...(shape?.lines.flat().map((pt) => pt.x) ?? [0]));
    })
    .toBeLessThan(0);
  await panel.getByRole('checkbox', { name: 'Label background' }).uncheck();
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await expect
    .poll(() => market.drawings.get(SYMBOL)?.find((x) => x.id === 'p')?.style)
    .toMatchObject({
      extendLeft: true,
      extendRight: false,
      stats: { priceRange: true, percentChange: true, pips: false },
      label: { filled: false },
    });
  // Its label's background gone from the chart, its text left.
  expect(filled, 'the label’s background before').toBeGreaterThan(200);
  expect(await labelFill(page, 'p'), 'the label’s background after').toBeLessThan(filled / 10);
  // A Date range's: its bars and time, and its volume; its Extend top and bottom.
  const c = await pointOf(page, bar(0.55), price(0.3));
  const e = await pointOf(page, bar(0.7), price(0.6));
  await page.mouse.dblclick((c.x + e.x) / 2, c.y * 0.75 + e.y * 0.25);
  const dates = page.getByRole('dialog', { name: 'Date range' });
  await expect(dates).toBeVisible();
  const datesPanel = dates.getByRole('tabpanel');
  await datesPanel.getByRole('button', { name: 'Stats', exact: true }).click();
  const dateStats = page.getByRole('group', { name: 'Stats' });
  await expect(dateStats.getByRole('checkbox')).toHaveCount(3);
  await dateStats.getByLabel('Volume').uncheck();
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await debugOf(page)).labels.d?.rows).toEqual([rows(d)[1]]);
  await expect(datesPanel.getByLabel('Extend left')).toHaveCount(0);
  await expect(datesPanel.getByLabel('Extend bottom')).toBeVisible();
  // Cancel puts it back.
  await dates.getByRole('button', { name: 'Cancel' }).click();
  await expect.poll(async () => (await debugOf(page)).labels.d?.rows).toEqual(rows(d).slice(1));
});

test('gives a range TradingView’s floating toolbar, with no line style', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { bar, price } = await spots(page);
  market.drawings.set(SYMBOL, [
    await stored(page, 'b', 'date-price-range', [
      [bar(0.3), price(0.3)],
      [bar(0.5), price(0.6)],
    ]),
  ]);
  await page.reload();
  await openChart(page);
  await expect.poll(async () => (await debugOf(page)).drawings.length).toBe(1);
  await page.evaluate(() =>
    (window as unknown as DebugWindow).__tradingNerd?.chart?.selectDrawings(['b']),
  );
  const bar_ = page.getByRole('toolbar', { name: 'Drawing toolbar' });
  await expect(bar_).toBeVisible();
  // Its Help Center's images of August 2026: Templates, Line color, Background, Text color, the
  // thickness, Settings, Lock, Remove and More.
  await expect
    .poll(() =>
      bar_
        .getByRole('button')
        .evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label'))),
    )
    .toEqual([
      'Templates',
      'Line color',
      'Background color',
      'Text color',
      'Line thickness',
      'Settings',
      'Lock',
      'Remove',
      'More',
    ]);
  await expect(bar_.getByRole('button', { name: 'Line thickness' })).toHaveText('2px');
});

test('measuring and dragging a range among a hundred ranges keeps every task short', {
  tag: '@speed',
}, async ({ page, market }) => {
  await openChart(page);
  const { bar, price } = await spots(page);
  const tools: DrawingTool[] = ['price-range', 'date-range', 'date-price-range'];
  const many: Drawing[] = [];
  for (let i = 0; i < 100; i++) {
    many.push(
      await stored(page, `r${i}`, tools[i % 3] as DrawingTool, [
        [bar(0.1 + (i % 10) / 14), price(0.2 + (i % 7) / 12)],
        [bar(0.16 + (i % 10) / 14), price(0.3 + (i % 5) / 10)],
      ]),
    );
  }
  market.drawings.set(SYMBOL, many);
  await page.reload();
  await openChart(page);
  await expect.poll(async () => (await debugOf(page)).drawings.length).toBe(100);
  await page.evaluate(() => {
    const tasks: number[] = [];
    (window as unknown as { tasks: number[] }).tasks = tasks;
    new PerformanceObserver((entries) => {
      for (const entry of entries.getEntries()) tasks.push(entry.duration);
    }).observe({ type: 'longtask' });
  });
  // A measurement over them all, its end following the pointer for 30 moves.
  const a = await pointOf(page, bar(0.15), price(0.15));
  const b = await pointOf(page, bar(0.85), price(0.9));
  await shiftClick(page, a);
  await page.mouse.move(b.x, b.y, { steps: 30 });
  await page.mouse.click(b.x, b.y);
  await expect.poll(async () => (await spanOf(page))?.state).toBe('done');
  // Then one of them dragged by its second point, 30 moves.
  await page.mouse.click(b.x, b.y + 40);
  const [first] = market.drawings.get(SYMBOL) ?? [];
  const end = first?.points[1];
  if (!end) throw new Error('Not seeded');
  const bars = await chartBars(page);
  const index = bars.findIndex((x) => x.time === end.time);
  const from = await pointOf(page, index, end.price);
  await page.evaluate(() =>
    (window as unknown as DebugWindow).__tradingNerd?.chart?.selectDrawings(['r0']),
  );
  await page.mouse.move(from.x, from.y, { steps: 2 });
  await page.mouse.down();
  await page.mouse.move(from.x + 120, from.y - 60, { steps: 30 });
  await page.mouse.up();
  await expect
    .poll(() => market.drawings.get(SYMBOL)?.find((x) => x.id === 'r0')?.points[1]?.time)
    .not.toBe(end.time);
  await settle(page);
  const tasks = await page.evaluate(() => (window as unknown as { tasks: number[] }).tasks);
  test.info().annotations.push({ type: 'long tasks', description: tasks.join(', ') || 'none' });
  expect(Math.max(0, ...tasks), `long tasks: ${tasks.join(', ')}`).toBeLessThan(100);
});

/** How many device px inside a range's label show its background's color (#2E2E2E). */
async function labelFill(page: Page, id: string): Promise<number> {
  const label = (await debugOf(page)).labels[id];
  if (!label) throw new Error(`No label for ${id}`);
  const origin = await paneOrigin(page);
  const state = await chartState(page);
  const shot = PNG.sync.read(
    await page.screenshot({
      clip: { x: origin.x, y: origin.y, width: state.paneWidth, height: state.paneHeight },
    }),
  );
  let count = 0;
  for (let y = Math.ceil((label.top + 3) * 2); y < (label.top + label.height - 3) * 2; y++) {
    for (let x = Math.ceil((label.left + 3) * 2); x < (label.left + label.width - 3) * 2; x++) {
      const [r, g, b] = rgbAt(shot, x, y);
      if (Math.abs(r - 0x2e) <= 2 && Math.abs(g - 0x2e) <= 2 && Math.abs(b - 0x2e) <= 2) count++;
    }
  }
  return count;
}

/** A device px's color. */
function rgbAt(image: PNG, x: number, y: number): [number, number, number] {
  const i = (Math.round(y) * image.width + Math.round(x)) * 4;
  return [image.data[i] ?? 0, image.data[i + 1] ?? 0, image.data[i + 2] ?? 0];
}
