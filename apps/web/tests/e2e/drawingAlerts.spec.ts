import type { Locator, Page } from '@playwright/test';
import { type Bar, type Drawing, type DrawingTool, newDrawing } from '@tradingnerd/core';
import { PNG } from 'pngjs';
import {
  chartBars,
  chartCall,
  chartState,
  expect,
  LAST_DAY,
  openChart,
  paneOrigin,
  settle,
  test,
} from './fixtures';

/**
 * Alerts on drawings, milestones D6b and D7b (docs/SPEC.md §5.27): a line's, a channel's, a
 * rectangle's or a Fib tool's alert, opened from its floating toolbar's Add alert, its right-click
 * menu's "Add alert on trendline…", ⌥A with it selected, or its Object tree row's menu
 * (TradingView's Help Center, its images of November 2025, May 2026 and October 2026); the Create
 * alert dialog, its drawing fixed when it's opened on one, else a third drop-down of the chart's
 * drawings, a Fib tool's level or zone, and each tool's conditions; the alert triggered by the
 * price crossing its drawing; the clock mark beside a drawing with alerts, grey once they've
 * stopped, which describes its alert hovered and opens it double-clicked; the toolbar's button lit
 * meanwhile; and its alerts going with the drawing, undo bringing them back.
 */

const SYMBOL = 'BINANCE:XRPUSDT';

interface Pt {
  x: number;
  y: number;
}

interface AlertsDebug {
  drawings: Drawing[];
  selection: string[];
  cursor: string | null;
  alertMarks: {
    id: string;
    level: number | null;
    pane: number;
    x: number;
    y: number;
    color: string;
    state: string;
    title: string;
  }[];
}

type DebugWindow = {
  __tradingNerd?: {
    chart: { debugDrawings(): AlertsDebug; selectDrawings(ids: string[]): void } | null;
  };
};

async function debugOf(page: Page): Promise<AlertsDebug> {
  const state = await page.evaluate(
    () => (window as unknown as DebugWindow).__tradingNerd?.chart?.debugDrawings() ?? null,
  );
  if (!state) throw new Error('The chart is not mounted');
  return state;
}

const marksOf = async (page: Page) =>
  (await debugOf(page)).alertMarks.map(({ id, state }) => ({ id, state }));

/** A drawing's alert mark's middle, in page px. */
async function markOf(page: Page, id: string): Promise<Pt> {
  const origin = await paneOrigin(page);
  const mark = (await debugOf(page)).alertMarks.find((m) => m.id === id);
  if (!mark) throw new Error(`Drawing ${id} has no mark`);
  return { x: origin.x + mark.x, y: origin.y + mark.y };
}

/** The page point of a bar and a price on the price pane. */
async function pointOf(page: Page, bar: number, price: number): Promise<Pt> {
  const origin = await paneOrigin(page);
  const x = await chartCall<number | null>(page, 'barX', bar);
  const y = await chartCall<number | null>(page, 'priceToY', price);
  if (x === null || y === null) throw new Error(`Bar ${bar} at ${price} is not on the chart`);
  return { x: origin.x + x, y: origin.y + y };
}

/** A drawing as the gateway would hold it, at bars (by index) and prices of the chart's history. */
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

/** The chart opened again on these drawings, kept by the fake gateway. */
async function seed(page: Page, market: { drawings: Map<string, Drawing[]> }, list: Drawing[]) {
  market.drawings.set(SYMBOL, list);
  await page.reload();
  await openChart(page);
  await expect.poll(async () => (await debugOf(page)).drawings.length).toBe(list.length);
}

/**
 * The chart's last bar, and a level over the price that the view shows: a flat line there is
 * above the live bar (its high 1.3226) and on the chart.
 */
async function view(page: Page) {
  const bars = await chartBars(page);
  const state = await chartState(page);
  const prices = state.priceRange;
  const range = state.logicalRange;
  if (!prices || !range) throw new Error('The chart has no range yet');
  const level = Math.round((1.3226 + (prices.to - 1.3226) * 0.5) * 1e4) / 1e4;
  expect(level, `the view's prices: ${prices.from} to ${prices.to}`).toBeGreaterThan(1.33);
  return { last: bars.length - 1, level, range };
}

const select = (page: Page, ids: string[]) =>
  page.evaluate(
    (next) => (window as unknown as DebugWindow).__tradingNerd?.chart?.selectDrawings(next),
    ids,
  );

const dialog = (page: Page) => page.getByRole('dialog', { name: /alert on XRPUSDT/ });
const panel = (page: Page) => page.getByRole('complementary', { name: 'Alerts panel' });
const toasts = (page: Page) =>
  page.getByRole('region', { name: 'Alert notifications' }).getByRole('status');
const openPanel = (page: Page) =>
  page.getByRole('navigation', { name: 'Panels' }).getByRole('button', { name: 'Alerts' }).click();
/** The dialog's top bar opens it on the price, with every drawing of the chart in its Target. */
const openFromTopBar = (page: Page) =>
  page.getByRole('button', { name: 'Alert', exact: true }).click();
const floating = (page: Page) => page.getByRole('toolbar', { name: 'Drawing toolbar' });
const drawingMenu = (page: Page) => page.getByRole('menu', { name: 'Drawing', exact: true });
const menuItems = (menu: Locator) => menu.locator(':scope > [role="menuitem"]');

/** Picks an option of one of the dialog's drop-downs (their lists open over the page). */
async function choose(page: Page, field: string, option: string) {
  await dialog(page).getByRole('button', { name: field }).click();
  await page
    .getByRole('listbox', { name: field })
    .getByRole('option', { name: option, exact: true })
    .click();
  await expect(dialog(page).getByRole('button', { name: field })).toHaveText(option);
}

/** A drop-down's options, read with its list open, then closed on the one already chosen. */
async function optionsOf(page: Page, field: string): Promise<string[]> {
  const button = dialog(page).getByRole('button', { name: field });
  const chosen = await button.textContent();
  await button.click();
  const list = page.getByRole('listbox', { name: field });
  const names = await list.getByRole('option').allTextContents();
  await list.getByRole('option', { name: chosen ?? '', exact: true }).click();
  return names;
}

/** The live daily bar, at `close`. */
const live = (close: number) => ({
  time: LAST_DAY,
  open: 1.3115,
  high: Math.max(1.3226, close),
  low: Math.min(1.2902, close),
  close,
  volume: 2e7,
});

const near = (seen: [number, number, number], want: [number, number, number], within = 12) =>
  seen.every((value, i) => Math.abs(value - (want[i] as number)) <= within);

test('Add alert on a trend line: the price crossing the line triggers it, and a double-click on its mark opens it', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { last, level } = await view(page);
  // A flat trend line over the price, from 30 bars back to 10: extended, it's at the live bar.
  await seed(page, market, [
    await stored(page, 't', 'trend-line', [
      [last - 30, level],
      [last - 10, level],
    ]),
  ]);
  const on = await pointOf(page, last - 20, level);
  await page.mouse.click(on.x, on.y);
  await expect.poll(async () => (await debugOf(page)).selection).toEqual(['t']);
  // Its floating toolbar: Add alert between Settings and Lock (TradingView's image of
  // November 2025).
  const buttons = await floating(page)
    .getByRole('button')
    .evaluateAll((list) => list.map((b) => b.getAttribute('aria-label')));
  const settings = buttons.indexOf('Settings');
  expect(buttons.slice(settings, settings + 3)).toEqual(['Settings', 'Add alert', 'Lock']);
  await floating(page).getByRole('button', { name: 'Add alert' }).click();

  const create = dialog(page);
  await expect(create).toHaveAccessibleName('Create alert on XRPUSDT');
  // The symbol and the drawing in fixed boxes, as TradingView's video of August 2026 has them, and
  // Crossing: a line's five conditions, the bar triggers.
  await expect(create.getByRole('button', { name: 'Source' })).toHaveCount(0);
  await expect(create.getByRole('button', { name: 'Target' })).toHaveCount(0);
  await expect(create.getByText('XRPUSDT', { exact: true })).toBeVisible();
  await expect(create.getByText('Trendline', { exact: true })).toBeVisible();
  await expect(create.getByRole('button', { name: 'Condition' })).toHaveText('Crossing');
  expect(await optionsOf(page, 'Condition')).toEqual([
    'Crossing',
    'Crossing Up',
    'Crossing Down',
    'Greater Than',
    'Less Than',
  ]);
  expect(await optionsOf(page, 'Trigger')).toEqual([
    'Once only',
    'Once per bar',
    'Once per bar close',
    'Once per minute',
  ]);
  // No value: the drawing is the level. The message names the place and the condition.
  await expect(create.getByLabel('Value')).toHaveCount(0);
  await expect(create).toContainText('XRPUSDT, 1D');
  await expect(create.getByLabel('Message')).toHaveValue('XRPUSDT, 1D Crossing trendline');
  await choose(page, 'Condition', 'Crossing Up');
  const message = 'XRPUSDT, 1D Crossing Up trendline';
  await expect(create.getByLabel('Message')).toHaveValue(message);
  // Hovered, all of it, however long.
  await expect(create.getByLabel('Message')).toHaveAttribute('title', message);
  await create.getByRole('button', { name: 'Create' }).click();
  await expect(create).toBeHidden();

  await openPanel(page);
  const row = panel(page).getByRole('listitem').filter({ hasText: 'trendline' });
  await expect(row).toContainText('XRPUSDT, 1D · Crossing Up trendline');
  await expect(row).toContainText('Active');
  // Its mark beside the line, in the line's color.
  await expect.poll(() => marksOf(page)).toEqual([{ id: 't', state: 'active' }]);
  const color = (await debugOf(page)).drawings[0]?.style.color.slice(0, 7);
  expect((await debugOf(page)).alertMarks[0]?.color).toBe(color);

  // Under the line, then over it within the day: it triggers, once.
  await expect.poll(() => market.streams('bars')).toBe(2);
  await market.sendBar(live(level - 0.01));
  await page.waitForTimeout(300);
  await expect(toasts(page)).toHaveCount(0);
  await market.sendBar(live(level + 0.01));
  await expect(toasts(page)).toHaveCount(1);
  await expect(toasts(page).first()).toContainText('XRPUSDT, 1D Crossing Up trendline');
  await expect(row).toContainText('Stopped — Triggered');
  // Its mark goes grey.
  await expect.poll(() => marksOf(page)).toEqual([{ id: 't', state: 'stopped' }]);
  await page.getByRole('button', { name: 'Close notification' }).click();

  // Hovered, the mark describes its alert; a click selects its line, as one on the line does; a
  // double-click opens the alert, not the line's settings.
  await select(page, []);
  const mark = await markOf(page, 't');
  await page.mouse.move(mark.x, mark.y, { steps: 3 });
  await expect.poll(async () => (await debugOf(page)).cursor).toBe('pointer');
  await expect(page.getByTitle('XRPUSDT, 1D Crossing Up trendline')).toBeVisible();
  const edit = page.getByRole('dialog', { name: 'Edit alert on XRPUSDT' });
  await page.mouse.click(mark.x, mark.y);
  await expect.poll(async () => (await debugOf(page)).selection).toEqual(['t']);
  await page.waitForTimeout(600);
  await expect(edit).toBeHidden();
  await page.mouse.dblclick(mark.x, mark.y);
  await expect(edit).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(edit.getByRole('button', { name: 'Condition' })).toHaveText('Crossing Up');
  await expect(edit.getByText('Trendline', { exact: true })).toBeVisible();
  // Saved, it starts again: active, its mark in the line's color.
  await edit.getByRole('button', { name: 'Save' }).click();
  await expect(row).toContainText('Active');
  await expect.poll(() => marksOf(page)).toEqual([{ id: 't', state: 'active' }]);
});

test('the right-click menu, ⌥A and the Object tree open an alert on a channel, a rectangle or a vertical line', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { last, level } = await view(page);
  const low = level - 0.1;
  // A Text with its words: an empty one goes once it's let go (D5a).
  const text = await stored(page, 'x', 'text', [[last - 70, level]]);
  await seed(page, market, [
    await stored(page, 'c', 'parallel-channel', [
      [last - 60, low],
      [last - 40, low],
      [last - 50, low - 0.05],
    ]),
    await stored(page, 'r', 'rectangle', [
      [last - 30, level],
      [last - 20, level - 0.05],
    ]),
    await stored(page, 'v', 'vertical-line', [[last - 5, level]]),
    { ...text, style: { ...text.style, text: { ...text.style.text, value: 'Note' } } },
  ]);
  // The rectangle's right-click menu starts with its alert, ⌥A (TradingView's image of May 2026).
  const edge = await pointOf(page, last - 25, level);
  await page.mouse.click(edge.x, edge.y, { button: 'right' });
  const first = menuItems(drawingMenu(page)).first();
  await expect(first).toHaveText(/^Add alert on rectangle…(⌥ A|Alt \+ A)$/);
  await first.click();
  const create = dialog(page);
  await expect(create.getByText('Rectangle', { exact: true })).toBeVisible();
  await expect(create.getByRole('button', { name: 'Target' })).toHaveCount(0);
  await expect(create.getByRole('button', { name: 'Condition' })).toHaveText('Entering rectangle');
  expect(await optionsOf(page, 'Condition')).toEqual([
    'Entering rectangle',
    'Exiting rectangle',
    'Inside rectangle',
    'Outside rectangle',
    'Greater Than',
    'Less Than',
  ]);
  // Its mark: outside its top left corner, 14 px left of it and 13 above (TradingView's video of
  // August 2026).
  await create.getByRole('button', { name: 'Create' }).click();
  await expect.poll(() => marksOf(page)).toEqual([{ id: 'r', state: 'active' }]);
  const corner = await pointOf(page, last - 30, level);
  const rectangle = await markOf(page, 'r');
  expect(rectangle.x).toBeCloseTo(corner.x - 14, 1);
  expect(rectangle.y).toBeCloseTo(corner.y - 13, 1);

  // From the top bar, the dialog is on the price, its third drop-down the chart's drawings that
  // take an alert: not the Text.
  await select(page, []);
  await openFromTopBar(page);
  await expect(create.getByRole('button', { name: 'Target' })).toHaveText('Value');
  expect(await optionsOf(page, 'Target')).toEqual([
    'Value',
    'Parallel channel',
    'Rectangle',
    'Vertical line',
  ]);
  // A vertical line: Crossing alone, and no trigger to choose.
  await choose(page, 'Target', 'Vertical line');
  await expect(create.getByRole('button', { name: 'Condition' })).toHaveCount(0);
  await expect(create).toContainText('Crossing');
  await expect(create.getByRole('button', { name: 'Trigger' })).toHaveCount(0);
  await expect(create.getByLabel('Message')).toHaveValue('XRPUSDT, 1D Crossing vertical line');
  // Value: a price alert again, at the price.
  await choose(page, 'Target', 'Value');
  await expect(create.getByLabel('Value')).toHaveValue('1.2955');
  await expect(create.getByLabel('Message')).toHaveValue('XRPUSDT Crossing 1.2955');
  await create.getByRole('button', { name: 'Cancel' }).click();
  await expect(create).toBeHidden();

  // ⌥A with the channel selected: its alert, Entering channel first.
  await select(page, ['c']);
  await page.keyboard.press('Alt+KeyA');
  await expect(create.getByText('Parallel channel', { exact: true })).toBeVisible();
  expect(await optionsOf(page, 'Condition')).toEqual([
    'Entering channel',
    'Exiting channel',
    'Inside channel',
    'Outside channel',
  ]);
  await create.getByRole('button', { name: 'Cancel' }).click();
  // With the Text selected, ⌥A opens a price alert.
  await select(page, ['x']);
  await page.keyboard.press('Alt+KeyA');
  await expect(create.getByRole('button', { name: 'Target' })).toHaveText('Value');
  await create.getByRole('button', { name: 'Cancel' }).click();

  // The Object tree's row menu for the vertical line.
  await page
    .getByRole('navigation', { name: 'Panels' })
    .getByRole('button', { name: 'Object tree and data window' })
    .click();
  const tree = page
    .getByRole('complementary', { name: 'Object tree panel' })
    .getByRole('tree', { name: 'Objects' });
  await tree.locator('[data-row="d:v"]').click({ button: 'right' });
  const treeMenu = page.getByRole('menu', { name: 'Object tree' });
  await expect(menuItems(treeMenu).first()).toHaveText(
    /^Add alert on vertical line…(⌥ A|Alt \+ A)$/,
  );
  await menuItems(treeMenu).first().click();
  await expect(create.getByText('Vertical line', { exact: true })).toBeVisible();
  await create.getByRole('button', { name: 'Create' }).click();
  await expect(create).toBeHidden();
  // Its mark: left of it, halfway down the pane.
  await expect
    .poll(() => marksOf(page))
    .toEqual([
      { id: 'r', state: 'active' },
      { id: 'v', state: 'active' },
    ]);
  const line = await pointOf(page, last - 5, level);
  const mark = await markOf(page, 'v');
  expect(mark.x).toBeCloseTo(line.x - 17, 0);
  // The Text's menu has no alert.
  await tree.locator('[data-row="d:x"]').click({ button: 'right' });
  await expect(menuItems(treeMenu).first()).not.toHaveText(/Add alert/);
  await page.keyboard.press('Escape');
});

test('a drawing’s alerts follow it when it’s moved, go when it’s removed, and come back on undo', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { last, level } = await view(page);
  await seed(page, market, [
    await stored(page, 'h', 'horizontal-line', [[last - 20, level]]),
    await stored(page, 'k', 'trend-line', [
      [last - 40, level - 0.1],
      [last - 30, level - 0.05],
    ]),
  ]);
  await select(page, ['h']);
  await page.keyboard.press('Alt+KeyA');
  const create = dialog(page);
  await expect(create.getByText('Horizontal line', { exact: true })).toBeVisible();
  await create.getByLabel('Alert name').fill('Resistance');
  await create.getByRole('button', { name: 'Create' }).click();
  await expect(create).toBeHidden();
  await openPanel(page);
  const row = panel(page).getByRole('listitem').filter({ hasText: 'Resistance' });
  await expect(row).toContainText('XRPUSDT, 1D · Crossing horizontal line');
  // The alert as the app keeps it, in this browser's storage.
  const levelOf = () =>
    page.evaluate(() => {
      const list = JSON.parse(localStorage.getItem('tn.alerts') ?? '[]') as {
        condition: { points?: { price: number }[] };
      }[];
      return list[0]?.condition.points?.[0]?.price;
    });
  await expect.poll(levelOf).toBe(level);

  // Dragged up, its alert follows it, and its mark with it.
  const from = await pointOf(page, last - 20, level);
  const before = await markOf(page, 'h');
  await page.mouse.move(from.x, from.y, { steps: 2 });
  await page.mouse.down();
  await page.mouse.move(from.x, from.y - 40, { steps: 8 });
  await page.mouse.up();
  await expect.poll(levelOf).toBeGreaterThan(level);
  const after = await markOf(page, 'h');
  expect(after.y).toBeCloseTo(before.y - 40, 0);
  await expect(row).toContainText('Active');

  // Removed, its alert goes; undo brings both back, the alert as it was.
  await select(page, ['h']);
  await page.keyboard.press('Delete');
  await expect.poll(async () => (await debugOf(page)).drawings.map((d) => d.id)).toEqual(['k']);
  await expect(row).toHaveCount(0);
  await expect.poll(() => marksOf(page)).toEqual([]);
  await page.keyboard.press('ControlOrMeta+KeyZ');
  await expect
    .poll(async () => (await debugOf(page)).drawings.map((d) => d.id))
    .toEqual(['h', 'k']);
  await expect(row).toContainText('XRPUSDT, 1D · Crossing horizontal line');
  await expect.poll(() => marksOf(page)).toEqual([{ id: 'h', state: 'active' }]);
  // An indicator's pane's line or several drawings: no Add alert on the floating toolbar.
  await select(page, ['h', 'k']);
  await expect(floating(page)).toBeVisible();
  await expect(floating(page).getByRole('button', { name: /alert/i })).toHaveCount(0);
});

/** Rows of a Fib tool's levels by coefficient, in the order its settings list them. */
const rowOf = (drawing: Drawing, coeff: number) =>
  drawing.style.levels.findIndex((level) => level.coeff === coeff);

test('a Fib retracement’s alert is on one of its levels, chosen beside it, and its text is the message (D7b)', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { last, level } = await view(page);
  // Its 0.5 at the level, over the price; its levels 0.02 apart for each tenth.
  const fib = await stored(page, 'f', 'fib-retracement', [
    [last - 40, level + 0.1],
    [last - 20, level - 0.1],
  ]);
  const half = rowOf(fib, 0.5);
  (fib.style.levels[half] as Drawing['style']['levels'][number]).text = 'Strong resistance';
  await seed(page, market, [fib]);
  await select(page, ['f']);
  await floating(page).getByRole('button', { name: 'Add alert' }).click();
  const create = dialog(page);
  // TradingView's image of May 2026: the price can still be changed for a script, the drawing
  // can't, and its level is beside it.
  await expect(create.getByRole('button', { name: 'Source' })).toHaveText('XRPUSDT');
  await expect(create.getByRole('button', { name: 'Target' })).toHaveCount(0);
  const fixed = create.getByText('Fib retracement', { exact: true });
  await expect(fixed).toBeVisible();
  const levels = create.getByRole('button', { name: 'Level' });
  await expect(levels).toHaveText(`0.5 (${level.toFixed(4)})`);
  const boxes = [await fixed.boundingBox(), await levels.boundingBox()];
  expect(boxes[1]?.y).toBe(boxes[0]?.y);
  expect(boxes[1]?.width).toBeCloseTo(boxes[0]?.width ?? 0, 1);
  expect((boxes[1]?.x ?? 0) - ((boxes[0]?.x ?? 0) + (boxes[0]?.width ?? 0))).toBeCloseTo(8, 1);
  // Its shown levels in its settings' order, each with its price: level 0 at its second point.
  const shown = fib.style.levels.filter((l) => l.visible).map((l) => l.coeff);
  const offered = await optionsOf(page, 'Level');
  expect(offered.map((text) => Number(text.split(' ')[0]))).toEqual(shown);
  expect(offered[0]).toBe(`0 (${(level - 0.1).toFixed(4)})`);
  expect(offered).toContain(`1 (${(level + 0.1).toFixed(4)})`);
  expect(await optionsOf(page, 'Condition')).toEqual([
    'Crossing',
    'Crossing Up',
    'Crossing Down',
    'Greater Than',
    'Less Than',
    'Entering Channel',
    'Exiting Channel',
    'Inside Channel',
    'Outside Channel',
  ]);
  // Its level's text is the message; one without names the level.
  await expect(create.getByLabel('Message')).toHaveValue('Strong resistance');
  await choose(page, 'Level', `0.618 (${(level + 0.0236).toFixed(4)})`);
  await expect(create.getByLabel('Message')).toHaveValue(
    'XRPUSDT, 1D Crossing Fib retracement level 0.618',
  );
  await choose(page, 'Level', `0.5 (${level.toFixed(4)})`);
  await create.getByRole('button', { name: 'Create' }).click();
  await expect(create).toBeHidden();

  // Its mark: on the level, 14 px past its right end, in the level's color.
  await expect.poll(() => marksOf(page)).toEqual([{ id: 'f', state: 'active' }]);
  const end = await pointOf(page, last - 20, level);
  const mark = await markOf(page, 'f');
  expect(mark.x).toBeCloseTo(end.x + 14, 1);
  expect(mark.y).toBeCloseTo(end.y, 1);
  expect((await debugOf(page)).alertMarks[0]).toMatchObject({
    level: half,
    color: fib.style.levels[half]?.color,
    title: 'XRPUSDT, 1D Crossing Fib retracement level 0.5',
  });

  // The toolbar's button is lit now, and opens the alert.
  const lit = floating(page).getByRole('button', { name: 'Edit alert' });
  await expect(lit).toBeVisible();
  await expect(floating(page).getByRole('button', { name: 'Add alert' })).toHaveCount(0);
  await lit.click();
  const edit = page.getByRole('dialog', { name: 'Edit alert on XRPUSDT' });
  await expect(edit.getByText('Fib retracement', { exact: true })).toBeVisible();
  await expect(edit.getByRole('button', { name: 'Level' })).toHaveText(`0.5 (${level.toFixed(4)})`);
  await edit.getByRole('button', { name: 'Cancel' }).click();

  // The price crossing the level triggers it with the level's text; the button is as before.
  await expect.poll(() => market.streams('bars')).toBe(2);
  await market.sendBar(live(level - 0.005));
  await page.waitForTimeout(300);
  await expect(toasts(page)).toHaveCount(0);
  await market.sendBar(live(level + 0.005));
  await expect(toasts(page)).toHaveCount(1);
  await expect(toasts(page).first()).toContainText('Strong resistance');
  await expect.poll(() => marksOf(page)).toEqual([{ id: 'f', state: 'stopped' }]);
  await expect(floating(page).getByRole('button', { name: 'Add alert' })).toBeVisible();
});

test('a Fib tool’s zone alert has an Upper and a Lower bound, and follows its levels (D7b)', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { last, level } = await view(page);
  const fib = await stored(page, 'e', 'trend-based-fib-extension', [
    [last - 60, level - 0.2],
    [last - 50, level - 0.1],
    [last - 30, level - 0.05],
  ]);
  await seed(page, market, [fib]);
  await select(page, ['e']);
  await page.keyboard.press('Alt+KeyA');
  const create = dialog(page);
  await expect(create.getByText('Trend-based fib extension', { exact: true })).toBeVisible();
  await choose(page, 'Condition', 'Entering Channel');
  // Its two rows, "Fib level" and a level each (TradingView's image of May 2026), the drawing's
  // name nowhere: the higher price is the Upper bound.
  await expect(create.getByText('Trend-based fib extension', { exact: true })).toHaveCount(0);
  await expect(create.getByRole('button', { name: 'Level', exact: true })).toHaveCount(0);
  await expect(create.getByText('Fib level', { exact: true })).toHaveCount(2);
  const priceOf = (coeff: number) => (level - 0.05 + 0.1 * coeff).toFixed(4);
  const bound = (name: string) => create.getByRole('button', { name });
  await expect(bound('Upper bound')).toHaveText(`0.618 (${priceOf(0.618)})`);
  await expect(bound('Lower bound')).toHaveText(`0.382 (${priceOf(0.382)})`);
  await expect(create.getByLabel('Message')).toHaveValue(
    'XRPUSDT, 1D Entering Channel trend-based fib extension levels 0.618 and 0.382',
  );
  // The rows are as far apart as the Condition's own, 42 px.
  const tops = await Promise.all(
    [bound('Condition'), bound('Upper bound'), bound('Lower bound')].map(
      async (field) => (await field.boundingBox())?.y ?? 0,
    ),
  );
  expect(tops.map((top) => top - (tops[0] ?? 0))).toEqual([0, 42, 84]);
  // Neither bound offers the other's level.
  const uppers = (await optionsOf(page, 'Upper bound')).map((text) => text.split(' ')[0]);
  expect(uppers).toContain('0.618');
  expect(uppers).not.toContain('0.382');
  await choose(page, 'Upper bound', `1 (${priceOf(1)})`);
  await expect(bound('Lower bound')).toHaveText(`0.382 (${priceOf(0.382)})`);
  // A bound chosen first stays while the other is chosen.
  await choose(page, 'Lower bound', `0.5 (${priceOf(0.5)})`);
  await expect(bound('Upper bound')).toHaveText(`1 (${priceOf(1)})`);
  await expect(bound('Lower bound')).toHaveText(`0.5 (${priceOf(0.5)})`);
  await create.getByRole('button', { name: 'Create' }).click();
  await expect(create).toBeHidden();

  // One mark, on its higher level; it goes with the level when it's hidden, the alert staying.
  const marks = async () =>
    (await debugOf(page)).alertMarks.map(({ level: row, title }) => [
      row === null ? null : fib.style.levels[row]?.coeff,
      title,
    ]);
  const title = 'XRPUSDT, 1D Entering Channel trend-based fib extension levels 1 and 0.5';
  await expect.poll(marks).toEqual([[1, title]]);
  await openPanel(page);
  const row = panel(page).getByRole('listitem').filter({ hasText: 'extension' });
  await expect(row).toContainText('Active');
  const y = (await pointOf(page, last - 25, Number(priceOf(1)))).y;
  const x = (await pointOf(page, last - 32, level)).x;
  await page.mouse.move(x, y, { steps: 2 });
  await page.keyboard.down('ControlOrMeta');
  await page.mouse.click(x, y, { button: 'middle' });
  await page.keyboard.up('ControlOrMeta');
  await expect.poll(marks).toEqual([]);
  await expect(row).toContainText('Active');
  // Edited, the hidden level is still offered, as the alert is on it.
  await row.hover();
  await row.getByRole('button', { name: 'Edit' }).click();
  await expect(bound('Upper bound')).toHaveText(`1 (${priceOf(1)})`);
  await create.getByRole('button', { name: 'Cancel' }).click();
  // Undone, it's back.
  await page.keyboard.press('ControlOrMeta+KeyZ');
  await expect.poll(marks).toEqual([[1, title]]);
});

/** A 2x shot of a square round a page point: each device px's color, from the point's own. */
async function closeUp(page: Page, at: Pt, radius: number) {
  await settle(page);
  const left = Math.floor(at.x - radius);
  const top = Math.floor(at.y - radius);
  const size = Math.ceil(radius * 2) + 1;
  const png = PNG.sync.read(
    await page.screenshot({ clip: { x: left, y: top, width: size, height: size } }),
  );
  /** Device px (i, j) from the point's, which is where the mark is painted from. */
  const origin = { x: Math.round(at.x * 2) - left * 2, y: Math.round(at.y * 2) - top * 2 };
  return (i: number, j: number): [number, number, number] => {
    const k = ((origin.y + j) * png.width + origin.x + i) * 4;
    return [png.data[k] ?? 0, png.data[k + 1] ?? 0, png.data[k + 2] ?? 0];
  };
}

/**
 * How much of the device px whose middle is (x, y), CSS px from the mark's middle, TradingView's
 * clock covers (docs/SPEC.md §7.8): a disc of radius 6, its hands cut out, two bells 1 px thick
 * from (∓7.15, −4.35) to (∓3.925, −7.65). 1 well inside it, 0 well outside, null near an edge.
 * The hands are 1 px thick, their edges on whole device px at 2x, so every px of theirs is off it.
 */
function clockCovers(x: number, y: number): 0 | 1 | null {
  const margin = 0.36; // half a device px's diagonal at 2x
  // How far outside a box or a disc the px is, below 0 inside it.
  const box = (l: number, t: number, r: number, b: number) => Math.max(l - x, x - r, t - y, y - b);
  const disc = Math.hypot(x, y) - 6;
  const hands = Math.min(box(0, -3, 1, 1), box(-2, 0, 1, 1));
  if (hands < 0) return 0;
  const [ax, ay, bx, by] = [7.15, -4.35, 3.925, -7.65];
  const length = Math.hypot(bx - ax, by - ay);
  const [ux, uy] = [(bx - ax) / length, (by - ay) / length];
  const along = (Math.abs(x) - ax) * ux + (y - ay) * uy;
  const across = (Math.abs(x) - ax) * -uy + (y - ay) * ux;
  const bell = Math.max(-along, along - length, Math.abs(across) - 0.5);
  const clock = Math.min(Math.max(disc, -hands), bell);
  if (Math.abs(clock) < margin) return null;
  return clock < 0 ? 1 : 0;
}

test('paints the clock mark as TradingView’s, its hands cut out and its bells outside it, on a gap in its level (D7b)', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { last, level } = await view(page);
  const fib = await stored(page, 'f', 'fib-retracement', [
    [last - 40, level + 0.1],
    [last - 20, level - 0.1],
  ]);
  // No bands, so the chart's own color is behind the mark, and its levels run on to the edge.
  await seed(page, market, [
    {
      ...fib,
      style: { ...fib.style, extendRight: true, fill: { ...fib.style.fill, on: false } },
    },
  ]);
  await select(page, ['f']);
  await page.keyboard.press('Alt+KeyA');
  await dialog(page).getByRole('button', { name: 'Create' }).click();
  await select(page, []);
  await expect.poll(() => marksOf(page)).toEqual([{ id: 'f', state: 'active' }]);
  const rgbOf = (color: string) =>
    [1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16)) as [number, number, number];
  const mark = await markOf(page, 'f');
  await page.mouse.move(2, 2);
  const check = async (color: [number, number, number], what: string) => {
    const at = await closeUp(page, mark, 20);
    const line = rgbOf(fib.style.levels[rowOf(fib, 0.5)]?.color ?? '');
    const background = at(-20, 24);
    const wrong: string[] = [];
    let seen = 0;
    for (let j = -20; j <= 16; j++) {
      for (let i = -24; i <= 24; i++) {
        const covers = clockCovers((i + 0.5) / 2, (j + 0.5) / 2);
        if (covers === null) continue;
        seen++;
        const px = at(i, j);
        // Off the clock, the chart: its background, or a grid line a little brighter.
        const right = covers ? near(px, color, 6) : near(px, background, 32);
        if (!right) wrong.push(`(${i}, ${j}) is ${px.join(' ')}, ${covers ? 'on' : 'off'} it`);
      }
    }
    expect(seen, what).toBeGreaterThan(1200);
    expect(wrong.length, `${what}: ${wrong.length} wrong px, ${wrong.slice(0, 5)}`).toBe(0);
    // The level's line stops 14 px each side of the middle.
    expect(near(at(-29, 0), line), `${what}: the line before the gap`).toBe(true);
    expect(near(at(-27, 0), line), `${what}: the gap`).toBe(false);
    expect(near(at(27, 0), line), `${what}: the gap`).toBe(false);
    expect(near(at(29, 0), line), `${what}: the line after the gap`).toBe(true);
  };
  await check(rgbOf(fib.style.levels[rowOf(fib, 0.5)]?.color ?? ''), 'active');

  // Stopped from the Alerts panel, it's grey, the level in its color still.
  await openPanel(page);
  const row = panel(page).getByRole('listitem').filter({ hasText: 'retracement' });
  await row.hover();
  await row.getByRole('button', { name: 'Stop' }).click();
  await expect.poll(() => marksOf(page)).toEqual([{ id: 'f', state: 'stopped' }]);
  await openPanel(page);
  await expect(panel(page)).toBeHidden();
  expect(await markOf(page, 'f')).toEqual(mark);
  await page.mouse.move(2, 2);
  await check([0x78, 0x7b, 0x86], 'stopped');
});

test('fifty drawings with alerts: dragging one keeps every task short', {
  tag: '@speed',
}, async ({ page, market }) => {
  await openChart(page);
  const { last, level, range } = await view(page);
  const many: Drawing[] = [];
  // Ten columns of five, each in its own place.
  for (let i = 0; i < 50; i++) {
    const column = i % 10;
    const row = Math.floor(i / 10);
    const bar = Math.round(range.from + ((range.to - range.from) * (5 + column * 8)) / 100);
    many.push(
      await stored(page, `t${i}`, 'trend-line', [
        [Math.min(bar, last - 6), level - 0.03 * row],
        [Math.min(bar + 6, last), level - 0.03 * row - 0.01],
      ]),
    );
  }
  // Their alerts kept as the app keeps them, before the page loads.
  const alerts = many.map((drawing, i) => ({
    id: `a${i}`,
    name: '',
    symbol: SYMBOL,
    interval: '1D',
    script: null,
    condition: {
      kind: 'drawing',
      drawing: drawing.id,
      tool: drawing.tool,
      operator: 'crossing',
      points: drawing.points,
    },
    trigger: 'once',
    message: '',
    popup: true,
    sound: false,
    status: 'active',
    created: i,
  }));
  await page.evaluate((list) => localStorage.setItem('tn.alerts', JSON.stringify(list)), alerts);
  await seed(page, market, many);
  await expect.poll(async () => (await marksOf(page)).length).toBe(50);
  await page.evaluate(() => {
    const tasks: number[] = [];
    (window as unknown as { tasks: number[] }).tasks = tasks;
    new PerformanceObserver((entries) => {
      for (const entry of entries.getEntries()) tasks.push(entry.duration);
    }).observe({ type: 'longtask' });
  });
  // One of them dragged by a quarter of the way along (its mark is over its middle), 30 moves;
  // the pointer passes over the others' marks.
  const first = many[0] as Drawing;
  const bars = await chartBars(page);
  const index = bars.findIndex((bar) => bar.time === first.points[0]?.time);
  const a = await pointOf(page, index, first.points[0]?.price ?? level);
  const b = await pointOf(page, index + 6, first.points[1]?.price ?? level);
  const from = { x: a.x + (b.x - a.x) / 4, y: a.y + (b.y - a.y) / 4 };
  await page.mouse.move(from.x, from.y, { steps: 2 });
  await page.mouse.down();
  await page.mouse.move(from.x + 200, from.y + 60, { steps: 30 });
  await page.mouse.up();
  await expect
    .poll(() => market.drawings.get(SYMBOL)?.find((x) => x.id === 't0')?.points[0]?.time)
    .not.toBe(first.points[0]?.time);
  await settle(page);
  const tasks = await page.evaluate(() => (window as unknown as { tasks: number[] }).tasks);
  test.info().annotations.push({ type: 'long tasks', description: tasks.join(', ') || 'none' });
  expect(Math.max(0, ...tasks), `long tasks: ${tasks.join(', ')}`).toBeLessThan(100);
});
