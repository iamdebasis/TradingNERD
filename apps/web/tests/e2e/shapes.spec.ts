import type { Locator, Page } from '@playwright/test';
import { type Bar, type Drawing, type DrawingTool, newDrawing } from '@tradingnerd/core';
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
 * The geometric shapes, milestone D4a (docs/SPEC.md §5.27): the left toolbar's Geometric shapes
 * group and its Shapes section; each shape drawn with its clicks (a curve's bend worked out from
 * its two), edited by its handles, set in its own dialog, kept across a reload; a line under a
 * filled shape taken before it; a shape's background on the floating toolbar.
 */

const SYMBOL = 'BINANCE:XRPUSDT';

interface Pt {
  x: number;
  y: number;
}

interface DrawingsDebug {
  drawings: Drawing[];
  selection: string[];
  settings: { tool: string | null };
  shapes: {
    id: string;
    pane: number;
    handles: Pt[];
    looks: { line: Pt[]; color: string }[];
    fills: { points: Pt[]; color: string }[];
    paths: { points: Pt[]; closed: boolean }[];
  }[];
}

type DebugWindow = {
  __tradingNerd?: {
    chart: { debugDrawings(): DrawingsDebug; selectDrawings(ids: string[]): void } | null;
  };
};

async function drawingsState(page: Page): Promise<DrawingsDebug> {
  const state = await page.evaluate(
    () => (window as unknown as DebugWindow).__tradingNerd?.chart?.debugDrawings() ?? null,
  );
  if (!state) throw new Error('The chart is not mounted');
  return state;
}

const drawingsOf = async (page: Page) => (await drawingsState(page)).drawings;

/** A drawing's shape on the price pane, in page px. */
async function shapeOf(page: Page, id: string) {
  const origin = await paneOrigin(page);
  const shape = (await drawingsState(page)).shapes.find((s) => s.id === id && s.pane === 0);
  if (!shape) throw new Error(`Drawing ${id} isn't shown`);
  const move = (p: Pt) => ({ x: origin.x + p.x, y: origin.y + p.y });
  return {
    handles: shape.handles.map(move),
    looks: shape.looks,
    fills: shape.fills.map((fill) => fill.points.map(move)),
    paths: shape.paths.map((path) => path.points.map(move)),
  };
}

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

const toolbarOf = (page: Page) => page.getByRole('navigation', { name: 'Drawing tools' });

async function openShapes(page: Page): Promise<Locator> {
  const tab = toolbarOf(page).getByRole('button', {
    name: 'Geometric shapes',
    exact: true,
    includeHidden: true,
  });
  await tab.locator('..').hover();
  await tab.click();
  const menu = page.getByRole('menu', { name: 'Geometric shapes' });
  await expect(menu).toBeVisible();
  return menu;
}

async function chooseShape(page: Page, name: string): Promise<void> {
  const menu = await openShapes(page);
  await menu.getByRole('menuitemradio', { name: new RegExp(`^${name}`) }).click();
}

async function clickThrough(page: Page, points: Pt[], shift = false): Promise<void> {
  for (const [i, point] of points.entries()) {
    await page.mouse.move(point.x, point.y, { steps: 4 });
    const last = i === points.length - 1;
    if (shift && last) await page.keyboard.down('Shift');
    await page.mouse.click(point.x, point.y);
    if (shift && last) await page.keyboard.up('Shift');
  }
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

/** The chart with these drawings on the symbol, as the gateway would serve them. */
async function withDrawings(
  page: Page,
  market: { drawings: Map<string, Drawing[]> },
  make: (at: Awaited<ReturnType<typeof spots>>) => Promise<Drawing[]>,
) {
  await openChart(page);
  const at = await spots(page);
  market.drawings.set(SYMBOL, await make(at));
  await page.reload();
  await openChart(page);
  await expect.poll(async () => (await drawingsOf(page)).length).toBeGreaterThan(0);
  return at;
}

test('lists the Shapes section under Geometric shapes, after the Brushes, the Rectangle with ⌥⇧R', async ({
  page,
}) => {
  await openChart(page);
  // After the trend line tools on the left toolbar.
  const labels = await toolbarOf(page)
    .getByRole('button', { includeHidden: true })
    .evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label')));
  const lines = labels.indexOf('Trend line tools');
  expect(labels.indexOf('Geometric shapes')).toBeGreaterThan(lines);
  const menu = await openShapes(page);
  // 240 px wide, as TradingView's 2026 image measures (docs/SPEC.md §7.8).
  expect((await menu.boundingBox())?.width).toBe(240);
  // The Brushes first (D4b; brushes.spec.ts), the Arrows (D4c; arrows.spec.ts), then the Shapes,
  // the Path and Polyline among them.
  await expect(menu.getByRole('heading')).toHaveText(['Brushes', 'Arrows', 'Shapes']);
  const rows = menu.getByRole('menuitemradio');
  await expect(rows).toHaveCount(16);
  const names = await rows.evaluateAll((items) =>
    items.map((item) => item.querySelector('[class*="itemName"]')?.textContent ?? ''),
  );
  expect(names.slice(6)).toEqual([
    'Rectangle',
    'Rotated rectangle',
    'Path',
    'Circle',
    'Ellipse',
    'Polyline',
    'Triangle',
    'Arc',
    'Curve',
    'Double curve',
  ]);
  await expect(menu.getByRole('menuitemradio', { name: /^Rectangle/ })).toContainText(
    /(⌥ ⇧ R|Alt \+ Shift \+ R)$/,
  );
  // The group's button holds its last choice.
  await menu.getByRole('menuitemradio', { name: /^Circle/ }).click();
  await expect(
    toolbarOf(page).getByRole('button', { name: 'Circle', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Alt+Shift+KeyR');
  await expect.poll(async () => (await drawingsState(page)).settings.tool).toBe('rectangle');
});

test('draws each shape with its clicks, a curve’s bend points worked out from its ends', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { bar, price } = await spots(page);
  const plan: [string, DrawingTool, [number, number][]][] = [
    [
      'Rectangle',
      'rectangle',
      [
        [0.2, 0.3],
        [0.35, 0.6],
      ],
    ],
    [
      'Rotated rectangle',
      'rotated-rectangle',
      [
        [0.4, 0.3],
        [0.55, 0.5],
        [0.5, 0.3],
      ],
    ],
    [
      'Circle',
      'circle',
      [
        [0.65, 0.4],
        [0.7, 0.4],
      ],
    ],
    [
      'Ellipse',
      'ellipse',
      [
        [0.2, 0.75],
        [0.35, 0.8],
        [0.3, 0.7],
      ],
    ],
    [
      'Triangle',
      'triangle',
      [
        [0.4, 0.7],
        [0.45, 0.85],
        [0.5, 0.7],
      ],
    ],
    [
      'Arc',
      'arc',
      [
        [0.55, 0.8],
        [0.7, 0.8],
        [0.62, 0.7],
      ],
    ],
    [
      'Curve',
      'curve',
      [
        [0.75, 0.2],
        [0.85, 0.4],
      ],
    ],
    [
      'Double curve',
      'double-curve',
      [
        [0.75, 0.6],
        [0.85, 0.8],
      ],
    ],
  ];
  for (const [name, , points] of plan) {
    await chooseShape(page, name);
    const at: Pt[] = [];
    for (const [x, y] of points) at.push(await pointOf(page, bar(x), price(y)));
    await clickThrough(page, at);
  }
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(8);
  const drawn = await drawingsOf(page);
  expect(drawn.map((d) => [d.tool, d.points.length])).toEqual([
    ['rectangle', 2],
    ['rotated-rectangle', 3],
    ['circle', 2],
    ['ellipse', 3],
    ['triangle', 3],
    ['arc', 3],
    ['curve', 3],
    ['double-curve', 4],
  ]);
  // Each at the bars and prices clicked, but a curve's bend points.
  const bars = await chartBars(page);
  for (const [i, [, , points]] of plan.entries()) {
    const kept = drawn[i]?.points ?? [];
    for (const [j, [x, y]] of points.entries()) {
      expect(kept[j]?.time).toBe((bars[bar(x)] as Bar).time);
      expect(kept[j]?.price).toBeCloseTo(price(y), 6);
    }
  }
  // Saved, and back after a reload.
  await expect.poll(() => market.drawings.get(SYMBOL)?.length).toBe(8);
  await page.reload();
  await openChart(page);
  await expect
    .poll(async () => (await drawingsOf(page)).map((d) => d.tool))
    .toEqual(drawn.map((d) => d.tool));
});

test('finishes an ellipse at its second click with Shift held: a circle', async ({ page }) => {
  await openChart(page);
  const { bar, price } = await spots(page);
  await chooseShape(page, 'Ellipse');
  await clickThrough(
    page,
    [await pointOf(page, bar(0.3), price(0.5)), await pointOf(page, bar(0.5), price(0.5))],
    true,
  );
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
  const [ellipse] = await drawingsOf(page);
  const shape = await shapeOf(page, ellipse?.id ?? '');
  // Its four handles as far from its middle as each other.
  const [a, b, c, d] = shape.handles as [Pt, Pt, Pt, Pt];
  const centre = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const far = (p: Pt) => Math.hypot(p.x - centre.x, p.y - centre.y);
  expect(Math.abs(far(c) - far(a))).toBeLessThan(1.5);
  expect(Math.abs(far(d) - far(a))).toBeLessThan(1.5);
});

test('edits a rectangle: eight handles, a corner dragged, extended right, its middle line', async ({
  page,
  market,
}) => {
  const { bar, price } = await withDrawings(page, market, async (at) => [
    await stored(page, 'box', 'rectangle', [
      [at.bar(0.3), at.price(0.6)],
      [at.bar(0.5), at.price(0.3)],
    ]),
  ]);
  await page.evaluate(() =>
    (window as unknown as DebugWindow).__tradingNerd?.chart?.selectDrawings(['box']),
  );
  let shape = await shapeOf(page, 'box');
  expect(shape.handles).toHaveLength(8);
  // Its second corner dragged out.
  const corner = shape.handles[2] as Pt;
  const to = await pointOf(page, bar(0.6), price(0.2));
  await page.mouse.move(corner.x, corner.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
  const bars = await chartBars(page);
  await expect
    .poll(async () => (await drawingsOf(page))[0]?.points[1]?.time)
    .toBe((bars[bar(0.6)] as Bar).time);
  // Its settings: Extend right, the middle line on.
  shape = await shapeOf(page, 'box');
  const edge = shape.handles[5] as Pt;
  await page.mouse.dblclick(edge.x, edge.y - 10 > 0 ? edge.y : edge.y);
  const dialog = page.getByRole('dialog', { name: /Rectangle/ });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('tab')).toHaveText(['Style', 'Text', 'Coordinates', 'Visibility']);
  await dialog.getByRole('button', { name: 'Extend' }).click();
  await page.getByRole('option', { name: 'Extend right', exact: true }).click();
  await dialog.getByRole('checkbox', { name: 'Middle line' }).check();
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await expect.poll(async () => (await drawingsOf(page))[0]?.style.extendRight).toBe(true);
  shape = await shapeOf(page, 'box');
  expect(shape.looks).toHaveLength(1);
  const pane = await page.getByRole('main', { name: 'Chart' }).boundingBox();
  const right = Math.max(...(shape.fills[0] ?? []).map((p) => p.x));
  expect(right).toBeGreaterThan((pane?.x ?? 0) + 300);
});

test('shows each shape’s own settings, as TradingView’s dialogs', async ({ page, market }) => {
  await withDrawings(page, market, async (at) => [
    await stored(page, 'rot', 'rotated-rectangle', [
      [at.bar(0.2), at.price(0.3)],
      [at.bar(0.3), at.price(0.4)],
      [at.bar(0.25), at.price(0.2)],
    ]),
    await stored(page, 'ell', 'ellipse', [
      [at.bar(0.4), at.price(0.5)],
      [at.bar(0.5), at.price(0.5)],
      [at.bar(0.45), at.price(0.4)],
    ]),
    await stored(page, 'arc', 'arc', [
      [at.bar(0.55), at.price(0.7)],
      [at.bar(0.65), at.price(0.7)],
      [at.bar(0.6), at.price(0.5)],
    ]),
    await stored(page, 'crv', 'curve', [
      [at.bar(0.7), at.price(0.3)],
      [at.bar(0.85), at.price(0.6)],
      [at.bar(0.8), at.price(0.3)],
    ]),
  ]);
  // A curve's ends are buttons beside its Line's swatch (D4c), named for screen readers.
  const expected: Record<string, [RegExp, string[], string[]]> = {
    rot: [/Rotated rectangle/, ['Style', 'Visibility'], ['Border', 'Background']],
    ell: [/Ellipse/, ['Style', 'Text', 'Visibility'], ['Border', 'Background']],
    arc: [/Arc/, ['Style', 'Visibility'], ['Border', 'Background']],
    crv: [/Curve/, ['Style', 'Coordinates', 'Visibility'], ['Line', 'Extend', 'Background']],
  };
  for (const [id, [title, tabs, rows]] of Object.entries(expected)) {
    const shape = await shapeOf(page, id);
    const on = shape.paths[0]?.[Math.floor((shape.paths[0]?.length ?? 2) / 3)] as Pt;
    await page.mouse.dblclick(on.x, on.y);
    const dialog = page.getByRole('dialog', { name: title });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('tab')).toHaveText(tabs);
    for (const row of rows)
      await expect(dialog.getByText(row, { exact: true }).first()).toBeVisible();
    await expect(dialog.getByRole('button', { name: /^(Left|Right) end:/ })).toHaveCount(
      id === 'crv' ? 2 : 0,
    );
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
  }
});

test('offers no line style for a circle, ellipse, triangle, arc or brush, as TradingView, and keeps a rectangle’s', async ({
  page,
  market,
}) => {
  // TradingView's Help Center gives those lines a color and a thickness alone (read 6 December
  // 2026), and the Charting Library's properties no style; a rectangle's border has one (its
  // blog, 5 February 2025; docs/SPEC.md §11 item 292). A circle an older version saved dashed
  // is read solid.
  await withDrawings(page, market, async (at) => {
    const circle = await stored(page, 'cir', 'circle', [
      [at.bar(0.15), at.price(0.5)],
      [at.bar(0.2), at.price(0.5)],
    ]);
    circle.style.lineStyle = 'dashed';
    return [
      circle,
      await stored(page, 'ell', 'ellipse', [
        [at.bar(0.3), at.price(0.5)],
        [at.bar(0.4), at.price(0.5)],
        [at.bar(0.35), at.price(0.4)],
      ]),
      await stored(page, 'tri', 'triangle', [
        [at.bar(0.45), at.price(0.3)],
        [at.bar(0.55), at.price(0.3)],
        [at.bar(0.5), at.price(0.5)],
      ]),
      await stored(page, 'arc', 'arc', [
        [at.bar(0.6), at.price(0.7)],
        [at.bar(0.7), at.price(0.7)],
        [at.bar(0.65), at.price(0.55)],
      ]),
      await stored(page, 'bru', 'brush', [
        [at.bar(0.6), at.price(0.2)],
        [at.bar(0.65), at.price(0.3)],
        [at.bar(0.7), at.price(0.2)],
      ]),
      await stored(page, 'box', 'rectangle', [
        [at.bar(0.8), at.price(0.8)],
        [at.bar(0.9), at.price(0.6)],
      ]),
    ];
  });
  expect((await drawingsOf(page)).find((drawing) => drawing.id === 'cir')?.style.lineStyle).toBe(
    'solid',
  );
  const expected: Record<string, [RegExp, string, boolean]> = {
    cir: [/Circle/, 'Border', false],
    ell: [/Ellipse/, 'Border', false],
    tri: [/Triangle/, 'Border', false],
    arc: [/Arc/, 'Border', false],
    bru: [/Brush/, 'Line', false],
    box: [/Rectangle/, 'Border', true],
  };
  for (const [id, [title, row, styled]] of Object.entries(expected)) {
    const shape = await shapeOf(page, id);
    const on = shape.paths[0]?.[Math.floor((shape.paths[0]?.length ?? 2) / 3)] as Pt;
    await page.mouse.dblclick(on.x, on.y);
    const dialog = page.getByRole('dialog', { name: title });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: new RegExp(`^${row}:`) }).click();
    const editor = dialog.getByRole('group', { name: row });
    await expect(editor.getByRole('group', { name: 'Thickness' }), id).toHaveCount(1);
    await expect(editor.getByRole('group', { name: 'Line style' }), id).toHaveCount(styled ? 1 : 0);
    await page.keyboard.press('Escape');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
  }
  // A rectangle and a circle together: the toolbar's style goes to the rectangle alone.
  await page.evaluate(() =>
    (window as unknown as DebugWindow).__tradingNerd?.chart?.selectDrawings(['box', 'cir']),
  );
  const floating = page.getByRole('toolbar', { name: 'Drawing toolbar' });
  await floating.getByRole('button', { name: 'Line style' }).click();
  await page
    .getByRole('group', { name: 'Line style' })
    .getByRole('button', { name: 'Dotted' })
    .click();
  await expect
    .poll(async () =>
      Object.fromEntries(
        (await drawingsOf(page))
          .filter((drawing) => drawing.id === 'box' || drawing.id === 'cir')
          .map((drawing) => [drawing.id, drawing.style.lineStyle]),
      ),
    )
    .toEqual({ box: 'dotted', cir: 'solid' });
});

test('takes a line under a filled rectangle before the rectangle, the rectangle elsewhere in it', async ({
  page,
  market,
}) => {
  const { bar, price } = await withDrawings(page, market, async (at) => [
    await stored(page, 'line', 'trend-line', [
      [at.bar(0.3), at.price(0.5)],
      [at.bar(0.6), at.price(0.5)],
    ]),
    await stored(page, 'box', 'rectangle', [
      [at.bar(0.2), at.price(0.7)],
      [at.bar(0.7), at.price(0.3)],
    ]),
  ]);
  const onLine = await pointOf(page, bar(0.45), price(0.5));
  await page.mouse.click(onLine.x, onLine.y);
  await expect.poll(async () => (await drawingsState(page)).selection).toEqual(['line']);
  const inside = await pointOf(page, bar(0.45), price(0.62));
  await page.mouse.click(inside.x, inside.y);
  await expect.poll(async () => (await drawingsState(page)).selection).toEqual(['box']);
  // Its background has a button of its own on the floating toolbar.
  await expect(page.getByRole('button', { name: 'Background color' })).toBeVisible();
});

test('writes a circle’s text in its middle whatever its alignment, and wraps a rectangle’s inside it', async ({
  page,
  market,
}) => {
  // Each text in a color nothing else on the chart has, so its pixels can be found.
  await withDrawings(page, market, async (at) => {
    const circle = await stored(page, 'circle', 'circle', [
      [at.bar(0.3), at.price(0.5)],
      [at.bar(0.36), at.price(0.5)],
    ]);
    circle.style.fill.on = false;
    circle.style.text = {
      ...circle.style.text,
      value: 'MID',
      color: '#00FF00',
      alignH: 'left',
      alignV: 'top',
    };
    const box = await stored(page, 'box', 'rectangle', [
      [at.bar(0.6), at.price(0.75)],
      [at.bar(0.66), at.price(0.35)],
    ]);
    box.style.fill.on = false;
    box.style.text = {
      ...box.style.text,
      value: 'one two three four five six seven',
      color: '#FF00FF',
      alignH: 'center',
      alignV: 'middle',
    };
    return [circle, box];
  });
  await page.mouse.move(2, 2);
  await settle(page);
  const chart = await page.getByRole('main', { name: 'Chart' }).boundingBox();
  if (!chart) throw new Error('no chart');
  const png = PNG.sync.read(await page.screenshot({ clip: chart }));
  const scale = png.width / chart.width;
  /** The page box and middle of the pixels of one color. */
  const pixelsOf = (match: (r: number, g: number, b: number) => boolean) => {
    let [left, top, right, bottom, sx, sy, n] = [Infinity, Infinity, -Infinity, -Infinity, 0, 0, 0];
    for (let y = 0; y < png.height; y++) {
      for (let x = 0; x < png.width; x++) {
        const i = (y * png.width + x) * 4;
        if (!match(png.data[i] ?? 0, png.data[i + 1] ?? 0, png.data[i + 2] ?? 0)) continue;
        [left, top, right, bottom] = [
          Math.min(left, x),
          Math.min(top, y),
          Math.max(right, x),
          Math.max(bottom, y),
        ];
        [sx, sy, n] = [sx + x, sy + y, n + 1];
      }
    }
    expect(n).toBeGreaterThan(20);
    const toPage = (v: number, o: number) => o + (v + 0.5) / scale;
    return {
      left: toPage(left, chart.x),
      right: toPage(right, chart.x),
      top: toPage(top, chart.y),
      bottom: toPage(bottom, chart.y),
      x: toPage(sx / n, chart.x),
      y: toPage(sy / n, chart.y),
    };
  };
  // The circle's text in its middle, though set to the top left (TradingView's circle has no
  // alignment).
  const centre = (await shapeOf(page, 'circle')).handles[0] as Pt;
  const mid = pixelsOf((r, g, b) => g > 180 && r < 90 && b < 90);
  expect(Math.abs(mid.x - centre.x)).toBeLessThan(3);
  expect(Math.abs(mid.y - centre.y)).toBeLessThan(3);
  // The rectangle's, in the middle, wrapped to its width: several rows, inside its sides.
  const corners = (await shapeOf(page, 'box')).handles.slice(0, 4);
  const sides = corners.map((corner) => corner.x);
  const text = pixelsOf((r, g, b) => r > 200 && b > 200 && g < 100);
  expect(text.left).toBeGreaterThan(Math.min(...sides));
  expect(text.right).toBeLessThan(Math.max(...sides));
  expect(text.bottom - text.top).toBeGreaterThan(2 * 14);
});

test('puts a curve’s and a double curve’s handles on them, with no guide lines (D4b)', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async (at) => {
    const curve = await stored(page, 'curve', 'curve', [
      [at.bar(0.3), at.price(0.6)],
      [at.bar(0.7), at.price(0.6)],
      [at.bar(0.5), at.price(0.2)],
    ]);
    curve.style.color = '#00FFFF';
    const double = await stored(page, 'double', 'double-curve', [
      [at.bar(0.75), at.price(0.5)],
      [at.bar(0.95), at.price(0.5)],
      [at.bar(0.8), at.price(0.3)],
      [at.bar(0.9), at.price(0.7)],
    ]);
    return [curve, double];
  });
  await page.mouse.move(2, 2);
  await settle(page);
  // Each handle on its curve, as TradingView's are (the user's screenshots, 30 November 2026).
  for (const id of ['curve', 'double']) {
    const { handles, paths } = await shapeOf(page, id);
    const line = paths[0] ?? [];
    for (const handle of handles) {
      const off = Math.min(...line.map((p) => Math.hypot(p.x - handle.x, p.y - handle.y)));
      expect(off, `${id}'s handle at ${handle.x}, ${handle.y}`).toBeLessThan(0.5);
    }
  }
  const [start, , bend] = (await shapeOf(page, 'curve')).handles as [Pt, Pt, Pt];
  // Round the middle of the line from its start to its bend point, where D4a drew a guide, away
  // from the curve and its handles.
  const middle = { x: (start.x + bend.x) / 2, y: (start.y + bend.y) / 2 };
  const curveLine = (await shapeOf(page, 'curve')).paths[0] ?? [];
  const clear = Math.min(...curveLine.map((p) => Math.hypot(p.x - middle.x, p.y - middle.y)));
  expect(clear).toBeGreaterThan(14);
  const clip = { x: middle.x - 8, y: middle.y - 8, width: 16, height: 16 };
  const unselected = await page.screenshot({ clip });
  await page.evaluate(() =>
    (window as unknown as DebugWindow).__tradingNerd?.chart?.selectDrawings(['curve']),
  );
  await settle(page);
  const toolbar = await page.getByRole('toolbar', { name: 'Drawing toolbar' }).boundingBox();
  if (!toolbar) throw new Error('no floating toolbar');
  const apart =
    toolbar.x > clip.x + clip.width ||
    toolbar.x + toolbar.width < clip.x ||
    toolbar.y > clip.y + clip.height ||
    toolbar.y + toolbar.height < clip.y;
  expect(apart, 'the floating toolbar is clear of the place').toBe(true);
  // Selected, nothing is drawn there.
  const selected = await page.screenshot({ clip });
  expect(selected.equals(unselected)).toBe(true);
});

test('gives every shape its buttons on the floating toolbar in TradingView’s order (SPEC §11, item 290)', async ({
  page,
  market,
}) => {
  // Every shape's thickness in px (the user's word of 30 November 2026, D4b); in TradingView's
  // order, a Line style only where its line has one: a rectangle's (its Help Center image of 7
  // November 2025) and a rotated rectangle's (its Help Center), not a circle's, ellipse's,
  // triangle's, arc's or brush's (their Help Center articles, its GIFs of November 2024, the
  // Charting Library's properties); the curves' (the user's screenshots, 30 November 2026).
  const tools: DrawingTool[] = [
    'rectangle',
    'rotated-rectangle',
    'circle',
    'ellipse',
    'triangle',
    'arc',
    'curve',
    'double-curve',
    'path',
    'polyline',
    'brush',
    'highlighter',
  ];
  await withDrawings(page, market, async (at) =>
    Promise.all(
      tools.map((tool, i) => {
        const x = 0.1 + (i % 6) * 0.14;
        const y = i < 6 ? 0.25 : 0.65;
        const three: [number, number][] = [
          [at.bar(x), at.price(y)],
          [at.bar(x + 0.08), at.price(y + 0.1)],
          [at.bar(x + 0.04), at.price(y - 0.1)],
        ];
        const points =
          tool === 'rectangle' || tool === 'circle'
            ? three.slice(0, 2)
            : tool === 'double-curve'
              ? [...three, [at.bar(x + 0.06), at.price(y)] as [number, number]]
              : three;
        return stored(page, tool, tool, points);
      }),
    ),
  );
  // Then Settings, the rectangle's Add alert (its Help Center image of 7 November 2025; D6b), Lock,
  // Remove and More: of the shapes, only the rectangle takes an alert.
  const rest = (tool: DrawingTool) => [
    'Settings',
    ...(tool === 'rectangle' ? ['Add alert'] : []),
    'Lock',
    'Remove',
    'More',
  ];
  const filled = ['Templates', 'Line color', 'Background color', 'Line thickness'];
  const styled = ['Templates', 'Line color', 'Line thickness', 'Line style'];
  const want: Record<string, string[]> = {
    rectangle: [...filled, 'Line style'],
    'rotated-rectangle': [...filled, 'Line style'],
    // No T while there's no text (TradingView's GIFs of a circle and an ellipse just drawn).
    circle: filled,
    ellipse: filled,
    triangle: filled,
    arc: filled,
    curve: styled,
    'double-curve': styled,
    path: styled,
    polyline: [...filled, 'Line style'],
    brush: ['Templates', 'Line color', 'Line thickness'],
    highlighter: ['Templates', 'Line color'],
  };
  for (const tool of tools) {
    await page.evaluate(
      (id) => (window as unknown as DebugWindow).__tradingNerd?.chart?.selectDrawings([id]),
      tool,
    );
    const bar = page.getByRole('toolbar', { name: 'Drawing toolbar' });
    await expect(bar).toBeVisible();
    await expect
      .poll(() =>
        bar
          .getByRole('button')
          .evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label'))),
      )
      .toEqual([...(want[tool] ?? []), ...rest(tool)]);
    // Its thickness in pixels.
    if (tool !== 'highlighter') {
      await expect(bar.getByRole('button', { name: 'Line thickness' })).toHaveText('2px');
    }
  }
});

test('lays the floating toolbar out as TradingView’s: 38 px apart, no separators, “— 2px” (SPEC §7.8)', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async (at) => [
    await stored(page, 'box', 'rectangle', [
      [at.bar(0.3), at.price(0.7)],
      [at.bar(0.5), at.price(0.5)],
    ]),
  ]);
  await page.evaluate(() =>
    (window as unknown as DebugWindow).__tradingNerd?.chart?.selectDrawings(['box']),
  );
  const bar = page.getByRole('toolbar', { name: 'Drawing toolbar' });
  await expect(bar).toBeVisible();
  // TradingView's, measured at 2× (its GIFs of November 2024, the user's screenshots of 30
  // November 2026): 38 px tall; the first button 26 px in, after the grip; 34 px buttons, 4 px
  // apart, with nothing between them.
  const layout = await bar.evaluate((element) => {
    const box = element.getBoundingClientRect();
    return {
      height: box.height,
      children: Array.from(element.children).map((child) => {
        const rect = child.getBoundingClientRect();
        return {
          tag: child.tagName,
          label: child.getAttribute('aria-label') ?? child.getAttribute('title'),
          left: rect.left - box.left,
          width: rect.width,
        };
      }),
    };
  });
  expect(layout.height).toBe(38);
  const [grip, ...buttons] = layout.children;
  expect(grip?.label).toBe('Drag');
  expect(buttons.map((button) => button.tag)).toEqual(buttons.map(() => 'BUTTON'));
  expect(buttons[0]?.left).toBe(26);
  for (let i = 1; i < buttons.length; i++) {
    const before = buttons[i - 1];
    const after = buttons[i];
    if (!before || !after) throw new Error('A button is missing');
    expect(after.left - before.left - before.width, `${before.label} to ${after.label}`).toBe(4);
  }
  for (const button of buttons) {
    if (button.label !== 'Line thickness') expect(button.width, button.label ?? '').toBe(34);
  }
  // "— 2px": 8 px in, an 18 px line as thick as the rectangle's, 8 px on, "2px" in 14 px.
  const thickness = bar.getByRole('button', { name: 'Line thickness' });
  await expect(thickness).toHaveText('2px');
  const glyph = () =>
    thickness.evaluate((button) => {
      const line = button.querySelector('span');
      if (!line) throw new Error('No line on the thickness button');
      const outer = button.getBoundingClientRect();
      const inner = line.getBoundingClientRect();
      return {
        inset: inner.left - outer.left,
        width: inner.width,
        height: inner.height,
        middle: inner.top + inner.height / 2 - (outer.top + outer.height / 2),
        font: getComputedStyle(button).fontSize,
        buttonWidth: outer.width,
      };
    });
  const two = await glyph();
  expect(two).toMatchObject({ inset: 8, width: 18, height: 2, middle: 0, font: '14px' });
  // 65.5 px wide whatever the font, as TradingView's (its text in a 23.5 px box, the user's
  // screenshots of 30 November 2026), so the buttons after it start on whole device pixels.
  expect(two.buttonWidth).toBe(65.5);
  for (const width of [1, 3, 4]) {
    await thickness.click();
    await page
      .getByRole('group', { name: 'Thickness' })
      .getByRole('button', { name: `${width}px` })
      .click();
    await expect(thickness).toHaveText(`${width}px`);
    expect((await glyph()).height, `${width}px`).toBe(width);
    expect((await glyph()).buttonWidth, `${width}px`).toBe(65.5);
  }
  await expect.poll(() => market.drawings.get(SYMBOL)?.[0]?.style.width).toBe(4);
});

test('cuts a rectangle’s middle line round the text written on it', async ({ page, market }) => {
  await withDrawings(page, market, async (at) => {
    const box = await stored(page, 'box', 'rectangle', [
      [at.bar(0.3), at.price(0.7)],
      [at.bar(0.6), at.price(0.4)],
    ]);
    box.style.fill.on = false;
    box.style.middleLine = { visible: true, color: '#00FFFF', width: 1, lineStyle: 'solid' };
    box.style.text = {
      ...box.style.text,
      value: 'GAP',
      color: '#FF00FF',
      alignH: 'center',
      alignV: 'middle',
    };
    return [box];
  });
  await page.mouse.move(2, 2);
  await settle(page);
  const chart = await page.getByRole('main', { name: 'Chart' }).boundingBox();
  if (!chart) throw new Error('no chart');
  const png = PNG.sync.read(await page.screenshot({ clip: chart }));
  const at = (x: number, y: number) => {
    const i = (y * png.width + x) * 4;
    return [png.data[i] ?? 0, png.data[i + 1] ?? 0, png.data[i + 2] ?? 0] as const;
  };
  const cyan = ([r, g, b]: readonly [number, number, number]) => r < 90 && g > 180 && b > 180;
  const magenta = ([r, g, b]: readonly [number, number, number]) => r > 200 && b > 200 && g < 100;
  // The text's columns and the middle line's rows, in device px.
  let [left, right] = [Infinity, -Infinity];
  const rows = new Set<number>();
  for (let y = 0; y < png.height; y++) {
    for (let x = 0; x < png.width; x++) {
      const pixel = at(x, y);
      if (magenta(pixel)) [left, right] = [Math.min(left, x), Math.max(right, x)];
      if (cyan(pixel)) rows.add(y);
    }
  }
  expect(right).toBeGreaterThan(left);
  expect(rows.size).toBeGreaterThan(0);
  // The line runs on either side of the text, and not across it.
  const cyanIn = (from: number, to: number) => {
    let n = 0;
    for (const y of rows) for (let x = from; x <= to; x++) if (cyan(at(x, y))) n++;
    return n;
  };
  expect(cyanIn(left - 40, left - 10)).toBeGreaterThan(0);
  expect(cyanIn(right + 10, right + 40)).toBeGreaterThan(0);
  expect(cyanIn(left, right)).toBe(0);
});

test('dragging a circle among a hundred drawings, forty of them filled shapes, keeps every task short', {
  tag: '@speed',
}, async ({ page, market }) => {
  // Sixty trend lines, twenty rectangles, ten circles and ten ellipses, all over one another.
  await withDrawings(page, market, async (at) => {
    const many: Drawing[] = [];
    for (let i = 0; i < 100; i++) {
      const shift = i / 400;
      const kind: DrawingTool =
        i % 5 === 1
          ? 'rectangle'
          : i % 10 === 3
            ? 'circle'
            : i % 10 === 8
              ? 'ellipse'
              : 'trend-line';
      const points: [number, number][] =
        kind === 'rectangle' || kind === 'trend-line'
          ? [
              [at.bar(0.25), at.price(0.3 + shift)],
              [at.bar(0.65), at.price(0.7 - shift)],
            ]
          : kind === 'circle'
            ? [
                [at.bar(0.45), at.price(0.5)],
                [at.bar(0.55 + shift), at.price(0.5)],
              ]
            : [
                [at.bar(0.3), at.price(0.5 + shift)],
                [at.bar(0.6), at.price(0.5 - shift)],
                [at.bar(0.45), at.price(0.65)],
              ];
      many.push(await stored(page, `d${i}`, kind, points));
    }
    return many;
  });
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(100);
  await page.evaluate(() => {
    const tasks: number[] = [];
    (window as unknown as { tasks: number[] }).tasks = tasks;
    new PerformanceObserver((entries) => {
      for (const entry of entries.getEntries()) tasks.push(entry.duration);
    }).observe({ type: 'longtask' });
  });
  // A circle half way up the pile, by its centre: those under it and over it stand still.
  await page.evaluate(() =>
    (window as unknown as DebugWindow).__tradingNerd?.chart?.selectDrawings(['d43']),
  );
  const before = (await drawingsOf(page)).find((d) => d.id === 'd43')?.points[0]?.price;
  const centre = (await shapeOf(page, 'd43')).handles[0] as Pt;
  await page.mouse.move(centre.x, centre.y);
  await page.mouse.down();
  for (let i = 1; i <= 30; i++) await page.mouse.move(centre.x + i, centre.y + i);
  await page.mouse.up();
  const tasks = await page.evaluate(() => (window as unknown as { tasks: number[] }).tasks);
  // A long task is over 50 ms; none comes near what would make the drag stutter.
  expect(Math.max(0, ...tasks), `long tasks: ${tasks.join(', ')}`).toBeLessThan(100);
  // It moved.
  await expect
    .poll(async () => (await drawingsOf(page)).find((d) => d.id === 'd43')?.points[0]?.price)
    .not.toBe(before);
});
