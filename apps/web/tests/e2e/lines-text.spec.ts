import type { Locator, Page } from '@playwright/test';
import {
  type Bar,
  type Drawing,
  type DrawingStyle,
  type DrawingText,
  type DrawingTool,
  newDrawing,
} from '@tradingnerd/core';
import { PNG } from 'pngjs';
import { TEXT_SIZES } from '../../src/drawings/textSizes';
import { darkTheme } from '../../src/theme/tokens';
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
 * Typing on lines (docs/SPEC.md §5.27): the trend line, ray, info line, extended line, horizontal
 * line, horizontal ray, vertical line and arrow typed in on the chart, as TradingView's GIFs of
 * typing on them show (Help Center, November 2024): "+ Add text" while the pointer is on one
 * selected alone with no text; a click on it, or on its text, types there; the text along the
 * line at its alignment as it's typed, the line cut round it when it's on the line; the field
 * over the text the chart draws, turned with the line; the T on their floating toolbars; a
 * vertical line's Text orientation (its text level beside it); one undo step for what's typed;
 * many lines with text while one is typed in.
 */

const SYMBOL = 'BINANCE:XRPUSDT';

/** The lines typed in on the chart, in the Lines menu's order. */
const LINES = [
  'trend-line',
  'ray',
  'info-line',
  'extended-line',
  'horizontal-line',
  'horizontal-ray',
  'vertical-line',
  'arrow',
] as const satisfies readonly DrawingTool[];

interface Pt {
  x: number;
  y: number;
}

/**
 * A text's field as the chart lays it out: its block, unturned, then turned by `angle` round
 * `pivot`; the line left out between the two points of `gap`.
 */
interface Field {
  left: number;
  top: number;
  width: number;
  height: number;
  lines: string[];
  placeholder: boolean;
  angle: number;
  pivot: Pt;
  gap: Pt[] | null;
}

interface DrawingsDebug {
  drawings: Drawing[];
  selection: string[];
  hover: string | null;
  cursor: string | null;
  settings: { tool: string | null };
  /** The drawing the chart leaves its text out of, for the field over it. */
  typing: string | null;
  shapes: { id: string; pane: number; handles: Pt[]; field: Field | null }[];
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
async function shapeOf(page: Page, id: string): Promise<{ handles: Pt[]; field: Field | null }> {
  const origin = await paneOrigin(page);
  const shape = (await drawingsState(page)).shapes.find((s) => s.id === id && s.pane === 0);
  if (!shape) throw new Error(`Drawing ${id} isn't shown`);
  const move = (p: Pt) => ({ x: origin.x + p.x, y: origin.y + p.y });
  const { field } = shape;
  return {
    handles: shape.handles.map(move),
    field: field && {
      ...field,
      left: origin.x + field.left,
      top: origin.y + field.top,
      pivot: move(field.pivot),
      gap: field.gap ? field.gap.map(move) : null,
    },
  };
}

/** A drawing's field, which must be there. */
async function fieldOf(page: Page, id: string): Promise<Field> {
  const { field } = await shapeOf(page, id);
  if (!field) throw new Error(`Drawing ${id} has no text field`);
  return field;
}

/** A point of a field's block, turned as the chart turns it (y down). */
function turned(field: Field, x: number, y: number): Pt {
  const dx = x - field.pivot.x;
  const dy = y - field.pivot.y;
  const cos = Math.cos(field.angle);
  const sin = Math.sin(field.angle);
  return { x: field.pivot.x + dx * cos - dy * sin, y: field.pivot.y + dx * sin + dy * cos };
}

/** A point on a field's middle row, a share of its width in from its left: its middle by default. */
const middleOf = (field: Field, share = 0.5) =>
  turned(field, field.left + field.width * share, field.top + field.height / 2);

/** The page box round a field's block, turned. */
function boundsOf(field: Field) {
  const corners = [
    turned(field, field.left, field.top),
    turned(field, field.left + field.width, field.top),
    turned(field, field.left, field.top + field.height),
    turned(field, field.left + field.width, field.top + field.height),
  ];
  const xs = corners.map((corner) => corner.x);
  const ys = corners.map((corner) => corner.y);
  return {
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.min(...ys),
    bottom: Math.max(...ys),
  };
}

/** How long a field's gap is: where its line is left out. */
const gapOf = (field: Field) => {
  const [a, b] = field.gap ?? [];
  return a && b ? Math.hypot(b.x - a.x, b.y - a.y) : 0;
};

/**
 * A point's distance from the line through `p` and `q`, negative over it on screen (for a line
 * read left to right), and how far along it from `p`, as a share of the way to `q`.
 */
function fromLine(point: Pt, p: Pt, q: Pt): { off: number; along: number } {
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  const length = Math.hypot(dx, dy);
  return {
    off: (dx * (point.y - p.y) - dy * (point.x - p.x)) / length,
    along: (dx * (point.x - p.x) + dy * (point.y - p.y)) / (length * length),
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

type Spots = Awaited<ReturnType<typeof spots>>;

const toolbarOf = (page: Page) => page.getByRole('navigation', { name: 'Drawing tools' });
const floatingOf = (page: Page) => page.getByRole('toolbar', { name: 'Drawing toolbar' });

/** The floating toolbar's buttons, by name, in order. */
const floatingNames = (page: Page) =>
  floatingOf(page)
    .getByRole('button')
    .evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label')));

/** Opens the Lines group's menu by its tab, which shows while the group is hovered. */
async function chooseLineTool(page: Page, name: string): Promise<void> {
  const tab = toolbarOf(page).getByRole('button', {
    name: 'Trend line tools',
    exact: true,
    includeHidden: true,
  });
  await tab.locator('..').hover();
  await tab.click();
  const menu = page.getByRole('menu', { name: 'Trend line tools' });
  await expect(menu).toBeVisible();
  await menu.getByRole('menuitemradio', { name: new RegExp(`^${name}`) }).click();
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

/** The field text is typed in on the chart. */
const typingField = (page: Page) =>
  page.getByRole('textbox', { name: 'Text', exact: true }).and(page.locator('[data-keeps-typing]'));

/** Where a text field's caret and selection are. */
const caretOf = (field: Locator) =>
  field.evaluate((area) => [
    (area as HTMLTextAreaElement).selectionStart,
    (area as HTMLTextAreaElement).selectionEnd,
  ]);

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

/** A drawing's text changed: its size, color, alignment or orientation. */
const withText =
  (text: Partial<DrawingText>) =>
  (drawing: Drawing): Drawing => ({
    ...drawing,
    style: { ...drawing.style, text: { ...drawing.style.text, ...text } },
  });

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
  return spots(page);
}

const savedOf = (market: { drawings: Map<string, Drawing[]> }) => market.drawings.get(SYMBOL) ?? [];
const saved = (market: { drawings: Map<string, Drawing[]> }, id: string) =>
  savedOf(market).find((drawing) => drawing.id === id);

/**
 * The eight lines apart on the chart, none crossing another near where a test points at it, nor
 * under the floating toolbar at the chart's top; each line's id is its tool.
 */
async function eight(page: Page, { bar, price }: Spots): Promise<Drawing[]> {
  const two = (a: [number, number], b: [number, number]): [number, number][] => [
    [bar(a[0]), price(a[1])],
    [bar(b[0]), price(b[1])],
  ];
  return [
    await stored(page, 'trend-line', 'trend-line', two([0.08, 0.3], [0.28, 0.4])),
    await stored(page, 'ray', 'ray', two([0.35, 0.3], [0.5, 0.32])),
    await stored(page, 'info-line', 'info-line', two([0.55, 0.5], [0.75, 0.6])),
    await stored(page, 'extended-line', 'extended-line', two([0.1, 0.1], [0.3, 0.12])),
    await stored(page, 'horizontal-line', 'horizontal-line', [[bar(0.15), price(0.8)]]),
    await stored(page, 'horizontal-ray', 'horizontal-ray', [[bar(0.6), price(0.7)]]),
    await stored(page, 'vertical-line', 'vertical-line', [[bar(0.92), price(0.25)]]),
    await stored(page, 'arrow', 'arrow', two([0.08, 0.6], [0.28, 0.7])),
  ];
}

/** A point on a line, clear of its handles and of where its text goes. */
async function pointOn(page: Page, id: string): Promise<Pt> {
  const tool = (await drawingsOf(page)).find((drawing) => drawing.id === id)?.tool;
  const [a, b] = (await shapeOf(page, id)).handles;
  if (!a) throw new Error(`Drawing ${id} has no handles`);
  if (tool === 'horizontal-line' || tool === 'horizontal-ray') return { x: a.x + 40, y: a.y };
  if (tool === 'vertical-line') return { x: a.x, y: a.y - 40 };
  if (!b) throw new Error(`Drawing ${id} has one handle`);
  return { x: a.x + (b.x - a.x) * 0.25, y: a.y + (b.y - a.y) * 0.25 };
}

/** A line's angle on screen, read left to right; a vertical line's read upwards. */
function angleOf(tool: string, handles: Pt[]): number {
  if (tool === 'horizontal-line' || tool === 'horizontal-ray') return 0;
  if (tool === 'vertical-line') return -Math.PI / 2;
  const [a, b] = handles as [Pt, Pt];
  const [l, r] = b.x < a.x ? [b, a] : [a, b];
  return Math.atan2(r.y - l.y, r.x - l.x);
}

/** The pointer onto a line from a blank spot, so the chart takes it as newly there. */
async function hoverOn(page: Page, id: string, away: Pt): Promise<void> {
  await page.mouse.move(away.x, away.y, { steps: 2 });
  const on = await pointOn(page, id);
  await page.mouse.move(on.x, on.y, { steps: 4 });
  await expect.poll(async () => (await drawingsState(page)).hover).toBe(id);
}

/** Typing started on a line selected alone with no text, at its "+ Add text". */
async function typeAtAddText(page: Page, id: string, away: Pt): Promise<void> {
  await select(page, [id]);
  await hoverOn(page, id, away);
  await expect.poll(async () => (await shapeOf(page, id)).field?.lines).toEqual(['+ Add text']);
  await clickAt(page, middleOf(await fieldOf(page, id)));
  await expect(typingField(page)).toBeFocused();
}

/** The orange text's ink in a screenshot: where it is, and how much of it. */
function ink(png: Buffer) {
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
      // #FF9800 over the dark chart, and its edges blended into it: green about 0.6 of red, blue
      // low (the red candles' green is a fifth of their red, the green ones' red low, the lines'
      // blue high).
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
}

test('shows each line’s “+ Add text” while it’s selected alone and the pointer is on it, along the line', async ({
  page,
  market,
}) => {
  const { at } = await withDrawings(page, market, (spots) => eight(page, spots));
  const away = await at(0.42, 0.2);
  for (const tool of LINES) {
    await select(page, [tool]);
    // Away from it: none (TradingView's image of a selected line, September 2025).
    await page.mouse.move(away.x, away.y, { steps: 2 });
    await expect.poll(async () => (await shapeOf(page, tool)).field, tool).toBeNull();
    // On it: "+ Add text", faint, along the line where its text would be.
    await hoverOn(page, tool, away);
    await expect
      .poll(async () => (await shapeOf(page, tool)).field?.lines, tool)
      .toEqual(['+ Add text']);
    const { field, handles } = await shapeOf(page, tool);
    if (!field) throw new Error(`No "+ Add text" on the ${tool}`);
    expect(field.placeholder, tool).toBe(true);
    expect(field.angle, tool).toBeCloseTo(angleOf(tool, handles), 3);
    // Over it, an I-beam: a click there types.
    const middle = middleOf(field);
    await page.mouse.move(middle.x, middle.y, { steps: 2 });
    await expect.poll(async () => (await drawingsState(page)).cursor, tool).toBe('text');
  }
});

test('shows no “+ Add text” with two lines selected, on a locked line, or while a tool is chosen', async ({
  page,
  market,
}) => {
  const { at } = await withDrawings(page, market, async (spots) => [
    ...(await eight(page, spots)),
    await stored(
      page,
      'locked',
      'trend-line',
      [
        [spots.bar(0.35), spots.price(0.6)],
        [spots.bar(0.5), spots.price(0.66)],
      ],
      '',
      (drawing) => ({ ...drawing, locked: true }),
    ),
  ]);
  const away = await at(0.42, 0.2);
  // Selected alone, it shows.
  await select(page, ['trend-line']);
  await hoverOn(page, 'trend-line', away);
  await expect
    .poll(async () => (await shapeOf(page, 'trend-line')).field?.lines)
    .toEqual(['+ Add text']);
  // Two selected: none.
  await select(page, ['trend-line', 'ray']);
  await hoverOn(page, 'trend-line', away);
  expect((await shapeOf(page, 'trend-line')).field).toBeNull();
  // Locked: none.
  await select(page, ['locked']);
  await hoverOn(page, 'locked', away);
  expect((await shapeOf(page, 'locked')).field).toBeNull();
  // A tool chosen: none, the pointer on it or not.
  await select(page, ['trend-line']);
  await chooseLineTool(page, 'Trendline');
  await expect.poll(async () => (await drawingsState(page)).settings.tool).toBe('trend-line');
  const on = await pointOn(page, 'trend-line');
  await page.mouse.move(away.x, away.y, { steps: 2 });
  await page.mouse.move(on.x, on.y, { steps: 4 });
  await settle(page);
  expect((await shapeOf(page, 'trend-line')).field).toBeNull();
});

test('selects a line with a first click, then types at its “+ Add text”: the text along the line, over it, at once', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async ({ bar, price }) => [
    await stored(page, 'a', 'trend-line', [
      [bar(0.3), price(0.4)],
      [bar(0.6), price(0.6)],
    ]),
  ]);
  const [p, q] = (await shapeOf(page, 'a')).handles as [Pt, Pt];
  // A first click selects it, and only that.
  await clickAt(page, { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
  await expect.poll(async () => (await drawingsState(page)).selection).toEqual(['a']);
  await expect(typingField(page)).toHaveCount(0);
  expect((await drawingsState(page)).typing).toBeNull();
  // Its "+ Add text" over its middle, where its text goes: a click on it types there, the caret
  // before the field's faint "Add text" (TradingView's GIF of a trend line, November 2024).
  await expect.poll(async () => (await shapeOf(page, 'a')).field?.lines).toEqual(['+ Add text']);
  await clickAt(page, middleOf(await fieldOf(page, 'a')));
  const field = typingField(page);
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('');
  await expect(field).toHaveAttribute('placeholder', 'Add text');
  expect(await caretOf(field)).toEqual([0, 0]);
  expect((await drawingsState(page)).typing).toBe('a');
  // What's typed shows at once along the line, centred over it, a third of its size off it.
  await page.keyboard.type('Breakout');
  await expect.poll(async () => (await shapeOf(page, 'a')).field?.lines).toEqual(['Breakout']);
  const typed = await fieldOf(page, 'a');
  expect(typed.angle).toBeCloseTo(Math.atan2(q.y - p.y, q.x - p.x), 3);
  const { off, along } = fromLine(middleOf(typed), p, q);
  expect(off).toBeCloseTo(-(14 / 3 + typed.height / 2), 0);
  expect(along).toBeCloseTo(0.5, 2);
  // Nothing saved while it's typed; Esc keeps it.
  await settle(page);
  expect(saved(market, 'a')?.style.text.value).toBe('');
  await page.keyboard.press('Escape');
  await expect(field).toHaveCount(0);
  await expect.poll(() => saved(market, 'a')?.style.text.value).toBe('Breakout');
  // The chart draws it again where it was typed, still selected.
  expect((await fieldOf(page, 'a')).lines).toEqual(['Breakout']);
  expect((await drawingsState(page)).selection).toEqual(['a']);
});

test('types in a selected line’s text where it’s clicked, the caret after it; a first click only selects', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async ({ bar, price }) => [
    await stored(
      page,
      'a',
      'trend-line',
      [
        [bar(0.3), price(0.4)],
        [bar(0.6), price(0.6)],
      ],
      'Support',
    ),
  ]);
  const first = middleOf(await fieldOf(page, 'a'), 0.05);
  // On its first letter: a first click selects it.
  await clickAt(page, first);
  await expect.poll(async () => (await drawingsState(page)).selection).toEqual(['a']);
  await expect(typingField(page)).toHaveCount(0);
  // The second types in it, the caret after its text (TradingView's GIF: "leap|" after a click on
  // its "l", November 2024).
  await page.mouse.click(first.x, first.y);
  const field = typingField(page);
  await expect(field).toBeFocused();
  expect(await caretOf(field)).toEqual([7, 7]);
  await page.keyboard.type(' zone');
  await page.keyboard.press('Escape');
  await expect(field).toHaveCount(0);
  await expect.poll(() => saved(market, 'a')?.style.text.value).toBe('Support zone');
});

test('keeps the chart’s keys off while typing on a line, Enter a new line; on a horizontal line the gap follows the text', async ({
  page,
  market,
}) => {
  const { at } = await withDrawings(page, market, async ({ bar, price }) => [
    await stored(page, 'h', 'horizontal-line', [[bar(0.2), price(0.5)]]),
  ]);
  const away = await at(0.42, 0.2);
  const [before] = await drawingsOf(page);
  // Its "+ Add text" on the line, centred, the line cut round it (TradingView's GIF of a
  // horizontal line, November 2024): a third of its 12 px each side of it.
  await select(page, ['h']);
  await hoverOn(page, 'h', away);
  await expect.poll(async () => (await shapeOf(page, 'h')).field?.lines).toEqual(['+ Add text']);
  const plus = await fieldOf(page, 'h');
  expect(gapOf(plus)).toBeCloseTo(plus.width + 8, 1);
  await clickAt(page, middleOf(plus));
  const field = typingField(page);
  await expect(field).toBeFocused();
  // Nothing typed yet: the field's faint "Add text", the line cut round it.
  const empty = await fieldOf(page, 'h');
  expect([empty.lines, empty.placeholder]).toEqual([['Add text'], true]);
  expect(gapOf(empty)).toBeCloseTo(empty.width + 8, 1);
  // The gap follows the text as it's typed.
  await page.keyboard.type('Hi');
  await expect.poll(async () => (await shapeOf(page, 'h')).field?.lines).toEqual(['Hi']);
  const short = await fieldOf(page, 'h');
  expect(gapOf(short)).toBeCloseTo(short.width + 8, 1);
  expect(short.width).toBeLessThan(empty.width);
  await page.keyboard.type(' there');
  await expect.poll(async () => (await shapeOf(page, 'h')).field?.lines).toEqual(['Hi there']);
  const long = await fieldOf(page, 'h');
  expect(gapOf(long)).toBeCloseTo(long.width + 8, 1);
  expect(long.width).toBeGreaterThan(short.width);
  // On the chart these keys would nudge the line, remove it, open the interval prompt and the
  // Indicators dialog; in the field they edit its text.
  for (let step = 0; step < 5; step++) await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Delete');
  await page.keyboard.type(', t');
  await page.keyboard.press('End');
  await page.keyboard.type(' 1/2');
  await expect(field).toHaveValue('Hi, there 1/2');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect((await drawingsOf(page))[0]?.points).toEqual(before?.points);
  // Enter: a new line. Two lines have no middle row: the line isn't cut.
  await page.keyboard.press('Enter');
  await page.keyboard.type('next');
  await expect(field).toHaveValue('Hi, there 1/2\nnext');
  await expect
    .poll(async () => (await shapeOf(page, 'h')).field?.lines)
    .toEqual(['Hi, there 1/2', 'next']);
  expect((await fieldOf(page, 'h')).gap).toBeNull();
  expect((await drawingsState(page)).typing).toBe('h');
  await page.keyboard.press('Escape');
  await expect(field).toHaveCount(0);
  await expect.poll(() => saved(market, 'h')?.style.text.value).toBe('Hi, there 1/2\nnext');
});

test('ends typing on a line at a click elsewhere, its settings, Lock or Remove; one undo step takes it back', async ({
  page,
  market,
}) => {
  const { at } = await withDrawings(page, market, async ({ bar, price }) => [
    await stored(page, 'a', 'trend-line', [
      [bar(0.3), price(0.4)],
      [bar(0.6), price(0.6)],
    ]),
    await stored(page, 'b', 'trend-line', [
      [bar(0.3), price(0.15)],
      [bar(0.6), price(0.25)],
    ]),
  ]);
  const away = await at(0.42, 0.85);
  const field = typingField(page);
  // A click elsewhere keeps what's typed.
  await typeAtAddText(page, 'a', away);
  await page.keyboard.type('One');
  await clickAt(page, away);
  await expect(field).toHaveCount(0);
  await expect.poll(() => saved(market, 'a')?.style.text.value).toBe('One');
  // One undo step takes it all back, and redo brings it back.
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => saved(market, 'a')?.style.text.value).toBe('');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect.poll(() => saved(market, 'a')?.style.text.value).toBe('One');
  // Its settings opening: typing ends, its Text tab holding what was typed.
  await select(page, ['a']);
  await clickAt(page, middleOf(await fieldOf(page, 'a'), 0.9));
  await expect(field).toBeFocused();
  await page.keyboard.type(' two');
  await floatingOf(page).getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog', { name: 'Trendline' });
  await expect(dialog).toBeVisible();
  await expect(field).toHaveCount(0);
  expect((await drawingsState(page)).typing).toBeNull();
  await expect.poll(() => saved(market, 'a')?.style.text.value).toBe('One two');
  await dialog.getByRole('tab', { name: 'Text' }).click();
  await expect(dialog.getByRole('textbox', { name: 'Text' })).toHaveValue('One two');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  // Lock: typing ends, what was typed kept.
  await select(page, ['a']);
  await clickAt(page, middleOf(await fieldOf(page, 'a'), 0.9));
  await expect(field).toBeFocused();
  await page.keyboard.type('!');
  await floatingOf(page).getByRole('button', { name: 'Lock' }).click();
  await expect(field).toHaveCount(0);
  await expect
    .poll(() => [saved(market, 'a')?.locked, saved(market, 'a')?.style.text.value])
    .toEqual([true, 'One two!']);
  // Remove: typing ends with the line.
  await typeAtAddText(page, 'b', away);
  await page.keyboard.type('gone');
  await floatingOf(page).getByRole('button', { name: 'Remove' }).click();
  await expect(field).toHaveCount(0);
  await expect.poll(() => savedOf(market).map((drawing) => drawing.id)).toEqual(['a']);
});

test('opens a line’s settings at a double-click on its text, typing ended (as a Text’s)', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async ({ bar, price }) => [
    await stored(
      page,
      'a',
      'trend-line',
      [
        [bar(0.3), price(0.4)],
        [bar(0.6), price(0.6)],
      ],
      'Support',
    ),
  ]);
  const middle = middleOf(await fieldOf(page, 'a'));
  await page.mouse.move(middle.x, middle.y, { steps: 4 });
  await page.mouse.dblclick(middle.x, middle.y);
  const dialog = page.getByRole('dialog', { name: 'Trendline' });
  await expect(dialog).toBeVisible();
  await expect(typingField(page)).toHaveCount(0);
  expect((await drawingsState(page)).typing).toBeNull();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  expect((await drawingsOf(page))[0]?.style.text.value).toBe('Support');
});

/**
 * How much more orange (red over blue) each pixel of a screenshot is than in the same clip with the
 * text left out (`under`): the text's ink, with the chart round it counting for nothing.
 */
function orangeInk(png: Buffer, under: Buffer) {
  const image = PNG.sync.read(png);
  const base = PNG.sync.read(under);
  const weights = new Float64Array(image.width * image.height);
  for (let i = 0; i < weights.length; i++) {
    const orange = (image.data[i * 4] ?? 0) - (image.data[i * 4 + 2] ?? 0);
    const without = (base.data[i * 4] ?? 0) - (base.data[i * 4 + 2] ?? 0);
    weights[i] = Math.max(0, orange - without);
  }
  return { weights, width: image.width, height: image.height };
}

/**
 * How far the drawn text's ink lies from the typed text's, along the text (at `angle`) and across
 * it, in device px: the shift that best lays the one on the other, by least squares (the whole
 * pixels first, then the fraction by Gauss and Newton's steps on the typed ink read between its
 * pixels), and the share of the drawn ink still different after it (`residual`). A fit by the
 * ink's edges, not its middle: the page draws a turned text's glyphs a percent or two lighter or
 * heavier than the canvas from one end to the other, which moves the ink's middle along by up to
 * 0.7 device px with every glyph in its place (measured 2026-12-07, 16 px along a sloped line);
 * the fit doesn't see that (0.05 px at most, on the same pictures).
 */
function inkShift(typing: Buffer, drawn: Buffer, under: Buffer, angle: number) {
  const typed = orangeInk(typing, under);
  const { weights: shown, width, height } = orangeInk(drawn, under);
  const at = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < width && y < height ? (typed.weights[y * width + x] ?? 0) : 0;
  // The typed ink at a point between pixels, read bilinearly.
  const read = (x: number, y: number) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    return (
      at(x0, y0) * (1 - fx) * (1 - fy) +
      at(x0 + 1, y0) * fx * (1 - fy) +
      at(x0, y0 + 1) * (1 - fx) * fy +
      at(x0 + 1, y0 + 1) * fx * fy
    );
  };
  // What's left of the drawn ink with the typed ink moved by (dx, dy).
  const left = (dx: number, dy: number) => {
    let sum = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const d = read(x - dx, y - dy) - (shown[y * width + x] ?? 0);
        sum += d * d;
      }
    }
    return sum;
  };
  let dx = 0;
  let dy = 0;
  let least = left(0, 0);
  for (let x = -3; x <= 3; x++) {
    for (let y = -3; y <= 3; y++) {
      const sum = left(x, y);
      if (sum < least) [dx, dy, least] = [x, y, sum];
    }
  }
  for (let round = 0; round < 10; round++) {
    let xx = 0;
    let xy = 0;
    let yy = 0;
    let xr = 0;
    let yr = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const gx = (read(x - dx + 1, y - dy) - read(x - dx - 1, y - dy)) / 2;
        const gy = (read(x - dx, y - dy + 1) - read(x - dx, y - dy - 1)) / 2;
        const r = read(x - dx, y - dy) - (shown[y * width + x] ?? 0);
        xx += gx * gx;
        xy += gx * gy;
        yy += gy * gy;
        xr += gx * r;
        yr += gy * r;
      }
    }
    const det = xx * yy - xy * xy;
    if (det <= 0) break;
    const stepX = (yy * xr - xy * yr) / det;
    const stepY = (xx * yr - xy * xr) / det;
    dx += stepX;
    dy += stepY;
    if (Math.hypot(stepX, stepY) < 0.001) break;
  }
  let ink = 0;
  for (const w of shown) ink += w * w;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return {
    along: dx * cos + dy * sin,
    across: dy * cos - dx * sin,
    residual: left(dx, dy) / Math.max(1, ink),
  };
}

/**
 * A drawing's text typed in on the chart, then drawn by it: the screenshots while it's typed, with
 * the field hidden for a moment (the chart leaves the text typed out, so what shows is the
 * field's), and after Esc; with the field's place and angle.
 */
async function typedThenDrawn(page: Page, id: string) {
  const field = await fieldOf(page, id);
  await select(page, [id]);
  await clickAt(page, middleOf(field));
  await expect(typingField(page)).toBeFocused();
  await page.mouse.move(10, 10);
  const box = boundsOf(field);
  const clip = {
    x: Math.floor(box.left) - 6,
    y: Math.floor(box.top) - 6,
    width: Math.ceil(box.right - box.left) + 12,
    height: Math.ceil(box.bottom - box.top) + 12,
  };
  const typing = await page.screenshot({ clip, caret: 'hide' });
  const area = typingField(page);
  await area.evaluate((element) => element.style.setProperty('opacity', '0'));
  const under = await page.screenshot({ clip, caret: 'hide' });
  await area.evaluate((element) => element.style.removeProperty('opacity'));
  await page.keyboard.press('Escape');
  await expect(typingField(page)).toHaveCount(0);
  await settle(page);
  const drawn = await page.screenshot({ clip, caret: 'hide' });
  return { field, box, typing, under, drawn };
}

/**
 * The text typed and the text drawn on the same pixels, so nothing moves when typing ends: their
 * ink's edges the same within a pixel, and the shift that best lays the one on the other under a
 * quarter of a device px along the text and across it. The page lays the field out at its pixel
 * ratio and the chart's canvas at its size, so the font's height rounds differently in each, a
 * device px or more apart at some sizes (measured 2026-12-07, Inter at 2×: 14 px text 2 device px
 * lower in the field, 10 and 24 px 1 lower, 16 px 1 higher), which the edges alone, within a
 * pixel, don't catch; and the page puts a turned box's own place on a whole device px, up to half
 * of one off. What was measured goes in the test's annotations.
 */
function expectSamePixels(
  label: string,
  { field, box, typing, under, drawn }: Awaited<ReturnType<typeof typedThenDrawn>>,
): void {
  const a = ink(typing);
  const b = ink(drawn);
  const { along, across, residual } = inkShift(typing, drawn, under, field.angle);
  const round = (n: number) => Math.round(n * 100) / 100;
  test.info().annotations.push({
    type: 'ink',
    description: JSON.stringify({
      label,
      typing: a,
      drawn: b,
      under: ink(under).count,
      along: round(along),
      across: round(across),
      residual: round(residual),
    }),
  });
  expect(ink(under).count, label).toBe(0);
  expect(a.count, label).toBeGreaterThan(50);
  for (const side of ['left', 'right', 'top', 'bottom'] as const) {
    expect(
      Math.abs(a[side] - b[side]),
      `${label}, ${side}: ${JSON.stringify({ a, b, box })}`,
    ).toBeLessThanOrEqual(1);
  }
  expect(Math.abs(along), `${label}, along the text`).toBeLessThanOrEqual(0.25);
  expect(Math.abs(across), `${label}, across the text`).toBeLessThanOrEqual(0.25);
}

/**
 * The lines, and a shape, whose typed text is checked against the text the chart draws, pixel by
 * pixel, at a size given.
 */
const INK_CASES: {
  name: string;
  make: (page: Page, at: Spots, size: number) => Promise<Drawing>;
}[] = [
  {
    name: 'a sloped trend line’s, over it',
    make: (page, { bar, price }, size) =>
      stored(
        page,
        'l',
        'trend-line',
        [
          [bar(0.3), price(0.35)],
          [bar(0.6), price(0.6)],
        ],
        'Typed here',
        withText({ size, color: '#FF9800' }),
      ),
  },
  {
    name: 'a horizontal line’s, on it',
    make: (page, { bar, price }, size) =>
      stored(
        page,
        'l',
        'horizontal-line',
        [[bar(0.2), price(0.5)]],
        'Typed here',
        withText({ size, color: '#FF9800' }),
      ),
  },
  {
    name: 'a vertical line’s, read upwards on it',
    make: (page, { bar, price }, size) =>
      stored(
        page,
        'l',
        'vertical-line',
        [[bar(0.5), price(0.2)]],
        'Typed here',
        withText({ size, color: '#FF9800' }),
      ),
  },
  {
    name: 'a vertical line’s, level right of it',
    make: (page, { bar, price }, size) =>
      stored(
        page,
        'l',
        'vertical-line',
        [[bar(0.5), price(0.2)]],
        'Typed here',
        withText({ size, color: '#FF9800', orientation: 'horizontal', alignH: 'right' }),
      ),
  },
  {
    // A shape's field has no box of its own either, as a line's (D5a): the same room round its
    // lines keeps its descenders whole.
    name: 'a rectangle’s, in it',
    make: (page, { bar, price }, size) =>
      stored(
        page,
        'l',
        'rectangle',
        [
          [bar(0.3), price(0.65)],
          [bar(0.55), price(0.4)],
        ],
        'Typed here',
        withText({ size, color: '#FF9800' }),
      ),
  },
];

// 14 px: the lines' own size (and a Text's); 20 px: a size where the page and the canvas round
// the font's height alike on this machine and on the Mac.
for (const size of [14, 20]) {
  for (const { name, make } of INK_CASES) {
    test(`lays the field over the text the chart draws, ${name}, at ${size} px: nothing moves when typing ends`, async ({
      page,
      market,
    }) => {
      await withDrawings(page, market, async (at) => [await make(page, at, size)]);
      expectSamePixels(`${size} px`, await typedThenDrawn(page, 'l'));
    });
  }
}

test('lays the field over the text the chart draws at every size the Size menu has, on a horizontal line', async ({
  page,
  market,
}) => {
  // Ten horizontal lines one over another, each line's text at a size of its own, far enough apart
  // that each one's text is alone in its clip.
  await withDrawings(page, market, async ({ bar, price }) => [
    ...(await Promise.all(
      TEXT_SIZES.map((size, i) =>
        stored(
          page,
          `h${size}`,
          'horizontal-line',
          [[bar(0.5), price(0.82 - i * 0.075)]],
          'Typed here',
          withText({ size, color: '#FF9800' }),
        ),
      ),
    )),
  ]);
  for (const size of TEXT_SIZES) {
    expectSamePixels(`a horizontal line’s at ${size} px`, await typedThenDrawn(page, `h${size}`));
  }
});

test('lays the field over the text the chart draws at every size the Size menu has, along a sloped line', async ({
  page,
  market,
}) => {
  // Ten sloped trend lines in two columns, each line's text at a size of its own, alone in its clip.
  await withDrawings(page, market, async ({ bar, price }) => [
    ...(await Promise.all(
      TEXT_SIZES.map((size, i) => {
        const left = 0.06 + (i % 2) * 0.46;
        const top = 0.8 - Math.floor(i / 2) * 0.16;
        return stored(
          page,
          `s${size}`,
          'trend-line',
          [
            [bar(left), price(top)],
            [bar(left + 0.2), price(top - 0.08)],
          ],
          'Typed here',
          withText({ size, color: '#FF9800' }),
        );
      }),
    )),
  ]);
  for (const size of TEXT_SIZES) {
    expectSamePixels(`a sloped line’s at ${size} px`, await typedThenDrawn(page, `s${size}`));
  }
});

/**
 * Where a text's letters are, in device px: each pixel's share of the text's color over what's
 * under it, from a screenshot with the text and one without it (`under`), over a box of page px.
 * The rows the color fills (`filled`: over 0.9 of it); the foot of the last one, then the share
 * of the next row, its edge partly over it (`foot`, down the page); and the right edge of the last
 * column it fills, the same way (`right`, across it). The text is "HI": its letters stand on the
 * baseline, and the I's right side is straight.
 */
function inkOf(
  png: Buffer,
  under: Buffer,
  color: [number, number, number],
  box: { left: number; top: number; right: number; bottom: number },
) {
  const image = PNG.sync.read(png);
  const base = PNG.sync.read(under);
  const top = Math.round(box.top * 2);
  const left = Math.round(box.left * 2);
  const rows: number[] = [];
  const columns: number[] = [];
  for (let y = top; y < Math.round(box.bottom * 2); y++) {
    let most = 0;
    for (let x = left; x < Math.round(box.right * 2); x++) {
      const i = (y * image.width + x) * 4;
      let along = 0;
      let length = 0;
      for (let c = 0; c < 3; c++) {
        const was = base.data[i + c] ?? 0;
        const towards = (color[c] as number) - was;
        along += ((image.data[i + c] ?? 0) - was) * towards;
        length += towards * towards;
      }
      const share = length > 0 ? along / length : 0;
      most = Math.max(most, share);
      columns[x - left] = Math.max(columns[x - left] ?? 0, share);
    }
    rows.push(most);
  }
  // The far edge of the last share over 0.9, the next one's share past it.
  const edge = (shares: number[], from: number) => {
    let last = -1;
    shares.forEach((share, i) => {
      if (share > 0.9) last = i;
    });
    const partly = Math.min(1, Math.max(0, shares[last + 1] ?? 0));
    return last < 0 ? null : from + last + 1 + partly;
  };
  return {
    filled: rows.filter((share) => share > 0.9).length,
    foot: edge(rows, top),
    right: edge(columns, left),
  };
}

test('draws a channel’s, an Arrow marker’s and an Arrow mark’s text on a text field’s baseline, as a line’s', async ({
  page,
  market,
}) => {
  // Every drawing's text is drawn by one rule, its lines at a text field's baseline: the lines'
  // since typing on lines (7 December), and now a channel's, an Arrow marker's and an Arrow mark's,
  // which TradingView doesn't type on (docs/SPEC.md §11 item 302). At 20 px the rule before, from
  // the top of the font's letter box, put them a px higher, with Inter here and SF Pro on the Mac.
  // Along their lines they stay where they were: each text's right edge is checked too.
  const look = (more: Partial<DrawingText> = {}) =>
    withText({ value: 'HI', size: 20, color: '#FF9800', ...more });
  const level = (from: number, to: number, at: number): [number, number][] => [
    [from, at],
    [to, at],
  ];
  await withDrawings(page, market, async ({ bar, price }) => [
    // Two trend lines, drawn from their fields before too: the measures, plain and bold.
    await stored(
      page,
      'line',
      'trend-line',
      level(bar(0.08), bar(0.28), price(0.85)),
      'HI',
      look(),
    ),
    await stored(
      page,
      'bold',
      'trend-line',
      level(bar(0.08), bar(0.28), price(0.6)),
      'HI',
      look({ bold: true }),
    ),
    await stored(
      page,
      'channel',
      'parallel-channel',
      [...level(bar(0.36), bar(0.56), price(0.7)), [bar(0.46), price(0.55)]],
      'HI',
      look(),
    ),
    await stored(
      page,
      'over',
      'parallel-channel',
      [...level(bar(0.62), bar(0.9), price(0.8)), [bar(0.76), price(0.65)]],
      'HI',
      look({ alignV: 'top', alignH: 'right' }),
    ),
    await stored(
      page,
      'marker',
      'arrow-marker',
      level(bar(0.72), bar(0.9), price(0.3)),
      'HI',
      look(),
    ),
    await stored(page, 'mark', 'arrow-mark-up', [[bar(0.2), price(0.35)]], 'HI', look()),
  ]);
  const line = await fieldOf(page, 'line');
  const boldLine = await fieldOf(page, 'bold');
  // A channel's handles: its first line's ends, then the other line's (here the lower one).
  const [, , lower] = (await shapeOf(page, 'channel')).handles;
  const [overStart, overEnd] = (await shapeOf(page, 'over')).handles;
  const [tail] = (await shapeOf(page, 'marker')).handles;
  const [tip] = (await shapeOf(page, 'mark')).handles;
  if (!lower || !overStart || !overEnd || !tail || !tip) {
    throw new Error('A drawing has no handles');
  }
  // The field's baseline, down from its top: the font's ascent and descent as the canvas gives
  // them, whole, centred in the line, the room over them rounded down (paint.ts, fieldBaseline);
  // and "HI"'s width, as the canvas measures it.
  const family = darkTheme.font.family;
  const metricsOf = (font: string) =>
    page.evaluate(
      ([font, height]) => {
        const ctx = document.createElement('canvas').getContext('2d');
        if (!ctx) return { baseline: 0, width: 0 };
        ctx.font = font;
        const metrics = ctx.measureText(' ');
        const ascent = Math.round(metrics.fontBoundingBoxAscent);
        const descent = Math.round(metrics.fontBoundingBoxDescent);
        const baseline = Math.floor((height - (ascent + descent)) / 2) + ascent;
        return { baseline, width: ctx.measureText('HI').width };
      },
      [font, 20] as const,
    );
  const plain = await metricsOf(`20px ${family}`);
  const bold = await metricsOf(`bold 20px ${family}`);
  const pad = 20 / 3;
  // Each text's lines' block top, the right edge of its letters' advance, and a box round its
  // letters clear of its drawing's own parts: a line's from its field; a channel's under its
  // lower line from its left end, a third of its size in (a new channel's: TradingView's
  // labelVertAlign bottom, labelHorzAlign left), or over its upper line at its right end; an
  // Arrow marker's left of its tail, centred down on it, pointing right, lined up towards it
  // (MARKER_TEXT_GAP 10 px beside it, and the box's padding); an Arrow mark up's under its tip,
  // centred (MARK_TEXT_GAP 20 px). The Arrow marker's is bold, as TradingView's.
  const cases = [
    {
      name: 'the trend line’s',
      bold: false,
      top: line.top,
      advance: line.left + line.width,
      at: { x: line.left + line.width / 2, y: line.top + 10 },
    },
    {
      name: 'the bold trend line’s',
      bold: true,
      top: boldLine.top,
      advance: boldLine.left + boldLine.width,
      at: { x: boldLine.left + boldLine.width / 2, y: boldLine.top + 10 },
    },
    {
      name: 'the channel’s, under it (as a new one’s)',
      bold: false,
      top: lower.y + pad,
      advance: lower.x + pad + plain.width,
      at: { x: lower.x + pad + 10, y: lower.y + pad + 10 },
    },
    {
      name: 'the channel’s, over it at its right',
      bold: false,
      top: overStart.y - pad - 20,
      advance: overEnd.x - pad,
      at: { x: overEnd.x - pad - 10, y: overStart.y - pad - 10 },
    },
    {
      name: 'the Arrow marker’s',
      bold: true,
      top: tail.y - 10,
      advance: tail.x - 10 - pad,
      at: { x: tail.x - 40, y: tail.y },
    },
    {
      name: 'the Arrow mark’s',
      bold: false,
      top: tip.y + 20 + pad,
      advance: tip.x + plain.width / 2,
      at: { x: tip.x, y: tip.y + 20 + pad + 12 },
    },
  ];
  await page.mouse.move(2, 2);
  await settle(page);
  const shown = await page.screenshot({ caret: 'hide' });
  await select(page, ['line', 'bold', 'channel', 'over', 'marker', 'mark']);
  await page.keyboard.press('Delete');
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(0);
  await settle(page);
  const under = await page.screenshot({ caret: 'hide' });
  const inks = cases.map(({ at }) =>
    inkOf(shown, under, [255, 152, 0], {
      left: at.x - 30,
      right: at.x + 30,
      top: at.y - 14,
      bottom: at.y + 14,
    }),
  );
  // How far the I's right side is short of its advance's edge, its side bearing, plain and bold:
  // the trend lines', drawn from their fields before too.
  const bearingOf = (i: number) => (inks[i]?.right ?? 0) - (cases[i]?.advance ?? 0) * 2;
  const bearing = { plain: bearingOf(0), bold: bearingOf(1) };
  cases.forEach(({ name, bold: isBold, top, advance }, i) => {
    const { filled, foot, right } = inks[i] ?? { filled: 0, foot: null, right: null };
    const want = (top + (isBold ? bold : plain).baseline) * 2;
    const across = (right ?? 0) - advance * 2 - (isBold ? bearing.bold : bearing.plain);
    test.info().annotations.push({
      type: 'ink',
      description: JSON.stringify({
        name,
        filled,
        foot,
        want,
        right,
        advance: advance * 2,
        across,
      }),
    });
    // The letters' height filled (over 12 px of their 14), their feet on the field's baseline
    // within the rows a pixel's edge can fall on, and their right edge where it was; every case
    // checked, each reported.
    expect.soft(filled, name).toBeGreaterThan(24);
    expect
      .soft(Math.abs((foot ?? 0) - want), `${name}: ${foot} for ${want}`)
      .toBeLessThanOrEqual(0.75);
    expect
      .soft(Math.abs(across), `${name}: its right edge ${across} px off`)
      .toBeLessThanOrEqual(0.75);
  });
  test.info().annotations.push({ type: 'bearing', description: JSON.stringify(bearing) });
});

test('shows the T between the line color and the thickness on all eight lines, and colors the text typed', async ({
  page,
  market,
}) => {
  const { at } = await withDrawings(page, market, async (spots) => [
    ...(await eight(page, spots)),
    await stored(
      page,
      'with-text',
      'trend-line',
      [
        [spots.bar(0.35), spots.price(0.6)],
        [spots.bar(0.5), spots.price(0.66)],
      ],
      'Up',
    ),
  ]);
  // TradingView's images of 8 to 19 September 2025: a line's T, with text or without. A line that
  // takes an alert has Add alert between Settings and Lock (D6b); the info line and the Arrow
  // take none.
  const want = (id: string) => [
    'Templates',
    'Line color',
    'Text color',
    'Line thickness',
    'Line style',
    'Settings',
    ...(id === 'info-line' || id === 'arrow' ? [] : ['Add alert']),
    'Lock',
    'Remove',
    'More',
  ];
  for (const id of [...LINES, 'with-text']) {
    await select(page, [id]);
    await expect.poll(() => floatingNames(page), id).toEqual(want(id));
  }
  // Its color chosen while typing goes on the text; Esc closes the colors first, the typing
  // going on, then ends it.
  await typeAtAddText(page, 'trend-line', await at(0.42, 0.2));
  await floatingOf(page).getByRole('button', { name: 'Text color' }).click();
  await page.getByRole('button', { name: '#F23645' }).click();
  await page.keyboard.press('Escape');
  await expect(typingField(page)).toBeFocused();
  await page.keyboard.type('Red');
  await page.keyboard.press('Escape');
  await expect(typingField(page)).toHaveCount(0);
  await expect
    .poll(() => saved(market, 'trend-line')?.style.text)
    .toMatchObject({ value: 'Red', color: '#F23645' });
  // The line keeps its own color.
  expect(saved(market, 'trend-line')?.style.color).toBe('#2962FF');
});

test('sets a vertical line’s Text orientation under its Text alignment, kept in a template', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async ({ bar, price }) => [
    await stored(page, 'v', 'vertical-line', [[bar(0.5), price(0.25)]], 'Halving'),
    await stored(page, 't', 'trend-line', [
      [bar(0.1), price(0.3)],
      [bar(0.3), price(0.4)],
    ]),
  ]);
  // Read upwards along it at first: TradingView's default, Vertical.
  expect((await fieldOf(page, 'v')).angle).toBeCloseTo(-Math.PI / 2, 3);
  await select(page, ['v']);
  await floatingOf(page).getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog', { name: 'Vertical line' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('tab', { name: 'Text' }).click();
  const panel = dialog.getByRole('tabpanel');
  const orientation = panel.getByRole('button', { name: 'Text orientation' });
  await expect(orientation).toHaveText('Vertical');
  // Under the alignment's row, as wide as its first drop-down and lined up with it (TradingView's
  // image of 19 September 2025).
  const alignment = await panel.getByRole('button', { name: 'Vertical alignment' }).boundingBox();
  const row = await orientation.boundingBox();
  if (!alignment || !row) throw new Error('The rows are not shown');
  expect(row.y).toBeGreaterThan(alignment.y + alignment.height - 1);
  expect(row.x).toBeCloseTo(alignment.x, 0);
  expect(row.width).toBeCloseTo(alignment.width, 0);
  await orientation.click();
  await expect(page.getByRole('option')).toHaveText(['Horizontal', 'Vertical']);
  await page.getByRole('option', { name: 'Horizontal', exact: true }).click();
  await expect(orientation).toHaveText('Horizontal');
  // At once on the chart: level, centred on the line (Center), the line cut round it.
  await expect.poll(async () => (await fieldOf(page, 'v')).angle).toBe(0);
  expect((await fieldOf(page, 'v')).gap).not.toBeNull();
  // Kept in a template, without its text.
  await dialog.getByRole('button', { name: 'Template' }).click();
  const menu = page.getByRole('menu', { name: 'Template' });
  await menu.getByRole('menuitem', { name: 'Save drawing template as…' }).click();
  const naming = page.getByRole('dialog', { name: 'Save drawing template as' });
  await naming.getByRole('textbox', { name: 'Template name' }).fill('Level');
  await naming.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => market.templateSaves.at(-1)?.tool).toBe('vertical-line');
  const templates = (market.templateSaves.at(-1)?.templates ?? []) as {
    name: string;
    style: DrawingStyle;
  }[];
  const [template] = templates;
  expect(template?.name).toBe('Level');
  expect(template?.style.text).toMatchObject({ orientation: 'horizontal', value: '' });
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await expect.poll(() => saved(market, 'v')?.style.text.orientation).toBe('horizontal');
  // A trend line's Text tab has no such row.
  await select(page, ['t']);
  await floatingOf(page).getByRole('button', { name: 'Settings' }).click();
  const trend = page.getByRole('dialog', { name: 'Trendline' });
  await trend.getByRole('tab', { name: 'Text' }).click();
  await expect(
    trend.getByRole('tabpanel').getByRole('button', { name: 'Vertical alignment' }),
  ).toBeVisible();
  await expect(trend.getByRole('button', { name: 'Text orientation' })).toHaveCount(0);
});

test('lays a vertical line’s level text left of it, centred on it or right of it, at the pane’s top, middle or bottom', async ({
  page,
  market,
}) => {
  const level = (alignH: DrawingText['alignH'], alignV: DrawingText['alignV']) =>
    withText({ orientation: 'horizontal', alignH, alignV });
  await withDrawings(page, market, async ({ bar, price }) => [
    await stored(
      page,
      'l',
      'vertical-line',
      [[bar(0.25), price(0.5)]],
      'Top left',
      level('left', 'top'),
    ),
    await stored(
      page,
      'c',
      'vertical-line',
      [[bar(0.5), price(0.25)]],
      'Middle',
      level('center', 'middle'),
    ),
    await stored(
      page,
      'r',
      'vertical-line',
      [[bar(0.75), price(0.5)]],
      'Bottom right',
      level('right', 'bottom'),
    ),
  ]);
  const origin = await paneOrigin(page);
  const { paneHeight } = await chartState(page);
  // A third of its 14 px from the pane's edge; beside the line a third of its size and 5 px off
  // it (the capture's layout, TradingView's blog GIF of 16 April 2020; provisional, §11 item 300).
  const pad = 14 / 3;
  const place = async (id: string) => {
    const { field, handles } = await shapeOf(page, id);
    if (!field || !handles[0]) throw new Error(`Drawing ${id} has no text`);
    expect(field.angle, id).toBe(0);
    return { field, x: handles[0].x };
  };
  const left = await place('l');
  expect(left.field.left + left.field.width).toBeCloseTo(left.x - 5 - pad, 1);
  expect(left.field.top).toBeCloseTo(origin.y + pad, 1);
  expect(left.field.gap).toBeNull();
  const centre = await place('c');
  expect(centre.field.left + centre.field.width / 2).toBeCloseTo(centre.x, 1);
  expect(centre.field.top + centre.field.height / 2).toBeCloseTo(origin.y + paneHeight / 2, 1);
  // The line left out over it and a third of its size more each way.
  const [from, to] = centre.field.gap ?? [];
  expect(from?.x).toBeCloseTo(centre.x, 3);
  expect(from?.y).toBeCloseTo(centre.field.top - pad, 3);
  expect(to?.x).toBeCloseTo(centre.x, 3);
  expect(to?.y).toBeCloseTo(centre.field.top + centre.field.height + pad, 3);
  const right = await place('r');
  expect(right.field.left).toBeCloseTo(right.x + 5 + pad, 1);
  expect(right.field.top + right.field.height).toBeCloseTo(origin.y + paneHeight - pad, 1);
});

test('loads an older vertical line’s text read upwards along it, as Vertical', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async ({ bar, price }) => {
    const drawing = await stored(page, 'old', 'vertical-line', [[bar(0.5), price(0.25)]], 'Old');
    // As a file from before protocol 24 holds it: no orientation.
    const { orientation: _, ...text } = drawing.style.text;
    return [{ ...drawing, style: { ...drawing.style, text: text as DrawingText } }];
  });
  expect((await drawingsOf(page))[0]?.style.text.orientation).toBe('vertical');
  expect((await fieldOf(page, 'old')).angle).toBeCloseTo(-Math.PI / 2, 3);
});

test('typing on a line among two hundred lines with text keeps every task short', {
  tag: '@speed',
}, async ({ page, market }) => {
  await openChart(page);
  const { bar, price, at } = await spots(page);
  const many: Drawing[] = [];
  for (let i = 0; i < 200; i++) {
    const x = 0.04 + (i % 20) * 0.042;
    const y = 0.12 + Math.floor(i / 20) * 0.075;
    many.push(
      await stored(
        page,
        `l${i}`,
        'trend-line',
        [
          [bar(x), price(y)],
          [bar(x + 0.03), price(y + 0.03)],
        ],
        i === 0 ? '' : `Line ${i}`,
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
  await typeAtAddText(page, 'l0', await at(0.5, 0.05));
  await page.keyboard.type('Typed among two hundred lines, one key at a time', { delay: 20 });
  await page.keyboard.press('Escape');
  await expect
    .poll(() => saved(market, 'l0')?.style.text.value)
    .toBe('Typed among two hundred lines, one key at a time');
  await settle(page);
  const tasks = await page.evaluate(() => (window as unknown as { tasks: number[] }).tasks);
  test.info().annotations.push({ type: 'long tasks', description: tasks.join(', ') || 'none' });
  expect(Math.max(0, ...tasks), `long tasks: ${tasks.join(', ')}`).toBeLessThan(100);
});
