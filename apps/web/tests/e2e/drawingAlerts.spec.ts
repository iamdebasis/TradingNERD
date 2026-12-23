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
 * Alerts on drawings, milestone D6b (docs/SPEC.md §5.27): a line's, a channel's or a rectangle's
 * alert, opened from its floating toolbar's Add Alert, its right-click menu's "Add alert on
 * trendline…", ⌥A with it selected, or its Object tree row's menu (TradingView's Help Center,
 * its images of November 2025, May 2026 and October 2026); the Create alert dialog's third
 * drop-down of the chart's drawings and each tool's conditions; the alert triggered by the price
 * crossing its drawing; the clock mark beside a drawing with alerts, grey once they've stopped,
 * which opens its alert; and its alerts going with the drawing, undo bringing them back.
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
  alertMarks: { id: string; pane: number; x: number; y: number; color: string; state: string }[];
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

test('Add Alert on a trend line: the price crossing the line triggers it, and its mark opens it', async ({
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
  // Its floating toolbar: Add Alert between Settings and Lock (TradingView's image of
  // November 2025).
  const buttons = await floating(page)
    .getByRole('button')
    .evaluateAll((list) => list.map((b) => b.getAttribute('aria-label')));
  const settings = buttons.indexOf('Settings');
  expect(buttons.slice(settings, settings + 3)).toEqual(['Settings', 'Add Alert', 'Lock']);
  await floating(page).getByRole('button', { name: 'Add Alert' }).click();

  const create = dialog(page);
  await expect(create).toHaveAccessibleName('Create alert on XRPUSDT');
  // The symbol, Crossing, and the drawing: a line's five conditions, the bar triggers.
  await expect(create.getByRole('button', { name: 'Source' })).toHaveText('XRPUSDT');
  await expect(create.getByRole('button', { name: 'Condition' })).toHaveText('Crossing');
  await expect(create.getByRole('button', { name: 'Target' })).toHaveText('Trendline');
  expect(await optionsOf(page, 'Condition')).toEqual([
    'Crossing',
    'Crossing Up',
    'Crossing Down',
    'Greater Than',
    'Less Than',
  ]);
  expect(await optionsOf(page, 'Trigger')).toEqual([
    'Only once',
    'Once per bar',
    'Once per bar close',
    'Once per minute',
  ]);
  expect(await optionsOf(page, 'Target')).toEqual(['Value', 'Trendline']);
  // No value: the drawing is the level. The message names the place and the condition.
  await expect(create.getByLabel('Value')).toHaveCount(0);
  await expect(create).toContainText('XRPUSDT, 1D');
  await expect(create.getByLabel('Message')).toHaveValue('XRPUSDT, 1D Crossing trendline');
  await choose(page, 'Condition', 'Crossing Up');
  await expect(create.getByLabel('Message')).toHaveValue('XRPUSDT, 1D Crossing Up trendline');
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

  // A click on the mark opens its alert, and leaves the line as it was (unselected now).
  await select(page, []);
  const mark = await markOf(page, 't');
  await page.mouse.move(mark.x, mark.y, { steps: 3 });
  await expect.poll(async () => (await debugOf(page)).cursor).toBe('pointer');
  await page.mouse.click(mark.x, mark.y);
  const edit = page.getByRole('dialog', { name: 'Edit alert on XRPUSDT' });
  await expect(edit).toBeVisible();
  await expect(edit.getByRole('button', { name: 'Condition' })).toHaveText('Crossing Up');
  await expect(edit).toContainText('Trendline');
  expect((await debugOf(page)).selection).toEqual([]);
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
  await expect(create.getByRole('button', { name: 'Target' })).toHaveText('Rectangle');
  await expect(create.getByRole('button', { name: 'Condition' })).toHaveText('Entering rectangle');
  expect(await optionsOf(page, 'Condition')).toEqual([
    'Entering rectangle',
    'Exiting rectangle',
    'Inside rectangle',
    'Outside rectangle',
    'Greater Than',
    'Less Than',
  ]);
  // The chart's drawings that take an alert: not the Text.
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
  await expect(create.getByRole('button', { name: 'Target' })).toHaveText('Parallel channel');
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
  await expect(create.getByRole('button', { name: 'Target' })).toHaveText('Vertical line');
  await create.getByRole('button', { name: 'Create' }).click();
  await expect(create).toBeHidden();
  // Its mark: left of it, halfway down the pane.
  await expect.poll(() => marksOf(page)).toEqual([{ id: 'v', state: 'active' }]);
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
  await expect(create.getByRole('button', { name: 'Target' })).toHaveText('Horizontal line');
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
  // An indicator's pane's line or several drawings: no Add Alert on the floating toolbar.
  await select(page, ['h', 'k']);
  await expect(floating(page)).toBeVisible();
  await expect(floating(page).getByRole('button', { name: 'Add Alert' })).toHaveCount(0);
});

test('paints the clock mark as a disc in the drawing’s color with a white clock, grey once stopped', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { last, level } = await view(page);
  await seed(page, market, [
    await stored(page, 't', 'trend-line', [
      [last - 30, level],
      [last - 10, level],
    ]),
  ]);
  const before = await snapshot(page);
  await select(page, ['t']);
  await page.keyboard.press('Alt+KeyA');
  await dialog(page).getByRole('button', { name: 'Create' }).click();
  await select(page, []);
  await expect.poll(() => marksOf(page)).toEqual([{ id: 't', state: 'active' }]);
  const mark = await markOf(page, 't');
  const color = (await debugOf(page)).drawings[0]?.style.color ?? '';
  const rgb = [1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16)) as [
    number,
    number,
    number,
  ];
  let shot = await snapshot(page);
  // The disc, between the clock's face and its edge, left of the middle.
  expect(near(shot(mark.x - 4.75, mark.y + 0.5), rgb)).toBe(true);
  expect(near(shot(mark.x, mark.y + 4.75), rgb)).toBe(true);
  // The face's ring and the hand, white (the whitest of the device px round each place, its
  // stroke 1 px wide); nothing there before the alert.
  const whitest = (x: number, y: number) =>
    Math.max(
      ...[-0.5, 0, 0.5].flatMap((dx) =>
        [-0.5, 0, 0.5].map((dy) => Math.min(...shot(x + dx, y + dy))),
      ),
    );
  expect(whitest(mark.x + 3.25, mark.y + 0.5)).toBeGreaterThan(200);
  expect(whitest(mark.x, mark.y - 0.5)).toBeGreaterThan(200);
  expect(near(before(mark.x - 4.75, mark.y + 0.5), rgb)).toBe(false);
  // Outside the disc, the chart.
  expect(near(shot(mark.x - 8, mark.y), rgb)).toBe(false);

  // Stopped from the Alerts panel, it's TradingView's grey.
  await openPanel(page);
  const row = panel(page).getByRole('listitem').filter({ hasText: 'trendline' });
  await row.hover();
  await row.getByRole('button', { name: 'Stop' }).click();
  await expect.poll(() => marksOf(page)).toEqual([{ id: 't', state: 'stopped' }]);
  const grey = await markOf(page, 't');
  shot = await snapshot(page);
  expect(near(shot(grey.x - 4.75, grey.y + 0.5), [0x78, 0x7b, 0x86])).toBe(true);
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
      name: '',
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
