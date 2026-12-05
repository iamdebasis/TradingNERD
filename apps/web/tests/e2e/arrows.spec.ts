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
 * The Arrows and the line tools' settings as TradingView's, milestone D4c (docs/SPEC.md §5.27):
 * the Geometric shapes menu's Arrows section; the Arrow, a trend line with an arrow at its end;
 * the Arrow marker, from its tail to its tip, its text at its tail; the Arrow marks, one click at
 * their tip; the line tools' Style tab (ends beside the swatch, Extend and Stats as drop-downs)
 * and Text tab (one row for the text's look, one "Text alignment" row, "Top" above the line); a
 * selected drawing's axis marks in TradingView's blue; the middle point a ring while selected; a
 * horizontal line's text on it; and many arrows on the chart while one is drawn.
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
    points: (Pt | null)[];
    handles: Pt[];
    lines: Pt[][];
    arrows: Pt[][];
    bodies: { points: Pt[]; edge: number }[];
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
    points: shape.points.map((p) => (p ? move(p) : null)),
    handles: shape.handles.map(move),
    arrows: shape.arrows.map((arrow) => arrow.map(move)),
    bodies: shape.bodies.map((body) => ({ points: body.points.map(move), edge: body.edge })),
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
  const at = async (x: number, y: number): Promise<Pt> => {
    const px = await chartCall<number | null>(page, 'barX', bar(x));
    const py = await chartCall<number | null>(page, 'priceToY', price(y));
    if (px === null || py === null) throw new Error(`${x}, ${y} is not on the chart`);
    return { x: origin.x + px, y: origin.y + py };
  };
  return { bar, price, at };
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

async function choose(page: Page, name: string): Promise<void> {
  const menu = await openShapes(page);
  // "Arrow" alone, not the Arrow marker or the Arrow marks.
  const pattern = name === 'Arrow' ? /^Arrow(?! mark)/ : new RegExp(`^${name}`);
  await menu.getByRole('menuitemradio', { name: pattern }).click();
}

async function clickAt(page: Page, point: Pt): Promise<void> {
  await page.mouse.move(point.x, point.y, { steps: 4 });
  await page.mouse.click(point.x, point.y);
}

/** A drawing as the gateway would hold it, at bars and prices of the chart's history. */
async function stored(
  page: Page,
  id: string,
  tool: DrawingTool,
  points: [number, number][],
  style: Partial<Drawing['style']> = {},
): Promise<Drawing> {
  const bars = await chartBars(page);
  const drawing = newDrawing(
    id,
    tool,
    points.map(([bar, price]) => ({ time: (bars[bar] as Bar).time, price })),
  );
  return { ...drawing, style: { ...drawing.style, ...style } };
}

/** The chart as it shows now, to read its pixels (page px). */
async function snapshot(page: Page) {
  await page.mouse.move(2, 2);
  await settle(page);
  const chart = await page.getByRole('main', { name: 'Chart' }).boundingBox();
  if (!chart) throw new Error('no chart');
  const png = PNG.sync.read(await page.screenshot({ clip: chart }));
  // The tests run at 2x (playwright.config.ts): two device px to a page px.
  return (x: number, y: number): [number, number, number] => {
    const i = (Math.round((y - chart.y) * 2) * png.width + Math.round((x - chart.x) * 2)) * 4;
    return [png.data[i] ?? 0, png.data[i + 1] ?? 0, png.data[i + 2] ?? 0];
  };
}

const near = (seen: [number, number, number], want: [number, number, number], within = 12) =>
  seen.every((value, i) => Math.abs(value - (want[i] as number)) <= within);

const BLUE: [number, number, number] = [41, 98, 255];

test('lists the Arrows between the Brushes and the Shapes, as TradingView’s menu', async ({
  page,
}) => {
  await openChart(page);
  const menu = await openShapes(page);
  await expect(menu.getByRole('heading')).toHaveText(['Brushes', 'Arrows', 'Shapes']);
  const names = await menu
    .getByRole('menuitemradio')
    .evaluateAll((items) =>
      items.map((item) => item.querySelector('[class*="itemName"]')?.textContent ?? ''),
    );
  expect(names.slice(0, 6)).toEqual([
    'Brush',
    'Highlighter',
    'Arrow marker',
    'Arrow',
    'Arrow mark up',
    'Arrow mark down',
  ]);
  // Each with its icon; the one chosen becomes the group's button.
  await expect(
    menu
      .getByRole('menuitemradio', { name: /^Arrow mark up/ })
      .locator('svg')
      .first(),
  ).toBeVisible();
  await menu.getByRole('menuitemradio', { name: /^Arrow mark up/ }).click();
  await expect(
    toolbarOf(page).getByRole('button', { name: 'Arrow mark up', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
});

test('draws an Arrow as a trend line with an arrow at its end, its settings the trend line’s', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { at } = await spots(page);
  await choose(page, 'Arrow');
  const from = await at(0.3, 0.3);
  const to = await at(0.6, 0.6);
  await clickAt(page, from);
  await clickAt(page, to);
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
  const [arrow] = await drawingsOf(page);
  expect(arrow?.tool).toBe('arrow');
  expect(arrow?.style).toMatchObject({
    color: '#2962FF',
    width: 2,
    leftEnd: 'normal',
    rightEnd: 'arrow',
  });
  const shape = await shapeOf(page, arrow?.id as string);
  expect(shape.arrows).toHaveLength(1);
  expect(shape.arrows[0]?.[0]?.x).toBeCloseTo(to.x, 0);
  await expect.poll(() => market.drawings.get(SYMBOL)?.[0]?.tool).toBe('arrow');

  // The trend line's dialog, TradingView's rows.
  await page.mouse.dblclick((from.x + to.x) / 2, (from.y + to.y) / 2);
  const dialog = page.getByRole('dialog', { name: 'Arrow' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('tab')).toHaveText(['Style', 'Text', 'Coordinates', 'Visibility']);
  const panel = dialog.getByRole('tabpanel');
  await expect(panel.getByRole('button', { name: /^Line:/ })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Left end: Normal' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Right end: Arrow' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Extend', exact: true })).toHaveText(
    "Don't extend",
  );
  for (const row of ['Middle point', 'Price labels', 'Info', 'Stats position']) {
    await expect(panel.getByText(row, { exact: true })).toBeVisible();
  }
  await expect(panel.getByRole('button', { name: 'Stats', exact: true })).toHaveText('None');
  await expect(panel.getByLabel('Always show stats')).not.toBeChecked();
  // Extended, its arrow stays at its point.
  await panel.getByRole('button', { name: 'Extend', exact: true }).click();
  await page.getByRole('option', { name: 'Extend both', exact: true }).click();
  await expect.poll(async () => (await drawingsOf(page))[0]?.style.extendRight).toBe(true);
  const extended = await shapeOf(page, arrow?.id as string);
  expect(extended.arrows).toHaveLength(1);
  expect(extended.arrows[0]?.[0]?.x).toBeCloseTo(to.x, 0);
  // The coordinates, as TradingView names them.
  await dialog.getByRole('tab', { name: 'Coordinates' }).click();
  await expect(panel.getByText('#1 (price, bar)', { exact: true })).toBeVisible();
  await expect(panel.getByText('#2 (price, bar)', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Ok' }).click();
});

test('draws an Arrow marker from its tail to its tip, filled, its text at its tail', async ({
  page,
}) => {
  await openChart(page);
  const { at } = await spots(page);
  await choose(page, 'Arrow marker');
  const tail = await at(0.3, 0.4);
  const tip = await at(0.6, 0.45);
  await clickAt(page, tail);
  await clickAt(page, tip);
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
  const [marker] = await drawingsOf(page);
  expect(marker?.tool).toBe('arrow-marker');
  expect(marker?.style.color).toBe('#1E53E5');
  expect(marker?.style.text).toMatchObject({ color: '#1E53E5', size: 16, bold: true });
  const shape = await shapeOf(page, marker?.id as string);
  expect(shape.handles).toHaveLength(2);
  expect(shape.handles[0]?.x).toBeCloseTo(tail.x, 0);
  expect(shape.handles[1]?.x).toBeCloseTo(tip.x, 0);
  expect(shape.bodies).toHaveLength(1);
  // Filled in its color inside its body, 60% of the way along it.
  await page.keyboard.press('Escape');
  const quarter = { x: tail.x + (tip.x - tail.x) * 0.6, y: tail.y + (tip.y - tail.y) * 0.6 };
  const pixel = await snapshot(page);
  expect(near(pixel(quarter.x, quarter.y), [30, 83, 229]), `${pixel(quarter.x, quarter.y)}`).toBe(
    true,
  );

  // Its settings: a color, its text without alignment, its two points.
  await page.mouse.dblclick(quarter.x, quarter.y);
  const dialog = page.getByRole('dialog', { name: 'Arrow marker' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('tab')).toHaveText(['Style', 'Text', 'Coordinates', 'Visibility']);
  const panel = dialog.getByRole('tabpanel');
  await expect(panel.getByRole('button', { name: /^Background:/ })).toBeVisible();
  await dialog.getByRole('tab', { name: 'Text' }).click();
  await expect(panel.getByRole('button', { name: 'Bold' })).toHaveAttribute('aria-pressed', 'true');
  await expect(panel.getByRole('button', { name: 'Font size' })).toHaveText('16');
  await expect(panel.getByText('Text alignment')).toHaveCount(0);
  await panel.getByLabel('Text', { exact: true }).fill('Up?');
  await dialog.getByRole('tab', { name: 'Coordinates' }).click();
  await expect(panel.getByText('#1 (price, bar)', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await expect.poll(async () => (await drawingsOf(page))[0]?.style.text.value).toBe('Up?');
  // Pointing right: its text left of its tail, about level with it (TradingView's image).
  await page.keyboard.press('Escape');
  const after = await snapshot(page);
  const textBlue = (x: number, y: number) => near(after(x, y), [30, 83, 229], 60);
  let left = 0;
  let right = 0;
  for (let dx = 12; dx <= 60; dx += 1) {
    for (let dy = -8; dy <= 8; dy += 1) {
      if (textBlue(tail.x - dx, tail.y + dy)) left++;
      if (textBlue(tail.x - 60 + dx, tail.y + 40 + dy)) right++;
    }
  }
  expect(left, 'text pixels left of the tail').toBeGreaterThan(20);
  expect(right, 'text pixels under the tail').toBe(0);
});

test('places Arrow marks with one click at their tip, up in green, down in red', async ({
  page,
}) => {
  await openChart(page);
  const { at } = await spots(page);
  await choose(page, 'Arrow mark up');
  const up = await at(0.3, 0.3);
  await clickAt(page, up);
  await choose(page, 'Arrow mark down');
  const down = await at(0.6, 0.7);
  await clickAt(page, down);
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(2);
  const [upMark, downMark] = await drawingsOf(page);
  expect([upMark?.tool, upMark?.points.length, upMark?.style.color]).toEqual([
    'arrow-mark-up',
    1,
    '#089981',
  ]);
  expect([downMark?.tool, downMark?.style.color]).toEqual(['arrow-mark-down', '#CC2F3C']);
  // The down mark, just placed, is selected: its one handle at its tip.
  const downShape = await shapeOf(page, downMark?.id as string);
  expect(downShape.handles).toHaveLength(1);
  expect(downShape.handles[0]?.y).toBeCloseTo(down.y, 0);
  await page.keyboard.press('Escape');
  const pixel = await snapshot(page);
  // Their shafts: under an up mark's tip, over a down mark's.
  expect(near(pixel(up.x, up.y + 17), [8, 153, 129]), `${pixel(up.x, up.y + 17)}`).toBe(true);
  expect(near(pixel(down.x, down.y - 17), [204, 47, 60]), `${pixel(down.x, down.y - 17)}`).toBe(
    true,
  );
  // Beside the shaft is the chart.
  expect(near(pixel(up.x + 8, up.y + 17), [8, 153, 129])).toBe(false);

  // Their settings: "Arrow", a color; text without alignment.
  await page.mouse.dblclick(up.x, up.y + 17);
  const dialog = page.getByRole('dialog', { name: 'Arrow mark up' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('tab')).toHaveText(['Style', 'Text', 'Coordinates', 'Visibility']);
  const panel = dialog.getByRole('tabpanel');
  await expect(panel.getByText('Arrow', { exact: true })).toBeVisible();
  await expect(panel.getByRole('button', { name: /^Arrow:/ })).toBeVisible();
  await dialog.getByRole('tab', { name: 'Text' }).click();
  await expect(panel.getByText('Text alignment')).toHaveCount(0);
  await panel.getByLabel('Text', { exact: true }).fill('Buy');
  await dialog.getByRole('tab', { name: 'Coordinates' }).click();
  await expect(panel.getByText('#1 (price, bar)', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Ok' }).click();
  // Its text centred under it, in its green.
  await page.keyboard.press('Escape');
  const after = await snapshot(page);
  let under = 0;
  for (let dy = 26; dy <= 44; dy++) {
    for (let dx = -14; dx <= 14; dx++)
      if (near(after(up.x + dx, up.y + dy), [8, 153, 129], 60)) under++;
  }
  expect(under, 'text pixels under the up mark').toBeGreaterThan(10);
});

/** Selects drawings as a click would, through the chart's own hook for the tests. */
async function select(page: Page, ids: string[]): Promise<void> {
  await page.evaluate(
    (chosen) => (window as unknown as DebugWindow).__tradingNerd?.chart?.selectDrawings(chosen),
    ids,
  );
}

test('sets a line’s ends beside its swatch, its stats in one drop-down, its text as TradingView names it', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { bar, price } = await spots(page);
  market.drawings.set(SYMBOL, [
    await stored(page, 't', 'trend-line', [
      [bar(0.3), price(0.3)],
      [bar(0.6), price(0.6)],
    ]),
  ]);
  await page.reload();
  await openChart(page);
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
  const [a, b] = (await shapeOf(page, 't')).handles as [Pt, Pt];
  await page.mouse.dblclick((a.x + b.x) / 2, (a.y + b.y) / 2);
  const dialog = page.getByRole('dialog', { name: 'Trendline' });
  await expect(dialog).toBeVisible();
  const panel = dialog.getByRole('tabpanel');
  // Its right end: a button showing it, the two ends a line can have under it.
  await panel.getByRole('button', { name: 'Right end: Normal' }).click();
  const ends = panel.getByRole('group', { name: 'Right end' });
  await expect(ends.getByRole('button')).toHaveText(['', '']);
  await ends.getByRole('button', { name: 'Arrow' }).click();
  await expect.poll(async () => (await drawingsOf(page))[0]?.style.rightEnd).toBe('arrow');
  await expect(panel.getByRole('button', { name: 'Right end: Arrow' })).toBeVisible();
  // The stats: one drop-down of checkboxes, its first chosen and ", ..." when closed.
  const stats = panel.getByRole('button', { name: 'Stats', exact: true });
  await expect(stats).toHaveText('None');
  await stats.click();
  const list = page.getByRole('group', { name: 'Stats' });
  await expect(list.getByRole('checkbox')).toHaveCount(7);
  await list.getByLabel('Price range').check();
  await list.getByLabel('Angle').check();
  // It stays open while they're ticked; Escape closes it and leaves the dialog.
  await expect(list).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(list).toBeHidden();
  await expect(dialog).toBeVisible();
  await expect(stats).toHaveText('Price range, ...');
  expect((await drawingsOf(page))[0]?.style.stats).toMatchObject({
    priceRange: true,
    angle: true,
    percentChange: false,
  });
  // Its text: color, size, Bold and Italic on one row; "Top" above the line, as TradingView's.
  await dialog.getByRole('tab', { name: 'Text' }).click();
  const bold = panel.getByRole('button', { name: 'Bold' });
  await expect(bold).toHaveAttribute('aria-pressed', 'false');
  await bold.click();
  await expect.poll(async () => (await drawingsOf(page))[0]?.style.text.bold).toBe(true);
  const vertical = panel.getByRole('button', { name: 'Vertical alignment' });
  // A new line's text sits above it (stored 'bottom': its text's bottom on the line).
  await expect(vertical).toHaveText('Top');
  await vertical.click();
  await expect(page.getByRole('option')).toHaveText(['Top', 'Middle', 'Bottom']);
  await page.getByRole('option', { name: 'Bottom', exact: true }).click();
  await expect.poll(async () => (await drawingsOf(page))[0]?.style.text.alignV).toBe('top');
  await expect(panel.getByRole('button', { name: 'Horizontal alignment' })).toHaveText('Center');
  // Cancel puts it all back.
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  const [back] = await drawingsOf(page);
  expect([back?.style.rightEnd, back?.style.stats.angle, back?.style.text.alignV]).toEqual([
    'normal',
    false,
    'bottom',
  ]);
});

test('marks a selected drawing on the axes in TradingView’s blue, its own labels in its color', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { bar, price } = await spots(page);
  market.drawings.set(SYMBOL, [
    await stored(
      page,
      'c',
      'trend-line',
      [
        [bar(0.3), price(0.3)],
        [bar(0.6), price(0.6)],
      ],
      { color: '#00BCD4' },
    ),
    await stored(
      page,
      'p',
      'trend-line',
      [
        [bar(0.35), price(0.8)],
        [bar(0.65), price(0.9)],
      ],
      { color: '#00BCD4', showPriceLabels: true },
    ),
  ]);
  await page.reload();
  await openChart(page);
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(2);
  const state = await chartState(page);
  const origin = await paneOrigin(page);
  const axisX = origin.x + state.paneWidth + 4;
  await select(page, ['c']);
  const [c1, c2] = (await shapeOf(page, 'c')).points as [Pt, Pt];
  let pixel = await snapshot(page);
  // Its labels blue, though it's cyan.
  expect(near(pixel(axisX, c1.y), BLUE), `${pixel(axisX, c1.y)}`).toBe(true);
  expect(near(pixel(axisX, c2.y), BLUE), `${pixel(axisX, c2.y)}`).toBe(true);
  // The band between them the same blue at 25% over the axis.
  const background = pixel(axisX, origin.y + 6);
  const middle = (c1.y + c2.y) / 2;
  const band = background.map((v, i) => Math.round(v * 0.75 + (BLUE[i] as number) * 0.25)) as [
    number,
    number,
    number,
  ];
  expect(near(pixel(axisX, middle), band, 8), `${pixel(axisX, middle)} vs ${band}`).toBe(true);
  // A drawing with its own Price labels keeps them in its color, selected too.
  await select(page, ['p']);
  const [p1] = (await shapeOf(page, 'p')).points as [Pt];
  pixel = await snapshot(page);
  expect(near(pixel(axisX, p1.y), [0, 188, 212]), `${pixel(axisX, p1.y)}`).toBe(true);
});

test('shows a line’s middle point as a ring while it’s selected, and not otherwise', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { bar, price } = await spots(page);
  market.drawings.set(SYMBOL, [
    await stored(
      page,
      'm',
      'trend-line',
      [
        [bar(0.3), price(0.3)],
        [bar(0.6), price(0.3)],
      ],
      { showMiddlePoint: true },
    ),
  ]);
  await page.reload();
  await openChart(page);
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
  const [a, b] = (await shapeOf(page, 'm')).points as [Pt, Pt];
  const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  let pixel = await snapshot(page);
  // Unselected: the line runs through its middle.
  expect(near(pixel(middle.x, middle.y), BLUE, 30), `${pixel(middle.x, middle.y)}`).toBe(true);
  await select(page, ['m']);
  pixel = await snapshot(page);
  // Selected: a ring in its color round the chart's background, 11.5 px across.
  const inside = pixel(middle.x, middle.y);
  const away = pixel(middle.x, middle.y - 30);
  expect(near(inside, away, 20), `inside ${inside}, the chart ${away}`).toBe(true);
  expect(near(pixel(middle.x, middle.y - 5), BLUE, 60), `${pixel(middle.x, middle.y - 5)}`).toBe(
    true,
  );
});

test('starts a horizontal line’s text on the line, centred, as TradingView’s', async ({ page }) => {
  await openChart(page);
  const { at } = await spots(page);
  const tab = toolbarOf(page).getByRole('button', {
    name: 'Trend line tools',
    exact: true,
    includeHidden: true,
  });
  await tab.locator('..').hover();
  await tab.click();
  await page
    .getByRole('menu', { name: 'Trend line tools' })
    .getByRole('menuitemradio', { name: /^Horizontal line/ })
    .click();
  await clickAt(page, await at(0.5, 0.5));
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
  expect((await drawingsOf(page))[0]?.style.text).toMatchObject({
    alignV: 'middle',
    alignH: 'center',
    size: 12,
  });
});

test('drawing a marker over a hundred markers and a hundred marks keeps every task short', {
  tag: '@speed',
}, async ({ page, market }) => {
  await openChart(page);
  const { bar, price, at } = await spots(page);
  const many: Drawing[] = [];
  for (let i = 0; i < 100; i++) {
    many.push(
      await stored(page, `k${i}`, 'arrow-marker', [
        [bar(0.2 + (i % 10) / 20), price(0.2 + i / 200)],
        [bar(0.3 + (i % 10) / 20), price(0.3 + i / 200)],
      ]),
    );
    many.push(
      await stored(page, `m${i}`, i % 2 ? 'arrow-mark-up' : 'arrow-mark-down', [
        [bar(0.2 + (i % 20) / 30), price(0.3 + (i % 7) / 14)],
      ]),
    );
  }
  market.drawings.set(SYMBOL, many);
  await page.reload();
  await openChart(page);
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(200);
  await page.evaluate(() => {
    const tasks: number[] = [];
    (window as unknown as { tasks: number[] }).tasks = tasks;
    new PerformanceObserver((entries) => {
      for (const entry of entries.getEntries()) tasks.push(entry.duration);
    }).observe({ type: 'longtask' });
  });
  await choose(page, 'Arrow marker');
  const tail = await at(0.25, 0.5);
  await clickAt(page, tail);
  const tip = await at(0.7, 0.6);
  await page.mouse.move(tip.x, tip.y, { steps: 30 });
  await page.mouse.click(tip.x, tip.y);
  await expect.poll(() => market.drawings.get(SYMBOL)?.length).toBe(201);
  await settle(page);
  const tasks = await page.evaluate(() => (window as unknown as { tasks: number[] }).tasks);
  test.info().annotations.push({ type: 'long tasks', description: tasks.join(', ') || 'none' });
  expect(Math.max(0, ...tasks), `long tasks: ${tasks.join(', ')}`).toBeLessThan(100);
});
