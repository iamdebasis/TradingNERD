import type { Locator, Page } from '@playwright/test';
import {
  type Bar,
  type Drawing,
  type DrawingStyle,
  newDrawing,
  TOOL_NAMES,
  VOLUME_TOOLS,
  type VolumeTool,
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
 * TradingView's Anchored VWAP, Fixed range volume profile and Anchored volume profile, milestone
 * D9c (docs/SPEC.md §4.60, §5.38): each placed with the mouse, worked out from the exchange's
 * volume, drawn by the pixel, dragged, and set in its dialog and on its floating toolbar as
 * TradingView's are; the VWAP's alert; and a symbol that has no volume.
 */

const SYMBOL = 'BINANCE:XRPUSDT';
const CAP = 'CRYPTOCAP:TOTAL2';
const DAY = 86_400;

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
interface Views {
  waiting: { lines: Pt[][] };
  'anchored-vwap': {
    lines: { color: string; points: Pt[] }[];
    background: string | null;
    anchor: Pt;
    last: { price: number; y: number } | null;
    rings: number;
  };
  profile: {
    box: Box;
    lines: { price: number; y: number; left: number; right: number; color: string }[];
    pieces: (Box & { color: string })[];
    texts: { x: number; y: number; text: string }[];
    font: { size: number; align: string; color: string } | null;
    developing: { color: string; points: Pt[] }[];
    rings: number;
  };
}

interface Debug {
  drawings: Drawing[];
  selection: string[];
  settings: { tool: string | null };
  shapes: {
    id: string;
    pane: number;
    handles: Pt[];
    shownHandles: Pt[];
    volume: ({ tool: keyof Views } & Record<string, unknown>) | null;
    ownPrices: { price: number; color: string }[];
  }[];
  alertMarks: { id: string; x: number; y: number; state: string; color: string }[];
}

type DebugWindow = {
  __tradingNerd?: {
    chart: {
      debugDrawings(): Debug;
      selectDrawings(ids: string[]): void;
      setSeriesHidden(hidden: boolean): void;
    } | null;
  };
};

async function debugOf(page: Page): Promise<Debug> {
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

async function shapeOf(page: Page, id: string) {
  const shape = (await debugOf(page)).shapes.find((s) => s.id === id && s.pane === 0);
  if (!shape) throw new Error(`${id} isn't shown`);
  return shape;
}

/** What one is painted as now: its lines while it waits, or its own look. */
const kindOf = async (page: Page, id: string) => (await shapeOf(page, id)).volume?.tool ?? null;

/** One as painted now, in chart px, once its bars are in. */
async function viewOf<T extends keyof Views>(page: Page, id: string, tool: T): Promise<Views[T]> {
  await expect.poll(() => kindOf(page, id)).toBe(tool);
  return (await shapeOf(page, id)).volume as unknown as Views[T];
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

type Market = {
  drawings: Map<string, Drawing[]>;
  setIntervalBars(resolution: string, bars: Bar[]): void;
};

/**
 * Each day cut into shorter bars, as an exchange has them: its open, its two ends, its close, a
 * third of the day between one and the next, and as much of its volume in each.
 */
function cut(days: readonly Bar[], seconds: number): Bar[] {
  const count = DAY / seconds;
  return days.flatMap(({ time, open, high, low, close, volume }) => {
    const way = close >= open ? [open, low, high, close] : [open, high, low, close];
    const at = (i: number) => {
      const leg = Math.min(2, Math.floor((i * 3) / count));
      const [from, to] = [way[leg], way[leg + 1]] as [number, number];
      return Math.round((from + (to - from) * ((i * 3) / count - leg)) * 1e4) / 1e4;
    };
    return Array.from({ length: count }, (_, i) => {
      const [first, last] = [at(i), at(i + 1)];
      return {
        time: time + i * seconds,
        open: first,
        high: Math.max(first, last),
        low: Math.min(first, last),
        close: last,
        volume: volume / count,
      };
    });
  });
}

/** The exchange has the last year's shorter bars, from a quarter of an hour on. */
function serve(market: Market, days: readonly Bar[]): void {
  const year = days.slice(-365);
  for (const minutes of [15, 30, 60, 240]) {
    market.setIntervalBars(String(minutes), cut(year, minutes * 60));
  }
}

const timeOf = (bars: readonly Bar[], index: number) =>
  bars[index]?.time ?? LAST_DAY + (index - bars.length + 1) * DAY;
/** A drawing as the gateway would hold it, at bars (by index) of the chart's history. */
function stored(
  bars: readonly Bar[],
  id: string,
  tool: VolumeTool,
  points: [number, number][],
  change: (style: DrawingStyle) => void = () => {},
): Drawing {
  const drawing = newDrawing(
    id,
    tool,
    points.map(([index, price]) => ({ time: timeOf(bars, index), price })),
  );
  change(drawing.style);
  return drawing;
}

/** The chart with these drawings on the symbol, as the gateway would serve them. */
async function withDrawings(
  page: Page,
  market: Market,
  make: (bars: Bar[], at: Awaited<ReturnType<typeof spots>>) => Drawing[],
  { symbol = SYMBOL, url = '/' } = {},
) {
  await openChart(page, url);
  const bars = await chartBars(page);
  if (symbol === SYMBOL) serve(market, bars);
  market.drawings.set(symbol, make(bars, await spots(page)));
  await page.reload();
  await openChart(page, url);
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

async function takeTool(page: Page, tool: VolumeTool): Promise<void> {
  const menu = await openGroup(page);
  await menu.getByRole('menuitemradio', { name: TOOL_NAMES[tool], exact: true }).click();
}

const select = (page: Page, ids: string[]) =>
  page.evaluate(
    (chosen) => (window as unknown as DebugWindow).__tradingNerd?.chart?.selectDrawings(chosen),
    ids,
  );

/** The candles can stand in front of the drawings, and take a click of their own (§4.46). */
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

/** A click with the pointer seen coming, as a hand's is. */
async function press(page: Page, { x, y }: Pt): Promise<void> {
  await page.mouse.move(x, y, { steps: 3 });
  await page.mouse.down();
  await page.mouse.up();
}

const DIALOGS: Record<VolumeTool, string> = {
  'anchored-vwap': 'Anchored VWAP',
  'fixed-range-profile': 'FRVP',
  'anchored-profile': 'AVP',
};

async function openSettings(page: Page, id: string, tool: VolumeTool): Promise<Locator> {
  await select(page, [id]);
  await floatingOf(page).getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog', { name: DIALOGS[tool], exact: true });
  await expect(dialog).toBeVisible();
  return dialog;
}

/** A dialog's drop-down set to one of its choices. */
async function choose(page: Page, dialog: Locator, name: string, choice: string): Promise<void> {
  await dialog.getByRole('button', { name }).click();
  await page.getByRole('option', { name: choice, exact: true }).click();
}

const tabsOf = (dialog: Locator) => dialog.getByRole('tab').allTextContents();
/** A dialog's rows as read down it: each one's name, its section's too. */
const rowsOf = (dialog: Locator) =>
  dialog
    .getByRole('tabpanel')
    .evaluate((panel) =>
      [...panel.querySelectorAll('h3, [class*="row"] > :first-child')].map((row) =>
        (row.textContent ?? '').replace('ⓘ', '').trim(),
      ),
    );
const toolbarNames = (page: Page) =>
  floatingOf(page)
    .getByRole('button')
    .evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label')));

/** The pane's pixels as [r, g, b], by CSS px from its top left, the candles hidden. */
async function pixelsOf(page: Page) {
  await hideCandles(page);
  await page.mouse.move(2, 2);
  await settle(page);
  const origin = await paneOrigin(page);
  const png = PNG.sync.read(await page.screenshot());
  const scale = png.width / (page.viewportSize()?.width ?? png.width);
  return (x: number, y: number) => {
    const px = Math.floor((origin.x + x) * scale);
    const i = (Math.floor((origin.y + y) * scale) * png.width + px) * 4;
    return [png.data[i] ?? 0, png.data[i + 1] ?? 0, png.data[i + 2] ?? 0] as const;
  };
}

const rgb = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
/** How near a pixel is to a color, by its furthest channel. */
const off = (pixel: readonly number[], color: readonly number[]) =>
  Math.max(...pixel.map((value, i) => Math.abs(value - (color[i] ?? 0))));
/** A "#RRGGBBAA" color over another, as the canvas mixes them. */
const over = (color: string, under: readonly number[]) => {
  const share = color.length === 9 ? Number.parseInt(color.slice(7), 16) / 255 : 1;
  return rgb(color).map((value, i) => value * share + (under[i] ?? 0) * (1 - share));
};
const CHART = [15, 15, 15];

/** An Anchored VWAP from bars, and how far its prices stray: TradingView's sums, in the plain. */
function vwapOf(
  bars: readonly Bar[],
  price = ({ high, low, close }: Bar) => (high + low + close) / 3,
) {
  const volume = bars.reduce((sum, bar) => sum + bar.volume, 0);
  const mean = bars.reduce((sum, bar) => sum + price(bar) * bar.volume, 0) / volume;
  const squares = bars.reduce((sum, bar) => sum + (price(bar) - mean) ** 2 * bar.volume, 0);
  return { mean, deviation: Math.sqrt(squares / volume) };
}

test('draws the three’s icons as TradingView’s menu has them', async ({ page }) => {
  await openChart(page);
  const menu = await openGroup(page);
  await page.mouse.move(900, 900);
  // On the icons' 28 px grid, measured on the user's screenshot of 28 December 2026: places on
  // the candles, the lines, the rows and the rings, and places left bare in and beside them.
  const icons: Record<VolumeTool, Record<'on' | 'off', [number, number][]>> = {
    'anchored-vwap': {
      on: [
        [10.5, 7],
        [8.5, 12],
        [12.5, 19],
        [10.5, 23],
        [17.5, 4],
        [15.5, 10],
        [19.5, 15.5],
        [17.5, 21],
        [10, 15.1],
        [22, 10.9],
        [2.5, 17],
        [4, 18.5],
      ],
      off: [
        [10.5, 12],
        [10.5, 19],
        [17.5, 10],
        [14, 11],
        [4, 17],
        [22, 20],
      ],
    },
    'fixed-range-profile': {
      on: [
        [3.5, 4],
        [6, 6.5],
        [9.5, 8],
        [6, 9.5],
        [12.5, 11],
        [10, 12.5],
        [7.5, 14],
        [5, 15.5],
        [3.5, 18],
        [1.5, 21.5],
        [23.5, 3.5],
        [23.5, 15],
      ],
      off: [
        [6, 8],
        [6, 11],
        [5.5, 14],
        [16, 11],
        [3.5, 21.5],
        [23.5, 5.5],
        [23.5, 26],
      ],
    },
    'anchored-profile': {
      on: [
        [23.5, 4],
        [20, 7.5],
        [17.5, 9],
        [15, 10.5],
        [12.5, 12],
        [10, 13.5],
        [15.5, 15],
        [18, 16.5],
        [20.5, 18],
        [22, 19.5],
        [23.5, 23],
        [4.5, 13.5],
      ],
      off: [
        [20, 9],
        [18, 12],
        [20, 15],
        [22, 18],
        [6.5, 13.5],
        [10, 8],
        [12, 19],
      ],
    },
  };
  const wrong: string[] = [];
  const png = PNG.sync.read(await page.screenshot());
  const scale = png.width / (page.viewportSize()?.width ?? png.width);
  for (const tool of VOLUME_TOOLS) {
    const name = TOOL_NAMES[tool];
    const row = menu.getByRole('menuitemradio', { name, exact: true });
    const icon = await row.locator('svg').first().boundingBox();
    if (!icon) throw new Error(`${name} has no icon`);
    expect([icon.width, icon.height]).toEqual([28, 28]);
    /** The brightest of the device px a place on the grid touches. */
    const light = (x: number, y: number) => {
      const near = (v: number) => [Math.ceil(v * scale) - 1, Math.floor(v * scale)];
      return Math.max(
        ...near(icon.x + x).flatMap((px) =>
          near(icon.y + y).map((py) => png.data[(py * png.width + px) * 4 + 1] ?? 0),
        ),
      );
    };
    for (const [x, y] of icons[tool].on) {
      if (light(x, y) < 90) wrong.push(`${name}: nothing at ${x}, ${y}: ${light(x, y)}`);
    }
    for (const [x, y] of icons[tool].off) {
      if (light(x, y) > 60) wrong.push(`${name}: ink at ${x}, ${y}: ${light(x, y)}`);
    }
  }
  expect(wrong).toEqual([]);
});

test('hints “Click to set a point” while one is placed, until it’s closed for good', async ({
  page,
}) => {
  await openChart(page);
  const hint = page.getByText('Click to set a point');
  await expect(hint).toHaveCount(0);
  await takeTool(page, 'fixed-range-profile');
  await expect(hint).toBeVisible();
  // TradingView's: 168 × 45 px, 4 over the time scale, in the middle of the chart with its price
  // scale (two videos' stills).
  const [box, chart] = [
    await hint.boundingBox(),
    await page.locator('canvas').first().boundingBox(),
  ];
  if (!box || !chart) throw new Error('not visible');
  expect(box.height).toBe(45);
  expect(Math.abs(box.width - 168)).toBeLessThan(14);
  const pane = await hint.locator('..').boundingBox();
  expect(box.x + box.width / 2).toBeCloseTo((pane?.x ?? 0) + (pane?.width ?? 0) / 2, 0);
  const { at, bar } = await spots(page);
  await press(page, await at(bar(0.3), 1.3));
  // Its second point's still to come.
  await expect(hint).toBeVisible();
  await press(page, await at(bar(0.5), 1.25));
  await expect(hint).toHaveCount(0);
  await takeTool(page, 'anchored-vwap');
  await hint.getByRole('button', { name: 'Close hint' }).click();
  await expect(hint).toHaveCount(0);
  // The tool stays, and its click places it.
  await press(page, await at(bar(0.6), 1.3));
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(2);
  await page.reload();
  await openChart(page);
  await takeTool(page, 'anchored-profile');
  await expect.poll(async () => (await debugOf(page)).settings.tool).toBe('anchored-profile');
  await expect(hint).toHaveCount(0);
});

test.describe('the Anchored VWAP', () => {
  test('takes one click, and is its bars’ average price by volume, live', async ({
    page,
    market,
  }) => {
    await openChart(page);
    const bars = await chartBars(page);
    const { bar, at } = await spots(page);
    const from = bar(0.4);
    await takeTool(page, 'anchored-vwap');
    await press(page, await at(from, 1.5));
    await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
    const [{ id, points }] = (await drawingsOf(page)) as [Drawing];
    expect(points[0]?.time).toBe(bars[from]?.time);
    const { selection, settings } = await debugOf(page);
    expect([selection, settings.tool]).toEqual([[id], null]);
    const view = await viewOf(page, id, 'anchored-vwap');
    const since = bars.slice(from);
    const { mean, deviation } = vwapOf(since);
    expect(view.last?.price).toBeCloseTo(mean, 9);
    // Its ring's on its own line at its anchor, wherever the click was.
    const [first] = since as [Bar];
    const start = await at(from, vwapOf([first]).mean);
    const origin = await paneOrigin(page);
    expect(view.anchor.x).toBeCloseTo(start.x - origin.x, 3);
    expect(view.anchor.y).toBeCloseTo(start.y - origin.y, 3);
    expect((await shapeOf(page, id)).shownHandles).toHaveLength(1);
    // One pair of bands, a standard deviation away, over its background; rings along the three.
    expect(view.lines.map(({ color }) => color)).toEqual(['#4CAF50', '#4CAF50', '#1E88E5']);
    expect(view.background).toBe('#4CAF500D');
    const ends = view.lines.map(({ points: line }) => line.at(-1)?.y as number);
    for (const [i, price] of [mean - deviation, mean + deviation, mean].entries()) {
      const y = (await at(bars.length - 1, price)).y - origin.y;
      expect(ends[i], `line ${i}`).toBeCloseTo(y, 3);
    }
    expect(view.rings).toBeGreaterThan(5);
    expect(view.rings % 3).toBe(0);
    // Its value on the price scale, in its color.
    expect((await shapeOf(page, id)).ownPrices).toEqual([
      { price: view.last?.price, color: '#1E88E5' },
    ]);
    await expect.poll(() => savedOf(market, id)?.points).toEqual(points);
    // A trade of the last day moves it, and the next day's first.
    const last = bars.at(-1) as Bar;
    const traded = { ...last, high: 1.5, close: 1.5, volume: 9e7 };
    await market.sendBar(traded);
    const now = async () => (await viewOf(page, id, 'anchored-vwap')).last?.price ?? 0;
    await expect.poll(now).toBeCloseTo(vwapOf([...since.slice(0, -1), traded]).mean, 9);
    const next = { time: last.time + DAY, open: 1.5, high: 1.6, low: 1.4, close: 1.5, volume: 5e7 };
    await market.sendBar(next);
    await expect.poll(now).toBeCloseTo(vwapOf([...since.slice(0, -1), traded, next]).mean, 9);
  });

  test('is painted as TradingView’s: its line, its bands and the tint between them', async ({
    page,
    market,
  }) => {
    await withDrawings(page, market, (bars, { bar }) => [
      stored(bars, 'v', 'anchored-vwap', [[bar(0.2), 1.3]], (style) => {
        style.width = 3;
        for (const band of style.vwap?.bands ?? []) {
          band.lower.width = 3;
          band.upper.width = 3;
        }
        if (style.vwap) style.vwap.background.color = '#4CAF5080';
      }),
    ]);
    const { lines } = await viewOf(page, 'v', 'anchored-vwap');
    const pixel = await pixelsOf(page);
    type Line = Views['anchored-vwap']['lines'][number];
    const [lower, upper, own] = lines as [Line, Line, Line];
    const wrong: string[] = [];
    const count = lower.points.length;
    for (let i = 20; i < count; i += 7) {
      const spot = (line: Line) => line.points[i] as Pt;
      for (const line of [lower, upper, own]) {
        const { x, y } = spot(line);
        if (off(pixel(x, y), rgb(line.color)) > 16) {
          wrong.push(`${line.color} at ${i}: ${pixel(x, y)}`);
        }
      }
      // Between two of them the tint, the grid's faint lines under it.
      const high = spot(upper);
      const mid = { x: high.x, y: (high.y + spot(own).y) / 2 };
      if (off(pixel(mid.x, mid.y), over('#4CAF5080', CHART)) > 12) {
        wrong.push(`the tint at ${i}: ${pixel(mid.x, mid.y)}`);
      }
      const out = { x: high.x, y: high.y - 8 };
      if (off(pixel(out.x, out.y), CHART) > 20)
        wrong.push(`over it at ${i}: ${pixel(out.x, out.y)}`);
    }
    expect(wrong).toEqual([]);
  });

  test('has TradingView’s dialog: its bands and Source, each line’s look, its Price label', async ({
    page,
    market,
  }) => {
    const { bars } = await withDrawings(page, market, (all, { bar }) => [
      stored(all, 'v', 'anchored-vwap', [[bar(0.4), 1.3]]),
    ]);
    const from = bars.findIndex(({ time }) => time === savedOf(market, 'v')?.points[0]?.time);
    const since = bars.slice(from);
    const dialog = await openSettings(page, 'v', 'anchored-vwap');
    expect(await tabsOf(dialog)).toEqual(['Inputs', 'Style', 'Visibility']);
    await expect(dialog.getByRole('button', { name: 'Rename' })).toBeVisible();
    expect(await rowsOf(dialog)).toEqual([
      'Bands settings',
      'Bands Calculation Mode',
      'Bands Multiplier #1',
      'Bands Multiplier #2',
      'Bands Multiplier #3',
      'Source',
    ]);
    const price = async () => (await viewOf(page, 'v', 'anchored-vwap')).last?.price ?? 0;
    await choose(page, dialog, 'Source', 'close');
    await expect.poll(price).toBeCloseTo(vwapOf(since, ({ close }) => close).mean, 9);
    await choose(page, dialog, 'Bands Calculation Mode', 'Percentage');
    await dialog.getByRole('checkbox', { name: 'Bands Multiplier #2' }).check();
    await dialog.getByRole('spinbutton', { name: 'Bands Multiplier #2' }).fill('2.5');
    const colors = async () =>
      (await viewOf(page, 'v', 'anchored-vwap')).lines.map(({ color }) => color);
    await expect.poll(colors).toEqual(['#808000', '#808000', '#4CAF50', '#4CAF50', '#1E88E5']);
    await dialog.getByRole('tab', { name: 'Style' }).click();
    expect(await rowsOf(dialog)).toEqual([
      'VWAP',
      'Lower band #1',
      'Upper band #1',
      'Background #1',
      'Lower band #2',
      'Upper band #2',
      'Lower band #3',
      'Upper band #3',
      'Price label',
    ]);
    await dialog.getByRole('checkbox', { name: 'Upper band #2' }).uncheck();
    await dialog.getByRole('checkbox', { name: 'Background #1' }).uncheck();
    await dialog.getByRole('checkbox', { name: 'Price label' }).uncheck();
    await expect.poll(colors).toEqual(['#808000', '#4CAF50', '#4CAF50', '#1E88E5']);
    expect((await viewOf(page, 'v', 'anchored-vwap')).background).toBeNull();
    expect((await shapeOf(page, 'v')).ownPrices).toEqual([]);
    await dialog.getByRole('button', { name: 'Ok' }).click();
    await expect
      .poll(() => savedOf(market, 'v')?.style.vwap)
      .toMatchObject({
        source: 'close',
        mode: 'percent',
        priceLabel: false,
        bands: [
          { on: true },
          { on: true, multiplier: 2.5, upper: { visible: false } },
          { on: false },
        ],
      });
    // One step back for all of it.
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(async () => (await drawingOf(page, 'v')).style.vwap?.source).toBe('hlc3');
  });

  test('has TradingView’s floating toolbar, and moves by whole bars', async ({ page, market }) => {
    const { bars, at } = await withDrawings(page, market, (all, { bar }) => [
      stored(all, 'v', 'anchored-vwap', [[bar(0.4), 1.3]]),
    ]);
    await viewOf(page, 'v', 'anchored-vwap');
    await hideCandles(page);
    await select(page, ['v']);
    expect(await toolbarNames(page)).toEqual([
      'Templates',
      'Line color',
      'Line thickness',
      'Settings',
      'Add alert',
      'Lock',
      'Remove',
      'More',
    ]);
    const origin = await paneOrigin(page);
    const { anchor } = await viewOf(page, 'v', 'anchored-vwap');
    const from = bars.findIndex(({ time }) => time === savedOf(market, 'v')?.points[0]?.time);
    const grip = { x: origin.x + anchor.x, y: origin.y + anchor.y };
    const to = await at(from + 12, 1.45);
    await drag(page, grip, { x: to.x + 2, y: to.y });
    await expect.poll(() => savedOf(market, 'v')?.points[0]?.time).toBe(bars[from + 12]?.time);
    const price = async () => (await viewOf(page, 'v', 'anchored-vwap')).last?.price ?? 0;
    await expect.poll(price).toBeCloseTo(vwapOf(bars.slice(from + 12)).mean, 9);
  });

  test('its alert’s on its own line, as it is at each trade, its clock under the line’s end', async ({
    page,
    market,
  }) => {
    await withDrawings(page, market, (bars) => [
      stored(bars, 'v', 'anchored-vwap', [[bars.length - 3, 1.3]]),
    ]);
    const { last, lines } = await viewOf(page, 'v', 'anchored-vwap');
    await select(page, ['v']);
    await floatingOf(page).getByRole('button', { name: 'Add alert' }).click();
    const create = page.getByRole('dialog', { name: 'Create alert on XRPUSDT' });
    await expect(create.getByText('Anchored VWAP', { exact: true })).toBeVisible();
    await expect(create.getByLabel('Message')).toHaveValue('XRPUSDT, 1D Crossing Anchored VWAP');
    await create.getByRole('button', { name: 'Create' }).click();
    await expect(create).toBeHidden();
    const mark = async () => (await debugOf(page)).alertMarks.find(({ id }) => id === 'v');
    await expect.poll(async () => (await mark())?.state).toBe('active');
    const end = lines.at(-1)?.points.at(-1) as Pt;
    const { x, y, color } = (await mark()) ?? { x: 0, y: 0, color: '' };
    expect([x - end.x, y - end.y].map(Math.round)).toEqual([-8, 19]);
    expect(color).toBe('#1E88E5');
    await expect.poll(() => market.streams('bars')).toBe(2);
    const toasts = page.getByRole('region', { name: 'Alert notifications' }).getByRole('status');
    const price = last?.price ?? 0;
    const today = { time: LAST_DAY, open: 1.3115, low: 1.2902, volume: 2e7 };
    // Under it still; then over it, where the same trade has moved it to.
    await market.sendBar({ ...today, high: 1.3126, close: 1.3 });
    await page.waitForTimeout(300);
    await expect(toasts).toHaveCount(0);
    await market.sendBar({ ...today, high: price + 0.2, close: price + 0.2 });
    await expect(toasts).toHaveCount(1);
    await expect(toasts.first()).toContainText('XRPUSDT, 1D Crossing Anchored VWAP');
    await expect.poll(async () => (await mark())?.state).toBe('stopped');
  });
});

/**
 * The volume of bars that rose and of those that fell, as a profile counts them: a flat one as it
 * closed against the bar before, or as that one went.
 */
function sides(bars: readonly Bar[]): [number, number] {
  let [up, down, rose] = [0, 0, true];
  bars.forEach(({ open, close, volume }, i) => {
    const from = close === open ? (bars[i - 1]?.close ?? Number.NaN) : open;
    if (close !== from && !Number.isNaN(from)) rose = close > from;
    if (rose) up += volume;
    else down += volume;
  });
  return [up, down];
}
/** "383.11 M" */
const words = (volume: number) => `${Number((volume / 1e6).toFixed(2))}\u2009M`;

test.describe('the Fixed range volume profile', () => {
  test('takes two clicks, and counts the exchange’s shorter bars between them', async ({
    page,
    market,
  }) => {
    await openChart(page);
    const bars = await chartBars(page);
    serve(market, bars);
    const { bar, at, origin } = await spots(page);
    const [from, to] = [bar(0.3), bar(0.3) + 39];
    await takeTool(page, 'fixed-range-profile');
    await press(page, await at(to, 1.5));
    const second = await at(from, 1.2);
    await page.mouse.move(second.x + 2, second.y, { steps: 5 });
    // A line down the chart at each place, on its bar, and one between the two.
    const waiting = await viewOf(page, 'preview', 'waiting');
    expect(waiting.lines).toHaveLength(3);
    expect(waiting.lines[1]?.[0]?.x).toBeCloseTo(second.x - origin.x, 3);
    const before = market.barRequests.length;
    await press(page, { x: second.x + 2, y: second.y });
    await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
    const [{ id, points }] = (await drawingsOf(page)) as [Drawing];
    expect(points.map(({ time }) => time)).toEqual([bars[to]?.time, bars[from]?.time]);
    const view = await viewOf(page, id, 'profile');
    // Forty days: under 5,000 quarters of an hour, over 5,000 of 5 minutes.
    const asked = market.barRequests.slice(before).map((query) => query.get('resolution'));
    expect(asked).toEqual(['15']);
    const inside = bars.slice(from, to + 1);
    const high = Math.max(...inside.map((day) => day.high));
    const low = Math.min(...inside.map((day) => day.low));
    const [top, foot] = [(await at(from, high)).y - origin.y, (await at(from, low)).y - origin.y];
    expect(view.box.top).toBeCloseTo(top, 3);
    expect(view.box.bottom).toBeCloseTo(foot, 3);
    // Half a bar past each end, its longest row 30% of that.
    const spacing = ((await at(to, 1.3)).x - (await at(from, 1.3)).x) / 39;
    expect(view.box.right - view.box.left).toBeCloseTo(40 * spacing, 3);
    const longest = Math.max(...view.pieces.map(({ right }) => right - view.box.left));
    expect(longest).toBeCloseTo(12 * spacing, 3);
    // Its first click's ring at its rows' head, its second's at their foot, whichever is on the left.
    const { shownHandles } = await shapeOf(page, id);
    expect(shownHandles.map(({ x }) => Math.round(x))).toEqual(
      [(await at(to, 1)).x - origin.x, second.x - origin.x].map(Math.round),
    );
    expect(shownHandles[1]?.y).toBeCloseTo(foot, 3);
    expect(shownHandles[0]?.y).toBeLessThanOrEqual(top + 0.01);
    await expect.poll(() => savedOf(market, id)?.points).toEqual(points);
    // Its Values: each row's two volumes, and the whole's under them.
    const dialog = await openSettings(page, id, 'fixed-range-profile');
    await dialog.getByRole('tab', { name: 'Style' }).click();
    await dialog.getByRole('checkbox', { name: 'Values' }).check();
    const [up, down] = sides(cut(inside, 900));
    await expect
      .poll(async () => (await viewOf(page, id, 'profile')).texts.at(-1)?.text)
      .toBe(`${words(up)}x${words(down)}`);
  });

  test('is painted as TradingView’s: its box, its rows a px apart, its level under them', async ({
    page,
    market,
  }) => {
    await withDrawings(page, market, (bars, { bar }) => [
      stored(
        bars,
        'p',
        'fixed-range-profile',
        [
          [bar(0.2), 1.3],
          [bar(0.2) + 45, 1.2],
        ],
        (style) => {
          if (!style.profile) return;
          style.profile.width = 60;
          // Its own 5% is as faint as the grid's lines.
          style.profile.box = '#26C6DA4D';
        },
      ),
    ]);
    const { box, pieces, lines } = await viewOf(page, 'p', 'profile');
    const pixel = await pixelsOf(page);
    const wrong: string[] = [];
    const tint = over('#26C6DA4D', CHART);
    const [poc] = lines as [Views['profile']['lines'][number]];
    expect(pieces.length).toBeGreaterThan(40);
    for (const { left, right, top, bottom, color } of pieces) {
      if (right - left < 4) continue;
      const [x, y] = [(left + right) / 2, (top + bottom) / 2];
      if (Math.abs(y - poc.y) < 4) continue;
      const shade = over(color, tint);
      if (off(pixel(x, y), shade) > 14) wrong.push(`${color} at ${x}, ${y}: ${pixel(x, y)}`);
      // The line between it and the next one down.
      if (off(pixel(x, bottom - 0.5), tint) > 20) {
        wrong.push(`no gap under ${x}, ${y}: ${pixel(x, bottom - 0.5)}`);
      }
    }
    // Its point of control: white past the rows, showing through them under their color.
    const clear = pixel(box.right - 6, poc.y);
    if (off(clear, rgb('#DBDBDB')) > 3) wrong.push(`its level is ${clear}`);
    const row = pieces.find(({ top, bottom }) => top < poc.y && bottom > poc.y);
    if (!row) throw new Error('no row at its level');
    const under = pixel(row.left + 5, poc.y);
    if (off(under, over(row.color, rgb('#DBDBDB'))) > 6) wrong.push(`under its row: ${under}`);
    for (const x of [box.left - 4, box.right + 4]) {
      if (off(pixel(x, poc.y), CHART) > 20) wrong.push(`its level goes on at ${x}`);
    }
    if (off(pixel(box.right - 6, box.top + 3), tint) > 16) wrong.push('no box');
    expect(wrong).toEqual([]);
  });

  test('has TradingView’s dialog, headed FRVP, and its floating toolbar', async ({
    page,
    market,
  }) => {
    const { bars } = await withDrawings(page, market, (all, { bar }) => [
      stored(all, 'p', 'fixed-range-profile', [
        [bar(0.3), 1.3],
        [bar(0.3) + 39, 1.2],
      ]),
    ]);
    const from = bars.findIndex(({ time }) => time === savedOf(market, 'p')?.points[0]?.time);
    const view = () => viewOf(page, 'p', 'profile');
    await view();
    await select(page, ['p']);
    expect(await toolbarNames(page)).toEqual(['Templates', 'Settings', 'Lock', 'Remove', 'More']);
    const dialog = await openSettings(page, 'p', 'fixed-range-profile');
    await expect(dialog.getByRole('button', { name: 'Rename' })).toHaveCount(0);
    expect(await tabsOf(dialog)).toEqual(['Inputs', 'Style', 'Coordinates', 'Visibility']);
    expect(await rowsOf(dialog)).toEqual([
      'Rows Layout',
      'Row Size',
      'Volume',
      'Value Area Volume',
      'Extend Right',
    ]);
    const before = await view();
    await choose(page, dialog, 'Volume', 'Total');
    await expect.poll(async () => (await view()).pieces.length).toBeLessThanOrEqual(25);
    await dialog.getByRole('spinbutton', { name: 'Row Size' }).fill('10');
    await expect.poll(async () => (await view()).pieces.length).toBeLessThanOrEqual(11);
    await choose(page, dialog, 'Rows Layout', 'Ticks per row');
    await dialog.getByRole('spinbutton', { name: 'Row Size' }).fill('50');
    // Fifty of the symbol's ticks each, on prices that are fifties of them.
    await expect.poll(async () => (await view()).pieces.length).toBeGreaterThan(25);
    await dialog.getByRole('checkbox', { name: 'Extend Right' }).check();
    await expect.poll(async () => (await view()).box.right).toBeGreaterThan(before.box.right + 50);
    await dialog.getByRole('tab', { name: 'Style' }).click();
    expect(await rowsOf(dialog)).toEqual([
      'Volume profile',
      'Values',
      'Width (% of the box)',
      'Placement',
      'Up Volume',
      'Down Volume',
      'Value Area Up',
      'Value Area Down',
      'VAH',
      'VAL',
      'POC',
      'Developing POC',
      'Developing VA',
      'Histogram Box',
    ]);
    await choose(page, dialog, 'Placement', 'Right');
    await expect
      .poll(async () => {
        const { box, pieces } = await view();
        return Math.max(...pieces.map(({ right }) => right)) - box.right;
      })
      .toBe(0);
    await dialog.getByRole('checkbox', { name: 'VAH' }).check();
    await dialog.getByRole('checkbox', { name: 'Developing POC' }).check();
    await dialog.getByRole('checkbox', { name: 'Volume profile' }).uncheck();
    await expect
      .poll(async () => {
        const { lines, pieces, developing } = await view();
        return [lines.length, pieces.length, developing.length];
      })
      .toEqual([2, 0, 1]);
    await dialog.getByRole('tab', { name: 'Coordinates' }).click();
    expect(await rowsOf(dialog)).toEqual(['#1 (bar)', '#2 (bar)']);
    const field = dialog.getByRole('spinbutton', { name: 'Bar 1' });
    await field.fill(String(Number(await field.inputValue()) - 3));
    await dialog.getByRole('button', { name: 'Ok' }).click();
    await expect
      .poll(() => savedOf(market, 'p')?.points.map(({ time }) => time))
      .toEqual([bars[from - 3]?.time, bars[from + 39]?.time]);
    expect(savedOf(market, 'p')?.style.profile).toMatchObject({
      layout: 'ticks',
      rowSize: 50,
      volume: 'total',
      extendRight: true,
      placement: 'right',
      histogram: false,
      vah: { visible: true },
    });
  });

  test('is its stretch’s again as an end of it is dragged, and its level takes the pointer', async ({
    page,
    market,
  }) => {
    const { bars, at, origin } = await withDrawings(page, market, (all, { bar }) => [
      stored(all, 'p', 'fixed-range-profile', [
        [bar(0.3), 1.3],
        [bar(0.3) + 39, 1.2],
      ]),
    ]);
    await hideCandles(page);
    const from = bars.findIndex(({ time }) => time === savedOf(market, 'p')?.points[0]?.time);
    const { lines, box } = await viewOf(page, 'p', 'profile');
    await press(page, { x: origin.x + box.right - 20, y: origin.y + (lines[0]?.y ?? 0) });
    await expect.poll(async () => (await debugOf(page)).selection).toEqual(['p']);
    const [, second] = (await shapeOf(page, 'p')).shownHandles as [Pt, Pt];
    const to = await at(from + 20, 1.25);
    await drag(page, { x: origin.x + second.x, y: origin.y + second.y }, to);
    await expect.poll(() => savedOf(market, 'p')?.points[1]?.time).toBe(bars[from + 20]?.time);
    const inside = bars.slice(from, from + 21);
    const high = (await at(from, Math.max(...inside.map((day) => day.high)))).y - origin.y;
    await expect
      .poll(async () => (await viewOf(page, 'p', 'profile')).box.top)
      .toBeCloseTo(high, 3);
    // Its rows come from its bars alone: its Values say so.
    const dialog = await openSettings(page, 'p', 'fixed-range-profile');
    await dialog.getByRole('tab', { name: 'Style' }).click();
    await dialog.getByRole('checkbox', { name: 'Values' }).check();
    const [up, down] = sides(cut(inside, 900));
    await expect
      .poll(async () => (await viewOf(page, 'p', 'profile')).texts.at(-1)?.text)
      .toBe(`${words(up)}x${words(down)}`);
  });
});

test.describe('the Anchored volume profile', () => {
  test('takes one click, its rows from the price scale and its level across the chart, live', async ({
    page,
    market,
  }) => {
    await openChart(page);
    const bars = await chartBars(page);
    serve(market, bars);
    const { at, origin } = await spots(page);
    const from = bars.length - 30;
    await takeTool(page, 'anchored-profile');
    await press(page, await at(from, 1.5));
    await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
    const [{ id }] = (await drawingsOf(page)) as [Drawing];
    const view = () => viewOf(page, id, 'profile');
    const first = await view();
    const { paneWidth } = await chartState(page);
    const ends = [
      Math.max(...first.pieces.map(({ right }) => right)),
      Math.min(...first.pieces.map(({ left }) => left)),
    ];
    expect(ends[0]).toBeCloseTo(paneWidth, 0);
    expect(ends[1]).toBeCloseTo(paneWidth * 0.7, 0);
    const [poc] = first.lines as [Views['profile']['lines'][number]];
    expect(poc.left).toBeLessThanOrEqual(0);
    expect(poc.right).toBeGreaterThanOrEqual(paneWidth);
    // Its one ring, on its level at its anchor's bar.
    const { shownHandles, ownPrices } = await shapeOf(page, id);
    expect(shownHandles).toHaveLength(1);
    expect(shownHandles[0]?.x).toBeCloseTo((await at(from, 1)).x - origin.x, 3);
    expect(shownHandles[0]?.y).toBe(poc.y);
    expect(ownPrices).toEqual([{ price: poc.price, color: '#DBDBDB' }]);
    // A quarter of an hour's trades, more than all before them, a way under the rest.
    await expect.poll(() => market.streams('bars')).toBe(2);
    const last = cut(bars.slice(-1), 900).at(-1) as Bar;
    const heavy = { ...last, open: 1.25, high: 1.2502, low: 1.2498, close: 1.25, volume: 9e9 };
    await market.sendBarOn(SYMBOL, '15', heavy);
    await expect.poll(async () => (await view()).lines[0]?.price).toBeLessThan(1.27);
    // Its labels can go, in its dialog.
    const dialog = await openSettings(page, id, 'anchored-profile');
    expect(await rowsOf(dialog)).toEqual([
      'Rows Layout',
      'Row Size',
      'Volume',
      'Value Area Volume',
    ]);
    await dialog.getByRole('tab', { name: 'Style' }).click();
    expect((await rowsOf(dialog)).slice(-2)).toEqual(['Histogram Box', 'Labels on price scale']);
    await dialog.getByRole('checkbox', { name: 'Labels on price scale' }).uncheck();
    await expect.poll(async () => (await shapeOf(page, id)).ownPrices).toEqual([]);
    await dialog.getByRole('tab', { name: 'Coordinates' }).click();
    expect(await rowsOf(dialog)).toEqual(['#1 (bar)']);
  });

  test('a new one is over the candles, and lets go of its bars with itself', async ({
    page,
    market,
  }) => {
    await openChart(page);
    const bars = await chartBars(page);
    serve(market, bars);
    const { at } = await spots(page);
    await takeTool(page, 'anchored-profile');
    await press(page, await at(bars.length - 30, 1.5));
    await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
    await expect.poll(() => market.streams('bars')).toBe(2);
    await page
      .getByRole('navigation', { name: 'Panels' })
      .getByRole('button', { name: /object tree/i })
      .click();
    const rows = page.getByRole('treeitem');
    await expect(rows.first()).toContainText('Anchored volume profile');
    await expect(rows.nth(1)).toContainText('XRPUSDT');
    await page.keyboard.press('Delete');
    await expect.poll(async () => (await drawingsOf(page)).length).toBe(0);
    await expect.poll(() => market.streams('bars')).toBe(1);
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(() => market.streams('bars')).toBe(2);
  });
});

test('a symbol with no volume: their places, and a row for each that says why', async ({
  page,
  market,
}) => {
  const url = `/?symbol=${CAP}&interval=1D`;
  const { bars } = await withDrawings(
    page,
    market,
    (all, { bar }) => {
      const price = (all.at(-1) as Bar).close;
      return [
        stored(all, 'v', 'anchored-vwap', [[bar(0.2), price]]),
        stored(all, 'p', 'fixed-range-profile', [
          [bar(0.4), price],
          [bar(0.6), price * 0.99],
        ]),
        stored(all, 'a', 'anchored-profile', [[bar(0.8), price]]),
      ];
    },
    { symbol: CAP, url },
  );
  expect(bars.length).toBeGreaterThan(0);
  for (const [id, lines] of [
    ['v', 1],
    ['p', 3],
    ['a', 1],
  ] as const) {
    expect((await viewOf(page, id, 'waiting')).lines, id).toHaveLength(lines);
  }
  const row = (id: string) => page.locator(`[data-drawing="${id}"]`);
  await expect(row('v')).toContainText('Anchored VWAP');
  await expect(row('p')).toContainText('Fixed Range');
  await expect(row('a')).toContainText('Anchored Volume Profile');
  const why = "The data vendor doesn't provide volume data for this symbol.";
  await expect(row('p').getByRole('img', { name: `Error: ${why}` })).toBeVisible();
  // Its row selects it, in TradingView's blue box, and holds its buttons.
  await row('p').getByRole('button', { name: 'Fixed Range' }).click();
  await expect(row('p')).toHaveAttribute('data-selected', 'true');
  expect((await debugOf(page)).selection).toEqual(['p']);
  const buttons = await row('p')
    .getByRole('button')
    .evaluateAll((all) => all.map((button) => button.getAttribute('aria-label')));
  expect(buttons.filter(Boolean)).toEqual(['Hide', 'Settings', 'Remove', 'More']);
  await row('p').getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog', { name: 'FRVP', exact: true });
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await row('p').getByRole('button', { name: 'Hide' }).click();
  await expect(row('p').getByRole('button', { name: 'Show' })).toBeVisible();
  await expect.poll(async () => (await drawingOf(page, 'p')).hidden).toBe(true);
  await row('a').getByRole('button', { name: 'Anchored Volume Profile' }).click();
  await row('a').getByRole('button', { name: 'Remove' }).click();
  await expect(row('a')).toHaveCount(0);
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(2);
  // Its "…" opens its own menu.
  await row('v').getByRole('button', { name: 'Anchored VWAP' }).click();
  await row('v').getByRole('button', { name: 'More' }).click();
  await expect(page.getByRole('menuitem', { name: /^Settings/ })).toBeVisible();
});

test('panning and dragging among ten profiles and ten VWAPs keeps every task short', {
  tag: '@speed',
}, async ({ page, market }) => {
  const { origin } = await withDrawings(page, market, (bars, { bar }) =>
    Array.from({ length: 20 }, (_, i) => {
      const from = bar(0.02 + (i % 10) / 14);
      if (i < 10) return stored(bars, `d${i}`, 'anchored-vwap', [[from, 1.3]]);
      return stored(
        bars,
        `d${i}`,
        'fixed-range-profile',
        [
          [from, 1.3],
          [from + 40, 1.2],
        ],
        (style) => {
          if (!style.profile) return;
          style.profile.rowSize = 200;
          style.profile.developingPoc.visible = true;
          style.profile.developingArea.visible = true;
        },
      );
    }),
  );
  for (let i = 0; i < 10; i++) await viewOf(page, `d${i + 10}`, 'profile');
  await hideCandles(page);
  await page.evaluate(() => {
    const tasks: number[] = [];
    (window as unknown as { tasks: number[] }).tasks = tasks;
    new PerformanceObserver((entries) => {
      for (const entry of entries.getEntries()) tasks.push(entry.duration);
    }).observe({ type: 'longtask' });
  });
  await select(page, ['d14']);
  const before = savedOf(market, 'd14')?.points[1]?.time;
  const [, second] = (await shapeOf(page, 'd14')).shownHandles as [Pt, Pt];
  const from = { x: origin.x + second.x, y: origin.y + second.y };
  await page.mouse.move(from.x, from.y, { steps: 2 });
  await page.mouse.down();
  await page.mouse.move(from.x + 90, from.y - 20, { steps: 30 });
  await page.mouse.up();
  await expect.poll(() => savedOf(market, 'd14')?.points[1]?.time).not.toBe(before);
  await page.keyboard.press('Escape');
  const empty = { x: origin.x + 700, y: origin.y + 20 };
  await page.mouse.move(empty.x, empty.y);
  await page.mouse.down();
  await page.mouse.move(empty.x - 200, empty.y, { steps: 30 });
  await page.mouse.up();
  await settle(page);
  const tasks = await page.evaluate(() => (window as unknown as { tasks: number[] }).tasks);
  test.info().annotations.push({ type: 'long tasks', description: tasks.join(', ') || 'none' });
  expect(Math.max(0, ...tasks), `long tasks: ${tasks.join(', ')}`).toBeLessThan(100);
});
