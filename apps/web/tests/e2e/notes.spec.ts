import type { Locator, Page } from '@playwright/test';
import { type Bar, type Drawing, type DrawingTool, newDrawing } from '@tradingnerd/core';
import { PNG } from 'pngjs';
import {
  chartBars,
  chartCall,
  chartPriceLabel,
  chartState,
  expect,
  openChart,
  paneOrigin,
  settle,
  test,
} from './fixtures';

/**
 * The notes, milestone D5b (docs/SPEC.md §5.27): the Annotation group's "Text and notes" section
 * after the Text (Note, Price note, Pin, Callout, Comment, Price label, Flag mark); each placed as
 * TradingView places it, the Note and Callout typed in at once, a Comment typed in where its text
 * is clicked, a Pin's text set in its settings and shown in its box while it's hovered or
 * selected; a Callout's box moved alone; each one's settings tabs and floating toolbar; a Note's
 * and a Price note's line, dot, box and label behind the candles, as every drawing; each drawn
 * at TradingView's sizes (docs/SPEC.md §7.8); many notes while one is typed in.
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

interface NoteDebug {
  leader: { from: Pt; to: Pt } | null;
  frames: (Box | null)[];
  price: string | null;
  tip: (Box & { lines: string[] }) | null;
}

interface DrawingsDebug {
  drawings: Drawing[];
  selection: string[];
  settings: { tool: string | null };
  typing: string | null;
  shapes: {
    id: string;
    pane: number;
    points: (Pt | null)[];
    shownHandles: Pt[];
    field: {
      left: number;
      top: number;
      width: number;
      height: number;
      lines: string[];
      placeholder: boolean;
    } | null;
    note: NoteDebug | null;
  }[];
}

type DebugChart = {
  debugDrawings(): DrawingsDebug;
  selectDrawings(ids: string[]): void;
  setSeriesHidden(hidden: boolean): void;
  setDrawingSettings(settings: { hideAll: boolean }): void;
};

type DebugWindow = { __tradingNerd?: { chart: DebugChart | null } };

async function drawingsState(page: Page): Promise<DrawingsDebug> {
  const state = await page.evaluate(
    () => (window as unknown as DebugWindow).__tradingNerd?.chart?.debugDrawings() ?? null,
  );
  if (!state) throw new Error('The chart is not mounted');
  return state;
}

const drawingsOf = async (page: Page) => (await drawingsState(page)).drawings;

/** A note as the chart lays it out on the price pane, in page px. */
async function noteOf(page: Page, id: string) {
  const origin = await paneOrigin(page);
  const shape = (await drawingsState(page)).shapes.find((s) => s.id === id && s.pane === 0);
  if (!shape?.note) throw new Error(`Note ${id} isn't shown`);
  const move = (p: Pt) => ({ x: origin.x + p.x, y: origin.y + p.y });
  const box = (b: Box) => ({
    left: origin.x + b.left,
    top: origin.y + b.top,
    right: origin.x + b.right,
    bottom: origin.y + b.bottom,
  });
  const { note, field } = shape;
  return {
    points: shape.points.map((p) => (p ? move(p) : null)),
    shownHandles: shape.shownHandles.map(move),
    field: field && { left: origin.x + field.left, top: origin.y + field.top, lines: field.lines },
    leader: note.leader && { from: move(note.leader.from), to: move(note.leader.to) },
    frames: note.frames.map((frame) => frame && box(frame)),
    price: note.price,
    tip: note.tip && { ...box(note.tip), lines: note.tip.lines },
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
const floating = (page: Page) => page.getByRole('toolbar', { name: 'Drawing toolbar' });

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

/** The notes, as TradingView's menu names them, in its order (its image of spring 2026). */
const NOTES: [DrawingTool, string][] = [
  ['note', 'Note'],
  ['price-note', 'Price note'],
  ['pin', 'Pin'],
  ['callout', 'Callout'],
  ['comment', 'Comment'],
  ['price-label', 'Price label'],
  ['flag-mark', 'Flag mark'],
];

/**
 * The Annotation menu's rows: the Text, the notes, the Table after the Pin and the Signpost after
 * the Price label (D5c, table.spec.ts and signpost.spec.ts), as TradingView's image of spring 2026
 * lists them.
 */
const MENU = [
  'Text',
  'Note',
  'Price note',
  'Pin',
  'Table',
  'Callout',
  'Comment',
  'Price label',
  'Signpost',
  'Flag mark',
];

/** Its Content section's rows after them: the Image alone (D5d2, images.spec.ts). */
const CONTENT = ['Image'];

async function choose(page: Page, name: string): Promise<void> {
  const menu = await openAnnotation(page);
  await menu.getByRole('menuitemradio', { name: new RegExp(`^${name}`) }).click();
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
  text?: string,
  change: (drawing: Drawing) => Drawing = (drawing) => drawing,
): Promise<Drawing> {
  const bars = await chartBars(page);
  const drawing = newDrawing(
    id,
    tool,
    points.map(([bar, price]) => ({ time: (bars[bar] as Bar).time, price })),
  );
  const value = text ?? drawing.style.text.value;
  return change({
    ...drawing,
    style: { ...drawing.style, text: { ...drawing.style.text, value } },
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

/** Where to press to take a note: its box's middle, a Pin's head, a Flag mark's flag. */
async function bodyOf(page: Page, id: string): Promise<Pt> {
  const note = await noteOf(page, id);
  const tool = (await drawingsOf(page)).find((d) => d.id === id)?.tool;
  const [point] = note.points;
  if (!point) throw new Error(`Note ${id} has no point`);
  if (tool === 'pin') return { x: point.x, y: point.y - 24 };
  if (tool === 'flag-mark') return { x: point.x + 9.5, y: point.y - 14 };
  const frame = note.frames.find((f) => f !== null);
  if (!frame) throw new Error(`Note ${id} has no box`);
  return { x: (frame.left + frame.right) / 2, y: (frame.top + frame.bottom) / 2 };
}

/** The floating toolbar's buttons, by name. */
const toolbarNames = (page: Page) =>
  floating(page)
    .getByRole('button')
    .evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label')));

/** The bars and the drawings hidden or shown for a moment, for a picture with and without. */
async function hide(page: Page, what: { bars?: boolean; drawings?: boolean }): Promise<void> {
  await page.evaluate(({ bars, drawings }) => {
    const chart = (window as unknown as DebugWindow).__tradingNerd?.chart;
    if (!chart) throw new Error('The chart is not mounted');
    if (bars !== undefined) chart.setSeriesHidden(bars);
    if (drawings !== undefined) chart.setDrawingSettings({ hideAll: drawings });
  }, what);
  await settle(page);
}

/** A clip of the page round a box, `pad` px each way, on whole CSS px. */
const clipOf = (box: Box, pad: number) => ({
  x: Math.floor(box.left - pad),
  y: Math.floor(box.top - pad),
  width: Math.ceil(box.right - box.left + 2 * pad),
  height: Math.ceil(box.bottom - box.top + 2 * pad),
});

/**
 * Which device px a drawing changes in a clip: the clip with the drawings and without, each
 * channel more than `threshold` apart (12: a dark box's #2E2E2E against the grid's lines, 28,
 * not its shadow's few levels). Where two grid lines cross (40 or 41), a dark box isn't told
 * from them: 2 device px, too few to change the sizes measured below.
 */
async function footprint(page: Page, clip: ReturnType<typeof clipOf>, threshold = 12) {
  await page.mouse.move(1, 1);
  await settle(page);
  const shown = PNG.sync.read(await page.screenshot({ clip }));
  await hide(page, { drawings: true });
  const without = PNG.sync.read(await page.screenshot({ clip }));
  await hide(page, { drawings: false });
  const { width, height } = shown;
  const mask = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i++) {
    for (let c = 0; c < 3; c++) {
      if (Math.abs((shown.data[i * 4 + c] ?? 0) - (without.data[i * 4 + c] ?? 0)) > threshold) {
        mask[i] = 1;
      }
    }
  }
  const at = (x: number, y: number) => mask[y * width + x] ?? 0;
  /** Each row's count of changed px, and each column's, over a range of the other. */
  const rows = (from = 0, to = width) =>
    Array.from({ length: height }, (_, y) => {
      let n = 0;
      for (let x = from; x < to; x++) n += at(x, y);
      return n;
    });
  const columns = (from = 0, to = height) =>
    Array.from({ length: width }, (_, x) => {
      let n = 0;
      for (let y = from; y < to; y++) n += at(x, y);
      return n;
    });
  /** The first and last index whose count is at least `least`. */
  const span = (counts: number[], least: number) => {
    const first = counts.findIndex((n) => n >= least);
    let last = -1;
    counts.forEach((n, i) => {
      if (n >= least) last = i;
    });
    return { first, last, size: last - first + 1 };
  };
  /** A page px in the clip, in device px. */
  const device = (x: number, y: number) => ({ x: (x - clip.x) * 2, y: (y - clip.y) * 2 });
  return { width, height, at, rows, columns, span, device, shown, without };
}

/** A device px's color, and whether it's a candle's green (#089981) or red (#F23645). */
function colorAt(image: PNG, x: number, y: number) {
  const i = (Math.round(y) * image.width + Math.round(x)) * 4;
  const [r, g, b] = [image.data[i] ?? 0, image.data[i + 1] ?? 0, image.data[i + 2] ?? 0];
  return { r, g, b, candle: (g - r > 80 && g > 100) || (r - g > 100 && r - b > 100) };
}

test('lists the seven notes after the Text, with the Table and the Signpost, in TradingView’s order, each with its icon', async ({
  page,
}) => {
  await openChart(page);
  const menu = await openAnnotation(page);
  await expect(menu.getByRole('heading')).toHaveText(['Text and notes', 'Content']);
  const rows = menu.getByRole('menuitemradio');
  await expect(rows).toHaveCount(MENU.length + CONTENT.length);
  expect(await rows.evaluateAll((items) => items.map((i) => (i.textContent ?? '').trim()))).toEqual(
    [...MENU, ...CONTENT],
  );
  // Each row has its icon: a drawing of its own, none the same as another's.
  const icons = await rows.evaluateAll((items) =>
    items.map((i) => i.querySelector('svg')?.innerHTML ?? ''),
  );
  expect(icons.every((icon) => icon.length > 0)).toBe(true);
  expect(new Set(icons).size).toBe(MENU.length + CONTENT.length);
  await page.keyboard.press('Escape');
  for (const [tool, name] of NOTES) {
    await choose(page, name);
    await expect.poll(async () => (await drawingsState(page)).settings.tool).toBe(tool);
    await expect(toolbarOf(page).getByRole('button', { name, exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  }
});

test('places a Note with two clicks and types it at once, its box on its line’s side, kept once typed', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { at } = await spots(page);
  await choose(page, 'Note');
  const first = await at(0.3, 0.3);
  const second = await at(0.34, 0.6);
  await clickAt(page, first);
  await clickAt(page, second);
  const field = typingField(page);
  await expect(field).toBeFocused();
  await expect(field).toHaveAttribute('placeholder', 'Add text');
  const [made] = await drawingsOf(page);
  expect(made?.tool).toBe('note');
  await expect.poll(async () => (await drawingsState(page)).settings.tool).toBeNull();
  await settle(page);
  expect(savedOf(market)).toEqual([]);
  await page.keyboard.type('Hello there!');
  await page.keyboard.press('Escape');
  await expect(field).toHaveCount(0);
  await expect.poll(() => savedOf(market)[0]?.style.text.value).toBe('Hello there!');
  expect(savedOf(market)[0]?.points).toHaveLength(2);
  // Its line runs up and right, steeper than 45°: the box stands over its second point, centred
  // on it (TradingView's images of a Note, 2024 and 2025), its line from the first point to it.
  const note = await noteOf(page, made?.id ?? '');
  const box = note.frames[0];
  if (!box) throw new Error('The Note has no box');
  expect(box.bottom).toBeCloseTo(second.y, 0);
  expect((box.left + box.right) / 2).toBeCloseTo(second.x, 0);
  expect(box.bottom - box.top).toBe(26);
  expect(note.leader?.from.x).toBeCloseTo(first.x, 0);
  expect(note.leader?.from.y).toBeCloseTo(first.y, 0);
  expect(note.field?.lines).toEqual(['Hello there!']);
  // Selected still, a handle at each point.
  expect((await drawingsState(page)).selection).toEqual([made?.id]);
  expect(note.shownHandles).toHaveLength(2);
});

for (const [tool, name] of NOTES.filter(([t]) => t === 'note' || t === 'callout')) {
  test(`leaves nothing of a ${name} clicked away from before anything is typed`, async ({
    page,
    market,
  }) => {
    await openChart(page);
    const { at } = await spots(page);
    await choose(page, name);
    await clickAt(page, await at(0.3, 0.3));
    await clickAt(page, await at(0.36, 0.55));
    await expect(typingField(page)).toBeFocused();
    expect((await drawingsOf(page))[0]?.tool).toBe(tool);
    await clickAt(page, await at(0.75, 0.2));
    await expect(typingField(page)).toHaveCount(0);
    await expect.poll(async () => (await drawingsOf(page)).length).toBe(0);
    await settle(page);
    expect(savedOf(market)).toEqual([]);
    await page.keyboard.press('ControlOrMeta+z');
    expect(await drawingsOf(page)).toEqual([]);
  });
}

test('places a Price note with two clicks, its label its first point’s price as the scale writes it', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { at } = await spots(page);
  await choose(page, 'Price note');
  await clickAt(page, await at(0.3, 0.3));
  await clickAt(page, await at(0.36, 0.55));
  // Kept at once, with no typing.
  await expect.poll(() => savedOf(market).map((d) => d.tool)).toEqual(['price-note']);
  await expect(typingField(page)).toHaveCount(0);
  const [saved] = savedOf(market);
  const note = await noteOf(page, saved?.id ?? '');
  expect(note.price).toBe(await chartPriceLabel(page, saved?.points[0]?.price ?? 0));
  // Its label 24 px high from its border's middle to its middle: 26 outside its 2 px border, as
  // TradingView's image of a Price note shows (2026).
  const label = note.frames[0];
  expect(label && label.bottom - label.top).toBe(24);
});

test('places a Pin with one click, its text box shown while it’s hovered or selected, its text set in its settings', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { at } = await spots(page);
  await choose(page, 'Pin');
  await clickAt(page, await at(0.4, 0.4));
  await expect.poll(() => savedOf(market).map((d) => d.tool)).toEqual(['pin']);
  await expect(typingField(page)).toHaveCount(0);
  const id = savedOf(market)[0]?.id ?? '';
  // Selected: its box shows "Add text" over it.
  await page.mouse.move(1, 1);
  await expect.poll(async () => (await noteOf(page, id)).tip?.lines).toEqual(['Add text']);
  // Neither selected nor hovered: no box.
  await clickAt(page, await at(0.8, 0.15));
  await page.mouse.move(1, 1);
  await expect.poll(async () => (await noteOf(page, id)).tip).toBeNull();
  // Hovered: its box again.
  const head = await bodyOf(page, id);
  await page.mouse.move(head.x, head.y, { steps: 4 });
  await expect.poll(async () => (await noteOf(page, id)).tip?.lines).toEqual(['Add text']);
  // A double-click opens its settings, where its text is typed (its Help Center: "double-click
  // the pin or open its settings to add your custom text").
  await page.mouse.dblclick(head.x, head.y);
  const dialog = page.getByRole('dialog', { name: 'Pin' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('tab', { name: 'Text' }).click();
  await dialog.getByRole('textbox', { name: 'Text' }).fill('Watch this level');
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await expect.poll(() => savedOf(market)[0]?.style.text.value).toBe('Watch this level');
  await page.mouse.move(1, 1);
  await expect.poll(async () => (await noteOf(page, id)).tip?.lines).toEqual(['Watch this level']);
  // Its box stands over it: 236 px wide, its bottom 43 px over the point (TradingView's image of
  // a Pin's text, 2026: 236 × 38, its bottom 43.5 px over the point).
  const pin = await noteOf(page, id);
  const [point] = pin.points;
  if (!pin.tip || !point) throw new Error('The Pin has no box');
  expect(pin.tip.right - pin.tip.left).toBe(236);
  expect(pin.tip.bottom - pin.tip.top).toBe(38);
  expect(point.y - pin.tip.bottom).toBeCloseTo(43, 0);
});

test('anchors a Pin from its floating toolbar: it stays where it is on the pane as the chart scrolls', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async ({ bar, price }) => [
    await stored(page, 'p', 'pin', [[bar(0.5), price(0.4)]]),
  ]);
  await clickAt(page, await bodyOf(page, 'p'));
  await expect(floating(page)).toBeVisible();
  await floating(page).getByRole('button', { name: 'Anchor' }).click();
  await expect.poll(() => savedOf(market)[0]?.anchored).not.toBeNull();
  const before = (await noteOf(page, 'p')).points[0];
  const origin = await paneOrigin(page);
  await page.mouse.move(origin.x + 40, origin.y + 40);
  for (let i = 0; i < 3; i++) await page.mouse.wheel(-400, 0);
  await settle(page);
  const after = (await noteOf(page, 'p')).points[0];
  expect(after?.x).toBeCloseTo(before?.x ?? 0, 1);
  expect(after?.y).toBeCloseTo(before?.y ?? 0, 1);
});

test('places a Callout with two clicks and types it at once; its box moves alone, its pointer staying put', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { at } = await spots(page);
  await choose(page, 'Callout');
  await clickAt(page, await at(0.3, 0.3));
  await clickAt(page, await at(0.36, 0.6));
  await expect(typingField(page)).toBeFocused();
  await page.keyboard.type('Breakout');
  await page.keyboard.press('Escape');
  await expect.poll(() => savedOf(market)[0]?.style.text.value).toBe('Breakout');
  const [saved] = savedOf(market);
  const id = saved?.id ?? '';
  // Selected, a handle on its point only (TradingView's GIF of a Callout, November 2024).
  expect((await noteOf(page, id)).shownHandles).toHaveLength(1);
  const body = await bodyOf(page, id);
  await page.mouse.move(body.x, body.y, { steps: 3 });
  await page.mouse.down();
  await page.mouse.move(body.x + 60, body.y - 30, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => savedOf(market)[0]?.points[1]).not.toEqual(saved?.points[1]);
  expect(savedOf(market)[0]?.points[0]).toEqual(saved?.points[0]);
});

test('places a Comment with one click, with “Text”, typed in where its text is clicked', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { at } = await spots(page);
  await choose(page, 'Comment');
  const point = await at(0.4, 0.4);
  await clickAt(page, point);
  await expect.poll(() => savedOf(market)[0]?.style.text.value).toBe('Text');
  await expect(typingField(page)).toHaveCount(0);
  const id = savedOf(market)[0]?.id ?? '';
  // Its balloon over and right of its point, its point its bottom left corner.
  const box = (await noteOf(page, id)).frames[0];
  expect(box?.left).toBeCloseTo(point.x, 0);
  expect(box?.bottom).toBeCloseTo(point.y, 0);
  // Selected already: a click on its text types in it.
  const text = await bodyOf(page, id);
  await page.mouse.click(text.x, text.y);
  await expect(typingField(page)).toBeFocused();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Maybe?');
  await page.keyboard.press('Escape');
  await expect.poll(() => savedOf(market)[0]?.style.text.value).toBe('Maybe?');
});

test('places a Price label and a Flag mark with one click each', async ({ page, market }) => {
  await openChart(page);
  const { at } = await spots(page);
  await choose(page, 'Price label');
  await clickAt(page, await at(0.3, 0.4));
  await expect.poll(() => savedOf(market).map((d) => d.tool)).toEqual(['price-label']);
  const [label] = savedOf(market);
  expect((await noteOf(page, label?.id ?? '')).price).toBe(
    await chartPriceLabel(page, label?.points[0]?.price ?? 0),
  );
  await clickAt(page, await at(0.8, 0.15));
  await choose(page, 'Flag mark');
  await clickAt(page, await at(0.5, 0.4));
  await expect.poll(() => savedOf(market).map((d) => d.tool)).toEqual(['price-label', 'flag-mark']);
  await expect(typingField(page)).toHaveCount(0);
});

/** Each note's floating toolbar (TradingView's images of a Note's and a Pin's; the rest ours). */
const TOOLBARS: Record<string, string[]> = {
  note: ['Templates', 'Line color', 'Background color', 'Text color'],
  'price-note': ['Templates', 'Line color', 'Text color'],
  pin: ['Templates', 'Line color', 'Text color', 'Font size'],
  callout: ['Templates', 'Line color', 'Background color', 'Text color', 'Font size'],
  comment: ['Templates', 'Background color', 'Text color', 'Font size'],
  'price-label': ['Templates', 'Background color', 'Text color', 'Font size'],
  'flag-mark': ['Templates', 'Line color'],
};

/** Each note's settings: its tabs, and its first tab's controls (TradingView's dialog images). */
const DIALOGS: Record<string, { tabs: string[]; controls: RegExp[] }> = {
  note: {
    tabs: ['Style', 'Text', 'Coordinates', 'Visibility'],
    controls: [/^Label background$/, /^Label border$/, /^Line color:/],
  },
  'price-note': {
    tabs: ['Style', 'Text', 'Coordinates', 'Visibility'],
    controls: [/^Label text color:/, /^Label font size/, /^Label background:/, /^Line color:/],
  },
  pin: { tabs: ['Style', 'Text', 'Coordinates', 'Visibility'], controls: [/^Marker:/] },
  callout: {
    tabs: ['Text', 'Coordinates', 'Visibility'],
    controls: [/^Text color:/, /^Background:/, /^Border:/, /^Text wrap$/],
  },
  comment: {
    tabs: ['Text', 'Coordinates', 'Visibility'],
    controls: [/^Text color:/, /^Font size/, /^Background:/, /^Border:/],
  },
  'price-label': {
    tabs: ['Style', 'Coordinates', 'Visibility'],
    controls: [/^Text color:/, /^Font size/, /^Background:/, /^Border:/],
  },
  'flag-mark': { tabs: ['Style', 'Coordinates', 'Visibility'], controls: [/^Flag:/] },
};

test('gives each note its floating toolbar and its settings, as TradingView’s', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async ({ bar, price }) => [
    await stored(
      page,
      'note',
      'note',
      [
        [bar(0.1), price(0.3)],
        [bar(0.14), price(0.55)],
      ],
      'N',
    ),
    await stored(page, 'price-note', 'price-note', [
      [bar(0.24), price(0.3)],
      [bar(0.28), price(0.55)],
    ]),
    await stored(page, 'pin', 'pin', [[bar(0.4), price(0.4)]]),
    await stored(
      page,
      'callout',
      'callout',
      [
        [bar(0.5), price(0.3)],
        [bar(0.54), price(0.55)],
      ],
      'C',
    ),
    await stored(page, 'comment', 'comment', [[bar(0.64), price(0.4)]]),
    await stored(page, 'price-label', 'price-label', [[bar(0.76), price(0.4)]]),
    await stored(page, 'flag-mark', 'flag-mark', [[bar(0.88), price(0.4)]]),
  ]);
  for (const [tool, name] of NOTES) {
    await page.keyboard.press('Escape');
    await clickAt(page, await bodyOf(page, tool));
    await expect.poll(async () => (await drawingsState(page)).selection).toEqual([tool]);
    await expect(floating(page)).toBeVisible();
    const tail = ['Settings', 'Lock', ...(tool === 'pin' ? ['Anchor'] : []), 'Remove', 'More'];
    expect(await toolbarNames(page), name).toEqual([...(TOOLBARS[tool] ?? []), ...tail]);
    await floating(page).getByRole('button', { name: 'Settings' }).click();
    const dialog = page.getByRole('dialog', { name });
    await expect(dialog).toBeVisible();
    const expected = DIALOGS[tool];
    if (!expected) throw new Error(`No dialog for ${tool}`);
    await expect(dialog.getByRole('tab')).toHaveText(expected.tabs);
    const names = await dialog
      .getByRole('tabpanel')
      .locator('button, input, select, textarea')
      .evaluateAll((items) =>
        items.map((i) => i.getAttribute('aria-label') ?? i.closest('label')?.textContent ?? ''),
      );
    for (const control of expected.controls) {
      expect(
        names.some((n) => control.test(n.trim())),
        `${name}: ${control}`,
      ).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  }
});

test('draws a Note and a Price note behind the candles: line, dot, box and label', async ({
  page,
  market,
}) => {
  /**
   * Each note on a candle with a tall body: its point in the middle of that body, its line level
   * from there through the candles after it, its box from its second point over the next candle
   * that the line's price is inside (the tallest body in its range that has one 8 to 30 bars on).
   */
  const placed: { id: string; bar: number; price: number }[] = [];
  await withDrawings(page, market, async ({ bar }) => {
    const bars = await chartBars(page);
    const body = (i: number) => {
      const b = bars[i] as Bar;
      return { low: Math.min(b.open, b.close), high: Math.max(b.open, b.close) };
    };
    const make = async (id: string, tool: DrawingTool, from: number, to: number) => {
      const tallest = Array.from({ length: to - from + 1 }, (_, i) => from + i).sort(
        (a, b) => body(b).high - body(b).low - (body(a).high - body(a).low),
      );
      for (const first of tallest) {
        const price = (body(first).low + body(first).high) / 2;
        for (let second = first + 8; second <= first + 30; second++) {
          const next = body(second + 1);
          if (next.low < price && price < next.high) {
            placed.push({ id, bar: first, price });
            return stored(
              page,
              id,
              tool,
              [
                [first, price],
                [second, price],
              ],
              tool === 'note' ? 'Over' : undefined,
            );
          }
        }
      }
      throw new Error(`No candles for ${id}`);
    };
    return [
      await make('n', 'note', bar(0.15), bar(0.4)),
      await make('p', 'price-note', bar(0.5), bar(0.7)),
    ];
  });
  for (const { id } of placed) {
    const note = await noteOf(page, id);
    const [p1, p2] = note.points;
    const box = note.frames[0];
    if (!p1 || !p2 || !box) throw new Error(`Note ${id} isn't laid out`);
    const area = { left: p1.x, top: box.top, right: box.right, bottom: box.bottom };
    const print = await footprint(page, clipOf(area, 8));
    // The dot: on the candle's body, the candle drawn over it.
    const dot = print.device(p1.x, p1.y);
    const under = colorAt(print.without, dot.x, dot.y);
    expect(under.candle, `${id}: its point is on a candle`).toBe(true);
    expect(colorAt(print.shown, dot.x, dot.y)).toEqual(under);
    // The line: the candles drawn over it where they are, itself where they aren't. Each pixel's
    // finding gathered, then checked once: an expect per device px, 7,033 in this test, had it
    // take 6.0 s in the cloud, 3.5 s gathered (docs/SPEC.md §9; §11, item 430).
    let covered = 0;
    let visible = 0;
    let candlePx = 0;
    const notOver: string[] = [];
    const row = Math.round(print.device(p1.x, p1.y).y);
    for (let x = Math.ceil(p1.x + 4); x < Math.floor(p2.x - 4); x += 0.5) {
      const column = Math.round(print.device(x, p1.y).x);
      const rows = [row - 2, row - 1, row, row + 1, row + 2];
      const candles = rows.filter((y) => colorAt(print.without, column, y).candle);
      if (candles.length > 0) {
        for (const y of candles) {
          const shown = colorAt(print.shown, column, y);
          const under = colorAt(print.without, column, y);
          if (shown.r !== under.r || shown.g !== under.g || shown.b !== under.b) {
            notOver.push(`${column},${y}`);
          }
          candlePx++;
        }
        covered++;
      } else if (rows.some((y) => print.at(column, y))) {
        visible++;
      }
    }
    expect(covered, `${id}: its line crosses candles`).toBeGreaterThan(3);
    expect(visible, `${id}: its line shows between them`).toBeGreaterThan(10);
    expect(
      notOver.slice(0, 10),
      `${id}: ${notOver.length} of ${candlePx} device px of candles on its line not over it, the first ten`,
    ).toEqual([]);
    // The box or label: every candle over it, as without it, and its own color between them.
    const inner = print.device(box.left + 3, box.top + 3);
    const end = print.device(box.right - 3, box.bottom - 3);
    let over = 0;
    let between = 0;
    const lost: string[] = [];
    for (let y = Math.round(inner.y); y < Math.round(end.y); y++) {
      for (let x = Math.round(inner.x); x < Math.round(end.x); x++) {
        const bare = colorAt(print.without, x, y);
        const drawn = colorAt(print.shown, x, y);
        if (!bare.candle) {
          if (print.at(x, y)) between++;
          continue;
        }
        over++;
        if (drawn.r !== bare.r || drawn.g !== bare.g || drawn.b !== bare.b) lost.push(`${x},${y}`);
      }
    }
    expect(over, `${id}: candles over its box`).toBeGreaterThan(20);
    expect(between, `${id}: its box between them`).toBeGreaterThan(100);
    expect(
      lost.slice(0, 10),
      `${id}: ${lost.length} of ${over} device px of candles on its box not over it, the first ten`,
    ).toEqual([]);
  }
});

test('draws each note at TradingView’s sizes, in device px at 2×', async ({ page, market }) => {
  await withDrawings(page, market, async ({ bar, price }) => [
    await stored(
      page,
      'note',
      'note',
      [
        [bar(0.08), price(0.3)],
        [bar(0.1), price(0.6)],
      ],
      'Hello',
    ),
    await stored(page, 'price-note', 'price-note', [
      [bar(0.2), price(0.3)],
      [bar(0.22), price(0.6)],
    ]),
    await stored(page, 'pin', 'pin', [[bar(0.34), price(0.3)]], 'Pinned'),
    await stored(
      page,
      'callout',
      'callout',
      [
        [bar(0.48), price(0.6)],
        [bar(0.48), price(0.6)],
      ],
      'Callout',
    ),
    await stored(page, 'comment', 'comment', [[bar(0.6), price(0.3)]]),
    await stored(page, 'price-label', 'price-label', [[bar(0.72), price(0.3)]]),
    await stored(page, 'flag-mark', 'flag-mark', [[bar(0.86), price(0.3)]]),
  ]);
  // The bars hidden: only the grid behind the notes.
  await hide(page, { bars: true });
  const sizes: Record<string, unknown> = {};
  // Within a device px of TradingView's number, or as told (`within`).
  const near = (measured: number, expected: number, what: string, within = 1) => {
    sizes[what] = measured;
    expect(
      Math.abs(measured - expected),
      `${what}: ${measured} device px for ${expected}`,
    ).toBeLessThanOrEqual(within);
  };
  // The Note's box, 26 px high (TradingView's image of a Note, 2024: 92 × 26 for "Hello
  // there!" at 14 px), as wide as its box is laid out; its line comes in under it.
  {
    const note = await noteOf(page, 'note');
    const box = note.frames[0];
    if (!box) throw new Error('No box');
    const print = await footprint(page, clipOf(box, 6));
    const height = Math.max(
      ...print.columns().filter((_, x) => {
        const middle = print.device((box.left + box.right) / 2, 0).x;
        return Math.abs(x - middle) > 8;
      }),
    );
    near(height, 52, 'Note height');
    near(Math.max(...print.rows()), 2 * (box.right - box.left), 'Note width');
  }
  // The Price note's label: 26 px high outside its 2 px border (its image of 2026, measured
  // 70 × 26 for an 8-character price).
  {
    const label = (await noteOf(page, 'price-note')).frames[0];
    if (!label) throw new Error('No label');
    const print = await footprint(page, clipOf(label, 6));
    const middle = print.device((label.left + label.right) / 2, 0).x;
    near(
      Math.max(...print.columns().filter((_, x) => Math.abs(x - middle) > 8)),
      52,
      'Price note height',
    );
    near(Math.max(...print.rows()), 2 * (label.right - label.left + 2), 'Price note width');
  }
  // The Pin's marker, 24 × 30 standing on its point (its image of 2026); its text's box while
  // it's selected, 236 × 38, its bottom 43.5 px over the point.
  {
    const pin = await noteOf(page, 'pin');
    const [point] = pin.points;
    if (!point) throw new Error('No point');
    const marker = { left: point.x - 12, top: point.y - 30, right: point.x + 12, bottom: point.y };
    const print = await footprint(page, clipOf(marker, 6));
    const across = print.span(print.columns(), 1);
    const down = print.span(print.rows(), 1);
    near(across.size, 48, 'Pin width');
    near(down.size, 60, 'Pin height');
    near(down.last + 1, print.device(0, point.y).y, 'Pin tip');
    await page.evaluate(() =>
      (window as unknown as DebugWindow).__tradingNerd?.chart?.selectDrawings(['pin']),
    );
    await page.mouse.move(1, 1);
    await expect.poll(async () => (await noteOf(page, 'pin')).tip?.lines).toEqual(['Pinned']);
    const tip = (await noteOf(page, 'pin')).tip;
    if (!tip) throw new Error('No tip');
    const tipPrint = await footprint(page, clipOf(tip, 6));
    const caret = tipPrint.device(point.x, 0).x;
    near(
      Math.max(...tipPrint.columns().filter((_, x) => Math.abs(x - caret) > 30)),
      76,
      'Pin text height',
    );
    near(Math.max(...tipPrint.rows()), 472, 'Pin text width');
    // Its box on whole px, as its point isn't: 42.5 to 43.5 px over it, so within a px of the
    // 43.5 measured in TradingView's one image.
    const bottom = tipPrint.span(tipPrint.rows(), 236).last + 1;
    near(tipPrint.device(0, point.y).y - bottom, 87, 'Pin text over its point', 2);
    await page.keyboard.press('Escape');
  }
  // The Callout's box, its text padded 10 px, a 2 px border: 36 px high for a line at 14 px (the
  // Charting Library's and its GIF's, November 2024); its pointer inside it, so none.
  {
    const box = (await noteOf(page, 'callout')).frames[0];
    if (!box) throw new Error('No box');
    const print = await footprint(page, clipOf(box, 6));
    near(Math.max(...print.columns()), 72, 'Callout height');
    near(Math.max(...print.rows()), 2 * (box.right - box.left + 2), 'Callout width');
  }
  // The Comment's balloon: 42 px high for "Text" at 16 px (its image of 2024: 56 × 42).
  {
    const box = (await noteOf(page, 'comment')).frames[0];
    if (!box) throw new Error('No box');
    const print = await footprint(page, clipOf(box, 6));
    near(Math.max(...print.columns()), 84, 'Comment height');
    near(Math.max(...print.rows()), 2 * (box.right - box.left + 2), 'Comment width');
  }
  // The Price label: 26 px high, 8 px right of its point and 14 px over it outside its border
  // (its image of 2025: 73 × 26 for "144.89", measured 8 and 14.2 px).
  {
    const label = await noteOf(page, 'price-label');
    const [point] = label.points;
    const box = label.frames[0];
    if (!point || !box) throw new Error('No label');
    const print = await footprint(
      page,
      clipOf({ ...box, left: point.x - 4, bottom: point.y + 4 }, 6),
    );
    // Its height where its tail isn't (5 to 12 px from its left), its left where it starts.
    const columns = print.columns();
    const clear = print.device(box.left + 16, 0).x;
    const tall = Math.max(...columns.filter((_, x) => x >= clear));
    near(tall, 52, 'Price label height');
    const left = print.span(columns, tall / 2).first;
    near(left - print.device(point.x, 0).x, 16, 'Price label right of its point');
    const bottom = print.span(print.rows(), 40).last + 1;
    near(print.device(0, point.y).y - bottom, 28, 'Price label over its point');
  }
  // The Flag mark: its flag 16.8 × 10 right of a 1 px pole 19.2 px high, 1 px between them (its
  // image of January 2025).
  {
    const flag = await noteOf(page, 'flag-mark');
    const [point] = flag.points;
    if (!point) throw new Error('No point');
    const area = { left: point.x - 2, top: point.y - 22, right: point.x + 20, bottom: point.y + 2 };
    const print = await footprint(page, clipOf(area, 6));
    near(print.span(print.rows(), 1).size, 38.4, 'Flag mark height');
    near(print.span(print.columns(), 1).size, 37.6, 'Flag mark width');
    near(print.span(print.rows(), 10).size, 20, 'Flag height');
  }
  test.info().annotations.push({ type: 'sizes', description: JSON.stringify(sizes) });
  await hide(page, { bars: false });
});

test('placing and typing a Note among two hundred notes keeps every task short', {
  tag: '@speed',
}, async ({ page, market }) => {
  await openChart(page);
  const { bar, price, at } = await spots(page);
  const many: Drawing[] = [];
  for (let i = 0; i < 200; i++) {
    const [tool] = NOTES[i % NOTES.length] as [DrawingTool, string];
    const x = 0.05 + (i % 20) / 22;
    const y = 0.1 + Math.floor(i / 20) / 11;
    const points: [number, number][] = [[bar(x), price(y)]];
    if (tool === 'note' || tool === 'price-note' || tool === 'callout') {
      points.push([bar(x + 0.02), price(y + 0.04)]);
    }
    many.push(
      await stored(page, `n${i}`, tool, points, tool === 'price-label' ? undefined : `Note ${i}`),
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
  await choose(page, 'Note');
  await clickAt(page, await at(0.5, 0.93));
  await clickAt(page, await at(0.53, 0.97));
  await expect(typingField(page)).toBeFocused();
  await page.keyboard.type('Typed among two hundred notes, one key at a time', { delay: 20 });
  await page.keyboard.press('Escape');
  await expect.poll(() => market.drawings.get(SYMBOL)?.length).toBe(201);
  await settle(page);
  const tasks = await page.evaluate(() => (window as unknown as { tasks: number[] }).tasks);
  test.info().annotations.push({ type: 'long tasks', description: tasks.join(', ') || 'none' });
  expect(Math.max(0, ...tasks), `long tasks: ${tasks.join(', ')}`).toBeLessThan(100);
});
