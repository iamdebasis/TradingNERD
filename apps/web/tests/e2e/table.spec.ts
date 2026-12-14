import type { Locator, Page } from '@playwright/test';
import {
  type Bar,
  type Drawing,
  type DrawingTable,
  MAX_TABLE_COLUMNS,
  newDrawing,
  newTable,
  type TableCell,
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
 * The Table, milestone D5c (docs/SPEC.md §5.27): the Annotation group's Table, placed with a click
 * as three rows of three cells hanging from it; a cell clicked on the selected table typed in,
 * Tab and Shift+Tab taking the typing along its rows; rows and columns added from the floating
 * toolbar and the drawings' menu, after the cell picked or at the end, and removed from the menu;
 * a row's or a column's border dragged while it's selected, blue under the pointer; a corner
 * sizing all of it; anchored on its pane; its floating toolbar and settings; drawn at
 * TradingView's sizes (docs/SPEC.md §7.8); a cell typed in among many tables.
 *
 * TradingView's own: its Help Center, "Table drawing tool", and its images of a table (September
 * 2025). Rules they don't show are ours, provisional (SPEC §11).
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

interface TableDebug {
  xs: number[];
  ys: number[];
  box: Box;
  lines: string[][][];
  picked: TableCell | null;
  edge: { row: number | null; column: number | null } | null;
}

interface DrawingsDebug {
  drawings: Drawing[];
  selection: string[];
  settings: { tool: string | null };
  typing: string | null;
  cursor: string | null;
  picked: { id: string; cell: TableCell } | null;
  shapes: {
    id: string;
    pane: number;
    shownHandles: Pt[];
    table: TableDebug | null;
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

/** A table as the chart lays it out on the price pane, in page px. */
async function tableOf(page: Page, id: string) {
  const origin = await paneOrigin(page);
  const shape = (await drawingsState(page)).shapes.find((s) => s.id === id && s.pane === 0);
  if (!shape?.table) throw new Error(`Table ${id} isn't shown`);
  const { table } = shape;
  return {
    xs: table.xs.map((x) => origin.x + x),
    ys: table.ys.map((y) => origin.y + y),
    box: {
      left: origin.x + table.box.left,
      top: origin.y + table.box.top,
      right: origin.x + table.box.right,
      bottom: origin.y + table.box.bottom,
    },
    lines: table.lines,
    picked: table.picked,
    edge: table.edge,
    shownHandles: shape.shownHandles.map((p) => ({ x: origin.x + p.x, y: origin.y + p.y })),
  };
}

type Layout = Awaited<ReturnType<typeof tableOf>>;

/** A cell's middle, in page px. */
function middleOf(table: Layout, row: number, column: number): Pt {
  const left = table.xs[column];
  const right = table.xs[column + 1];
  const top = table.ys[row];
  const bottom = table.ys[row + 1];
  if (left === undefined || right === undefined || top === undefined || bottom === undefined) {
    throw new Error(`No cell ${row}, ${column}`);
  }
  return { x: (left + right) / 2, y: (top + bottom) / 2 };
}

/** An array's item, which must be there. */
function nth(values: readonly number[], index: number): number {
  const value = values[index];
  if (value === undefined) throw new Error(`No item ${index}`);
  return value;
}

/** The gaps between edges: each column's width, or each row's height. */
const gaps = (edges: number[]) => edges.slice(1).map((edge, i) => edge - (edges[i] as number));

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

async function chooseTable(page: Page): Promise<void> {
  const menu = await openAnnotation(page);
  await menu.getByRole('menuitemradio', { name: /^Table/ }).click();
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

/** A table as the gateway would hold it, its top left at a bar and price of the chart's history. */
async function storedTable(
  page: Page,
  id: string,
  bar: number,
  price: number,
  cells?: string[][],
  change: (drawing: Drawing) => Drawing = (drawing) => drawing,
): Promise<Drawing> {
  const bars = await chartBars(page);
  const drawing = newDrawing(id, 'table', [{ time: (bars[bar] as Bar).time, price }]);
  const table: DrawingTable = cells
    ? {
        cells,
        widths: (cells[0] ?? []).map(() => 120),
        heights: cells.map(() => 0),
      }
    : newTable();
  return change({ ...drawing, table });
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
const savedTable = (market: { drawings: Map<string, Drawing[]> }) => savedOf(market)[0]?.table;

/** The floating toolbar's buttons, by name. */
const toolbarNames = (page: Page) =>
  floating(page)
    .getByRole('button')
    .evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label')));

/** The drawings' menu, opened with a right-click at a place. */
async function menuAt(page: Page, at: Pt): Promise<Locator> {
  await page.mouse.move(at.x, at.y, { steps: 4 });
  await page.mouse.click(at.x, at.y, { button: 'right' });
  const menu = page.getByRole('menu', { name: 'Drawing', exact: true });
  await expect(menu).toBeVisible();
  return menu;
}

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

/** A device px's color. */
function colorAt(image: PNG, x: number, y: number) {
  const i = (Math.round(y) * image.width + Math.round(x)) * 4;
  return { r: image.data[i] ?? 0, g: image.data[i + 1] ?? 0, b: image.data[i + 2] ?? 0 };
}

/** Which device px differ between two pictures of one clip, each channel more than `threshold`. */
function changes(a: PNG, b: PNG, threshold: number) {
  const { width, height } = a;
  const mask = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i++) {
    for (let c = 0; c < 3; c++) {
      if (Math.abs((a.data[i * 4 + c] ?? 0) - (b.data[i * 4 + c] ?? 0)) > threshold) mask[i] = 1;
    }
  }
  const at = (x: number, y: number) => mask[y * width + x] ?? 0;
  /** Each row's count of changed px, and each column's. */
  const rows = () =>
    Array.from({ length: height }, (_, y) => {
      let n = 0;
      for (let x = 0; x < width; x++) n += at(x, y);
      return n;
    });
  const columns = () =>
    Array.from({ length: width }, (_, x) => {
      let n = 0;
      for (let y = 0; y < height; y++) n += at(x, y);
      return n;
    });
  return { at, rows, columns };
}

/** The indexes whose count is at least `least`, in runs: each run's first index and length. */
function runs(counts: number[], least: number): { first: number; size: number }[] {
  const out: { first: number; size: number }[] = [];
  counts.forEach((n, i) => {
    if (n < least) return;
    const last = out[out.length - 1];
    if (last && last.first + last.size === i) last.size++;
    else out.push({ first: i, size: 1 });
  });
  return out;
}

const LETTERS = [
  ['a', 'b', 'c'],
  ['d', 'e', 'f'],
  ['g', 'h', 'i'],
];

test('places a three by three Table with one click, its top left there, kept and selected', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { at } = await spots(page);
  await chooseTable(page);
  await expect(toolbarOf(page).getByRole('button', { name: 'Table', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const point = await at(0.3, 0.7);
  await clickAt(page, point);
  // Kept at once, with no typing: three rows of three empty cells, its columns 120 px and its
  // rows as tall as their text (TradingView's image of a new table, September 2025).
  await expect.poll(() => savedOf(market).map((d) => d.tool)).toEqual(['table']);
  expect(savedTable(market)).toEqual({
    cells: [
      ['', '', ''],
      ['', '', ''],
      ['', '', ''],
    ],
    widths: [120, 120, 120],
    heights: [0, 0, 0],
  });
  await expect(typingField(page)).toHaveCount(0);
  await expect.poll(async () => (await drawingsState(page)).settings.tool).toBeNull();
  const id = savedOf(market)[0]?.id ?? '';
  expect((await drawingsState(page)).selection).toEqual([id]);
  const table = await tableOf(page, id);
  // Its top left where it was clicked, on a whole px.
  expect(Math.abs((table.xs[0] as number) - point.x)).toBeLessThanOrEqual(0.5);
  expect(Math.abs((table.ys[0] as number) - point.y)).toBeLessThanOrEqual(0.5);
  expect(gaps(table.xs)).toEqual([120, 120, 120]);
  expect(gaps(table.ys)).toEqual([31, 31, 31]);
  // Selected: a ring at each corner, no cell picked.
  expect(table.shownHandles).toHaveLength(4);
  expect(table.picked).toBeNull();
  // One undo step takes it away.
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => savedOf(market).length).toBe(0);
});

test('types in a cell clicked on the selected Table, Tab and Shift+Tab moving along its rows, all one undo step', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async ({ bar, price }) => [
    await storedTable(page, 't', bar(0.3), price(0.75)),
  ]);
  const table = await tableOf(page, 't');
  // A click selects it; then a click on a cell types in it ("select a table, click on the cell,
  // and start typing": TradingView's Help Center).
  await clickAt(page, middleOf(table, 0, 0));
  await expect.poll(async () => (await drawingsState(page)).selection).toEqual(['t']);
  await expect(typingField(page)).toHaveCount(0);
  await clickAt(page, middleOf(table, 0, 0));
  const field = typingField(page);
  await expect(field).toBeFocused();
  await expect(field).toHaveAttribute('placeholder', '');
  expect((await drawingsState(page)).picked).toEqual({ id: 't', cell: { row: 0, column: 0 } });
  await page.keyboard.type('Price');
  // Tab: the next cell along the row, then the next row's first.
  await page.keyboard.press('Tab');
  await expect
    .poll(async () => (await drawingsState(page)).picked?.cell)
    .toEqual({
      row: 0,
      column: 1,
    });
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('');
  await page.keyboard.type('Change');
  await page.keyboard.press('Tab');
  await page.keyboard.type('Volume');
  await page.keyboard.press('Tab');
  await expect
    .poll(async () => (await drawingsState(page)).picked?.cell)
    .toEqual({
      row: 1,
      column: 0,
    });
  await page.keyboard.type('0.52');
  // Shift+Tab: back to the cell before, its text in the field.
  await page.keyboard.press('Shift+Tab');
  await expect
    .poll(async () => (await drawingsState(page)).picked?.cell)
    .toEqual({
      row: 0,
      column: 2,
    });
  await expect(field).toHaveValue('Volume');
  // Enter starts a new line in the cell, which grows to fit it (ours, provisional §11).
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('24h');
  await page.keyboard.press('Escape');
  await expect(field).toHaveCount(0);
  await expect
    .poll(() => savedTable(market)?.cells)
    .toEqual([
      ['Price', 'Change', 'Volume\n24h'],
      ['0.52', '', ''],
      ['', '', ''],
    ]);
  // Its text written in its cells; the first row as tall as its two lines need (14 px text: 14
  // px each, 4.2 between them, 8 px of padding and a px of line over and under them: 50.2 px,
  // its edges on whole px), the second as one line's (32 px), the third an empty row's (31 px).
  const typed = await tableOf(page, 't');
  expect(typed.lines[0]).toEqual([['Price'], ['Change'], ['Volume', '24h']]);
  expect(typed.lines[1]).toEqual([['0.52'], [], []]);
  const [first, ...rest] = gaps(typed.ys);
  expect(Math.abs((first ?? 0) - 50.2)).toBeLessThan(1);
  expect(rest).toEqual([32, 31]);
  // The table still selected, its last cell typed in still picked.
  expect((await drawingsState(page)).selection).toEqual(['t']);
  expect(typed.picked).toEqual({ row: 0, column: 2 });
  // One undo step for all that was typed, in every cell.
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => savedTable(market)?.cells.flat().join('')).toBe('');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect.poll(() => savedTable(market)?.cells[0]?.[0]).toBe('Price');
});

test('takes Tab from the last cell round to the first, and Shift+Tab from the first to the last', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async ({ bar, price }) => [
    await storedTable(page, 't', bar(0.3), price(0.75), LETTERS),
  ]);
  const table = await tableOf(page, 't');
  await clickAt(page, middleOf(table, 2, 2));
  await clickAt(page, middleOf(table, 2, 2));
  const field = typingField(page);
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('i');
  await page.keyboard.press('Tab');
  await expect
    .poll(async () => (await drawingsState(page)).picked?.cell)
    .toEqual({
      row: 0,
      column: 0,
    });
  await expect(field).toHaveValue('a');
  await page.keyboard.press('Shift+Tab');
  await expect
    .poll(async () => (await drawingsState(page)).picked?.cell)
    .toEqual({
      row: 2,
      column: 2,
    });
  await expect(field).toHaveValue('i');
  await page.keyboard.press('Escape');
  // Nothing typed: nothing saved, no undo step.
  await settle(page);
  expect(savedTable(market)?.cells).toEqual(LETTERS);
});

test('adds a column and a row from the floating toolbar: at the end, or after the cell picked', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async ({ bar, price }) => [
    await storedTable(page, 't', bar(0.2), price(0.8), LETTERS),
  ]);
  await clickAt(page, middleOf(await tableOf(page, 't'), 2, 2));
  await expect(floating(page)).toBeVisible();
  // No cell picked: at the end ("By default, new rows and columns are added to the end").
  await floating(page).getByRole('button', { name: 'Add column to right' }).click();
  await expect
    .poll(() => savedTable(market)?.cells)
    .toEqual([
      ['a', 'b', 'c', ''],
      ['d', 'e', 'f', ''],
      ['g', 'h', 'i', ''],
    ]);
  // A new column is 120 px (TradingView's image of a table with a column added).
  expect(savedTable(market)?.widths).toEqual([120, 120, 120, 120]);
  await floating(page).getByRole('button', { name: 'Add row below' }).click();
  await expect.poll(() => savedTable(market)?.cells[3]).toEqual(['', '', '', '']);
  expect(gaps((await tableOf(page, 't')).ys)).toEqual([32, 32, 32, 31]);
  // A cell picked, b's: its new column right of it, its new row under it ("If a cell is
  // selected, a new column will appear to its right, and a new row will appear below it").
  await clickAt(page, middleOf(await tableOf(page, 't'), 0, 1));
  await expect(typingField(page)).toBeFocused();
  await page.keyboard.press('Escape');
  expect((await tableOf(page, 't')).picked).toEqual({ row: 0, column: 1 });
  await floating(page).getByRole('button', { name: 'Add column to right' }).click();
  await floating(page).getByRole('button', { name: 'Add row below' }).click();
  await expect
    .poll(() => savedTable(market)?.cells)
    .toEqual([
      ['a', 'b', '', 'c', ''],
      ['', '', '', '', ''],
      ['d', 'e', '', 'f', ''],
      ['g', 'h', '', 'i', ''],
      ['', '', '', '', ''],
    ]);
  // The cell stays picked; each add is its own undo step.
  expect((await tableOf(page, 't')).picked).toEqual({ row: 0, column: 1 });
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => savedTable(market)?.cells.length).toBe(4);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => savedTable(market)?.cells[0]).toEqual(['a', 'b', 'c', '']);
});

test('adds and removes rows and columns from the drawings’ menu of the cell right-clicked, never the last one', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async ({ bar, price }) => [
    await storedTable(page, 't', bar(0.2), price(0.8), LETTERS),
  ]);
  // A right-click on a cell selects the table and picks the cell (ours: §11).
  let menu = await menuAt(page, middleOf(await tableOf(page, 't'), 1, 1));
  expect((await drawingsState(page)).picked).toEqual({ id: 't', cell: { row: 1, column: 1 } });
  const items = await menu
    .getByRole('menuitem')
    .evaluateAll((rows) => rows.slice(0, 4).map((row) => (row.textContent ?? '').trim()));
  expect(items).toEqual(['Add column to right', 'Add row below', 'Remove row', 'Remove column']);
  await menu.getByRole('menuitem', { name: 'Remove row' }).click();
  await expect
    .poll(() => savedTable(market)?.cells)
    .toEqual([
      ['a', 'b', 'c'],
      ['g', 'h', 'i'],
    ]);
  // The cell picked kept in the grid: h's, where e's row was.
  expect((await tableOf(page, 't')).picked).toEqual({ row: 1, column: 1 });
  menu = await menuAt(page, middleOf(await tableOf(page, 't'), 0, 2));
  await menu.getByRole('menuitem', { name: 'Remove column' }).click();
  await expect
    .poll(() => savedTable(market)?.cells)
    .toEqual([
      ['a', 'b'],
      ['g', 'h'],
    ]);
  menu = await menuAt(page, middleOf(await tableOf(page, 't'), 0, 0));
  await menu.getByRole('menuitem', { name: 'Add row below' }).click();
  await expect
    .poll(() => savedTable(market)?.cells)
    .toEqual([
      ['a', 'b'],
      ['', ''],
      ['g', 'h'],
    ]);
  // Down to one cell: its last row and column stay, greyed out in the menu.
  for (const line of ['Remove row', 'Remove row', 'Remove column']) {
    menu = await menuAt(page, middleOf(await tableOf(page, 't'), 0, 0));
    await menu.getByRole('menuitem', { name: line }).click();
    await expect(menu).toHaveCount(0);
  }
  await expect.poll(() => savedTable(market)?.cells).toEqual([['h']]);
  menu = await menuAt(page, middleOf(await tableOf(page, 't'), 0, 0));
  await expect(menu.getByRole('menuitem', { name: 'Remove row' })).toBeDisabled();
  await expect(menu.getByRole('menuitem', { name: 'Remove column' })).toBeDisabled();
  await expect(menu.getByRole('menuitem', { name: 'Add row below' })).toBeEnabled();
  await page.keyboard.press('Escape');
});

test('sizes a column and a row by their borders while the Table is selected, the border blue under the pointer', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async ({ bar, price }) => [
    await storedTable(page, 't', bar(0.2), price(0.8)),
  ]);
  const before = savedOf(market)[0];
  let table = await tableOf(page, 't');
  // Not selected: its border is no border, a press there takes the table.
  const column = { x: (table.xs[1] as number) + 0.5, y: middleOf(table, 1, 0).y };
  await page.mouse.move(column.x, column.y, { steps: 4 });
  await settle(page);
  expect((await tableOf(page, 't')).edge).toBeNull();
  // Selected: the border under the pointer, the column's right one, with a resize cursor.
  await clickAt(page, middleOf(table, 1, 1));
  await page.mouse.move(column.x, column.y, { steps: 4 });
  await expect.poll(async () => (await tableOf(page, 't')).edge).toEqual({ row: null, column: 0 });
  expect((await drawingsState(page)).cursor).toBe('col-resize');
  await dragFrom(page, column, { x: column.x + 40, y: column.y + 25 });
  await expect.poll(() => savedTable(market)?.widths).toEqual([160, 120, 120]);
  // The table stays where it is, its rows as they were.
  expect(savedOf(market)[0]?.points).toEqual(before?.points);
  expect(savedTable(market)?.heights).toEqual([0, 0, 0]);
  // A row's bottom border: that row taller.
  table = await tableOf(page, 't');
  const row = { x: middleOf(table, 0, 2).x, y: (table.ys[1] as number) + 0.5 };
  await page.mouse.move(row.x, row.y, { steps: 4 });
  await expect.poll(async () => (await tableOf(page, 't')).edge).toEqual({ row: 0, column: null });
  expect((await drawingsState(page)).cursor).toBe('row-resize');
  await dragFrom(page, row, { x: row.x - 30, y: row.y + 20 });
  await expect.poll(() => savedTable(market)?.heights).toEqual([51, 0, 0]);
  // Never under a row's least: a row dragged up past it is as tall as its text needs, 31 px.
  table = await tableOf(page, 't');
  const back = { x: middleOf(table, 0, 2).x, y: (table.ys[1] as number) + 0.5 };
  await dragFrom(page, back, { x: back.x, y: back.y - 80 });
  await expect.poll(() => savedTable(market)?.heights).toEqual([31, 0, 0]);
  expect(gaps((await tableOf(page, 't')).ys)).toEqual([31, 31, 31]);
  // Where a row's and a column's borders cross: both at once.
  table = await tableOf(page, 't');
  const cross = { x: (table.xs[2] as number) + 0.5, y: (table.ys[2] as number) + 0.5 };
  await page.mouse.move(cross.x, cross.y, { steps: 4 });
  await expect.poll(async () => (await tableOf(page, 't')).edge).toEqual({ row: 1, column: 1 });
  await dragFrom(page, cross, { x: cross.x + 10, y: cross.y + 9 });
  await expect.poll(() => savedTable(market)?.widths).toEqual([160, 130, 120]);
  expect(savedTable(market)?.heights).toEqual([31, 40, 0]);
  // Undo takes each drag back, one at a time.
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => savedTable(market)?.widths).toEqual([160, 120, 120]);
  expect(savedTable(market)?.heights).toEqual([31, 0, 0]);
});

test('sizes the whole Table from a corner, the corner across from it staying put', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async ({ bar, price }) => [
    await storedTable(page, 't', bar(0.2), price(0.8), LETTERS),
  ]);
  const before = savedOf(market)[0];
  await clickAt(page, middleOf(await tableOf(page, 't'), 1, 1));
  let table = await tableOf(page, 't');
  // Its bottom right corner 60 px right and 30 down: its columns and rows scaled to fit ("You
  // can set the size by dragging one of the corner points": TradingView's Help Center).
  const corner = { x: table.xs[3] as number, y: table.ys[3] as number };
  await dragFrom(page, corner, { x: corner.x + 60, y: corner.y + 30 });
  await expect.poll(() => savedTable(market)?.widths.map(Math.round)).toEqual([140, 140, 140]);
  expect(savedTable(market)?.heights.map(Math.round)).toEqual([42, 42, 42]);
  expect(savedOf(market)[0]?.points).toEqual(before?.points);
  // Its top left corner: the bottom right stays where it is.
  table = await tableOf(page, 't');
  const right = table.xs[3] as number;
  const bottom = table.ys[3] as number;
  const topLeft = { x: table.xs[0] as number, y: table.ys[0] as number };
  await dragFrom(page, topLeft, { x: topLeft.x + 90, y: topLeft.y + 15 });
  await expect.poll(() => savedOf(market)[0]?.points).not.toEqual(before?.points);
  table = await tableOf(page, 't');
  expect(Math.abs((table.xs[3] as number) - right)).toBeLessThanOrEqual(1);
  expect(Math.abs((table.ys[3] as number) - bottom)).toBeLessThanOrEqual(1);
  expect(Math.abs((table.xs[0] as number) - (topLeft.x + 90))).toBeLessThanOrEqual(1);
  // Never smaller than every column's and row's least: a corner dragged over the one across
  // from it leaves the table at its least.
  await dragFrom(
    page,
    { x: table.xs[0] as number, y: table.ys[0] as number },
    {
      x: right + 200,
      y: bottom + 200,
    },
  );
  await settle(page);
  table = await tableOf(page, 't');
  for (const height of gaps(table.ys)) expect(height).toBeGreaterThanOrEqual(31);
  for (const width of gaps(table.xs)) expect(width).toBeGreaterThanOrEqual(17);
});

test('moves the Table by its cells, and anchors it from its floating toolbar so it stays put as the chart scrolls', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async ({ bar, price }) => [
    await storedTable(page, 't', bar(0.3), price(0.75), LETTERS),
  ]);
  const before = savedOf(market)[0];
  let table = await tableOf(page, 't');
  // A drag from a cell of a table not selected moves all of it.
  const from = middleOf(table, 1, 1);
  await dragFrom(page, from, { x: from.x + 90, y: from.y + 40 });
  await expect.poll(() => savedOf(market)[0]?.points).not.toEqual(before?.points);
  expect(savedTable(market)?.cells).toEqual(LETTERS);
  table = await tableOf(page, 't');
  // Anchored from its floating toolbar ("Anchor your tables": TradingView's blog, 2025).
  await expect(floating(page)).toBeVisible();
  await floating(page).getByRole('button', { name: 'Anchor' }).click();
  await expect.poll(() => savedOf(market)[0]?.anchored).not.toBeNull();
  table = await tableOf(page, 't');
  const origin = await paneOrigin(page);
  await page.mouse.move(origin.x + 40, origin.y + 40);
  for (let i = 0; i < 3; i++) await page.mouse.wheel(-400, 0);
  await settle(page);
  const after = await tableOf(page, 't');
  expect(after.xs).toEqual(table.xs);
  expect(after.ys).toEqual(table.ys);
});

test('gives the Table its floating toolbar and settings, as TradingView’s', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async ({ bar, price }) => [
    await storedTable(page, 't', bar(0.3), price(0.75), LETTERS),
  ]);
  await clickAt(page, middleOf(await tableOf(page, 't'), 1, 1));
  await expect(floating(page)).toBeVisible();
  // TradingView's image of a table's floating toolbar (September 2025): its template, add a
  // column and a row, its border, background and text colors, then its settings, lock, anchor,
  // remove and more.
  expect(await toolbarNames(page)).toEqual([
    'Templates',
    'Add column to right',
    'Add row below',
    'Line color',
    'Background color',
    'Text color',
    'Settings',
    'Lock',
    'Anchor',
    'Remove',
    'More',
  ]);
  await floating(page).getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog', { name: 'Table' });
  await expect(dialog).toBeVisible();
  // Its Style tab: Background, Border, Text (its color and size), Text alignment; then
  // Visibility (its Help Center's Table settings).
  await expect(dialog.getByRole('tab')).toHaveText(['Style', 'Visibility']);
  const panel = dialog.getByRole('tabpanel');
  const rows: number[] = [];
  for (const name of ['Background', 'Border', 'Text', 'Text alignment']) {
    const label = panel.getByText(name, { exact: true });
    await expect(label).toBeVisible();
    rows.push((await label.boundingBox())?.y ?? 0);
  }
  expect(rows).toEqual([...rows].sort((a, b) => a - b));
  await expect(panel.getByRole('button', { name: /^Background/ })).toBeVisible();
  await expect(panel.getByRole('button', { name: /^Border/ })).toBeVisible();
  await expect(panel.getByRole('button', { name: /^Text color/ })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Bold' })).toHaveCount(0);
  await panel.getByRole('button', { name: 'Font size' }).click();
  await page
    .getByRole('listbox', { name: 'Font size' })
    .getByRole('option', { name: '20' })
    .click();
  await panel.getByRole('button', { name: 'Text alignment' }).click();
  await page
    .getByRole('listbox', { name: 'Text alignment' })
    .getByRole('option', { name: 'Center' })
    .click();
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => savedOf(market)[0]?.style.text.size).toBe(20);
  expect(savedOf(market)[0]?.style.text.alignH).toBe('center');
  // Its rows as tall as a line of 20 px text needs: 38 px.
  expect(gaps((await tableOf(page, 't')).ys)).toEqual([38, 38, 38]);
  // Locked: its rows and columns can't be added.
  await floating(page).getByRole('button', { name: 'Lock' }).click();
  await expect.poll(() => savedOf(market)[0]?.locked).toBe(true);
  await expect(floating(page).getByRole('button', { name: 'Add column to right' })).toBeDisabled();
  await expect(floating(page).getByRole('button', { name: 'Add row below' })).toBeDisabled();
});

test('greys out a full Table’s Add column, and drops a selected Table with Delete', async ({
  page,
  market,
}) => {
  const wide = Array.from({ length: 2 }, () =>
    Array.from({ length: MAX_TABLE_COLUMNS }, (_, c) => `${c}`),
  );
  await withDrawings(page, market, async ({ bar, price }) => [
    await storedTable(page, 't', bar(0.1), price(0.9), wide),
  ]);
  await clickAt(page, middleOf(await tableOf(page, 't'), 1, 0));
  await expect(floating(page)).toBeVisible();
  await expect(floating(page).getByRole('button', { name: 'Add column to right' })).toBeDisabled();
  await expect(floating(page).getByRole('button', { name: 'Add row below' })).toBeEnabled();
  await page.keyboard.press('Delete');
  await expect.poll(() => savedOf(market).length).toBe(0);
});

test('draws the Table at TradingView’s sizes, in device px at 2×', async ({ page, market }) => {
  await withDrawings(page, market, async ({ bar, price }) => [
    await storedTable(page, 't', bar(0.3), price(0.75), [
      ['Price', '', ''],
      ['', '', ''],
      ['', '', ''],
    ]),
  ]);
  // The bars hidden: only the grid behind the table.
  await hide(page, { bars: true });
  const sizes: Record<string, unknown> = {};
  const near = (measured: number, expected: number, what: string, within = 1) => {
    sizes[what] = measured;
    expect(
      Math.abs(measured - expected),
      `${what}: ${measured} device px for ${expected}`,
    ).toBeLessThanOrEqual(within);
  };
  const table = await tableOf(page, 't');
  const clip = clipOf(table.box, 6);
  const device = (x: number, y: number) => ({ x: (x - clip.x) * 2, y: (y - clip.y) * 2 });
  await page.mouse.move(1, 1);
  await settle(page);
  const shown = PNG.sync.read(await page.screenshot({ clip }));
  await hide(page, { drawings: true });
  const without = PNG.sync.read(await page.screenshot({ clip }));
  await hide(page, { drawings: false });
  // Its lines, #575757 on the chart, stand out by far more than its background on the grid's
  // lines does: a threshold of 40 sees them alone.
  const lines = changes(shown, without, 40);
  // Four lines across, 1 px each, 120 px apart; four down, the first row 32 px tall with its
  // line of 14 px text, the others 31 (its image of September 2025).
  const across = runs(lines.columns(), 150);
  expect(across.map((run) => run.size)).toEqual([2, 2, 2, 2]);
  const starts = across.map((run) => run.first);
  near(nth(starts, 1) - nth(starts, 0), 240, 'column 1');
  near(nth(starts, 2) - nth(starts, 1), 240, 'column 2');
  near(nth(starts, 3) - nth(starts, 2), 240, 'column 3');
  const down = runs(lines.rows(), 600);
  expect(down.map((run) => run.size)).toEqual([2, 2, 2, 2]);
  const tops = down.map((run) => run.first);
  near(nth(tops, 1) - nth(tops, 0), 64, 'row 1 with text');
  near(nth(tops, 2) - nth(tops, 1), 62, 'row 2');
  near(nth(tops, 3) - nth(tops, 2), 62, 'row 3');
  // Its lines the Border's color, its cells its Background's.
  const line = colorAt(shown, nth(starts, 0) + 1, (nth(tops, 1) + nth(tops, 2)) / 2);
  expect(line).toEqual({ r: 0x57, g: 0x57, b: 0x57 });
  const inside = colorAt(
    shown,
    (nth(starts, 1) + nth(starts, 2)) / 2,
    (nth(tops, 2) + nth(tops, 3)) / 2,
  );
  expect(inside).toEqual({ r: 0x0f, g: 0x0f, b: 0x0f });
  // Its text 10 px right of its cell's left line, the ink's first column (TradingView's image:
  // 10 px from the line's left).
  const text = changes(shown, without, 60);
  let ink = -1;
  for (let x = nth(starts, 0) + 2; x < nth(starts, 1) && ink < 0; x++) {
    for (let y = nth(tops, 0) + 2; y < nth(tops, 1); y++) {
      if (text.at(x, y)) {
        ink = x;
        break;
      }
    }
  }
  near(ink - nth(starts, 0), 20, 'text from its line', 2);
  // A cell picked: its blue 2 px inside its lines (#2962FF).
  await clickAt(page, middleOf(table, 1, 1));
  await expect(typingField(page)).toHaveCount(0);
  await clickAt(page, middleOf(table, 1, 1));
  await expect(typingField(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await page.mouse.move(1, 1);
  await settle(page);
  const picked = PNG.sync.read(await page.screenshot({ clip }));
  const blue = (x: number, y: number) => {
    const { r, g, b } = colorAt(picked, x, y);
    return r === 0x29 && g === 0x62 && b === 0xff;
  };
  const middleY = (nth(tops, 1) + nth(tops, 2)) / 2;
  const blueRun = Array.from({ length: 12 }, (_, i) => blue(nth(starts, 1) + i, middleY));
  // Its line's 2 device px, then 4 of blue, then the cell.
  expect(blueRun).toEqual([
    false,
    false,
    true,
    true,
    true,
    true,
    false,
    false,
    false,
    false,
    false,
    false,
  ]);
  // A border under the pointer: a band 7 px wide, TradingView's blue at 20% (its Help Center: "it
  // will be highlighted in blue").
  const edge = { x: (table.xs[2] as number) + 0.5, y: middleOf(table, 2, 0).y };
  await page.mouse.move(edge.x, edge.y, { steps: 4 });
  await expect.poll(async () => (await tableOf(page, 't')).edge).toEqual({ row: null, column: 1 });
  await settle(page);
  const hovered = PNG.sync.read(await page.screenshot({ clip }));
  const band = changes(hovered, picked, 4);
  // Measured across its first row, clear of the crosshair's line at the pointer.
  const row = Math.round(device(0, middleOf(table, 0, 1).y).y);
  const changed = runs(
    Array.from({ length: hovered.width }, (_, x) => band.at(x, row)),
    1,
  );
  expect(changed).toHaveLength(1);
  near(changed[0]?.size ?? 0, 14, 'border band');
  const tint = colorAt(hovered, (changed[0]?.first ?? 0) + 1, row);
  // rgba(41, 98, 255, 0.2) over #0F0F0F.
  expect(Math.abs(tint.r - 20)).toBeLessThanOrEqual(2);
  expect(Math.abs(tint.g - 32)).toBeLessThanOrEqual(2);
  expect(Math.abs(tint.b - 63)).toBeLessThanOrEqual(2);
  test.info().annotations.push({ type: 'sizes', description: JSON.stringify(sizes) });
  await hide(page, { bars: false });
});

test('typing in a cell of a big Table among forty tables keeps every task short', {
  tag: '@speed',
}, async ({ page, market }) => {
  await openChart(page);
  const { bar, price } = await spots(page);
  const many: Drawing[] = [];
  for (let i = 0; i < 40; i++) {
    const cells = Array.from({ length: 10 }, (_, r) =>
      Array.from({ length: 10 }, (_, c) => `${i}:${r},${c}`),
    );
    many.push(
      await storedTable(
        page,
        `t${i}`,
        bar(0.02 + (i % 8) / 9),
        price(0.95 - Math.floor(i / 8) / 6),
        cells,
      ),
    );
  }
  market.drawings.set(SYMBOL, many);
  await page.reload();
  await openChart(page);
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(40);
  await page.evaluate(() => {
    const tasks: number[] = [];
    (window as unknown as { tasks: number[] }).tasks = tasks;
    new PerformanceObserver((entries) => {
      for (const entry of entries.getEntries()) tasks.push(entry.duration);
    }).observe({ type: 'longtask' });
  });
  const table = await tableOf(page, 't0');
  await clickAt(page, middleOf(table, 0, 0));
  await clickAt(page, middleOf(table, 0, 0));
  await expect(typingField(page)).toBeFocused();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Typed among forty tables, one key at a time', { delay: 20 });
  for (let i = 0; i < 5; i++) await page.keyboard.press('Tab');
  await page.keyboard.press('Escape');
  await expect
    .poll(() => market.drawings.get(SYMBOL)?.find((d) => d.id === 't0')?.table?.cells[0]?.[0])
    .toBe('Typed among forty tables, one key at a time');
  await settle(page);
  const tasks = await page.evaluate(() => (window as unknown as { tasks: number[] }).tasks);
  test.info().annotations.push({ type: 'long tasks', description: tasks.join(', ') || 'none' });
  expect(Math.max(0, ...tasks), `long tasks: ${tasks.join(', ')}`).toBeLessThan(100);
});
