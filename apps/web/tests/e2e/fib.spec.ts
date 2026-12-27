import type { Locator, Page } from '@playwright/test';
import {
  type Bar,
  type Drawing,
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
 * The first Fibonacci tools, milestone D7a (docs/SPEC.md §4.43, §5.27): the left toolbar's Gann
 * and Fibonacci tools, ⌥F; the Fib retracement, trend-based fib extension and Fib channel placed,
 * taken by their lines and labels alone, set in their dialog and on their floating toolbar; text
 * typed on their levels; and how they're painted, by the pixel.
 */

const SYMBOL = 'BINANCE:XRPUSDT';

interface Pt {
  x: number;
  y: number;
}

interface LevelText {
  value: string;
  left: number;
  top: number;
  width: number;
  height: number;
}

interface Level {
  index: number;
  price: number | null;
  ends: [Pt, Pt];
  label: LevelText | null;
  text: (LevelText & { placeholder: boolean }) | null;
  gaps: { left: number; top: number; right: number; bottom: number }[];
}

interface FibDebug {
  drawings: Drawing[];
  selection: string[];
  settings: { tool: string | null };
  placing: { tool: string; points: Pt[] } | null;
  typing: string | null;
  typingLevel: number | null;
  cursor: string | null;
  shapes: {
    id: string;
    pane: number;
    handles: Pt[];
    shownHandles: Pt[];
    lines: Pt[][];
    fills: { points: Pt[]; color: string }[];
    levels: Level[] | null;
  }[];
}

type DebugWindow = {
  __tradingNerd?: {
    chart: {
      debugDrawings(): FibDebug;
      selectDrawings(ids: string[]): void;
      setSeriesHidden(hidden: boolean): void;
    } | null;
  };
};

async function debugOf(page: Page): Promise<FibDebug> {
  const state = await page.evaluate(
    () => (window as unknown as DebugWindow).__tradingNerd?.chart?.debugDrawings() ?? null,
  );
  if (!state) throw new Error('The chart is not mounted');
  return state;
}

const drawingsOf = async (page: Page) => (await debugOf(page)).drawings;

/** A drawing's shape on the price pane, in chart px, and the page point of a chart one. */
async function shapeOf(page: Page, id: string) {
  const origin = await paneOrigin(page);
  const shape = (await debugOf(page)).shapes.find((s) => s.id === id && s.pane === 0);
  if (!shape?.levels) throw new Error(`Fib tool ${id} isn't shown`);
  const { levels } = shape;
  const level = (index: number): Level => {
    const found = levels.find((item) => item.index === index);
    if (!found) throw new Error(`Level ${index} of ${id} isn't shown`);
    return found;
  };
  const onPage = (point: Pt): Pt => ({ x: origin.x + point.x, y: origin.y + point.y });
  return { ...shape, levels, level, onPage };
}

/** The page point `share` along a level's line, from its left end. */
async function onLevel(page: Page, id: string, index: number, share = 0.25): Promise<Pt> {
  const { level, onPage } = await shapeOf(page, id);
  const [a, b] = level(index).ends;
  return onPage({ x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share });
}

const middleOf = ({ left, top, width, height }: LevelText): Pt => ({
  x: left + width / 2,
  y: top + height / 2,
});

/** Bars and prices well inside the view, and their page points. */
async function spots(page: Page) {
  const state = await chartState(page);
  const range = state.logicalRange;
  const prices = state.priceRange;
  if (!range || !prices) throw new Error('The chart has no range yet');
  const bar = (share: number) => Math.round(range.from + (range.to - range.from) * share);
  const price = (share: number) => prices.from + (prices.to - prices.from) * share;
  const origin = await paneOrigin(page);
  const at = async (x: number, y: number): Promise<Pt> => {
    const px = await chartCall<number | null>(page, 'barX', bar(x));
    const py = await chartCall<number | null>(page, 'priceToY', price(y));
    if (px === null || py === null) throw new Error(`${x}, ${y} is not on the chart`);
    return { x: origin.x + px, y: origin.y + py };
  };
  return { bar, price, at };
}

type Spots = Awaited<ReturnType<typeof spots>>;

/** A drawing as the gateway would hold it, at bars and prices of the chart's history. */
async function stored(
  page: Page,
  id: string,
  tool: DrawingTool,
  points: [number, number][],
  change: (style: DrawingStyle) => Partial<DrawingStyle> = () => ({}),
): Promise<Drawing> {
  const bars = await chartBars(page);
  const drawing = newDrawing(
    id,
    tool,
    points.map(([bar, price]) => ({ time: (bars[bar] as Bar).time, price })),
  );
  return { ...drawing, style: { ...drawing.style, ...change(drawing.style) } };
}

/** The chart with these drawings on the symbol, as the gateway would serve them. */
async function withDrawings(
  page: Page,
  market: { drawings: Map<string, Drawing[]> },
  make: (at: Spots) => Promise<Drawing[]>,
): Promise<Spots> {
  await openChart(page);
  const at = await spots(page);
  market.drawings.set(SYMBOL, await make(at));
  await page.reload();
  await openChart(page);
  await expect.poll(async () => (await drawingsOf(page)).length).toBeGreaterThan(0);
  return at;
}

/** A retracement across the middle of the view, its 0 over its 1. */
const retracement = (
  page: Page,
  { bar, price }: Spots,
  change?: (style: DrawingStyle) => Partial<DrawingStyle>,
  id = 'f',
) =>
  stored(
    page,
    id,
    'fib-retracement',
    [
      [bar(0.3), price(0.4)],
      [bar(0.6), price(0.8)],
    ],
    change,
  );

const savedOf = (market: { drawings: Map<string, Drawing[]> }, id: string) =>
  (market.drawings.get(SYMBOL) ?? []).find((drawing) => drawing.id === id);

const toolbarOf = (page: Page) => page.getByRole('navigation', { name: 'Drawing tools' });
const floatingOf = (page: Page) => page.getByRole('toolbar', { name: 'Drawing toolbar' });
const typingField = (page: Page) =>
  page.getByRole('textbox', { name: 'Text', exact: true }).and(page.locator('[data-keeps-typing]'));

async function openFibs(page: Page): Promise<Locator> {
  const tab = toolbarOf(page).getByRole('button', {
    name: 'Gann and Fibonacci tools',
    exact: true,
    includeHidden: true,
  });
  await tab.locator('..').hover();
  await tab.click();
  const menu = page.getByRole('menu', { name: 'Gann and Fibonacci tools' });
  await expect(menu).toBeVisible();
  return menu;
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

/** A drawing's settings, opened from its floating toolbar. */
async function openSettings(page: Page, id: string, name: string): Promise<Locator> {
  await select(page, [id]);
  await floatingOf(page).getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog', { name });
  await expect(dialog).toBeVisible();
  return dialog;
}

/** Picks from one of a dialog's drop-downs. */
async function pick(page: Page, dialog: Locator, field: string, option: string): Promise<void> {
  await dialog.getByRole('button', { name: field, exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

test('lists the Fibonacci and Gann tools under a button of their own, after the trend line tools, the retracement with ⌥F', async ({
  page,
}) => {
  await openChart(page);
  const labels = await toolbarOf(page)
    .getByRole('button', { includeHidden: true })
    .evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label')));
  const group = labels.indexOf('Gann and Fibonacci tools');
  expect(labels.indexOf('Trend line tools')).toBeLessThan(group);
  expect(labels.indexOf('Forecasting and measurement tools')).toBeGreaterThan(group);
  const menu = await openFibs(page);
  await page.mouse.move(900, 800);
  await expect(menu.getByRole('heading')).toHaveText(['Fibonacci', 'Gann']);
  const rows = menu.getByRole('menuitemradio');
  const names = await rows.evaluateAll((items) =>
    items.map((item) => item.querySelector('[class*="itemName"]')?.textContent ?? ''),
  );
  expect(names).toEqual([
    'Fib retracement',
    'Trend-based fib extension',
    'Fib channel',
    'Fib time zone',
    'Fib speed resistance fan',
    'Trend-based fib time',
    'Fib circles',
    'Fib spiral',
    'Fib speed resistance arcs',
    'Fib wedge',
    'Pitchfan',
    'Gann box',
    'Gann square fixed',
    'Gann square',
    'Gann fan',
  ]);
  await expect(rows.first()).toContainText(/(⌥ F|Alt \+ F)$/);
  // The user's screenshot of TradingView's menu (24 December 2026, 2×): 293 px wide, a 1 px border
  // and 5 px over its 24 px heading and under its last row, its rows 40 px, a line between its two
  // sections; 673 px tall in all.
  const box = async (locator: Locator) => {
    const found = await locator.boundingBox();
    if (!found) throw new Error('not visible');
    return found;
  };
  const menuBox = await box(menu);
  expect(menuBox.width).toBe(293);
  const heading = await box(menu.getByRole('heading').first());
  const [first, second] = [await box(rows.nth(0)), await box(rows.nth(1))];
  expect([heading.y - menuBox.y, heading.height]).toEqual([6, 24]);
  expect(menuBox.height).toBe(673);
  const [pitchfan, gann] = [await box(rows.nth(10)), await box(menu.getByRole('heading').nth(1))];
  expect([gann.y - pitchfan.y - pitchfan.height, gann.height]).toEqual([13, 24]);
  expect([first.height, second.y - first.y]).toEqual([40, 40]);
  // Its shortcut ends 67 px from the menu's right edge, its star is centred 24 px from it, white
  // while it's a favorite (#F2F2F2 there, not the orange ours was until D7a).
  const key = await box(rows.first().locator('span').nth(2));
  expect(menuBox.x + menuBox.width - key.x - key.width).toBeCloseTo(67, 0);
  await rows.first().hover();
  await menu.getByRole('button', { name: 'Add Fib retracement to favorites' }).click();
  const star = menu.getByRole('button', { name: 'Remove Fib retracement from favorites' });
  await expect(star).toHaveCSS('color', 'rgb(242, 242, 242)');
  const starBox = await box(star);
  expect(menuBox.x + menuBox.width - starBox.x - starBox.width / 2).toBeCloseTo(24, 0);
  // The group's button holds its last choice; ⌥F the retracement.
  await rows.nth(2).click();
  await expect(
    toolbarOf(page).getByRole('button', { name: 'Fib channel', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Alt+KeyF');
  await expect.poll(async () => (await debugOf(page)).settings.tool).toBe('fib-retracement');
  await expect(toolbarOf(page).getByRole('button', { name: /^Fib retracement/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('draws the menu’s icons as TradingView’s menu has them', async ({ page }) => {
  await openChart(page);
  const menu = await openFibs(page);
  await page.mouse.move(900, 800);
  // Each icon's level lines (their middle, on its 28 px grid, looked for at `across`), upright
  // lines (`posts`, looked for at `down`), places on its curves (`curves`) and rings, measured from
  // the user's screenshot, the round tools' four (D7d) and the Gann tools' four (D7e) from the
  // Help Center's images.
  const icons: {
    name: string;
    lines: number[];
    across: number;
    posts?: number[];
    down?: number;
    curves?: [number, number][];
    rings: [number, number][];
  }[] = [
    {
      name: 'Fib retracement',
      lines: [4.5, 10.5, 16.5, 22.5],
      across: 12,
      rings: [
        [24.5, 10.5],
        [3.5, 22.5],
      ],
    },
    {
      name: 'Trend-based fib extension',
      lines: [16.5, 20.5, 24.5],
      across: 15,
      rings: [
        [18.5, 4.5],
        [4.5, 9.5],
        [4.5, 16.5],
      ],
    },
    {
      name: 'Fib channel',
      lines: [],
      across: 0,
      rings: [
        [22.5, 3.5],
        [5.5, 12.5],
        [5.5, 19.5],
      ],
    },
    {
      name: 'Fib time zone',
      lines: [],
      across: 0,
      posts: [5.5, 14.5, 19.5, 24.5],
      down: 23.5,
      rings: [
        [5.5, 10],
        [14.5, 19],
      ],
    },
    {
      name: 'Fib speed resistance fan',
      lines: [10, 23],
      across: 13.5,
      posts: [4.5, 17.5],
      down: 14,
      rings: [
        [4.5, 23],
        [17.5, 10],
      ],
    },
    {
      name: 'Trend-based fib time',
      lines: [23],
      across: 13,
      posts: [16.5, 20.5, 24.5],
      down: 3,
      rings: [
        [4.5, 9],
        [9.5, 23],
        [16.5, 23],
      ],
    },
    {
      name: 'Fib circles',
      lines: [],
      across: 0,
      curves: [
        [14.5, 3.5],
        [14.5, 6.5],
        [14.5, 9.5],
        [25.5, 14.5],
        [3.5, 14.5],
      ],
      rings: [
        [22.5, 6.5],
        [6.5, 22.5],
      ],
    },
    {
      name: 'Fib spiral',
      lines: [],
      across: 0,
      curves: [
        [11.8, 6],
        [20.8, 14.9],
        [13.1, 22.6],
        [6.9, 16.8],
        [22.2, 7.8],
      ],
      rings: [
        [13.5, 16.5],
        [19.5, 10.5],
      ],
    },
    {
      name: 'Fib speed resistance arcs',
      lines: [],
      across: 0,
      curves: [
        [13.5, 14.5],
        [13.5, 22.5],
        [19.9, 15.9],
        [7.1, 15.9],
      ],
      rings: [
        [13.5, 9.5],
        [13.5, 18.5],
      ],
    },
    {
      name: 'Fib wedge',
      lines: [23.5],
      across: 12.9,
      posts: [5.5],
      down: 15.5,
      curves: [
        [9.9, 19.1],
        [12.7, 16.3],
        [15.5, 13.5],
      ],
      rings: [
        [5.5, 5.5],
        [5.5, 23.5],
        [23.5, 23.5],
      ],
    },
    {
      name: 'Pitchfan',
      lines: [],
      across: 0,
      rings: [
        [5.5, 22],
        [7.5, 9],
        [18.5, 20],
      ],
    },
    {
      name: 'Gann box',
      lines: [3.5, 10.5, 17.5, 24.5],
      across: 14,
      posts: [3.5, 10.5, 17.5, 24.5],
      down: 14,
      rings: [
        [3.5, 24.5],
        [24.5, 3.5],
      ],
    },
    {
      name: 'Gann square fixed',
      lines: [3.5, 10.5, 17.5, 24.5],
      across: 21,
      posts: [3.5, 10.5, 17.5, 24.5],
      down: 7,
      curves: [
        [7, 21],
        [14, 14],
        [18.4, 9.7],
        [7, 13.4],
        [14.6, 21.1],
      ],
      rings: [
        [3.5, 24.5],
        [10.5, 17.5],
      ],
    },
    {
      name: 'Gann square',
      lines: [3.5, 10.5, 17.5, 24.5],
      across: 21,
      posts: [3.5, 10.5, 17.5, 24.5],
      down: 7,
      curves: [
        [7, 21],
        [14, 14],
        [18.4, 9.7],
        [7, 13.4],
        [14.6, 21.1],
      ],
      rings: [
        [3.5, 24.5],
        [24.5, 3.5],
      ],
    },
    {
      name: 'Gann fan',
      lines: [],
      across: 0,
      curves: [
        [7.2, 12],
        [10.2, 13],
        [10.5, 17.5],
        [15, 17.9],
        [16, 20.8],
      ],
      rings: [
        [5.5, 22.5],
        [15.5, 12.5],
      ],
    },
  ];
  const wrong: string[] = [];
  const png = PNG.sync.read(await page.screenshot());
  const scale = png.width / (page.viewportSize()?.width ?? png.width);
  for (const { name, lines, across, posts = [], down = 0, curves = [], rings } of icons) {
    // Its row by its whole name, or its name and its shortcut ("Gann square" isn't "… fixed").
    const icon = await menu
      .getByRole('menuitemradio', { name: new RegExp(`^${name}(?! fixed)`) })
      .locator('svg')
      .first()
      .boundingBox();
    if (!icon) throw new Error(`${name} has no icon`);
    expect([icon.width, icon.height]).toEqual([28, 28]);
    const ink = (x: number, y: number) => {
      const row = Math.floor((icon.y + y) * scale);
      const i = (row * png.width + Math.floor((icon.x + x) * scale)) * 4;
      return (png.data[i + 1] ?? 0) > 90;
    };
    for (const y of lines) if (!ink(across, y)) wrong.push(`${name}: no line at ${y}`);
    for (const x of posts) if (!ink(x, down)) wrong.push(`${name}: no upright line at ${x}`);
    for (const [x, y] of curves) if (!ink(x, y)) wrong.push(`${name}: no curve at ${x}, ${y}`);
    for (const [x, y] of rings) {
      if (ink(x, y)) wrong.push(`${name}: the ring at ${x}, ${y} is filled`);
      // Its edge, over and under its middle.
      for (const dy of [-1.9, 1.9]) {
        if (!ink(x, y + dy)) wrong.push(`${name}: no ring round ${x}, ${y}`);
      }
    }
  }
  expect(wrong).toEqual([]);
});

test('places a retracement with two clicks, its levels from the second point to the first', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { bar, price, at } = await spots(page);
  await page.keyboard.press('Alt+KeyF');
  await clickAt(page, await at(0.3, 0.4));
  // The levels follow the pointer to the second click.
  const to = await at(0.6, 0.8);
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await expect.poll(async () => (await debugOf(page)).placing?.tool).toBe('fib-retracement');
  await page.mouse.click(to.x, to.y);
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
  const [drawing] = await drawingsOf(page);
  if (!drawing) throw new Error('Not placed');
  expect(drawing.tool).toBe('fib-retracement');
  const [one, two] = drawing.points;
  if (!one || !two) throw new Error('No points');
  expect(one.price).toBeCloseTo(price(0.4), 1);
  expect(two.price).toBeCloseTo(price(0.8), 1);
  const shape = await shapeOf(page, drawing.id);
  // Eleven levels shown of its 24, each as far from the second point as its coefficient says.
  const coeffs = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618, 2.618, 3.618, 4.236];
  expect(shape.levels.map(({ index }) => drawing.style.levels[index]?.coeff)).toEqual(coeffs);
  const left = await chartCall<number>(page, 'barX', bar(0.3));
  const right = await chartCall<number>(page, 'barX', bar(0.6));
  for (const [i, { price: level, ends, label }] of shape.levels.entries()) {
    const coeff = coeffs[i] ?? 0;
    const want = two.price + coeff * (one.price - two.price);
    expect(level, `level ${coeff}`).toBeCloseTo(want, 8);
    expect(ends.map((end) => end.x)).toEqual([left, right]);
    expect(ends[0].y).toBeCloseTo(await chartCall<number>(page, 'priceToY', want), 6);
    // Its label, as TradingView's: "0.618 (1.3795)", ending 8 px before its line.
    expect(label?.value).toBe(`${coeff} (${want.toFixed(4)})`);
    expect((label?.left ?? 0) + (label?.width ?? 0)).toBeCloseTo(left - 8, 0);
  }
  // Two handles, its points; the trend line from the first to the second; saved.
  expect(shape.handles).toHaveLength(2);
  expect(shape.lines).toHaveLength(1);
  await expect.poll(() => savedOf(market, drawing.id)?.tool).toBe('fib-retracement');
  // Selected, as any drawing just placed: the tool put down.
  const after = await debugOf(page);
  expect(after.selection).toEqual([drawing.id]);
  expect(after.settings.tool).toBeNull();
  // Kept over a reload.
  await page.reload();
  await openChart(page);
  await expect.poll(async () => (await drawingsOf(page))[0]?.id).toBe(drawing.id);
});

test('places an extension and a channel with three clicks each', async ({ page }) => {
  await openChart(page);
  const { at } = await spots(page);
  // The extension: from the third point, by the first two's move.
  await (await openFibs(page)).getByRole('menuitemradio', { name: /extension$/ }).click();
  for (const [x, y] of [
    [0.1, 0.3],
    [0.2, 0.45],
    [0.3, 0.4],
  ] as const) {
    await clickAt(page, await at(x, y));
  }
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
  const [extension] = await drawingsOf(page);
  if (!extension) throw new Error('Not placed');
  expect(extension.tool).toBe('trend-based-fib-extension');
  const [a, b, c] = extension.points.map((point) => point.price) as [number, number, number];
  const grown = await shapeOf(page, extension.id);
  expect(grown.level(0).price).toBeCloseTo(c, 8);
  expect(grown.level(6).price).toBeCloseTo(c + b - a, 8);
  // Its levels across the last two points, its trend line through all three.
  const xs = grown.handles.map((handle) => handle.x);
  expect(grown.level(6).ends.map((end) => end.x)).toEqual([xs[1], xs[2]]);
  expect(grown.lines).toHaveLength(2);
  // The channel: level 0 through the first two points, level 1 through the third.
  await (await openFibs(page)).getByRole('menuitemradio', { name: /^Fib channel/ }).click();
  for (const [x, y] of [
    [0.5, 0.4],
    [0.7, 0.6],
    [0.55, 0.3],
  ] as const) {
    await clickAt(page, await at(x, y));
  }
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(2);
  const channel = (await drawingsOf(page))[1];
  if (!channel) throw new Error('Not placed');
  expect(channel.tool).toBe('fib-channel');
  const sloped = await shapeOf(page, channel.id);
  const [p, q, r] = sloped.handles as [Pt, Pt, Pt];
  const [zero, one, half] = [sloped.level(0), sloped.level(6), sloped.level(3)];
  expect(zero.ends[0].x).toBeCloseTo(p.x, 6);
  expect(zero.ends[1].y).toBeCloseTo(q.y, 6);
  expect(one.ends[0].x).toBeCloseTo(r.x, 6);
  expect(one.ends[0].y).toBeCloseTo(r.y, 6);
  expect(half.ends[0].y).toBeCloseTo((p.y + r.y) / 2, 6);
  // Parallel, and no trend line.
  const slope = ([from, to]: [Pt, Pt]) => (to.y - from.y) / (to.x - from.x);
  expect(slope(one.ends)).toBeCloseTo(slope(zero.ends), 8);
  expect(sloped.lines).toHaveLength(0);
});

test('is taken by its lines and labels, never by a band between them, and moved by them', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async (at) => [await retracement(page, at)]);
  const { level, onPage } = await shapeOf(page, 'f');
  const selection = async () => (await debugOf(page)).selection;
  // Between 0.618 and 0.786: nothing's there to take.
  const [upper, lower] = [level(4), level(5)];
  const band = onPage({
    x: upper.ends[0].x + 60,
    y: (upper.ends[0].y + lower.ends[0].y) / 2,
  });
  await clickAt(page, band);
  expect(await selection()).toEqual([]);
  await clickAt(page, await onLevel(page, 'f', 4));
  await expect.poll(selection).toEqual(['f']);
  // A click on a band lets it go.
  await clickAt(page, band);
  await expect.poll(selection).toEqual([]);
  // A label takes it too.
  const { label } = level(6);
  if (!label) throw new Error('No label');
  await clickAt(page, onPage(middleOf(label)));
  await expect.poll(selection).toEqual(['f']);
  // A drag of a level moves it whole; a handle's drag, its point.
  const before = (await drawingsOf(page))[0]?.points ?? [];
  const from = await onLevel(page, 'f', 4, 0.75);
  await page.mouse.move(from.x, from.y, { steps: 3 });
  await page.mouse.down();
  await page.mouse.move(from.x + 48, from.y + 30, { steps: 5 });
  await page.mouse.up();
  const moved = (await drawingsOf(page))[0]?.points ?? [];
  const by = moved.map((point, i) => point.price - (before[i]?.price ?? 0));
  expect(by[0]).toBeLessThan(0);
  expect(by[1]).toBeCloseTo(by[0] ?? 0, 6);
  const handle = (await shapeOf(page, 'f')).handles[1] as Pt;
  const start = onPage(handle);
  await page.mouse.move(start.x, start.y, { steps: 3 });
  await page.mouse.down();
  await page.mouse.move(start.x, start.y - 40, { steps: 5 });
  await page.mouse.up();
  const stretched = (await drawingsOf(page))[0]?.points ?? [];
  expect(stretched[0]?.price).toBe(moved[0]?.price);
  expect(stretched[1]?.price ?? 0).toBeGreaterThan(moved[1]?.price ?? 0);
  await expect
    .poll(() => savedOf(market, 'f')?.points[1]?.price)
    .toBeCloseTo(stretched[1]?.price ?? 0, 8);
});

test('removes one level with the Eraser and ⌘ held, or with ⌘ and the wheel’s click, each undone (D7b)', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async (at) => [
    await retracement(page, at),
    await stored(page, 'c', 'fib-channel', [
      [at.bar(0.65), at.price(0.3)],
      [at.bar(0.85), at.price(0.35)],
      [at.bar(0.65), at.price(0.6)],
    ]),
  ]);
  const hidden = async (id: string) => {
    const drawing = (await drawingsOf(page)).find((item) => item.id === id);
    const plain = newDrawing(id, drawing?.tool ?? 'fib-retracement', []).style.levels;
    return (drawing?.style.levels ?? []).flatMap((level, row) =>
      level.visible === plain[row]?.visible ? [] : [level.coeff],
    );
  };
  const mod = async (press: () => Promise<void>) => {
    await page.keyboard.down('ControlOrMeta');
    await press();
    await page.keyboard.up('ControlOrMeta');
  };
  const wheelClick = async (point: Pt) => {
    await page.mouse.move(point.x, point.y, { steps: 3 });
    await page.mouse.click(point.x, point.y, { button: 'middle' });
  };
  const undo = () => page.keyboard.press('ControlOrMeta+KeyZ');

  // Without ⌘, the wheel's click takes the whole drawing (its blog, 23 September 2020; §4.52).
  const ids = async () => (await drawingsOf(page)).map((item) => item.id);
  const at618 = await onLevel(page, 'f', 4);
  await wheelClick(at618);
  await expect.poll(ids).toEqual(['c']);
  await undo();
  await expect.poll(ids).toEqual(['f', 'c']);

  // ⌘ and the wheel's click on 0.618, no tool chosen (TradingView's Help Center, 43000543443);
  // between two levels nothing goes.
  const { level, onPage } = await shapeOf(page, 'f');
  const between = (level(4).ends[0].y + level(5).ends[0].y) / 2;
  await mod(() => wheelClick(onPage({ x: level(4).ends[0].x + 60, y: between })));
  expect(await hidden('f')).toEqual([]);
  await mod(() => wheelClick(at618));
  await expect.poll(() => hidden('f')).toEqual([0.618]);
  await expect
    .poll(() => savedOf(market, 'f')?.style.levels.find((item) => item.coeff === 0.618)?.visible)
    .toBe(false);
  // It's no longer drawn, and the drawing is neither selected nor gone.
  expect((await shapeOf(page, 'f')).levels.map((item) => item.index)).not.toContain(4);
  expect((await debugOf(page)).selection).toEqual([]);
  // Its settings show it unticked, and undo brings it back.
  const dialog = await openSettings(page, 'f', 'Fib retracement');
  await expect(dialog.getByRole('checkbox', { name: 'Level 5', exact: true })).not.toBeChecked();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await undo();
  await expect.poll(() => hidden('f')).toEqual([]);

  // The Eraser: with ⌘ held it takes a Fib channel's level, else the whole channel.
  const cursors = toolbarOf(page).getByRole('button', {
    name: 'Cursors',
    exact: true,
    includeHidden: true,
  });
  await cursors.locator('..').hover();
  await cursors.click();
  await page.getByRole('menuitemradio', { name: 'Eraser' }).click();
  const at1 = await onLevel(page, 'c', 6, 0.6);
  await mod(() => clickAt(page, at1));
  await expect.poll(() => hidden('c')).toEqual([1]);
  expect(await ids()).toEqual(['f', 'c']);
  await clickAt(page, await onLevel(page, 'c', 0, 0.6));
  await expect.poll(ids).toEqual(['f']);
  await undo();
  await expect.poll(ids).toEqual(['f', 'c']);
  expect(await hidden('c')).toEqual([1]);
  await undo();
  await expect.poll(() => hidden('c')).toEqual([]);
});

test('sets a retracement in its dialog, row by row as TradingView’s', async ({ page, market }) => {
  await withDrawings(page, market, async (at) => [await retracement(page, at)]);
  const dialog = await openSettings(page, 'f', 'Fib retracement');
  await expect(dialog.getByRole('tab')).toHaveText(['Style', 'Coordinates', 'Visibility']);
  const style = async () => (await drawingsOf(page))[0]?.style as DrawingStyle;
  // Its rows, in TradingView's order (its Help Center's images of 2024 to 2026).
  const rows = await dialog
    .getByRole('tabpanel')
    .evaluate((panel) =>
      [...(panel as HTMLElement).children].map(
        (row) => (row as HTMLElement).innerText.split('\n')[0]?.trim() ?? '',
      ),
    );
  expect(rows).toEqual([
    'Trend line',
    'Levels line',
    'Extend',
    '',
    'Use one color',
    'Background',
    'Reverse',
    'Prices',
    'Levels',
    'Labels',
    'Text',
    'Font size',
    'Fib levels based on log scale',
  ]);
  // Trend line, and its look apart from the levels'.
  await dialog.getByRole('checkbox', { name: 'Trend line' }).uncheck();
  await expect.poll(async () => (await shapeOf(page, 'f')).lines.length).toBe(0);
  await dialog.getByRole('checkbox', { name: 'Trend line' }).check();
  // Levels line: one thickness, one style, for every level.
  await dialog.getByRole('button', { name: 'Levels line thickness: 2px' }).click();
  await dialog.getByRole('button', { name: '4px', exact: true }).click();
  await dialog.getByRole('button', { name: 'Levels line style: Solid' }).click();
  await dialog.getByRole('button', { name: 'Dotted', exact: true }).click();
  const lines = async () => {
    const { levels } = await style();
    return [...new Set(levels.map(({ width, lineStyle }) => `${width} ${lineStyle}`))];
  };
  await expect.poll(lines).toEqual(['4 dotted']);
  expect(await style()).toMatchObject({ width: 2, lineStyle: 'dashed' });
  // Extend: each level to the pane's right edge.
  await pick(page, dialog, 'Extend', 'Extend right');
  await expect.poll(async () => (await style()).extendRight).toBe(true);
  // The levels, two in a row: one off, its field and color greyed; one's coefficient changed.
  const [first, second] = [
    await dialog.getByRole('checkbox', { name: 'Level 1', exact: true }).boundingBox(),
    await dialog.getByRole('checkbox', { name: 'Level 2', exact: true }).boundingBox(),
  ];
  expect(second?.y).toBe(first?.y);
  await expect(dialog.getByRole('checkbox', { name: /^Level \d+$/ })).toHaveCount(24);
  await dialog.getByRole('checkbox', { name: 'Level 2', exact: true }).uncheck();
  await expect(dialog.getByRole('spinbutton', { name: 'Level 2 coefficient' })).toBeDisabled();
  await expect(dialog.getByRole('button', { name: /^Level 2 color/ })).toBeDisabled();
  await expect
    .poll(async () => (await shapeOf(page, 'f')).levels.map((level) => level.index))
    .not.toContain(1);
  await dialog.getByRole('spinbutton', { name: 'Level 5 coefficient' }).fill('0.65');
  await expect
    .poll(async () => (await shapeOf(page, 'f')).level(4).label?.value)
    .toMatch(/^0\.65 \(/);
  // Prices and Levels: what the labels say. With neither, there are none.
  await pick(page, dialog, 'Levels as', 'Percents');
  await expect
    .poll(async () => (await shapeOf(page, 'f')).level(4).label?.value)
    .toMatch(/^65\.00% \(/);
  await dialog.getByRole('checkbox', { name: 'Prices' }).uncheck();
  await expect.poll(async () => (await shapeOf(page, 'f')).level(4).label?.value).toBe('65.00%');
  await dialog.getByRole('checkbox', { name: 'Levels', exact: true }).uncheck();
  await expect.poll(async () => (await shapeOf(page, 'f')).level(4).label).toBeNull();
  await dialog.getByRole('checkbox', { name: 'Prices' }).check();
  await expect
    .poll(async () => (await shapeOf(page, 'f')).level(4).label?.value)
    .toMatch(/^\([\d.]+\)$/);
  await dialog.getByRole('checkbox', { name: 'Levels', exact: true }).check();
  // Labels: over the line's right end.
  await pick(page, dialog, 'Labels horizontal', 'Right');
  await pick(page, dialog, 'Labels vertical', 'Top');
  await pick(page, dialog, 'Font size', '20');
  await expect.poll(async () => (await style()).fib).toMatchObject({ labelH: 'right', size: 20 });
  const { label, ends } = (await shapeOf(page, 'f')).level(4);
  if (!label) throw new Error('No label');
  expect(label.height).toBe(20);
  expect(label.top + label.height).toBeLessThan(ends[0].y);
  // Reverse: 0 at the first point.
  const from = (await drawingsOf(page))[0]?.points[0]?.price ?? 0;
  await dialog.getByRole('checkbox', { name: 'Reverse' }).check();
  await expect.poll(async () => (await shapeOf(page, 'f')).level(0).price).toBeCloseTo(from, 8);
  // Background: every band at once, by its opacity.
  await dialog.getByRole('slider', { name: 'Background opacity' }).fill('50');
  await expect.poll(async () => (await style()).fill.color).toMatch(/80$/);
  await dialog.getByRole('checkbox', { name: 'Background' }).uncheck();
  await expect.poll(async () => (await shapeOf(page, 'f')).fills.length).toBe(0);
  // "Fib levels based on log scale" is greyed on a regular scale, as TradingView's is (its images
  // of 2024 and 2025); on a logarithmic one, log-scale.spec.ts.
  await expect(
    dialog.getByRole('checkbox', { name: 'Fib levels based on log scale' }),
  ).toBeDisabled();
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await expect
    .poll(() => savedOf(market, 'f')?.style.fib)
    .toMatchObject({ reverse: true, percents: true, labelH: 'right', size: 20 });
});

test('gives every line one color, from the dialog or the toolbar’s pencil', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async (at) => [await retracement(page, at)]);
  const dialog = await openSettings(page, 'f', 'Fib retracement');
  const colors = async () => {
    const style = (await drawingsOf(page))[0]?.style as DrawingStyle;
    return [...new Set([style.color, ...style.levels.map((level) => level.color)])];
  };
  // Half red, half green while they differ (its images), then the color given them all.
  await dialog.getByRole('button', { name: 'Use one color: mixed' }).click();
  await dialog.getByRole('button', { name: '#2962FF', exact: true }).click();
  await expect.poll(colors).toEqual(['#2962FF']);
  await expect(dialog.getByRole('button', { name: /^Use one color: #2962FF/ })).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect.poll(async () => (await colors()).length).toBeGreaterThan(5);
  // The pencil: a rainbow, then its color alone.
  const pencil = floatingOf(page).getByRole('button', { name: /^Line color/ });
  await pencil.click();
  await page.getByRole('button', { name: '#F23645', exact: true }).click();
  await expect.poll(colors).toEqual(['#F23645']);
  await page.keyboard.press('Escape');
  // The thickness goes to the trend line and every level.
  await floatingOf(page).getByRole('button', { name: 'Line thickness' }).click();
  await page.getByRole('button', { name: '3px' }).click();
  await expect
    .poll(() => {
      const style = savedOf(market, 'f')?.style;
      return style && [...new Set([style.width, ...style.levels.map((level) => level.width)])];
    })
    .toEqual([3]);
});

test('shows TradingView’s floating toolbar on each, and a channel’s dialog without a trend line, Reverse or Text', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async (at) => [
    await retracement(page, at),
    await stored(page, 'e', 'trend-based-fib-extension', [
      [at.bar(0.45), at.price(0.3)],
      [at.bar(0.5), at.price(0.5)],
      [at.bar(0.55), at.price(0.4)],
    ]),
    await stored(page, 'c', 'fib-channel', [
      [at.bar(0.65), at.price(0.4)],
      [at.bar(0.8), at.price(0.6)],
      [at.bar(0.7), at.price(0.3)],
    ]),
  ]);
  const names = () =>
    floatingOf(page)
      .getByRole('button')
      .evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label')));
  // The retracement and the extension take alerts (D7b), the channel none.
  for (const id of ['f', 'e']) {
    await select(page, [id]);
    await expect(floatingOf(page)).toBeVisible();
    expect(await names(), id).toEqual([
      'Templates',
      'Line color',
      'Line thickness',
      'Settings',
      'Add alert',
      'Lock',
      'Remove',
      'More',
    ]);
  }
  await select(page, ['c']);
  await expect
    .poll(names)
    .toEqual(['Templates', 'Line color', 'Settings', 'Lock', 'Remove', 'More']);
  const dialog = await openSettings(page, 'c', 'Fib channel');
  for (const name of ['Trend line', 'Reverse', 'Text', 'Fib levels based on log scale']) {
    await expect(dialog.getByRole('checkbox', { name, exact: true }), name).toHaveCount(0);
  }
  await expect(dialog.getByRole('button', { name: /^Levels line thickness/ })).toBeVisible();
  await expect(dialog.getByRole('checkbox', { name: 'Prices' })).toBeChecked();
  // Its three points on the Coordinates tab.
  await dialog.getByRole('tab', { name: 'Coordinates' }).click();
  await expect(dialog.getByRole('tabpanel')).toContainText('#3 (price, bar)');
});

test('types a text on a level at its “+ Add text”, on one line of 50 characters, kept and undone in one step', async ({
  page,
  market,
}) => {
  const { at } = await withDrawings(page, market, async (spot) => [await retracement(page, spot)]);
  const away = await at(0.8, 0.95);
  const field = typingField(page);
  const text = async (index: number) => (await shapeOf(page, 'f')).level(index).text;
  // Not selected, a level under the pointer shows nothing to type at.
  const spot = await onLevel(page, 'f', 4, 0.2);
  await page.mouse.move(spot.x, spot.y, { steps: 4 });
  await settle(page);
  expect(await text(4)).toBeNull();
  await page.mouse.click(spot.x, spot.y);
  await expect.poll(async () => (await debugOf(page)).selection).toEqual(['f']);
  // Selected, the level under it does, in its middle, its line left out round it.
  await page.mouse.move(spot.x + 6, spot.y, { steps: 2 });
  await expect.poll(async () => (await text(4))?.value).toBe('+ Add text');
  const hovered = (await shapeOf(page, 'f')).level(4);
  expect(hovered.text?.placeholder).toBe(true);
  expect(hovered.gaps).toHaveLength(1);
  if (!hovered.text) throw new Error('No “+ Add text”');
  expect(middleOf(hovered.text).x).toBeCloseTo((hovered.ends[0].x + hovered.ends[1].x) / 2, 0);
  expect(await text(5)).toBeNull();
  // Clicked, it's typed at: "Add text" until there's a letter.
  const { onPage } = await shapeOf(page, 'f');
  await clickAt(page, onPage(middleOf(hovered.text)));
  await expect(field).toBeFocused();
  await expect(field).toHaveAttribute('placeholder', 'Add text');
  expect((await debugOf(page)).typingLevel).toBe(4);
  await page.keyboard.type('Golden pocket');
  await expect(field).toHaveValue('Golden pocket');
  await expect.poll(async () => (await text(4))?.value).toBe('Golden pocket');
  // The chart's keys keep off it (⌥F types), and a line break pasted is a space.
  await page.keyboard.insertText(', then\nthe target of the whole move, and more');
  await expect(field).toHaveValue('Golden pocket, then the target of the whole move, ');
  expect((await field.inputValue()).length).toBe(50);
  // Full, it takes no more, not even in its middle, where a letter would push the last one out.
  for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowLeft');
  await page.keyboard.type('X');
  await expect(field).toHaveValue('Golden pocket, then the target of the whole move, ');
  // Enter ends it, no new line.
  await page.keyboard.press('Enter');
  await expect(field).toHaveCount(0);
  await expect
    .poll(() => savedOf(market, 'f')?.style.levels[4]?.text)
    .toBe('Golden pocket, then the target of the whole move, ');
  expect(savedOf(market, 'f')?.style.levels[5]?.text).toBe('');
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => savedOf(market, 'f')?.style.levels[4]?.text).toBe('');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect.poll(() => savedOf(market, 'f')?.style.levels[4]?.text).toMatch(/^Golden pocket/);
  // Its text off in the dialog: none shown, none to type at.
  const dialog = await openSettings(page, 'f', 'Fib retracement');
  await dialog.getByRole('checkbox', { name: 'Text', exact: true }).uncheck();
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await page.mouse.move(away.x, away.y);
  await expect.poll(() => text(4)).toBeNull();
});

test('writes a label and a text at the same place as one, as TradingView does', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async (at) => [
    await retracement(page, at, (style) => ({
      fib: { ...style.fib, labelH: 'center', showPrices: false },
      levels: style.levels.map((level, i) => (i === 4 ? { ...level, text: 'Support' } : level)),
    })),
  ]);
  const { label, text, gaps, ends } = (await shapeOf(page, 'f')).level(4);
  if (!label || !text) throw new Error('Not written');
  expect([label.value, text.value]).toEqual(['0.618 · ', 'Support']);
  expect(text.left).toBeCloseTo(label.left + label.width, 6);
  expect(text.top).toBe(label.top);
  // Centred together, the line left out round both.
  const middle = (label.left + text.left + text.width) / 2;
  expect(middle).toBeCloseTo((ends[0].x + ends[1].x) / 2, 6);
  expect(gaps).toHaveLength(1);
});

test('starts the next retracement in the last one’s style, its levels’ texts left behind', async ({
  page,
  market,
}) => {
  const { at } = await withDrawings(page, market, async (spot) => [
    await retracement(page, spot, (style) => ({
      levels: style.levels.map((level, i) => (i === 4 ? { ...level, text: 'Mine' } : level)),
    })),
  ]);
  const dialog = await openSettings(page, 'f', 'Fib retracement');
  await pick(page, dialog, 'Levels as', 'Percents');
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Alt+KeyF');
  await clickAt(page, await at(0.7, 0.3));
  await clickAt(page, await at(0.85, 0.5));
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(2);
  const [first, second] = await drawingsOf(page);
  expect(first?.style.levels[4]?.text).toBe('Mine');
  expect(second?.style.fib.percents).toBe(true);
  expect(second?.style.levels.every((level) => level.text === '')).toBe(true);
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

const near = (a: readonly number[], b: readonly number[], off = 2) =>
  a.every((value, i) => Math.abs(value - (b[i] ?? 0)) <= off);

test('paints each level in its color over bands a fifth as strong, and dashes its trend line 5 and 6 widths', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async (at) => [
    await retracement(page, at, (style) => ({
      fib: { ...style.fib, showPrices: false, showLevels: false },
    })),
    // A flat trend line alone, for its dashes.
    await stored(
      page,
      'flat',
      'fib-retracement',
      [
        [at.bar(0.66), at.price(0.9)],
        [at.bar(0.9), at.price(0.9)],
      ],
      (style) => ({ levels: style.levels.map((level) => ({ ...level, visible: false })) }),
    ),
  ]);
  const { levels } = await shapeOf(page, 'f');
  const [drawing] = await drawingsOf(page);
  const rgb = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
  const colorOf = (index: number) => rgb(drawing?.style.levels[index]?.color ?? '#000000');
  const { at, scale } = await pixelsOf(page);
  const { height } = await chartState(page).then((state) => ({ height: state.paneHeight }));
  const wrong: string[] = [];
  const shown = levels.filter(({ ends }) => ends[0].y > 8 && ends[0].y < height - 8);
  expect(shown.length).toBeGreaterThan(6);
  for (const [i, { index, ends }] of shown.entries()) {
    const [a, b] = ends;
    // Its line, by the share of its width in its color exactly: the trend line crosses it once.
    let own = 0;
    let inked = 0;
    const background = colorOf(index).map((c) => Math.round(c * 0.2 + 15 * 0.8));
    const above = shown[i - 1];
    const bandY = above ? (above.ends[0].y + a.y) / 2 : null;
    let band = 0;
    for (let x = Math.ceil(a.x * scale) + 4; x < b.x * scale - 4; x++) {
      inked++;
      if (near(at(x, Math.floor(a.y * scale)), colorOf(index))) own++;
      // The band over it, back to the level before it, where no grid line is under it.
      if (bandY !== null && near(at(x, Math.floor(bandY * scale)), background)) band++;
    }
    if (own / inked < 0.95) wrong.push(`level ${index}: ${own} of ${inked} px in its color`);
    if (bandY !== null && band < 40) wrong.push(`band over ${index}: ${band} px in its color`);
  }
  expect(wrong).toEqual([]);
  // The dashes: runs of grey and gaps along the flat line, 5 and 6 times its 2 px.
  const flat = (await debugOf(page)).shapes.find((shape) => shape.id === 'flat');
  const [from, to] = flat?.lines[0] ?? [];
  if (!from || !to) throw new Error('No trend line');
  const runs: { grey: boolean; length: number }[] = [];
  for (let x = Math.ceil(from.x * scale); x < to.x * scale; x++) {
    const grey = near(at(x, Math.floor(from.y * scale)), [128, 128, 128], 30);
    const last = runs.at(-1);
    if (last?.grey === grey) last.length++;
    else runs.push({ grey, length: 1 });
  }
  const inner = runs.slice(1, -1);
  expect(inner.length).toBeGreaterThan(8);
  const mean = (grey: boolean) => {
    const of = inner.filter((run) => run.grey === grey).map((run) => run.length);
    return of.reduce((sum, length) => sum + length, 0) / of.length;
  };
  expect(Math.abs(mean(true) - 10 * scale)).toBeLessThan(1.5);
  expect(Math.abs(mean(false) - 12 * scale)).toBeLessThan(1.5);
});

test('lays the field typed in over the text the chart draws', async ({ page, market }) => {
  await withDrawings(page, market, async (at) => [
    await retracement(page, at, (style) => ({
      fill: { ...style.fill, on: false },
      lineVisible: false,
      levels: style.levels.map((level, i) => (i === 4 ? { ...level, text: 'Entry 7' } : level)),
    })),
  ]);
  const { level, onPage } = await shapeOf(page, 'f');
  const { text } = level(4);
  if (!text) throw new Error('No text');
  await select(page, ['f']);
  await clickAt(page, onPage(middleOf(text)));
  const field = typingField(page);
  await expect(field).toBeFocused();
  const corner = onPage({ x: text.left - 3, y: text.top - 3 });
  const clip = { ...corner, width: text.width + 6, height: text.height + 6 };
  await page.mouse.move(2, 2);
  await settle(page);
  const typed = PNG.sync.read(await page.screenshot({ clip }));
  await page.keyboard.press('Escape');
  await expect(field).toHaveCount(0);
  await settle(page);
  const drawn = PNG.sync.read(await page.screenshot({ clip }));
  // Their greatest difference laid one on the other, and the least moved by a pixel any way.
  const apart = (dx: number, dy: number) => {
    let sum = 0;
    for (let y = 2; y < drawn.height - 2; y++) {
      for (let x = 2; x < drawn.width - 2; x++) {
        const i = (y * drawn.width + x) * 4;
        const j = ((y + dy) * drawn.width + x + dx) * 4;
        for (let c = 0; c < 3; c++) {
          sum += Math.abs((drawn.data[i + c] ?? 0) - (typed.data[j + c] ?? 0));
        }
      }
    }
    return sum;
  };
  const still = apart(0, 0);
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const) {
    expect(still, `${dx}, ${dy}`).toBeLessThan(apart(dx, dy));
  }
});

test('dragging a retracement among sixty, and typing on one, keeps every task short', {
  tag: '@speed',
}, async ({ page, market }) => {
  const { at } = await withDrawings(page, market, async ({ bar, price }) => {
    const many: Drawing[] = [];
    const tools = ['fib-retracement', 'trend-based-fib-extension', 'fib-channel'] as const;
    for (let i = 0; i < 60; i++) {
      const [x, y] = [0.1 + (i % 10) * 0.07, 0.1 + Math.floor(i / 10) * 0.1];
      const points: [number, number][] = [
        [bar(x), price(y)],
        [bar(x + 0.06), price(y + 0.08)],
        [bar(x + 0.1), price(y + 0.04)],
      ];
      const tool = tools[i % 3] ?? 'fib-retracement';
      many.push(
        await stored(
          page,
          `d${i}`,
          tool,
          tool === 'fib-retracement' ? points.slice(0, 2) : points,
          (style) => ({
            levels: style.levels.map((level) =>
              tool === 'fib-channel' ? level : { ...level, text: 'Zone' },
            ),
          }),
        ),
      );
    }
    many.push(
      await stored(page, 'top', 'fib-retracement', [
        [bar(0.3), price(0.75)],
        [bar(0.6), price(0.95)],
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
  const before = (await drawingsOf(page)).at(-1)?.points[0]?.price;
  const from = await onLevel(page, 'top', 2);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 30; i++) await page.mouse.move(from.x + i, from.y + i);
  await page.mouse.up();
  await expect.poll(async () => (await drawingsOf(page)).at(-1)?.points[0]?.price).not.toBe(before);
  // Then a text typed on it.
  const spot = await onLevel(page, 'top', 2);
  await page.mouse.move(spot.x, spot.y, { steps: 3 });
  const { level, onPage } = await shapeOf(page, 'top');
  const { text } = level(2);
  if (!text) throw new Error('No “+ Add text”');
  await clickAt(page, onPage(middleOf(text)));
  await expect(typingField(page)).toBeFocused();
  await page.keyboard.type('Typed among sixty of them, a key at a time', { delay: 20 });
  await page.keyboard.press('Enter');
  await expect
    .poll(() => savedOf(market, 'top')?.style.levels[2]?.text)
    .toBe('Typed among sixty of them, a key at a time');
  const rest = await at(0.95, 0.95);
  await page.mouse.move(rest.x, rest.y);
  await settle(page);
  const tasks = await page.evaluate(() => (window as unknown as { tasks: number[] }).tasks);
  test.info().annotations.push({ type: 'long tasks', description: tasks.join(', ') || 'none' });
  // A long task is over 50 ms; none comes near what would make the drag or the typing stutter.
  expect(Math.max(0, ...tasks), `long tasks: ${tasks.join(', ')}`).toBeLessThan(100);
});
