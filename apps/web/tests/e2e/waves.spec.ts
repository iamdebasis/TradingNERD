import type { Locator, Page } from '@playwright/test';
import {
  type Bar,
  type Drawing,
  type DrawingStyle,
  type DrawingTool,
  ELLIOTT_DEGREE_NAMES,
  ELLIOTT_DEGREES,
  ELLIOTT_TOOLS,
  type ElliottDegree,
  type ElliottTool,
  newDrawing,
  TOOL_NAMES,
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
 * TradingView's Elliott waves, milestone D8b (docs/SPEC.md §4.55, §5.33): the impulse, correction,
 * triangle, double combo and triple combo waves placed point by point, counted from the second
 * point on; their "0", shown only while one is pointed at, selected or placed; their 15 degrees,
 * by the pixel, beside what TradingView's own pictures show; their settings and floating toolbar;
 * and what a click takes with their lines on and off.
 */

const SYMBOL = 'BINANCE:XRPUSDT';

interface Pt {
  x: number;
  y: number;
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** A wave's number or letter: where its middle is, and its circle, if it has one. */
interface Mark {
  mark: string;
  middle: Pt;
  circle: Box | null;
  shown: boolean;
  color: string;
  font: string;
}

type Step = { path: Pt[]; color: string; width: number } | Mark;

interface Shape {
  id: string;
  pane: number;
  handles: Pt[];
  shownHandles: Pt[];
  steps: Step[] | null;
}

interface WaveDebug {
  drawings: Drawing[];
  selection: string[];
  settings: { tool: string | null };
  placing: { tool: string } | null;
  shapes: Shape[];
}

type DebugWindow = {
  __tradingNerd?: {
    chart: {
      debugDrawings(): WaveDebug;
      selectDrawings(ids: string[]): void;
      setSeriesHidden(hidden: boolean): void;
    } | null;
  };
};

async function debugOf(page: Page): Promise<WaveDebug> {
  const state = await page.evaluate(
    () => (window as unknown as DebugWindow).__tradingNerd?.chart?.debugDrawings() ?? null,
  );
  if (!state) throw new Error('The chart is not mounted');
  return state;
}

const drawingsOf = async (page: Page) => (await debugOf(page)).drawings;

/** A wave's line, and its labels: its start's "0" apart from the others. */
const partsOf = (shape: Shape) => {
  const steps = shape.steps ?? [];
  const marks = steps.flatMap((step) => ('mark' in step ? [step] : []));
  return {
    ...shape,
    line: steps.flatMap((step) => ('path' in step ? [step] : []))[0] ?? null,
    start: marks[0] as Mark,
    marks: marks.slice(1),
  };
};

/** A drawing's shape in chart px. */
async function shapeOf(page: Page, id: string) {
  const shape = (await debugOf(page)).shapes.find((s) => s.id === id && s.pane === 0);
  if (!shape) throw new Error(`${id} isn't shown`);
  return partsOf(shape);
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

/**
 * The five, each where it has room beside the others: how far across the view and how far up its
 * prices each point is. The correction comes down from a high, the others go up from a low.
 */
const POINTS: Record<ElliottTool, [number, number][]> = {
  'elliott-impulse-wave': [
    [0.04, 0.55],
    [0.09, 0.74],
    [0.13, 0.62],
    [0.2, 0.9],
    [0.25, 0.72],
    [0.31, 0.93],
  ],
  'elliott-correction-wave': [
    [0.36, 0.92],
    [0.42, 0.66],
    [0.47, 0.8],
    [0.53, 0.57],
  ],
  'elliott-triangle-wave': [
    [0.6, 0.6],
    [0.66, 0.92],
    [0.71, 0.68],
    [0.76, 0.87],
    [0.81, 0.72],
    [0.87, 0.82],
  ],
  'elliott-double-combo-wave': [
    [0.05, 0.1],
    [0.12, 0.36],
    [0.18, 0.2],
    [0.26, 0.42],
  ],
  'elliott-triple-combo-wave': [
    [0.36, 0.08],
    [0.42, 0.34],
    [0.47, 0.18],
    [0.54, 0.42],
    [0.6, 0.24],
    [0.68, 0.46],
  ],
};

/** One of them, by its tool's name as its id. */
const wave = (page: Page, at: Spots, tool: ElliottTool, change?: Change) =>
  stored(page, at, tool, tool, POINTS[tool], change);

/** All five, or these. */
const waves =
  (page: Page, tools: readonly ElliottTool[] = ELLIOTT_TOOLS, change?: Change) =>
  (at: Spots) =>
    Promise.all(tools.map((tool) => wave(page, at, tool, change)));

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

async function takeTool(page: Page, tool: ElliottTool): Promise<void> {
  const menu = await openPatterns(page);
  await menu.getByRole('menuitemradio', { name: TOOL_NAMES[tool], exact: true }).click();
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

/** The candles stand in front of the drawings, and take a click of their own (§4.46). */
const hideCandles = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as DebugWindow).__tradingNerd?.chart?.setSeriesHidden(true),
  );

/** A drawing's settings, opened from its floating toolbar. */
async function openSettings(page: Page, id: ElliottTool): Promise<Locator> {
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

/** The shape of the wave being placed. */
async function placingShape(page: Page) {
  const { placing, shapes, drawings } = await debugOf(page);
  if (!placing) return null;
  const known = new Set(drawings.map((drawing) => drawing.id));
  const shape = shapes.find(({ pane, id }) => pane === 0 && !known.has(id));
  return shape ? partsOf(shape) : null;
}

/** A drawing pressed and let go after moving, as a drag. */
async function drag(page: Page, from: Pt, to: Pt): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
}

/** Each wave's own count, from its second point on, and its color, as TradingView's. */
const COUNTS: Record<ElliottTool, string[]> = {
  'elliott-impulse-wave': ['1', '2', '3', '4', '5'],
  'elliott-correction-wave': ['A', 'B', 'C'],
  'elliott-triangle-wave': ['A', 'B', 'C', 'D', 'E'],
  'elliott-double-combo-wave': ['W', 'X', 'Y'],
  'elliott-triple-combo-wave': ['W', 'X', 'Y', 'X', 'Z'],
};
const COLORS: Record<ElliottTool, string> = {
  'elliott-impulse-wave': '#3D85C6',
  'elliott-correction-wave': '#3D85C6',
  'elliott-triangle-wave': '#FF9800',
  'elliott-double-combo-wave': '#6AA84F',
  'elliott-triple-combo-wave': '#6AA84F',
};
/** As a new wave writes them, at Intermediate: in parentheses. */
const NEW = (tool: ElliottTool) => COUNTS[tool].map((name) => `(${name})`);

/**
 * The 15 degrees as TradingView's own pictures write a wave's 3 and a correction's C, with the
 * text's size and the label's height, circled or not (docs/SPEC.md §4.55).
 */
const DEGREES: Record<ElliottDegree, { three: string; c: string; size: number; box: number }> = {
  supermillennium: { three: '3', c: 'C', size: 24, box: 36 },
  millennium: { three: '(3)', c: '(C)', size: 24, box: 36 },
  submillennium: { three: '3', c: 'C', size: 24, box: 36 },
  'grand-supercycle': { three: 'III', c: 'c', size: 20, box: 28 },
  supercycle: { three: '(III)', c: '(c)', size: 20, box: 28 },
  cycle: { three: 'III', c: 'c', size: 20, box: 28 },
  primary: { three: '3', c: 'C', size: 18, box: 22 },
  intermediate: { three: '(3)', c: '(C)', size: 18, box: 22 },
  minor: { three: '3', c: 'C', size: 18, box: 22 },
  minute: { three: 'iii', c: 'c', size: 16, box: 22 },
  minuette: { three: '(iii)', c: '(c)', size: 16, box: 22 },
  subminuette: { three: 'iii', c: 'c', size: 16, box: 22 },
  micro: { three: '3', c: 'C', size: 11, box: 14 },
  submicro: { three: '(3)', c: '(C)', size: 11, box: 14 },
  miniscule: { three: '3', c: 'C', size: 11, box: 14 },
};
/** The first of each three is circled. */
const circled = (degree: ElliottDegree) => ELLIOTT_DEGREES.indexOf(degree) % 3 === 0;

const texts = (marks: readonly Mark[]) => marks.map((mark) => mark.mark);

test('lists the five under the chart patterns, where TradingView’s menu has them', async ({
  page,
}) => {
  await openChart(page);
  const menu = await openPatterns(page);
  await page.mouse.move(900, 800);
  await expect(menu.getByRole('heading')).toHaveText(['Chart patterns', 'Elliott waves', 'Cycles']);
  const rows = menu.getByRole('menuitemradio');
  // The Cycles, under them, are cycles.spec.ts's (D8c).
  expect((await rows.allTextContents()).slice(6, 11)).toEqual([
    'Elliott impulse wave (1·2·3·4·5)',
    'Elliott correction wave (A·B·C)',
    'Elliott triangle wave (A·B·C·D·E)',
    'Elliott double combo wave (W·X·Y)',
    'Elliott triple combo wave (W·X·Y·X·Z)',
  ]);
  const middle = async (locator: Locator) => {
    const box = await locator.boundingBox();
    if (!box) throw new Error('not visible');
    return box.y + box.height / 2;
  };
  // The user's screenshot of TradingView's menu (27 December 2026, 2×): 40 px a row, 77 to 78 px
  // from one section's last row to the next's first, the heading 45 px under the one; its three
  // sections are 670 px tall, which 77 px make and 78 don't.
  const last = await middle(rows.nth(5));
  expect((await middle(rows.nth(6))) - last).toBe(77);
  expect(Math.abs((await middle(menu.getByRole('heading').nth(1))) - last - 45)).toBeLessThan(1.1);
  expect((await middle(rows.nth(10))) - (await middle(rows.nth(6)))).toBe(160);
  // The group's button takes the wave chosen, and keeps it over a reload; its star makes it a
  // favorite.
  await rows.nth(8).hover();
  await menu
    .getByRole('button', { name: `Add ${TOOL_NAMES['elliott-triangle-wave']} to favorites` })
    .click();
  await rows.nth(7).click();
  const name = TOOL_NAMES['elliott-correction-wave'];
  const button = toolbarOf(page).getByRole('button', { name, exact: true });
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect(
    page
      .getByRole('toolbar', { name: /favorite/i })
      .getByRole('button', { name: TOOL_NAMES['elliott-triangle-wave'] }),
  ).toBeVisible();
  await page.reload();
  await openChart(page);
  await expect(button).toBeVisible();
});

test('draws the five’s icons as TradingView’s menu has them', async ({ page }) => {
  await openChart(page);
  const menu = await openPatterns(page);
  await page.mouse.move(900, 800);
  // On the icons' 28 px grid, measured on the user's screenshot of TradingView's menu: the zigzag
  // all five share, then places on each letter's strokes and places it leaves bare.
  const rings: [number, number][] = [
    [3.5, 18.5],
    [10.5, 11.5],
    [17.5, 18.5],
    [24.5, 11.5],
  ];
  const legs: [number, number][] = [
    [7, 15],
    [14, 15],
    [21, 15],
  ];
  const A = {
    on: [
      [10.85, 1],
      [8.8, 5.25],
      [12.9, 5.25],
      [10.85, 4.25],
    ],
    off: [
      [10.85, 2.75],
      [10.85, 5.75],
      [8.4, 1.5],
    ],
  };
  const W = {
    on: [
      [7.9, 1.5],
      [9.1, 5.25],
      [10.8, 1.25],
      [12.5, 5.25],
      [13.7, 1.5],
    ],
    off: [
      [10.8, 5],
      [9.25, 1],
      [12.35, 1],
    ],
  };
  const letters: Record<ElliottTool, { on: number[][]; off: number[][] }> = {
    'elliott-impulse-wave': {
      on: [
        [10.6, 1.5],
        [10.6, 5.25],
        [9.4, 2.1],
        [25.5, 0.9],
        [24.1, 2.25],
        [26.6, 4.1],
      ],
      off: [
        [9.4, 4.5],
        [12, 3],
        [25.25, 4.1],
        [27.4, 2],
      ],
    },
    'elliott-correction-wave': {
      on: [...A.on, [23, 3.1], [25, 0.75], [25, 5.5]],
      off: [...A.off, [25, 3.1], [27, 3.1]],
    },
    'elliott-triangle-wave': {
      on: [...A.on, [23.2, 3], [25.5, 0.75], [25.5, 3], [25.5, 5.5]],
      off: [...A.off, [25.5, 1.9], [25.5, 4.25]],
    },
    'elliott-double-combo-wave': {
      on: [...W.on, [24.7, 5], [23, 0.9], [26.4, 0.9]],
      off: [...W.off, [24.7, 1], [23, 4], [26.4, 4]],
    },
    'elliott-triple-combo-wave': {
      on: [...W.on, [24.5, 0.7], [24.5, 3.2], [24.5, 5.5]],
      off: [...W.off, [23, 2.6], [26.3, 3.6]],
    },
  };
  const wrong: string[] = [];
  const png = PNG.sync.read(await page.screenshot());
  const scale = png.width / (page.viewportSize()?.width ?? png.width);
  for (const tool of ELLIOTT_TOOLS) {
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
    const { on, off } = letters[tool];
    for (const [x = 0, y = 0] of [...legs, ...on]) {
      if (light(x, y) < 90) wrong.push(`${name}: nothing at ${x}, ${y}`);
    }
    for (const [x = 0, y = 0] of off) {
      if (light(x, y) > 75) wrong.push(`${name}: ${light(x, y)} at ${x}, ${y}`);
    }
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

// Two halves, as each click waits for the chart, and both together near a test's 30 s beside others.
for (const [which, tools] of [
  ['of 4 points', ELLIOTT_TOOLS.filter((tool) => POINTS[tool].length === 4)],
  ['of 6 points', ELLIOTT_TOOLS.filter((tool) => POINTS[tool].length === 6)],
] as const) {
  test(`places those ${which} point by point, counted from the second, their 0 shown as they’re placed`, async ({
    page,
    market,
  }) => {
    await openChart(page);
    const { at, price } = await spots(page);
    for (const [i, tool] of tools.entries()) {
      const points = POINTS[tool];
      await takeTool(page, tool);
      for (const [k, [across, up]] of points.entries()) {
        const spot = await at(across, up);
        await moveTo(page, spot);
        if (k > 0) {
          await expect.poll(async () => (await placingShape(page))?.line?.path.length).toBe(k + 1);
          const { marks, start } = (await placingShape(page)) ?? { marks: [], start: null };
          expect(texts(marks), tool).toEqual(NEW(tool).slice(0, k));
          expect([start?.mark, start?.shown], tool).toEqual(['(0)', true]);
        }
        await page.mouse.click(spot.x, spot.y);
      }
      await expect.poll(async () => (await drawingsOf(page)).length, tool).toBe(i + 1);
      const placed = (await drawingsOf(page)).at(-1);
      expect([placed?.tool, placed?.points.length], tool).toEqual([tool, points.length]);
      for (const [k, point] of (placed?.points ?? []).entries()) {
        expect(Math.abs(point.price - price(points[k]?.[1] ?? 0)), `${tool} ${k + 1}`).toBeLessThan(
          0.002,
        );
      }
      // TradingView's own start: Intermediate, its color, 2 px, its lines on.
      const { color, width, degree, lineVisible } = placed?.style ?? defaultLook(tool);
      expect([color, width, degree, lineVisible], tool).toEqual([
        COLORS[tool],
        2,
        'intermediate',
        true,
      ]);
      // Once placed it's selected, a ring on each point, the tool put down; and it's saved.
      const shape = await shapeOf(page, placed?.id ?? '');
      expect(shape.shownHandles, tool).toHaveLength(points.length);
      expect(shape.start.shown, tool).toBe(true);
      const after = await debugOf(page);
      expect([after.selection, after.settings.tool], tool).toEqual([[placed?.id], null]);
      await expect
        .poll(() => savedOf(market, placed?.id ?? '')?.points.length, tool)
        .toBe(points.length);
      await page.keyboard.press('Escape');
    }
    const ids = (await drawingsOf(page)).map((drawing) => drawing.id);
    await page.reload();
    await openChart(page);
    await expect
      .poll(async () => (await drawingsOf(page)).map((drawing) => drawing.id))
      .toEqual(ids);
  });
}

/** A new wave's look, as TradingView starts it. */
const defaultLook = (tool: ElliottTool) => newDrawing('new', tool, []).style;

test('counts each point over a high and under a low, 10 px from it', async ({ page, market }) => {
  await withDrawings(page, market, waves(page));
  for (const tool of ELLIOTT_TOOLS) {
    const { line, marks, handles, start, steps } = await shapeOf(page, tool);
    expect(line?.path, tool).toEqual(handles);
    expect([line?.color, line?.width], tool).toEqual([COLORS[tool], 2]);
    expect(texts(marks), tool).toEqual(NEW(tool));
    expect([start.mark, start.shown], tool).toEqual(['(0)', false]);
    // The line first, then the labels over it, all in its color.
    expect('path' in (steps?.[0] ?? {}), tool).toBe(true);
    for (const [i, { middle, circle, color, font }] of [start, ...marks].entries()) {
      const at = handles[i] as Pt;
      const beside = handles[i === 0 ? 1 : i - 1] as Pt;
      // Over it when it's higher than the point before, the first by the one after: 10 px, then
      // half the 22 px its label is tall.
      const over = at.y < beside.y;
      expect(middle.x, `${tool} ${i}`).toBeCloseTo(at.x, 6);
      expect(middle.y, `${tool} ${i}`).toBeCloseTo(over ? at.y - 21 : at.y + 21, 6);
      expect([circle, color], `${tool} ${i}`).toEqual([null, COLORS[tool]]);
      expect(font, `${tool} ${i}`).toMatch(/^(normal |400 )?18px/);
    }
  }
});

test('shows its 0 and its rings only while it’s pointed at or selected', async ({
  page,
  market,
}) => {
  const { origin, at } = await withDrawings(page, market, waves(page, ['elliott-impulse-wave']));
  await hideCandles(page);
  const id = 'elliott-impulse-wave';
  const shown = async () => {
    const { start, shownHandles } = await shapeOf(page, id);
    return [start.shown, shownHandles.length];
  };
  const { handles, start } = await shapeOf(page, id);
  const [p, q] = handles as [Pt, Pt];
  const inPage = ({ x, y }: Pt) => ({ x: origin.x + x, y: origin.y + y });
  const away = await at(0.6, 0.2);
  /** How many device px of the 0's box are lit: its digit and parentheses, or the bare chart. */
  const ink = async () => {
    await settle(page);
    const png = PNG.sync.read(await page.screenshot());
    const scale = png.width / (page.viewportSize()?.width ?? png.width);
    const { x, y } = inPage(start.middle);
    let lit = 0;
    for (let v = Math.round((y - 9) * scale); v < (y + 9) * scale; v++) {
      for (let u = Math.round((x - 14) * scale); u < (x + 14) * scale; u++) {
        if ((png.data[(v * png.width + u) * 4 + 2] ?? 0) > 120) lit++;
      }
    }
    return lit;
  };
  await moveTo(page, away);
  await expect.poll(shown).toEqual([false, 0]);
  expect(await ink()).toBe(0);
  await moveTo(page, inPage({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }));
  await expect.poll(shown).toEqual([true, 6]);
  expect(await ink()).toBeGreaterThan(40);
  // Over the 0 itself it stays: it takes the pointer while it shows.
  await moveTo(page, inPage(start.middle));
  await expect.poll(shown).toEqual([true, 6]);
  await moveTo(page, away);
  await expect.poll(shown).toEqual([false, 0]);
  expect(await ink()).toBe(0);
  // Where it was, with nothing shown, there's nothing to point at or take.
  await moveTo(page, inPage(start.middle));
  await settle(page);
  expect(await shown()).toEqual([false, 0]);
  await clickAt(page, inPage({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }));
  await moveTo(page, away);
  await expect.poll(shown).toEqual([true, 6]);
  expect(await ink()).toBeGreaterThan(40);
  await page.keyboard.press('Escape');
  await expect.poll(shown).toEqual([false, 0]);
});

test('drags one point, its label changing sides, or the whole wave, each a step to undo', async ({
  page,
  market,
}) => {
  const { origin } = await withDrawings(page, market, waves(page, ['elliott-impulse-wave']));
  const id = 'elliott-impulse-wave';
  await hideCandles(page);
  const points = async () => (await drawingsOf(page))[0]?.points ?? [];
  const inPage = (p: Pt): Pt => ({ x: origin.x + p.x, y: origin.y + p.y });
  await select(page, [id]);
  const before = await points();
  const { handles } = await shapeOf(page, id);
  const [, first, second, third, fourth] = handles as [Pt, Pt, Pt, Pt, Pt];
  // The 2 pulled over the 1, still under the 3: it's higher than the point before it now, so its
  // number goes over it, whatever comes after.
  const from = inPage(second);
  await drag(page, from, { x: from.x, y: origin.y + first.y - 30 });
  const after = await points();
  expect(after.filter((_, i) => i !== 2)).toEqual(before.filter((_, i) => i !== 2));
  expect(after[2]?.price).toBeGreaterThan(before[1]?.price ?? 0);
  expect(after[2]?.price).toBeLessThan(before[3]?.price ?? 0);
  const { marks, handles: now } = await shapeOf(page, id);
  expect((marks[1]?.middle.y ?? 0) - (now[2]?.y ?? 0)).toBeCloseTo(-21, 6);
  // By a leg: every point as far.
  const leg = inPage({ x: (third.x + fourth.x) / 2, y: (third.y + fourth.y) / 2 });
  await drag(page, leg, { x: leg.x + 40, y: leg.y + 24 });
  const moved = await points();
  const shifts = moved.map((point, i) => point.time - (after[i]?.time ?? 0));
  expect(new Set(shifts).size).toBe(1);
  expect(shifts[0]).toBeGreaterThan(0);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(points).toEqual(after);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(points).toEqual(before);
});

test('shows TradingView’s dialog on each: Color, Wave with its thickness, and Degree', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, waves(page));
  for (const tool of ELLIOTT_TOOLS) {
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
    expect(rows, tool).toEqual(['Color', 'Wave', 'Degree']);
    await expect(panel.getByRole('checkbox', { name: 'Wave', exact: true })).toBeChecked();
    const degree = panel.getByRole('button', { name: 'Degree', exact: true });
    await expect(degree).toHaveText('Intermediate');
    await degree.click();
    // TradingView's 15, from the largest, in its own words ("Miniscule" its spelling).
    expect(await page.getByRole('option').allTextContents(), tool).toEqual([
      'Supermillennium',
      'Millennium',
      'Submillennium',
      'Grand supercycle',
      'Supercycle',
      'Cycle',
      'Primary',
      'Intermediate',
      'Minor',
      'Minute',
      'Minuette',
      'Subminuette',
      'Micro',
      'Submicro',
      'Miniscule',
    ]);
    await page.keyboard.press('Escape');
    // A thickness beside Wave, no line style anywhere.
    await panel.getByRole('button', { name: 'Wave thickness: 2px' }).click();
    await expect(page.getByRole('button', { name: '4px' })).toBeVisible();
    await expect(page.getByRole('button', { name: /dashed/i })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await dialog.getByRole('tab', { name: 'Coordinates' }).click();
    await expect(panel.getByText(/^#\d \(price, bar\)$/)).toHaveCount(POINTS[tool].length);
    await dialog.getByRole('button', { name: 'Cancel' }).click();
  }
});

test('sets a wave’s color, thickness, degree and points in its dialog, one step to undo', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, waves(page, ['elliott-impulse-wave']));
  const id = 'elliott-impulse-wave';
  const shape = () => shapeOf(page, id);
  const dialog = await openSettings(page, id);
  const before = (await drawingsOf(page))[0];
  await dialog.getByRole('button', { name: /^Color:/ }).click();
  await page.getByRole('button', { name: '#9C27B0', exact: true }).click();
  await page.keyboard.press('Escape');
  // Its lines' and its labels'.
  await expect
    .poll(async () => {
      const { line, marks } = await shape();
      return [line?.color, ...new Set(marks.map((mark) => mark.color))];
    })
    .toEqual(['#9C27B0', '#9C27B0']);
  await dialog.getByRole('button', { name: 'Wave thickness: 2px' }).click();
  await page.getByRole('button', { name: '4px' }).click();
  await expect.poll(async () => (await shape()).line?.width).toBe(4);
  await dialog.getByRole('button', { name: 'Degree', exact: true }).click();
  await page.getByRole('option', { name: 'Minute', exact: true }).click();
  await expect
    .poll(async () => texts((await shape()).marks))
    .toEqual(['i', 'ii', 'iii', 'iv', 'v']);
  const { marks, start, handles } = await shape();
  // The 0 of a degree with Roman numbers is a 0 still, circled as they are.
  expect(start.mark).toBe('0');
  for (const { circle } of [start, ...marks]) {
    expect((circle?.right ?? 0) - (circle?.left ?? 0)).toBeCloseTo(22, 6);
  }
  expect((handles[1]?.y ?? 0) - (marks[0]?.circle?.bottom ?? 0)).toBeCloseTo(10, 6);
  // Wave unticked: its lines go, and its count stays.
  await dialog.getByRole('checkbox', { name: 'Wave', exact: true }).uncheck();
  await expect.poll(async () => (await shape()).line).toBeNull();
  expect(texts((await shape()).marks)).toEqual(['i', 'ii', 'iii', 'iv', 'v']);
  await dialog.getByRole('tab', { name: 'Coordinates' }).click();
  const low = before?.points[0]?.price ?? 0;
  await dialog.getByRole('spinbutton', { name: 'Price 6', exact: true }).fill(String(low));
  await expect.poll(async () => (await drawingsOf(page))[0]?.points[5]?.price).toBe(low);
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await expect
    .poll(() => {
      const { color, width, degree, lineVisible } = savedOf(market, id)?.style ?? defaultLook(id);
      return [color, width, degree, lineVisible];
    })
    .toEqual(['#9C27B0', 4, 'minute', false]);
  await page.keyboard.press('ControlOrMeta+z');
  await expect
    .poll(async () => {
      const [drawing] = await drawingsOf(page);
      return [drawing?.style, drawing?.points];
    })
    .toEqual([before?.style, before?.points]);
});

test('shows TradingView’s floating toolbar on each: its color and thickness alone', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, waves(page));
  const names = () =>
    floatingOf(page)
      .getByRole('button')
      .evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label')));
  for (const tool of ELLIOTT_TOOLS) {
    await select(page, [tool]);
    await expect
      .poll(names, tool)
      .toEqual(['Templates', 'Line color', 'Line thickness', 'Settings', 'Lock', 'Remove', 'More']);
    const button = (name: string) =>
      floatingOf(page).getByRole('button', { name: new RegExp(`^${name}`) });
    await button('Line color').click();
    await page.getByRole('button', { name: '#F23645', exact: true }).click();
    await page.keyboard.press('Escape');
    await button('Line thickness').click();
    await page.getByRole('button', { name: '3px' }).click();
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

test('gives a wave’s next drawing its last degree and look, and takes a template', async ({
  page,
  market,
}) => {
  const { at } = await withDrawings(page, market, waves(page, ['elliott-correction-wave']));
  const id = 'elliott-correction-wave';
  await select(page, [id]);
  await floatingOf(page).getByRole('button', { name: 'Line thickness' }).click();
  await page.getByRole('button', { name: '4px' }).click();
  const dialog = await openSettings(page, id);
  await dialog.getByRole('button', { name: 'Degree', exact: true }).click();
  await page.getByRole('option', { name: 'Primary', exact: true }).click();
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await page.keyboard.press('Escape');
  await takeTool(page, id);
  for (const [across, up] of POINTS['elliott-double-combo-wave']) {
    await clickAt(page, await at(across, up));
  }
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(2);
  const next = (await drawingsOf(page)).at(-1)?.id ?? '';
  const look = async () => {
    const { width, degree } = await styleOf(page, next);
    return [width, degree];
  };
  expect(await look()).toEqual([4, 'primary']);
  const templates = floatingOf(page).getByRole('button', { name: 'Templates' });
  await templates.click();
  await page.getByRole('menuitem', { name: 'Save drawing template as…' }).click();
  const naming = page.getByRole('dialog', { name: 'Save drawing template as' });
  await naming.getByRole('textbox').fill('Big count');
  await naming.getByRole('button', { name: 'Save' }).click();
  await expect(naming).toHaveCount(0);
  await templates.click();
  await page.getByRole('menuitem', { name: /default/i }).click();
  await expect.poll(look).toEqual([2, 'intermediate']);
  await templates.click();
  await page.getByRole('menuitem', { name: 'Big count', exact: true }).click();
  await expect.poll(look).toEqual([4, 'primary']);
});

test('takes a click on a wave’s lines and labels, and on its labels alone with its lines off', async ({
  page,
  market,
}) => {
  const off: ElliottTool = 'elliott-triple-combo-wave';
  const { origin } = await withDrawings(page, market, async (at) => [
    ...(await waves(
      page,
      ELLIOTT_TOOLS.filter((tool) => tool !== off),
    )(at)),
    await wave(page, at, off, () => ({ lineVisible: false })),
  ]);
  await hideCandles(page);
  const chosen = async () => (await debugOf(page)).selection;
  const press = async (p: Pt, want: string[], what: string) => {
    await page.keyboard.press('Escape');
    await expect.poll(chosen).toEqual([]);
    await clickAt(page, { x: origin.x + p.x, y: origin.y + p.y });
    await settle(page);
    expect(await chosen(), what).toEqual(want);
  };
  for (const tool of ELLIOTT_TOOLS) {
    const { handles, marks, line } = await shapeOf(page, tool);
    const [a, b] = handles as [Pt, Pt];
    const leg = { x: a.x + (b.x - a.x) * 0.5, y: a.y + (b.y - a.y) * 0.5 };
    expect(line === null, tool).toBe(tool === off);
    await press(leg, tool === off ? [] : [tool], `${tool}: a leg`);
    const { middle } = marks.at(-1) as Mark;
    await press({ x: middle.x + 8, y: middle.y - 4 }, [tool], `${tool}: a label`);
    // No background to take, between its first two legs.
    const [, , c] = handles as [Pt, Pt, Pt];
    const inside = { x: (a.x + b.x + c.x) / 3, y: (a.y + b.y + c.y) / 3 };
    await press(inside, [], `${tool}: inside it`);
  }
});

test('copies, hides and locks one as any drawing, in the Object tree too', async ({
  page,
  market,
}) => {
  const id = 'elliott-triangle-wave';
  const { at, origin } = await withDrawings(
    page,
    market,
    waves(page, [id], () => ({ degree: 'cycle' })),
  );
  await hideCandles(page);
  await select(page, [id]);
  await page.keyboard.press('ControlOrMeta+c');
  const rest = await at(0.3, 0.2);
  await page.mouse.move(rest.x, rest.y);
  await page.keyboard.press('ControlOrMeta+v');
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(2);
  const copy = (await drawingsOf(page))[1];
  expect([copy?.tool, copy?.points.length, copy?.style.degree]).toEqual([id, 6, 'cycle']);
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
  // Locked, a drag of a leg leaves it where it is.
  const points = (await drawingsOf(page))[0]?.points;
  const [p, q] = (await shapeOf(page, id)).handles as [Pt, Pt];
  const from = { x: origin.x + (p.x + q.x) / 2, y: origin.y + (p.y + q.y) / 2 };
  await drag(page, from, { x: from.x + 40, y: from.y + 20 });
  expect((await drawingsOf(page))[0]?.points).toEqual(points);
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

/** 15 small waves, one of each degree, in three rows of five from the top left. */
const byDegree = (page: Page, tool: ElliottTool, legs: readonly number[]) => (at: Spots) =>
  Promise.all(
    ELLIOTT_DEGREES.map((degree, i) => {
      const [x, y] = [0.03 + (i % 5) * 0.19, 0.76 - Math.floor(i / 5) * 0.32];
      const points = legs.map((up, k): [number, number] => [
        x + (k * 0.16) / (legs.length - 1),
        y + up * 0.09,
      ]);
      return stored(page, at, degree, tool, points, () => ({ degree }));
    }),
  );

test('writes all 15 degrees as TradingView’s pictures do, in their sizes', async ({
  page,
  market,
}) => {
  for (const [tool, legs, of, last] of [
    ['elliott-impulse-wave', [0, 0.6, 0.3, 1.1, 0.7, 1.2], 'three', 2],
    ['elliott-correction-wave', [1, 0, 0.7, -0.1], 'c', 2],
  ] as const) {
    await withDrawings(page, market, byDegree(page, tool, legs));
    for (const degree of ELLIOTT_DEGREES) {
      const { marks, handles } = await shapeOf(page, degree);
      const want = DEGREES[degree];
      const name = `${tool} ${ELLIOTT_DEGREE_NAMES[degree]}`;
      const mark = marks[last] as Mark;
      const point = handles[last + 1] as Pt;
      expect(mark.mark, name).toBe(want[of]);
      expect(mark.font, name).toMatch(new RegExp(`(^|\\s)${want.size}px`));
      expect(/bold|700/.test(mark.font), name).toBe(want.size === 24);
      expect(Math.abs(mark.middle.y - point.y), name).toBeCloseTo(10 + want.box / 2, 6);
      expect(mark.circle !== null, name).toBe(circled(degree));
      if (mark.circle) {
        const { left, right, top, bottom } = mark.circle;
        expect(right - left, name).toBeCloseTo(want.box, 6);
        expect(bottom - top, name).toBeCloseTo(want.box, 6);
      }
    }
  }
});

test('paints each degree’s label centred, its circle 1 px round it with nothing inside', async ({
  page,
  market,
}) => {
  await withDrawings(
    page,
    market,
    byDegree(page, 'elliott-impulse-wave', [0, 0.6, 0.3, 1.1, 0.7, 1.2]),
  );
  const marks: { name: string; degree: ElliottDegree; mark: Mark }[] = [];
  for (const degree of ELLIOTT_DEGREES) {
    for (const mark of (await shapeOf(page, degree)).marks) {
      marks.push({ name: `${ELLIOTT_DEGREE_NAMES[degree]} ${mark.mark}`, degree, mark });
    }
  }
  const { at, scale } = await pixelsOf(page);
  const full = rgb(COLORS['elliott-impulse-wave']);
  /** How much of the wave's color is at a place, by its strongest channel: 0 to 1. */
  const ink = (x: number, y: number) =>
    ((at(Math.floor(x * scale), Math.floor(y * scale))[2] ?? 0) - 15) / ((full[2] ?? 0) - 15);
  const around = Array.from({ length: 24 }, (_, i) => (i * Math.PI) / 12);
  const wrong: string[] = [];
  for (const { name, degree, mark } of marks) {
    const { size, box } = DEGREES[degree];
    // The circle's square on whole device px, its text centred in it.
    const place = (v: number) => Math.round((v - box / 2) * scale) / scale + box / 2;
    const middle = mark.circle ? { x: place(mark.middle.x), y: place(mark.middle.y) } : mark.middle;
    const ring = (r: number) =>
      around.map((angle) => ink(middle.x + r * Math.cos(angle), middle.y + r * Math.sin(angle)));
    const lit = (inks: number[], over: number) => inks.filter((one) => one > over).length;
    if (mark.circle) {
      // On the middle of its line, 1 px wide, and bare a px and a half to either side of it.
      if (lit(ring(box / 2 - 0.5), 0.6) < 23) wrong.push(`${name}: its circle isn't there`);
      // A leg or a neighbour's label may pass outside; inside there's only the text.
      if (lit(ring(box / 2 + 1), 0.4) > 4) wrong.push(`${name}: its circle is too thick`);
      if (lit(ring(box / 2 - 2), 0.4) > (mark.mark.length > 1 ? 4 : 1)) {
        wrong.push(`${name}: its circle is too thick inside`);
      }
      // The chart itself round its text: most of what's just inside the line has none of its color.
      const inside = ring(box / 2 - 2).sort((one, other) => one - other);
      if ((inside[inside.length / 2] ?? 1) > 0.03) wrong.push(`${name}: its circle is filled`);
    }
    // The text's own ink: how far it reaches each way, inside the circle or in the label's height.
    const across = mark.circle ? box / 2 - 1.5 : 16;
    const [left, right, foot] = [[], [], []] as [number[], number[], number[]];
    const step = 1 / scale;
    for (let y = -box / 2 + 1.5; y < box / 2 - 1.5; y += step) {
      for (let x = -across; x < across; x += step) {
        if (mark.circle && Math.hypot(x, y) > box / 2 - 1.75) continue;
        if (ink(middle.x + x + 0.1, middle.y + y + 0.1) < 0.5) continue;
        left.push(x);
        right.push(x + step);
        foot.push(Math.floor((middle.y + y + 0.1) * scale) + 1);
      }
    }
    if (left.length === 0) {
      wrong.push(`${name}: no text`);
      continue;
    }
    const lean = (Math.min(...left) + Math.max(...right)) / 2;
    // A digit's own sides differ by up to a px, the 1's most.
    if (Math.abs(lean) > 1.3) wrong.push(`${name}: ${lean.toFixed(2)} px off its middle`);
    // Its foot on its line, 0.36 of its size under its middle, but where parentheses hang under it
    // (6.5 px at 18 px, as TradingView's, §4.55). In device px: a text's line is drawn on the
    // nearest one, and a 3's or a 5's round foot may hang one under it, as on the Mac (2026-12-28).
    const hangs = Math.max(...foot) - (middle.y + 0.36 * size) * scale;
    if (!mark.mark.startsWith('(') && (hangs < -0.51 || hangs > 1.51)) {
      wrong.push(`${name}: its foot ${hangs.toFixed(2)} device px under its line`);
    }
  }
  expect(marks).toHaveLength(75);
  expect(wrong).toEqual([]);
});

test('follows a logarithmic scale, each label still by its point', async ({ page, market }) => {
  const { origin } = await withDrawings(page, market, waves(page, ['elliott-impulse-wave']));
  const id = 'elliott-impulse-wave';
  const before = (await shapeOf(page, id)).handles;
  await page.mouse.move(origin.x + 300, origin.y + 200);
  await page.keyboard.press('Alt+l');
  await expect
    .poll(async () => (await shapeOf(page, id)).handles.map(({ y }) => Math.round(y)))
    .not.toEqual(before.map(({ y }) => Math.round(y)));
  const { handles, marks, line } = await shapeOf(page, id);
  expect(line?.path).toEqual(handles);
  for (const [i, { middle }] of marks.entries()) {
    const [last, at] = [handles[i] as Pt, handles[i + 1] as Pt];
    expect(middle.x).toBeCloseTo(at.x, 6);
    expect(middle.y).toBeCloseTo(at.y < last.y ? at.y - 21 : at.y + 21, 6);
  }
});

test('dragging a wave among sixty of the five keeps every task short', {
  tag: '@speed',
}, async ({ page, market }) => {
  await withDrawings(page, market, async (at) => {
    const many: Drawing[] = [];
    for (let i = 0; i < 60; i++) {
      const [x, y] = [0.02 + (i % 10) * 0.08, 0.05 + Math.floor(i / 10) * 0.13];
      const tool = ELLIOTT_TOOLS[i % 5] ?? 'elliott-impulse-wave';
      const [[left], ...rest] = POINTS[tool] as [[number, number], ...[number, number][]];
      const right = rest.at(-1)?.[0] ?? 1;
      const small = POINTS[tool].map(([across, up]): [number, number] => [
        x + ((across - left) / (right - left)) * 0.14,
        y + (up % 0.5) * 0.3,
      ]);
      const degree = ELLIOTT_DEGREES[i % 15] ?? 'intermediate';
      many.push(await stored(page, at, `d${i}`, tool, small, () => ({ degree })));
    }
    const top = POINTS['elliott-impulse-wave'];
    many.push(await stored(page, at, 'top', 'elliott-impulse-wave', top));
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
  const before = (await drawingsOf(page)).at(-1)?.points[5]?.price;
  const handle = (await shapeOf(page, 'top')).handles[5];
  if (!handle) throw new Error('No handle');
  const from = { x: origin.x + handle.x, y: origin.y + handle.y };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 40; i++) await page.mouse.move(from.x + i, from.y + i);
  await page.mouse.up();
  await expect.poll(async () => (await drawingsOf(page)).at(-1)?.points[5]?.price).not.toBe(before);
  await settle(page);
  const tasks = await page.evaluate(() => (window as unknown as { tasks: number[] }).tasks);
  test.info().annotations.push({ type: 'long tasks', description: tasks.join(', ') || 'none' });
  // A long task is over 50 ms; none comes near what would make the drag stutter.
  expect(Math.max(0, ...tasks), `long tasks: ${tasks.join(', ')}`).toBeLessThan(100);
});
