import type { Locator, Page } from '@playwright/test';
import { type Bar, type Drawing, newDrawing } from '@tradingnerd/core';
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
 * The Signpost, milestone D5c (docs/SPEC.md §5.27): the Annotation group's Signpost, placed on a
 * bar with a click and its label's height with a second (or a drag), straight over the bar or
 * under it, typed in at once and dropped when nothing is typed; its label moved up or down by its
 * square, along the bars by its body, and by the arrow keys; typed in again where its label is
 * clicked; its floating toolbar and settings (Style, Text, Coordinates as "a vertical position %
 * and bar", Visibility); drawn at TradingView's sizes (docs/SPEC.md §7.8); many signposts while
 * one is typed in. The Emoji pin, on its Style tab, is D5d1's (emojis.spec.ts).
 *
 * TradingView's own: its Help Center, "Signpost drawing tool", its blog, "Signposts in the Chart
 * Window" (2020), the Charting Library's defaults, and its image of a Signpost (2026). Rules they
 * don't show are ours, provisional (SPEC §11).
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

interface SignpostDebug {
  pole: Pt[];
  frame: Box | null;
  lines: string[];
  placeholder: boolean;
  handle: Pt;
  above: boolean;
}

interface DrawingsDebug {
  drawings: Drawing[];
  selection: string[];
  settings: { tool: string | null };
  typing: string | null;
  shapes: {
    id: string;
    pane: number;
    shownHandles: Pt[];
    signpost: SignpostDebug | null;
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

/** A Signpost as the chart lays it out on the price pane, in page px. */
async function signpostOf(page: Page, id: string) {
  const origin = await paneOrigin(page);
  const shape = (await drawingsState(page)).shapes.find((s) => s.id === id && s.pane === 0);
  if (!shape?.signpost) throw new Error(`Signpost ${id} isn't shown`);
  const { signpost } = shape;
  const move = (p: Pt) => ({ x: origin.x + p.x, y: origin.y + p.y });
  const { frame } = signpost;
  return {
    pole: signpost.pole.map(move),
    frame: frame && {
      left: origin.x + frame.left,
      top: origin.y + frame.top,
      right: origin.x + frame.right,
      bottom: origin.y + frame.bottom,
    },
    lines: signpost.lines,
    placeholder: signpost.placeholder,
    handle: move(signpost.handle),
    above: signpost.above,
    shownHandles: shape.shownHandles.map(move),
  };
}

/** A label's middle. */
function middleOf(box: Box | null): Pt {
  if (!box) throw new Error('No label');
  return { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
}

/** Bars and prices well inside the view, a bar's high and low on the page. */
async function spots(page: Page) {
  const state = await chartState(page);
  const range = state.logicalRange;
  const prices = state.priceRange;
  if (!range || !prices) throw new Error('The chart has no range yet');
  const bar = (share: number) => Math.round(range.from + (range.to - range.from) * share);
  const price = (share: number) => prices.from + (prices.to - prices.from) * share;
  const origin = await paneOrigin(page);
  const bars = await chartBars(page);
  /** A bar's x, its high's y and its low's y, in page px. */
  const candle = async (index: number) => {
    const b = bars[index] as Bar;
    const x = await chartCall<number | null>(page, 'barX', index);
    const high = await chartCall<number | null>(page, 'priceToY', b.high);
    const low = await chartCall<number | null>(page, 'priceToY', b.low);
    if (x === null || high === null || low === null) throw new Error(`Bar ${index} isn't shown`);
    return { x: origin.x + x, high: origin.y + high, low: origin.y + low, time: b.time };
  };
  return { bar, price, candle, origin };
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

async function chooseSignpost(page: Page): Promise<void> {
  const menu = await openAnnotation(page);
  await menu.getByRole('menuitemradio', { name: /^Signpost/ }).click();
}

async function clickAt(page: Page, point: Pt): Promise<void> {
  await page.mouse.move(point.x, point.y, { steps: 4 });
  await page.mouse.click(point.x, point.y);
}

/** A press at one place, a move to another and a let go, in steps. */
async function dragFrom(page: Page, from: Pt, to: Pt): Promise<void> {
  await page.mouse.move(from.x, from.y, { steps: 4 });
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await page.mouse.up();
}

/** The field text is typed in on the chart. */
const typingField = (page: Page) =>
  page.getByRole('textbox', { name: 'Text', exact: true }).and(page.locator('[data-keeps-typing]'));

/** A Signpost as the gateway would hold it: on a bar of the chart's history, at a position. */
async function storedSignpost(
  page: Page,
  id: string,
  bar: number,
  position: number,
  text = 'Signpost',
): Promise<Drawing> {
  const bars = await chartBars(page);
  const b = bars[bar] as Bar;
  const drawing = newDrawing(id, 'signpost', [{ time: b.time, price: b.high }]);
  return {
    ...drawing,
    position,
    style: { ...drawing.style, text: { ...drawing.style.text, value: text } },
  };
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
  return spots(page);
}

const savedOf = (market: { drawings: Map<string, Drawing[]> }) => market.drawings.get(SYMBOL) ?? [];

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

/** A device px's color. */
function colorAt(image: PNG, x: number, y: number) {
  const i = (Math.round(y) * image.width + Math.round(x)) * 4;
  return { r: image.data[i] ?? 0, g: image.data[i + 1] ?? 0, b: image.data[i + 2] ?? 0 };
}

/** The first and last index whose count is at least `least`, and how many from one to the other. */
function span(counts: number[], least: number) {
  const first = counts.findIndex((n) => n >= least);
  let last = -1;
  counts.forEach((n, i) => {
    if (n >= least) last = i;
  });
  return { first, last, size: last - first + 1 };
}

test('places a Signpost on a bar with two clicks, its label straight over it, typed in at once', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { bar, candle, origin } = await spots(page);
  const index = bar(0.5);
  const on = await candle(index);
  await chooseSignpost(page);
  await expect(
    toolbarOf(page).getByRole('button', { name: 'Signpost', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  // Its bar with the first click; its label's top with the second, wherever across it is ("It can
  // only be extended strictly vertically": TradingView's Help Center).
  await clickAt(page, { x: on.x, y: on.high - 20 });
  const top = on.high - 140;
  await clickAt(page, { x: on.x + 70, y: top });
  const field = typingField(page);
  await expect(field).toBeFocused();
  await expect(field).toHaveAttribute('placeholder', 'Add text');
  await expect.poll(async () => (await drawingsState(page)).settings.tool).toBeNull();
  // Not kept until something is typed.
  await settle(page);
  expect(savedOf(market)).toEqual([]);
  await page.keyboard.type('Buy the dip');
  await page.keyboard.press('Escape');
  await expect(field).toHaveCount(0);
  await expect.poll(() => savedOf(market)[0]?.style.text.value).toBe('Buy the dip');
  const [saved] = savedOf(market);
  expect(saved?.tool).toBe('signpost');
  expect(saved?.points).toHaveLength(1);
  expect(saved?.points[0]?.time).toBe(on.time);
  // Its position: its label's top that share of the way from the bar's high to the pane's top.
  const share = (100 * (on.high - top)) / (on.high - origin.y);
  expect(Math.abs((saved?.position ?? 0) - share)).toBeLessThan(0.5);
  const post = await signpostOf(page, saved?.id ?? '');
  expect(post.above).toBe(true);
  expect(post.lines).toEqual(['Buy the dip']);
  // Its label over the bar, centred on it, its top where it was clicked, its pole under it from
  // 3 px over the bar's high.
  expect(Math.abs(middleOf(post.frame).x - on.x)).toBeLessThanOrEqual(1);
  expect(Math.abs((post.frame?.top ?? 0) - top)).toBeLessThanOrEqual(1);
  expect(post.pole[0]?.x).toBeCloseTo(on.x, 1);
  expect(post.pole[0]?.y).toBeCloseTo(on.high - 3, 1);
  expect(Math.abs((post.pole[1]?.y ?? 0) - (post.frame?.bottom ?? 0))).toBeLessThanOrEqual(1);
  // Selected, its square at the middle of its label's top.
  expect((await drawingsState(page)).selection).toEqual([saved?.id]);
  expect(post.shownHandles).toHaveLength(1);
  expect(post.shownHandles[0]?.y).toBeCloseTo(post.handle.y, 1);
  expect(Math.abs(post.handle.y - top)).toBeLessThanOrEqual(1);
  // One undo step takes it away.
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => savedOf(market).length).toBe(0);
});

test('places a Signpost under its bar with one drag down past its low', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { bar, candle } = await spots(page);
  const on = await candle(bar(0.4));
  await chooseSignpost(page);
  await dragFrom(page, { x: on.x, y: on.low + 10 }, { x: on.x - 25, y: on.low + 120 });
  await expect(typingField(page)).toBeFocused();
  await page.keyboard.type('Under');
  await page.keyboard.press('Escape');
  await expect.poll(() => savedOf(market)[0]?.style.text.value).toBe('Under');
  const [saved] = savedOf(market);
  expect(saved?.points[0]?.time).toBe(on.time);
  expect(saved?.position ?? 0).toBeLessThan(0);
  const post = await signpostOf(page, saved?.id ?? '');
  expect(post.above).toBe(false);
  // Its label's bottom where the drag ended, its pole from 3 px under the bar's low.
  expect(Math.abs((post.frame?.bottom ?? 0) - (on.low + 120))).toBeLessThanOrEqual(1);
  expect(post.pole[0]?.y).toBeCloseTo(on.low + 3, 1);
});

test('leaves nothing of a Signpost clicked away from before anything is typed', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { bar, candle } = await spots(page);
  const on = await candle(bar(0.5));
  await chooseSignpost(page);
  await clickAt(page, { x: on.x, y: on.high - 10 });
  await clickAt(page, { x: on.x, y: on.high - 100 });
  await expect(typingField(page)).toBeFocused();
  expect((await drawingsOf(page))[0]?.tool).toBe('signpost');
  const away = await candle(bar(0.85));
  await clickAt(page, { x: away.x, y: away.low + 60 });
  await expect(typingField(page)).toHaveCount(0);
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(0);
  await settle(page);
  expect(savedOf(market)).toEqual([]);
  await page.keyboard.press('ControlOrMeta+z');
  expect(await drawingsOf(page)).toEqual([]);
});

test('moves its label straight up or down by its square, its bar kept, and over to under it', async ({
  page,
  market,
}) => {
  const { bar, candle } = await withDrawings(page, market, async ({ bar }) => [
    await storedSignpost(page, 's', bar(0.5), 40),
  ]);
  const on = await candle(bar(0.5));
  const before = savedOf(market)[0];
  await clickAt(page, middleOf((await signpostOf(page, 's')).frame));
  await expect.poll(async () => (await drawingsState(page)).selection).toEqual(['s']);
  const square = (await signpostOf(page, 's')).handle;
  // Up 60 px and across: only up.
  await dragFrom(page, square, { x: square.x + 90, y: square.y - 60 });
  await expect.poll(() => savedOf(market)[0]?.position).not.toBe(40);
  expect(savedOf(market)[0]?.points[0]?.time).toBe(before?.points[0]?.time);
  let post = await signpostOf(page, 's');
  expect(post.pole[0]?.x).toBeCloseTo(on.x, 1);
  expect(Math.abs(post.handle.y - (square.y - 60))).toBeLessThanOrEqual(1);
  expect(post.above).toBe(true);
  // Down past the bar's low: under it, hanging from its low.
  await dragFrom(page, post.handle, { x: post.handle.x, y: on.low + 90 });
  await expect.poll(async () => (await signpostOf(page, 's')).above).toBe(false);
  expect(savedOf(market)[0]?.position ?? 0).toBeLessThan(0);
  post = await signpostOf(page, 's');
  expect(Math.abs(post.handle.y - (on.low + 90))).toBeLessThanOrEqual(1);
  expect(post.pole[0]?.y).toBeCloseTo(on.low + 3, 1);
  expect(savedOf(market)[0]?.points[0]?.time).toBe(before?.points[0]?.time);
});

test('moves the Signpost along the bars by its label, and by the arrow keys', async ({
  page,
  market,
}) => {
  const { bar, candle } = await withDrawings(page, market, async ({ bar }) => [
    await storedSignpost(page, 's', bar(0.4), 50),
  ]);
  const from = await candle(bar(0.4));
  const to = await candle(bar(0.4) + 10);
  const label = middleOf((await signpostOf(page, 's')).frame);
  await dragFrom(page, label, { x: label.x + (to.x - from.x), y: label.y - 30 });
  await expect.poll(() => savedOf(market)[0]?.points[0]?.time).toBe(to.time);
  let post = await signpostOf(page, 's');
  expect(post.pole[0]?.x).toBeCloseTo(to.x, 1);
  expect(post.pole[0]?.y).toBeCloseTo(to.high - 3, 1);
  // The arrow keys: a bar along, a per cent up a press (ours, provisional §11).
  const position = savedOf(market)[0]?.position ?? 0;
  await page.keyboard.press('ArrowRight');
  const next = await candle(bar(0.4) + 11);
  await expect.poll(() => savedOf(market)[0]?.points[0]?.time).toBe(next.time);
  expect(savedOf(market)[0]?.position).toBeCloseTo(position, 6);
  await page.keyboard.press('ArrowUp');
  await expect.poll(() => savedOf(market)[0]?.position).toBeCloseTo(position + 1, 6);
  post = await signpostOf(page, 's');
  expect(post.pole[0]?.x).toBeCloseTo(next.x, 1);
});

test('types in a Signpost again where its label is clicked, its label as wide as its text', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async ({ bar }) => [
    await storedSignpost(page, 's', bar(0.5), 45, 'Short'),
  ]);
  const label = middleOf((await signpostOf(page, 's')).frame);
  const width = async () => {
    const frame = (await signpostOf(page, 's')).frame;
    return frame ? frame.right - frame.left : 0;
  };
  const narrow = await width();
  // A click selects it; a click on its label then types in it, its text in the field.
  await clickAt(page, label);
  await expect(typingField(page)).toHaveCount(0);
  await clickAt(page, label);
  const field = typingField(page);
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('Short');
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('A longer signpost, broken onto lines to fit');
  await page.keyboard.press('Escape');
  await expect
    .poll(() => savedOf(market)[0]?.style.text.value)
    .toBe('A longer signpost, broken onto lines to fit');
  // Its lines broken at spaces to fit 134 px, its label as wide as the widest, centred.
  const post = await signpostOf(page, 's');
  expect(post.lines.length).toBeGreaterThan(1);
  expect(post.lines.join(' ')).toBe('A longer signpost, broken onto lines to fit');
  expect(await width()).toBeGreaterThan(narrow);
  expect(await width()).toBeLessThanOrEqual(134 + 16 + 2 + 2);
  // Its text all gone: it goes too, as an empty Note does.
  await clickAt(page, middleOf(post.frame));
  await expect(field).toBeFocused();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Escape');
  await expect.poll(() => savedOf(market).length).toBe(0);
});

test('gives the Signpost its floating toolbar and settings, as TradingView’s', async ({
  page,
  market,
}) => {
  const { bar, candle } = await withDrawings(page, market, async ({ bar }) => [
    await storedSignpost(page, 's', bar(0.5), 40, 'Buy the dip'),
  ]);
  const on = await candle(bar(0.5));
  await clickAt(page, middleOf((await signpostOf(page, 's')).frame));
  await expect(floating(page)).toBeVisible();
  // Its template and font size, then its settings, lock, remove and more (ours, provisional §11:
  // TradingView's own isn't seen).
  expect(await toolbarNames(page)).toEqual([
    'Templates',
    'Font size',
    'Settings',
    'Lock',
    'Remove',
    'More',
  ]);
  await floating(page).getByRole('button', { name: 'Font size' }).click();
  await page.getByRole('menuitemradio', { name: '16', exact: true }).click();
  await expect.poll(() => savedOf(market)[0]?.style.text.size).toBe(16);
  // A line of 16 px text: a label 30 px high outside (6 px over and under it, its border).
  const frame = (await signpostOf(page, 's')).frame;
  expect(frame && frame.bottom - frame.top).toBe(29);
  await floating(page).getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog', { name: 'Signpost' });
  await expect(dialog).toBeVisible();
  // Its Style tab first and open (its Emoji pin, emojis.spec.ts), then Text, Coordinates and
  // Visibility.
  await expect(dialog.getByRole('tab')).toHaveText(['Style', 'Text', 'Coordinates', 'Visibility']);
  await expect(dialog.getByRole('tab', { selected: true })).toHaveText('Style');
  await dialog.getByRole('tab', { name: 'Text', exact: true }).click();
  const panel = dialog.getByRole('tabpanel');
  // Its text's size, Bold and Italic, and no color ("Text: Allows you to change the font size and
  // apply Bold and Italic formatting": TradingView's Help Center).
  await expect(panel.getByRole('button', { name: 'Font size' })).toHaveText('16');
  await expect(panel.getByRole('button', { name: 'Bold' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Italic' })).toBeVisible();
  await expect(panel.getByRole('button', { name: /^Text color/ })).toHaveCount(0);
  await expect(panel.getByRole('textbox', { name: 'Text' })).toHaveValue('Buy the dip');
  // Coordinates: its vertical position %, and its bar.
  await dialog.getByRole('tab', { name: 'Coordinates' }).click();
  await expect(panel.getByText('#1 (vertical position %, bar)', { exact: true })).toBeVisible();
  const position = panel.getByRole('spinbutton', { name: 'Vertical position 1' });
  await expect(position).toHaveValue('40');
  await expect(panel.getByRole('spinbutton', { name: 'Bar 1' })).toBeVisible();
  await position.fill('-40');
  await position.press('Tab');
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => savedOf(market)[0]?.position).toBe(-40);
  const post = await signpostOf(page, 's');
  expect(post.above).toBe(false);
  expect(post.pole[0]?.y).toBeCloseTo(on.low + 3, 1);
});

test('draws the Signpost at TradingView’s sizes, in device px at 2×', async ({ page, market }) => {
  const { bar, candle } = await withDrawings(page, market, async ({ bar }) => [
    await storedSignpost(page, 's', bar(0.5), 45, 'Buy the dip'),
  ]);
  const on = await candle(bar(0.5));
  // The bars hidden: only the grid behind it.
  await hide(page, { bars: true });
  const post = await signpostOf(page, 's');
  const frame = post.frame;
  if (!frame) throw new Error('No label');
  const sizes: Record<string, unknown> = {};
  const near = (measured: number, expected: number, what: string, within = 1) => {
    sizes[what] = measured;
    expect(
      Math.abs(measured - expected),
      `${what}: ${measured} device px for ${expected}`,
    ).toBeLessThanOrEqual(within);
  };
  const clip = {
    x: Math.floor(frame.left - 6),
    y: Math.floor(frame.top - 6),
    width: Math.ceil(frame.right - frame.left + 12),
    height: Math.ceil(on.high - frame.top + 12),
  };
  const device = (x: number, y: number) => ({ x: (x - clip.x) * 2, y: (y - clip.y) * 2 });
  await page.mouse.move(1, 1);
  await settle(page);
  const shown = PNG.sync.read(await page.screenshot({ clip }));
  await hide(page, { drawings: true });
  const without = PNG.sync.read(await page.screenshot({ clip }));
  await hide(page, { drawings: false });
  const { width, height } = shown;
  // Its border (#2E2E2E), text and pole stand out from the chart and its grid's lines by more
  // than 15 a channel; its background, the chart's, over the grid's lines doesn't. Where two
  // lines cross (40 or 41), its border doesn't and its background does: 2 device px, too few to
  // change the counts below.
  const changed = (x: number, y: number) => {
    const a = colorAt(shown, x, y);
    const b = colorAt(without, x, y);
    return Math.max(Math.abs(a.r - b.r), Math.abs(a.g - b.g), Math.abs(a.b - b.b)) > 15;
  };
  const rows = Array.from({ length: height }, (_, y) => {
    let n = 0;
    for (let x = 0; x < width; x++) n += changed(x, y) ? 1 : 0;
    return n;
  });
  const top = device(0, frame.top).y;
  const bottom = device(0, frame.bottom).y;
  // The label: 26 px high outside for a line of 12 px text (TradingView's image of 2026: 82 × 26
  // for "Buy the dip", 24 inside its 1 px border), as wide as its border is laid out.
  // Its top and bottom borders are the rows with three quarters of its width changed or more.
  const across = span(rows, (frame.right - frame.left) * 1.5);
  near(across.size, 52, 'label height');
  const columns = Array.from({ length: width }, (_, x) => {
    let n = 0;
    for (let y = Math.round(top); y < Math.round(bottom); y++) n += changed(x, y) ? 1 : 0;
    return n;
  });
  const side = span(columns, 30);
  near(side.size, 2 * (frame.right - frame.left + 1), 'label width');
  // Its border #2E2E2E, its background the chart's.
  expect(colorAt(shown, side.first, (top + bottom) / 2)).toEqual({ r: 0x2e, g: 0x2e, b: 0x2e });
  // The pole: 1 px, #808080, from under the label to 3 px over the bar's high.
  const poleRows = Array.from({ length: height }, (_, y) => y).filter(
    (y) => y > Math.round(bottom) + 2 && y < Math.round(device(0, on.high - 3).y) - 2,
  );
  for (const y of poleRows.filter((_, i) => i % 7 === 0)) {
    const lit = Array.from({ length: width }, (_, x) => x).filter((x) => changed(x, y));
    expect(lit, `pole at device row ${y}`).toHaveLength(2);
    expect(colorAt(shown, lit[0] ?? 0, y)).toEqual({ r: 0x80, g: 0x80, b: 0x80 });
  }
  const poleColumn = Math.round(device(on.x, 0).x);
  let end = -1;
  for (let y = 0; y < height; y++) {
    if (changed(poleColumn, y) || changed(poleColumn - 1, y)) end = y;
  }
  near(end + 1, device(0, on.high - 3).y, 'pole’s end over the bar');
  // No gap between the pole and the label's border.
  for (let y = Math.round(bottom) - 1; y < Math.round(bottom) + 3; y++) {
    expect(changed(poleColumn, y) || changed(poleColumn - 1, y), `pole meets label at ${y}`).toBe(
      true,
    );
  }
  test.info().annotations.push({ type: 'sizes', description: JSON.stringify(sizes) });
  await hide(page, { bars: false });
  // Selected: its bar's time marked on the time axis in TradingView's blue, nothing on the price
  // axis (its price is its position: "Price 1: … a vertical position % and bar", TradingView's
  // Help Center).
  await clickAt(page, middleOf(frame));
  await expect.poll(async () => (await drawingsState(page)).selection).toEqual(['s']);
  await page.mouse.move(1, 1);
  await settle(page);
  const state = await chartState(page);
  const chart = await page.getByRole('main', { name: 'Chart' }).boundingBox();
  if (!chart) throw new Error('No chart');
  const picture = PNG.sync.read(await page.screenshot({ clip: chart }));
  const pixel = (x: number, y: number) => colorAt(picture, (x - chart.x) * 2, (y - chart.y) * 2);
  const BLUE = { r: 0x29, g: 0x62, b: 0xff };
  const origin = await paneOrigin(page);
  expect(pixel(on.x, origin.y + state.paneHeight + 3)).toEqual(BLUE);
  const priceAxis = origin.x + state.paneWidth + 4;
  for (const y of [middleOf(frame).y, frame.top, on.high]) {
    expect(pixel(priceAxis, y), `price axis at ${y}`).not.toEqual(BLUE);
  }
});

test('placing and typing a Signpost among two hundred signposts keeps every task short', {
  tag: '@speed',
}, async ({ page, market }) => {
  await openChart(page);
  const { bar, candle } = await spots(page);
  const many: Drawing[] = [];
  for (let i = 0; i < 200; i++) {
    many.push(
      await storedSignpost(
        page,
        `s${i}`,
        bar(0.02 + (i % 50) / 60),
        i < 100 ? 20 + (i % 7) * 10 : -30 - (i % 5) * 10,
        `Signpost ${i}`,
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
  const on = await candle(bar(0.51));
  await chooseSignpost(page);
  await clickAt(page, { x: on.x, y: on.high - 5 });
  await clickAt(page, { x: on.x, y: on.high - 60 });
  await expect(typingField(page)).toBeFocused();
  await page.keyboard.type('Typed among two hundred signposts, one key at a time', { delay: 20 });
  await page.keyboard.press('Escape');
  await expect.poll(() => market.drawings.get(SYMBOL)?.length).toBe(201);
  await settle(page);
  const tasks = await page.evaluate(() => (window as unknown as { tasks: number[] }).tasks);
  test.info().annotations.push({ type: 'long tasks', description: tasks.join(', ') || 'none' });
  expect(Math.max(0, ...tasks), `long tasks: ${tasks.join(', ')}`).toBeLessThan(100);
});
