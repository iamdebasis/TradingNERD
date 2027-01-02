import type { Locator, Page } from '@playwright/test';
import {
  type Bar,
  type Drawing,
  type DrawingPoint,
  type DrawingStyle,
  newDrawing,
  POSITION_STAT_NAMES,
  POSITION_STATS,
  POSITION_TOOLS,
  type PositionSettings,
  type PositionTool,
  TOOL_NAMES,
} from '@tradingnerd/core';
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
 * TradingView's Long position and Short position, milestone D9a (docs/SPEC.md §4.58, §5.36): each
 * placed with one click, drawn by the pixel (its two zones, deeper where the trade ran, its dashed
 * line and its three labels); its handles; its settings, with their sums by TradingView's own
 * formulas and an account in another currency; Reverse; and its one alert on its three levels.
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
type LabelKind = 'target' | 'stop' | 'entry';

interface Position {
  box: Box;
  entry: number;
  target: { y: number; color: string };
  stop: { y: number; color: string };
  ran: (Box & { color: string }) | null;
  path: [Pt, Pt] | null;
  labels: { kind: LabelKind; lines: string[]; box: Box; color: string }[];
  shown: boolean;
}

interface Shape {
  id: string;
  pane: number;
  handles: Pt[];
  shownHandles: Pt[];
  position: Position | null;
}

interface PositionDebug {
  drawings: Drawing[];
  selection: string[];
  settings: { tool: string | null };
  placing: { tool: string } | null;
  shapes: Shape[];
  alertMarks: { id: string; x: number; y: number; color: string; state: string }[];
}

type DebugWindow = {
  __tradingNerd?: {
    chart: {
      debugDrawings(): PositionDebug;
      selectDrawings(ids: string[]): void;
      setSeriesHidden(hidden: boolean): void;
    } | null;
  };
};

async function debugOf(page: Page): Promise<PositionDebug> {
  const state = await page.evaluate(
    () => (window as unknown as DebugWindow).__tradingNerd?.chart?.debugDrawings() ?? null,
  );
  if (!state) throw new Error('The chart is not mounted');
  return state;
}

const drawingsOf = async (page: Page) => (await debugOf(page)).drawings;

async function drawingOf(page: Page, id: string): Promise<Drawing> {
  const drawing = (await drawingsOf(page)).find((d) => d.id === id);
  if (!drawing) throw new Error(`${id} isn't on the chart`);
  return drawing;
}

/** A position's shape, in chart px. */
async function shapeOf(page: Page, id: string): Promise<Shape & { position: Position }> {
  const shape = (await debugOf(page)).shapes.find((s) => s.id === id && s.pane === 0);
  if (!shape?.position) throw new Error(`${id} isn't shown`);
  return shape as Shape & { position: Position };
}

const positionOf = async (page: Page, id: string) => (await shapeOf(page, id)).position;
/** Its labels' words, the target's, the entry's (its lines together) and the stop's. */
async function wordsOf(page: Page, id: string): Promise<(string | undefined)[]> {
  const { labels } = await positionOf(page, id);
  return (['target', 'entry', 'stop'] as const).map((kind) =>
    labels.find((label) => label.kind === kind)?.lines.join(' | '),
  );
}

/** How far across the view a bar is, and its place on the page. */
async function spots(page: Page) {
  const range = (await chartState(page)).logicalRange;
  if (!range) throw new Error('The chart has no range yet');
  const origin = await paneOrigin(page);
  const bar = (share: number) => Math.round(range.from + (range.to - range.from) * share);
  const at = async (index: number, price: number): Promise<Pt> => {
    const x = await chartCall<number | null>(page, 'barX', index);
    const y = await chartCall<number | null>(page, 'priceToY', price);
    if (x === null || y === null) throw new Error(`Bar ${index} at ${price} is not on the chart`);
    return { x: origin.x + x, y: origin.y + y };
  };
  return { bar, at, origin };
}

type Settings = Partial<PositionSettings>;
/** The two levels' PnL in their labels too: off to start with, as TradingView's. */
const EVERY_STAT: Settings = {
  stats: Object.fromEntries(POSITION_STATS.map((key) => [key, true])) as PositionSettings['stats'],
};
interface Trade {
  tool?: PositionTool;
  /** Its left edge's bar, and its right edge's. */
  from: number;
  to: number;
  /** Its entry, its target and its stop. */
  prices: [number, number, number];
  settings?: Settings;
  style?: Partial<DrawingStyle>;
}

/** A position as the gateway would hold it, at bars (by index) of the chart's history. */
function stored(bars: readonly Bar[], id: string, trade: Trade): Drawing {
  const { tool = 'long-position', from, to, prices, settings, style } = trade;
  const [entry, target, stop] = prices;
  const time = (index: number) =>
    bars[index]?.time ?? LAST_DAY + (index - bars.length + 1) * 86_400;
  const left = time(from);
  const drawing = newDrawing(id, tool, [
    { time: left, price: entry },
    { time: time(to), price: entry },
    { time: left, price: target },
    { time: left, price: stop },
  ]);
  return {
    ...drawing,
    style: { ...drawing.style, ...style, position: { ...drawing.style.position, ...settings } },
  };
}

type Market = { drawings: Map<string, Drawing[]> };

/** The chart with these drawings on the symbol, as the gateway would serve them. */
async function withDrawings(
  page: Page,
  market: Market,
  make: (bars: Bar[], at: Awaited<ReturnType<typeof spots>>) => Drawing[],
) {
  await openChart(page);
  const bars = await chartBars(page);
  market.drawings.set(SYMBOL, make(bars, await spots(page)));
  await page.reload();
  await openChart(page);
  await expect.poll(async () => (await drawingsOf(page)).length).toBeGreaterThan(0);
  return { bars, ...(await spots(page)) };
}

const savedOf = (market: Market, id: string) =>
  (market.drawings.get(SYMBOL) ?? []).find((drawing) => drawing.id === id);

const toolbarOf = (page: Page) => page.getByRole('navigation', { name: 'Drawing tools' });
const floatingOf = (page: Page) => page.getByRole('toolbar', { name: 'Drawing toolbar' });
const GROUP = 'Forecasting and measurement tools';

async function openGroup(page: Page): Promise<Locator> {
  const tab = toolbarOf(page).getByRole('button', {
    name: GROUP,
    exact: true,
    includeHidden: true,
  });
  await tab.locator('..').hover();
  await tab.click();
  const menu = page.getByRole('menu', { name: GROUP });
  await expect(menu).toBeVisible();
  return menu;
}

async function takeTool(page: Page, tool: PositionTool): Promise<void> {
  const menu = await openGroup(page);
  await menu.getByRole('menuitemradio', { name: TOOL_NAMES[tool], exact: true }).click();
}

/** Selects drawings as the chart's own selection does (the tests' shortcut past the mouse). */
const select = (page: Page, ids: string[]) =>
  page.evaluate(
    (chosen) => (window as unknown as DebugWindow).__tradingNerd?.chart?.selectDrawings(chosen),
    ids,
  );

/** The candles stand in front of the drawings, and take a click of their own (§4.46). */
const hideCandles = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as DebugWindow).__tradingNerd?.chart?.setSeriesHidden(true),
  );

async function drag(page: Page, from: Pt, to: Pt): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
}

async function openSettings(page: Page, id: string): Promise<Locator> {
  await select(page, [id]);
  await floatingOf(page).getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog', { name: / position$/ });
  await expect(dialog).toBeVisible();
  return dialog;
}

const prices = (points: readonly DrawingPoint[]) => points.map((point) => point.price);
const round = (value: number) => Math.round(value * 1e4) / 1e4;

/**
 * How a trade went, bar by bar, by TradingView's words alone: it opens on the first bar that holds
 * the entry's price, and ends on the first after it that reaches the target or the stop. Only for
 * trades whose bars leave no doubt: none holds two of the three.
 */
function trade(bars: readonly Bar[], from: number, to: number, [entry, ...exits]: number[]) {
  const holds = (bar: Bar, price = Number.NaN) => bar.low <= price && price <= bar.high;
  const opened = bars.findIndex((bar, i) => i >= from && i <= to && holds(bar, entry));
  if (opened < 0) return null;
  const ended = bars.findIndex(
    (bar, i) => i > opened && i <= to && exits.some((price) => holds(bar, price)),
  );
  const last = ended < 0 ? Math.min(to, bars.length - 1) : ended;
  const price =
    ended < 0
      ? (bars[last] as Bar).close
      : (exits.find((exit) => holds(bars[last] as Bar, exit)) as number);
  const sure = bars
    .slice(opened, last + 1)
    .every((bar) => [entry, ...exits].filter((one) => holds(bar, one)).length < 2);
  return { opened, last, price, ended: ended >= 0, sure };
}

/** A long whose trade, inside its box, ends at its target, its stop or not at all, for sure. */
function find(
  bars: readonly Bar[],
  [first, last]: [number, number],
  width: number,
  end: 'target' | 'stop' | 'open',
): Trade & { ran: NonNullable<ReturnType<typeof trade>> } {
  for (let from = first; from <= last; from++) {
    const { close } = bars[from] as Bar;
    const entry = round(close);
    const at: [number, number, number] = [entry, round(entry + 0.12), round(entry - 0.1)];
    const ran = trade(bars, from, from + width, at);
    if (!ran?.sure || ran.last - ran.opened < 5) continue;
    const reached = !ran.ended ? 'open' : ran.price === at[1] ? 'target' : 'stop';
    if (reached === end) return { from, to: from + width, prices: at, ran };
  }
  throw new Error(`No trade ends at its ${end} there`);
}

test('lists Forecasting, Volume-based, then the Measurers, as TradingView’s menu', async ({
  page,
}) => {
  await openChart(page);
  // The group's button starts on the Price range, as before.
  await expect(
    toolbarOf(page).getByRole('button', { name: 'Price range', exact: true }),
  ).toBeVisible();
  const menu = await openGroup(page);
  await page.mouse.move(900, 900);
  await expect(menu.getByRole('heading')).toHaveText(['Forecasting', 'Volume-based', 'Measurers']);
  const rows = menu.getByRole('menuitemradio');
  await expect(rows).toHaveText([
    'Long position',
    'Short position',
    'Position forecast',
    'Bars pattern',
    'Ghost feed',
    'Sector',
    'Anchored VWAP',
    'Fixed range volume profile',
    'Anchored volume profile',
    'Price range',
    'Date range',
    'Date and price range',
  ]);
  // The user's screenshot of TradingView's menu (28 December 2026): 294 px wide, a row 40 px, its
  // star centred 24 px from its right edge.
  const box = async (locator: Locator) => {
    const found = await locator.boundingBox();
    if (!found) throw new Error('not visible');
    return found;
  };
  const menuBox = await box(menu);
  expect(menuBox.width).toBe(294);
  const [first, second, sector, vwap, range] = [
    await box(rows.nth(0)),
    await box(rows.nth(1)),
    await box(rows.nth(5)),
    await box(rows.nth(6)),
    await box(rows.nth(9)),
  ];
  expect([first.height, second.y - first.y]).toEqual([40, 40]);
  // A section's line and its name between two: 157 px from Sector's row to the next but two.
  expect([sector.y - first.y, vwap.y - sector.y, range.y - vwap.y]).toEqual([200, 77, 157]);
  await rows.nth(0).hover();
  await menu.getByRole('button', { name: 'Add Long position to favorites' }).click();
  const star = await box(menu.getByRole('button', { name: 'Remove Long position from favorites' }));
  expect(menuBox.x + menuBox.width - star.x - star.width / 2).toBeCloseTo(24, 0);
  // The button takes the tool chosen, and keeps it over a reload; its star makes it a favorite.
  await rows.nth(1).click();
  const button = toolbarOf(page).getByRole('button', { name: 'Short position', exact: true });
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect(
    page.getByRole('toolbar', { name: /favorite/i }).getByRole('button', { name: 'Long position' }),
  ).toBeVisible();
  await page.reload();
  await openChart(page);
  await expect(button).toBeVisible();
});

test('draws the two’s icons as TradingView’s menu has them', async ({ page }) => {
  await openChart(page);
  const menu = await openGroup(page);
  await page.mouse.move(900, 900);
  // On the icons' 28 px grid, measured on the user's screenshot: two rings, then places on the
  // lines and in the letter between them, and places left bare.
  const shared: [number, number][] = [6.5, 22.5].flatMap((y): [number, number][] => [
    [9, y],
    [16, y],
    [24.5, y],
  ]);
  const icons: Record<PositionTool, Record<'on' | 'off', [number, number][]>> = {
    'long-position': {
      on: [...shared, [5.5, 17.5], [16, 17.5], [24.5, 17.5], [13.5, 9.5], [13.5, 13], [16, 14.5]],
      off: [
        [16, 11],
        [11, 12],
        [20, 12],
        [16, 20],
        [26.5, 6.5],
        [3.5, 17.5],
      ],
    },
    'short-position': {
      on: [...shared, [5.5, 11.5], [16, 11.5], [24.5, 11.5], [15, 14.5], [15, 17], [15, 19.5]],
      off: [
        [15, 9],
        [11, 17],
        [20, 17],
        [26.5, 22.5],
        [3.5, 11.5],
      ],
    },
  };
  const wrong: string[] = [];
  const png = PNG.sync.read(await page.screenshot());
  const scale = png.width / (page.viewportSize()?.width ?? png.width);
  for (const tool of POSITION_TOOLS) {
    const name = TOOL_NAMES[tool];
    const row = menu.getByRole('menuitemradio', { name, exact: true });
    const icon = await row.locator('svg').first().boundingBox();
    if (!icon) throw new Error(`${name} has no icon`);
    expect([icon.width, icon.height]).toEqual([28, 28]);
    /** The brightest of the device px a place on the grid touches. */
    const light = (x: number, y: number) => {
      const at = (v: number) => [Math.ceil(v * scale) - 1, Math.floor(v * scale)];
      return Math.max(
        ...at(icon.x + x).flatMap((px) =>
          at(icon.y + y).map((py) => png.data[(py * png.width + px) * 4 + 1] ?? 0),
        ),
      );
    };
    const { on, off } = icons[tool];
    for (const [x, y] of on) if (light(x, y) < 90) wrong.push(`${name}: nothing at ${x}, ${y}`);
    for (const [x, y] of off) if (light(x, y) > 60) wrong.push(`${name}: ink at ${x}, ${y}`);
    for (const [x, y] of [
      [5.5, 6.5],
      [5.5, 22.5],
    ] as const) {
      if (light(x, y) > 60) wrong.push(`${name}: the ring at ${x}, ${y} is filled`);
      for (const [dx, dy] of [
        [0, -1],
        [0, 1],
        [-1, 0],
        [1, 0],
      ] as const) {
        if (light(x + 2 * dx, y + 2 * dy) < 90) wrong.push(`${name}: no ring round ${x}, ${y}`);
        // Bare just inside it: a ring half a px off its place isn't.
        if (light(x + 1.25 * dx, y + 1.25 * dy) > 60) wrong.push(`${name}: ${x}, ${y} is off`);
      }
    }
  }
  expect(wrong).toEqual([]);
});

test('places each with one click, 15% of the bars wide, its levels 20% of their prices away', async ({
  page,
  market,
}) => {
  await openChart(page);
  const bars = await chartBars(page);
  const { bar, at } = await spots(page);
  const range = (await chartState(page)).logicalRange;
  if (!range) throw new Error('No range');
  const seen = bars.slice(Math.ceil(range.from), Math.floor(range.to) + 1);
  const away =
    (Math.max(...seen.map((one) => one.high)) - Math.min(...seen.map((one) => one.low))) * 0.2;
  // The view's own range, a bar more or less than the last drawn one's.
  const wide = (range.to - range.from) * 0.15;
  for (const [i, tool] of POSITION_TOOLS.entries()) {
    const index = bar(0.25 + i * 0.3);
    await takeTool(page, tool);
    const spot = await at(index, 1.3);
    await page.mouse.move(spot.x, spot.y, { steps: 4 });
    // Pressed, it's there whole, as TradingView's; one click is all of it.
    await page.mouse.down();
    await expect.poll(async () => (await debugOf(page)).placing?.tool ?? null, tool).toBe(tool);
    await page.mouse.up();
    await expect.poll(async () => (await drawingsOf(page)).length, tool).toBe(i + 1);
    const placed = (await drawingsOf(page)).at(-1) as Drawing;
    expect(placed.tool).toBe(tool);
    const [entry, right, target, stop] = placed.points as [
      DrawingPoint,
      DrawingPoint,
      DrawingPoint,
      DrawingPoint,
    ];
    expect(entry.time, tool).toBe(bars[index]?.time);
    expect(Math.abs(entry.price - 1.3), tool).toBeLessThan(0.002);
    expect([target.time, stop.time], tool).toEqual([entry.time, entry.time]);
    expect(Math.abs((right.time - entry.time) / 86_400 - wide), tool).toBeLessThanOrEqual(1);
    expect(right.price, tool).toBe(entry.price);
    const up = tool === 'long-position' ? 1 : -1;
    expect(Math.abs((target.price - entry.price) * up - away), tool).toBeLessThan(0.0002);
    expect(Math.abs((entry.price - stop.price) * up - away), tool).toBeLessThan(0.0002);
    // Every price on the symbol's ticks.
    for (const price of prices(placed.points)) expect(round(price), tool).toBeCloseTo(price, 9);
    // Selected, with a handle on each of its four points, its labels on it; and it's saved.
    const shape = await shapeOf(page, placed.id);
    expect(shape.shownHandles, tool).toHaveLength(4);
    expect([shape.position.shown, shape.position.labels.length], tool).toEqual([true, 3]);
    const after = await debugOf(page);
    expect([after.selection, after.settings.tool], tool).toEqual([[placed.id], null]);
    await expect.poll(() => savedOf(market, placed.id)?.points, tool).toEqual(placed.points);
    // Not selected and not pointed at, its labels go.
    await page.keyboard.press('Escape');
    await page.mouse.move(2, 2);
    await expect.poll(async () => (await positionOf(page, placed.id)).shown, tool).toBe(false);
  }
});

/** The pane's pixels as [r, g, b], by device px from its top left, the candles hidden. */
async function pixelsOf(page: Page) {
  await hideCandles(page);
  await page.mouse.move(2, 2);
  await settle(page);
  const origin = await paneOrigin(page);
  const png = PNG.sync.read(await page.screenshot());
  const scale = png.width / (page.viewportSize()?.width ?? png.width);
  const at = (x: number, y: number) => {
    const i = (Math.round(origin.y * scale + y) * png.width + Math.round(origin.x * scale + x)) * 4;
    return [png.data[i] ?? 0, png.data[i + 1] ?? 0, png.data[i + 2] ?? 0] as const;
  };
  return { at, scale };
}

const rgb = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
/** How near a pixel is to a color, by its furthest channel. */
const off = (pixel: readonly number[], color: readonly number[]) =>
  Math.max(...pixel.map((value, i) => Math.abs(value - (color[i] ?? 0))));
/** A color at a share over another, as the canvas mixes them. */
const over = (top: readonly number[], under: readonly number[], share: number) =>
  top.map((value, i) => value * share + (under[i] ?? 0) * (1 - share));

const GREEN = rgb('#089981');
const RED = rgb('#F23645');
const GREY = rgb('#808080');
const CHART = [15, 15, 15];

test('paints its zones, deeper where the trade ran, its lines and its dashed way', async ({
  page,
  market,
}) => {
  let trades: ReturnType<typeof find>[] = [];
  await withDrawings(page, market, (bars, { bar }) => {
    const width = 26;
    trades = [
      find(bars, [bar(0.08), bar(0.3)], width, 'target'),
      find(bars, [bar(0.5), bar(0.7)], width, 'stop'),
    ];
    return trades.map((one, i) => stored(bars, `p${i}`, one));
  });
  const { at, scale } = await pixelsOf(page);
  const { paneHeight } = await chartState(page);
  const wrong: string[] = [];
  let checked = 0;
  for (const [i, one] of trades.entries()) {
    const wins = one.ran.price === one.prices[1];
    const { box, entry, target, stop, ran, path } = await positionOf(page, `p${i}`);
    const xOf = async (index: number) =>
      (await chartCall<number | null>(page, 'barX', index)) ?? Number.NaN;
    // Its box is from its left edge's bar's middle to its right edge's, its run from the bar it
    // opened on to the one it ended on.
    expect([box.left, box.right]).toEqual([await xOf(one.from), await xOf(one.to)]);
    if (!ran || !path) throw new Error(`Trade ${i} never opened`);
    expect([ran.left, ran.right]).toEqual([await xOf(one.ran.opened), await xOf(one.ran.last)]);
    expect([path[0].x, path[1].x]).toEqual([ran.left, ran.right]);
    expect(path[1].y).toBe(wins ? target.y : stop.y);
    expect([box.top, box.bottom]).toEqual([target.y, stop.y]);
    // How far a point is from the dashed line and its arrow, CSS px.
    const clear = (x: number, y: number) => {
      const [a, b] = path;
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      const along = ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / length;
      if (along < -3 || along > length + 3) return Math.hypot(x - b.x, y - b.y) > 14;
      const beside = Math.abs(((x - a.x) * (b.y - a.y) - (y - a.y) * (b.x - a.x)) / length);
      return beside > 3 && Math.hypot(x - b.x, y - b.y) > 14;
    };
    for (let row = Math.floor((box.top - 6) * scale); row < (box.bottom + 6) * scale; row += 3) {
      for (let x = Math.floor((box.left - 6) * scale); x < (box.right + 6) * scale; x += 3) {
        const [px, py] = [(x + 0.5) / scale, (row + 0.5) / scale];
        const edges = [box.left, box.right, ran.left, ran.right];
        const levels = [target.y, entry, stop.y];
        if (py > paneHeight - 2) break;
        // Off its edges and lines, which are checked on their own below.
        if (edges.some((edge) => Math.abs(px - edge) < 1.5)) continue;
        if (levels.some((level) => Math.abs(py - level) < 1.5)) continue;
        if (!clear(px, py)) continue;
        checked++;
        const inside = px > box.left && px < box.right && py > box.top && py < box.bottom;
        const pixel = at(x, row);
        if (!inside) {
          if (Math.max(...pixel) > 45) wrong.push(`ink outside ${x}, ${row}: ${pixel}`);
          continue;
        }
        const color = py < entry ? GREEN : RED;
        const deep = px > ran.left && px < ran.right && (wins ? py < entry : py > entry);
        const once = over(color, CHART, 0.2);
        const want = deep ? over(color, once, 0.2) : once;
        // The grid shows through it, as light in every channel: a line's 14 over the chart, 26
        // where two cross (docs/SPEC.md §4.42).
        const lifts = pixel.map((value, k) => value - (want[k] ?? 0));
        const [least, most] = [Math.min(...lifts), Math.max(...lifts)];
        if (least < -3 || most > 24 || most - least > 4)
          wrong.push(`${x}, ${row}: ${pixel}, not ${want.map(Math.round)}`);
      }
    }
    // Its entry's line: solid, 1 px, grey, right across; its levels' in their zones' own color.
    for (let x = Math.ceil(box.left * scale) + 2; x < box.right * scale - 2; x += 3) {
      const px = (x + 0.5) / scale;
      if (!clear(px, entry) || Math.abs(px - path[0].x) < 14) continue;
      const top = Math.round((entry - 0.5) * scale);
      for (let k = 0; k < scale; k++) {
        if (off(at(x, top + k), GREY) > 3) wrong.push(`entry ${x}, ${top + k}: ${at(x, top + k)}`);
      }
      if (off(at(x, top - 1), GREY) < 40 || off(at(x, top + scale), GREY) < 40)
        wrong.push(`the entry's line is too thick at ${x}`);
      for (const [level, color] of [
        [target.y, GREEN],
        [stop.y, RED],
      ] as const) {
        if (!clear(px, level) || level > paneHeight - 2) continue;
        const up = Math.round((level - 0.5) * scale);
        // Half over its zone's edge, so its outer half is on the chart alone.
        const outer = level === target.y ? up : up + scale - 1;
        const want = over(color, CHART, 0.2);
        if (off(at(x, outer), want) > 16) wrong.push(`level ${x}, ${outer}: ${at(x, outer)}`);
        // And no more of it past that: the chart's own greys.
        const past = at(x, level === target.y ? outer - 1 : outer + 1);
        if (Math.max(...past) - Math.min(...past) > 4) wrong.push(`thick level ${x}: ${past}`);
      }
    }
    // Its way: grey dashes of 5 px with gaps of 6, from the entry to the exit.
    const [a, b] = path;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const light = (t: number) => {
      const x = Math.floor((a.x + ((b.x - a.x) * t) / length) * scale);
      const y = Math.floor((a.y + ((b.y - a.y) * t) / length) * scale);
      return at(x, y);
    };
    let dashes = 0;
    for (let t = 11; t < length - 22; t += 11) {
      dashes++;
      if (off(light(t + 2.5), GREY) > 45) wrong.push(`no dash at ${t}: ${light(t + 2.5)}`);
      if (off(light(t + 8), GREY) < 45) wrong.push(`no gap at ${t}: ${light(t + 8)}`);
    }
    expect(dashes).toBeGreaterThan(3);
  }
  expect(checked).toBeGreaterThan(5000);
  expect(wrong.slice(0, 5), `${wrong.length} pixels wrong`).toEqual([]);
});

test('writes its labels as TradingView’s: 20 and 32 px tall, 4 px corners, on their lines or 15 px off', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, (bars, { bar }) => [
    // Wide enough for its labels, and not.
    stored(bars, 'wide', {
      from: bar(0.05),
      to: bar(0.55),
      prices: [1.3, 1.4, 1.25],
      style: { alwaysShowStats: true },
    }),
    stored(bars, 'narrow', {
      from: bar(0.75),
      to: bar(0.82),
      prices: [1.3, 1.4, 1.25],
      style: { alwaysShowStats: true },
    }),
  ]);
  const { at, scale } = await pixelsOf(page);
  const wrong: string[] = [];
  for (const id of ['wide', 'narrow']) {
    const { box, entry, target, stop, labels } = await positionOf(page, id);
    const of = (kind: LabelKind) => labels.find((label) => label.kind === kind)?.box as Box;
    const step = id === 'wide' ? 0 : 15;
    const heights = (['target', 'entry', 'stop'] as const).map((kind) => {
      const { top, bottom } = of(kind);
      return bottom - top;
    });
    expect(heights.map((height) => Math.round(height * 1000) / 1000)).toEqual([20, 32, 20]);
    expect(of('target').bottom).toBeCloseTo(target.y - step, 6);
    expect(of('stop').top).toBeCloseTo(stop.y + step, 6);
    // The entry's on its line, or into the taller zone, here the target's.
    if (step === 0) expect((of('entry').top + of('entry').bottom) / 2).toBeCloseTo(entry, 6);
    else expect(of('entry').bottom).toBeCloseTo(entry - step, 6);
    for (const { kind, box: label, color } of labels) {
      expect((label.left + label.right) / 2, kind).toBeCloseTo((box.left + box.right) / 2, 6);
      const fill = rgb(color);
      expect(fill, kind).toEqual(kind === 'stop' ? RED : kind === 'target' ? GREEN : fill);
      // Its edges on whole device px; its corners cut round, its sides full to the edge.
      const [left, top] = [Math.round(label.left * scale), Math.round(label.top * scale)];
      const right = left + Math.round((label.right - label.left) * scale) - 1;
      const bottom = top + Math.round((label.bottom - label.top) * scale) - 1;
      const inset = kind === 'entry' ? scale : 0;
      for (const y of [top + inset, bottom - inset]) {
        for (let x = left + 5 * scale; x < right - 5 * scale; x += 2)
          if (off(at(x, y), fill) > 2) wrong.push(`${id} ${kind} ${x}, ${y}: ${at(x, y)}`);
      }
      for (const [x, y] of [
        [left, top],
        [right, top],
        [left, bottom],
        [right, bottom],
      ] as const)
        if (off(at(x, y), fill) < 30) wrong.push(`${id} ${kind}: a square corner at ${x}, ${y}`);
      // White text in it, none on its padding; the entry's box ringed in white.
      let ink = 0;
      for (let y = top + 3 * scale; y < bottom - 3 * scale; y++) {
        for (let x = left + 2 * scale; x < right - 2 * scale; x++)
          if (off(at(x, y), [255, 255, 255]) < 60) ink++;
        for (const x of [left + 2 * scale, right - 2 * scale])
          if (off(at(x, y), fill) > 2)
            wrong.push(`${id} ${kind}: ink in its padding at ${x}, ${y}`);
      }
      expect(ink, `${id} ${kind}`).toBeGreaterThan(100);
      const middle = Math.round((top + bottom) / 2);
      const ringed = off(at(left, middle), fill) > 60;
      expect(ringed, `${id} ${kind}`).toBe(kind === 'entry');
    }
  }
  expect(wrong.slice(0, 5), `${wrong.length} pixels wrong`).toEqual([]);
});

test('works its sums out by TradingView’s formulas, as they’re typed in its Inputs', async ({
  page,
  market,
}) => {
  let ran: ReturnType<typeof find>['ran'] | null = null;
  const { bars } = await withDrawings(page, market, (bars, { bar }) => {
    const found = find(bars, [bar(0.2), bar(0.6)], 30, 'target');
    ran = found.ran;
    return [stored(bars, 'p', { ...found, settings: EVERY_STAT })];
  });
  expect(bars.length).toBeGreaterThan(0);
  expect(ran).not.toBeNull();
  const dialog = await openSettings(page, 'p');
  // On its Inputs, its Account size ready to type in (TradingView's image of February 2026).
  await expect(dialog.getByRole('tab')).toHaveText(['Inputs', 'Style', 'Visibility']);
  await expect(dialog.getByRole('tab', { name: 'Inputs' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  const field = (name: string) => dialog.getByLabel(name, { exact: true });
  await expect(field('Account size')).toBeFocused();
  await expect(field('Account size')).toHaveValue('1000');
  await expect(field('Lot size')).toHaveValue('1');
  await expect(field('Risk')).toHaveValue('25.00');
  const type = async (name: string, value: string) => {
    await field(name).fill(value);
    await expect(field(name)).toHaveAttribute('aria-invalid', 'false');
  };
  // An entry at 1.3, its target 1,000 ticks over it and its stop 500 under: 25% of 1,000 risked on
  // 0.05 a coin is 5,000 coins, 6,500 worth of them.
  const ticks = () =>
    Promise.all(['Profit', 'Stop'].map((level) => field(`${level} level ticks`).inputValue()));
  const before = await ticks();
  await type('Entry price', '1.3');
  // Both levels went with it.
  expect(await ticks()).toEqual(before);
  await type('Profit level ticks', '1000');
  await type('Stop level price', '1.25');
  await expect(field('Profit level price')).toHaveValue('1.4000');
  await expect(field('Stop level ticks')).toHaveValue('500');
  const words = () => wordsOf(page, 'p');
  await expect
    .poll(async () => (await words())[0])
    .toBe('Target: 0.1000 (7.692%) 1,000, Amount: 1500, PnL: 500.00');
  expect((await words())[2]).toBe('Stop: 0.0500 (3.846%) 500, Amount: 750, PnL: −250.00');
  expect((await words())[1]).toMatch(/ PnL: .+, Qty: 5000 \| Risk\/reward ratio: 2$/);
  // Its risk in money, its leverage, its lots and its Qty's precision.
  await type('Risk', '10.5');
  await expect.poll(async () => (await words())[1]).toMatch(/Qty: 2100 /);
  await dialog.getByRole('button', { name: 'Risk unit' }).click();
  await page.getByRole('option', { name: 'USDT' }).click();
  await expect.poll(async () => (await words())[1]).toMatch(/Qty: 210 /);
  await type('Lot size', '32');
  await expect.poll(async () => (await words())[1]).toMatch(/Qty: 6\.563 /);
  await dialog.getByRole('button', { name: 'QTY precision' }).click();
  await page.getByRole('option', { name: '1', exact: true }).click();
  await expect.poll(async () => (await words())[1]).toMatch(/Qty: 6\.6 /);
  // What can't be a number is left out, and said; left, the field has the one kept.
  await field('Risk').fill('ten');
  await expect(field('Risk')).toHaveAttribute('aria-invalid', 'true');
  await expect.poll(async () => (await words())[1]).toMatch(/Qty: 6\.6 /);
  await field('Lot size').focus();
  await expect(field('Risk')).toHaveValue('10.50');
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await expect
    .poll(() => savedOf(market, 'p')?.style.position)
    .toMatchObject({ risk: 10.5, riskMode: 'amount', lotSize: 32, qtyPrecision: 1 });
  expect(prices(savedOf(market, 'p')?.points ?? [])).toEqual([1.3, 1.3, 1.4, 1.25]);
});

test('counts an account in another currency by today’s rate, and never without one', async ({
  page,
  market,
  consoleGuard,
}) => {
  consoleGuard.allow(/Failed to load resource/);
  await withDrawings(page, market, (bars, { bar }) => [
    stored(bars, 'p', {
      from: bar(0.3),
      to: bar(0.6),
      prices: [1.3, 1.4, 1.25],
      settings: EVERY_STAT,
    }),
  ]);
  // In the symbol's own currency, no rate is asked for.
  await settle(page);
  expect(market.ratesAsked).toBe(0);
  market.rates = null;
  const dialog = await openSettings(page, 'p');
  const choose = async (name: string) => {
    await dialog.getByRole('button', { name: 'Account currency' }).click();
    await page.getByRole('option', { name, exact: true }).click();
  };
  await choose('EUR');
  await expect.poll(() => market.ratesAsked).toBeGreaterThan(0);
  const words = () => wordsOf(page, 'p');
  await expect
    .poll(async () => (await words())[0])
    .toBe('Target: 0.1000 (7.692%) 1,000, Amount: —, PnL: —');
  expect((await words())[1]).toMatch(/Qty: — /);
  // €1,000 at $1.25 a euro: 25% of it is $312.50, on $0.05 a coin 6,250 coins, which win €500.
  market.rates = { time: Date.now(), perDollar: { USD: 1, USDT: 1, EUR: 0.8, JPY: 150 } };
  await page.clock.runFor(61_000);
  await expect
    .poll(async () => (await words())[0])
    .toBe('Target: 0.1000 (7.692%) 1,000, Amount: 1500, PnL: 500.00');
  expect((await words())[1]).toMatch(/Qty: 6250 /);
  await choose('Default');
  await expect.poll(async () => (await words())[1]).toMatch(/Qty: 5000 /);
});

test('sets its look in its Style, and hides or shortens what its labels say', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, (bars, { bar }) => [
    stored(bars, 'p', { from: bar(0.3), to: bar(0.6), prices: [1.3, 1.4, 1.25] }),
  ]);
  const dialog = await openSettings(page, 'p');
  await dialog.getByRole('tab', { name: 'Style' }).click();
  // TradingView's rows, in its order (Help Center, How to use long and short position drawing
  // tools).
  await expect(dialog.getByRole('tabpanel')).toContainText(
    /Lines.*Stop color.*Target color.*Text.*Price labels.*Info.*Stats.*Compact stats mode.*Always show stats/s,
  );
  await dialog.getByRole('button', { name: 'Stats' }).click();
  const names = POSITION_STATS.map((key) => POSITION_STAT_NAMES[key]);
  const box = (name: string) => page.getByRole('checkbox', { name, exact: true });
  // Its thirteen, each name whole on its line, no checkbox squeezed; all but the levels' two PnL
  // ticked, as TradingView starts it.
  const sizes = new Set<string>();
  for (const name of names) {
    await expect(box(name)).toBeChecked({ checked: !/^(TP|SL) PL$/.test(name) });
    const [own, needed, given] = await box(name).evaluate((one) => [
      one.getBoundingClientRect().width,
      one.parentElement?.scrollWidth ?? 0,
      one.parentElement?.clientWidth ?? 0,
    ]);
    sizes.add(String(own));
    expect(needed, name).toBe(given);
  }
  expect([names.length, sizes.size]).toEqual([13, 1]);
  await box('TP tick offset').uncheck();
  await box('TP amount').uncheck();
  await box('TP PL').check();
  await page.keyboard.press('Escape');
  const words = () => wordsOf(page, 'p');
  await expect.poll(async () => (await words())[0]).toBe('Target: 0.1000 (7.692%), PnL: 500.00');
  await dialog.getByRole('checkbox', { name: 'Compact stats mode' }).check();
  await expect.poll(async () => (await words())[0]).toBe('0.1000 (7.692%) 500.00');
  expect((await words())[2]).toBe('0.0500 (3.846%) 500 750');
  expect((await words())[1]).toMatch(/ ~ 5000 \| 2$/);
  await dialog.getByRole('checkbox', { name: 'Always show stats' }).check();
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await select(page, []);
  await page.mouse.move(2, 2);
  await settle(page);
  expect((await positionOf(page, 'p')).shown).toBe(true);
  await expect.poll(() => savedOf(market, 'p')?.style.position.compact).toBe(true);
});

test('drags its entry, its levels and its right side, each keeping to its side', async ({
  page,
  market,
}) => {
  const { origin } = await withDrawings(page, market, (bars, { bar }) => [
    stored(bars, 'p', { from: bar(0.4), to: bar(0.6), prices: [1.3, 1.4, 1.25] }),
  ]);
  await hideCandles(page);
  await select(page, ['p']);
  const handle = async (index: number): Promise<Pt> => {
    const { x, y } = (await shapeOf(page, 'p')).handles[index] as Pt;
    return { x: origin.x + x, y: origin.y + y };
  };
  const points = async () => (await drawingOf(page, 'p')).points;
  const before = await points();
  const move = async (index: number, dx: number, dy: number) => {
    const from = await handle(index);
    await drag(page, from, { x: from.x + dx, y: from.y + dy });
    return points();
  };
  // The target up: its price alone.
  const taller = await move(2, 25, -20);
  expect(taller[2]?.price).toBeGreaterThan(before[2]?.price ?? 0);
  expect(taller.toSpliced(2, 1)).toEqual(before.toSpliced(2, 1));
  expect(taller[2]?.time).toBe(before[2]?.time);
  // Under the entry it can't go: a tick over it.
  const crossed = await move(2, 0, 400);
  expect(crossed[2]?.price).toBeCloseTo(1.3001, 9);
  await page.keyboard.press('ControlOrMeta+z');
  // The right side: its end alone, and never left of a bar past the entry.
  const wider = await move(1, 60, 30);
  expect(wider[1]?.time).toBeGreaterThan(before[1]?.time ?? 0);
  expect(prices(wider)).toEqual(prices(taller));
  const thin = await move(1, -900, 0);
  expect((thin[1]?.time ?? 0) - (thin[0]?.time ?? 0)).toBe(86_400);
  await page.keyboard.press('ControlOrMeta+z');
  // The entry: its left side and its price, its levels as they were.
  const entered = await move(0, -40, -15);
  expect(entered[0]?.time).toBeLessThan(before[0]?.time ?? 0);
  expect(entered[0]?.price).toBeGreaterThan(1.3);
  expect(entered[1]?.price).toBe(entered[0]?.price);
  expect([entered[2]?.price, entered[3]?.price]).toEqual([taller[2]?.price, 1.25]);
  expect([entered[2]?.time, entered[3]?.time]).toEqual([entered[0]?.time, entered[0]?.time]);
  // The whole by its zone, everything as far.
  const { box } = await positionOf(page, 'p');
  const inside = { x: origin.x + (box.left + box.right) / 2 + 12, y: origin.y + box.top + 14 };
  await drag(page, inside, { x: inside.x + 40, y: inside.y + 24 });
  const moved = await points();
  const shift = (moved[0]?.time ?? 0) - (entered[0]?.time ?? 0);
  expect(shift).toBeGreaterThan(0);
  expect(moved.map((p, i) => p.time - (entered[i]?.time ?? 0))).toEqual([
    shift,
    shift,
    shift,
    shift,
  ]);
  const down = (entered[0]?.price ?? 0) - (moved[0]?.price ?? 0);
  expect(down).toBeGreaterThan(0);
  for (const [i, point] of moved.entries())
    expect((entered[i]?.price ?? 0) - point.price).toBeCloseTo(down, 9);
  for (let i = 0; i < 4; i++) await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(points).toEqual(before);
});

test('has TradingView’s floating toolbar, and Reverse in its “…” and its right-click menu', async ({
  page,
  market,
}) => {
  const { origin } = await withDrawings(page, market, (bars, { bar }) => [
    stored(bars, 'p', { from: bar(0.4), to: bar(0.6), prices: [1.3, 1.4, 1.25] }),
  ]);
  await select(page, ['p']);
  const names = await floatingOf(page)
    .getByRole('button')
    .evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label')));
  expect(names.filter((name) => name !== 'Move toolbar')).toEqual([
    'Templates',
    'Text color',
    'Target color',
    'Stop color',
    'Settings',
    'Add alert',
    'Lock',
    'Remove',
    'More',
  ]);
  await floatingOf(page).getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Reverse' }).click();
  // The other tool, its box where it was: its target is where its stop was.
  const points = async () => prices((await drawingOf(page, 'p')).points);
  await expect.poll(async () => (await drawingOf(page, 'p')).tool).toBe('short-position');
  expect(await points()).toEqual([1.3, 1.3, 1.25, 1.4]);
  expect(await wordsOf(page, 'p')).toEqual([
    'Target: 0.0500 (3.846%) 500, Amount: 1125',
    expect.stringMatching(/Qty: 2500 \| Risk\/reward ratio: 0\.5$/),
    'Stop: 0.1000 (7.692%) 1,000, Amount: 750',
  ]);
  const { box } = await positionOf(page, 'p');
  await hideCandles(page);
  await page.mouse.click(origin.x + box.right - 12, origin.y + box.bottom - 8, { button: 'right' });
  const menu = page.getByRole('menu', { name: 'Drawing', exact: true });
  await expect(menu.getByRole('menuitem').first()).toHaveText(
    /^Add alert on short position…(⌥ A|Alt \+ A)$/,
  );
  await menu.getByRole('menuitem', { name: 'Reverse' }).click();
  await expect.poll(async () => (await drawingOf(page, 'p')).tool).toBe('long-position');
  expect(await points()).toEqual([1.3, 1.3, 1.4, 1.25]);
  // Each a step to undo.
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await drawingOf(page, 'p')).tool).toBe('short-position');
  // Locked, it stays as it is.
  await select(page, ['p']);
  await floatingOf(page).getByRole('button', { name: 'Lock' }).click();
  await floatingOf(page).getByRole('button', { name: 'More' }).click();
  await expect(page.getByRole('menuitem', { name: 'Reverse' })).toBeDisabled();
});

/** The live daily bar, at `close`. */
const live = (close: number, low = 1.2902, high = 1.3126) => ({
  time: LAST_DAY,
  open: 1.3115,
  high: Math.max(high, close),
  low: Math.min(low, close),
  close,
  volume: 2e7,
});

test('one alert tells its entry and stays, then its target, and stops', async ({
  page,
  market,
}) => {
  // From today, its entry over the day's high: 25% of 1,000 on 0.04 a coin is 6,250 coins.
  await withDrawings(page, market, (bars) => [
    stored(bars, 'p', {
      from: bars.length - 1,
      to: bars.length + 12,
      prices: [1.32, 1.36, 1.28],
    }),
  ]);
  await select(page, ['p']);
  await floatingOf(page).getByRole('button', { name: 'Add alert' }).click();
  const create = page.getByRole('dialog', { name: 'Create alert on XRPUSDT' });
  // TradingView's dialog (its video of 28 August 2026): the price, the one condition and the
  // drawing, each fixed, a "?" beside the condition, and no Trigger.
  await expect(
    create.getByText('Hits entry, stop, or target level', { exact: true }),
  ).toBeVisible();
  await expect(create.getByText('Long position', { exact: true })).toBeVisible();
  await expect(create.getByRole('img', { name: /You’re notified once/ })).toBeVisible();
  for (const name of ['Source', 'Condition', 'Target', 'Trigger'])
    await expect(create.getByRole('button', { name })).toHaveCount(0);
  await expect(create.getByLabel('Message')).toHaveValue(
    'XRPUSDT, 1D long position, price hits {{position.level}} at {{order.price}}. Qty: 6250. PnL: {{PnL}}.',
  );
  await create.getByRole('button', { name: 'Create' }).click();
  await expect(create).toBeHidden();
  // Its clock mark left of its entry, in its stop's red.
  const mark = async () => (await debugOf(page)).alertMarks.find(({ id }) => id === 'p');
  await expect.poll(async () => (await mark())?.state).toBe('active');
  const { box, entry } = await positionOf(page, 'p');
  const { x, y, color } = (await mark()) ?? { x: 0, y: 0, color: '' };
  // TradingView's 16.4 px, as wide as a vertical line's here, on whole px.
  expect([box.left - x, y - entry]).toEqual([17, 0]);
  expect(color.toUpperCase()).toBe('#F23645');

  await page
    .getByRole('navigation', { name: 'Panels' })
    .getByRole('button', { name: 'Alerts' })
    .click();
  const row = page
    .getByRole('complementary', { name: 'Alerts panel' })
    .getByRole('listitem')
    .filter({ hasText: 'long position' })
    .first();
  await expect(row).toContainText('XRPUSDT, 1D');
  await expect(row).toContainText('Active');
  const toasts = page.getByRole('region', { name: 'Alert notifications' }).getByRole('status');
  await expect.poll(() => market.streams('bars')).toBe(2);
  await market.sendBar(live(1.3));
  await page.waitForTimeout(300);
  await expect(toasts).toHaveCount(0);
  await market.sendBar(live(1.322));
  await expect(toasts).toHaveCount(1);
  await expect(toasts.first()).toContainText(
    'XRPUSDT, 1D long position, price hits En at 1.322. Qty: 6250. PnL: 12.50.',
  );
  await expect(row).toContainText('Active');
  await expect.poll(async () => (await mark())?.state).toBe('active');
  // Kept over a reload: its entry isn't told again, and its target ends it.
  await page.reload();
  await openChart(page);
  await expect.poll(() => market.streams('bars')).toBe(2);
  await market.sendBar(live(1.315, 1.2902, 1.322));
  await market.sendBar(live(1.325));
  await page.waitForTimeout(300);
  await expect(toasts).toHaveCount(0);
  await market.sendBar(live(1.362));
  await expect(toasts).toHaveCount(1);
  await expect(toasts.first()).toContainText(
    'XRPUSDT, 1D long position, price hits TP at 1.36. Qty: 6250. PnL: 250.00.',
  );
  await expect.poll(async () => (await mark())?.state).toBe('stopped');
});

test('its alert follows it when it’s moved and reversed, and goes with it', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, (bars) => [
    stored(bars, 'p', {
      from: bars.length - 1,
      to: bars.length + 12,
      prices: [1.32, 1.36, 1.28],
    }),
  ]);
  await select(page, ['p']);
  await page.keyboard.press('Alt+a');
  const create = page.getByRole('dialog', { name: 'Create alert on XRPUSDT' });
  await create.getByRole('button', { name: 'Create' }).click();
  await expect(create).toBeHidden();
  const toasts = page.getByRole('region', { name: 'Alert notifications' }).getByRole('status');
  await expect.poll(() => market.streams('bars')).toBe(2);
  // Its stop dragged up under the price: 25% of 1,000 on another distance.
  const dialog = await openSettings(page, 'p');
  await dialog.getByLabel('Stop level price', { exact: true }).fill('1.29');
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await floatingOf(page).getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Reverse' }).click();
  await expect.poll(async () => (await drawingOf(page, 'p')).tool).toBe('short-position');
  // A short now: 1.29 is its target, 1.36 its stop; 250 on 0.04 a coin.
  await market.sendBar(live(1.2895, 1.2895));
  await expect(toasts).toHaveCount(1);
  await expect(toasts.first()).toContainText(
    'XRPUSDT, 1D short position, price hits TP at 1.29. Qty: 6250. PnL: 187.50.',
  );
  const marks = async () => (await debugOf(page)).alertMarks.length;
  await expect.poll(marks).toBe(1);
  await select(page, ['p']);
  await page.keyboard.press('Delete');
  await expect.poll(marks).toBe(0);
});

test('panning and dragging a position among a hundred keeps every task short', {
  tag: '@speed',
}, async ({ page, market }) => {
  const { origin } = await withDrawings(page, market, (bars, { bar }) =>
    Array.from({ length: 100 }, (_, i) =>
      stored(bars, `p${i}`, {
        tool: POSITION_TOOLS[i % 2] as PositionTool,
        from: bar(0.02 + (i % 25) / 35),
        to: bar(0.2 + (i % 25) / 35),
        prices:
          i % 2 === 0
            ? [round(1.2 + (i % 7) / 50), round(1.3 + (i % 7) / 50), round(1.15 + (i % 7) / 50)]
            : [round(1.2 + (i % 7) / 50), round(1.15 + (i % 7) / 50), round(1.3 + (i % 7) / 50)],
        style: { alwaysShowStats: true },
      }),
    ),
  );
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(100);
  await hideCandles(page);
  await page.evaluate(() => {
    const tasks: number[] = [];
    (window as unknown as { tasks: number[] }).tasks = tasks;
    new PerformanceObserver((entries) => {
      for (const entry of entries.getEntries()) tasks.push(entry.duration);
    }).observe({ type: 'longtask' });
  });
  await select(page, ['p60']);
  const { x, y } = (await shapeOf(page, 'p60')).handles[2] as Pt;
  const from = { x: origin.x + x, y: origin.y + y };
  await page.mouse.move(from.x, from.y, { steps: 2 });
  await page.mouse.down();
  await page.mouse.move(from.x + 40, from.y - 60, { steps: 30 });
  await page.mouse.up();
  await expect
    .poll(() => savedOf(market, 'p60')?.points[2]?.price)
    .toBeGreaterThan(round(1.3 + (60 % 7) / 50));
  await page.keyboard.press('Escape');
  const empty = { x: origin.x + 700, y: origin.y + 40 };
  await page.mouse.move(empty.x, empty.y);
  await page.mouse.down();
  await page.mouse.move(empty.x - 200, empty.y, { steps: 30 });
  await page.mouse.up();
  await settle(page);
  const tasks = await page.evaluate(() => (window as unknown as { tasks: number[] }).tasks);
  test.info().annotations.push({ type: 'long tasks', description: tasks.join(', ') || 'none' });
  expect(Math.max(0, ...tasks), `long tasks: ${tasks.join(', ')}`).toBeLessThan(100);
});
