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
 * The Path, Polyline, Brush and Highlighter, milestone D4b (docs/SPEC.md §5.27): the Geometric
 * shapes menu's Brushes section and its Path and Polyline; a path and a polyline placed click by
 * click and finished by a double-click on the last point, Esc or a right-click, a polyline closed
 * on its first point; strokes drawn as the pointer goes, the tool staying chosen until a
 * right-click; the highlighter's see-through stroke; their dialogs; a hundred drawings, twenty of
 * them long strokes, while a stroke is drawn.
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
  placing: { tool: string; points: unknown[]; index: number; closed: boolean } | null;
  shapes: {
    id: string;
    pane: number;
    handles: Pt[];
    fills: { points: Pt[]; color: string }[];
    paths: { points: Pt[]; closed: boolean }[];
    arrows: Pt[][];
    axisLabels: boolean;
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
    fills: shape.fills,
    paths: shape.paths.map((path) => ({ points: path.points.map(move), closed: path.closed })),
    arrows: shape.arrows.map((arrow) => arrow.map(move)),
    axisLabels: shape.axisLabels,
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
  await menu.getByRole('menuitemradio', { name: new RegExp(`^${name}`) }).click();
}

async function clickAt(page: Page, point: Pt): Promise<void> {
  await page.mouse.move(point.x, point.y, { steps: 4 });
  await page.mouse.click(point.x, point.y);
}

/** A press, the pointer through each point in turn, and the release at the last. */
async function stroke(page: Page, points: Pt[], steps = 6): Promise<void> {
  const [first, ...rest] = points as [Pt, ...Pt[]];
  await page.mouse.move(first.x, first.y, { steps: 3 });
  await page.mouse.down();
  for (const point of rest) await page.mouse.move(point.x, point.y, { steps });
  await page.mouse.up();
}

/** The labels of the floating toolbar's buttons, as they read now. */
const floatingButtons = (page: Page) =>
  page
    .getByRole('toolbar', { name: 'Drawing toolbar' })
    .getByRole('button')
    .evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label')));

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

test('lists the Brushes section first, then the Shapes with the Path and Polyline', async ({
  page,
}) => {
  await openChart(page);
  const menu = await openShapes(page);
  // D4c's Arrows between them (arrows.spec.ts).
  await expect(menu.getByRole('heading')).toHaveText(['Brushes', 'Arrows', 'Shapes']);
  const names = await menu
    .getByRole('menuitemradio')
    .evaluateAll((items) =>
      items.map((item) => item.querySelector('[class*="itemName"]')?.textContent ?? ''),
    );
  expect(names).toEqual([
    'Brush',
    'Highlighter',
    'Arrow marker',
    'Arrow',
    'Arrow mark up',
    'Arrow mark down',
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
  // A brush becomes the group's button, as a shape does.
  await menu.getByRole('menuitemradio', { name: /^Highlighter/ }).click();
  await expect(
    toolbarOf(page).getByRole('button', { name: 'Highlighter', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
});

test('places a path click by click and finishes it with a double-click on its last point', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { at } = await spots(page);
  await choose(page, 'Path');
  await clickAt(page, await at(0.2, 0.3));
  await clickAt(page, await at(0.3, 0.6));
  await clickAt(page, await at(0.4, 0.35));
  // Its next point follows the pointer.
  const last = await at(0.5, 0.65);
  await page.mouse.move(last.x, last.y, { steps: 4 });
  await expect.poll(async () => (await drawingsState(page)).placing?.points.length).toBe(4);
  await page.mouse.dblclick(last.x, last.y);
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
  const [path] = await drawingsOf(page);
  expect(path).toMatchObject({ tool: 'path', closed: false });
  expect(path?.points).toHaveLength(4);
  // The double-click that finished it opens no settings, and the cursor comes back.
  await settle(page);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect((await drawingsState(page)).settings.tool).toBeNull();
  // Blue, 2 px, an arrow at its end; on the axes only the band it spans.
  expect(path?.style).toMatchObject({ color: '#2962FF', width: 2, rightEnd: 'arrow' });
  const shape = await shapeOf(page, path?.id as string);
  expect(shape.arrows).toHaveLength(1);
  expect(shape.arrows[0]?.[0]?.x).toBeCloseTo(last.x, 0);
  expect(shape.axisLabels).toBe(false);
  await expect.poll(() => market.drawings.get(SYMBOL)?.[0]?.points.length).toBe(4);
  // Esc finishes one too, at the points placed: the one at the pointer left out.
  await choose(page, 'Path');
  await clickAt(page, await at(0.6, 0.3));
  await clickAt(page, await at(0.7, 0.5));
  await page.mouse.move((await at(0.8, 0.3)).x, (await at(0.8, 0.3)).y, { steps: 4 });
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(2);
  expect((await drawingsOf(page))[1]?.points).toHaveLength(2);
});

test('closes a polyline on its first point, filled, and finishes one open by a right-click', async ({
  page,
}) => {
  await openChart(page);
  const { at } = await spots(page);
  await choose(page, 'Polyline');
  const first = await at(0.2, 0.3);
  for (const point of [first, await at(0.3, 0.6), await at(0.4, 0.5), await at(0.35, 0.25)]) {
    await clickAt(page, point);
  }
  // A click on its first point closes it.
  await clickAt(page, { x: first.x + 2, y: first.y - 2 });
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
  const [shape] = await drawingsOf(page);
  expect(shape).toMatchObject({ tool: 'polyline', closed: true });
  expect(shape?.points).toHaveLength(4);
  const drawn = await shapeOf(page, shape?.id as string);
  expect(drawn.paths[0]?.closed).toBe(true);
  // Its background on, #00BCD4 at 20%.
  expect(drawn.fills.map((fill) => fill.color)).toEqual(['#00BCD433']);
  // A right-click finishes the next one where it is, open, and opens no menu.
  await choose(page, 'Polyline');
  for (const point of [await at(0.55, 0.3), await at(0.65, 0.6), await at(0.75, 0.3)]) {
    await clickAt(page, point);
  }
  const right = await at(0.8, 0.5);
  await page.mouse.move(right.x, right.y, { steps: 4 });
  await page.mouse.click(right.x, right.y, { button: 'right' });
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(2);
  const open = (await drawingsOf(page))[1];
  expect(open).toMatchObject({ tool: 'polyline', closed: false });
  expect(open?.points).toHaveLength(3);
  expect((await shapeOf(page, open?.id as string)).fills).toEqual([]);
  await expect(page.getByRole('menu')).toHaveCount(0);
});

test('draws brush strokes as the pointer goes, the tool staying chosen until a right-click', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { at } = await spots(page);
  await choose(page, 'Brush');
  const loop: Pt[] = [];
  const centre = await at(0.35, 0.5);
  for (let i = 0; i <= 24; i++) {
    const angle = (i / 24) * Math.PI * 2;
    loop.push({ x: centre.x + 80 * Math.cos(angle), y: centre.y + 60 * Math.sin(angle) });
  }
  await stroke(page, loop, 3);
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
  const [brush] = await drawingsOf(page);
  expect(brush?.tool).toBe('brush');
  expect(brush?.points.length).toBeGreaterThan(20);
  // Cyan, 2 px, its background off.
  expect(brush?.style).toMatchObject({ color: '#00BCD4', width: 2 });
  expect(brush?.style.fill.on).toBe(false);
  // Still chosen: a second stroke.
  expect((await drawingsState(page)).settings.tool).toBe('brush');
  await stroke(page, [await at(0.6, 0.3), await at(0.7, 0.4), await at(0.8, 0.3)]);
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(2);
  // A right-click leaves it, and opens no menu.
  const right = await at(0.9, 0.7);
  await page.mouse.click(right.x, right.y, { button: 'right' });
  await expect.poll(async () => (await drawingsState(page)).settings.tool).toBeNull();
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect.poll(() => market.drawings.get(SYMBOL)?.length).toBe(2);
  // Its ends' handles move it whole, as its line does.
  const [, end] = (await shapeOf(page, brush?.id as string)).handles as [Pt, Pt];
  const before = (await drawingsOf(page))[0]?.points.map((point) => point.price) ?? [];
  await page.mouse.click(end.x, end.y);
  await page.mouse.move(end.x, end.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y + 40, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => (await drawingsOf(page))[0]?.points[0]?.price).not.toBe(before[0]);
  const after = (await drawingsOf(page))[0]?.points.map((point) => point.price) ?? [];
  const shifts = after.map((price, i) => price - (before[i] as number));
  for (const shift of shifts) expect(shift).toBeCloseTo(shifts[0] as number, 6);
});

test('paints a highlighter see-through, no darker where its stroke crosses itself', async ({
  page,
}) => {
  await openChart(page);
  const { at } = await spots(page);
  // Right along a row, up, then down to the left across that row.
  const a = await at(0.2, 0.5);
  const b = await at(0.5, 0.5);
  const turn = { x: b.x, y: b.y - 60 };
  const end = { x: b.x - 150, y: b.y + 60 };
  const crossing = { x: b.x - 75, y: b.y };
  const single = { x: a.x + 60, y: a.y };
  await page.mouse.move(2, 2);
  await settle(page);
  const chart = await page.getByRole('main', { name: 'Chart' }).boundingBox();
  if (!chart) throw new Error('no chart');
  const before = PNG.sync.read(await page.screenshot({ clip: chart }));
  await choose(page, 'Highlighter');
  const line = (from: Pt, to: Pt, n: number) =>
    Array.from({ length: n }, (_, i) => ({
      x: from.x + ((to.x - from.x) * (i + 1)) / n,
      y: from.y + ((to.y - from.y) * (i + 1)) / n,
    }));
  await stroke(page, [a, ...line(a, b, 30), ...line(b, turn, 10), ...line(turn, end, 30)], 1);
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
  const [marker] = await drawingsOf(page);
  // Red at 20%, 20 px wide (TradingView's defaults).
  expect(marker?.style).toMatchObject({ color: '#F2364533', width: 20 });
  // Its toolbar: the color alone.
  expect(await floatingButtons(page)).toEqual([
    'Templates',
    'Line color',
    'Settings',
    'Lock',
    'Remove',
    'More',
  ]);
  // Nothing selected and the pointer away: only the stroke changed the pixels.
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.mouse.move(2, 2);
  await settle(page);
  const after = PNG.sync.read(await page.screenshot({ clip: chart }));
  const pixel = (png: PNG, p: Pt) => {
    const i = (Math.round((p.y - chart.y) * 2) * png.width + Math.round((p.x - chart.x) * 2)) * 4;
    return [png.data[i] as number, png.data[i + 1] as number, png.data[i + 2] as number];
  };
  const red = [242, 54, 69];
  for (const p of [single, crossing]) {
    const under = pixel(before, p);
    const seen = pixel(after, p);
    // Once over: 80% of what's under it and 20% red; twice would be 64% and 36%.
    const once = under.map((v, i) => v * 0.8 + (red[i] as number) * 0.2);
    const twice = under.map((v, i) => v * 0.64 + (red[i] as number) * 0.36);
    const off = (want: number[]) =>
      Math.max(...seen.map((v, i) => Math.abs(v - (want[i] as number))));
    expect(off(once), `at ${p.x}, ${p.y}: ${seen} over ${under}`).toBeLessThan(off(twice));
    expect(off(once)).toBeLessThanOrEqual(3);
  }
});

test('shows a brush’s, a highlighter’s, a path’s and a polyline’s own settings', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { bar, price } = await spots(page);
  market.drawings.set(SYMBOL, [
    await stored(page, 'b', 'brush', [
      [bar(0.1), price(0.3)],
      [bar(0.15), price(0.4)],
      [bar(0.2), price(0.3)],
    ]),
    await stored(page, 'h', 'highlighter', [
      [bar(0.3), price(0.3)],
      [bar(0.35), price(0.4)],
      [bar(0.4), price(0.3)],
    ]),
    await stored(page, 'p', 'path', [
      [bar(0.5), price(0.3)],
      [bar(0.55), price(0.4)],
      [bar(0.6), price(0.3)],
    ]),
    await stored(page, 'l', 'polyline', [
      [bar(0.7), price(0.3)],
      [bar(0.75), price(0.4)],
      [bar(0.8), price(0.3)],
    ]),
  ]);
  await page.reload();
  await openChart(page);
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(4);
  // Each one's rows, and whether its Line has its ends beside its swatch (D4c: TradingView's
  // image of a brush's dialog, September 2025).
  const expected: Record<string, [RegExp, string[], boolean]> = {
    b: [/Brush/, ['Line', 'Background'], true],
    h: [/Highlighter/, ['Line'], false],
    p: [/Path/, ['Line'], true],
    l: [/Polyline/, ['Border', 'Background'], false],
  };
  for (const [id, [title, rows, ends]] of Object.entries(expected)) {
    const [handle] = (await shapeOf(page, id)).handles as [Pt];
    await page.mouse.dblclick(handle.x, handle.y);
    const dialog = page.getByRole('dialog', { name: title });
    await expect(dialog).toBeVisible();
    // Style and Visibility: no Coordinates for any number of points, no Text.
    await expect(dialog.getByRole('tab')).toHaveText(['Style', 'Visibility']);
    const panel = dialog.getByRole('tabpanel');
    for (const row of rows) await expect(panel.getByText(row, { exact: true })).toBeVisible();
    await expect(panel.getByRole('button', { name: /^(Left|Right) end:/ })).toHaveCount(
      ends ? 2 : 0,
    );
    // The highlighter's line is a color alone, with its opacity: no thickness or style under
    // its swatch.
    if (id === 'h') {
      await panel.getByRole('button', { name: /^Line:/ }).click();
      const editor = dialog.getByRole('group', { name: 'Line' });
      await expect(editor.getByRole('slider', { name: 'Opacity' })).toHaveValue('20');
      await expect(editor.getByRole('group', { name: 'Thickness' })).toHaveCount(0);
      await expect(editor.getByRole('group', { name: 'Line style' })).toHaveCount(0);
      await page.keyboard.press('Escape');
    }
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
  }
});

test('drawing a stroke over a hundred drawings, twenty of them long strokes, keeps every task short', {
  tag: '@speed',
}, async ({ page, market }) => {
  // Sixty trend lines, twenty brush strokes and twenty highlighter strokes of a thousand points,
  // the most a drawing keeps, all over one another.
  await openChart(page);
  const { bar, price, at } = await spots(page);
  const bars = await chartBars(page);
  const many: Drawing[] = [];
  for (let i = 0; i < 100; i++) {
    const tool: DrawingTool = i % 5 === 1 ? 'brush' : i % 5 === 3 ? 'highlighter' : 'trend-line';
    if (tool === 'trend-line') {
      many.push(
        await stored(page, `d${i}`, tool, [
          [bar(0.2), price(0.3 + i / 400)],
          [bar(0.8), price(0.7 - i / 400)],
        ]),
      );
      continue;
    }
    // A zigzag across the view, a point a tenth of a bar apart.
    const from = bar(0.2);
    const time = (index: number) => {
      const whole = Math.floor(index);
      const start = (bars[whole] as Bar).time;
      const next = (bars[whole + 1] as Bar | undefined)?.time ?? start;
      return start + (next - start) * (index - whole);
    };
    const points = Array.from({ length: 1_000 }, (_, k) => ({
      time: time(from + k / 10),
      price: price(0.4 + ((k % 40) / 40) * 0.2 + i / 1_000),
    }));
    many.push({ ...newDrawing(`d${i}`, tool, points) });
  }
  market.drawings.set(SYMBOL, many);
  await page.reload();
  await openChart(page);
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(100);
  await page.evaluate(() => {
    const tasks: number[] = [];
    (window as unknown as { tasks: number[] }).tasks = tasks;
    new PerformanceObserver((entries) => {
      for (const entry of entries.getEntries()) tasks.push(entry.duration);
    }).observe({ type: 'longtask' });
  });
  await choose(page, 'Brush');
  const start = await at(0.3, 0.5);
  const points = Array.from({ length: 60 }, (_, i) => ({
    x: start.x + i * 8,
    y: start.y + 40 * Math.sin(i / 5),
  }));
  await stroke(page, points, 2);
  // Saved: watched at the gateway, as reading the chart's own account of 40,000 points would make
  // long tasks of its own in the page.
  await expect.poll(() => market.drawings.get(SYMBOL)?.length).toBe(101);
  await settle(page);
  const tasks = await page.evaluate(() => (window as unknown as { tasks: number[] }).tasks);
  test.info().annotations.push({ type: 'long tasks', description: tasks.join(', ') || 'none' });
  // A long task is over 50 ms; none comes near what would make the stroke stutter.
  expect(Math.max(0, ...tasks), `long tasks: ${tasks.join(', ')}`).toBeLessThan(100);
  expect((await drawingsOf(page)).at(-1)?.tool).toBe('brush');
});
