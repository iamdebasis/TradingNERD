import type { Locator, Page } from '@playwright/test';
import {
  type Bar,
  type Drawing,
  type DrawingStyle,
  type DrawingTool,
  newDrawing,
  PATTERN_TOOLS,
  type PatternTool,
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
 * TradingView's chart patterns, milestone D8a (docs/SPEC.md §4.54, §5.32): the XABCD, Cypher, Head
 * and shoulders, ABCD, Triangle and Three drives patterns placed point by point, with their ratios
 * and labels following the pointer; taken and dragged by their points; set in their dialogs and on
 * their floating toolbars; and how they're painted, by the pixel, beside what TradingView's own
 * images show.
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

interface Label {
  labelBox: Box;
  value: string;
  color: string;
  textColor: string;
  font: string;
}

type Step =
  | { fill: Pt[]; color: string }
  | { dots: [Pt, Pt]; color: string; width: number; start: number }
  | { path: Pt[]; color: string; width: number }
  | Label;

interface Shape {
  id: string;
  pane: number;
  handles: Pt[];
  shownHandles: Pt[];
  steps: Step[] | null;
}

interface PatternDebug {
  drawings: Drawing[];
  selection: string[];
  settings: { tool: string | null };
  placing: { tool: string } | null;
  shapes: Shape[];
}

type DebugWindow = {
  __tradingNerd?: {
    chart: {
      debugDrawings(): PatternDebug;
      selectDrawings(ids: string[]): void;
      setSeriesHidden(hidden: boolean): void;
    } | null;
  };
};

async function debugOf(page: Page): Promise<PatternDebug> {
  const state = await page.evaluate(
    () => (window as unknown as DebugWindow).__tradingNerd?.chart?.debugDrawings() ?? null,
  );
  if (!state) throw new Error('The chart is not mounted');
  return state;
}

const drawingsOf = async (page: Page) => (await debugOf(page)).drawings;

/** A shape's parts by their kinds, in the order they're painted. */
const partsOf = (shape: Shape) => {
  const steps = shape.steps ?? [];
  return {
    ...shape,
    steps,
    fills: steps.flatMap((step) => ('fill' in step ? [step] : [])),
    dots: steps.flatMap((step) => ('dots' in step ? [step] : [])),
    path: steps.flatMap((step) => ('path' in step ? [step] : []))[0],
    labels: steps.flatMap((step) => ('labelBox' in step ? [step] : [])),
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

/**
 * The six, each where it has room beside the others: how far across the view and how far up its
 * prices each point is. An ABCD's and a Triangle's start at a high, the others at a low.
 */
const POINTS: Record<PatternTool, [number, number][]> = {
  'xabcd-pattern': [
    [0.05, 0.6],
    [0.1, 0.9],
    [0.17, 0.7],
    [0.22, 0.95],
    [0.3, 0.65],
  ],
  'cypher-pattern': [
    [0.36, 0.6],
    [0.41, 0.8],
    [0.45, 0.72],
    [0.52, 0.95],
    [0.6, 0.67],
  ],
  'head-and-shoulders': [
    [0.64, 0.6],
    [0.68, 0.8],
    [0.72, 0.69],
    [0.78, 0.95],
    [0.84, 0.71],
    [0.88, 0.82],
    [0.94, 0.58],
  ],
  'abcd-pattern': [
    [0.05, 0.4],
    [0.12, 0.15],
    [0.17, 0.3],
    [0.24, 0.06],
  ],
  'triangle-pattern': [
    [0.32, 0.45],
    [0.37, 0.1],
    [0.43, 0.32],
    [0.47, 0.2],
  ],
  'three-drives-pattern': [
    [0.6, 0.1],
    [0.65, 0.24],
    [0.69, 0.16],
    [0.75, 0.34],
    [0.79, 0.25],
    [0.85, 0.44],
    [0.92, 0.2],
  ],
};

/** One of them, by its tool's name as its id. */
const pattern = (page: Page, at: Spots, tool: PatternTool, change?: Change) =>
  stored(page, at, tool, tool, POINTS[tool], change);

/** All six, or these. */
const patterns =
  (page: Page, tools: readonly PatternTool[] = PATTERN_TOOLS) =>
  (at: Spots) =>
    Promise.all(tools.map((tool) => pattern(page, at, tool)));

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

async function takeTool(page: Page, tool: PatternTool): Promise<void> {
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

/** A drawing's settings, opened from its floating toolbar. */
async function openSettings(page: Page, id: string, name: string): Promise<Locator> {
  await select(page, [id]);
  await floatingOf(page).getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog', { name, exact: true });
  await expect(dialog).toBeVisible();
  return dialog;
}

/** The style as the chart now has it. */
const styleOf = async (page: Page, id: string): Promise<DrawingStyle> => {
  const drawing = (await drawingsOf(page)).find((d) => d.id === id);
  if (!drawing) throw new Error(`${id} isn't on the chart`);
  return drawing.style;
};

/** The shape of the pattern being placed. */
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

/** Each pattern's letters or names, and the ratios its points above make. */
const LETTERS: Record<PatternTool, string[]> = {
  'xabcd-pattern': ['X', 'A', 'B', 'C', 'D'],
  'cypher-pattern': ['X', 'A', 'B', 'C', 'D'],
  'head-and-shoulders': ['Left shoulder', 'Head', 'Right shoulder'],
  'abcd-pattern': ['A', 'B', 'C', 'D'],
  'triangle-pattern': ['A', 'B', 'C', 'D'],
  'three-drives-pattern': [],
};
const RATIOS: Record<PatternTool, string[]> = {
  'xabcd-pattern': ['1.25', '0.667', '1.2', '0.833'],
  'cypher-pattern': ['1.75', '0.4', '1.217', '0.8'],
  'head-and-shoulders': [],
  'abcd-pattern': ['0.6', '1.6'],
  'triangle-pattern': [],
  'three-drives-pattern': ['2.25', '2.11'],
};
const FILLS: Record<PatternTool, number> = {
  'xabcd-pattern': 2,
  'cypher-pattern': 2,
  'head-and-shoulders': 3,
  'abcd-pattern': 0,
  'triangle-pattern': 1,
  'three-drives-pattern': 0,
};
const COLORS: Record<PatternTool, string> = {
  'xabcd-pattern': '#2962FF',
  'cypher-pattern': '#2962FF',
  'head-and-shoulders': '#089981',
  'abcd-pattern': '#089981',
  'triangle-pattern': '#673AB7',
  'three-drives-pattern': '#673AB7',
};

const values = (labels: readonly Label[]) => labels.map((label) => label.value);

test('lists the six under a button of their own, after the Gann and Fibonacci tools’, as TradingView’s menu', async ({
  page,
}) => {
  await openChart(page);
  const labels = await toolbarOf(page)
    .getByRole('button', { includeHidden: true })
    .evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label')));
  const group = labels.indexOf('Patterns');
  // Each group's button by its last choice, then its tab by its group's name.
  expect(labels.slice(group - 2, group + 3)).toEqual([
    'Gann and Fibonacci tools',
    'XABCD pattern',
    'Patterns',
    'Price range',
    'Forecasting and measurement tools',
  ]);
  const menu = await openPatterns(page);
  await page.mouse.move(900, 800);
  // Its Elliott waves section, under this one, is waves.spec.ts's (D8b), its Cycles
  // cycles.spec.ts's (D8c).
  await expect(menu.getByRole('heading').first()).toHaveText('Chart patterns');
  const rows = menu.getByRole('menuitemradio');
  expect((await rows.allTextContents()).slice(0, 6)).toEqual([
    'XABCD pattern',
    'Cypher pattern',
    'Head and shoulders',
    'ABCD pattern',
    'Triangle pattern',
    'Three drives pattern',
  ]);
  // The user's screenshot of TradingView's menu (27 December 2026, 2×): 357 px wide, its heading
  // and rows as the other menus', its star centred 24 px from its right edge.
  const box = async (locator: Locator) => {
    const found = await locator.boundingBox();
    if (!found) throw new Error('not visible');
    return found;
  };
  const menuBox = await box(menu);
  expect(menuBox.width).toBe(357);
  const heading = await box(menu.getByRole('heading').first());
  expect([heading.y - menuBox.y, heading.height]).toEqual([6, 24]);
  const [first, second] = [await box(rows.nth(0)), await box(rows.nth(1))];
  expect([first.height, second.y - first.y]).toEqual([40, 40]);
  await rows.nth(3).hover();
  await menu.getByRole('button', { name: 'Add ABCD pattern to favorites' }).click();
  const star = menu.getByRole('button', { name: 'Remove ABCD pattern from favorites' });
  await expect(star).toHaveCSS('color', 'rgb(242, 242, 242)');
  const starBox = await box(star);
  expect(menuBox.x + menuBox.width - starBox.x - starBox.width / 2).toBeCloseTo(24, 0);
  // The group's button takes the tool chosen, and keeps it over a reload.
  await rows.nth(4).click();
  const button = toolbarOf(page).getByRole('button', { name: 'Triangle pattern', exact: true });
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect(
    page.getByRole('toolbar', { name: /favorite/i }).getByRole('button', { name: 'ABCD pattern' }),
  ).toBeVisible();
  await page.reload();
  await openChart(page);
  await expect(button).toBeVisible();
});

test('draws the menu’s icons as TradingView’s menu has them', async ({ page }) => {
  await openChart(page);
  const menu = await openPatterns(page);
  await page.mouse.move(900, 800);
  const five: [number, number][] = [
    [5.5, 22.5],
    [8.5, 5.5],
    [12.5, 12.5],
    [20.5, 6.5],
    [23.5, 19.5],
  ];
  const legs: [number, number][] = [
    [7, 14],
    [10.5, 9],
    [16.5, 9.5],
    [22, 13],
    [9, 17.5],
    [18, 16],
  ];
  // Each icon's rings and places on its lines, on its 28 px grid, and places it leaves bare,
  // measured on the user's screenshot of TradingView's menu.
  const icons: Record<
    PatternTool,
    { rings: [number, number][]; on: [number, number][]; off: [number, number][] }
  > = {
    'xabcd-pattern': {
      rings: five,
      on: legs,
      off: [
        [14, 21],
        [12, 21],
        [18, 12.5],
        [8.5, 13],
      ],
    },
    'cypher-pattern': {
      rings: five,
      // Its C, too.
      on: [...legs, [12, 21], [14.5, 18.7], [14.5, 23.7]],
      off: [
        [14.5, 21],
        [16.2, 21.2],
        [18, 12.5],
      ],
    },
    'head-and-shoulders': {
      rings: [
        [3.5, 23.5],
        [6.5, 10.5],
        [10.5, 18.5],
        [14.5, 4.5],
        [18.5, 18.5],
        [22.5, 10.5],
        [25.5, 23.5],
      ],
      on: [
        [2, 18.5],
        [14.5, 18.5],
        [26.5, 18.5],
        [5, 17],
        [8.5, 14.5],
        [12.5, 11.5],
        [16.5, 11.5],
        [20.5, 14.5],
        [24, 17],
      ],
      off: [
        [14.5, 23],
        [14.5, 12],
        [6.5, 15],
      ],
    },
    'abcd-pattern': {
      rings: [
        [4.5, 22.5],
        [7.5, 7.5],
        [20.5, 20.5],
        [23.5, 5.5],
      ],
      on: [
        [6, 15],
        [14, 14],
        [22, 13],
        [15.5, 6.5],
        [12.5, 21.5],
      ],
      off: [
        [10, 16],
        [18, 11],
      ],
    },
    'triangle-pattern': {
      rings: [
        [2.5, 22.5],
        [9.5, 4.5],
        [11.5, 18.5],
        [18.5, 8.5],
      ],
      on: [
        [2.5, 12],
        [5.1, 2.5],
        [6, 13.5],
        [10.5, 11.5],
        [15, 13.5],
        [14, 6.5],
        [7, 20.5],
        [23.3, 10.6],
        [19.8, 14.8],
      ],
      off: [
        [4.5, 9],
        [17, 13.5],
        [20, 5],
      ],
    },
    'three-drives-pattern': {
      rings: [
        [3.5, 5.5],
        [3.5, 18.5],
        [10.5, 8.5],
        [10.5, 21.5],
        [17.5, 11.5],
        [17.5, 24.5],
        [25.5, 3.5],
      ],
      on: [
        [3.5, 12],
        [7, 13.5],
        [10.5, 15],
        [14, 16.5],
        [17.5, 18],
        [21.5, 14],
        [7, 7],
        [14, 10],
        [22, 13.4],
        [7, 20],
        [14, 23],
      ],
      off: [
        [7, 10],
        [14, 13],
        [24, 20],
      ],
    },
  };
  const wrong: string[] = [];
  const png = PNG.sync.read(await page.screenshot());
  const scale = png.width / (page.viewportSize()?.width ?? png.width);
  for (const tool of PATTERN_TOOLS) {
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
    for (const [x, y] of on) if (light(x, y) < 90) wrong.push(`${name}: no line at ${x}, ${y}`);
    for (const [x, y] of off) if (light(x, y) > 60) wrong.push(`${name}: a line at ${x}, ${y}`);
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

// Two halves, as each click waits for the chart: together they took half a test's 30 s on their own,
// and all of it beside three other tests.
for (const [which, tools] of [
  ['of 4 and 5 points', PATTERN_TOOLS.filter((tool) => POINTS[tool].length < 7)],
  ['of 7 points', PATTERN_TOOLS.filter((tool) => POINTS[tool].length === 7)],
] as const) {
  test(`places those ${which} point by point, their letters, lines and ratios following the pointer`, async ({
    page,
    market,
  }) => {
    await openChart(page);
    const { at, price } = await spots(page);
    for (const [i, tool] of tools.entries()) {
      const points = POINTS[tool];
      await takeTool(page, tool);
      const seen: string[][] = [];
      for (const [k, [across, up]] of points.entries()) {
        const spot = await at(across, up);
        await moveTo(page, spot);
        if (k > 0) {
          await expect.poll(async () => (await placingShape(page))?.path?.path.length).toBe(k + 1);
          seen.push(values((await placingShape(page))?.labels ?? []));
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
      const shape = await shapeOf(page, placed?.id ?? '');
      // The last of what was shown while placing is what's placed; before it, a letter a point.
      expect(seen.at(-1), tool).toEqual(values(shape.labels));
      const letters = seen.map((shown) => shown.filter((text) => !/\d/.test(text)));
      if (LETTERS[tool].length === points.length) {
        expect(letters, tool).toEqual(points.slice(1).map((_, k) => LETTERS[tool].slice(0, k + 2)));
      }
      // Once placed it's selected, a ring on each point, the tool put down; and it's saved.
      expect(shape.shownHandles, tool).toHaveLength(points.length);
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

test('lets a pattern go half placed with Escape', async ({ page }) => {
  await openChart(page);
  const { at } = await spots(page);
  await takeTool(page, 'xabcd-pattern');
  for (const [across, up] of POINTS['xabcd-pattern'].slice(0, 3)) {
    await clickAt(page, await at(across, up));
  }
  await moveTo(page, await at(0.3, 0.8));
  await expect.poll(async () => (await placingShape(page))?.path?.path.length).toBe(4);
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await debugOf(page)).placing).toBeNull();
  expect(await drawingsOf(page)).toEqual([]);
});

test('writes each ratio on the line it measures, and each letter over a high and under a low', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, patterns(page));
  for (const tool of PATTERN_TOOLS) {
    const { path, labels, dots, fills, steps } = await shapeOf(page, tool);
    const points = path?.path ?? [];
    expect(points, tool).toHaveLength(POINTS[tool].length);
    expect(values(labels), tool).toEqual([...RATIOS[tool], ...LETTERS[tool]]);
    expect(fills, tool).toHaveLength(FILLS[tool]);
    // Fills, then dotted lines, then the zigzag, then labels.
    const kinds = steps.map((step) =>
      'fill' in step ? 0 : 'dots' in step ? 1 : 'path' in step ? 2 : 3,
    );
    expect(kinds, tool).toEqual([...kinds].sort());
    expect(
      new Set(steps.map((step) => ('fill' in step ? step.color.slice(0, 7) : step.color))),
    ).toEqual(new Set([COLORS[tool]]));
    const middle = ({ labelBox: b }: Label) => ({
      x: (b.left + b.right) / 2,
      y: (b.top + b.bottom) / 2,
    });
    for (const [i] of RATIOS[tool].entries()) {
      const [a, b] = dots[i]?.dots ?? [];
      if (!a || !b) throw new Error(`${tool} has no line ${i}`);
      const { x, y } = middle(labels[i] as Label);
      expect(x, `${tool} ${i}`).toBeCloseTo((a.x + b.x) / 2, 6);
      expect(y, `${tool} ${i}`).toBeCloseTo((a.y + b.y) / 2, 6);
    }
    const named = tool === 'head-and-shoulders' ? [1, 3, 5] : points.map((_, i) => i);
    for (const [i, label] of labels.slice(RATIOS[tool].length).entries()) {
      const place = named[i] ?? 0;
      const at = points[place] as Pt;
      const next = points[place === 0 ? 1 : place - 1] as Pt;
      const { left, right, top, bottom } = label.labelBox;
      expect((left + right) / 2, `${tool} ${label.value}`).toBeCloseTo(at.x, 6);
      // 5 px from the point, over it when it's a high of the zigzag; 20 px tall.
      const near = at.y < next.y ? at.y - bottom : top - at.y;
      expect(near, `${tool} ${label.value}`).toBeCloseTo(5, 6);
      expect(bottom - top, `${tool} ${label.value}`).toBeCloseTo(20, 6);
    }
  }
});

test('draws a head and shoulders’ neckline between its outer legs, and a triangle to where its lines meet', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, patterns(page, ['head-and-shoulders', 'triangle-pattern']));
  /** How far off the line through a and b a point is, px. */
  const off = (p: Pt, a: Pt, b: Pt) =>
    Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) /
    Math.hypot(b.x - a.x, b.y - a.y);
  const heads = await shapeOf(page, 'head-and-shoulders');
  const [p1, p2, p3, , p5, p6, p7] = heads.handles as [Pt, Pt, Pt, Pt, Pt, Pt, Pt];
  const [neck] = heads.dots;
  if (!neck) throw new Error('No neckline');
  const [left, right] = neck.dots;
  for (const end of [left, right]) expect(off(end, p3, p5)).toBeLessThan(0.001);
  expect(off(left, p1, p2)).toBeLessThan(0.001);
  expect(off(right, p6, p7)).toBeLessThan(0.001);
  expect([left.x > p1.x, left.x < p2.x, right.x > p6.x, right.x < p7.x]).toEqual([
    true,
    true,
    true,
    true,
  ]);
  const triangle = await shapeOf(page, 'triangle-pattern');
  const [a, b, c, d] = triangle.handles as [Pt, Pt, Pt, Pt];
  const [upper, lower, close] = triangle.dots.map((step) => step.dots) as [
    [Pt, Pt],
    [Pt, Pt],
    [Pt, Pt],
  ];
  // Both to one point past D, from A's bar, where an upright line closes it.
  expect(upper[1]).toEqual(lower[1]);
  expect(off(upper[1], a, c)).toBeLessThan(0.001);
  expect(off(upper[1], b, d)).toBeLessThan(0.001);
  expect(upper[1].x).toBeGreaterThan(d.x);
  expect([upper[0], lower[0].x]).toEqual([a, a.x]);
  expect(close).toEqual([upper[0], lower[0]]);
});

test('drags one point, its ratios with it, or the whole pattern, each a step to undo', async ({
  page,
  market,
}) => {
  const { origin } = await withDrawings(page, market, patterns(page, ['xabcd-pattern']));
  const points = async () => (await drawingsOf(page))[0]?.points ?? [];
  const ratios = async () => values((await shapeOf(page, 'xabcd-pattern')).labels).slice(0, 4);
  const page_ = (p: Pt): Pt => ({ x: origin.x + p.x, y: origin.y + p.y });
  await select(page, ['xabcd-pattern']);
  const before = await points();
  const { handles } = await shapeOf(page, 'xabcd-pattern');
  expect(handles).toHaveLength(5);
  const from = page_(handles[4] as Pt);
  await drag(page, from, { x: from.x + 30, y: from.y - 40 });
  const after = await points();
  expect(after.slice(0, 4)).toEqual(before.slice(0, 4));
  expect(after[4]?.time).toBeGreaterThan(before[4]?.time ?? 0);
  // D's two ratios, from the prices it now has; the others as they were.
  const [x, a, b, c, d] = after.map((point) => point.price) as [
    number,
    number,
    number,
    number,
    number,
  ];
  const text = (value: number) => String(Number(Math.abs(value).toFixed(3)));
  expect(await ratios()).toEqual([
    '1.25',
    '0.667',
    text((d - c) / (c - b)),
    text((d - a) / (a - x)),
  ]);
  expect(await ratios()).not.toEqual(RATIOS['xabcd-pattern']);
  // By a leg: every point as far.
  const [p, q] = (await shapeOf(page, 'xabcd-pattern')).handles as [Pt, Pt];
  const leg = page_({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
  await drag(page, leg, { x: leg.x + 40, y: leg.y + 24 });
  const moved = await points();
  const shifts = moved.map((point, i) => point.time - (after[i]?.time ?? 0));
  expect(new Set(shifts).size).toBe(1);
  expect(shifts[0]).toBeGreaterThan(0);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(points).toEqual(after);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(points).toEqual(before);
  await expect.poll(ratios).toEqual(RATIOS['xabcd-pattern']);
});

test('shows TradingView’s dialog on each: Label, Border, and a Background on four', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, patterns(page));
  for (const tool of PATTERN_TOOLS) {
    const dialog = await openSettings(page, tool, TOOL_NAMES[tool]);
    expect(await dialog.getByRole('tab').allTextContents(), tool).toEqual([
      'Style',
      'Coordinates',
      'Visibility',
    ]);
    const panel = dialog.getByRole('tabpanel');
    const rows = await panel
      .locator('[class*="_row_"] > span:first-child, [class*="_row_"] > label:first-child')
      .allTextContents();
    expect(rows, tool).toEqual(
      FILLS[tool] > 0 ? ['Label', 'Border', 'Background'] : ['Label', 'Border'],
    );
    await expect(panel.getByRole('button', { name: 'Label font size', exact: true })).toHaveText(
      '12',
    );
    for (const name of ['Label bold', 'Label italic']) {
      await expect(panel.getByRole('button', { name, exact: true })).toHaveAttribute(
        'aria-pressed',
        'false',
      );
    }
    // A thickness for its border, no style.
    await panel.getByRole('button', { name: /^Border:/ }).click();
    await expect(page.getByRole('button', { name: '4px' })).toBeVisible();
    await expect(page.getByRole('button', { name: /dashed/i })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await dialog.getByRole('tab', { name: 'Coordinates' }).click();
    await expect(panel.getByText(/^#\d \(price, bar\)$/)).toHaveCount(POINTS[tool].length);
    await dialog.getByRole('button', { name: 'Cancel' }).click();
  }
});

test('sets a pattern’s labels, border, background and points in its dialog, one step to undo', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, patterns(page, ['xabcd-pattern']));
  const shape = () => shapeOf(page, 'xabcd-pattern');
  const letter = async () => (await shape()).labels.at(-1) as Label;
  const dialog = await openSettings(page, 'xabcd-pattern', 'XABCD pattern');
  const before = (await drawingsOf(page))[0];
  await dialog.getByRole('button', { name: 'Label font size', exact: true }).click();
  await page.getByRole('option', { name: '24', exact: true }).click();
  // A box a third of the text's size round it, as TradingView's: 24 px text, 40 px tall.
  await expect
    .poll(async () => {
      const { labelBox } = await letter();
      return Math.round((labelBox.bottom - labelBox.top) * 1e6) / 1e6;
    })
    .toBe(40);
  await dialog.getByRole('button', { name: 'Label bold', exact: true }).click();
  await dialog.getByRole('button', { name: 'Label italic', exact: true }).click();
  await expect.poll(async () => (await letter()).font).toMatch(/italic.*(bold|[67]00).*24px/);
  await dialog.getByRole('button', { name: /^Label text color:/ }).click();
  await page.getByRole('button', { name: '#FF9800', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await letter()).textColor).toBe('#FF9800');
  await dialog.getByRole('button', { name: /^Border:/ }).click();
  await page.getByRole('button', { name: '4px' }).click();
  await page.getByRole('button', { name: '#9C27B0', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await letter()).color).toBe('#9C27B0');
  const { path, dots } = await shape();
  // The zigzag thicker, its dotted lines a pixel wide still, as TradingView's.
  expect([path?.width, path?.color]).toEqual([4, '#9C27B0']);
  expect(new Set(dots.map((step) => step.width))).toEqual(new Set([1]));
  await dialog.getByRole('checkbox', { name: 'Background', exact: true }).uncheck();
  await expect.poll(async () => (await shape()).fills.length).toBe(0);
  await dialog.getByRole('tab', { name: 'Coordinates' }).click();
  const top = before?.points[1]?.price ?? 0;
  const foot = before?.points[0]?.price ?? 0;
  await dialog
    .getByRole('spinbutton', { name: 'Price 3', exact: true })
    .fill(String((top + foot) / 2));
  // B halfway back down from A: 0.5 of X to A.
  await expect.poll(async () => values((await shape()).labels)[1]).toBe('0.5');
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await expect.poll(() => savedOf(market, 'xabcd-pattern')?.style.width).toBe(4);
  await page.keyboard.press('ControlOrMeta+z');
  await expect
    .poll(async () => {
      const [drawing] = await drawingsOf(page);
      return [drawing?.style, drawing?.points];
    })
    .toEqual([before?.style, before?.points]);
});

test('shows TradingView’s floating toolbar on each, no line style and no alert', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, patterns(page));
  const names = () =>
    floatingOf(page)
      .getByRole('button')
      .evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label')));
  for (const tool of PATTERN_TOOLS) {
    await select(page, [tool]);
    await expect
      .poll(names, tool)
      .toEqual([
        'Templates',
        'Line color',
        ...(FILLS[tool] > 0 ? ['Background color'] : []),
        'Text color',
        'Line thickness',
        'Settings',
        'Lock',
        'Remove',
        'More',
      ]);
    const button = (name: string) =>
      floatingOf(page).getByRole('button', { name: new RegExp(`^${name}`) });
    await button('Line color').click();
    await page.getByRole('button', { name: '#F23645', exact: true }).click();
    await page.keyboard.press('Escape');
    await button('Text color').click();
    await page.getByRole('button', { name: '#FFEB3B', exact: true }).click();
    await page.keyboard.press('Escape');
    await button('Line thickness').click();
    await page.getByRole('button', { name: '3px' }).click();
    const { color, width, text, fill } = defaultLook(tool);
    await expect
      .poll(async () => {
        const style = await styleOf(page, tool);
        return [style.color, style.width, style.text.color, style.fill];
      }, tool)
      .toEqual(['#F23645', 3, '#FFEB3B', fill]);
    expect([color, width, text]).toEqual([COLORS[tool], 2, '#FFFFFF']);
    await button('More').click();
    await expect(page.getByRole('menuitem', { name: 'Hide', exact: true })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: /alert/i })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
  }
});

/** A new pattern's look, as TradingView starts it. */
function defaultLook(tool: PatternTool) {
  const { style } = newDrawing('new', tool, []);
  return { color: style.color, width: style.width, text: style.text.color, fill: style.fill };
}

test('gives a pattern’s next drawing its last look, and takes a template', async ({
  page,
  market,
}) => {
  const { at } = await withDrawings(page, market, patterns(page, ['abcd-pattern']));
  await select(page, ['abcd-pattern']);
  await floatingOf(page).getByRole('button', { name: 'Line thickness' }).click();
  await page.getByRole('button', { name: '4px' }).click();
  const dialog = await openSettings(page, 'abcd-pattern', 'ABCD pattern');
  await dialog.getByRole('button', { name: 'Label font size', exact: true }).click();
  await page.getByRole('option', { name: '16', exact: true }).click();
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await page.keyboard.press('Escape');
  await takeTool(page, 'abcd-pattern');
  for (const [across, up] of POINTS['triangle-pattern']) await clickAt(page, await at(across, up));
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(2);
  const next = (await drawingsOf(page)).at(-1)?.id ?? '';
  const look = async () => {
    const { width, text } = await styleOf(page, next);
    return [width, text.size];
  };
  expect(await look()).toEqual([4, 16]);
  await floatingOf(page).getByRole('button', { name: 'Templates' }).click();
  await page.getByRole('menuitem', { name: 'Save drawing template as…' }).click();
  const naming = page.getByRole('dialog', { name: 'Save drawing template as' });
  await naming.getByRole('textbox').fill('Large');
  await naming.getByRole('button', { name: 'Save' }).click();
  await expect(naming).toHaveCount(0);
  await floatingOf(page).getByRole('button', { name: 'Templates' }).click();
  await page.getByRole('menuitem', { name: /default/i }).click();
  await expect.poll(look).toEqual([2, 12]);
  await floatingOf(page).getByRole('button', { name: 'Templates' }).click();
  await page.getByRole('menuitem', { name: 'Large', exact: true }).click();
  await expect.poll(look).toEqual([4, 16]);
});

test('takes a click on a pattern’s lines, dotted lines, labels and background', async ({
  page,
  market,
}) => {
  const { origin } = await withDrawings(page, market, patterns(page));
  // The candles stand in front of the drawings, and take a click of their own.
  await page.evaluate(() =>
    (window as unknown as DebugWindow).__tradingNerd?.chart?.setSeriesHidden(true),
  );
  const chosen = async () => (await debugOf(page)).selection;
  const press = async (p: Pt, want: string[], what: string) => {
    await page.keyboard.press('Escape');
    await expect.poll(chosen).toEqual([]);
    await clickAt(page, { x: origin.x + p.x, y: origin.y + p.y });
    await settle(page);
    expect(await chosen(), what).toEqual(want);
  };
  const along = ([a, b]: readonly [Pt, Pt], share: number): Pt => ({
    x: a.x + (b.x - a.x) * share,
    y: a.y + (b.y - a.y) * share,
  });
  for (const tool of PATTERN_TOOLS) {
    const { handles, dots, labels, fills } = await shapeOf(page, tool);
    const [a, b, c, d] = handles as [Pt, Pt, Pt, Pt];
    await press(along([a, b], 0.6), [tool], `${tool}: a leg`);
    const [line] = dots;
    if (!line) throw new Error(`${tool} has no dotted line`);
    await press(along(line.dots, 0.2), [tool], `${tool}: a dotted line`);
    const label = labels.at(-1)?.labelBox;
    if (label) {
      const corner = { x: label.left + 4, y: label.bottom - 4 };
      await press(corner, [tool], `${tool}: a label`);
    }
    // Between two legs: its background, where it has one.
    const [p, q, r] = tool === 'head-and-shoulders' ? [b, c, d] : [a, b, c];
    const inside = {
      x: (p.x + q.x + r.x) / 3,
      y: (p.y + q.y + r.y) / 3,
    };
    if (tool === 'xabcd-pattern' || tool === 'cypher-pattern' || tool === 'triangle-pattern') {
      expect(fills.length).toBeGreaterThan(0);
      await press(inside, [tool], `${tool}: its background`);
    }
    if (tool === 'abcd-pattern') await press(inside, [], `${tool}: inside, with no background`);
  }
});

test('copies, hides, locks and names one as any drawing, in the Object tree too', async ({
  page,
  market,
}) => {
  const { at, origin } = await withDrawings(page, market, patterns(page, ['head-and-shoulders']));
  const id = 'head-and-shoulders';
  await select(page, [id]);
  await page.keyboard.press('ControlOrMeta+c');
  const rest = await at(0.3, 0.2);
  await page.mouse.move(rest.x, rest.y);
  await page.keyboard.press('ControlOrMeta+v');
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(2);
  const copy = (await drawingsOf(page))[1];
  expect([copy?.tool, copy?.points.length]).toEqual([id, 7]);
  expect(copy?.style).toEqual(await styleOf(page, id));
  await page.getByRole('button', { name: 'Object tree and data window' }).click();
  const tree = page.getByRole('tree', { name: 'Objects' });
  await expect(tree.getByText('Head and shoulders', { exact: true })).toHaveCount(2);
  await select(page, [copy?.id ?? '']);
  await page.keyboard.press('Delete');
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
  await expect(tree.getByText('Head and shoulders', { exact: true })).toHaveCount(1);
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

/** The share of `spots` that pass: a few cross a line, a label or the grid. */
const shareOf = <T>(spots: readonly T[], is: (spot: T) => boolean) =>
  spots.filter(is).length / spots.length;

/** Evenly spaced from `from` to `to`, its ends left out. */
const between = (from: number, to: number, count = 24) =>
  Array.from({ length: count }, (_, i) => from + ((to - from) * (i + 1)) / (count + 1));

test('paints a pattern’s background at TradingView’s share, and none on an ABCD’s or Three drives’', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, patterns(page));
  const shapes = new Map<PatternTool, Awaited<ReturnType<typeof shapeOf>>>();
  for (const tool of PATTERN_TOOLS) shapes.set(tool, await shapeOf(page, tool));
  const { at, scale } = await pixelsOf(page);
  const pixel = (p: Pt) => at(Math.floor(p.x * scale), Math.floor(p.y * scale));
  const wrong: string[] = [];
  for (const [tool, { fills, path }] of shapes) {
    // Inside each filled area, and between the same legs of those with none: a grid of places.
    const areas =
      fills.length > 0 ? fills.map((step) => step.fill) : [path?.path.slice(0, 3) ?? []];
    const want = fills.length > 0 ? over(COLORS[tool], 38 / 255) : [15, 15, 15];
    for (const [i, area] of areas.entries()) {
      const [a, b, c] = area as [Pt, Pt, Pt];
      const inside = between(0.15, 0.7, 12).flatMap((u) =>
        between(0.1, 0.85 - u, 8).map((v) => ({
          x: a.x + (b.x - a.x) * u + (c.x - a.x) * v,
          y: a.y + (b.y - a.y) * u + (c.y - a.y) * v,
        })),
      );
      const share = shareOf(inside, (spot) => near(pixel(spot), want, 2));
      if (share < 0.7) wrong.push(`${tool} ${i + 1}: ${share} of it in ${want}`);
    }
  }
  expect(wrong).toEqual([]);
});

test('paints dotted lines a dot and two gaps long, a pixel wide on an XABCD and a Cypher', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, patterns(page));
  const lines: { name: string; line: [Pt, Pt]; width: number; color: string }[] = [];
  for (const tool of PATTERN_TOOLS) {
    for (const [i, step] of (await shapeOf(page, tool)).dots.entries()) {
      // Every dot counted from its line's start: none of these runs past its points.
      expect(step.start, tool).toBe(0);
      const name = `${tool} ${i + 1}`;
      lines.push({ name, line: step.dots, width: step.width, color: step.color });
    }
  }
  expect(lines.map(({ width }) => width)).toEqual([
    ...Array.from({ length: 8 }, () => 1),
    ...Array.from({ length: 8 }, () => 2),
  ]);
  const { at, scale } = await pixelsOf(page);
  const wrong: string[] = [];
  for (const { name, line, width, color } of lines) {
    const [a, b] = line;
    const long = Math.hypot(b.x - a.x, b.y - a.y);
    /** How much of the line's color is at a distance along it: 0 the background, 1 all of it. */
    const ink = (along: number) => {
      const x = (a.x + ((b.x - a.x) * along) / long) * scale;
      const y = (a.y + ((b.y - a.y) * along) / long) * scale;
      const spot = at(Math.floor(x), Math.floor(y));
      const full = rgb(color);
      const best = full.indexOf(Math.max(...full));
      return ((spot[best] ?? 0) - 15) / ((full[best] ?? 0) - 15);
    };
    const places = Array.from({ length: Math.floor(long / (3 * width)) }, (_, i) => i * 3 * width);
    /**
     * The middle one of all the dots' ink at so many widths from a dot's start: a label, a leg or
     * another pattern's line lies over some of them.
     */
    const middle = (widths: number) =>
      places.map((from) => ink(from + widths * width)).sort((p, q) => p - q)[places.length >> 1] ??
      0;
    // Near a dot's two ends, and near the gap's: a dot too long, too short or out of place shows.
    const got = [0.3, 0.7, 1.4, 2, 2.6].map(middle);
    const right = got.every((of, i) => (i < 2 ? of > 0.9 : of < 0.3));
    if (!right) wrong.push(`${name}: ${got.map((of) => of.toFixed(2)).join(', ')}`);
  }
  expect(wrong).toEqual([]);
});

test('paints a label as TradingView’s: a rounded box in the border’s color, its text on TradingView’s baseline', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, patterns(page));
  const labels: (Label & { name: string })[] = [];
  for (const tool of PATTERN_TOOLS) {
    for (const label of (await shapeOf(page, tool)).labels) {
      labels.push({ ...label, name: `${tool} ${label.value}` });
    }
  }
  const { at, scale } = await pixelsOf(page);
  const wrong: string[] = [];
  for (const { name, labelBox, color, value } of labels) {
    // The box on whole device px.
    const left = Math.round(labelBox.left * scale) / scale;
    const top = Math.round(labelBox.top * scale) / scale;
    const wide = Math.round((labelBox.right - labelBox.left) * scale) / scale;
    const tall = Math.round((labelBox.bottom - labelBox.top) * scale) / scale;
    const pixel = (x: number, y: number) =>
      at(Math.floor((left + x) * scale), Math.floor((top + y) * scale));
    const own = rgb(color);
    // Its edges, a quarter of a pixel in, and its corners round, 4 px.
    const [w, h] = [wide / 2, tall / 2];
    const edges: [string, number, number][] = [
      ['left', 0.25, h],
      ['right', wide - 0.25, h],
      ['top', w, 0.25],
      ['bottom', w, tall - 0.25],
      ['corner', 1.75, 1.75],
    ];
    for (const [edge, x, y] of edges) {
      if (!near(pixel(x, y), own, 4)) wrong.push(`${name}: its ${edge} is ${pixel(x, y)}`);
    }
    // One corner may touch a line that passes there, as the Triangle's lower line does D's.
    const corners = [0.25, wide - 0.25].flatMap((x) => [0.25, tall - 0.25].map((y) => pixel(x, y)));
    const square = corners.filter((corner) => near(corner, own, 40)).length;
    if (square > 1) wrong.push(`${name}: ${square} of its corners aren't round`);
    // Its letters: white, their foot 14.5 px down the box (the g of "Right" hangs under it),
    // centred across it.
    let [first, last, foot] = [wide, 0, 0];
    for (let y = 0; y < tall; y += 1 / scale) {
      for (let x = 0; x < wide; x += 1 / scale) {
        if (Math.min(...pixel(x + 0.1, y + 0.1)) < 140) continue;
        first = Math.min(first, x);
        last = Math.max(last, x + 1 / scale);
        foot = Math.max(foot, y + 1 / scale);
      }
    }
    if (!value.includes('g') && Math.abs(foot - 14.5) > 0.6)
      wrong.push(`${name}: its foot at ${foot}`);
    if (Math.abs((first + last) / 2 - w) > (value.length > 5 ? 1 : 1.3)) {
      wrong.push(`${name}: its middle at ${(first + last) / 2} of ${wide}`);
    }
  }
  expect(labels).toHaveLength(33);
  expect(wrong).toEqual([]);
});

test('dragging a pattern among sixty of the six keeps every task short', {
  tag: '@speed',
}, async ({ page, market }) => {
  await withDrawings(page, market, async (at) => {
    const many: Drawing[] = [];
    for (let i = 0; i < 60; i++) {
      const [x, y] = [0.02 + (i % 10) * 0.08, 0.05 + Math.floor(i / 10) * 0.13];
      const tool = PATTERN_TOOLS[i % 6] ?? 'xabcd-pattern';
      const small = POINTS[tool].map(([across, up]): [number, number] => {
        const [[left], ...rest] = POINTS[tool] as [[number, number], ...[number, number][]];
        const right = rest.at(-1)?.[0] ?? 1;
        return [x + ((across - left) / (right - left)) * 0.14, y + (up % 0.5) * 0.3];
      });
      many.push(await stored(page, at, `d${i}`, tool, small));
    }
    many.push(await stored(page, at, 'top', 'xabcd-pattern', POINTS['cypher-pattern']));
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
  const before = (await drawingsOf(page)).at(-1)?.points[4]?.price;
  const handle = (await shapeOf(page, 'top')).handles[4];
  if (!handle) throw new Error('No handle');
  const from = { x: origin.x + handle.x, y: origin.y + handle.y };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 40; i++) await page.mouse.move(from.x + i, from.y + i);
  await page.mouse.up();
  await expect.poll(async () => (await drawingsOf(page)).at(-1)?.points[4]?.price).not.toBe(before);
  await settle(page);
  const tasks = await page.evaluate(() => (window as unknown as { tasks: number[] }).tasks);
  test.info().annotations.push({ type: 'long tasks', description: tasks.join(', ') || 'none' });
  // A long task is over 50 ms; none comes near what would make the drag stutter.
  expect(Math.max(0, ...tasks), `long tasks: ${tasks.join(', ')}`).toBeLessThan(100);
});
