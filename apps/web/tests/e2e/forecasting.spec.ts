import type { Locator, Page } from '@playwright/test';
import {
  type Bar,
  type Drawing,
  type DrawingPoint,
  FORECAST_COLOR_NAMES,
  FORECAST_COLORS,
  ghostAverage,
  newDrawing,
  newPatternDrawing,
  PATTERN_MODE_NAMES,
  PATTERN_MODES,
  patternBar,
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
 * TradingView's Position forecast, Bars pattern, Ghost feed and Sector, milestone D9b (docs/SPEC.md
 * §4.59, §5.37): each placed with the mouse, drawn by the pixel, dragged, and set in its dialog and
 * on its floating toolbar as TradingView's are.
 */

const SYMBOL = 'BINANCE:XRPUSDT';
const FOUR = ['position-forecast', 'bars-pattern', 'ghost-feed', 'sector'] as const;
type Tool = (typeof FOUR)[number];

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
interface Candle {
  x: number;
  high: number;
  low: number;
  open: number;
  close: number;
}
interface Views {
  'position-forecast': {
    curve: Pt[][];
    head: Pt[];
    source: { box: Box; tip: Pt; lines: string[] };
    target: { box: Box; tip: Pt; lines: string[] };
    verdict: { result: string; box: Box; background: string } | null;
  };
  'bars-pattern': {
    bars: { x: number; top: number; bottom: number }[];
    line: Pt[];
    guides: { xs: number[]; join: Pt[] | null } | null;
    color: string;
  };
  'ghost-feed': { candles: Candle[]; line: Pt[]; opacity: number };
  sector: { points: Pt[]; radius: number; turn: number; colors: { from: string; to: string } };
}

interface Debug {
  drawings: Drawing[];
  selection: string[];
  settings: { tool: string | null };
  placing: { tool: string } | null;
  shapes: {
    id: string;
    pane: number;
    handles: Pt[];
    shownHandles: Pt[];
    forecasting: ({ tool: Tool } & Record<string, unknown>) | null;
  }[];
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

/** A drawing's handles, in chart px, those shown now too. */
async function handlesOf(page: Page, id: string) {
  const shape = (await debugOf(page)).shapes.find((s) => s.id === id && s.pane === 0);
  if (!shape) throw new Error(`${id} isn't shown`);
  return shape;
}

/** One of the four as painted now, in chart px. */
async function viewOf<T extends Tool>(page: Page, id: string, tool: T): Promise<Views[T]> {
  const shape = (await debugOf(page)).shapes.find((s) => s.id === id && s.pane === 0);
  if (shape?.forecasting?.tool !== tool) throw new Error(`${id} isn't a ${tool} shown`);
  return shape.forecasting as unknown as Views[T];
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

type Market = { drawings: Map<string, Drawing[]> };

const timeOf = (bars: readonly Bar[], index: number) =>
  bars[index]?.time ?? LAST_DAY + (index - bars.length + 1) * 86_400;
/** A drawing as the gateway would hold it, at bars (by index) of the chart's history. */
const stored = (bars: readonly Bar[], id: string, tool: Tool, points: [number, number][]) =>
  newDrawing(
    id,
    tool,
    points.map(([index, price]) => ({ time: timeOf(bars, index), price })),
  );
/**
 * A pattern of bars `from` to `to`, its two points at these; with no price for the second, at its
 * bars' own size, as one just placed is.
 */
function pattern(
  bars: readonly Bar[],
  id: string,
  [from, to]: [number, number],
  [a, b]: [[number, number], [number, number | null]],
): Drawing {
  const first = { time: timeOf(bars, a[0]), price: a[1] };
  const second = { time: timeOf(bars, b[0]), price: b[1] ?? 0 };
  const drawing = newPatternDrawing(id, bars.slice(from, to + 1).map(patternBar), [first, second]);
  return b[1] === null ? drawing : { ...drawing, points: [first, second] };
}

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

async function takeTool(page: Page, tool: Tool): Promise<void> {
  const menu = await openGroup(page);
  await menu.getByRole('menuitemradio', { name: TOOL_NAMES[tool], exact: true }).click();
}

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

/** A click with the pointer seen coming, as a hand's is. */
async function press(page: Page, { x, y }: Pt): Promise<void> {
  await page.mouse.move(x, y, { steps: 3 });
  await page.mouse.down();
  await page.mouse.up();
}

async function openSettings(page: Page, id: string, tool: Tool): Promise<Locator> {
  await select(page, [id]);
  await floatingOf(page).getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog', { name: TOOL_NAMES[tool], exact: true });
  await expect(dialog).toBeVisible();
  return dialog;
}

/** A color in the editor open under this name. */
const colorTo = (page: Page, name: string, color: string) =>
  page.getByRole('group', { name, exact: true }).locator('input[type="color"]').fill(color);

const tabsOf = (dialog: Locator) => dialog.getByRole('tab').allTextContents();
const toolbarNames = (page: Page) =>
  floatingOf(page)
    .getByRole('button')
    .evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label')));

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
  /** The pixel a place on the pane, CSS px, is in. */
  const css = (x: number, y: number) => at(Math.floor(x * scale), Math.floor(y * scale));
  return { at, css, scale };
}

const rgb = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
/** How near a pixel is to a color, by its furthest channel. */
const off = (pixel: readonly number[], color: readonly number[]) =>
  Math.max(...pixel.map((value, i) => Math.abs(value - (color[i] ?? 0))));
/** A color at a share over another, as the canvas mixes them. */
const over = (top: readonly number[], under: readonly number[], share: number) =>
  top.map((value, i) => value * share + (under[i] ?? 0) * (1 - share));

const BLUE = rgb('#2962FF');
const WHITE = [255, 255, 255];
const CHART = [15, 15, 15];
const prices = (points: readonly DrawingPoint[]) => points.map((point) => point.price);

test('draws the four’s icons as TradingView’s menu has them', async ({ page }) => {
  await openChart(page);
  const menu = await openGroup(page);
  await page.mouse.move(900, 900);
  // On the icons' 28 px grid, measured on the user's screenshot of 28 December 2026: places on
  // the candles, the arrow, the lines and the rings, and places left bare in and beside them.
  const icons: Record<Tool, Record<'on' | 'off', [number, number][]>> = {
    'position-forecast': {
      on: [
        [7.5, 8],
        [6.5, 16],
        [8.5, 16],
        [7.5, 21],
        [14.5, 7],
        [13.5, 14],
        [15.5, 14],
        [14.5, 20],
        [21.5, 7],
        [21.5, 12],
        [21.5, 16.5],
      ],
      off: [
        [7.5, 16],
        [14.5, 14],
        [11, 14],
        [18, 14],
        [21.5, 20],
        [7.5, 4],
      ],
    },
    'bars-pattern': {
      on: [
        [6.5, 8],
        [5.5, 16],
        [7.5, 16],
        [11.5, 12],
        [10.5, 15],
        [11.5, 21],
        [16.5, 7],
        [15.5, 14],
        [21.5, 9],
        [22.5, 14],
        [21.5, 18],
      ],
      off: [
        [6.5, 16],
        [11.5, 15],
        [16.5, 14],
        [21.5, 14],
        [9, 16],
        [14, 14],
        [21.5, 22],
      ],
    },
    'ghost-feed': {
      on: [
        [8.5, 11],
        [7.5, 15],
        [9.5, 17],
        [13.5, 8],
        [12.5, 12],
        [18.5, 5],
        [17.5, 10],
        [18.5, 18],
        [11, 15],
        [16, 13],
        [21, 10.9],
        [2.5, 16.5],
        [24.5, 11.5],
      ],
      off: [
        [8.5, 16],
        [13.5, 13],
        [18.5, 12],
        [2.5, 18.5],
        [24.5, 9.5],
        [11, 20],
        [16, 6],
      ],
    },
    sector: {
      on: [
        [5.5, 14],
        [14, 23.5],
        [18.2, 10.8],
        [5.5, 3.5],
        [3.5, 23.5],
        [23.5, 25.5],
      ],
      off: [
        [14, 14],
        [5.5, 5.5],
        [5.5, 23.5],
        [23.5, 23.5],
        [22, 8],
      ],
    },
  };
  const wrong: string[] = [];
  const png = PNG.sync.read(await page.screenshot());
  const scale = png.width / (page.viewportSize()?.width ?? png.width);
  for (const tool of FOUR) {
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

test.describe('the Position forecast', () => {
  test('takes two clicks, its words following the pointer, and says how it went', async ({
    page,
    market,
  }) => {
    await openChart(page);
    const bars = await chartBars(page);
    const { bar, at } = await spots(page);
    const [from, to] = [bar(0.2), bar(0.6)];
    const target = bars[to] as Bar;
    await takeTool(page, 'position-forecast');
    await press(page, await at(from, 1.3));
    // The pointer half way there: the target's label with it, the source's where it was clicked.
    const between = await at(bar(0.4), 1.35);
    await page.mouse.move(between.x, between.y, { steps: 5 });
    await expect
      .poll(async () => (await viewOf(page, 'preview', 'position-forecast')).source.lines)
      .toEqual(['1.3000', new Date((bars[from] as Bar).time * 1000).toISOString().slice(0, 10)]);
    expect(await drawingsOf(page)).toHaveLength(0);
    // Its toolbar has the grip and Templates while it's placed, as TradingView's: none of ours yet.
    await expect(floatingOf(page)).toHaveCount(0);
    // A target its date's bar closed past.
    const price = Math.round(
      (target.close > 1.3 ? target.close - 0.01 : target.close + 0.01) * 1e4,
    );
    await press(page, await at(to, price / 1e4));
    await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
    const [placed] = (await drawingsOf(page)) as [Drawing];
    expect(placed.points.map(({ time }) => time)).toEqual([bars[from]?.time, target.time]);
    const view = await viewOf(page, placed.id, 'position-forecast');
    const days = Math.round((target.time - (bars[from] as Bar).time) / 86_400);
    expect(view.target.lines[0]).toMatch(
      new RegExp(`^−?0\\.\\d{4} \\(−?\\d+\\.\\d\\d%\\) in ${days}d$`),
    );
    expect(view.target.lines[2]).toBe(new Date(target.time * 1000).toISOString().slice(0, 10));
    expect(view.verdict).toMatchObject({ result: 'success', background: '#4CAF50E6' });
    const { selection, settings } = await debugOf(page);
    expect([selection, settings.tool]).toEqual([[placed.id], null]);
    await expect.poll(() => savedOf(market, placed.id)?.points).toEqual(placed.points);
    // Its target dragged ahead of the last bar: nothing to say yet.
    const ahead = await at(bars.length + 1, 1.35);
    await drag(page, await at(to, price / 1e4), ahead);
    await expect
      .poll(async () => (await viewOf(page, placed.id, 'position-forecast')).verdict)
      .toBeNull();
  });

  test('is drawn as TradingView’s: its curve, dots, arrow, boxes and results by the pixel', async ({
    page,
    market,
  }) => {
    // One that came true and rises, one that didn't and falls.
    await withDrawings(page, market, (bars, { bar }) => {
      const close = (share: number) => (bars[bar(share)] as Bar).close;
      return [
        stored(bars, 'up', 'position-forecast', [
          [bar(0.08), close(0.35) - 0.1],
          [bar(0.35), close(0.35) - 0.01],
        ]),
        stored(bars, 'down', 'position-forecast', [
          [bar(0.5), close(0.75) + 0.06],
          [bar(0.75), close(0.75) - 0.04],
        ]),
      ];
    });
    const { at, css, scale } = await pixelsOf(page);
    const wrong: string[] = [];
    const box90 = over(BLUE, CHART, 230 / 255);
    for (const id of ['up', 'down']) {
      const { source, target, verdict, head } = await viewOf(page, id, 'position-forecast');
      const [tip, back1, back2] = head as [Pt, Pt, Pt];
      const [from, to] = (await handlesOf(page, id)).handles as [Pt, Pt];
      expect(tip).toEqual(to);
      // Its curve: a quarter of an ellipse, level at the source and upright at the target.
      let on = 0;
      for (let t = 0.06; t < 0.98; t += 0.02) {
        const x = from.x + (to.x - from.x) * t;
        const y = from.y + (to.y - from.y) * (1 - Math.sqrt(1 - t * t));
        if (Math.hypot(x - to.x, y - to.y) < 10) continue;
        on++;
        if (off(css(x, y), BLUE) > 12) wrong.push(`${id}: no curve at ${t}: ${css(x, y)}`);
      }
      expect(on).toBeGreaterThan(30);
      // Its dots: white on this chart, 6 px across; its arrow over the target's.
      if (off(css(from.x - 1.5, from.y), WHITE) > 3) wrong.push(`${id}: no dot`);
      if (off(css(from.x - 4, from.y), WHITE) < 60) wrong.push(`${id}: its dot is too big`);
      const middle = { x: (tip.x + back1.x + back2.x) / 3, y: (tip.y + back1.y + back2.y) / 3 };
      if (off(css(middle.x, middle.y), BLUE) > 3) wrong.push(`${id}: no arrow`);
      const past = id === 'up' ? -1.8 : 1.8;
      if (off(css(to.x, to.y + past), WHITE) > 20) wrong.push(`${id}: no dot past the arrow`);
      // Its boxes: 32 and 38 px high, 20 px left of their points, 10% see-through; their borders
      // twice as deep inside.
      expect(source.box.bottom - source.box.top).toBeCloseTo(32, 6);
      expect(target.box.bottom - target.box.top).toBeCloseTo(38, 6);
      for (const [label, point] of [
        [source, from],
        [target, to],
      ] as const) {
        const { box } = label;
        expect(point.x - box.left).toBeCloseTo(20, 6);
        const up = label.tip.y < point.y;
        expect(Math.abs(label.tip.y - point.y)).toBeCloseTo(6, 6);
        expect(up ? box.bottom : box.top).toBeCloseTo(label.tip.y + (up ? -5 : 5), 6);
        const y = (box.top + box.bottom) / 2;
        const lift = off(css(box.right - 3, y), box90);
        if (lift > 6) wrong.push(`${id}: its box is ${css(box.right - 3, y)}`);
        const left = Math.round(box.left * scale);
        const row = Math.round(y * scale);
        // A CSS px out of its edge as see-through as the box, one in almost not at all: each of
        // the screen's own px of both.
        const inner = over(BLUE, box90, 230 / 255);
        for (let k = 0; k < scale; k++) {
          const [out, into] = [at(left - 1 - k, row), at(left + k, row)];
          if (off(out, box90) > 6) wrong.push(`${id}: border out ${k}: ${out}`);
          if (off(into, inner) > 4) wrong.push(`${id}: border in ${k}: ${into}`);
        }
        if (off(at(left - scale - 1, row), box90) < 60)
          wrong.push(`${id}: its border is too thick`);
      }
      // Rising, its source's label is under its point and its target's over it, its result past it.
      const up = id === 'up';
      expect(source.box.top > from.y).toBe(up);
      expect(target.box.bottom < to.y).toBe(up);
      if (!verdict) throw new Error(`${id} has no result`);
      expect(verdict.result).toBe(up ? 'success' : 'failure');
      expect(verdict.box.bottom - verdict.box.top).toBeCloseTo(18, 6);
      expect(
        up ? target.box.top - verdict.box.bottom : verdict.box.top - target.box.bottom,
      ).toBeCloseTo(2, 6);
      const bar = over(rgb(up ? '#4CAF50' : '#F23645'), CHART, 230 / 255);
      const y = (verdict.box.top + verdict.box.bottom) / 2;
      const found = css(verdict.box.left + 6, y);
      if (off(found, bar) > 6) wrong.push(`${id}: its result is ${found}, not ${bar}`);
      // Its word in white, in its middle.
      let ink = 0;
      const word = (verdict.box.left + verdict.box.right) / 2;
      for (let x = word - 30; x < word + 30; x += 0.5) if (off(css(x, y), WHITE) < 40) ink++;
      if (ink < 12) wrong.push(`${id}: no word in its result`);
    }
    expect(wrong).toEqual([]);
  });

  test('has TradingView’s tabs and rows, its toolbar’s color and thickness, and its two points', async ({
    page,
    market,
  }) => {
    const { bars, bar } = await withDrawings(page, market, (all, { bar }) => [
      stored(all, 'f', 'position-forecast', [
        [bar(0.2), 1.3],
        [bar(0.6), 1.4],
      ]),
    ]);
    const dialog = await openSettings(page, 'f', 'position-forecast');
    expect(await tabsOf(dialog)).toEqual(['Style', 'Coordinates', 'Visibility']);
    const panel = dialog.getByRole('tabpanel');
    await expect(panel.getByText(/^(Line|Source|Target|Success|Failure)/)).toHaveText([
      'Line',
      ...FORECAST_COLORS.map((key) => FORECAST_COLOR_NAMES[key]),
    ]);
    await panel.getByRole('button', { name: 'Target background' }).click();
    await colorTo(page, 'Target background', '#ff9800');
    await expect
      .poll(async () => (await drawingOf(page, 'f')).style.forecast.targetBackground.slice(0, 7))
      .toBe('#FF9800');
    await page.keyboard.press('Escape');
    await dialog.getByRole('tab', { name: 'Coordinates' }).click();
    await expect(panel.getByText(/#\d \(price, bar\)/)).toHaveCount(2);
    await dialog.getByLabel('Price 2').fill('1.45');
    await dialog.getByLabel('Bar 2').fill(String(bar(0.7)));
    await dialog.getByRole('button', { name: 'Ok' }).click();
    const kept = await drawingOf(page, 'f');
    expect(kept.points[1]).toEqual({ time: bars[bar(0.7)]?.time, price: 1.45 });
    expect((await viewOf(page, 'f', 'position-forecast')).target.lines[0]).toContain(
      '0.1500 (11.54%)',
    );
    await select(page, ['f']);
    expect(await toolbarNames(page)).toEqual([
      'Templates',
      'Line color',
      'Line thickness',
      'Settings',
      'Lock',
      'Remove',
      'More',
    ]);
    await floatingOf(page).getByRole('button', { name: 'Line thickness' }).click();
    await page.getByRole('button', { name: '4px' }).click();
    await expect.poll(async () => (await drawingOf(page, 'f')).style.width).toBe(4);
    const [tip, a, b] = (await viewOf(page, 'f', 'position-forecast')).head as [Pt, Pt, Pt];
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeCloseTo(16, 6);
    expect(tip).toBeDefined();
  });
});

test.describe('the Bars pattern', () => {
  test('copies the bars between two clicks, as TradingView’s, lines down the pane until then', async ({
    page,
    market,
  }) => {
    await openChart(page);
    const bars = await chartBars(page);
    const { bar, at, origin } = await spots(page);
    const [from, to] = [bar(0.2), bar(0.35)];
    await takeTool(page, 'bars-pattern');
    const first = await at(from, 1.45);
    await press(page, first);
    const second = await at(to, 1.5);
    await page.mouse.move(second.x, second.y, { steps: 5 });
    const { guides } = await viewOf(page, 'preview', 'bars-pattern');
    const middle = async (index: number) => await chartCall<number | null>(page, 'barX', index);
    expect(guides?.xs).toEqual([await middle(from), await middle(to)]);
    expect(guides?.join).toHaveLength(2);
    await settle(page);
    // The guides: grey, 1 px, all the way down.
    const png = PNG.sync.read(await page.screenshot());
    const scale = png.width / (page.viewportSize()?.width ?? png.width);
    const { paneHeight } = await chartState(page);
    const x = Math.floor((origin.x + (guides?.xs[0] ?? 0)) * scale);
    let grey = 0;
    for (let y = 70; y < paneHeight - 4; y += 5) {
      const row = Math.floor((origin.y + y) * scale);
      const near = [-1, 0, 1].some((side) => {
        const i = (row * png.width + x + side) * 4;
        return (
          off([png.data[i] ?? 0, png.data[i + 1] ?? 0, png.data[i + 2] ?? 0], [128, 128, 128]) < 12
        );
      });
      if (near) grey++;
    }
    expect(grey).toBeGreaterThan((paneHeight - 80) / 5 / 2);
    await press(page, second);
    await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
    const [placed] = (await drawingsOf(page)) as [Drawing];
    expect(placed.bars).toEqual(bars.slice(from, to + 1).map(patternBar));
    // Its first bar's high where it was clicked, its last one's low as far off as they are.
    const { low } = bars[to] as Bar;
    const { high } = bars[from] as Bar;
    const [one, two] = prices(placed.points) as [number, number];
    expect(Math.abs(one - 1.45)).toBeLessThan(0.002);
    expect(two - one).toBeCloseTo(low - high, 9);
    const view = await viewOf(page, placed.id, 'bars-pattern');
    expect(view.guides).toBeNull();
    expect(view.bars).toHaveLength(to - from + 1);
    // Every bar as high as its own candle, on its own middle.
    for (const [i, { x: at, top, bottom }] of view.bars.entries()) {
      const { high: h, low: l } = bars[from + i] as Bar;
      expect(at).toBeCloseTo((await middle(from + i)) ?? Number.NaN, 6);
      const y = await chartCall<number | null>(page, 'priceToY', h + one - high);
      expect(top).toBeCloseTo(y ?? Number.NaN, 4);
      const end = await chartCall<number | null>(page, 'priceToY', l + one - high);
      expect(bottom).toBeCloseTo(end ?? Number.NaN, 4);
    }
    await expect.poll(() => savedOf(market, placed.id)?.bars).toEqual(placed.bars);
    await page.reload();
    await openChart(page);
    await expect
      .poll(async () => (await viewOf(page, placed.id, 'bars-pattern')).bars.length)
      .toBe(to - from + 1);
  });

  test('is painted 3 px wide a bar, moved by its bars and stretched by its points', async ({
    page,
    market,
  }) => {
    const { origin } = await withDrawings(page, market, (bars, { bar }) => [
      pattern(
        bars,
        'b',
        [bar(0.2), bar(0.35)],
        [
          [bar(0.5), 1.45],
          [bar(0.8), 1.35],
        ],
      ),
    ]);
    const { at, scale } = await pixelsOf(page);
    const { paneHeight } = await chartState(page);
    const view = await viewOf(page, 'b', 'bars-pattern');
    const wrong: string[] = [];
    let checked = 0;
    for (const { x, top, bottom } of view.bars) {
      if (top < 60 || bottom > paneHeight - 4 || bottom - top < 4) continue;
      checked++;
      const wide = Math.floor(3 * scale);
      const left = Math.round(x * scale) - Math.floor(wide / 2);
      const row = Math.round(((top + bottom) / 2) * scale);
      const ink = Array.from({ length: wide + 2 }, (_, i) => off(at(left - 1 + i, row), BLUE) < 4);
      if (ink.join() !== [false, ...Array(wide).fill(true), false].join())
        wrong.push(`${x}: ${ink}`);
      for (const [y, want] of [
        [Math.round(top * scale) - 1, false],
        [Math.round(top * scale), true],
        [Math.round(bottom * scale) - 1, true],
        [Math.round(bottom * scale), false],
      ] as const) {
        if (off(at(left, y), BLUE) < 4 !== want) wrong.push(`${x}, ${y}: ${at(left, y)}`);
      }
    }
    expect(checked).toBeGreaterThan(8);
    expect(wrong).toEqual([]);
    // Taken by a bar, moved whole.
    const before = await drawingOf(page, 'b');
    const taken = view.bars[3] as { x: number; top: number; bottom: number };
    const grip = { x: origin.x + taken.x, y: origin.y + (taken.top + taken.bottom) / 2 };
    await drag(page, grip, { x: grip.x, y: grip.y + 40 });
    await expect
      .poll(async () => prices((await drawingOf(page, 'b')).points)[0])
      .toBeLessThan(1.45);
    const moved = await drawingOf(page, 'b');
    const size = (drawing: Drawing) => {
      const [a, b] = prices(drawing.points) as [number, number];
      return b - a;
    };
    expect(size(moved)).toBeCloseTo(size(before), 9);
    expect(moved.bars).toEqual(before.bars);
    // Its last point dragged: every bar between still spread evenly.
    const end = (await handlesOf(page, 'b')).shownHandles[1] as Pt;
    const place = { x: origin.x + end.x, y: origin.y + end.y };
    await drag(page, place, { x: place.x - 60, y: place.y - 50 });
    const xs = (await viewOf(page, 'b', 'bars-pattern')).bars.map(({ x }) => x);
    const pitch = ((xs.at(-1) as number) - (xs[0] as number)) / (xs.length - 1);
    xs.forEach((x, i) => {
      expect(x).toBeCloseTo((xs[0] as number) + i * pitch, 6);
    });
    expect(size(await drawingOf(page, 'b'))).not.toBeCloseTo(size(before), 3);
  });

  test('has Color, Mode, Mirrored and Flipped, its first point staying as they change', async ({
    page,
    market,
  }) => {
    await withDrawings(page, market, (bars, { bar }) => [
      pattern(
        bars,
        'b',
        [bar(0.2), bar(0.3)],
        [
          [bar(0.5), 1.4],
          [bar(0.6), null],
        ],
      ),
    ]);
    const start = await drawingOf(page, 'b');
    const bars = start.bars ?? [];
    const [first, last] = [bars[0], bars.at(-1)];
    if (!first || !last) throw new Error('no bars');
    const dialog = await openSettings(page, 'b', 'bars-pattern');
    expect(await tabsOf(dialog)).toEqual(['Style', 'Visibility']);
    await dialog.getByRole('button', { name: /^Mode/ }).click();
    await expect(page.getByRole('option')).toHaveText(
      PATTERN_MODES.map((m) => PATTERN_MODE_NAMES[m]),
    );
    await page.getByRole('option', { name: 'Line - close' }).click();
    const second = async () => prices((await drawingOf(page, 'b')).points)[1] as number;
    const from = prices(start.points)[0] as number;
    // Closes, open to close, upside down, then back to front.
    await expect.poll(second).toBeCloseTo(from + last[3] - first[3], 9);
    const view = await viewOf(page, 'b', 'bars-pattern');
    expect([view.bars.length, view.line.length]).toEqual([0, bars.length]);
    await dialog.getByRole('checkbox', { name: 'Mirrored' }).check();
    await expect.poll(second).toBeCloseTo(from - (last[3] - first[3]), 9);
    await dialog.getByRole('checkbox', { name: 'Flipped' }).check();
    await expect.poll(second).toBeCloseTo(from + last[3] - first[3], 9);
    await dialog.getByRole('checkbox', { name: 'Mirrored' }).uncheck();
    await expect.poll(second).toBeCloseTo(from - (last[3] - first[3]), 9);
    expect((await drawingOf(page, 'b')).points[0]).toEqual(start.points[0]);
    // Cancel puts it all back; the toolbar's bucket is its color.
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect.poll(async () => await drawingOf(page, 'b')).toEqual(start);
    await select(page, ['b']);
    expect(await toolbarNames(page)).toEqual([
      'Templates',
      'Color',
      'Settings',
      'Lock',
      'Remove',
      'More',
    ]);
  });

  test('keeps its look on the screen on a logarithmic scale', async ({ page, market }) => {
    const { bar } = await withDrawings(page, market, (bars, { bar }) => {
      const [from, to] = [bar(0.2), bar(0.35)];
      const [high, low] = [(bars[from] as Bar).high, (bars[to] as Bar).low];
      return [
        // In its own place; and higher, 1.6 times as high on the screen: on plain prices it'd bend.
        pattern(
          bars,
          'own',
          [from, to],
          [
            [from, high],
            [to, low],
          ],
        ),
        pattern(
          bars,
          'away',
          [from, to],
          [
            [from, high * 1.05],
            [to, high * 1.05 * (low / high) ** 1.6],
          ],
        ),
      ];
    });
    expect(bar(0.2)).toBeGreaterThan(0);
    await page.keyboard.press('Alt+l');
    await expect.poll(async () => (await chartState(page)).logScale).toBe(true);
    await settle(page);
    const [own, away] = [
      (await viewOf(page, 'own', 'bars-pattern')).bars,
      (await viewOf(page, 'away', 'bars-pattern')).bars,
    ];
    const [a, b] = [own[0], away[0]];
    if (!a || !b) throw new Error('no bars');
    // Straight on the screen: as far from its first bar as the other's, times one number.
    const [end, last] = [own.at(-1), away.at(-1)];
    const by = ((last?.bottom ?? 0) - b.top) / ((end?.bottom ?? 0) - a.top);
    const wrong = own.flatMap((one, i) => {
      const { top, bottom } = away[i] ?? { top: 0, bottom: 0 };
      const want = [b.top + (one.top - a.top) * by, b.top + (one.bottom - a.top) * by];
      const [up = 0, down = 0] = [Math.min(...want), Math.max(...want)];
      return Math.max(Math.abs(top - up), Math.abs(bottom - down)) > 0.05 ? [[i, top, up]] : [];
    });
    expect(by).toBeCloseTo(1.6, 6);
    expect(wrong).toEqual([]);
  });
});

test.describe('the Ghost feed', () => {
  test('takes a click a point and ends at a double-click, a candle on every bar between', async ({
    page,
    market,
  }) => {
    await openChart(page);
    const bars = await chartBars(page);
    const { bar, at } = await spots(page);
    const legs = [bar(0.3), bar(0.5), bar(0.58)] as const;
    await takeTool(page, 'ghost-feed');
    await press(page, await at(legs[0], 1.25));
    const second = await at(legs[1], 1.35);
    await page.mouse.move(second.x, second.y, { steps: 5 });
    const preview = await viewOf(page, 'preview', 'ghost-feed');
    expect(preview.candles).toHaveLength(legs[1] - legs[0]);
    await press(page, second);
    const third = await at(legs[2], 1.28);
    await page.mouse.move(third.x, third.y, { steps: 5 });
    await page.mouse.dblclick(third.x, third.y);
    await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
    const [placed] = (await drawingsOf(page)) as [Drawing];
    expect(placed.points.map(({ time }) => time)).toEqual(legs.map((index) => bars[index]?.time));
    // Its Avg HL: the chart's own ATR (14), in the symbol's ticks.
    expect(placed.style.ghost.averageHL).toBe(ghostAverage(bars, 0.0001));
    const { candles } = await viewOf(page, placed.id, 'ghost-feed');
    expect(candles).toHaveLength(legs[2] - legs[0]);
    // The candles seen while it was placed are the ones it has.
    expect(candles.slice(0, preview.candles.length)).toEqual(preview.candles);
    await expect.poll(() => savedOf(market, placed.id)?.seed).toBe(placed.seed);
    await page.reload();
    await openChart(page);
    const again = async () => (await viewOf(page, placed.id, 'ghost-feed')).candles.length;
    await expect.poll(again).toBe(candles.length);
    // A pattern of its own on a copy, the same candles.
    await select(page, [placed.id]);
    await page.keyboard.press('ControlOrMeta+c');
    await page.keyboard.press('ControlOrMeta+v');
    await expect.poll(async () => (await drawingsOf(page)).length).toBe(2);
    const seeds = (await drawingsOf(page)).map((drawing) => drawing.seed);
    expect(seeds).toEqual([placed.seed, placed.seed]);
  });

  test('is painted in its colors at its Transparency, its line over them', async ({
    page,
    market,
  }) => {
    await withDrawings(page, market, (bars, { bar }) => {
      const feed = stored(bars, 'g', 'ghost-feed', [
        [bar(0.2), 1.4],
        [bar(0.6), 1.3],
      ]);
      feed.style.ghost.averageHL = 700;
      return [feed];
    });
    const { css, scale } = await pixelsOf(page);
    const { candles, opacity, line } = await viewOf(page, 'g', 'ghost-feed');
    expect(opacity).toBe(0.5);
    const wrong: string[] = [];
    const half = (hex: string) => over(rgb(hex), CHART, 0.5);
    const [a, b] = line as [Pt, Pt];
    const lineAt = (x: number) => a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
    let [bodies, wicks] = [0, 0];
    for (const { x, high, low, open, close } of candles) {
      const [top, bottom] = [Math.min(open, close), Math.max(open, close)];
      const rose = close < open;
      const y = (top + bottom) / 2;
      // Clear of the line, and of the grid under the see-through colors.
      if (bottom - top > 8 && Math.abs(y - lineAt(x)) > 3) {
        bodies++;
        const want = half(rose ? '#ACE5DC' : '#FAA1A4');
        if (off(css(x, y), want) > 14) wrong.push(`body ${x}: ${css(x, y)}, not ${want}`);
        const edge = css(x, top + 0.5 / scale);
        const border = half(rose ? '#089981' : '#F23645');
        if (off(edge, border) > 14) wrong.push(`border ${x}: ${edge}, not ${border}`);
      }
      const wick = (high + top) / 2;
      if (top - high > 8 && Math.abs(wick - lineAt(x)) > 3) {
        wicks++;
        if (off(css(x, wick), half('#808080')) > 14) wrong.push(`wick ${x}: ${css(x, wick)}`);
      }
      // Inside the line's price somewhere: a candle never misses it.
      if (lineAt(x) < high - 6 || lineAt(x) > low + 6) wrong.push(`${x} misses the line`);
    }
    expect(Math.min(bodies, wicks)).toBeGreaterThan(6);
    // The line between its points: grey, whole, over every candle.
    let on = 0;
    for (let x = a.x + 2; x < b.x - 2; x += 1.5) {
      const near = [-0.5, 0, 0.5].some((up) => off(css(x, lineAt(x) + up), [128, 128, 128]) < 40);
      if (near) on++;
    }
    expect(on / ((b.x - a.x - 4) / 1.5)).toBeGreaterThan(0.97);
    expect(wrong).toEqual([]);
  });

  test('has TradingView’s Inputs and Style, its toolbar nothing of its look', async ({
    page,
    market,
  }) => {
    await withDrawings(page, market, (bars, { bar }) => [
      stored(bars, 'g', 'ghost-feed', [
        [bar(0.2), 1.3],
        [bar(0.5), 1.4],
      ]),
    ]);
    const dialog = await openSettings(page, 'g', 'ghost-feed');
    expect(await tabsOf(dialog)).toEqual(['Inputs', 'Style', 'Coordinates', 'Visibility']);
    const heights = async () =>
      (await viewOf(page, 'g', 'ghost-feed')).candles.map(({ high, low }) => low - high);
    const spread = (all: number[]) => Math.max(...all) / Math.min(...all);
    await dialog.getByLabel('Avg HL in minticks').fill('800');
    await expect.poll(async () => (await drawingOf(page, 'g')).style.ghost.averageHL).toBe(800);
    expect(spread(await heights())).toBeGreaterThan(1.3);
    await dialog.getByLabel('Variance').fill('0');
    // No variance: each as high as the next.
    await expect.poll(async () => spread(await heights())).toBeCloseTo(1, 9);
    await dialog.getByRole('tab', { name: 'Style' }).click();
    const panel = dialog.getByRole('tabpanel');
    for (const name of ['Borders', 'Wick']) {
      await panel.getByRole('checkbox', { name }).uncheck();
    }
    await panel.getByRole('slider', { name: 'Transparency' }).fill('20');
    await dialog.getByRole('button', { name: 'Ok' }).click();
    const { ghost, transparency } = (await drawingOf(page, 'g')).style;
    expect([ghost.borders, ghost.wick, transparency]).toEqual([false, false, 20]);
    expect((await viewOf(page, 'g', 'ghost-feed')).opacity).toBeCloseTo(0.8, 9);
    await select(page, ['g']);
    expect(await toolbarNames(page)).toEqual(['Templates', 'Settings', 'Lock', 'Remove', 'More']);
    // One undo step puts the whole dialog's changes back.
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(async () => (await drawingOf(page, 'g')).style.ghost.averageHL).toBe(20);
  });
});

test.describe('the Sector', () => {
  test('takes three clicks, its third point on the arc as it’s placed and dragged', async ({
    page,
    market,
  }) => {
    await openChart(page);
    const { bar, at, origin } = await spots(page);
    await takeTool(page, 'sector');
    const centre = await at(bar(0.3), 1.3);
    await press(page, centre);
    const second = { x: centre.x + 180, y: centre.y - 60 };
    await press(page, second);
    await page.mouse.move(centre.x + 60, centre.y - 300, { steps: 5 });
    const preview = await viewOf(page, 'preview', 'sector');
    const away = (p: Pt, q: Pt) => Math.hypot(p.x - q.x, p.y - q.y);
    const [c, s, t] = preview.points as [Pt, Pt, Pt];
    expect(away(c, s)).toBeCloseTo(preview.radius, 6);
    // On a bar's middle, so within half a bar of the arc.
    expect(Math.abs(away(c, t) - preview.radius)).toBeLessThan(4);
    await press(page, { x: centre.x + 60, y: centre.y - 300 });
    await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
    const [placed] = (await drawingsOf(page)) as [Drawing];
    expect(placed.points).toHaveLength(3);
    const third = (await handlesOf(page, placed.id)).shownHandles[2] as Pt;
    await drag(
      page,
      { x: origin.x + third.x, y: origin.y + third.y },
      { x: centre.x + 30, y: centre.y + 250 },
    );
    await expect
      .poll(async () => ((await viewOf(page, placed.id, 'sector')).points[2] as Pt).y)
      .toBeGreaterThan(c.y);
    const after = await viewOf(page, placed.id, 'sector');
    expect(after.radius).toBeCloseTo(preview.radius, 6);
    expect(Math.abs(away(c, after.points[2] as Pt) - after.radius)).toBeLessThan(4);
    // Its second dragged out: the third goes out with it, the same way round.
    await drag(page, second, { x: second.x + 60, y: second.y - 20 });
    await expect
      .poll(async () => (await viewOf(page, placed.id, 'sector')).radius)
      .toBeGreaterThan(preview.radius + 50);
    const wider = await viewOf(page, placed.id, 'sector');
    expect(Math.abs(away(c, wider.points[2] as Pt) - wider.radius)).toBeLessThan(4);
    await expect.poll(() => savedOf(market, placed.id)?.points.length).toBe(3);
  });

  test('is painted from one color at its centre to the other at its arc, over its border', async ({
    page,
    market,
  }) => {
    await withDrawings(page, market, (bars, { bar }) => {
      const slice = stored(bars, 's', 'sector', [
        [bar(0.25), 1.36],
        [bar(0.6), 1.36],
        [bar(0.25), 1.2],
      ]);
      slice.style.sector = { from: '#0000FF80', to: '#FF000080' };
      return [slice];
    });
    const { css } = await pixelsOf(page);
    const { points, radius, turn } = await viewOf(page, 's', 'sector');
    expect(turn).toBeCloseTo(90, 6);
    const [c] = points as [Pt];
    const { paneHeight } = await chartState(page);
    const wrong: string[] = [];
    let checked = 0;
    const share = 128 / 255;
    for (let degrees = 5; degrees < 90; degrees += 5) {
      const angle = (degrees * Math.PI) / 180;
      const at = (r: number) => ({ x: c.x + r * Math.cos(angle), y: c.y + r * Math.sin(angle) });
      for (let r = 12; r < radius - 6; r += 9) {
        const { x, y } = at(r);
        if (y > paneHeight - 4) break;
        checked++;
        const mix = over([255, 0, 0], [0, 0, 255], r / radius);
        const want = over(mix, CHART, share);
        // The grid shows through it, as light in every channel: 7, or 13 where two lines cross.
        const lifts = css(x, y).map((value, k) => value - (want[k] ?? 0));
        const [least, most] = [Math.min(...lifts), Math.max(...lifts)];
        if (least < -5 || most > 17 || most - least > 6)
          wrong.push(`${degrees}°, ${r}: ${css(x, y)}, not ${want.map(Math.round)}`);
      }
      const { x, y } = at(radius);
      if (y > paneHeight - 6) continue;
      // Its border on the arc: grey outside, tinted by the background inside.
      const outer = at(radius + 0.6);
      if (off(css(outer.x, outer.y), rgb('#9C9C9C')) > 40) wrong.push(`no border at ${degrees}°`);
      const past = at(radius + 4);
      if (off(css(past.x, past.y), CHART) > 30) wrong.push(`ink past the arc at ${degrees}°`);
      expect(x).toBeGreaterThan(0);
    }
    expect(checked).toBeGreaterThan(150);
    expect(wrong.slice(0, 5), `${wrong.length} wrong`).toEqual([]);
  });

  test('has Background’s two colors and Border, two buckets and a thickness on its toolbar', async ({
    page,
    market,
  }) => {
    const { origin } = await withDrawings(page, market, (bars, { bar }) => [
      stored(bars, 's', 'sector', [
        [bar(0.3), 1.35],
        [bar(0.5), 1.35],
        [bar(0.3), 1.25],
      ]),
    ]);
    await hideCandles(page);
    // Taken by its background, as a shape is.
    const { points, radius } = await viewOf(page, 's', 'sector');
    const [c] = points as [Pt];
    const inside = { x: origin.x + c.x + radius * 0.4, y: origin.y + c.y + radius * 0.3 };
    await press(page, inside);
    await expect.poll(async () => (await debugOf(page)).selection).toEqual(['s']);
    expect(await toolbarNames(page)).toEqual([
      'Templates',
      'Background color 1',
      'Background color 2',
      'Line thickness',
      'Settings',
      'Lock',
      'Remove',
      'More',
    ]);
    await floatingOf(page).getByRole('button', { name: 'Background color 2' }).click();
    await colorTo(page, 'Background color 2', '#00ff00');
    await expect
      .poll(async () => (await drawingOf(page, 's')).style.sector.to.slice(0, 7))
      .toBe('#00FF00');
    expect((await drawingOf(page, 's')).style.sector.from).toBe('#2962FF33');
    await page.keyboard.press('Escape');
    const dialog = await openSettings(page, 's', 'sector');
    expect(await tabsOf(dialog)).toEqual(['Style', 'Visibility']);
    const panel = dialog.getByRole('tabpanel');
    await expect(panel.getByText(/^(Background|Border)$/)).toHaveText(['Background', 'Border']);
  });
});

test('goes with the paint order, undo, a lock and Remove, as every drawing does', async ({
  page,
  market,
}) => {
  const all = (bars: Bar[], bar: (share: number) => number) => [
    stored(bars, 'f', 'position-forecast', [
      [bar(0.1), 1.3],
      [bar(0.3), 1.35],
    ]),
    pattern(
      bars,
      'b',
      [bar(0.2), bar(0.3)],
      [
        [bar(0.4), 1.45],
        [bar(0.5), 1.4],
      ],
    ),
    stored(bars, 'g', 'ghost-feed', [
      [bar(0.55), 1.25],
      [bar(0.7), 1.3],
    ]),
    stored(bars, 's', 'sector', [
      [bar(0.75), 1.4],
      [bar(0.85), 1.4],
      [bar(0.75), 1.35],
    ]),
  ];
  await withDrawings(page, market, (bars, { bar }) => all(bars, bar));
  const ids = ['f', 'b', 'g', 's'];
  await select(page, ids);
  const before = await drawingsOf(page);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowUp');
  await expect.poll(async () => (await drawingsOf(page))[0]?.points[0]?.price).toBeGreaterThan(1.3);
  for (const [i, drawing] of (await drawingsOf(page)).entries()) {
    const was = before[i] as Drawing;
    for (const [k, point] of drawing.points.entries()) {
      const old = was.points[k] as DrawingPoint;
      expect(point.time - old.time, drawing.id).toBe(86_400);
      expect(point.price, drawing.id).toBeGreaterThan(old.price);
    }
    expect([drawing.bars, drawing.seed]).toEqual([was.bars, was.seed]);
  }
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => await drawingsOf(page)).toEqual(before);
  await select(page, ['g']);
  await floatingOf(page).getByRole('button', { name: 'Lock' }).click();
  await select(page, ids);
  await page.keyboard.press('Delete');
  await expect.poll(async () => (await drawingsOf(page)).map(({ id }) => id)).toEqual(['g']);
});

test('panning and dragging among a hundred of the four keeps every task short', {
  tag: '@speed',
}, async ({ page, market }) => {
  const { origin } = await withDrawings(page, market, (bars, { bar }) =>
    Array.from({ length: 100 }, (_, i) => {
      const share = 0.02 + (i % 25) / 40;
      const [from, to] = [bar(share), bar(share + 0.25)];
      const up = 1.15 + (i % 11) / 40;
      const id = `d${i}`;
      if (i % 4 === 0)
        return stored(bars, id, 'position-forecast', [
          [from, up],
          [to, up + 0.1],
        ]);
      if (i % 4 === 1)
        return pattern(
          bars,
          id,
          [0, 300],
          [
            [from, up],
            [to, up + 0.1],
          ],
        );
      if (i % 4 === 3) {
        return stored(bars, id, 'sector', [
          [from, up],
          [to, up],
          [from, up + 0.05],
        ]);
      }
      return stored(bars, id, 'ghost-feed', [
        [from, up],
        [bar(share + 0.12), up + 0.1],
        [to, up],
      ]);
    }),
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
  for (const id of ['d20', 'd21', 'd22', 'd23']) {
    await select(page, [id]);
    const { x, y } = (await handlesOf(page, id)).shownHandles[1] as Pt;
    const from = { x: origin.x + x, y: origin.y + y };
    await page.mouse.move(from.x, from.y, { steps: 2 });
    await page.mouse.down();
    await page.mouse.move(from.x + 40, from.y - 40, { steps: 15 });
    await page.mouse.up();
  }
  await page.keyboard.press('Escape');
  const empty = { x: origin.x + 900, y: origin.y + 60 };
  await page.mouse.move(empty.x, empty.y);
  await page.mouse.down();
  await page.mouse.move(empty.x - 200, empty.y, { steps: 30 });
  await page.mouse.up();
  await settle(page);
  const tasks = await page.evaluate(() => (window as unknown as { tasks: number[] }).tasks);
  test.info().annotations.push({ type: 'long tasks', description: tasks.join(', ') || 'none' });
  expect(Math.max(0, ...tasks), `long tasks: ${tasks.join(', ')}`).toBeLessThan(100);
});
