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
 * The Text and typing on the chart, milestone D5a (docs/SPEC.md §5.27): the left toolbar's
 * Annotation group and its "Text and notes" section; a Text placed with a click and typed in
 * where it stands, kept once something is typed; a selected Text, rectangle, circle or ellipse
 * typed in again where its text is clicked, the caret after it; a shape's "+ Add text" while
 * the pointer is on it; the field over the text the chart draws; the floating toolbar's T, size
 * and anchor; the Text's dialog (Text and Visibility, its box's rows); an anchored Text staying
 * where it is on the pane; one undo step for what's typed; many Texts while one is typed in.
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

interface DrawingsDebug {
  drawings: Drawing[];
  selection: string[];
  settings: { tool: string | null };
  /** The drawing the chart leaves its text out of, for the field over it. */
  typing: string | null;
  shapes: {
    id: string;
    pane: number;
    handles: Pt[];
    shownHandles: Pt[];
    field: {
      left: number;
      top: number;
      width: number;
      height: number;
      lines: string[];
      placeholder: boolean;
      box: Box | null;
    } | null;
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

/** A drawing's handles and text field on the price pane, in page px. */
async function shapeOf(page: Page, id: string) {
  const origin = await paneOrigin(page);
  const shape = (await drawingsState(page)).shapes.find((s) => s.id === id && s.pane === 0);
  if (!shape) throw new Error(`Drawing ${id} isn't shown`);
  const move = (p: Pt) => ({ x: origin.x + p.x, y: origin.y + p.y });
  const { field } = shape;
  return {
    handles: shape.handles.map(move),
    shownHandles: shape.shownHandles.map(move),
    field: field && {
      left: origin.x + field.left,
      top: origin.y + field.top,
      width: field.width,
      height: field.height,
      lines: field.lines,
      placeholder: field.placeholder,
      box: field.box && {
        left: origin.x + field.box.left,
        top: origin.y + field.box.top,
        right: origin.x + field.box.right,
        bottom: origin.y + field.box.bottom,
      },
    },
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

async function openAnnotation(page: Page): Promise<Locator> {
  const tab = toolbarOf(page).getByRole('button', {
    name: 'Annotation tools',
    exact: true,
    includeHidden: true,
  });
  await tab.locator('..').hover();
  await tab.click();
  const menu = page.getByRole('menu', { name: 'Annotation tools' });
  await expect(menu).toBeVisible();
  return menu;
}

async function chooseText(page: Page): Promise<void> {
  const menu = await openAnnotation(page);
  await menu.getByRole('menuitemradio', { name: /^Text/ }).click();
}

async function clickAt(page: Page, point: Pt): Promise<void> {
  await page.mouse.move(point.x, point.y, { steps: 4 });
  await page.mouse.click(point.x, point.y);
}

/** The field text is typed in on the chart. */
const typingField = (page: Page) =>
  page.getByRole('textbox', { name: 'Text', exact: true }).and(page.locator('[data-keeps-typing]'));

/** A drawing as the gateway would hold it, at bars and prices of the chart's history. */
async function stored(
  page: Page,
  id: string,
  tool: DrawingTool,
  points: [number, number][],
  text = '',
  change: (drawing: Drawing) => Drawing = (drawing) => drawing,
): Promise<Drawing> {
  const bars = await chartBars(page);
  const drawing = newDrawing(
    id,
    tool,
    points.map(([bar, price]) => ({ time: (bars[bar] as Bar).time, price })),
  );
  return change({
    ...drawing,
    style: { ...drawing.style, text: { ...drawing.style.text, value: text } },
  });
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

const savedOf = (market: { drawings: Map<string, Drawing[]> }) => market.drawings.get(SYMBOL) ?? [];

/**
 * The chart scrolled with the wheel, the pointer on an empty spot, by `steps` of it: back in time
 * when negative. By how many bars, back in time positive. Never as far as a page of older
 * history loads, which moves the bars' numbers.
 */
async function scroll(page: Page, steps: number): Promise<number> {
  const before = await chartState(page);
  const origin = await paneOrigin(page);
  await page.mouse.move(origin.x + 40, origin.y + 40);
  for (let i = 0; i < Math.abs(steps); i++) await page.mouse.wheel(steps < 0 ? -400 : 400, 0);
  await settle(page);
  const after = await chartState(page);
  expect(after.barCount).toBe(before.barCount);
  return (before.logicalRange?.from ?? 0) - (after.logicalRange?.from ?? 0);
}

/** A bar's width on the chart, in px. */
async function barSpacing(page: Page): Promise<number> {
  const a = await chartCall<number | null>(page, 'barX', 100);
  const b = await chartCall<number | null>(page, 'barX', 101);
  return (b ?? 0) - (a ?? 0);
}

test('lists the Annotation group after the Geometric shapes: "Text and notes" with the Text', async ({
  page,
}) => {
  await openChart(page);
  const labels = await toolbarOf(page)
    .getByRole('button', { includeHidden: true })
    .evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label')));
  expect(labels.indexOf('Annotation tools')).toBeGreaterThan(labels.indexOf('Geometric shapes'));
  const menu = await openAnnotation(page);
  // 192 px wide, as TradingView's image of spring 2026 measures (docs/SPEC.md §7).
  expect((await menu.boundingBox())?.width).toBe(192);
  await expect(menu.getByRole('heading')).toHaveText(['Text and notes', 'Content']);
  // The Text first, the seven notes, the Table and the Signpost after it (D5b and D5c,
  // notes.spec.ts, table.spec.ts and signpost.spec.ts), then the Content section's Image (D5d2,
  // images.spec.ts).
  await expect(menu.getByRole('menuitemradio')).toHaveCount(11);
  await expect(menu.getByRole('menuitemradio').first()).toHaveText('Text');
  await menu.getByRole('menuitemradio', { name: /^Text/ }).click();
  await expect(toolbarOf(page).getByRole('button', { name: 'Text', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect.poll(async () => (await drawingsState(page)).settings.tool).toBe('text');
});

test('places a Text with a click and types it there, kept once Esc ends the typing', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { at } = await spots(page);
  await chooseText(page);
  const point = await at(0.3, 0.6);
  await clickAt(page, point);
  const field = typingField(page);
  await expect(field).toBeFocused();
  // Nothing typed yet: the field's "Add text", and nothing saved.
  await expect(field).toHaveAttribute('placeholder', 'Add text');
  const [made] = await drawingsOf(page);
  expect(made?.tool).toBe('text');
  // The tool is put down once it's placed.
  await expect.poll(async () => (await drawingsState(page)).settings.tool).toBeNull();
  await page.keyboard.type('Hello');
  await page.keyboard.press('Enter');
  await page.keyboard.type('there');
  await expect(field).toHaveValue('Hello\nthere');
  // The box's top left is the point clicked (its price on its bar).
  const shape = await shapeOf(page, made?.id ?? '');
  expect(shape.field?.box?.top).toBeCloseTo(point.y, 0);
  await settle(page);
  expect(savedOf(market).some((drawing) => drawing.tool === 'text')).toBe(false);
  await page.keyboard.press('Escape');
  await expect(field).toHaveCount(0);
  await expect
    .poll(() => savedOf(market).find((d) => d.tool === 'text')?.style.text.value)
    .toBe('Hello\nthere');
  // The chart draws it again, still selected.
  const drawn = await shapeOf(page, made?.id ?? '');
  expect(drawn.field?.lines).toEqual(['Hello', 'there']);
  expect((await drawingsState(page)).selection).toEqual([made?.id]);
});

test('leaves nothing of a Text clicked away from before anything is typed', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { at } = await spots(page);
  await chooseText(page);
  await clickAt(page, await at(0.3, 0.6));
  await expect(typingField(page)).toBeFocused();
  await clickAt(page, await at(0.7, 0.3));
  await expect(typingField(page)).toHaveCount(0);
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(0);
  await settle(page);
  expect(savedOf(market)).toEqual([]);
  // No undo step either.
  await page.keyboard.press('ControlOrMeta+z');
  expect(await drawingsOf(page)).toEqual([]);
});

test('types in a selected Text again where its text is clicked, the caret after it, then where clicked', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async ({ bar, price }) => [
    await stored(page, 't', 'text', [[bar(0.3), price(0.6)]], 'Hello world', (d) => ({
      ...d,
      style: { ...d.style, text: { ...d.style.text, size: 20 } },
    })),
  ]);
  const box = (await shapeOf(page, 't')).field?.box;
  if (!box) throw new Error('The Text has no box');
  const inside = { x: box.left + 8, y: (box.top + box.bottom) / 2 };
  // A first click selects it; typing waits for a click on its text while it's selected.
  await clickAt(page, inside);
  await expect.poll(async () => (await drawingsState(page)).selection).toEqual(['t']);
  await expect(typingField(page)).toHaveCount(0);
  // The second click, on its first letter's left half, starts the typing with the caret after
  // the text, wherever the click was, as TradingView's GIF shows ("leap|" after a click on its
  // "l", November 2024).
  const field = (await shapeOf(page, 't')).field;
  if (!field) throw new Error('The Text has no field');
  const first = { x: field.left + 2, y: field.top + field.height / 2 };
  await page.mouse.click(first.x, first.y);
  await expect(typingField(page)).toBeFocused();
  const caret = () =>
    typingField(page).evaluate((area) => [
      (area as HTMLTextAreaElement).selectionStart,
      (area as HTMLTextAreaElement).selectionEnd,
    ]);
  expect(await caret()).toEqual([11, 11]);
  // A click in the field then puts the caret where it was, before the first letter, and the
  // typing goes on.
  await page.mouse.click(first.x, first.y);
  await expect(typingField(page)).toBeFocused();
  expect(await caret()).toEqual([0, 0]);
  expect((await drawingsState(page)).typing).toBe('t');
  await page.keyboard.type('Oh ');
  await page.keyboard.press('Escape');
  await expect(typingField(page)).toHaveCount(0);
  await expect.poll(() => savedOf(market)[0]?.style.text.value).toBe('Oh Hello world');
});

test('keeps the chart’s keys off while typing: the arrows, Backspace, Delete, digits and / edit the text', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async ({ bar, price }) => [
    await stored(page, 't', 'text', [[bar(0.3), price(0.6)]], 'Hello world'),
  ]);
  const box = (await shapeOf(page, 't')).field?.box;
  if (!box) throw new Error('The Text has no box');
  const inside = { x: box.left + 8, y: (box.top + box.bottom) / 2 };
  await clickAt(page, inside);
  await expect.poll(async () => (await drawingsState(page)).selection).toEqual(['t']);
  await clickAt(page, inside);
  await expect(typingField(page)).toBeFocused();
  const [before] = await drawingsOf(page);
  // On the chart these keys would nudge the drawing, remove it, open the interval prompt and the
  // Indicators dialog (ChartPane's and AppShell's keys); in the field they edit its text.
  for (let step = 0; step < 5; step++) await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Delete');
  await page.keyboard.type(', W');
  await page.keyboard.press('End');
  await page.keyboard.type(' 1/2');
  await expect(typingField(page)).toHaveValue('Hello, World 1/2');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const [during] = await drawingsOf(page);
  expect(during?.points).toEqual(before?.points);
  expect((await drawingsState(page)).typing).toBe('t');
  await page.keyboard.press('Escape');
  await expect(typingField(page)).toHaveCount(0);
  await expect.poll(() => savedOf(market)[0]?.style.text.value).toBe('Hello, World 1/2');
  expect((await drawingsOf(page)).map((drawing) => drawing.id)).toEqual(['t']);
});

test('types in a rectangle at its "+ Add text", shown while the pointer is on it', async ({
  page,
  market,
}) => {
  const { at } = await withDrawings(page, market, async ({ bar, price }) => [
    await stored(page, 'r', 'rectangle', [
      [bar(0.2), price(0.7)],
      [bar(0.45), price(0.4)],
    ]),
  ]);
  const middle = await at(0.325, 0.55);
  const corner = await at(0.2, 0.7);
  await clickAt(page, corner);
  await expect.poll(async () => (await drawingsState(page)).selection).toEqual(['r']);
  // Away from it: no placeholder; on it: "+ Add text" in its middle.
  await page.mouse.move(middle.x + 400, middle.y + 200, { steps: 4 });
  expect((await shapeOf(page, 'r')).field).toBeNull();
  await page.mouse.move(middle.x, middle.y, { steps: 4 });
  await expect.poll(async () => (await shapeOf(page, 'r')).field?.lines).toEqual(['+ Add text']);
  expect((await shapeOf(page, 'r')).field?.placeholder).toBe(true);
  await page.mouse.click(middle.x, middle.y);
  const field = typingField(page);
  await expect(field).toBeFocused();
  await page.keyboard.type('Look first');
  await page.keyboard.press('Escape');
  await expect.poll(() => savedOf(market)[0]?.style.text.value).toBe('Look first');
});

test('hides a selected circle’s centre handle while its middle holds its text', async ({
  page,
  market,
}) => {
  const { at } = await withDrawings(page, market, async ({ bar, price }) => [
    await stored(page, 'c', 'circle', [
      [bar(0.3), price(0.5)],
      [bar(0.4), price(0.5)],
    ]),
    await stored(
      page,
      'd',
      'circle',
      [
        [bar(0.7), price(0.5)],
        [bar(0.8), price(0.5)],
      ],
      'Leap',
    ),
  ]);
  // No text, the pointer away from it: both handles, as TradingView's image of September 2025.
  await clickAt(page, await at(0.4, 0.5));
  await expect.poll(async () => (await drawingsState(page)).selection).toEqual(['c']);
  await page.mouse.move(10, 10);
  await expect.poll(async () => (await shapeOf(page, 'c')).shownHandles.length).toBe(2);
  // The pointer on it: "+ Add text" in its middle, and only the edge's handle.
  const centre = await at(0.3, 0.5);
  await page.mouse.move(centre.x + 3, centre.y + 3, { steps: 4 });
  await expect.poll(async () => (await shapeOf(page, 'c')).field?.lines).toEqual(['+ Add text']);
  const edge = await at(0.4, 0.5);
  const shown = (await shapeOf(page, 'c')).shownHandles;
  expect(shown).toHaveLength(1);
  expect(Math.hypot((shown[0]?.x ?? 0) - edge.x, (shown[0]?.y ?? 0) - edge.y)).toBeLessThan(1);
  // With text: its edge's handle alone, wherever the pointer is.
  await clickAt(page, await at(0.8, 0.5));
  await expect.poll(async () => (await drawingsState(page)).selection).toEqual(['d']);
  await page.mouse.move(10, 10);
  await expect.poll(async () => (await shapeOf(page, 'd')).shownHandles.length).toBe(1);
  expect((await shapeOf(page, 'd')).field?.lines).toEqual(['Leap']);
});

/**
 * Where the orange text's ink is, to a fraction of a device px: its middle, each pixel weighed by
 * how much more orange (red over blue) it is than in the same clip with the text left out
 * (`under`), so the chart round the text counts for nothing.
 */
function inkMiddle(png: Buffer, under: Buffer): Pt {
  const image = PNG.sync.read(png);
  const base = PNG.sync.read(under);
  let sum = 0;
  let x = 0;
  let y = 0;
  for (let row = 0; row < image.height; row++) {
    for (let column = 0; column < image.width; column++) {
      const i = (row * image.width + column) * 4;
      const orange = (image.data[i] ?? 0) - (image.data[i + 2] ?? 0);
      const without = (base.data[i] ?? 0) - (base.data[i + 2] ?? 0);
      const weight = Math.max(0, orange - without);
      sum += weight;
      x += weight * column;
      y += weight * row;
    }
  }
  return { x: x / sum, y: y / sum };
}

// 14 px: a Text's own size; 20 px: a size where the page and the canvas round the font's height
// alike on this machine and on the Mac (typing on lines, measured 2026-12-07).
for (const size of [14, 20]) {
  test(`lays the field over the text the chart draws at ${size} px: nothing moves when typing ends`, async ({
    page,
    market,
  }) => {
    await withDrawings(page, market, async ({ bar, price }) => [
      await stored(page, 't', 'text', [[bar(0.3), price(0.6)]], 'Typed here', (d) => ({
        ...d,
        style: { ...d.style, text: { ...d.style.text, size, color: '#FF9800' } },
      })),
    ]);
    const box = (await shapeOf(page, 't')).field?.box;
    if (!box) throw new Error('The Text has no box');
    const inside = { x: box.left + 6, y: (box.top + box.bottom) / 2 };
    await clickAt(page, inside);
    await page.mouse.click(inside.x, inside.y);
    await expect(typingField(page)).toBeFocused();
    await page.mouse.move(10, 10);
    const clip = {
      x: Math.floor(box.left) - 4,
      y: Math.floor(box.top) - 4,
      width: Math.ceil(box.right - box.left) + 8,
      height: Math.ceil(box.bottom - box.top) + 8,
    };
    const typing = await page.screenshot({ clip, caret: 'hide' });
    // The field hidden for a moment: the chart leaves the text typed out, so it's the field's.
    const area = typingField(page);
    await area.evaluate((field) => field.style.setProperty('opacity', '0'));
    const under = await page.screenshot({ clip, caret: 'hide' });
    await area.evaluate((field) => field.style.removeProperty('opacity'));
    await page.keyboard.press('Escape');
    await expect(typingField(page)).toHaveCount(0);
    await settle(page);
    const drawn = await page.screenshot({ clip, caret: 'hide' });
    // The orange text's ink: where it is, the same within a pixel, typed or drawn.
    const ink = (png: Buffer) => {
      const image = PNG.sync.read(png);
      let left = Number.POSITIVE_INFINITY;
      let right = Number.NEGATIVE_INFINITY;
      let top = Number.POSITIVE_INFINITY;
      let bottom = Number.NEGATIVE_INFINITY;
      let count = 0;
      for (let y = 0; y < image.height; y++) {
        for (let x = 0; x < image.width; x++) {
          const i = (y * image.width + x) * 4;
          const [r, g, b] = [image.data[i] ?? 0, image.data[i + 1] ?? 0, image.data[i + 2] ?? 0];
          // #FF9800 over the dark chart, and its edges blended into it: green about 0.6 of red,
          // blue low (the red candles' green is a fifth of their red, the green ones' red low).
          if (r > 90 && g > r * 0.45 && g < r * 0.75 && b < 60) {
            left = Math.min(left, x);
            right = Math.max(right, x);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
            count++;
          }
        }
      }
      return { left, right, top, bottom, count };
    };
    const a = ink(typing);
    const b = ink(drawn);
    // And its middle within 0.4 of a device px: the page lays the field out at its pixel ratio,
    // the canvas at the font's size, and the font's height rounds differently in each, a device
    // px or more apart at some sizes, which the edges alone don't catch.
    const typed = inkMiddle(typing, under);
    const shown = inkMiddle(drawn, under);
    const round = (n: number) => Math.round(n * 100) / 100;
    test.info().annotations.push({
      type: 'ink',
      description: JSON.stringify({
        typing: a,
        drawn: b,
        under: ink(under).count,
        dx: round(shown.x - typed.x),
        dy: round(shown.y - typed.y),
      }),
    });
    expect(ink(under).count).toBe(0);
    expect(a.count).toBeGreaterThan(50);
    for (const side of ['left', 'right', 'top', 'bottom'] as const) {
      expect(Math.abs(a[side] - b[side]), side).toBeLessThanOrEqual(1);
    }
    expect(Math.abs(shown.x - typed.x), 'along the text').toBeLessThanOrEqual(0.4);
    expect(Math.abs(shown.y - typed.y), 'across the text').toBeLessThanOrEqual(0.4);
  });
}

test('keeps typing through the floating toolbar: the T, the size, the anchor before Remove', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { at } = await spots(page);
  await chooseText(page);
  await clickAt(page, await at(0.3, 0.6));
  const field = typingField(page);
  await expect(field).toBeFocused();
  await page.keyboard.type('Big');
  const toolbar = page.getByRole('toolbar', { name: 'Drawing toolbar' });
  const names = await toolbar
    .getByRole('button')
    .evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label')));
  expect(names).toEqual([
    'Templates',
    'Text color',
    'Font size',
    'Settings',
    'Lock',
    'Anchor',
    'Remove',
    'More',
  ]);
  await expect(toolbar.getByRole('button', { name: 'Font size' })).toHaveText('14');
  await toolbar.getByRole('button', { name: 'Font size' }).click();
  await page
    .getByRole('menu', { name: 'Font size' })
    .getByRole('menuitemradio', { name: '24' })
    .click();
  await expect(toolbar.getByRole('button', { name: 'Font size' })).toHaveText('24');
  // Still typing, in the bigger size.
  await expect(field).toBeFocused();
  await page.keyboard.type(' text');
  await expect(field).toHaveValue('Big text');
  expect(await field.evaluate((area) => getComputedStyle(area).fontSize)).toBe('24px');
  await page.keyboard.press('Escape');
  await expect
    .poll(() => savedOf(market)[0]?.style.text)
    .toMatchObject({
      value: 'Big text',
      size: 24,
    });
  // One undo step takes the Text and its size back together.
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(0);
});

test('ends the typing as its settings open from the toolbar: the chart draws its text again', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { at } = await spots(page);
  await chooseText(page);
  await clickAt(page, await at(0.3, 0.6));
  await expect(typingField(page)).toBeFocused();
  await page.keyboard.type('Noted');
  const id = (await drawingsOf(page))[0]?.id ?? '';
  expect((await drawingsState(page)).typing).toBe(id);
  await page
    .getByRole('toolbar', { name: 'Drawing toolbar' })
    .getByRole('button', { name: 'Settings' })
    .click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('textbox', { name: 'Text' })).toHaveValue('Noted');
  await expect(typingField(page)).toHaveCount(0);
  await expect.poll(() => savedOf(market)[0]?.style.text.value).toBe('Noted');
  // The chart types in it no more: it draws its text again, under the dialog and after it.
  expect((await drawingsState(page)).typing).toBeNull();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  expect((await drawingsState(page)).typing).toBeNull();
  expect((await shapeOf(page, id)).field?.lines).toEqual(['Noted']);
});

test('sets a Text in its dialog: Text and Visibility, its text selected, its box’s rows', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async ({ bar, price }) => [
    await stored(page, 't', 'text', [[bar(0.3), price(0.6)]], 'Boxed'),
  ]);
  await page.evaluate(() =>
    (window as unknown as DebugWindow).__tradingNerd?.chart?.selectDrawings(['t']),
  );
  await page
    .getByRole('toolbar', { name: 'Drawing toolbar' })
    .getByRole('button', { name: 'Settings' })
    .click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading')).toHaveText('Text');
  await expect(dialog.getByRole('tab')).toHaveText(['Text', 'Visibility']);
  const area = dialog.getByRole('textbox', { name: 'Text' });
  await expect(area).toBeFocused();
  expect(
    await area.evaluate((a) => [
      (a as HTMLTextAreaElement).selectionStart,
      (a as HTMLTextAreaElement).selectionEnd,
    ]),
  ).toEqual([0, 5]);
  await dialog.getByRole('checkbox', { name: 'Background' }).check();
  await dialog.getByRole('checkbox', { name: 'Border' }).check();
  await dialog.getByRole('checkbox', { name: 'Text wrap' }).check();
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await expect
    .poll(() => savedOf(market)[0]?.style.text)
    .toMatchObject({
      value: 'Boxed',
      background: { on: true, color: '#2962FF40' },
      border: { on: true, color: '#707070' },
      wrap: true,
      wrapWidth: 200,
    });
  // Wrapped, the box is its wrap width wide, and a handle on its right edge sets it.
  const shape = await shapeOf(page, 't');
  const box = shape.field?.box;
  expect(box && Math.round(box.right - box.left)).toBeGreaterThanOrEqual(200);
  expect(shape.handles.length).toBe(1);
});

test('anchors a Text where it is on the pane: it stays as the chart scrolls, and back on its bar', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async ({ bar, price }) => [
    await stored(page, 't', 'text', [[bar(0.75), price(0.5)]], 'Pinned'),
  ]);
  await page.evaluate(() =>
    (window as unknown as DebugWindow).__tradingNerd?.chart?.selectDrawings(['t']),
  );
  const toolbar = page.getByRole('toolbar', { name: 'Drawing toolbar' });
  const anchor = toolbar.getByRole('button', { name: 'Anchor' });
  await expect(anchor).toHaveAttribute('aria-pressed', 'false');
  const before = (await shapeOf(page, 't')).field?.box;
  await anchor.click();
  await expect(anchor).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => savedOf(market)[0]?.anchored).not.toBeNull();
  // The chart scrolled (the wheel: the arrow keys would move the Text selected, D3a): the
  // anchored Text stays where it was on the pane.
  const scrolled = await scroll(page, -4);
  expect(scrolled).toBeGreaterThan(100);
  const after = (await shapeOf(page, 't')).field?.box;
  expect(after?.left).toBeCloseTo(before?.left ?? Number.NaN, 0);
  expect(after?.top).toBeCloseTo(before?.top ?? Number.NaN, 0);
  // The menu's Anchor is checked; it lets it go, on the bar and price where it shows now.
  await page.mouse.click((after?.left ?? 0) + 6, ((after?.top ?? 0) + (after?.bottom ?? 0)) / 2, {
    button: 'right',
  });
  const menu = page.getByRole('menu', { name: 'Drawing' });
  const rows = await menu
    .getByRole('menuitem')
    .evaluateAll((items) => items.map((item) => item.textContent ?? ''));
  const anchorRow = rows.findIndex((row) => row.startsWith('Anchor'));
  expect(anchorRow).toBeGreaterThan(-1);
  expect(rows[anchorRow + 1]).toMatch(/^Lock/);
  await menu.getByRole('menuitem', { name: /^Anchor/ }).click();
  await expect.poll(() => savedOf(market)[0]?.anchored).toBeNull();
  const freed = (await shapeOf(page, 't')).field?.box;
  expect(freed?.left).toBeCloseTo(after?.left ?? Number.NaN, 0);
  expect(freed?.top).toBeCloseTo(after?.top ?? Number.NaN, 0);
  // Back on the chart's bars: it scrolls with them.
  const again = await scroll(page, 1);
  expect(again).toBeLessThan(-20);
  const moved = ((await shapeOf(page, 't')).field?.box?.left ?? 0) - (freed?.left ?? 0);
  expect(moved).toBeCloseTo(again * (await barSpacing(page)), 0);
});

test('shows an ellipse’s T once it’s typed in or has text, none just drawn (SPEC §11, item 290)', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async ({ bar, price }) => [
    await stored(page, 'e', 'ellipse', [
      [bar(0.3), price(0.5)],
      [bar(0.5), price(0.6)],
      [bar(0.4), price(0.4)],
    ]),
  ]);
  const { at } = await spots(page);
  const middle = await at(0.4, 0.55);
  await clickAt(page, await at(0.5, 0.6));
  await expect.poll(async () => (await drawingsState(page)).selection).toEqual(['e']);
  const toolbar = page.getByRole('toolbar', { name: 'Drawing toolbar' });
  const names = () =>
    toolbar
      .getByRole('button')
      .evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label')));
  const rest = ['Line thickness', 'Settings', 'Lock', 'Remove', 'More'];
  const without = ['Templates', 'Line color', 'Background color', ...rest];
  const withT = ['Templates', 'Line color', 'Background color', 'Text color', ...rest];
  // Just drawn, no text: no T (TradingView's GIFs of a circle and an ellipse, November 2024).
  await expect.poll(names).toEqual(without);
  // Typed in: the T at once, before a letter, as TradingView's Text box is ticked.
  await page.mouse.move(middle.x, middle.y, { steps: 4 });
  await expect.poll(async () => (await shapeOf(page, 'e')).field?.lines).toEqual(['+ Add text']);
  const plus = (await shapeOf(page, 'e')).field;
  if (!plus) throw new Error('No "+ Add text"');
  await page.mouse.click(plus.left + plus.width / 2, plus.top + plus.height / 2);
  await expect(typingField(page)).toBeFocused();
  await expect.poll(names).toEqual(withT);
  // Its color, chosen while typing, goes on the text; Escape closes the color editor first, the
  // typing going on, then ends the typing.
  await toolbar.getByRole('button', { name: 'Text color' }).click();
  await page.getByRole('button', { name: '#F23645' }).click();
  await page.keyboard.press('Escape');
  await expect(typingField(page)).toBeFocused();
  await page.keyboard.type('Leap');
  await page.keyboard.press('Escape');
  await expect(typingField(page)).toHaveCount(0);
  await expect
    .poll(() => savedOf(market)[0]?.style.text)
    .toMatchObject({ value: 'Leap', color: '#F23645' });
  // With its text: the T stays.
  await page.evaluate(() =>
    (window as unknown as DebugWindow).__tradingNerd?.chart?.selectDrawings(['e']),
  );
  await expect.poll(names).toEqual(withT);
  // Its text taken back: no T again.
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => savedOf(market)[0]?.style.text.value).toBe('');
  await page.evaluate(() =>
    (window as unknown as DebugWindow).__tradingNerd?.chart?.selectDrawings(['e']),
  );
  await expect.poll(names).toEqual(without);
});

test('takes back what was typed in one undo step, and brings it back with redo', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async ({ bar, price }) => [
    await stored(page, 'e', 'ellipse', [
      [bar(0.3), price(0.5)],
      [bar(0.5), price(0.6)],
      [bar(0.4), price(0.4)],
    ]),
  ]);
  const { at } = await spots(page);
  // Its first axis from its first point to its second: its middle halfway (D4a).
  const middle = await at(0.4, 0.55);
  await clickAt(page, await at(0.5, 0.6));
  await expect.poll(async () => (await drawingsState(page)).selection).toEqual(['e']);
  await page.mouse.move(middle.x, middle.y, { steps: 4 });
  await expect.poll(async () => (await shapeOf(page, 'e')).field?.lines).toEqual(['+ Add text']);
  const plus = (await shapeOf(page, 'e')).field;
  if (!plus) throw new Error('No "+ Add text"');
  await page.mouse.click(plus.left + plus.width / 2, plus.top + plus.height / 2);
  await expect(typingField(page)).toBeFocused();
  await page.keyboard.type('Then leap');
  await page.mouse.click(10, 300);
  await expect(typingField(page)).toHaveCount(0);
  await expect.poll(() => savedOf(market)[0]?.style.text.value).toBe('Then leap');
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => savedOf(market)[0]?.style.text.value).toBe('');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect.poll(() => savedOf(market)[0]?.style.text.value).toBe('Then leap');
});

test('typing in a Text among two hundred Texts keeps every task short', {
  tag: '@speed',
}, async ({ page, market }) => {
  await openChart(page);
  const { bar, price, at } = await spots(page);
  const many: Drawing[] = [];
  for (let i = 0; i < 200; i++) {
    many.push(
      await stored(
        page,
        `t${i}`,
        'text',
        [[bar(0.05 + (i % 20) / 22), price(0.1 + Math.floor(i / 20) / 11)]],
        `Note ${i}\nsecond line`,
      ),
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
  await chooseText(page);
  await clickAt(page, await at(0.5, 0.95));
  await expect(typingField(page)).toBeFocused();
  await page.keyboard.type('Typed among two hundred others, one key at a time', { delay: 20 });
  await page.keyboard.press('Escape');
  await expect.poll(() => market.drawings.get(SYMBOL)?.length).toBe(201);
  await settle(page);
  const tasks = await page.evaluate(() => (window as unknown as { tasks: number[] }).tasks);
  test.info().annotations.push({ type: 'long tasks', description: tasks.join(', ') || 'none' });
  expect(Math.max(0, ...tasks), `long tasks: ${tasks.join(', ')}`).toBeLessThan(100);
});
