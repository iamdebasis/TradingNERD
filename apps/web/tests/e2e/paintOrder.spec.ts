import type { Page } from '@playwright/test';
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
 * The chart's paint order (docs/SPEC.md §4.46, §5.27): the candles in front, the drawings behind
 * them and over the indicators, in one stack the Object tree lists front first; what the pointer
 * is on over everything, then what's selected. The candles and the indicators moved themselves, by
 * their menus' Visual order or their rows in the Object tree (§4.47). Checked by pixels: opaque
 * boxes and thick lines laid across the same candle.
 */

const SYMBOL = 'BINANCE:XRPUSDT';

type Rgb = readonly [number, number, number];
const UP: Rgb = [8, 153, 129];
const DOWN: Rgb = [242, 54, 69];
const BLUE: Rgb = [0, 0, 255];
const YELLOW: Rgb = [255, 255, 0];
const MAGENTA: Rgb = [255, 0, 255];
/** How far over the bars' middles the scripts' second lines run: clear of every candle there. */
const OVER = 0.1;

interface Pt {
  x: number;
  y: number;
}

type DebugWindow = {
  __tradingNerd?: {
    chart: {
      debugDrawings(): { drawings: Drawing[]; selection: string[] };
      setDrawingSettings(settings: { hideAll: boolean }): void;
    } | null;
  };
};

const drawingsState = (page: Page) =>
  page.evaluate(() => {
    const chart = (window as unknown as DebugWindow).__tradingNerd?.chart;
    if (!chart) throw new Error('The chart is not mounted');
    const { drawings, selection } = chart.debugDrawings();
    return { drawings, selection };
  });
const drawingsOf = async (page: Page) => (await drawingsState(page)).drawings;
const selectionOf = async (page: Page) => (await drawingsState(page)).selection;

/** Two lines, one through the candles' middles and one clear over them. */
const linesScript = (title: string, color: string, width: number) =>
  [
    '//@version=6',
    `indicator("${title}", overlay = true)`,
    `plot(hl2, "Through", color = ${color}, linewidth = ${width})`,
    `plot(hl2 + ${OVER}, "Over", color = ${color}, linewidth = ${width})`,
    '',
  ].join('\n');

interface StoredScript {
  source: string;
  z?: number;
}

/** The chart opens with these indicators on it, as an earlier visit left them. */
async function keepIndicators(
  page: Page,
  scripts: readonly (StoredScript | { kind: 'rsi' | 'volume' })[],
): Promise<void> {
  const list = scripts.map((item, i) =>
    'kind' in item
      ? { id: `${item.kind}-1`, kind: item.kind, hidden: false }
      : {
          id: `script-${i + 1}`,
          kind: 'script',
          hidden: false,
          settings: {},
          script: { source: item.source },
          ...(item.z === undefined ? {} : { z: item.z }),
        },
  );
  await page.addInitScript(
    (stored) => {
      // Once: a reload keeps what the page itself has saved since.
      if (localStorage.getItem('tn.chart.indicators') !== null) return;
      localStorage.setItem('tn.chart.indicators', stored);
    },
    JSON.stringify({ version: 2, list, folded: false }),
  );
}

const settled = (page: Page, count: number) =>
  expect
    .poll(async () => {
      const { indicators } = await chartState(page);
      return indicators.filter((item) => !item.calculating && item.plots.every((p) => p.points > 0))
        .length;
    })
    .toBe(count);

async function onChart(page: Page, bar: number, price: number): Promise<Pt> {
  const origin = await paneOrigin(page);
  const x = await chartCall<number | null>(page, 'barX', bar);
  const y = await chartCall<number | null>(page, 'priceToY', price);
  if (x === null || y === null) throw new Error(`Bar ${bar} at ${price} is not on the chart`);
  return { x: origin.x + x, y: origin.y + y };
}

const middle = (bar: Bar) => (bar.high + bar.low) / 2;

/**
 * Two bars in view whose bodies are tall around their middles: `inside`, the middle of the box
 * drawn, and `outside`, clear of it.
 */
async function twoBars(page: Page): Promise<{ inside: number; outside: number; bars: Bar[] }> {
  const bars = await chartBars(page);
  const { logicalRange: range } = await chartState(page);
  if (!range) throw new Error('No range');
  const at = (share: number) => Math.round(range.from + (range.to - range.from) * share);
  const best = async (from: number, to: number) => {
    let index = from;
    let clearance = 0;
    for (let i = from; i <= to; i++) {
      const bar = bars[i];
      if (!bar) continue;
      const top = Math.max(bar.open, bar.close) - middle(bar);
      const bottom = middle(bar) - Math.min(bar.open, bar.close);
      if (Math.min(top, bottom) > clearance) {
        clearance = Math.min(top, bottom);
        index = i;
      }
    }
    const bar = bars[index] as Bar;
    const a = await onChart(page, index, middle(bar));
    const b = await onChart(page, index, middle(bar) + clearance);
    // The data's own check: room for the pixels read, 4 px of body either side of the middle.
    expect(a.y - b.y).toBeGreaterThan(4);
    return index;
  };
  return {
    inside: await best(at(0.35), at(0.45)),
    outside: await best(at(0.6), at(0.75)),
    bars,
  };
}

/** A rectangle, opaque blue, over the bars around `bar` and well past its scripts' lines. */
function box(id: string, bars: readonly Bar[], bar: number): Drawing {
  const at = middle(bars[bar] as Bar);
  return opaque(
    newDrawing(id, 'rectangle', [
      { time: (bars[bar - 9] as Bar).time, price: at - 0.15 },
      { time: (bars[bar + 9] as Bar).time, price: at + 0.15 },
    ]),
  );
}

const opaque = (drawing: Drawing): Drawing => ({
  ...drawing,
  style: {
    ...drawing.style,
    color: '#0000FF',
    fill: { ...drawing.style.fill, on: true, color: '#0000FF' },
  },
});

/** The pixels at some spots of the page, read from one screenshot. */
async function colorsAt(page: Page, spots: readonly Pt[]): Promise<Rgb[]> {
  await settle(page);
  const shot = PNG.sync.read(await page.screenshot());
  return spots.map(({ x, y }) => {
    const i = (Math.floor(y * 2) * shot.width + Math.floor(x * 2)) * 4;
    return [shot.data[i] ?? 0, shot.data[i + 1] ?? 0, shot.data[i + 2] ?? 0];
  });
}

const NAMES: readonly [string, Rgb][] = [
  ['candle', UP],
  ['candle', DOWN],
  ['box', BLUE],
  ['yellow', YELLOW],
  ['magenta', MAGENTA],
];
/** What each spot shows: "candle", "box", "yellow", "magenta", or its color. */
const shown = async (page: Page, spots: readonly Pt[]) =>
  (await colorsAt(page, spots)).map(
    (color) =>
      NAMES.find(([, rgb]) => rgb.every((c, i) => Math.abs(c - (color[i] ?? 0)) <= 6))?.[0] ??
      color.join(','),
  );

const away = (page: Page) => page.mouse.move(2, 2);

const treePanel = (page: Page) => page.getByRole('complementary', { name: 'Object tree panel' });
const rowKeys = (page: Page) =>
  treePanel(page)
    .locator('[data-row]')
    .evaluateAll((rows) => rows.map((row) => (row as HTMLElement).dataset.row));

async function openTree(page: Page): Promise<void> {
  await page
    .getByRole('navigation', { name: 'Panels' })
    .getByRole('button', { name: 'Object tree and data window' })
    .click();
  await expect(treePanel(page)).toBeVisible();
}

test('paints the candles over a drawing and the drawing over an indicator; what the pointer is on over all, then what’s selected', async ({
  page,
  market,
}) => {
  await keepIndicators(page, [{ source: linesScript('Lines', '#FFFF00', 4) }]);
  await openChart(page);
  await settled(page, 1);
  const { inside, outside, bars } = await twoBars(page);
  market.drawings.set(SYMBOL, [box('b', bars, inside)]);
  await page.reload();
  await openChart(page);
  await settled(page, 1);
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
  const a = middle(bars[inside] as Bar);
  const b = middle(bars[outside] as Bar);
  const spots = [
    // In the box: its candle, and the indicator's upper line.
    await onChart(page, inside, a),
    await onChart(page, inside, a + OVER),
    // Clear of it: the candle, and that line.
    await onChart(page, outside, b),
    await onChart(page, outside, b + OVER),
  ];
  const candle = spots[2] as Pt;
  // On that line two bars on: the crosshair's own line clear of the spots.
  const line = await onChart(page, outside + 2, middle(bars[outside + 2] as Bar) + OVER);
  await away(page);
  await expect.poll(() => shown(page, spots)).toEqual(['candle', 'box', 'candle', 'yellow']);
  // The pointer in the box, on no candle: the box over its candle.
  const corner = await onChart(page, inside - 8, a - 0.14);
  await page.mouse.move(corner.x + 3, corner.y - 3);
  await expect.poll(() => shown(page, spots)).toEqual(['box', 'box', 'candle', 'yellow']);
  await away(page);
  await expect.poll(() => shown(page, spots)).toEqual(['candle', 'box', 'candle', 'yellow']);
  // On a candle in the box: the drawing takes it (ours, provisional: §11, item 478).
  const both = await candleBy(page, bars, inside, spots.slice(0, 2));
  await page.mouse.move(both.x, both.y);
  await expect.poll(() => shown(page, spots)).toEqual(['box', 'box', 'candle', 'yellow']);
  await away(page);
  await expect.poll(() => shown(page, spots)).toEqual(['candle', 'box', 'candle', 'yellow']);
  // Selected: over them with the pointer away too.
  await page.mouse.click(corner.x + 3, corner.y - 3);
  await expect.poll(() => selectionOf(page)).toEqual(['b']);
  await away(page);
  await expect.poll(() => shown(page, spots)).toEqual(['box', 'box', 'candle', 'yellow']);
  // The pointer on a candle: the candles over even the box selected.
  await page.mouse.move(candle.x, candle.y);
  await expect.poll(async () => (await shown(page, spots)).slice(0, 2)).toEqual(['candle', 'box']);
  // On the indicator's line: both its lines over the box and the candles.
  await page.mouse.move(line.x, line.y);
  await expect
    .poll(async () => (await shown(page, spots)).slice(0, 3))
    .toEqual(['yellow', 'yellow', 'yellow']);
  await away(page);
  await expect.poll(() => shown(page, spots)).toEqual(['box', 'box', 'candle', 'yellow']);
  await page.keyboard.press('Escape');
  await expect.poll(() => shown(page, spots)).toEqual(['candle', 'box', 'candle', 'yellow']);
  // Looking changes nothing: no place saved.
  expect(market.drawingSaves).toEqual([]);
});

test('puts a drawing between two indicators from the Object tree, and steps it past them with Visual order', async ({
  page,
  market,
}) => {
  // The first on top, as its row is in the legend: a thin yellow line down a thick magenta one.
  await keepIndicators(page, [
    { source: linesScript('Thin', '#FFFF00', 2) },
    { source: linesScript('Thick', '#FF00FF', 4) },
  ]);
  await openChart(page);
  await settled(page, 2);
  const { inside, bars } = await twoBars(page);
  market.drawings.set(SYMBOL, [box('b', bars, inside)]);
  await page.reload();
  await openChart(page);
  await settled(page, 2);
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
  const at = middle(bars[inside] as Bar);
  // On the upper lines where the thick one alone shows, found as they're drawn without the box.
  const top = await onChart(page, inside, at + OVER);
  const candle = await onChart(page, inside, at);
  const spots = [candle, top, await edgeOf(page, top)];
  await away(page);
  const rows = ['symbol', 'd:b', 'i:script-1', 'i:script-2'];
  await openTree(page);
  await expect.poll(() => rowKeys(page)).toEqual(rows);
  await expect.poll(() => shown(page, spots)).toEqual(['candle', 'box', 'box']);
  const order = async () => (await rowKeys(page)).join(' ');

  // Dragged to between the two rows: over the thick line, behind the thin one.
  await dragRow(page, 'd:b', 'i:script-2', 'before');
  await expect.poll(order).toBe('symbol i:script-1 d:b i:script-2');
  await page.keyboard.press('Escape');
  await away(page);
  await expect.poll(() => shown(page, spots)).toEqual(['candle', 'yellow', 'box']);
  await expect.poll(() => market.drawingSaves.length).toBe(1);
  // Kept through a reload, its place saved with it, and the panel still open.
  await page.reload();
  await openChart(page);
  await settled(page, 2);
  await expect.poll(order).toBe('symbol i:script-1 d:b i:script-2');
  await away(page);
  await expect.poll(() => shown(page, spots)).toEqual(['candle', 'yellow', 'box']);

  // Send backward: behind the thick line too, and it can go no further back.
  await visualOrder(page, 'd:b', 'Send backward');
  await expect.poll(order).toBe('symbol i:script-1 i:script-2 d:b');
  await page.keyboard.press('Escape');
  await away(page);
  await expect.poll(() => shown(page, spots)).toEqual(['candle', 'yellow', 'magenta']);
  // Bring forward, one thing at a time, and past the candles.
  for (const [expected, colors] of [
    ['symbol i:script-1 d:b i:script-2', ['candle', 'yellow', 'box']],
    ['symbol d:b i:script-1 i:script-2', ['candle', 'box', 'box']],
    ['d:b symbol i:script-1 i:script-2', ['box', 'box', 'box']],
  ] as const) {
    await visualOrder(page, 'd:b', 'Bring forward');
    await expect.poll(order).toBe(expected);
    await page.keyboard.press('Escape');
    await away(page);
    await expect.poll(() => shown(page, spots)).toEqual(colors);
  }
});

/**
 * On a candle near `bar`, in its body, as far from the script's lines as any there: a line in
 * front of the candles takes the pointer near it (§4.52). And clear of some spots: the crosshair's
 * lines, with the pointer there, cross none of them.
 */
async function candleBy(
  page: Page,
  bars: readonly Bar[],
  bar: number,
  spots: readonly Pt[],
): Promise<Pt> {
  let best: Pt | null = null;
  let clearest = 0;
  for (let i = bar - 6; i <= bar + 6; i++) {
    const { open, close } = bars[i] as Bar;
    const { x, y: top } = await onChart(page, i, Math.max(open, close));
    const bottom = (await onChart(page, i, Math.min(open, close))).y;
    const lines = await Promise.all(
      [0, OVER].map((over) =>
        Promise.all(
          [i - 1, i, i + 1].map((at) => onChart(page, at, middle(bars[at] as Bar) + over)),
        ),
      ),
    );
    for (let y = top + 3; y <= bottom - 3; y += 2) {
      if (spots.some((p) => Math.min(Math.abs(p.x - x), Math.abs(p.y - y)) < 4)) continue;
      const away = Math.min(...lines.flatMap(([a, b, c]) => [far(x, y, a, b), far(x, y, b, c)]));
      if (away > clearest) [best, clearest] = [{ x, y }, away];
    }
  }
  if (!best || clearest < 7) throw new Error(`No candle clear of the lines: ${clearest} px`);
  return best;
}

/** How far a point is from a stretch of line. */
function far(x: number, y: number, a: Pt = { x, y }, b: Pt = a): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const along = Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(a.x + along * dx - x, a.y + along * dy - y);
}

/** The spot nearest to one on both lines where the thick one alone shows past the thin one's. */
async function edgeOf(page: Page, on: Pt): Promise<Pt> {
  await hideAll(page, true);
  const spots = Array.from({ length: 9 }, (_, i) => ({ x: on.x, y: on.y - 4 + i * 0.5 }));
  await away(page);
  const colors = await shown(page, spots);
  await hideAll(page, false);
  const i = colors.lastIndexOf('magenta');
  if (i < 0) throw new Error(`No thick line past the thin one: ${colors.join(' ')}`);
  return spots[i] as Pt;
}

test('puts a pane’s first drawing at the very back, behind the candles once let go, and an indicator added later behind it', async ({
  page,
  market,
}) => {
  await keepIndicators(page, [{ kind: 'volume' }]);
  await openChart(page);
  await settled(page, 1);
  const { inside, bars } = await twoBars(page);
  const at = middle(bars[inside] as Bar);
  // A horizontal line through the candle's middle, 2 px, by its shortcut.
  await page.keyboard.press('Alt+KeyH');
  const spot = await onChart(page, inside, at);
  const beside = { x: spot.x + 3 * (await spacing(page)), y: spot.y };
  await page.mouse.click(beside.x, beside.y);
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
  const id = (await drawingsOf(page))[0]?.id;
  // Selected as it's made: over the candle; let go, behind it.
  const line = [spot];
  await away(page);
  const drawn = await colorsAt(page, line);
  await page.keyboard.press('Escape');
  await expect.poll(() => shown(page, line)).toEqual(['candle']);
  expect(drawn[0]?.[2]).toBeGreaterThan(200);
  // An indicator added now goes to the very back, under the drawing made before it. The one there
  // already is over the drawing: the first on a pane goes to the back too (TradingView's images).
  await page.getByRole('banner').getByRole('button', { name: 'Indicators', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Indicators, metrics, and strategies' });
  await dialog.getByRole('option', { name: 'Volume' }).click();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await openTree(page);
  await expect.poll(() => rowKeys(page)).toEqual(['symbol', 'i:volume-1', `d:${id}`, 'i:volume-2']);
  expect(market.drawingSaves.at(-1)?.drawings[0]?.z).toBeLessThan(0);
});

test('paints an indicator over the drawings on its own pane', async ({ page, market }) => {
  await keepIndicators(page, [{ kind: 'rsi' }]);
  await openChart(page);
  await settled(page, 1);
  const { inside, bars } = await twoBars(page);
  const pane = await rsiBox(page);
  /** The px of RSI's own purple, #7E57C2, in the middle of its pane. */
  const purple = async () => {
    await away(page);
    await settle(page);
    const shot = PNG.sync.read(await page.screenshot({ clip: pane }));
    let count = 0;
    let blue = 0;
    for (let i = 0; i < shot.data.length; i += 4) {
      const [r = 0, g = 0, b = 0] = [shot.data[i], shot.data[i + 1], shot.data[i + 2]];
      if (Math.abs(r - 126) <= 6 && Math.abs(g - 87) <= 6 && Math.abs(b - 194) <= 6) count++;
      // The box, under RSI's own band between 30 and 70: its purple at 10%.
      if (r <= 20 && g <= 20 && b >= 240) blue++;
    }
    return { count, blue, all: shot.data.length / 4 };
  };
  const bare = await purple();
  expect(bare.count).toBeGreaterThan(200);
  market.drawings.set(SYMBOL, [
    opaque(
      newDrawing(
        'r',
        'rectangle',
        [
          { time: (bars[inside - 60] as Bar).time, price: 0 },
          { time: (bars.at(-1) as Bar).time, price: 100 },
        ],
        'rsi-1',
      ),
    ),
  ]);
  await page.reload();
  await openChart(page);
  await settled(page, 1);
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
  // The box over the pane's background; the line whole over it, but for its soft edges.
  await expect.poll(async () => (await purple()).blue / bare.all).toBeGreaterThan(0.5);
  expect((await purple()).count).toBeGreaterThan(bare.count * 0.9);
  await openTree(page);
  expect(await rowKeys(page)).toEqual(['symbol', 'i:rsi-1', 'd:r']);
});

test('paints a script’s boxes behind the candles and its tables over them, and a script declared behind_chart = false in front', async ({
  page,
}) => {
  await openChart(page);
  const { inside, outside, bars } = await twoBars(page);
  const fromEnd = (bar: number) => bars.length - 1 - bar;
  const price = (bar: number, by: number) => middle(bars[bar] as Bar) + by;
  const boxTop = (bars[inside] as Bar).high + 0.02;
  await keepIndicators(page, [
    {
      source: [
        '//@version=6',
        'indicator("Box and table", overlay = true)',
        'if barstate.islast',
        `    box.new(bar_index - ${fromEnd(inside) + 4}, ${boxTop}, bar_index - ${fromEnd(inside) - 4}, ${price(inside, -0.05)}, border_color = #0000FF, bgcolor = #0000FF)`,
        // As tall as the pane, at its left: over every candle there.
        'var table t = table.new(position.middle_left, 1, 1, bgcolor = #FFFF00)',
        'if barstate.islast',
        '    table.cell(t, 0, 0, "", width = 4, height = 90, bgcolor = #FFFF00)',
        '',
      ].join('\n'),
    },
    {
      // Its line through the later candles alone; its place as the app gives it when it's added.
      source: [
        '//@version=6',
        'indicator("Front", overlay = true, behind_chart = false)',
        `plot(last_bar_index - bar_index <= ${fromEnd(outside) + 2} ? hl2 : na, "Middle", color = #FF00FF, linewidth = 4)`,
        '',
      ].join('\n'),
      z: 5,
    },
  ]);
  await page.reload();
  await openChart(page);
  await settled(page, 2);
  const { logicalRange } = await chartState(page);
  // The first bar whole in view: under the table.
  const first = Math.ceil(logicalRange?.from ?? 0) + 2;
  const spots = [
    // The box's candle, and the box over it, clear of it.
    await onChart(page, inside, price(inside, 0)),
    await onChart(page, inside, boxTop - 0.004),
    // The candle under the script in front, and one under the table.
    await onChart(page, outside, price(outside, 0)),
    await onChart(page, first, price(first, 0)),
  ];
  await away(page);
  await expect.poll(() => shown(page, spots)).toEqual(['candle', 'box', 'magenta', 'yellow']);
});

test('keeps the price axis’ numbers the symbol’s with a script of its own decimals behind the candles', async ({
  page,
}) => {
  // What's written on each canvas, by its width: a canvas has no text to read otherwise.
  await page.addInitScript(() => {
    const written: { text: string; width: number }[] = [];
    Object.assign(window, { written });
    const { fillText } = CanvasRenderingContext2D.prototype;
    CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) {
      written.push({ text, width: this.canvas.clientWidth });
      return fillText.call(this, text, ...rest);
    };
  });
  const onAxis = (width: number) =>
    page.evaluate((axis) => {
      const { written } = window as unknown as { written: { text: string; width: number }[] };
      return [...new Set(written.filter((item) => item.width === axis).map((item) => item.text))];
    }, width);
  const axis = async () => {
    const { paneWidth, paneHeight, priceAxisWidth } = await chartState(page);
    const origin = await paneOrigin(page);
    await away(page);
    await settle(page);
    return page.screenshot({
      clip: { x: origin.x + paneWidth, y: origin.y, width: priceAxisWidth, height: paneHeight },
    });
  };
  await openChart(page);
  const before = await axis();
  await keepIndicators(page, [
    {
      source:
        '//@version=6\nindicator("Whole", overlay = true, precision = 0)\nplot(hl2, "Middle", display = display.pane)\n',
    },
  ]);
  await page.reload();
  await openChart(page);
  await settled(page, 1);
  const after = await axis();
  // XRP's own four decimals, on every one but the countdown.
  const numbers = (await onAxis((await chartState(page)).priceAxisWidth)).filter(
    (text) => !text.includes(':'),
  );
  expect(numbers.length).toBeGreaterThan(5);
  expect(numbers.filter((text) => !/^\d+\.\d{4}$/.test(text))).toEqual([]);
  const [a, b] = [PNG.sync.read(before), PNG.sync.read(after)];
  expect([a.width, a.height]).toEqual([b.width, b.height]);
  let differ = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    if ([0, 1, 2].some((c) => Math.abs((a.data[i + c] ?? 0) - (b.data[i + c] ?? 0)) > 8)) differ++;
  }
  expect(differ).toBe(0);
});

/** CSS px between two bars' middles. */
async function spacing(page: Page): Promise<number> {
  const { logicalRange, width } = await chartState(page);
  if (!logicalRange) throw new Error('No range');
  return width / (logicalRange.to - logicalRange.from + 1);
}

/** RSI's pane on the page, less its legend at the top and 2 px at its edges. */
async function rsiBox(page: Page) {
  const { panes, paneWidth } = await chartState(page);
  const origin = await paneOrigin(page);
  const height = panes[1]?.height ?? 0;
  expect(height).toBeGreaterThan(60);
  return {
    x: origin.x + 300,
    y: origin.y + (panes[0]?.height ?? 0) + 3,
    width: paneWidth - 320,
    height: height - 4,
  };
}

const rowOf = (page: Page, key: string) => treePanel(page).locator(`[data-row="${key}"]`);

/** Drags a row to just before another, in steps, as a hand does. */
async function dragRow(page: Page, from: string, to: string, where: 'before' | 'after') {
  const source = await rowOf(page, from).boundingBox();
  const target = await rowOf(page, to).boundingBox();
  if (!source || !target) throw new Error('no rows');
  await page.mouse.move(source.x + 80, source.y + source.height / 2);
  await page.mouse.down();
  const y = where === 'before' ? target.y + 4 : target.y + target.height - 4;
  await page.mouse.move(source.x + 90, y, { steps: 8 });
  await page.mouse.up();
}

/** Visual order, from the row's menu. */
async function visualOrder(page: Page, key: string, choice: string): Promise<void> {
  await rowOf(page, key).click({ button: 'right' });
  const menu = page.getByRole('menu', { name: 'Object tree' });
  await menu.getByRole('menuitem', { name: 'Visual order' }).hover();
  await page.getByRole('menuitem', { name: choice, exact: true }).click();
  await expect(menu).toBeHidden();
}

/** Hides every drawing, or shows them, on the chart alone. */
async function hideAll(page: Page, hidden: boolean): Promise<void> {
  await page.evaluate((hideAll) => {
    const chart = (window as unknown as DebugWindow).__tradingNerd?.chart;
    if (!chart) throw new Error('The chart is not mounted');
    chart.setDrawingSettings({ hideAll });
  }, hidden);
  await settle(page);
}

// ---- the candles and the indicators moved themselves (§4.47) ----

/** The chart with a box on a yellow script's lines, and the spots `shown` reads. */
async function boxOnLines(page: Page, market: { drawings: Map<string, Drawing[]> }) {
  await keepIndicators(page, [{ source: linesScript('Lines', '#FFFF00', 4) }]);
  await openChart(page);
  await settled(page, 1);
  const { inside, outside, bars } = await twoBars(page);
  market.drawings.set(SYMBOL, [box('b', bars, inside)]);
  await page.reload();
  await openChart(page);
  await settled(page, 1);
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
  const spots = [
    // In the box: its candle, and the indicator's upper line. Clear of it: the same two.
    await onChart(page, inside, middle(bars[inside] as Bar)),
    await onChart(page, inside, middle(bars[inside] as Bar) + OVER),
    await onChart(page, outside, middle(bars[outside] as Bar)),
    await onChart(page, outside, middle(bars[outside] as Bar) + OVER),
  ];
  const colors = async () => {
    await away(page);
    return shown(page, spots);
  };
  /** On the upper line, clear of the spots' own bar. */
  const line = await onChart(page, outside + 2, middle(bars[outside + 2] as Bar) + OVER);
  return { inside, outside, bars, spots, colors, line };
}

const legend = (page: Page) => page.locator('[data-field="head"]');
const symbolMenu = (page: Page) => page.getByRole('menu', { name: 'Symbol' });
const indicatorMenu = (page: Page) => page.getByRole('menu', { name: 'Indicator' });
const itemsOf = (menu: ReturnType<typeof symbolMenu>) => menu.locator(':scope > [role="menuitem"]');

/** Opens the symbol's menu by the "…" its title shows under the pointer. */
async function openSymbolMenu(page: Page): Promise<void> {
  await legend(page).hover();
  await legend(page).getByRole('button', { name: 'More' }).click();
  await expect(symbolMenu(page)).toBeVisible();
}

/** Visual order, in the menu open now. */
async function chooseOrder(menu: ReturnType<typeof symbolMenu>, choice: string): Promise<void> {
  await menu.getByRole('menuitem', { name: 'Visual order' }).hover();
  await menu.page().getByRole('menuitem', { name: choice, exact: true }).click();
  await expect(menu).toBeHidden();
}

test('moves the candles with Visual order, from the title’s “…” and by a right-click on one; undone, kept, and the same on another symbol', async ({
  page,
  market,
}) => {
  const { outside, bars, spots, colors } = await boxOnLines(page, market);
  await expect.poll(colors).toEqual(['candle', 'box', 'candle', 'yellow']);
  await openSymbolMenu(page);
  await expect(itemsOf(symbolMenu(page))).toHaveText([
    /^Add alert on XRPUSDT…/,
    'Visual order',
    'Hide',
    'Settings…',
  ]);
  // In front already: only back.
  await symbolMenu(page).getByRole('menuitem', { name: 'Visual order' }).hover();
  for (const [name, on] of [
    ['Bring to front', false],
    ['Bring forward', false],
    ['Send backward', true],
    ['Send to back', true],
  ] as const) {
    const item = page.getByRole('menuitem', { name, exact: true });
    await (on ? expect(item).toBeEnabled() : expect(item).toBeDisabled());
  }
  // One step back: under the box, over the script.
  await page.getByRole('menuitem', { name: 'Send backward', exact: true }).click();
  // Their menu selected them (§4.52), which keeps them over the rest until they're let go, as
  // TradingView's own does (its GIF, Help Center 43000474299).
  await expect.poll(colors).toEqual(['candle', 'box', 'candle', 'yellow']);
  await page.keyboard.press('Escape');
  await expect.poll(colors).toEqual(['box', 'box', 'candle', 'yellow']);
  await openTree(page);
  await expect.poll(() => rowKeys(page)).toEqual(['d:b', 'symbol', 'i:script-1']);
  // To the back from a right-click on a candle, clear of the crosshair's lines over the spots.
  const candle = await candleBy(page, bars, outside, spots);
  await page.mouse.click(candle.x, candle.y, { button: 'right' });
  await chooseOrder(symbolMenu(page), 'Send to back');
  await expect.poll(() => rowKeys(page)).toEqual(['d:b', 'i:script-1', 'symbol']);
  await page.keyboard.press('Escape');
  await expect.poll(colors).toEqual(['box', 'box', 'yellow', 'yellow']);
  // Undo and redo, a step at a time.
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(colors).toEqual(['box', 'box', 'candle', 'yellow']);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(colors).toEqual(['candle', 'box', 'candle', 'yellow']);
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect.poll(colors).toEqual(['box', 'box', 'yellow', 'yellow']);
  // The pointer on a candle still lifts them all over the rest.
  const there = await candleBy(page, bars, outside, spots);
  await page.mouse.move(there.x, there.y);
  await expect.poll(async () => (await shown(page, spots))[2]).toBe('candle');
  // Kept in this browser through a reload, no drawing saved for it.
  await page.reload();
  await openChart(page);
  await settled(page, 1);
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
  await expect.poll(colors).toEqual(['box', 'box', 'yellow', 'yellow']);
  expect(market.drawingSaves).toEqual([]);
  // One place for every symbol: another one's candles are behind the script too.
  const panels = page.getByRole('navigation', { name: 'Panels' });
  await panels.getByRole('button', { name: 'Watchlist' }).click();
  await page
    .getByRole('complementary', { name: 'Watchlist' })
    .getByRole('button', { name: 'LINKUSDT', exact: true })
    .click();
  await openTree(page);
  await expect(rowOf(page, 'symbol')).toContainText('LINKUSDT');
  await expect.poll(() => rowKeys(page)).toEqual(['i:script-1', 'symbol']);
});

test('moves an indicator with Visual order, from its row’s “…” and by a right-click on its line', async ({
  page,
  market,
}) => {
  const { colors, line } = await boxOnLines(page, market);
  await expect.poll(colors).toEqual(['candle', 'box', 'candle', 'yellow']);
  const row = page.locator('[data-indicator="script-1"]');
  await row.hover();
  await expect(row.getByRole('button')).toHaveText(['Lines', '', '', '', '', '']);
  // The last of its buttons.
  await expect(row.getByRole('button').last()).toHaveAttribute('aria-label', 'More');
  const more = row.getByRole('button', { name: 'More' });
  await more.click();
  await expect(itemsOf(indicatorMenu(page))).toHaveText([
    'Visual order',
    'Source code…',
    'Hide',
    /^Remove(⌫|Del)$/,
    'Object Tree…',
    'Settings…',
  ]);
  // Its row keeps its buttons while its menu is open, by itself: Safari gives a button pressed no
  // focus. The "…" pressed again closes it.
  await away(page);
  await more.blur();
  await expect(more).toBeVisible();
  await more.click();
  await expect(indicatorMenu(page)).toBeHidden();
  await more.click();
  await chooseOrder(indicatorMenu(page), 'Bring to front');
  await expect.poll(colors).toEqual(['yellow', 'yellow', 'yellow', 'yellow']);
  // A right-click on its line: one step back, behind the candles.
  await page.mouse.click(line.x, line.y, { button: 'right' });
  await chooseOrder(indicatorMenu(page), 'Send backward');
  await expect.poll(colors).toEqual(['yellow', 'yellow', 'yellow', 'yellow']);
  await page.keyboard.press('Escape');
  await expect.poll(colors).toEqual(['candle', 'yellow', 'candle', 'yellow']);
  // A right-click on its name opens it too.
  await row.getByRole('button', { name: 'Lines' }).click({ button: 'right' });
  await chooseOrder(indicatorMenu(page), 'Send to back');
  await page.keyboard.press('Escape');
  await expect.poll(colors).toEqual(['candle', 'box', 'candle', 'yellow']);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(colors).toEqual(['candle', 'yellow', 'candle', 'yellow']);
  // Its Hide, its settings, the Object tree.
  await row.getByRole('button', { name: 'Lines' }).click({ button: 'right' });
  await indicatorMenu(page).getByRole('menuitem', { name: 'Hide' }).click();
  await expect.poll(colors).toEqual(['candle', 'box', 'candle', expect.stringMatching(/^\d/)]);
  await row.getByRole('button', { name: 'Lines' }).click({ button: 'right' });
  await indicatorMenu(page).getByRole('menuitem', { name: 'Show' }).click();
  await expect.poll(colors).toEqual(['yellow', 'yellow', 'yellow', 'yellow']);
  await page.keyboard.press('Escape');
  await expect.poll(colors).toEqual(['candle', 'yellow', 'candle', 'yellow']);
  await page.mouse.click(line.x, line.y, { button: 'right' });
  await indicatorMenu(page).getByRole('menuitem', { name: 'Settings…' }).click();
  await expect(page.getByRole('dialog', { name: 'Lines' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.mouse.click(line.x, line.y, { button: 'right' });
  await indicatorMenu(page).getByRole('menuitem', { name: 'Object Tree…' }).click();
  await expect(treePanel(page)).toBeVisible();
  await expect.poll(() => rowKeys(page)).toEqual(['symbol', 'i:script-1', 'd:b']);
  // Removed from the menu: it goes, and its menu with it.
  await page.mouse.click(line.x, line.y, { button: 'right' });
  await indicatorMenu(page).getByRole('menuitem', { name: 'Remove' }).click();
  await expect.poll(() => rowKeys(page)).toEqual(['symbol', 'd:b']);
  await expect(indicatorMenu(page)).toBeHidden();
});

test('opens a drawing’s menu over the candle or the line under it, and none for the bare chart or a tool in hand', async ({
  page,
  market,
}) => {
  const { inside, outside, bars, spots, line } = await boxOnLines(page, market);
  const at = middle(bars[inside] as Bar);
  const inBox = await candleBy(page, bars, inside, spots);
  await page.mouse.click(inBox.x, inBox.y, { button: 'right' });
  await expect(page.getByRole('menu', { name: 'Drawing' })).toBeVisible();
  expect(await selectionOf(page)).toEqual(['b']);
  await page.keyboard.press('Escape');
  // The candles' own menu lets the drawing go, as TradingView selects one or the other.
  const candle = await candleBy(page, bars, outside, spots);
  await page.mouse.click(candle.x, candle.y, { button: 'right' });
  await expect(symbolMenu(page)).toBeVisible();
  await expect.poll(() => selectionOf(page)).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(symbolMenu(page)).toBeHidden();
  // Nothing under the pointer.
  const bare = await onChart(page, inside, at + 0.3);
  await page.mouse.click(bare.x, bare.y, { button: 'right' });
  await settle(page);
  await expect(page.getByRole('menu')).toHaveCount(0);
  // A tool in hand: a right-click on the line puts it down, as before.
  await page.keyboard.press('Alt+KeyT');
  await page.mouse.click(line.x, line.y, { button: 'right' });
  await settle(page);
  await expect(page.getByRole('menu')).toHaveCount(0);
});

test('drags the symbol’s row and an indicator’s in the Object tree, past a group but never into it', async ({
  page,
  market,
}) => {
  const { bars, inside, colors } = await boxOnLines(page, market);
  const groups = [{ id: 'g', name: 'Group 1' }];
  const [b] = market.drawings.get(SYMBOL) ?? [];
  if (!b) throw new Error('no box');
  market.drawings.set(SYMBOL, [
    { ...box('c', bars, inside - 25), groups, z: b.z - 1 },
    { ...b, groups },
  ]);
  await page.reload();
  await openChart(page);
  await settled(page, 1);
  await openTree(page);
  await expect.poll(() => rowKeys(page)).toEqual(['symbol', 'g:g', 'd:b', 'd:c', 'i:script-1']);
  await expect.poll(colors).toEqual(['candle', 'box', 'candle', 'yellow']);

  // Held over the group's row and its drawings: no place there.
  const from = await middleOf(page, 'symbol');
  const over = await middleOf(page, 'd:b');
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(over.x, over.y - 6, { steps: 6 });
  await expect(rowOf(page, 'symbol')).toHaveAttribute('data-selected', 'self');
  await expect(treePanel(page).locator('[data-drop], [data-into]')).toHaveCount(0);
  const group = await middleOf(page, 'g:g');
  await page.mouse.move(group.x, group.y);
  await expect(treePanel(page).locator('[data-into]')).toHaveCount(0);
  // At its own place: the line shows, as TradingView's does, and nothing moves.
  await page.mouse.move(from.x + 10, from.y - 6);
  await expect(rowOf(page, 'symbol')).toHaveAttribute('data-drop', 'before');
  // After the group's last row: between it and the script, the line from the left edge.
  const last = await middleOf(page, 'd:c');
  await page.mouse.move(last.x + 100, last.y + 9);
  await expect(rowOf(page, 'i:script-1')).toHaveAttribute('data-drop', 'before');
  expect(
    await rowOf(page, 'i:script-1').evaluate((row) => {
      const line = getComputedStyle(row, '::after');
      return [line.height, line.left, line.backgroundColor];
    }),
  ).toEqual(['2px', '22px', 'rgb(41, 98, 255)']);
  await page.mouse.up();
  await expect.poll(() => rowKeys(page)).toEqual(['g:g', 'd:b', 'd:c', 'symbol', 'i:script-1']);
  // Selected by the drag, they stay over the rest until they're let go, as TradingView's do.
  await expect.poll(colors).toEqual(['candle', 'box', 'candle', 'yellow']);
  await page.keyboard.press('Escape');
  await expect.poll(colors).toEqual(['box', 'box', 'candle', 'yellow']);

  // The indicator to the front; the drag escaped first moves nothing.
  const script = await middleOf(page, 'i:script-1');
  const top = await middleOf(page, 'g:g');
  await page.mouse.move(script.x, script.y);
  await page.mouse.down();
  await page.mouse.move(top.x, top.y - 9, { steps: 6 });
  await expect(rowOf(page, 'g:g')).toHaveAttribute('data-drop', 'before');
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await settle(page);
  expect(await rowKeys(page)).toEqual(['g:g', 'd:b', 'd:c', 'symbol', 'i:script-1']);
  await dragRow(page, 'i:script-1', 'g:g', 'before');
  await expect.poll(() => rowKeys(page)).toEqual(['i:script-1', 'g:g', 'd:b', 'd:c', 'symbol']);
  await expect.poll(colors).toEqual(['yellow', 'yellow', 'yellow', 'yellow']);
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => rowKeys(page)).toEqual(['symbol', 'g:g', 'd:b', 'd:c', 'i:script-1']);
  await page.keyboard.press('Escape');
  await expect.poll(colors).toEqual(['candle', 'box', 'candle', 'yellow']);
  expect(market.drawingSaves).toEqual([]);

  // The symbol's row menu: the chart's, and Settings… opens Chart settings.
  await rowOf(page, 'symbol').click({ button: 'right' });
  const menu = page.getByRole('menu', { name: 'Object tree' });
  await expect(itemsOf(menu)).toHaveText([
    /^Add alert on XRPUSDT…/,
    'Visual order',
    'Hide',
    'Settings…',
  ]);
  await menu.getByRole('menuitem', { name: 'Settings…' }).click();
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
  await page.keyboard.press('Escape');
  await visualOrder(page, 'symbol', 'Send to back');
  await expect.poll(() => rowKeys(page)).toEqual(['g:g', 'd:b', 'd:c', 'i:script-1', 'symbol']);
});

test('keeps the price axis the symbol’s, and another pane’s vertical line behind the candles or over them, wherever they’re moved', async ({
  page,
  market,
}) => {
  // A script of its own decimals on the price pane, and RSI in a pane of its own.
  await keepIndicators(page, [
    {
      source:
        '//@version=6\nindicator("Whole", overlay = true, precision = 0)\nplot(hl2, "Middle", display = display.pane)\n',
    },
    { kind: 'rsi' },
  ]);
  await openChart(page);
  await settled(page, 2);
  const { outside, bars } = await twoBars(page);
  // RSI alone in its pane: nowhere to go.
  const rsi = page.locator('[data-indicator="rsi-1"]');
  await rsi.getByRole('button').first().click({ button: 'right' });
  await indicatorMenu(page).getByRole('menuitem', { name: 'Visual order' }).hover();
  for (const name of ['Bring to front', 'Send to back', 'Bring forward', 'Send backward']) {
    await expect(page.getByRole('menuitem', { name, exact: true })).toBeDisabled();
  }
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(indicatorMenu(page)).toBeHidden();
  const line = newDrawing(
    'v',
    'vertical-line',
    [{ time: (bars[outside] as Bar).time, price: 50 }],
    'rsi-1',
  );
  market.drawings.set(SYMBOL, [
    { ...line, style: { ...line.style, color: '#0000FF', width: 4 } } as Drawing,
  ]);
  await page.reload();
  await openChart(page);
  await settled(page, 2);
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
  // Its candle's body beside the script's line, and the line clear of the candle.
  const { open, close, high } = bars[outside] as Bar;
  const quarter = (Math.max(open, close) + middle(bars[outside] as Bar)) / 2;
  const spots = [await onChart(page, outside, quarter), await onChart(page, outside, high + 0.05)];
  const colors = async () => {
    await away(page);
    return shown(page, spots);
  };
  const axis = async () => {
    const { paneWidth, paneHeight, priceAxisWidth } = await chartState(page);
    const origin = await paneOrigin(page);
    await away(page);
    await settle(page);
    return PNG.sync.read(
      await page.screenshot({
        clip: { x: origin.x + paneWidth, y: origin.y, width: priceAxisWidth, height: paneHeight },
      }),
    );
  };
  const same = (a: PNG, b: PNG) => a.width === b.width && a.data.equals(b.data);
  await expect.poll(colors).toEqual(['candle', 'box']);
  const before = await axis();
  // Behind everything on their own pane: still over a line of another pane's behind them.
  await openSymbolMenu(page);
  await chooseOrder(symbolMenu(page), 'Send to back');
  await openTree(page);
  await expect
    .poll(() => rowKeys(page))
    .toEqual(['i:script-1', 'symbol', expect.stringMatching(/^(i:rsi-1|d:v)$/), expect.anything()]);
  await page.keyboard.press('Escape');
  await expect.poll(colors).toEqual(['box', 'box']);
  expect(same(before, await axis())).toBe(true);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(colors).toEqual(['candle', 'box']);
  expect(same(before, await axis())).toBe(true);
});

test('gives the title TradingView’s box and “…” under the pointer, the chart’s wheel and clicks still reaching it there', async ({
  page,
}) => {
  await openChart(page);
  const head = legend(page);
  const more = head.getByRole('button', { name: 'More' });
  const pill = page.locator('[data-field="status"]');
  await away(page);
  await expect(more).toHaveCSS('opacity', '0');
  const boxAt = async () => {
    const h = await head.boundingBox();
    const m = await more.boundingBox();
    if (!h || !m) throw new Error('no title');
    return { h, m };
  };
  const { h, m } = await boxAt();
  // As measured: the "…" 28 × 22, 4 px after the title; the box 1 px more round it, 5 px left of
  // the logo, 24 px tall.
  expect(m.x - (h.x + h.width)).toBeCloseTo(4, 1);
  expect([m.width, m.height]).toEqual([28, 22]);
  const values = await page.locator('[data-field="open"]').boundingBox();
  await head.hover();
  await expect(more).toHaveCSS('opacity', '1');
  // It stays while its menu is open, the pointer elsewhere and no focus on it (Safari's way).
  await more.click();
  await expect(symbolMenu(page)).toBeVisible();
  await away(page);
  await more.blur();
  await expect(more).toHaveCSS('opacity', '1');
  await more.click();
  await expect(symbolMenu(page)).toBeHidden();
  const outline = await head.evaluate((element) => {
    const { width, height, top, left, borderTopWidth } = getComputedStyle(element, '::before');
    return { width, height, top, left, borderTopWidth };
  });
  expect(outline).toEqual({
    width: outline.width,
    height: '24px',
    top: '-3px',
    left: '-5px',
    borderTopWidth: '1px',
  });
  expect(Number.parseFloat(outline.width)).toBeCloseTo(h.width + 38, 1);
  // Its three rings 6 px apart, 4.2 px across with their line, on whole pixels.
  const rings = await more.locator('circle').evaluateAll((circles) =>
    circles.map((circle) => {
      const { x, y, width } = circle.getBoundingClientRect();
      return { x: x + width / 2, y: y + width / 2, across: width + 1 };
    }),
  );
  expect(rings.map(({ x }) => x - m.x)).toEqual([8, 14, 20]);
  for (const { across } of rings) expect(across).toBeCloseTo(4.2, 1);
  // It covers the pill rather than moving what follows.
  const p = await pill.boundingBox();
  if (!p) throw new Error('no pill');
  const covered = await page.evaluate(
    ({ x, y }) => document.elementFromPoint(x, y)?.closest('button')?.ariaLabel,
    { x: p.x + p.width / 2, y: p.y + p.height / 2 },
  );
  expect(covered).toBe('More');
  expect(await page.locator('[data-field="open"]').boundingBox()).toEqual(values);

  // The wheel over the title zooms the chart, and a sideways one pans it.
  const range = async () => (await chartState(page)).logicalRange;
  const first = await range();
  await page.mouse.wheel(0, -200);
  await expect.poll(async () => (await range())?.from).toBeGreaterThan(first?.from ?? 0);
  const zoomed = await range();
  await page.mouse.wheel(-200, 0);
  await expect.poll(async () => (await range())?.to).toBeLessThan(zoomed?.to ?? 0);

  // With a tool in hand its clicks place points there, and the title shows no box.
  await page.keyboard.press('Alt+KeyH');
  await page.mouse.click(h.x + 60, h.y + 9);
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
  await expect(page.getByRole('menu')).toHaveCount(0);
  await page.keyboard.press('Escape');

  // By the keyboard: the menu under the "…", and back on it with Escape.
  await more.focus();
  await page.keyboard.press('Enter');
  await expect(symbolMenu(page)).toBeVisible();
  const menu = await symbolMenu(page).boundingBox();
  const now = (await boxAt()).m;
  expect(menu?.x).toBeCloseTo(Math.round(now.x), 0);
  expect(menu?.y).toBeCloseTo(Math.round(now.y + now.height), 0);
  await page.keyboard.press('Escape');
  await expect(symbolMenu(page)).toBeHidden();
  // A right-click on the title opens it at the pointer.
  await page.mouse.click(h.x + 60, h.y + 9, { button: 'right' });
  await expect(symbolMenu(page)).toBeVisible();
  expect((await symbolMenu(page).boundingBox())?.x).toBeCloseTo(Math.round(h.x + 60), 0);
  await page.keyboard.press('Escape');
  await expect(symbolMenu(page)).toBeHidden();
  // Its Add alert and its settings.
  await openSymbolMenu(page);
  await symbolMenu(page).getByRole('menuitem', { name: 'Settings…' }).click();
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
  await page.keyboard.press('Escape');
  await openSymbolMenu(page);
  await symbolMenu(page)
    .getByRole('menuitem', { name: /^Add alert on XRPUSDT/ })
    .click();
  await expect(page.getByRole('dialog', { name: /alert/i })).toBeVisible();
  await page.keyboard.press('Escape');
  // Hide takes the bars away, and Show, in the same place, brings them back.
  await openSymbolMenu(page);
  await symbolMenu(page).getByRole('menuitem', { name: 'Hide' }).click();
  await expect(page.locator('[data-series-hidden]')).toHaveCount(1);
  await openSymbolMenu(page);
  await symbolMenu(page).getByRole('menuitem', { name: 'Show' }).click();
  await expect(page.locator('[data-series-hidden]')).toHaveCount(0);
});

/** A row's middle, a little in from its left. */
async function middleOf(page: Page, key: string): Promise<Pt> {
  const box = await rowOf(page, key).boundingBox();
  if (!box) throw new Error(`no row ${key}`);
  return { x: box.x + 80, y: box.y + box.height / 2 };
}
