import type { Locator, Page } from '@playwright/test';
import {
  type Bar,
  type Drawing,
  type DrawingLevel,
  type DrawingStyle,
  type DrawingTool,
  newDrawing,
} from '@tradingnerd/core';
import { PNG } from 'pngjs';
import {
  chartBars,
  chartCall,
  chartState,
  expect,
  openChart,
  paneOrigin,
  settle,
  test,
} from './fixtures';

/**
 * The time tools and the fans, milestone D7c (docs/SPEC.md §4.45, §5.27): the Fib time zone, the
 * Fib speed resistance fan, the Trend-based fib time and the Pitchfan placed, their levels
 * following the pointer between the clicks; taken by their lines and never by a band; set in their
 * dialogs and on their floating toolbars; and how they're painted, by the pixel.
 */

const SYMBOL = 'BINANCE:XRPUSDT';

interface Pt {
  x: number;
  y: number;
}

interface TextShown {
  value: string;
  left: number;
  top: number;
  width: number;
  height: number;
}

type Step =
  | { line: [Pt, Pt]; color: string; width: number; lineStyle: string }
  | { fill: Pt[]; color: string }
  | { text: TextShown; color: string };

interface Shape {
  id: string;
  pane: number;
  handles: Pt[];
  shownHandles: Pt[];
  lines: [Pt, Pt][];
  fills: { points: Pt[]; color: string }[];
  levels: { index: number; ends: [Pt, Pt]; label: TextShown | null }[] | null;
  steps: Step[] | null;
}

interface FanDebug {
  drawings: Drawing[];
  selection: string[];
  settings: { tool: string | null };
  placing: { tool: string } | null;
  shapes: Shape[];
}

type DebugWindow = {
  __tradingNerd?: {
    chart: {
      debugDrawings(): FanDebug;
      selectDrawings(ids: string[]): void;
      setSeriesHidden(hidden: boolean): void;
    } | null;
  };
};

async function debugOf(page: Page): Promise<FanDebug> {
  const state = await page.evaluate(
    () => (window as unknown as DebugWindow).__tradingNerd?.chart?.debugDrawings() ?? null,
  );
  if (!state) throw new Error('The chart is not mounted');
  return state;
}

const drawingsOf = async (page: Page) => (await debugOf(page)).drawings;

/** A drawing's shape in chart px, with its lines, bands and texts in the order they're painted. */
async function shapeOf(page: Page, id: string) {
  const shape = (await debugOf(page)).shapes.find((s) => s.id === id && s.pane === 0);
  if (!shape) throw new Error(`${id} isn't shown`);
  const steps = shape.steps ?? [];
  return {
    ...shape,
    levels: shape.levels ?? [],
    steps,
    rays: steps.flatMap((step) => ('line' in step ? [step] : [])),
    bands: steps.flatMap((step) => ('fill' in step ? [step] : [])),
    texts: steps.flatMap((step) => ('text' in step ? [step] : [])),
  };
}

/** Bars and prices well inside the view, and their page points. */
async function spots(page: Page) {
  const state = await chartState(page);
  const range = state.logicalRange;
  const prices = state.priceRange;
  if (!range || !prices) throw new Error('The chart has no range yet');
  const bar = (share: number) => Math.round(range.from + (range.to - range.from) * share);
  const price = (share: number) => prices.from + (prices.to - prices.from) * share;
  const origin = await paneOrigin(page);
  const x = async (index: number) => {
    const px = await chartCall<number | null>(page, 'barX', index);
    if (px === null) throw new Error(`Bar ${index} is not on the chart`);
    return px;
  };
  const y = async (value: number) => {
    const px = await chartCall<number | null>(page, 'priceToY', value);
    if (px === null) throw new Error(`${value} is not on the chart`);
    return px;
  };
  const at = async (across: number, up: number): Promise<Pt> => ({
    x: origin.x + (await x(bar(across))),
    y: origin.y + (await y(price(up))),
  });
  return { bar, price, x, y, at, origin };
}

type Spots = Awaited<ReturnType<typeof spots>>;
type Change = (style: DrawingStyle) => Partial<DrawingStyle>;

/** A drawing as the gateway would hold it, at bars and prices of the chart's history. */
async function stored(
  page: Page,
  { bar, price }: Spots,
  id: string,
  tool: DrawingTool,
  points: [number, number][],
  change: Change = () => ({}),
): Promise<Drawing> {
  const bars = await chartBars(page);
  const drawing = newDrawing(
    id,
    tool,
    points.map(([x, y]) => ({ time: (bars[bar(x)] as Bar).time, price: price(y) })),
  );
  return { ...drawing, style: { ...drawing.style, ...change(drawing.style) } };
}

/** The four, each where it has room, by the ids the tests take them by. */
const zone = (page: Page, at: Spots, change?: Change) =>
  stored(
    page,
    at,
    'zone',
    'fib-time-zone',
    [
      [0.1, 0.3],
      [0.17, 0.6],
    ],
    change,
  );
const time = (page: Page, at: Spots, change?: Change) =>
  stored(
    page,
    at,
    'time',
    'trend-based-fib-time',
    [
      [0.1, 0.2],
      [0.3, 0.7],
      [0.4, 0.4],
    ],
    change,
  );
const fan = (page: Page, at: Spots, change?: Change) =>
  stored(
    page,
    at,
    'fan',
    'fib-speed-resistance-fan',
    [
      [0.3, 0.9],
      [0.5, 0.4],
    ],
    change,
  );
const pitchfan = (page: Page, at: Spots, change?: Change) =>
  stored(
    page,
    at,
    'pitchfan',
    'pitchfan',
    [
      [0.1, 0.2],
      [0.3, 0.7],
      [0.4, 0.4],
    ],
    change,
  );

/** The chart with these drawings on the symbol, as the gateway would serve them. */
async function withDrawings(
  page: Page,
  market: { drawings: Map<string, Drawing[]> },
  make: (at: Spots) => Promise<Drawing[]>,
): Promise<Spots> {
  await openChart(page);
  market.drawings.set(SYMBOL, await make(await spots(page)));
  await page.reload();
  await openChart(page);
  await expect.poll(async () => (await drawingsOf(page)).length).toBeGreaterThan(0);
  return spots(page);
}

const savedOf = (market: { drawings: Map<string, Drawing[]> }, id: string) =>
  (market.drawings.get(SYMBOL) ?? []).find((drawing) => drawing.id === id);

const floatingOf = (page: Page) => page.getByRole('toolbar', { name: 'Drawing toolbar' });

/** Takes a tool from the Gann and Fibonacci tools' menu, whatever its button now holds. */
async function takeTool(page: Page, name: string): Promise<void> {
  const tab = page
    .getByRole('navigation', { name: 'Drawing tools' })
    .getByRole('button', { name: 'Gann and Fibonacci tools', exact: true, includeHidden: true });
  await tab.locator('..').hover();
  await tab.click();
  const menu = page.getByRole('menu', { name: 'Gann and Fibonacci tools' });
  await menu.getByRole('menuitemradio', { name, exact: true }).click();
}

async function moveTo(page: Page, point: Pt): Promise<void> {
  await page.mouse.move(point.x, point.y, { steps: 4 });
}

async function clickAt(page: Page, point: Pt): Promise<void> {
  await moveTo(page, point);
  await page.mouse.click(point.x, point.y);
}

/** Selects drawings as the chart's own selection does (the tests' shortcut past the mouse). */
async function select(page: Page, ids: string[]): Promise<void> {
  await page.evaluate(
    (chosen) => (window as unknown as DebugWindow).__tradingNerd?.chart?.selectDrawings(chosen),
    ids,
  );
}

/** A drawing's settings, opened from its floating toolbar. */
async function openSettings(page: Page, id: string, name: string): Promise<Locator> {
  await select(page, [id]);
  await floatingOf(page).getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog', { name, exact: true });
  await expect(dialog).toBeVisible();
  return dialog;
}

/** Picks from one of a dialog's drop-downs. */
async function pick(page: Page, dialog: Locator, field: string, option: string): Promise<void> {
  await dialog.getByRole('button', { name: field, exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

/** The style as the chart now has it. */
const styleOf = async (page: Page, id: string): Promise<DrawingStyle> => {
  const drawing = (await drawingsOf(page)).find((d) => d.id === id);
  if (!drawing) throw new Error(`${id} isn't on the chart`);
  return drawing.style;
};

/** The bars a drawing's points are on, in its order. */
async function barsOf(page: Page, drawing: Drawing): Promise<number[]> {
  const bars = await chartBars(page);
  return drawing.points.map((point) => bars.findIndex((bar) => bar.time === point.time));
}

/** The levels' coefficients and places while a tool is being placed, its shape's own id then. */
async function placingShape(page: Page): Promise<Shape | null> {
  const { placing, shapes, drawings } = await debugOf(page);
  if (!placing) return null;
  const known = new Set(drawings.map((drawing) => drawing.id));
  return shapes.find((shape) => shape.pane === 0 && !known.has(shape.id)) ?? null;
}

test('places a time zone with two clicks, its lines following the pointer to the second', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { at, x } = await spots(page);
  await takeTool(page, 'Fib time zone');
  await clickAt(page, await at(0.1, 0.3));
  await moveTo(page, await at(0.15, 0.5));
  // After one click its levels are drawn already, as far apart as the pointer is from point 1.
  await expect.poll(async () => (await placingShape(page))?.levels?.length).toBe(11);
  const early = await placingShape(page);
  await clickAt(page, await at(0.17, 0.6));
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
  const [drawing] = await drawingsOf(page);
  if (!drawing) throw new Error('Not placed');
  expect(drawing.tool).toBe('fib-time-zone');
  const [first = 0, second = 0] = await barsOf(page, drawing);
  const { levels, lines, handles, fills } = await shapeOf(page, drawing.id);
  // Eleven upright lines, 0 on point 1's bar, 1 on point 2's, the rest as many times as far.
  const coeffs = [0, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89];
  expect(drawing.style.levels.map((level) => level.coeff)).toEqual(coeffs);
  expect(levels.map((level) => level.index)).toEqual(coeffs.map((_, i) => i));
  const { paneHeight } = await chartState(page);
  for (const { index, ends } of levels.slice(0, 8)) {
    const want = await x(first + (coeffs[index] ?? 0) * (second - first));
    expect([ends[0].x, ends[1].x], `level ${coeffs[index]}`).toEqual([want, want]);
    // The whole pane high, and never past it into another.
    expect(ends[0].y).toBeLessThanOrEqual(0);
    expect(ends[1].y).toBeGreaterThanOrEqual(paneHeight);
  }
  expect(early?.levels?.[1]?.ends[0].x).not.toBe(levels[1]?.ends[0].x);
  // Point 1 to 2's thin dashes, two handles, no band.
  expect([lines.length, handles.length, fills.length]).toEqual([1, 2, 0]);
  expect(drawing.style).toMatchObject({ width: 1, lineStyle: 'dashed', color: '#808080' });
  await expect.poll(() => savedOf(market, drawing.id)?.tool).toBe('fib-time-zone');
  expect((await debugOf(page)).settings.tool).toBeNull();
  await page.reload();
  await openChart(page);
  await expect.poll(async () => (await drawingsOf(page))[0]?.id).toBe(drawing.id);
});

test('places a trend-based fib time with three clicks, its levels from the third by the first two’s bars', async ({
  page,
}) => {
  await openChart(page);
  const { at, x } = await spots(page);
  await takeTool(page, 'Trend-based fib time');
  await clickAt(page, await at(0.1, 0.2));
  await moveTo(page, await at(0.2, 0.5));
  // Its trend line alone until the third point.
  await expect.poll(async () => (await placingShape(page))?.lines.length).toBe(1);
  expect((await placingShape(page))?.levels).toEqual([]);
  await clickAt(page, await at(0.3, 0.7));
  await moveTo(page, await at(0.36, 0.5));
  await expect.poll(async () => (await placingShape(page))?.levels?.length).toBe(10);
  await clickAt(page, await at(0.4, 0.4));
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
  const [drawing] = await drawingsOf(page);
  if (!drawing) throw new Error('Not placed');
  const [first = 0, second = 0, third = 0] = await barsOf(page, drawing);
  const { levels, lines, fills } = await shapeOf(page, drawing.id);
  // 0.5 is off until it's ticked; each level on the nearest whole bar.
  const shown = [0, 0.382, 0.618, 1, 1.382, 1.618, 2, 2.382, 2.618, 3];
  expect(levels.map(({ index }) => drawing.style.levels[index]?.coeff)).toEqual(shown);
  for (const [i, { ends }] of levels.entries()) {
    const coeff = shown[i] ?? 0;
    const want = await x(Math.round(third + coeff * (second - first)));
    expect(ends[0].x, `level ${coeff}`).toBeCloseTo(want, 6);
  }
  // The trend line through the three points, a band before each level but the first.
  expect([lines.length, fills.length]).toEqual([2, 9]);
});

test('places a fan with two clicks, its rays from the first point through a grid of its levels', async ({
  page,
}) => {
  await openChart(page);
  const { at, x, y } = await spots(page);
  await takeTool(page, 'Fib speed resistance fan');
  await clickAt(page, await at(0.3, 0.9));
  await moveTo(page, await at(0.45, 0.5));
  await expect.poll(async () => (await placingShape(page))?.steps?.length ?? 0).toBeGreaterThan(40);
  await clickAt(page, await at(0.5, 0.4));
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
  const [drawing] = await drawingsOf(page);
  const [p1, p2] = drawing?.points ?? [];
  if (!drawing || !p1 || !p2) throw new Error('Not placed');
  const [bar1 = 0, bar2 = 0] = await barsOf(page, drawing);
  const { rays, texts, bands, handles } = await shapeOf(page, drawing.id);
  const coeffs = [0, 0.25, 0.382, 0.5, 0.618, 0.75, 1];
  // The grid: seven level lines across the box, seven down it, in one thin blue.
  const grid = rays.slice(0, 14);
  expect([...new Set(grid.map((line) => `${line.color} ${line.width}`))]).toEqual(['#153899CC 1']);
  const [from, to] = handles as [Pt, Pt];
  for (const [i, coeff] of coeffs.entries()) {
    const across = grid[i]?.line;
    const down = grid[7 + i]?.line;
    const level = await y(p2.price + coeff * (p1.price - p2.price));
    const bar = await x(Math.round(bar2 + coeff * (bar1 - bar2)));
    expect(across?.map((end) => end.y)).toEqual([level, level]);
    expect(across?.map((end) => end.x)).toEqual([from.x, to.x]);
    expect(down?.map((end) => end.x)).toEqual([bar, bar]);
    expect(down?.map((end) => end.y)).toEqual([from.y, to.y]);
    // The rays: the price level's through its crossing with point 2's bar, the time level's
    // through its crossing with point 2's price; each past it, to the pane's edge.
    const straight = (line: [Pt, Pt] | undefined, through: Pt) => {
      const [a, b] = line ?? [from, from];
      const cross = (b.x - a.x) * (through.y - a.y) - (b.y - a.y) * (through.x - a.x);
      return Math.abs(cross) / Math.hypot(b.x - a.x, b.y - a.y);
    };
    expect(straight(rays[14 + i]?.line, { x: to.x, y: level }), `price ${coeff}`).toBeLessThan(0.1);
    expect(straight(rays[21 + i]?.line, { x: bar, y: to.y }), `time ${coeff}`).toBeLessThan(0.1);
  }
  expect(rays).toHaveLength(28);
  expect(bands).toHaveLength(12);
  // Every level written on the box's four sides.
  expect(texts.map((step) => step.text.value).sort()).toEqual(
    coeffs.flatMap((coeff) => Array.from({ length: 4 }, () => String(coeff))).sort(),
  );
});

test('places a pitchfan with three clicks, its rays from the first point', async ({ page }) => {
  await openChart(page);
  const { at } = await spots(page);
  await takeTool(page, 'Pitchfan');
  for (const [x, y] of [
    [0.1, 0.2],
    [0.3, 0.7],
    [0.4, 0.4],
  ] as const) {
    await clickAt(page, await at(x, y));
  }
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
  const [drawing] = await drawingsOf(page);
  if (!drawing) throw new Error('Not placed');
  const { rays, bands, texts, handles } = await shapeOf(page, drawing.id);
  const [one, two, three] = handles as [Pt, Pt, Pt];
  // The median and points 2 to 3 in its look, then 0.5 and 1 on each side, their bands under
  // them, and nothing written.
  expect(rays.map((ray) => ray.color)).toEqual([
    '#F23645',
    '#F23645',
    '#00BCD4',
    '#2962FF',
    '#00BCD4',
    '#2962FF',
  ]);
  expect([bands.length, texts.length]).toEqual([4, 0]);
  const slope = ([a, b]: [Pt, Pt]) => (b.y - a.y) / (b.x - a.x);
  const middle = { x: (two.x + three.x) / 2, y: (two.y + three.y) / 2 };
  const median = rays.find((ray) => ray.line[0].x === one.x);
  expect(slope(median?.line as [Pt, Pt])).toBeCloseTo(slope([one, middle]), 6);
  // Level 1 through points 2 and 3 themselves.
  const ones = rays.filter((ray) => ray.color === '#2962FF').map((ray) => slope(ray.line));
  const want = [slope([one, two]), slope([one, three])];
  for (const [i, value] of want.sort((a, b) => a - b).entries()) {
    expect(ones.sort((a, b) => a - b)[i]).toBeCloseTo(value, 6);
  }
});

test('is taken by its lines, never by a band between them, and moved by them', async ({
  page,
  market,
}) => {
  const { origin } = await withDrawings(page, market, async (at) => [
    await time(page, at),
    await pitchfan(page, at),
  ]);
  // Each on its own: the other hidden.
  for (const [id, other] of [
    ['time', 'pitchfan'],
    ['pitchfan', 'time'],
  ] as const) {
    market.drawings.set(
      SYMBOL,
      (market.drawings.get(SYMBOL) ?? []).map((d) => ({ ...d, hidden: d.id === other })),
    );
    await page.reload();
    await openChart(page);
    await expect.poll(async () => (await debugOf(page)).shapes.length).toBeGreaterThan(0);
    const shape = await shapeOf(page, id);
    const onPage = (point: Pt): Pt => ({ x: origin.x + point.x, y: origin.y + point.y });
    // The middle of a band, well off its lines.
    const corners = id === 'time' ? shape.fills[8]?.points : shape.bands[1]?.fill;
    if (!corners) throw new Error('No band');
    const band =
      id === 'time'
        ? { x: corners.reduce((sum, p) => sum + p.x, 0) / corners.length, y: 300 }
        : middleOfWedge(corners);
    await clickAt(page, onPage(band));
    expect((await debugOf(page)).selection, `${id}'s band`).toEqual([]);
    // A line of it: the third level's of a time tool, a ray of a Pitchfan.
    const line = id === 'time' ? shape.levels[2]?.ends : shape.rays[2]?.line;
    if (!line) throw new Error('No line');
    const grab: Pt =
      id === 'time'
        ? { x: line[0].x, y: 420 }
        : { x: (line[0].x + line[1].x) / 2, y: (line[0].y + line[1].y) / 2 };
    const before = (await drawingsOf(page)).find((drawing) => drawing.id === id)?.points;
    await clickAt(page, onPage(grab));
    await expect.poll(async () => (await debugOf(page)).selection, id).toEqual([id]);
    const from = onPage(grab);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 60, from.y, { steps: 6 });
    await page.mouse.up();
    // Every point by the same bars, at its own price.
    const after = (await drawingsOf(page)).find((drawing) => drawing.id === id)?.points ?? [];
    const steps = after.map((point, i) => point.time - (before?.[i]?.time ?? 0));
    expect(new Set(steps).size, `${id} moved whole`).toBe(1);
    expect(steps[0], id).toBeGreaterThan(0);
    for (const [i, point] of after.entries()) {
      expect(point.price, id).toBeCloseTo(before?.[i]?.price ?? 0, 6);
    }
    await expect.poll(() => savedOf(market, id)?.points[0]?.time).toBe(after[0]?.time);
    await page.keyboard.press('Escape');
  }
});

/** A point inside a wedge, a little way from its tip, off its two sides. */
function middleOfWedge(corners: readonly Pt[]): Pt {
  const [tip, b, ...rest] = corners as [Pt, Pt, ...Pt[]];
  const c = rest.at(-1) ?? b;
  return { x: (tip.x + b.x + c.x) / 3, y: (tip.y + b.y + c.y) / 3 };
}

/** A dialog's Style tab, row by row: its checkboxes, headings and labels in order. */
const rowsOf = (dialog: Locator) =>
  dialog
    .getByRole('tabpanel')
    .locator('input[type="checkbox"], h3, span')
    .evaluateAll((nodes) =>
      nodes.flatMap((node) => {
        if (node instanceof HTMLInputElement) {
          const name = node.getAttribute('aria-label') ?? node.closest('label')?.textContent;
          return [`${node.checked ? '☑' : '☐'} ${name?.trim()}`];
        }
        const text = node.textContent?.trim() ?? '';
        const named = node.tagName === 'H3' || text === 'Use one color';
        return named ? [text] : [];
      }),
    );

test('shows each one’s dialog row by row as TradingView’s', async ({ page, market }) => {
  await withDrawings(page, market, async (at) => [
    await zone(page, at),
    await time(page, at),
    await fan(page, at),
    await pitchfan(page, at),
  ]);
  const levels = (states: string, name = 'Level') =>
    [...states].map((state, i) => `${state === '1' ? '☑' : '☐'} ${name} ${i + 1}`);
  const wanted = {
    zone: {
      name: 'Fib time zone',
      points: 2,
      rows: [...levels('11111111111'), 'Use one color', '☐ Background', '☑ Labels'],
    },
    time: {
      name: 'Trend-based fib time',
      points: 3,
      rows: ['☑ Trend line', ...levels('11011111111'), 'Use one color', '☑ Background', '☑ Labels'],
    },
    fan: {
      name: 'Fib speed resistance fan',
      points: 2,
      rows: [
        'Price levels',
        ...levels('1111111', 'Price level'),
        '☑ Left labels',
        '☑ Right labels',
        'Time levels',
        ...levels('1111111', 'Time level'),
        '☑ Top labels',
        '☑ Bottom labels',
        'Use one color',
        '☑ Background',
        '☑ Grid',
        '☐ Reverse',
      ],
    },
    pitchfan: {
      name: 'Pitchfan',
      points: 3,
      rows: ['☑ Median', ...levels('001001000'), 'Use one color', '☑ Background'],
    },
  };
  for (const [id, { name, points, rows }] of Object.entries(wanted)) {
    const dialog = await openSettings(page, id, name);
    expect(await dialog.getByRole('tab').allTextContents(), id).toEqual([
      'Style',
      'Coordinates',
      'Visibility',
    ]);
    expect(await rowsOf(dialog), id).toEqual(rows);
    await dialog.getByRole('tab', { name: 'Coordinates' }).click();
    const panel = dialog.getByRole('tabpanel');
    await expect(panel.getByText(/^#\d \(price, bar\)$/)).toHaveCount(points);
    await dialog.getByRole('button', { name: 'Cancel' }).click();
  }
});

test('sets a time tool’s levels, bands and labels in its dialog', async ({ page, market }) => {
  await withDrawings(page, market, async (at) => [await time(page, at)]);
  const dialog = await openSettings(page, 'time', 'Trend-based fib time');
  const place = async () => {
    const { levels } = await shapeOf(page, 'time');
    const label = levels[1]?.label;
    const x = levels[1]?.ends[0].x ?? 0;
    return label
      ? { from: label.left - x, to: label.left + label.width - x, top: label.top }
      : null;
  };
  const { paneHeight } = await chartState(page);
  // Right of its line, 4 px and the line's 2 from its centre; its 12 px box 4 px from the foot.
  expect(await place()).toMatchObject({ from: 6, top: paneHeight - 16 });
  // Off: greyed, its line and band gone; on again, 0.5 there too.
  const half = dialog.getByRole('checkbox', { name: 'Level 3', exact: true });
  await expect(dialog.getByRole('spinbutton', { name: 'Level 3 coefficient' })).toBeDisabled();
  await half.check();
  await expect(dialog.getByRole('spinbutton', { name: 'Level 3 coefficient' })).toBeEnabled();
  await expect.poll(async () => (await shapeOf(page, 'time')).levels.length).toBe(11);
  // Another coefficient, and a line of its own.
  const field = dialog.getByRole('spinbutton', { name: 'Level 3 coefficient' });
  await field.fill('0.75');
  await field.press('Enter');
  await dialog.getByRole('button', { name: /^Level 3:/ }).click();
  await page
    .getByRole('radio', { name: '4px' })
    .or(page.getByRole('button', { name: '4px' }))
    .click();
  await page.keyboard.press('Escape');
  await expect
    .poll(async () => (await styleOf(page, 'time')).levels[2])
    .toMatchObject({ coeff: 0.75, visible: true, width: 4 });
  // The labels' places: left, right or centred, at the top, in the middle or at the bottom.
  await pick(page, dialog, 'Labels horizontal', 'Left');
  await pick(page, dialog, 'Labels vertical', 'Top');
  await expect.poll(place).toMatchObject({ to: -6, top: 4 });
  await pick(page, dialog, 'Labels horizontal', 'Center');
  await pick(page, dialog, 'Labels vertical', 'Middle');
  await expect.poll(async () => (await place())?.top).toBe((paneHeight - 12) / 2);
  const centred = await place();
  expect((centred?.from ?? 0) + (centred?.to ?? 0)).toBeCloseTo(0, 6);
  // The bands, the trend line and the labels off.
  await dialog.getByRole('checkbox', { name: 'Background', exact: true }).uncheck();
  await dialog.getByRole('checkbox', { name: 'Trend line', exact: true }).uncheck();
  await dialog.getByRole('checkbox', { name: 'Labels', exact: true }).uncheck();
  await expect
    .poll(async () => {
      const { fills, lines, levels } = await shapeOf(page, 'time');
      return [fills.length, lines.length, levels.filter((level) => level.label).length];
    })
    .toEqual([0, 0, 0]);
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await expect.poll(() => savedOf(market, 'time')?.style.levels[2]?.coeff).toBe(0.75);
  // One step to undo, as for any dialog.
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await styleOf(page, 'time')).levels[2]?.coeff).toBe(0.5);
});

test('sets a fan’s labels, grid and Reverse in its dialog', async ({ page, market }) => {
  await withDrawings(page, market, async (at) => [await fan(page, at)]);
  const dialog = await openSettings(page, 'fan', 'Fib speed resistance fan');
  const sides = async () => {
    const { texts, handles } = await shapeOf(page, 'fan');
    const [a, b] = handles as [Pt, Pt];
    const count = (is: (text: TextShown) => boolean) =>
      texts.filter((step) => is(step.text)).length;
    return {
      left: count((text) => text.left + text.width < a.x - 8),
      right: count((text) => text.left > b.x + 8),
      top: count((text) => text.top + text.height < a.y - 8),
      bottom: count((text) => text.top > b.y + 8),
    };
  };
  expect(await sides()).toEqual({ left: 7, right: 7, top: 7, bottom: 7 });
  for (const [name, side] of [
    ['Left labels', 'left'],
    ['Right labels', 'right'],
    ['Top labels', 'top'],
    ['Bottom labels', 'bottom'],
  ] as const) {
    const box = dialog.getByRole('checkbox', { name, exact: true });
    await box.uncheck();
    const left = { left: 7, right: 7, top: 7, bottom: 7, [side]: 0 };
    await expect.poll(sides, name).toEqual(left);
    await box.check();
  }
  // A time level off: its ray, its grid line, its labels and its band's place.
  await dialog.getByRole('checkbox', { name: 'Time level 2', exact: true }).uncheck();
  await expect.poll(async () => (await shapeOf(page, 'fan')).rays.length).toBe(26);
  expect((await shapeOf(page, 'fan')).texts).toHaveLength(26);
  await dialog.getByRole('checkbox', { name: 'Time level 2', exact: true }).check();
  // Without its grid.
  await dialog.getByRole('checkbox', { name: 'Grid', exact: true }).uncheck();
  await expect.poll(async () => (await shapeOf(page, 'fan')).rays.length).toBe(14);
  // Reverse: its levels count from point 1. So 1's ray is the box's diagonal, and 0's its side.
  const zero = async () => {
    const [p1, p2] = (await shapeOf(page, 'fan')).handles as [Pt, Pt];
    const [ray] = (await shapeOf(page, 'fan')).rays;
    const [a, b] = ray?.line ?? [p1, p1];
    return {
      flat: a.y === b.y,
      diagonal: Math.abs((b.y - a.y) / (b.x - a.x) - (p2.y - p1.y) / (p2.x - p1.x)) < 1e-6,
    };
  };
  expect(await zero()).toEqual({ flat: false, diagonal: true });
  await dialog.getByRole('checkbox', { name: 'Reverse', exact: true }).check();
  await expect.poll(zero).toEqual({ flat: true, diagonal: false });
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await expect
    .poll(() => {
      const style = savedOf(market, 'fan')?.style;
      return style && [style.fib.reverse, style.grid.visible];
    })
    .toEqual([true, false]);
});

test('shows TradingView’s floating toolbar on each, its line style on two, an alert on none', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async (at) => [
    await zone(page, at),
    await time(page, at),
    await fan(page, at),
    await pitchfan(page, at),
  ]);
  const names = () =>
    floatingOf(page)
      .getByRole('button')
      .evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label')));
  const rest = ['Settings', 'Lock', 'Remove', 'More'];
  for (const id of ['zone', 'fan', 'time', 'pitchfan']) {
    await select(page, [id]);
    const style = id === 'zone' || id === 'fan' ? ['Line style'] : [];
    await expect
      .poll(names, id)
      .toEqual(['Templates', 'Line color', 'Line thickness', ...style, ...rest]);
    await expect(floatingOf(page).getByRole('button', { name: 'Line thickness' })).toHaveText(
      '2px',
    );
  }
  // One color for every level, the line between a time zone's points with them (n5i4GK0M).
  const pencil = async (color: string) => {
    await floatingOf(page)
      .getByRole('button', { name: /^Line color/ })
      .click();
    await page.getByRole('button', { name: color, exact: true }).click();
    await page.keyboard.press('Escape');
  };
  await select(page, ['zone']);
  await pencil('#F23645');
  await expect
    .poll(async () => {
      const { color, levels } = await styleOf(page, 'zone');
      return [...new Set([color, ...levels.map((level) => level.color)])];
    })
    .toEqual(['#F23645']);
  // A fan's both lists, its grid keeping its own (provisional).
  await select(page, ['fan']);
  await pencil('#F23645');
  await expect
    .poll(async () => {
      const { levels, timeLevels, grid } = await styleOf(page, 'fan');
      const colors = (list: DrawingLevel[]) => [...new Set(list.map((level) => level.color))];
      return [levels.length, colors(levels), timeLevels.length, colors(timeLevels), grid.color];
    })
    .toEqual([7, ['#F23645'], 7, ['#F23645'], '#153899CC']);
  // A time zone's thickness is its levels', its own thin line left as it was.
  await select(page, ['zone']);
  await floatingOf(page).getByRole('button', { name: 'Line thickness' }).click();
  await page.getByRole('button', { name: '3px' }).click();
  await expect
    .poll(async () => {
      const { width, levels } = await styleOf(page, 'zone');
      return [width, ...new Set(levels.map((level) => level.width))];
    })
    .toEqual([1, 3]);
});

test('takes a template, and gives a tool’s next drawing its last look', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async (at) => [
    await zone(page, at, (style) => ({ fib: { ...style.fib, showLevels: false } })),
  ]);
  await select(page, ['zone']);
  await floatingOf(page).getByRole('button', { name: 'Templates' }).click();
  await page.getByRole('menuitem', { name: 'Save drawing template as…' }).click();
  const naming = page.getByRole('dialog', { name: 'Save drawing template as' });
  await naming.getByRole('textbox').fill('No labels');
  await naming.getByRole('button', { name: 'Save' }).click();
  await expect(naming).toHaveCount(0);
  const { at } = await spots(page);
  await page.keyboard.press('Escape');
  await takeTool(page, 'Fib time zone');
  await clickAt(page, await at(0.6, 0.3));
  await clickAt(page, await at(0.64, 0.5));
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(2);
  const next = (await drawingsOf(page))[1];
  if (!next) throw new Error('Not placed');
  const labels = async () => (await styleOf(page, next.id)).fib.showLevels;
  // The default look: the template isn't a new drawing's until it's picked.
  expect(await labels()).toBe(true);
  await floatingOf(page).getByRole('button', { name: 'Templates' }).click();
  await page.getByRole('menuitem', { name: 'No labels', exact: true }).click();
  await expect.poll(labels).toBe(false);
  // A fan with its 0.5 time level off and no grid: the next fan the same, its price levels all on.
  const place = async (from: Pt, to: Pt, count: number) => {
    await page.keyboard.press('Escape');
    await takeTool(page, 'Fib speed resistance fan');
    await clickAt(page, from);
    await clickAt(page, to);
    await expect.poll(async () => (await drawingsOf(page)).length).toBe(count);
    return (await drawingsOf(page)).at(-1)?.id ?? '';
  };
  const first = await place(await at(0.25, 0.7), await at(0.32, 0.45), 3);
  const dialog = await openSettings(page, first, 'Fib speed resistance fan');
  await dialog.getByRole('checkbox', { name: 'Time level 4', exact: true }).uncheck();
  await dialog.getByRole('checkbox', { name: 'Grid', exact: true }).uncheck();
  await dialog.getByRole('button', { name: 'Ok' }).click();
  const second = await place(await at(0.45, 0.7), await at(0.52, 0.45), 4);
  const { levels, timeLevels, grid } = await styleOf(page, second);
  expect(timeLevels.map((level) => level.visible)).toEqual([
    true,
    true,
    true,
    false,
    true,
    true,
    true,
  ]);
  expect([levels.every((level) => level.visible), grid.visible]).toEqual([true, false]);
});

test('copies, hides, locks and removes one as any drawing', async ({ page, market }) => {
  const { at } = await withDrawings(page, market, async (spot) => [await fan(page, spot)]);
  await select(page, ['fan']);
  await page.keyboard.press('ControlOrMeta+c');
  const rest = await at(0.7, 0.5);
  await page.mouse.move(rest.x, rest.y);
  await page.keyboard.press('ControlOrMeta+v');
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(2);
  const copy = (await drawingsOf(page))[1];
  expect(copy?.tool).toBe('fib-speed-resistance-fan');
  expect(copy?.style).toEqual(await styleOf(page, 'fan'));
  await page.keyboard.press('Delete');
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
  // Hidden, it isn't on the chart, and is still kept; undone, it's back.
  const drawn = async () => (await debugOf(page)).shapes.map((shape) => shape.id);
  expect(await drawn()).toEqual(['fan']);
  await select(page, ['fan']);
  await floatingOf(page).getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Hide', exact: true }).click();
  await expect.poll(drawn).toEqual([]);
  await expect.poll(() => savedOf(market, 'fan')?.hidden).toBe(true);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(drawn).toEqual(['fan']);
  await select(page, ['fan']);
  await floatingOf(page).getByRole('button', { name: 'Lock' }).click();
  await expect.poll(() => savedOf(market, 'fan')?.locked).toBe(true);
  // Locked, a drag of a ray leaves it where it is.
  const points = (await drawingsOf(page))[0]?.points;
  const [ray] = (await shapeOf(page, 'fan')).rays.slice(-3);
  const { origin } = await spots(page);
  const [a, b] = ray?.line ?? [];
  if (!a || !b) throw new Error('No ray');
  const grab = { x: origin.x + a.x + (b.x - a.x) * 0.5, y: origin.y + a.y + (b.y - a.y) * 0.5 };
  await moveTo(page, grab);
  await page.mouse.down();
  await page.mouse.move(grab.x + 40, grab.y + 20, { steps: 4 });
  await page.mouse.up();
  expect((await drawingsOf(page))[0]?.points).toEqual(points);
});

/**
 * The pane's pixels as [r, g, b], by device px from the pane's top left, the candles hidden: they
 * stand in front of every drawing (docs/SPEC.md §4.46), and these are the drawing's own.
 */
async function pixelsOf(page: Page) {
  await page.evaluate(() => {
    const chart = (window as unknown as DebugWindow).__tradingNerd?.chart;
    if (!chart) throw new Error('The chart is not mounted');
    chart.setSeriesHidden(true);
  });
  await page.mouse.move(2, 2);
  await settle(page);
  const origin = await paneOrigin(page);
  const png = PNG.sync.read(await page.screenshot());
  const scale = png.width / (page.viewportSize()?.width ?? png.width);
  const at = (x: number, y: number) => {
    const i = (Math.round(origin.y * scale + y) * png.width + Math.round(origin.x * scale + x)) * 4;
    return [png.data[i] ?? 0, png.data[i + 1] ?? 0, png.data[i + 2] ?? 0] as const;
  };
  return { at, scale };
}

const near = (a: readonly number[], b: readonly number[], off = 3) =>
  a.every((value, i) => Math.abs(value - (b[i] ?? 0)) <= off);
const rgb = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
/** A color laid over the chart's background (#0F0F0F) at `share`. */
const over = (hex: string, share: number, under: readonly number[] = [15, 15, 15]) =>
  rgb(hex).map((c, i) => Math.round(c * share + (under[i] ?? 0) * (1 - share)));

test('paints a time tool’s bands under every line, each line pure, a fifth of its color before it', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async (at) => [await time(page, at)]);
  const { levels } = await shapeOf(page, 'time');
  const { levels: look } = await styleOf(page, 'time');
  const { at, scale } = await pixelsOf(page);
  const { paneHeight, paneWidth } = await chartState(page).then((state) => ({
    paneHeight: state.paneHeight,
    paneWidth: state.paneWidth,
  }));
  const wrong: string[] = [];
  const shown = levels.filter(({ ends }) => ends[0].x < paneWidth - 4);
  expect(shown.length).toBeGreaterThan(8);
  for (const [i, { index, ends }] of shown.entries()) {
    const { color = '#000000', coeff = 0 } = look[index] ?? {};
    const x = ends[0].x * scale;
    const before = shown[i - 1];
    const mid = before ? ((before.ends[0].x + ends[0].x) / 2) * scale : null;
    let own = 0;
    let band = 0;
    let rows = 0;
    for (let y = 4; y < (paneHeight - 24) * scale; y++) {
      rows++;
      // Its two pixels both in its own color, though the next band begins at its centre.
      if (near(at(x - 1, y), rgb(color)) && near(at(x, y), rgb(color))) own++;
      if (mid !== null && near(at(mid, y), over(color, 0.2))) band++;
    }
    if (own / rows < 0.97) wrong.push(`level ${coeff}: ${own} of ${rows} px in its color`);
    if (mid !== null && band < 150) wrong.push(`band before ${coeff}: ${band} px in its color`);
  }
  expect(wrong).toEqual([]);
});

test('paints a fan’s bands over its grid and over half of the ray before each', async ({
  page,
  market,
}) => {
  // Reversed, its levels 0 run level and upright, where each pixel of their two can be read.
  const at = await withDrawings(page, market, async (spot) => [
    await stored(
      page,
      spot,
      'fan',
      'fib-speed-resistance-fan',
      [
        [0.5, 0.9],
        [0.7, 0.62],
      ],
      (style) => ({ fib: { ...style.fib, reverse: true } }),
    ),
  ]);
  const { rays, bands, steps, handles } = await shapeOf(page, 'fan');
  const kind = (step: Step) => ('line' in step ? 'ray' : 'fill' in step ? 'band' : 'text');
  const side = ['ray', ...Array.from({ length: 6 }, () => ['band', 'ray']).flat()];
  // The order it's painted in: the grid, the labels, then each side's bands with their rays.
  expect(steps.map(kind)).toEqual([
    ...Array.from({ length: 14 }, () => 'ray'),
    ...Array.from({ length: 28 }, () => 'text'),
    ...side,
    ...side,
  ]);
  const { at: pixel, scale } = await pixelsOf(page);
  const [p1, p2] = handles as [Pt, Pt];
  const right = (await at.x(at.bar(0.97))) * scale;
  const wrong: string[] = [];
  // Between two rays, past the box: the later one's color, a fifth of it, but where the chart's
  // grid is.
  for (let i = 1; i < 7; i++) {
    const [before, ray, band] = [rays[13 + i]?.line, rays[14 + i]?.line, bands[i - 1]];
    if (!before || !ray || !band) throw new Error(`No band ${i}`);
    const want = over(band.color, 0.2);
    let own = 0;
    let all = 0;
    for (let x = Math.round(p2.x * scale) + 30; x < right; x++) {
      const yOf = ([a, b]: [Pt, Pt]) => a.y + ((b.y - a.y) * (x / scale - a.x)) / (b.x - a.x);
      all++;
      if (near(pixel(x, Math.round(((yOf(before) + yOf(ray)) / 2) * scale)), want)) own++;
    }
    if (own / all < 0.4) wrong.push(`band ${i}: ${own} of ${all} px in its color`);
  }
  // Levels 0's rays, 4 device px wide: grey on the outer half, under the first band's orange on
  // the inner. The band's edge can blend the pixel beside their middle, so the next one is read.
  const grey = rgb('#808080');
  const tinted = over('#FF9800', 0.2, grey);
  const share = (is: (i: number) => boolean, from: number, to: number) => {
    let own = 0;
    for (let i = from; i < to; i++) if (is(i)) own++;
    return own / (to - from);
  };
  const [x1, y1] = [Math.round(p1.x * scale), Math.round(p1.y * scale)];
  const [x0, foot] = [x1 + 12, y1 + 200];
  const halves = {
    'over the level ray': share((x) => near(pixel(x, y1 - 2), grey), x0, right),
    'under the level ray': share((x) => near(pixel(x, y1), tinted), x0, right),
    'left of the upright ray': share((y) => near(pixel(x1 - 2, y), grey), y1 + 12, foot),
    'right of the upright ray': share((y) => near(pixel(x1, y), tinted), y1 + 12, foot),
  };
  for (const [name, own] of Object.entries(halves)) {
    if (own < 0.9) wrong.push(`${name}: ${Math.round(own * 100)}% in its color`);
  }
  // Its grid in the box, blue at 80%, always under a band.
  const blue = over('#153899', 0.8);
  const under = [...new Set(bands.map((band) => band.color))].map((c) => over(c, 0.2, blue));
  const column = rays[7 + 3]?.line[0].x ?? 0;
  const cut = (want: readonly number[][]) =>
    share(
      (y) =>
        [-1, 0].some((dx) =>
          want.some((color) => near(pixel(Math.floor(column * scale) + dx, y), color)),
        ),
      y1 + 6,
      Math.round(p2.y * scale) - 6,
    );
  if (cut(under) < 0.4) wrong.push(`the grid: ${cut(under)} of it under the bands`);
  if (cut([blue]) > 0.05) wrong.push(`the grid: ${cut([blue])} of it over the bands`);
  expect(wrong).toEqual([]);
});

test('writes a time tool’s labels in their lines’ colors, and leaves a line out round a centred one', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async (at) => [
    await zone(page, at, (style) => ({
      lineVisible: false,
      fib: { ...style.fib, labelH: 'center', labelV: 'middle' },
    })),
  ]);
  const { levels } = await shapeOf(page, 'zone');
  const { at, scale } = await pixelsOf(page);
  const blue = rgb('#2962FF');
  const wrong: string[] = [];
  let read = 0;
  for (const { ends, label } of levels.slice(1, 5)) {
    if (!label) throw new Error('No label');
    const x = ends[0].x * scale;
    const own = (y: number) => near(at(x - 1, y * scale), blue) && near(at(x, y * scale), blue);
    // Whole up to 4 px over the label and from 4 px under it, nothing in the 3 px beside it.
    for (const y of [label.top - 5, label.top + label.height + 4]) {
      if (!own(y)) wrong.push(`${label.value}: no line at ${y - label.top} px`);
    }
    for (const y of [label.top - 3, label.top + label.height + 2]) {
      if (own(y)) wrong.push(`${label.value}: a line at ${y - label.top} px`);
    }
    // Its digits in the line's color.
    let ink = 0;
    for (let dy = 0; dy < label.height * scale; dy++) {
      for (let dx = 0; dx < label.width * scale; dx++) {
        const [r, g, b] = at(label.left * scale + dx, label.top * scale + dy);
        if (b > 120 && b > r + 60 && b > g + 40) ink++;
      }
    }
    read += ink;
  }
  expect(wrong).toEqual([]);
  expect(read).toBeGreaterThan(30);
});

test('dragging a fan among sixty of the four keeps every task short', {
  tag: '@speed',
}, async ({ page, market }) => {
  await withDrawings(page, market, async (at) => {
    const many: Drawing[] = [];
    const tools = [
      'fib-time-zone',
      'trend-based-fib-time',
      'fib-speed-resistance-fan',
      'pitchfan',
    ] as const;
    for (let i = 0; i < 60; i++) {
      const [x, y] = [0.05 + (i % 10) * 0.07, 0.1 + Math.floor(i / 10) * 0.1];
      const points: [number, number][] = [
        [x, y],
        [x + 0.06, y + 0.08],
        [x + 0.1, y + 0.04],
      ];
      const tool = tools[i % 4] ?? 'fib-time-zone';
      const three = tool === 'trend-based-fib-time' || tool === 'pitchfan';
      many.push(await stored(page, at, `d${i}`, tool, three ? points : points.slice(0, 2)));
    }
    many.push(
      await stored(page, at, 'top', 'fib-speed-resistance-fan', [
        [0.3, 0.95],
        [0.5, 0.6],
      ]),
    );
    return many;
  });
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(61);
  await page.evaluate(() => {
    const tasks: number[] = [];
    (window as unknown as { tasks: number[] }).tasks = tasks;
    new PerformanceObserver((entries) => {
      for (const entry of entries.getEntries()) tasks.push(entry.duration);
    }).observe({ type: 'longtask' });
  });
  await select(page, ['top']);
  const origin = await paneOrigin(page);
  const before = (await drawingsOf(page)).at(-1)?.points[1]?.price;
  const handle = (await shapeOf(page, 'top')).handles[1];
  if (!handle) throw new Error('No handle');
  const from = { x: origin.x + handle.x, y: origin.y + handle.y };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 40; i++) await page.mouse.move(from.x + i, from.y + i);
  await page.mouse.up();
  await expect.poll(async () => (await drawingsOf(page)).at(-1)?.points[1]?.price).not.toBe(before);
  await settle(page);
  const tasks = await page.evaluate(() => (window as unknown as { tasks: number[] }).tasks);
  test.info().annotations.push({ type: 'long tasks', description: tasks.join(', ') || 'none' });
  // A long task is over 50 ms; none comes near what would make the drag stutter.
  expect(Math.max(0, ...tasks), `long tasks: ${tasks.join(', ')}`).toBeLessThan(100);
});
