import type { Locator, Page } from '@playwright/test';
import {
  type Bar,
  CYCLE_TOOLS,
  type CycleTool,
  type Drawing,
  type DrawingLineStyle,
  type DrawingPoint,
  type DrawingStyle,
  type DrawingTool,
  newDrawing,
  TOOL_NAMES,
} from '@tradingnerd/core';
import { PNG } from 'pngjs';
import {
  chartBars,
  chartCall,
  chartState,
  DAY,
  dispatchWheel,
  expect,
  openChart,
  paneOrigin,
  settle,
  test,
} from './fixtures';

/**
 * TradingView's cycles, milestone D8c (docs/SPEC.md §4.56, §5.34): Cyclic lines, Time cycles and
 * the Sine line, each placed with two clicks and drawn across the whole pane, by the pixel: lines
 * on their bars' middles, true half circles with their background, a true curve; their settings
 * and floating toolbars; and what a click takes.
 */

const SYMBOL = 'BINANCE:XRPUSDT';

interface Pt {
  x: number;
  y: number;
}

type CyclicLines = { xs: number[]; join: Pt[] | null };
type TimeCycles = { left: number; width: number; count: number; base: number; fill: string | null };
type SineLine = { from: number; half: number; middle: number; reach: number; runs: number };

interface Shape {
  id: string;
  pane: number;
  handles: Pt[];
  shownHandles: Pt[];
  cycle: CyclicLines | TimeCycles | SineLine | null;
}

interface CycleDebug {
  drawings: Drawing[];
  selection: string[];
  settings: { tool: string | null };
  placing: { tool: string } | null;
  shapes: Shape[];
}

type DebugWindow = {
  __tradingNerd?: {
    chart: {
      debugDrawings(): CycleDebug;
      selectDrawings(ids: string[]): void;
      setSeriesHidden(hidden: boolean): void;
    } | null;
  };
};

async function debugOf(page: Page): Promise<CycleDebug> {
  const state = await page.evaluate(
    () => (window as unknown as DebugWindow).__tradingNerd?.chart?.debugDrawings() ?? null,
  );
  if (!state) throw new Error('The chart is not mounted');
  return state;
}

const drawingsOf = async (page: Page) => (await debugOf(page)).drawings;

/** A drawing's shape, in chart px. */
async function shapeOf(page: Page, id: string): Promise<Shape> {
  const shape = (await debugOf(page)).shapes.find((s) => s.id === id && s.pane === 0);
  if (!shape) throw new Error(`${id} isn't shown`);
  return shape;
}

const linesOf = async (page: Page) => (await shapeOf(page, 'cyclic-lines')).cycle as CyclicLines;
const circlesOf = async (page: Page) => (await shapeOf(page, 'time-cycles')).cycle as TimeCycles;
const sineOf = async (page: Page) => (await shapeOf(page, 'sine-line')).cycle as SineLine;

/** The sine line's height at a place across. */
const sineAt = ({ from, half, middle, reach }: SineLine, x: number) =>
  middle + reach * Math.cos((Math.PI * (x - from)) / half);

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
  return { bar, price, at, origin };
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

/** The three's points: how far across the view and how far up its prices each is. */
const POINTS: Record<CycleTool, [number, number][]> = {
  'cyclic-lines': [
    [0.1, 0.9],
    [0.22, 0.8],
  ],
  'time-cycles': [
    [0.3, 0.45],
    [0.44, 0.45],
  ],
  'sine-line': [
    [0.55, 0.06],
    [0.68, 0.24],
  ],
};

/** All three, or these, each by its tool's name as its id. */
const cycles =
  (page: Page, tools: readonly CycleTool[] = CYCLE_TOOLS, change?: Change) =>
  (at: Spots) =>
    Promise.all(tools.map((tool) => stored(page, at, tool, tool, POINTS[tool], change)));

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

const toolbarOf = (page: Page) => page.getByRole('navigation', { name: 'Drawing tools' });
const floatingOf = (page: Page) => page.getByRole('toolbar', { name: 'Drawing toolbar' });

/** The patterns' menu, opened from its button's tab. */
async function openPatterns(page: Page): Promise<Locator> {
  const tab = toolbarOf(page).getByRole('button', {
    name: 'Patterns',
    exact: true,
    includeHidden: true,
  });
  await tab.locator('..').hover();
  await tab.click();
  const menu = page.getByRole('menu', { name: 'Patterns' });
  await expect(menu).toBeVisible();
  return menu;
}

async function takeTool(page: Page, tool: CycleTool): Promise<void> {
  const menu = await openPatterns(page);
  await menu.getByRole('menuitemradio', { name: TOOL_NAMES[tool], exact: true }).click();
}

async function clickAt(page: Page, point: Pt): Promise<void> {
  await page.mouse.move(point.x, point.y, { steps: 4 });
  await page.mouse.click(point.x, point.y);
}

/** Selects drawings as the chart's own selection does (the tests' shortcut past the mouse). */
async function select(page: Page, ids: string[]): Promise<void> {
  await page.evaluate(
    (chosen) => (window as unknown as DebugWindow).__tradingNerd?.chart?.selectDrawings(chosen),
    ids,
  );
}

/** The candles stand in front of the drawings, and take a click of their own (§4.46). */
const hideCandles = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as DebugWindow).__tradingNerd?.chart?.setSeriesHidden(true),
  );

/** A drawing's settings, opened from its floating toolbar. */
async function openSettings(page: Page, id: CycleTool): Promise<Locator> {
  await select(page, [id]);
  await floatingOf(page).getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog', { name: TOOL_NAMES[id], exact: true });
  await expect(dialog).toBeVisible();
  return dialog;
}

/** The style as the chart now has it. */
const styleOf = async (page: Page, id: string): Promise<DrawingStyle> => {
  const drawing = (await drawingsOf(page)).find((d) => d.id === id);
  if (!drawing) throw new Error(`${id} isn't on the chart`);
  return drawing.style;
};

/** A drawing pressed and let go after moving, as a drag. */
async function drag(page: Page, from: Pt, to: Pt): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
}

/** A new one's look, as TradingView starts it. */
const defaultLook = (tool: CycleTool) => newDrawing('new', tool, []).style;
const COLORS: Record<CycleTool, string> = {
  'cyclic-lines': '#80CCDB',
  'time-cycles': '#159980',
  'sine-line': '#159980',
};

test('lists the three under the Elliott waves, where TradingView’s menu ends', async ({ page }) => {
  await openChart(page);
  const menu = await openPatterns(page);
  await page.mouse.move(900, 900);
  await expect(menu.getByRole('heading')).toHaveText(['Chart patterns', 'Elliott waves', 'Cycles']);
  const rows = menu.getByRole('menuitemradio');
  expect((await rows.allTextContents()).slice(11)).toEqual([
    'Cyclic lines',
    'Time cycles',
    'Sine line',
  ]);
  const middle = async (locator: Locator) => {
    const box = await locator.boundingBox();
    if (!box) throw new Error('not visible');
    return box.y + box.height / 2;
  };
  // The user's screenshot of TradingView's menu (27 December 2026, 2×): its three sections 670 px
  // tall in all, a row 40 px, 77 from one section's last to the next's first.
  const last = await middle(rows.nth(10));
  expect((await middle(rows.nth(11))) - last).toBe(77);
  expect(Math.abs((await middle(menu.getByRole('heading').nth(2))) - last - 45)).toBeLessThan(1.1);
  expect((await middle(rows.nth(13))) - (await middle(rows.nth(11)))).toBe(80);
  expect(Math.round((await menu.boundingBox())?.height ?? 0)).toBe(670);
  // The group's button takes the cycle chosen, and keeps it over a reload; its star makes it a
  // favorite.
  await rows.nth(13).hover();
  await menu.getByRole('button', { name: 'Add Sine line to favorites' }).click();
  await rows.nth(12).click();
  const button = toolbarOf(page).getByRole('button', { name: 'Time cycles', exact: true });
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect(
    page.getByRole('toolbar', { name: /favorite/i }).getByRole('button', { name: 'Sine line' }),
  ).toBeVisible();
  await page.reload();
  await openChart(page);
  await expect(button).toBeVisible();
});

test('draws the three’s icons as TradingView’s menu has them', async ({ page }) => {
  await openChart(page);
  const menu = await openPatterns(page);
  await page.mouse.move(900, 900);
  // On the icons' 28 px grid, measured on the user's screenshot of TradingView's menu: each one's
  // two rings, then places on its lines and places it leaves bare.
  const icons: Record<CycleTool, Record<'rings' | 'on' | 'off', [number, number][]>> = {
    'cyclic-lines': {
      rings: [
        [5.5, 13.5],
        [11.5, 13.5],
      ],
      on: [5.5, 11.5, 17.5, 23.5].flatMap((x): [number, number][] => [
        [x, 3.5],
        [x, 8],
        [x, 19],
        [x, 23.5],
      ]),
      off: [
        [5.5, 2],
        [23.5, 25],
        [8.5, 6],
        [14.5, 13.5],
        [20.5, 13.5],
        [26, 13.5],
      ],
    },
    'time-cycles': {
      rings: [
        [8.5, 16.5],
        [19.5, 16.5],
      ],
      on: [
        [1.5, 8.7],
        [3, 8.5],
        [6.9, 10.1],
        [10.1, 10.1],
        [14, 8.5],
        [17.9, 10.1],
        [21.1, 10.1],
        [25, 8.5],
        [26.5, 8.7],
      ],
      off: [
        [3, 11],
        [8.5, 8.5],
        [14, 11],
        [14, 16.5],
        [19.5, 8.5],
        [25, 11],
      ],
    },
    'sine-line': {
      rings: [
        [9.5, 6.5],
        [19.5, 20.5],
      ],
      on: [
        [4.8, 12.5],
        [5.5, 9.2],
        [14.6, 13.7],
        [16.2, 17.8],
        [24.9, 13.6],
        [24, 17],
      ],
      off: [
        [9.5, 13.5],
        [12, 13],
        [17.5, 13.5],
        [19.5, 13.5],
        [4.8, 15],
        [24.9, 11.5],
      ],
    },
  };
  const wrong: string[] = [];
  const png = PNG.sync.read(await page.screenshot());
  const scale = png.width / (page.viewportSize()?.width ?? png.width);
  for (const tool of CYCLE_TOOLS) {
    const name = TOOL_NAMES[tool];
    const row = menu.getByRole('menuitemradio', { name, exact: true });
    const icon = await row.locator('svg').first().boundingBox();
    if (!icon) throw new Error(`${name} has no icon`);
    expect([icon.width, icon.height]).toEqual([28, 28]);
    /** The brightest of the device px a place on the grid touches. */
    const light = (x: number, y: number) => {
      const at = (v: number) => [Math.ceil(v * scale) - 1, Math.floor(v * scale)];
      return Math.max(
        ...at(icon.x + x).flatMap((px) =>
          at(icon.y + y).map((py) => png.data[(py * png.width + px) * 4 + 1] ?? 0),
        ),
      );
    };
    const { rings, on, off } = icons[tool];
    for (const [x, y] of on) if (light(x, y) < 90) wrong.push(`${name}: nothing at ${x}, ${y}`);
    for (const [x, y] of off) if (light(x, y) > 60) wrong.push(`${name}: ink at ${x}, ${y}`);
    for (const [x, y] of rings) {
      if (light(x, y) > 60) wrong.push(`${name}: the ring at ${x}, ${y} is filled`);
      for (const [dx, dy] of [
        [0, -1],
        [0, 1],
        [-1, 0],
        [1, 0],
      ] as const) {
        if (light(x + 2 * dx, y + 2 * dy) < 90) wrong.push(`${name}: no ring round ${x}, ${y}`);
        // Bare just inside it: a ring half a px off its place isn't.
        if (light(x + 1.25 * dx, y + 1.25 * dy) > 60) wrong.push(`${name}: ${x}, ${y} is off`);
      }
    }
  }
  expect(wrong).toEqual([]);
});

test('places each with two clicks, Time cycles’ second at its first one’s price', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { at, price } = await spots(page);
  const placing = async () => {
    const { placing, shapes, drawings } = await debugOf(page);
    const known = new Set(drawings.map((drawing) => drawing.id));
    return placing ? shapes.find(({ pane, id }) => pane === 0 && !known.has(id)) : undefined;
  };
  for (const [i, tool] of CYCLE_TOOLS.entries()) {
    const [[x1, y1], [x2, y2]] = POINTS[tool] as [[number, number], [number, number]];
    await takeTool(page, tool);
    const first = await at(x1, y1);
    await clickAt(page, first);
    await expect.poll(async () => (await placing())?.handles.length, tool).toBe(2);
    // One line at the first click; the other two have no width yet.
    const start = (await placing())?.cycle;
    if (tool === 'cyclic-lines') expect((start as CyclicLines).xs).toHaveLength(1);
    else expect(start, tool).toBeNull();
    // Time cycles' pointer goes well over its first point here: their height stays.
    const second = await at(x2, tool === 'time-cycles' ? 0.8 : y2);
    await page.mouse.move(second.x, second.y, { steps: 4 });
    await expect.poll(async () => (await placing())?.cycle, tool).not.toBeNull();
    const [p, q] = (await placing())?.handles ?? [];
    expect((p?.y ?? 0) === (q?.y ?? 1), tool).toBe(tool === 'time-cycles');
    await page.mouse.click(second.x, second.y);
    await expect.poll(async () => (await drawingsOf(page)).length, tool).toBe(i + 1);
    const placed = (await drawingsOf(page)).at(-1) as Drawing;
    expect([placed.tool, placed.points.length], tool).toEqual([tool, 2]);
    expect(Math.abs((placed.points[0]?.price ?? 0) - price(y1)), tool).toBeLessThan(0.002);
    expect(Math.abs((placed.points[1]?.price ?? 0) - price(y2)), tool).toBeLessThan(0.002);
    if (tool === 'time-cycles') expect(placed.points[1]?.price).toBe(placed.points[0]?.price);
    // TradingView's own start.
    const { color, width, lineStyle, fill } = placed.style;
    expect([color, width, lineStyle], tool).toEqual([
      COLORS[tool],
      tool === 'cyclic-lines' ? 1 : 2,
      'solid',
    ]);
    if (tool === 'time-cycles') expect(fill).toEqual({ on: true, color: '#6AA84F80' });
    // Once placed it's selected, a ring on each point, the tool put down; and it's saved.
    expect((await shapeOf(page, placed.id)).shownHandles, tool).toHaveLength(2);
    const after = await debugOf(page);
    expect([after.selection, after.settings.tool], tool).toEqual([[placed.id], null]);
    await expect.poll(() => savedOf(market, placed.id)?.points, tool).toEqual(placed.points);
    await page.keyboard.press('Escape');
  }
  const ids = (await drawingsOf(page)).map((drawing) => drawing.id);
  await page.reload();
  await openChart(page);
  await expect.poll(async () => (await drawingsOf(page)).map((drawing) => drawing.id)).toEqual(ids);
});

test('runs Cyclic lines one way and the other two both ways, across the whole pane', async ({
  page,
  market,
}) => {
  const { bar } = await withDrawings(page, market, cycles(page));
  const { paneWidth } = await chartState(page);
  const middleOf = async (index: number) =>
    (await chartCall<number | null>(page, 'barX', index)) ?? 0;
  // On the middle of every so many bars, from the first point's.
  const [from, to] = POINTS['cyclic-lines'].map(([across]) => bar(across)) as [number, number];
  const { xs, join } = await linesOf(page);
  const bars = Array.from({ length: xs.length }, (_, i) => from + i * (to - from));
  for (const [i, x] of xs.entries()) expect(x).toBeCloseTo(await middleOf(bars[i] as number), 6);
  expect((xs.at(-1) ?? 0) + (xs[1] ?? 0) - (xs[0] ?? 0)).toBeGreaterThan(paneWidth);
  expect(join).toEqual((await shapeOf(page, 'cyclic-lines')).handles);
  // As wide as its points are apart, past both edges.
  const { left, width, count, base } = await circlesOf(page);
  const [a, b] = (await shapeOf(page, 'time-cycles')).handles as [Pt, Pt];
  expect([width, base]).toEqual([b.x - a.x, a.y]);
  expect(((a.x - left) / width) % 1).toBeCloseTo(0, 6);
  expect(left).toBeLessThanOrEqual(0);
  expect(left + width * count).toBeGreaterThanOrEqual(paneWidth);
  // Through both its points, where it turns.
  const sine = await sineOf(page);
  const [low, high] = (await shapeOf(page, 'sine-line')).handles as [Pt, Pt];
  expect(sineAt(sine, low.x)).toBeCloseTo(low.y, 6);
  expect(sineAt(sine, high.x)).toBeCloseTo(high.y, 6);
  expect([sine.half, sine.runs]).toEqual([high.x - low.x, 1]);
});

/**
 * The pane's pixels as [r, g, b], by device px from the pane's top left, the candles hidden: they
 * stand in front of every drawing (docs/SPEC.md §4.46), and these are the drawing's own.
 */
async function pixelsOf(page: Page) {
  await hideCandles(page);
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

const rgb = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));

/** How near a pixel is to a color, by its furthest channel. */
const off = (pixel: readonly number[], color: readonly number[]) =>
  Math.max(...pixel.map((value, i) => Math.abs(value - (color[i] ?? 0))));
/** Nothing drawn there: the chart's own background, or its grid. */
const bare = (pixel: readonly number[]) => Math.max(...pixel) < 45;
/** A color at a share over another, as the canvas mixes them. */
const over = (top: readonly number[], under: readonly number[], share: number) =>
  top.map((value, i) => value * share + (under[i] ?? 0) * (1 - share));

for (const [lineStyle, width, on, gap] of [
  ['solid', 1, 1, 0],
  ['dashed', 3, 15, 18],
  ['dotted', 3, 3, 6],
] as [DrawingLineStyle, number, number, number][]) {
  test(`paints Cyclic lines ${lineStyle}, sharp, from the pane’s top to its foot`, async ({
    page,
    market,
  }) => {
    await withDrawings(
      page,
      market,
      cycles(page, ['cyclic-lines'], () => ({ width, lineStyle })),
    );
    const { xs, join } = await linesOf(page);
    const { paneHeight, paneWidth } = await chartState(page);
    const { at, scale } = await pixelsOf(page);
    const color = rgb(COLORS['cyclic-lines']);
    const [p, q] = join as [Pt, Pt];
    const wrong: string[] = [];
    let checked = 0;
    for (const x of xs.filter((one) => one > 5 && one < paneWidth - 5)) {
      const left = Math.round(x * scale - (width * scale) / 2);
      for (let row = 0; row < paneHeight * scale; row++) {
        const y = (row + 0.5) / scale;
        // The legend writes over the pane's top left, and the points' joining line starts and ends
        // on the first two lines.
        if (y < 60 && x < 640) continue;
        if (Math.min(Math.abs(y - p.y), Math.abs(y - q.y)) < 4) continue;
        const lit = gap === 0 || y % (on + gap) < on;
        checked++;
        for (let i = 0; i < width * scale; i++) {
          const pixel = at(left + i, row);
          if (lit ? off(pixel, color) > 2 : !bare(pixel))
            wrong.push(`${left + i}, ${row}: ${pixel}`);
        }
        for (const beside of [left - 1, left + width * scale]) {
          if (!bare(at(beside, row))) wrong.push(`${beside}, ${row}: ${at(beside, row)} beside it`);
        }
      }
    }
    expect(checked).toBeGreaterThan(5000);
    expect(wrong.slice(0, 5), `${wrong.length} pixels wrong`).toEqual([]);
  });
}

test('joins Cyclic lines’ points with a grey dashed line, at rest and selected', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, cycles(page, ['cyclic-lines']));
  const { join } = await linesOf(page);
  const [p, q] = join as [Pt, Pt];
  const { at, scale } = await pixelsOf(page);
  const length = Math.hypot(q.x - p.x, q.y - p.y);
  /** Along it, `t` px from its start: how much lighter than the chart. */
  const light = (t: number) => {
    const [x, y] = [p.x + ((q.x - p.x) * t) / length, p.y + ((q.y - p.y) * t) / length];
    return Math.max(...at(Math.floor(x * scale), Math.floor(y * scale))) - 15;
  };
  // Dashes of 5 px with gaps of 6, from its first point: each one's middle, past the lines
  // themselves.
  const dashes: number[] = [];
  const gaps: number[] = [];
  for (let t = 11; t < length - 11; t += 11) {
    dashes.push(light(t + 2.5));
    gaps.push(light(t + 8));
  }
  expect(dashes.length).toBeGreaterThan(5);
  expect(Math.min(...dashes)).toBeGreaterThan(50);
  expect(Math.max(...dashes)).toBeLessThan(120);
  expect(Math.max(...gaps)).toBeLessThan(30);
  // Its rings only while it's selected.
  expect((await shapeOf(page, 'cyclic-lines')).shownHandles).toEqual([]);
  await select(page, ['cyclic-lines']);
  await expect.poll(async () => (await shapeOf(page, 'cyclic-lines')).shownHandles).toHaveLength(2);
});

test('paints Time cycles as true half circles on one row, their background inside', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, cycles(page, ['time-cycles']));
  const { left, width, count, base } = await circlesOf(page);
  const { paneWidth } = await chartState(page);
  const { at, scale } = await pixelsOf(page);
  const line = rgb(COLORS['time-cycles']);
  const green = rgb('#6AA84F');
  const inside = over(green, [15, 15, 15], 128 / 255);
  const lineUnder = over(green, line, 128 / 255);
  const foot = Math.round(base * scale);
  const radius = (width / 2) * scale;
  const wrong: string[] = [];
  const say = (what: string, x: number, y: number) => wrong.push(`${what} ${x}, ${y}: ${at(x, y)}`);
  let checked = 0;
  for (let i = 0; i < count; i++) {
    const middle = (left + width * (i + 0.5)) * scale;
    for (let y = foot - Math.ceil(radius) - 6; y < foot; y += 3) {
      for (let x = Math.ceil(middle - radius); x < middle + radius; x += 3) {
        if (x < 4 || x > paneWidth * scale - 4) continue;
        // How far out a pixel's middle is from the circle, in device px: the line is 4 wide, 2
        // each side, its background over its inner half. The grid shows through the background.
        const out = Math.hypot(x + 0.5 - middle, y + 0.5 - foot) - radius;
        checked++;
        if (out > 3 && !bare(at(x, y))) say('ink outside', x, y);
        else if (out > 0.8 && out < 1.2 && off(at(x, y), line) > 6) say('no line', x, y);
        else if (out < -0.8 && out > -1.2 && off(at(x, y), lineUnder) > 6) say('line bare', x, y);
        else if (out < -3 && off(at(x, y), inside) > 16) say('no background', x, y);
      }
    }
    // Nothing on the row they stand on, nor under it.
    for (let x = Math.ceil(middle - radius); x < middle + radius; x += 2) {
      if (x < 4 || x > paneWidth * scale - 4) continue;
      if (!bare(at(x, foot))) say('ink under', x, foot);
      if (!bare(at(x, foot + 2))) say('ink under', x, foot + 2);
    }
  }
  expect(count).toBeGreaterThan(5);
  expect(checked).toBeGreaterThan(20_000);
  expect(wrong.slice(0, 5), `${wrong.length} pixels wrong`).toEqual([]);
});

test('paints the Sine line a true curve, 2 px wide, from edge to edge', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, cycles(page, ['sine-line']));
  const sine = await sineOf(page);
  const { paneWidth } = await chartState(page);
  const { at, scale } = await pixelsOf(page);
  const full = (rgb(COLORS['sine-line'])[1] ?? 0) - 15;
  const wrong: string[] = [];
  for (let column = 2; column < paneWidth * scale - 2; column++) {
    const x = (column + 0.5) / scale;
    const y = sineAt(sine, x);
    const slope = (sineAt(sine, x + 0.01) - sineAt(sine, x - 0.01)) / 0.02;
    // The line's ink down this column: where its middle is and how deep it is. A slanted 2 px line
    // is as deep as 2 · √(1 + slope²).
    const deep = 2 * Math.hypot(1, slope);
    let [ink, sum] = [0, 0];
    for (let row = Math.floor((y - deep) * scale); row <= (y + deep) * scale; row++) {
      const share = Math.min(1, Math.max(0, ((at(column, row)[1] ?? 0) - 30) / (full - 15)));
      ink += share / scale;
      sum += (share * (row + 0.5)) / scale / scale;
    }
    if (Math.abs(sum / ink - y) > 0.25)
      wrong.push(`${column}: ${(sum / ink - y).toFixed(2)} px off`);
    if (Math.abs(ink - deep) > 0.12 * deep + 0.1) wrong.push(`${column}: ${ink.toFixed(2)} deep`);
  }
  expect(wrong.slice(0, 5), `${wrong.length} columns wrong`).toEqual([]);
});

test('drags a point, both of Time cycles’ up or down, or the whole, each a step to undo', async ({
  page,
  market,
}) => {
  const { origin } = await withDrawings(page, market, cycles(page));
  await hideCandles(page);
  const pointsOf = async (id: string) =>
    (await drawingsOf(page)).find((drawing) => drawing.id === id)?.points ?? [];
  for (const tool of CYCLE_TOOLS) {
    await page.keyboard.press('Escape');
    await select(page, [tool]);
    const before = await pointsOf(tool);
    const second = (await shapeOf(page, tool)).handles[1] as Pt;
    const from = { x: origin.x + second.x, y: origin.y + second.y };
    await drag(page, from, { x: from.x + 40, y: from.y - 30 });
    const after = await pointsOf(tool);
    expect(after[0]?.time, tool).toBe(before[0]?.time);
    expect(after[1]?.time, tool).toBeGreaterThan(before[1]?.time ?? 0);
    expect(after[1]?.price, tool).toBeGreaterThan(before[1]?.price ?? 0);
    expect(after[0]?.price, tool).toBe(tool === 'time-cycles' ? after[1]?.price : before[0]?.price);
    // By a line two steps on: both points as far.
    const { cycle } = await shapeOf(page, tool);
    const grab: Record<CycleTool, () => Pt> = {
      'cyclic-lines': () => ({ x: (cycle as CyclicLines).xs[2] ?? 0, y: 420 }),
      'time-cycles': () => {
        const { left, width, base } = cycle as TimeCycles;
        return { x: left + width * 3.5, y: base - width / 2 };
      },
      'sine-line': () => {
        const x = (cycle as SineLine).from - (cycle as SineLine).half * 2.5;
        return { x, y: sineAt(cycle as SineLine, x) };
      },
    };
    const spot = grab[tool]();
    const start = { x: origin.x + spot.x, y: origin.y + spot.y };
    await drag(page, start, { x: start.x + 30, y: start.y + 24 });
    const moved = await pointsOf(tool);
    const shifts = moved.map((point, i) => point.time - (after[i]?.time ?? 0));
    expect([new Set(shifts).size, (shifts[0] ?? 0) > 0], tool).toEqual([1, true]);
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(() => pointsOf(tool), tool).toEqual(after);
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(() => pointsOf(tool), tool).toEqual(before);
  }
});

test('shows TradingView’s dialog on each: Lines, or Line and Background', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, cycles(page));
  for (const tool of CYCLE_TOOLS) {
    const dialog = await openSettings(page, tool);
    expect(await dialog.getByRole('tab').allTextContents(), tool).toEqual([
      'Style',
      'Coordinates',
      'Visibility',
    ]);
    const panel = dialog.getByRole('tabpanel');
    const rows = await panel
      .locator('[class*="_row_"] > span:first-child, [class*="_row_"] > label:first-child')
      .allTextContents();
    expect(rows, tool).toEqual(tool === 'time-cycles' ? ['Line', 'Background'] : ['Lines']);
    await dialog.getByRole('tab', { name: 'Coordinates' }).click();
    await expect(panel.getByText(/^#[12] \(price, bar\)$/)).toHaveCount(2);
    await dialog.getByRole('button', { name: 'Cancel' }).click();
  }
});

test('sets one’s line, background and points in its dialog, one step to undo', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, cycles(page, ['time-cycles']));
  const id = 'time-cycles';
  const before = (await drawingsOf(page))[0];
  const dialog = await openSettings(page, id);
  await dialog.getByRole('button', { name: /^Line/ }).first().click();
  await page.getByRole('button', { name: '#9C27B0', exact: true }).click();
  await page.getByRole('button', { name: '4px' }).click();
  await page.getByRole('button', { name: /dotted/i }).click();
  await page.keyboard.press('Escape');
  await expect
    .poll(async () => {
      const { color, width, lineStyle } = await styleOf(page, id);
      return [color, width, lineStyle];
    })
    .toEqual(['#9C27B0', 4, 'dotted']);
  await dialog.getByRole('checkbox', { name: 'Background', exact: true }).uncheck();
  await expect.poll(async () => (await circlesOf(page)).fill).toBeNull();
  // One price for both points, which either row sets; its bar is each one's own.
  await dialog.getByRole('tab', { name: 'Coordinates' }).click();
  const lower = (before?.points[0]?.price ?? 0) - 0.02;
  await dialog.getByRole('spinbutton', { name: 'Price 2', exact: true }).fill(lower.toFixed(4));
  await expect
    .poll(async () => (await drawingsOf(page))[0]?.points.map((point) => point.price.toFixed(4)))
    .toEqual([lower.toFixed(4), lower.toFixed(4)]);
  const bar = dialog.getByRole('spinbutton', { name: 'Bar 2', exact: true });
  const next = Number(await bar.inputValue()) + 5;
  const width = (await circlesOf(page)).width;
  await bar.fill(String(next));
  await expect.poll(async () => (await circlesOf(page)).width).toBeGreaterThan(width);
  expect((await drawingsOf(page))[0]?.points[0]?.time).toBe(before?.points[0]?.time);
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await expect.poll(() => savedOf(market, id)?.style.fill.on).toBe(false);
  await page.keyboard.press('ControlOrMeta+z');
  await expect
    .poll(async () => {
      const [drawing] = await drawingsOf(page);
      return [drawing?.style, drawing?.points];
    })
    .toEqual([before?.style, before?.points]);
});

test('shows TradingView’s floating toolbar on each', async ({ page, market }) => {
  await withDrawings(page, market, cycles(page));
  const names = () =>
    floatingOf(page)
      .getByRole('button')
      .evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label')));
  const own: Record<CycleTool, string[]> = {
    'cyclic-lines': ['Line color', 'Line thickness'],
    'time-cycles': ['Line color', 'Background color', 'Line thickness', 'Line style'],
    'sine-line': ['Line color', 'Line thickness', 'Line style'],
  };
  for (const tool of CYCLE_TOOLS) {
    await select(page, [tool]);
    await expect
      .poll(names, tool)
      .toEqual(['Templates', ...own[tool], 'Settings', 'Lock', 'Remove', 'More']);
    const button = (name: string) =>
      floatingOf(page).getByRole('button', { name: new RegExp(`^${name}`) });
    await button('Line color').click();
    await page.getByRole('button', { name: '#F23645', exact: true }).click();
    await page.keyboard.press('Escape');
    await button('Line thickness').click();
    await page.getByRole('button', { name: '3px' }).click();
    // The background keeps its own color.
    await expect
      .poll(async () => styleOf(page, tool), tool)
      .toEqual({ ...defaultLook(tool), color: '#F23645', width: 3 });
    await button('More').click();
    await expect(page.getByRole('menuitem', { name: 'Hide', exact: true })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: /alert/i })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
  }
});

test('gives a cycle’s next drawing its last look, and takes a template', async ({
  page,
  market,
}) => {
  const { at } = await withDrawings(page, market, cycles(page, ['sine-line']));
  const id = 'sine-line';
  await select(page, [id]);
  await floatingOf(page).getByRole('button', { name: 'Line thickness' }).click();
  await page.getByRole('button', { name: '4px' }).click();
  await page.keyboard.press('Escape');
  await takeTool(page, id);
  await clickAt(page, await at(0.2, 0.6));
  await clickAt(page, await at(0.3, 0.8));
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(2);
  const next = (await drawingsOf(page)).at(-1)?.id ?? '';
  const look = async () => (await styleOf(page, next)).width;
  expect(await look()).toBe(4);
  const templates = floatingOf(page).getByRole('button', { name: 'Templates' });
  await templates.click();
  await page.getByRole('menuitem', { name: 'Save drawing template as…' }).click();
  const naming = page.getByRole('dialog', { name: 'Save drawing template as' });
  await naming.getByRole('textbox').fill('Thick wave');
  await naming.getByRole('button', { name: 'Save' }).click();
  await expect(naming).toHaveCount(0);
  await templates.click();
  await page.getByRole('menuitem', { name: /default/i }).click();
  await expect.poll(look).toBe(2);
  await templates.click();
  await page.getByRole('menuitem', { name: 'Thick wave', exact: true }).click();
  await expect.poll(look).toBe(4);
});

test('takes a click on any of a cycle’s lines, its background going through', async ({
  page,
  market,
}) => {
  const { origin } = await withDrawings(page, market, cycles(page));
  await hideCandles(page);
  const chosen = async () => (await debugOf(page)).selection;
  const press = async (p: Pt, want: string[], what: string) => {
    await page.keyboard.press('Escape');
    await expect.poll(chosen).toEqual([]);
    await clickAt(page, { x: origin.x + p.x, y: origin.y + p.y });
    await settle(page);
    expect(await chosen(), what).toEqual(want);
  };
  const { xs } = await linesOf(page);
  const step = (xs[1] ?? 0) - (xs[0] ?? 0);
  await press({ x: xs[4] ?? 0, y: 30 }, ['cyclic-lines'], 'the fifth line');
  await press({ x: (xs[4] ?? 0) + step / 2, y: 30 }, [], 'between two lines');
  await press({ x: (xs[0] ?? 0) - step / 2, y: 30 }, [], 'before the first');
  const { left, width, base } = await circlesOf(page);
  const middle = left + width * 3.5;
  await press({ x: middle, y: base - width / 2 }, ['time-cycles'], 'a half circle');
  await press({ x: middle + 9, y: base - width / 4 }, [], 'its background');
  const sine = await sineOf(page);
  const x = sine.from - sine.half * 2.2;
  await press({ x, y: sineAt(sine, x) }, ['sine-line'], 'the wave');
});

test('copies, hides and locks one as any drawing, in the Object tree too', async ({
  page,
  market,
}) => {
  const id = 'time-cycles';
  const { at, origin } = await withDrawings(page, market, cycles(page, [id]));
  await hideCandles(page);
  await select(page, [id]);
  await page.keyboard.press('ControlOrMeta+c');
  const rest = await at(0.3, 0.2);
  await page.mouse.move(rest.x, rest.y);
  await page.keyboard.press('ControlOrMeta+v');
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(2);
  const copy = (await drawingsOf(page))[1];
  expect([copy?.tool, copy?.points.length]).toEqual([id, 2]);
  expect(copy?.points[0]?.price).toBe(copy?.points[1]?.price);
  await page.getByRole('button', { name: 'Object tree and data window' }).click();
  const tree = page.getByRole('tree', { name: 'Objects' });
  const row = tree.getByText(TOOL_NAMES[id], { exact: true });
  await expect(row).toHaveCount(2);
  await select(page, [copy?.id ?? '']);
  await page.keyboard.press('Delete');
  await expect(row).toHaveCount(1);
  const drawn = async () => (await debugOf(page)).shapes.map((shape) => shape.id);
  await select(page, [id]);
  await floatingOf(page).getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Hide', exact: true }).click();
  await expect.poll(drawn).toEqual([]);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(drawn).toEqual([id]);
  await select(page, [id]);
  await floatingOf(page).getByRole('button', { name: 'Lock' }).click();
  await expect.poll(() => savedOf(market, id)?.locked).toBe(true);
  // Locked, a drag of a half circle leaves it where it is.
  const points = (await drawingsOf(page))[0]?.points;
  const { left, width, base } = await circlesOf(page);
  const from = { x: origin.x + left + width * 2.5, y: origin.y + base - width / 2 };
  await drag(page, from, { x: from.x + 40, y: from.y + 20 });
  expect((await drawingsOf(page))[0]?.points).toEqual(points);
});

test('keeps true circles and a sine by the screen on a logarithmic scale', async ({
  page,
  market,
}) => {
  const { origin } = await withDrawings(page, market, cycles(page));
  const heights = async () =>
    (await shapeOf(page, 'sine-line')).handles.map(({ y }) => Math.round(y));
  const before = await heights();
  await page.mouse.move(origin.x + 300, origin.y + 200);
  await page.keyboard.press('Alt+l');
  await expect.poll(heights).not.toEqual(before);
  const sine = await sineOf(page);
  const [low, high] = (await shapeOf(page, 'sine-line')).handles as [Pt, Pt];
  expect([sineAt(sine, low.x), sineAt(sine, high.x)]).toEqual([
    expect.closeTo(low.y, 6),
    expect.closeTo(high.y, 6),
  ]);
  expect(sine.middle).toBeCloseTo((low.y + high.y) / 2, 6);
  const { width, base } = await circlesOf(page);
  const [a, b] = (await shapeOf(page, 'time-cycles')).handles as [Pt, Pt];
  expect([width, base]).toEqual([b.x - a.x, a.y]);
});

test('stands on whole bars at a longer interval too, a line where one bar holds both points', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async (at) => [
    ...(await cycles(page)(at)),
    // Two days of one week.
    await stored(page, at, 'near', 'cyclic-lines', [
      [0.5, 0.5],
      [0.5, 0.6],
    ]),
    await stored(page, at, 'flat', 'sine-line', [
      [0.5, 0.2],
      [0.5, 0.3],
    ]),
  ]);
  await openChart(page, '/?interval=1W');
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(5);
  const shape = async (id: string) => (await debugOf(page)).shapes.find((s) => s.id === id);
  await expect.poll(async () => ((await shape('near'))?.cycle as CyclicLines)?.xs.length).toBe(1);
  expect((await shape('flat'))?.cycle).toBeNull();
  expect((await shape('flat'))?.handles).toHaveLength(2);
  const bars = await chartBars(page);
  const { xs } = await linesOf(page);
  const centres = new Set<string>();
  for (let i = bars.length - 400; i < bars.length; i++) {
    const x = await chartCall<number | null>(page, 'barX', i);
    if (x !== null) centres.add(x.toFixed(3));
  }
  // The lines among the bars, the first and the second among them.
  const last = Math.max(...[...centres].map(Number));
  const among = xs.filter((x) => x <= last);
  expect(among.length).toBeGreaterThan(3);
  for (const x of among) expect(centres.has(x.toFixed(3)), String(x)).toBe(true);
});

/** Counts the page's long tasks from here on: the ones over 50 ms. */
const watchTasks = (page: Page) =>
  page.evaluate(() => {
    const tasks: number[] = [];
    (window as unknown as { tasks: number[] }).tasks = tasks;
    new PerformanceObserver((entries) => {
      for (const entry of entries.getEntries()) tasks.push(entry.duration);
    }).observe({ type: 'longtask' });
  });

/** None of them near what would make the chart stutter. */
async function expectShort(page: Page): Promise<void> {
  await settle(page);
  const tasks = await page.evaluate(() => (window as unknown as { tasks: number[] }).tasks);
  test.info().annotations.push({ type: 'long tasks', description: tasks.join(', ') || 'none' });
  expect(Math.max(0, ...tasks), `long tasks: ${tasks.join(', ')}`).toBeLessThan(100);
}

test('dragging a cycle among sixty of the three keeps every task short', {
  tag: '@speed',
}, async ({ page, market }) => {
  await withDrawings(page, market, async (at) => {
    const many: Drawing[] = [];
    const styles: DrawingLineStyle[] = ['solid', 'dashed', 'dotted'];
    for (let i = 0; i < 60; i++) {
      const tool = CYCLE_TOOLS[i % 3] ?? 'sine-line';
      const [x, y] = [0.02 + (i % 20) * 0.04, 0.05 + (i % 7) * 0.11];
      // From 4 bars a step up to a sixth of the view.
      const step = 0.02 + (i % 12) * 0.013;
      const top = tool === 'time-cycles' ? y : y + 0.1;
      const lineStyle = styles[Math.floor(i / 3) % 3] ?? 'solid';
      const points: [number, number][] = [
        [x, y],
        [x + step, top],
      ];
      many.push(await stored(page, at, `d${i}`, tool, points, () => ({ lineStyle })));
    }
    many.push(await stored(page, at, 'top', 'time-cycles', POINTS['time-cycles']));
    return many;
  });
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(61);
  await watchTasks(page);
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
  await expectShort(page);
});

for (const tool of CYCLE_TOOLS) {
  test(`panning past hundreds of steps of ${TOOL_NAMES[tool]}, squeezed far out, keeps every task short`, {
    tag: '@speed',
  }, async ({ page, market }) => {
    // Three bars a step, dotted: a line every 1.5 px once the chart is zoomed all the way out,
    // which took a canvas half a second a frame to stroke (§4.56).
    await withDrawings(page, market, async (at) => {
      const drawing = await stored(page, at, tool, tool, POINTS[tool], () => ({
        lineStyle: 'dotted',
      }));
      const [first, second] = drawing.points as [DrawingPoint, DrawingPoint];
      return [{ ...drawing, points: [first, { ...second, time: first.time + 3 * DAY }] }];
    });
    const { origin } = await spots(page);
    expect(origin.x).toBeGreaterThan(0);
    for (let i = 0; i < 40; i++) await dispatchWheel(page, 600, 300, [{ deltaY: 200 }]);
    await expect
      .poll(async () => {
        const { logicalRange, paneWidth } = await chartState(page);
        return paneWidth / ((logicalRange?.to ?? 1) - (logicalRange?.from ?? 0));
      })
      .toBeLessThan(0.7);
    await watchTasks(page);
    for (let i = 0; i < 30; i++) {
      await dispatchWheel(page, 600, 300, [{ deltaX: i % 2 === 0 ? 12 : -9 }]);
      await settle(page);
    }
    await expectShort(page);
  });
}
