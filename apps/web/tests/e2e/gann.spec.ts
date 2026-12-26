import type { Locator, Page } from '@playwright/test';
import {
  type Bar,
  type Drawing,
  type DrawingStyle,
  type DrawingTool,
  GANN_ARCS,
  GANN_FANS,
  gannName,
  newDrawing,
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
 * TradingView's Gann tools, milestone D7e (docs/SPEC.md §4.49, §5.27): the Gann box, square fixed,
 * square and fan placed, following the pointer between the clicks; taken and dragged by their
 * points and corners; set in their dialogs and on their floating toolbars; and how they're
 * painted, by the pixel, beside what TradingView's own images show.
 */

const SYMBOL = 'BINANCE:XRPUSDT';

interface Pt {
  x: number;
  y: number;
}

interface TextShown {
  value: string;
  left: number;
  top: number;
  width: number;
  height: number;
}

type LineStep = { line: [Pt, Pt]; color: string; width: number; lineStyle: string };

type Step =
  | LineStep
  | { curve: [Pt, Pt][]; color: string; width: number; lineStyle: string }
  | { band: true; color: string }
  | { fill: Pt[]; color: string }
  | { text: TextShown; color: string };

interface Arc {
  /** Its place among the drawing's arcs. */
  level: number;
  centre: Pt;
  rx: number;
  ry: number;
  from: number;
  to: number;
  color: string;
}

interface Shape {
  id: string;
  pane: number;
  handles: Pt[];
  shownHandles: Pt[];
  arcs: Arc[];
  steps: Step[] | null;
}

interface GannDebug {
  drawings: Drawing[];
  selection: string[];
  settings: { tool: string | null };
  placing: { tool: string } | null;
  shapes: Shape[];
}

type DebugWindow = {
  __tradingNerd?: {
    chart: {
      debugDrawings(): GannDebug;
      selectDrawings(ids: string[]): void;
      setSeriesHidden(hidden: boolean): void;
    } | null;
  };
};

async function debugOf(page: Page): Promise<GannDebug> {
  const state = await page.evaluate(
    () => (window as unknown as DebugWindow).__tradingNerd?.chart?.debugDrawings() ?? null,
  );
  if (!state) throw new Error('The chart is not mounted');
  return state;
}

const drawingsOf = async (page: Page) => (await debugOf(page)).drawings;

/** A drawing's shape in chart px, with its lines, bands and texts in the order they're painted. */
async function shapeOf(page: Page, id: string) {
  const shape = (await debugOf(page)).shapes.find((s) => s.id === id && s.pane === 0);
  if (!shape) throw new Error(`${id} isn't shown`);
  const steps = shape.steps ?? [];
  return {
    ...shape,
    steps,
    lines: steps.flatMap((step) => ('line' in step ? [step] : [])),
    bands: steps.flatMap((step) => ('band' in step || 'fill' in step ? [step.color] : [])),
    texts: steps.flatMap((step) => ('text' in step ? [step.text] : [])),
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
  const x = async (index: number) => {
    const px = await chartCall<number | null>(page, 'barX', index);
    if (px === null) throw new Error(`Bar ${index} is not on the chart`);
    return px;
  };
  const y = async (value: number) => {
    const px = await chartCall<number | null>(page, 'priceToY', value);
    if (px === null) throw new Error(`${value} is not on the chart`);
    return px;
  };
  const at = async (across: number, up: number): Promise<Pt> => ({
    x: origin.x + (await x(bar(across))),
    y: origin.y + (await y(price(up))),
  });
  return { bar, price, x, y, at, origin };
}

type Spots = Awaited<ReturnType<typeof spots>>;
type Change = (style: DrawingStyle) => Partial<DrawingStyle>;

/** A drawing as the gateway would hold it, at bars and prices of the chart's history. */
async function stored(
  page: Page,
  { bar, price }: Spots,
  id: string,
  tool: DrawingTool,
  points: [number, number][],
  change: Change = () => ({}),
): Promise<Drawing> {
  const bars = await chartBars(page);
  const drawing = newDrawing(
    id,
    tool,
    points.map(([x, y]) => ({ time: (bars[bar(x)] as Bar).time, price: price(y) })),
  );
  return { ...drawing, style: { ...drawing.style, ...change(drawing.style) } };
}

/** The four, each where it has room, by the ids the tests take them by. */
const box = (page: Page, at: Spots, change?: Change) =>
  stored(
    page,
    at,
    'box',
    'gann-box',
    [
      [0.3, 0.3],
      [0.62, 0.7],
    ],
    change,
  );
const square = (page: Page, at: Spots, change?: Change) =>
  stored(
    page,
    at,
    'square',
    'gann-square',
    [
      [0.3, 0.2],
      [0.65, 0.8],
    ],
    change,
  );
const fixed = (page: Page, at: Spots, change?: Change) =>
  stored(
    page,
    at,
    'fixed',
    'gann-square-fixed',
    [
      [0.3, 0.15],
      [0.35, 0.22],
    ],
    change,
  );
const fan = (page: Page, at: Spots, change?: Change) =>
  stored(
    page,
    at,
    'fan',
    'gann-fan',
    [
      [0.3, 0.2],
      [0.5, 0.45],
    ],
    change,
  );

/** The chart with these drawings on the symbol, as the gateway would serve them. */
async function withDrawings(
  page: Page,
  market: { drawings: Map<string, Drawing[]> },
  make: (at: Spots) => Promise<Drawing[]>,
): Promise<Spots> {
  await openChart(page);
  market.drawings.set(SYMBOL, await make(await spots(page)));
  await page.reload();
  await openChart(page);
  await expect.poll(async () => (await drawingsOf(page)).length).toBeGreaterThan(0);
  return spots(page);
}

const savedOf = (market: { drawings: Map<string, Drawing[]> }, id: string) =>
  (market.drawings.get(SYMBOL) ?? []).find((drawing) => drawing.id === id);

const floatingOf = (page: Page) => page.getByRole('toolbar', { name: 'Drawing toolbar' });

/** Takes a tool from the Gann and Fibonacci tools' menu, whatever its button now holds. */
async function takeTool(page: Page, name: string): Promise<void> {
  const tab = page
    .getByRole('navigation', { name: 'Drawing tools' })
    .getByRole('button', { name: 'Gann and Fibonacci tools', exact: true, includeHidden: true });
  await tab.locator('..').hover();
  await tab.click();
  const menu = page.getByRole('menu', { name: 'Gann and Fibonacci tools' });
  await menu.getByRole('menuitemradio', { name, exact: true }).click();
}

async function moveTo(page: Page, point: Pt): Promise<void> {
  await page.mouse.move(point.x, point.y, { steps: 4 });
}

async function clickAt(page: Page, point: Pt): Promise<void> {
  await moveTo(page, point);
  await page.mouse.click(point.x, point.y);
}

/** Selects drawings as the chart's own selection does (the tests' shortcut past the mouse). */
async function select(page: Page, ids: string[]): Promise<void> {
  await page.evaluate(
    (chosen) => (window as unknown as DebugWindow).__tradingNerd?.chart?.selectDrawings(chosen),
    ids,
  );
}

/** A drawing's settings, opened from its floating toolbar. */
async function openSettings(page: Page, id: string, name: string): Promise<Locator> {
  await select(page, [id]);
  await floatingOf(page).getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog', { name, exact: true });
  await expect(dialog).toBeVisible();
  return dialog;
}

/** The style as the chart now has it. */
const styleOf = async (page: Page, id: string): Promise<DrawingStyle> => {
  const drawing = (await drawingsOf(page)).find((d) => d.id === id);
  if (!drawing) throw new Error(`${id} isn't on the chart`);
  return drawing.style;
};

/** The shape of the tool being placed. */
async function placingShape(page: Page): Promise<Shape | null> {
  const { placing, shapes, drawings } = await debugOf(page);
  if (!placing) return null;
  const known = new Set(drawings.map((drawing) => drawing.id));
  return shapes.find((shape) => shape.pane === 0 && !known.has(shape.id)) ?? null;
}

/** A drawing pressed and let go after moving, as a drag. */
async function drag(page: Page, from: Pt, to: Pt): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
}

const BOX_COEFFS = [0, 0.25, 0.382, 0.5, 0.618, 0.75, 1];
/** Each of a fan's rays: how much price for 1/1's, over the same bars. */
const FAN_NAMES = ['1/8', '1/4', '1/3', '1/2', '1/1', '2/1', '3/1', '4/1', '8/1'];
const FAN_COEFFS = [8, 4, 3, 2, 1, 1 / 2, 1 / 3, 1 / 4, 1 / 8];
const TOOLS = [
  ['Gann box', 'gann-box'],
  ['Gann square fixed', 'gann-square-fixed'],
  ['Gann square', 'gann-square'],
  ['Gann fan', 'gann-fan'],
] as const;

test('lists the four in a Gann section under the Fibonacci tools, and places each with two clicks', async ({
  page,
  market,
}) => {
  await openChart(page);
  const tab = page
    .getByRole('navigation', { name: 'Drawing tools' })
    .getByRole('button', { name: 'Gann and Fibonacci tools', exact: true, includeHidden: true });
  await tab.locator('..').hover();
  await tab.click();
  const menu = page.getByRole('menu', { name: 'Gann and Fibonacci tools' });
  const rows = await menu.getByRole('menuitemradio').allTextContents();
  expect(rows).toHaveLength(15);
  expect(rows.slice(-4)).toEqual(TOOLS.map(([name]) => name));
  await expect(menu.getByText('Gann', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  for (const [i, [name, tool]] of TOOLS.entries()) {
    const { at } = await spots(page);
    await takeTool(page, name);
    // The group's button becomes the tool, lit while it's in hand; its click puts it down.
    const button = page
      .getByRole('navigation', { name: 'Drawing tools' })
      .getByRole('button', { name, exact: true });
    await expect(button, name).toHaveAttribute('aria-pressed', 'true');
    await button.click();
    await expect(button, name).toHaveAttribute('aria-pressed', 'false');
    expect((await debugOf(page)).settings.tool, name).toBeNull();
    await button.click();
    await expect(button, name).toHaveAttribute('aria-pressed', 'true');
    await clickAt(page, await at(0.35, 0.3));
    // After one click the whole of it is drawn already, following the pointer.
    await moveTo(page, await at(0.4, 0.35));
    const count = async () => (await placingShape(page))?.steps?.length ?? 0;
    await expect.poll(count, name).toBeGreaterThan(20);
    const early = await placingShape(page);
    await clickAt(page, await at(0.45, 0.42));
    await expect.poll(async () => (await drawingsOf(page)).length, name).toBe(i + 1);
    const placed = (await drawingsOf(page)).at(-1);
    expect([placed?.tool, placed?.points.length]).toEqual([tool, 2]);
    const shape = await shapeOf(page, placed?.id ?? '');
    expect(early?.handles[1]).not.toEqual(shape.handles[1]);
    // Once placed it's selected, its points' rings on it: all four corners of a box.
    expect(shape.shownHandles, name).toHaveLength(tool === 'gann-box' ? 4 : 2);
    expect((await debugOf(page)).settings.tool, name).toBeNull();
    await expect.poll(() => savedOf(market, placed?.id ?? '')?.tool, name).toBe(tool);
    await page.keyboard.press('Escape');
  }
  const ids = (await drawingsOf(page)).map((drawing) => drawing.id);
  await page.reload();
  await openChart(page);
  await expect.poll(async () => (await drawingsOf(page)).map((drawing) => drawing.id)).toEqual(ids);
});

test('draws a box’s price levels at their prices, its time levels on whole bars', async ({
  page,
  market,
}) => {
  const { x, y, bar } = await withDrawings(page, market, async (at) => [await box(page, at)]);
  const [drawing] = await drawingsOf(page);
  const [first, second] = drawing?.points ?? [];
  if (!first || !second) throw new Error('No box');
  const shape = await shapeOf(page, 'box');
  const across = shape.lines.filter(({ line: [a, b] }) => a.y === b.y);
  const down = shape.lines.filter(({ line: [a, b] }) => a.x === b.x);
  const [from, to] = [bar(0.3), bar(0.62)];
  expect([across.length, down.length]).toEqual([7, 7]);
  for (const [i, coeff] of BOX_COEFFS.entries()) {
    const height = await y(first.price + (second.price - first.price) * coeff);
    expect(across[i]?.line[0].y, `price ${coeff}`).toBeCloseTo(height, 4);
    expect(down[i]?.line[0].x, `time ${coeff}`).toBeCloseTo(
      await x(Math.floor(from + (to - from) * coeff + 0.5)),
      4,
    );
  }
  // A level a side: left and right for the price's, over and under for the time's.
  expect(shape.texts.map((text) => text.value).slice(0, 4)).toEqual(['0', '0', '0.25', '0.25']);
  expect(shape.texts).toHaveLength(28);
});

test('drags any corner of a box, each of the other two moving one side of each point', async ({
  page,
  market,
}) => {
  const { origin } = await withDrawings(page, market, async (at) => [await box(page, at)]);
  const points = async () => (await drawingsOf(page))[0]?.points ?? [];
  const pull = async (corner: number) => {
    await select(page, ['box']);
    const handle = (await shapeOf(page, 'box')).handles[corner];
    if (!handle) throw new Error('No corner');
    const from = { x: origin.x + handle.x, y: origin.y + handle.y };
    await drag(page, from, { x: from.x + 40, y: from.y + 30 });
  };
  const [a0, b0] = await points();
  // Under the second point: its bar, and the first's price.
  await pull(2);
  const [a1, b1] = await points();
  expect([a1?.time, b1?.price]).toEqual([a0?.time, b0?.price]);
  expect(b1?.time).toBeGreaterThan(b0?.time ?? 0);
  expect(a1?.price).toBeLessThan(a0?.price ?? 0);
  // Over the first point: its bar, and the second's price.
  await pull(3);
  const [a2, b2] = await points();
  expect([a2?.price, b2?.time]).toEqual([a1?.price, b1?.time]);
  expect(a2?.time).toBeGreaterThan(a1?.time ?? 0);
  expect(b2?.price).toBeLessThan(b1?.price ?? 0);
  // One step each to undo.
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(points).toEqual([a1, b1]);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(points).toEqual([a0, b0]);
});

test('keeps a fixed square five units wide and high, a unit its two points apart', async ({
  page,
  market,
}) => {
  const { origin } = await withDrawings(page, market, async (at) => [await fixed(page, at)]);
  const measured = async () => {
    const { handles, lines, arcs } = await shapeOf(page, 'fixed');
    const [p1, p2] = handles as [Pt, Pt];
    const [across, down] = lines as [LineStep, LineStep];
    return {
      unit: Math.hypot(p2.x - p1.x, p2.y - p1.y),
      wide: Math.abs(across.line[1].x - across.line[0].x),
      high: Math.abs(down.line[1].y - down.line[0].y),
      corner: across.line[0],
      p1,
      arcs,
    };
  };
  const first = await measured();
  expect(first.wide).toBeCloseTo(5 * first.unit, 4);
  expect(first.high).toBeCloseTo(5 * first.unit, 4);
  expect(first.corner).toEqual(first.p1);
  // Its arcs round, by its units: 1x0, 1x1, 1.5x0…
  for (const { level, rx, ry } of first.arcs) {
    const [time, price] = GANN_ARCS[level] ?? [0, 0];
    expect(rx).toBeCloseTo(Math.hypot(time, price) * first.unit, 4);
    expect(ry).toBeCloseTo(rx, 4);
  }
  // Its second point dragged past its first: it opens to that side, a square still.
  await select(page, ['fixed']);
  const handle = (await shapeOf(page, 'fixed')).handles[1] as Pt;
  const from = { x: origin.x + handle.x, y: origin.y + handle.y };
  await drag(page, from, {
    x: origin.x + first.p1.x - 20,
    y: origin.y + first.p1.y - 45,
  });
  const second = await measured();
  expect(second.wide).toBeCloseTo(5 * second.unit, 4);
  expect(second.high).toBeCloseTo(5 * second.unit, 4);
  const { lines } = await shapeOf(page, 'fixed');
  expect(lines[0]?.line[1].x).toBeLessThan(first.p1.x);
});

test('writes a square’s price range, ratio and bars, and keeps the ratio with Shift', async ({
  page,
  market,
}) => {
  const { origin, bar } = await withDrawings(page, market, async (at) => [await square(page, at)]);
  const read = async () => {
    const [drawing] = await drawingsOf(page);
    const [a, b] = drawing?.points ?? [];
    if (!a || !b) throw new Error('No square');
    const bars = Math.round((b.time - a.time) / 86_400);
    const texts = (await shapeOf(page, 'square')).texts.map((text) => text.value);
    return { range: b.price - a.price, bars, ratio: Math.abs((b.price - a.price) / bars), texts };
  };
  const first = await read();
  expect(first.bars).toBe(bar(0.65) - bar(0.3));
  expect(first.texts).toEqual([first.range.toFixed(4), first.ratio.toFixed(7), String(first.bars)]);
  const pull = async (by: Pt) => {
    await select(page, ['square']);
    const handle = (await shapeOf(page, 'square')).handles[1] as Pt;
    const from = { x: origin.x + handle.x, y: origin.y + handle.y };
    await drag(page, from, { x: from.x + by.x, y: from.y + by.y });
  };
  // With Shift, wider and as much higher.
  await page.keyboard.down('Shift');
  await pull({ x: 60, y: 10 });
  await page.keyboard.up('Shift');
  const wider = await read();
  expect(wider.bars).toBeGreaterThan(first.bars);
  expect(wider.ratio).toBeCloseTo(first.ratio, 9);
  // Without, wherever the pointer goes.
  await pull({ x: -80, y: 20 });
  expect(Math.abs((await read()).ratio - first.ratio)).toBeGreaterThan(first.ratio / 50);
});

test('sends a fan’s nine rays out from its first point, 1/1’s through its second', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async (at) => [await fan(page, at)]);
  const { handles, lines, texts } = await shapeOf(page, 'fan');
  const { paneWidth } = await chartState(page);
  const [p1, p2] = handles as [Pt, Pt];
  const slope = (p2.y - p1.y) / (p2.x - p1.x);
  expect(lines).toHaveLength(9);
  for (const [i, { line }] of lines.entries()) {
    const [a, b] = line;
    expect(a.x, FAN_NAMES[i]).toBeCloseTo(p1.x, 6);
    expect(a.y, FAN_NAMES[i]).toBeCloseTo(p1.y, 6);
    const turned = (b.y - a.y) / (b.x - a.x) / slope;
    expect(turned, FAN_NAMES[i]).toBeCloseTo(FAN_COEFFS[i] ?? 0, 6);
    // On to the pane's edge.
    expect(b.y < 0 || b.x > paneWidth, FAN_NAMES[i]).toBe(true);
  }
  expect(texts.map((text) => text.value)).toEqual(FAN_NAMES);
});

/** A dialog's Style tab, row by row: its checkboxes, headings and labels in order. */
const rowsOf = (dialog: Locator) =>
  dialog
    .getByRole('tabpanel')
    .locator('input[type="checkbox"], h3, span')
    .evaluateAll((nodes) =>
      nodes.flatMap((node) => {
        if (node instanceof HTMLInputElement) {
          const name = node.getAttribute('aria-label') ?? node.closest('label')?.textContent;
          return [`${node.checked ? '☑' : '☐'} ${name?.trim()}`];
        }
        const text = node.textContent?.trim() ?? '';
        const named = ['Use one color', 'Price/bar ratio'].includes(text);
        return node.tagName === 'H3' || named ? [text] : [];
      }),
    );

test('shows each one’s dialog row by row as TradingView’s', async ({ page, market }) => {
  await withDrawings(page, market, async (at) => [
    await box(page, at),
    await fixed(page, at),
    await square(page, at),
    await fan(page, at),
  ]);
  const seven = (name: string) => Array.from({ length: 7 }, (_, i) => `☑ ${name} ${i + 1}`);
  const lines = [
    'Levels',
    ...Array.from({ length: 6 }, (_, i) => `☑ Level ${i}`),
    'Fans',
    ...GANN_FANS.map(gannName).map(
      (name) => `${['2x1', '1x1', '1x2'].includes(name) ? '☑' : '☐'} Fan ${name}`,
    ),
    'Arcs',
    ...GANN_ARCS.map((row) => `☑ Arc ${gannName(row)}`),
    'Use one color',
    '☑ Background',
    '☐ Reverse',
  ];
  const wanted = {
    box: {
      name: 'Gann box',
      rows: [
        'Price levels',
        ...seven('Price level'),
        '☑ Left labels',
        '☑ Right labels',
        '☑ Background',
        'Time levels',
        ...seven('Time level'),
        '☑ Top labels',
        '☑ Bottom labels',
        '☑ Background',
        'Use one color',
        '☐ Angles',
        '☐ Reverse',
      ],
    },
    fixed: { name: 'Gann square fixed', rows: lines },
    square: { name: 'Gann square', rows: [...lines, 'Price/bar ratio', '☑ Ranges and ratio'] },
    fan: {
      name: 'Gann fan',
      rows: [...FAN_NAMES.map((name) => `☑ ${name}`), 'Use one color', '☑ Background', '☑ Labels'],
    },
  };
  for (const [id, { name, rows }] of Object.entries(wanted)) {
    const dialog = await openSettings(page, id, name);
    expect(await dialog.getByRole('tab').allTextContents(), id).toEqual([
      'Style',
      'Coordinates',
      'Visibility',
    ]);
    expect(await rowsOf(dialog), id).toEqual(rows);
    // The squares' lines have no style to choose, a fan's and a box's lines' have (the Charting
    // Library docs; a box's on its floating toolbar).
    if (id !== 'box') {
      const line = id === 'fan' ? /^1\/8:/ : /^Level 0:/;
      await dialog.getByRole('button', { name: line }).click();
      await expect(page.getByRole('button', { name: '4px' })).toBeVisible();
      await expect(page.getByRole('button', { name: /dashed/i })).toHaveCount(id === 'fan' ? 1 : 0);
      await page.keyboard.press('Escape');
    }
    if (id === 'square') {
      // "8x1" with its x, as TradingView writes it: as wide as its three letters set one by one,
      // which the "8×1" Inter would make of it isn't.
      const widths = await dialog.getByText('8x1', { exact: true }).evaluate((label) => {
        const widthOf = (node: Node) => {
          const range = document.createRange();
          range.selectNodeContents(node);
          return range.getBoundingClientRect().width;
        };
        const text = [...label.childNodes].find((node) => node.textContent === '8x1');
        if (!text) throw new Error('No "8x1"');
        const apart = [...'8x1'].map((letter) => {
          const span = label.appendChild(document.createElement('span'));
          span.style.display = 'inline-block';
          span.textContent = letter;
          const width = widthOf(span);
          span.remove();
          return width;
        });
        return { together: widthOf(text), apart: apart.reduce((sum, width) => sum + width) };
      });
      expect(Math.abs(widths.together - widths.apart)).toBeLessThan(0.05);
    }
    await dialog.getByRole('tab', { name: 'Coordinates' }).click();
    const panel = dialog.getByRole('tabpanel');
    await expect(panel.getByText(/^#\d \(price, bar\)$/)).toHaveCount(2);
    await dialog.getByRole('button', { name: 'Cancel' }).click();
  }
});

test('sets a box’s levels, labels, backgrounds, Angles and Reverse in its dialog', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async (at) => [await box(page, at)]);
  const dialog = await openSettings(page, 'box', 'Gann box');
  const tick = (name: string) => dialog.getByRole('checkbox', { name, exact: true });
  const shape = () => shapeOf(page, 'box');
  expect((await shape()).bands).toHaveLength(12);
  // A price level off: its line, its two labels, and one band the fewer.
  await tick('Price level 4').uncheck();
  await expect.poll(async () => (await shape()).lines.length).toBe(13);
  expect((await shape()).bands).toHaveLength(11);
  expect((await shape()).texts).toHaveLength(26);
  // One side's labels off, then the rest.
  await tick('Left labels').uncheck();
  await expect.poll(async () => (await shape()).texts.length).toBe(20);
  for (const side of ['Right', 'Top', 'Bottom']) await tick(`${side} labels`).uncheck();
  await expect.poll(async () => (await shape()).texts.length).toBe(0);
  // Its two backgrounds, each its own.
  const [prices, times] = await tick('Background').all();
  await prices?.uncheck();
  await expect.poll(async () => (await shape()).bands.length).toBe(6);
  await times?.uncheck();
  await expect.poll(async () => (await shape()).bands.length).toBe(0);
  await expect(dialog.getByRole('slider', { name: 'Price background opacity' })).toBeVisible();
  await expect(dialog.getByRole('slider', { name: 'Time background opacity' })).toBeVisible();
  // Angles: from each corner to each level's end on the two sides away from it.
  await tick('Angles').check();
  await expect.poll(async () => (await shape()).lines.length).toBe(13 + 4 * 13);
  // In a color of their own.
  await dialog.getByRole('button', { name: /^Angles:/ }).click();
  await page.getByRole('button', { name: '#9C27B0', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect
    .poll(async () => (await shape()).lines.filter(({ color }) => color === '#9C27B0').length)
    .toBe(4 * 13);
  // Reversed, its levels counted from its second point.
  const quarter = async () => {
    const { lines, handles } = await shape();
    const [p1, p2] = handles as [Pt, Pt];
    const level = lines.find(({ color }) => color === '#FF9800');
    return ((level?.line[0].y ?? 0) - p1.y) / (p2.y - p1.y);
  };
  expect(await quarter()).toBeCloseTo(0.25, 6);
  await tick('Reverse').check();
  await expect.poll(async () => Math.round((await quarter()) * 1e4) / 1e4).toBe(0.75);
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await expect.poll(() => savedOf(market, 'box')?.style.gann.angles.on).toBe(true);
  // One step to undo, as for any dialog.
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await shape()).lines.length).toBe(14);
  expect((await styleOf(page, 'box')).fib.reverse).toBe(false);
});

test('sets a square’s lines, its ratio and its Ranges and ratio in its dialog', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async (at) => [
    await square(page, at),
    await stored(page, at, 'falling', 'gann-square', [
      [0.7, 0.6],
      [0.9, 0.2],
    ]),
  ]);
  const pointsOf = async (id: string) =>
    (await drawingsOf(page)).find((drawing) => drawing.id === id)?.points;
  const dialog = await openSettings(page, 'square', 'Gann square');
  const tick = (name: string) => dialog.getByRole('checkbox', { name, exact: true });
  const shape = () => shapeOf(page, 'square');
  // Two lines a level and one a fan: 12 and 3.
  expect([(await shape()).lines.length, (await shape()).arcs.length]).toEqual([15, 11]);
  await tick('Fan 8x1').check();
  await tick('Level 3').uncheck();
  await tick('Arc 1.5x0').uncheck();
  await expect
    .poll(async () => [(await shape()).lines.length, (await shape()).arcs.length])
    .toEqual([14, 10]);
  // One line's own thickness.
  await dialog.getByRole('button', { name: /^Fan 1x1:/ }).click();
  await page.getByRole('button', { name: '4px' }).click();
  await page.keyboard.press('Escape');
  await expect
    .poll(async () => (await shape()).lines.filter(({ width }) => width === 4).length)
    .toBe(1);
  // Its ratio: what its corner says; one typed moves its second point's price, not its bar.
  const field = dialog.getByRole('spinbutton', { name: 'Price/bar ratio' });
  const [, ratio] = (await shape()).texts;
  expect(Number(await field.inputValue())).toBe(Number(ratio?.value));
  const before = await pointsOf('square');
  await field.fill('0.0045');
  await expect.poll(async () => (await shape()).texts[1]?.value).toBe('0.0045000');
  const after = await pointsOf('square');
  expect([after?.[0], after?.[1]?.time]).toEqual([before?.[0], before?.[1]?.time]);
  expect(after?.[1]?.price).toBeGreaterThan(after?.[0]?.price ?? 0);
  // More digits than its corner writes stay as they're typed.
  await field.fill('0.00412345678');
  await expect.poll(async () => (await shape()).texts[1]?.value).toBe('0.0041235');
  await expect(field).toHaveValue('0.00412345678');
  // Its ranges and ratio larger, in bold, then off.
  const height = async () => (await shape()).texts[0]?.height;
  await dialog.getByRole('button', { name: /^Ranges and ratio.*size/i }).click();
  await page.getByRole('option', { name: '20', exact: true }).click();
  await expect.poll(height).toBe(20);
  await tick('Ranges and ratio').uncheck();
  await expect.poll(async () => (await shape()).texts.length).toBe(0);
  await tick('Reverse').check();
  await expect
    .poll(async () => {
      const { arcs, handles } = await shape();
      return arcs[0]?.centre.x === handles[1]?.x && arcs[0]?.centre.y === handles[1]?.y;
    })
    .toBe(true);
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await expect.poll(() => savedOf(market, 'square')?.style.gann.metrics.size).toBe(20);
  // One that falls still falls after its ratio is typed.
  const falling = await openSettings(page, 'falling', 'Gann square');
  await falling.getByRole('spinbutton', { name: 'Price/bar ratio' }).fill('0.0045');
  await expect.poll(async () => (await shapeOf(page, 'falling')).texts[1]?.value).toBe('0.0045000');
  const [start, end] = (await pointsOf('falling')) ?? [];
  expect(end?.price).toBeLessThan(start?.price ?? 0);
});

test('sets a fan’s lines, bands and labels in its dialog', async ({ page, market }) => {
  await withDrawings(page, market, async (at) => [await fan(page, at)]);
  const dialog = await openSettings(page, 'fan', 'Gann fan');
  const tick = (name: string) => dialog.getByRole('checkbox', { name, exact: true });
  const shape = () => shapeOf(page, 'fan');
  expect((await shape()).bands).toHaveLength(8);
  await tick('1/3').uncheck();
  await expect.poll(async () => (await shape()).lines.length).toBe(8);
  expect((await shape()).bands).toHaveLength(7);
  await dialog.getByRole('button', { name: /^1\/2:/ }).click();
  await page.getByRole('button', { name: /dashed/i }).click();
  await page.keyboard.press('Escape');
  await expect
    .poll(async () => (await shape()).lines.map(({ lineStyle }) => lineStyle))
    .toEqual(['solid', 'solid', 'dashed', 'solid', 'solid', 'solid', 'solid', 'solid']);
  await tick('Labels').uncheck();
  await expect.poll(async () => (await shape()).texts.length).toBe(0);
  await tick('Background').uncheck();
  await expect.poll(async () => (await shape()).bands.length).toBe(0);
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await expect.poll(() => savedOf(market, 'fan')?.style.fib.showLevels).toBe(false);
});

test('shows TradingView’s floating toolbar on each, one color and one thickness for all its lines, no alert', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async (at) => [
    await box(page, at, (style) => ({
      gann: { ...style.gann, angles: { ...style.gann.angles, on: true } },
    })),
    await fixed(page, at),
    await square(page, at, (style) => ({
      gann: { ...style.gann, metrics: { ...style.gann.metrics, on: false } },
    })),
    await fan(page, at),
  ]);
  const names = () =>
    floatingOf(page)
      .getByRole('button')
      .evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label')));
  const rest = ['Settings', 'Lock', 'Remove', 'More'];
  for (const id of ['box', 'fixed', 'square', 'fan']) {
    await select(page, [id]);
    const look = ['Templates', 'Line color', 'Line thickness'];
    const own = id === 'box' ? [...look, 'Line style'] : look;
    await expect.poll(names, id).toEqual([...own, ...rest]);
    await expect(floatingOf(page).getByRole('button', { name: 'Line thickness' })).toHaveText(
      '2px',
    );
    await floatingOf(page)
      .getByRole('button', { name: /^Line color/ })
      .click();
    await page.getByRole('button', { name: '#9C27B0', exact: true }).click();
    await page.keyboard.press('Escape');
    await floatingOf(page).getByRole('button', { name: 'Line thickness' }).click();
    await page.getByRole('button', { name: '3px' }).click();
    // Every line painted, its Angles, fans and arcs too, and every band and label with them.
    await expect
      .poll(async () => {
        const { steps } = await shapeOf(page, id);
        return [
          new Set(steps.map((step) => step.color)).size,
          ...new Set(steps.flatMap((step) => ('width' in step ? [step.width] : []))),
        ];
      }, id)
      .toEqual([1, 3]);
    expect((await shapeOf(page, id)).steps[0]?.color, id).toBe('#9C27B0');
    await floatingOf(page).getByRole('button', { name: 'More' }).click();
    await expect(page.getByRole('menuitem', { name: 'Hide', exact: true })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: /alert/i })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
  }
});

test('gives a tool’s next drawing its last look, and takes a template', async ({
  page,
  market,
}) => {
  const { at } = await withDrawings(page, market, async (spot) => [await square(page, spot)]);
  const place = async (name: string, from: Pt, to: Pt, count: number) => {
    await page.keyboard.press('Escape');
    await takeTool(page, name);
    await clickAt(page, from);
    await clickAt(page, to);
    await expect.poll(async () => (await drawingsOf(page)).length).toBe(count);
    return (await drawingsOf(page)).at(-1)?.id ?? '';
  };
  const dialog = await openSettings(page, 'square', 'Gann square');
  await dialog.getByRole('checkbox', { name: 'Fan 8x1', exact: true }).check();
  await dialog.getByRole('checkbox', { name: 'Arc 5x1', exact: true }).uncheck();
  await dialog.getByRole('button', { name: 'Ok' }).click();
  const next = await place('Gann square', await at(0.1, 0.1), await at(0.2, 0.3), 2);
  const look = async () => {
    const { gann } = await styleOf(page, next);
    return [gann.fans[0]?.visible, gann.arcs.at(-1)?.visible];
  };
  expect(await look()).toEqual([true, false]);
  await floatingOf(page).getByRole('button', { name: 'Templates' }).click();
  await page.getByRole('menuitem', { name: 'Save drawing template as…' }).click();
  const naming = page.getByRole('dialog', { name: 'Save drawing template as' });
  await naming.getByRole('textbox').fill('Steep');
  await naming.getByRole('button', { name: 'Save' }).click();
  await expect(naming).toHaveCount(0);
  await floatingOf(page).getByRole('button', { name: 'Templates' }).click();
  await page.getByRole('menuitem', { name: /default/i }).click();
  await expect.poll(look).toEqual([false, true]);
  await floatingOf(page).getByRole('button', { name: 'Templates' }).click();
  await page.getByRole('menuitem', { name: 'Steep', exact: true }).click();
  await expect.poll(look).toEqual([true, false]);
});

test('removes one line with ⌘ and the wheel’s click: a level, a fan, an arc', async ({
  page,
  market,
}) => {
  const { origin } = await withDrawings(page, market, async (at) => [
    await square(page, at, (style) => ({ fill: { ...style.fill, on: false } })),
  ]);
  const shown = async () => {
    const { levels, gann } = await styleOf(page, 'square');
    const count = (lines: readonly { visible: boolean }[]) =>
      lines.filter((line) => line.visible).length;
    return [count(levels), count(gann.fans), count(gann.arcs)];
  };
  const { arcs, handles } = await shapeOf(page, 'square');
  const [p1, p2] = handles as [Pt, Pt];
  const unit = { x: (p2.x - p1.x) / 5, y: (p2.y - p1.y) / 5 };
  const at = (time: number, price: number): Pt => ({
    x: origin.x + p1.x + unit.x * time,
    y: origin.y + p1.y + unit.y * price,
  });
  const wheel = async (point: Pt) => {
    await page.keyboard.down('ControlOrMeta');
    await page.mouse.move(point.x, point.y);
    await page.mouse.click(point.x, point.y, { button: 'middle' });
    await page.keyboard.up('ControlOrMeta');
  };
  expect(await shown()).toEqual([6, 3, 11]);
  await wheel(at(4.7, 3));
  await expect.poll(shown).toEqual([5, 3, 11]);
  await wheel(at(4.6, 4.6));
  await expect.poll(shown).toEqual([5, 2, 11]);
  const outer = arcs.at(-1);
  if (!outer) throw new Error('No arc');
  const turn = -0.3 * Math.PI;
  await wheel({
    x: origin.x + outer.centre.x + outer.rx * Math.cos(turn),
    y: origin.y + outer.centre.y + outer.ry * Math.sin(turn),
  });
  await expect.poll(shown).toEqual([5, 2, 10]);
  for (let i = 0; i < 3; i++) await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(shown).toEqual([6, 3, 11]);
});

test('takes a click on a box’s and a square’s background, none between a fan’s rays', async ({
  page,
  market,
}) => {
  const { origin } = await withDrawings(page, market, async (at) => [
    await stored(page, at, 'box', 'gann-box', [
      [0.05, 0.55],
      [0.3, 0.9],
    ]),
    await stored(page, at, 'square', 'gann-square', [
      [0.4, 0.55],
      [0.65, 0.9],
    ]),
    await stored(page, at, 'fan', 'gann-fan', [
      [0.05, 0.05],
      [0.3, 0.12],
    ]),
  ]);
  const chosen = async () => (await debugOf(page)).selection;
  const within = async (id: string, time: number, price: number): Promise<Pt> => {
    const [p1, p2] = (await shapeOf(page, id)).handles as [Pt, Pt];
    return {
      x: origin.x + p1.x + (p2.x - p1.x) * time,
      y: origin.y + p1.y + (p2.y - p1.y) * price,
    };
  };
  await clickAt(page, await within('box', 0.12, 0.12));
  await expect.poll(chosen).toEqual(['box']);
  await page.keyboard.press('Escape');
  await clickAt(page, await within('square', 0.35, 0.05));
  await expect.poll(chosen).toEqual(['square']);
  await page.keyboard.press('Escape');
  // Between 1/1's and 2/1's rays.
  await clickAt(page, await within('fan', 1.4, 1.05));
  await settle(page);
  expect(await chosen()).toEqual([]);
  await clickAt(page, await within('fan', 1.4, 1.4));
  await expect.poll(chosen).toEqual(['fan']);
});

test('copies, hides and locks one as any drawing', async ({ page, market }) => {
  const { at, origin } = await withDrawings(page, market, async (spot) => [await fan(page, spot)]);
  await select(page, ['fan']);
  await page.keyboard.press('ControlOrMeta+c');
  const rest = await at(0.7, 0.2);
  await page.mouse.move(rest.x, rest.y);
  await page.keyboard.press('ControlOrMeta+v');
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(2);
  const copy = (await drawingsOf(page))[1];
  expect([copy?.tool, copy?.points.length]).toEqual(['gann-fan', 2]);
  expect(copy?.style).toEqual(await styleOf(page, 'fan'));
  await page.keyboard.press('Delete');
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
  const drawn = async () => (await debugOf(page)).shapes.map((shape) => shape.id);
  await select(page, ['fan']);
  await floatingOf(page).getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Hide', exact: true }).click();
  await expect.poll(drawn).toEqual([]);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(drawn).toEqual(['fan']);
  await select(page, ['fan']);
  await floatingOf(page).getByRole('button', { name: 'Lock' }).click();
  await expect.poll(() => savedOf(market, 'fan')?.locked).toBe(true);
  // Locked, a drag of a ray leaves it where it is.
  const points = (await drawingsOf(page))[0]?.points;
  const [p1, p2] = (await shapeOf(page, 'fan')).handles as [Pt, Pt];
  const from = { x: origin.x + (p1.x + p2.x) / 2, y: origin.y + (p1.y + p2.y) / 2 };
  await drag(page, from, { x: from.x + 40, y: from.y + 20 });
  expect((await drawingsOf(page))[0]?.points).toEqual(points);
});

/**
 * The pane's pixels as [r, g, b], by device px from the pane's top left, the candles hidden: they
 * stand in front of every drawing (docs/SPEC.md §4.46), and these are the drawing's own.
 */
async function pixelsOf(page: Page) {
  await page.evaluate(() => {
    const chart = (window as unknown as DebugWindow).__tradingNerd?.chart;
    if (!chart) throw new Error('The chart is not mounted');
    chart.setSeriesHidden(true);
  });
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

const near = (a: readonly number[], b: readonly number[], off = 3) =>
  a.every((value, i) => Math.abs(value - (b[i] ?? 0)) <= off);
const rgb = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
/** A color laid over the chart's background (#0F0F0F) at `share`. */
const over = (hex: string, share: number, under: readonly number[] = [15, 15, 15]) =>
  rgb(hex).map((c, i) => Math.round(c * share + (under[i] ?? 0) * (1 - share)));

/** The share of `spots` that pass: a few cross a line, a label or the grid. */
const shareOf = <T>(spots: readonly T[], is: (spot: T) => boolean) =>
  spots.filter(is).length / spots.length;

/** Evenly spaced from `from` to `to`, its ends left out. */
const between = (from: number, to: number, count = 24) =>
  Array.from({ length: count }, (_, i) => from + ((to - from) * (i + 1)) / (count + 1));

test('paints a box’s time bands over its price bands and lines, as TradingView’s image does', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async (at) => [await box(page, at)]);
  const { lines } = await shapeOf(page, 'box');
  const across = lines.filter(({ line: [a, b] }) => a.y === b.y);
  const down = lines.filter(({ line: [a, b] }) => a.x === b.x);
  const { at, scale } = await pixelsOf(page);
  const pixel = (x: number, y: number) => at(Math.floor(x * scale), Math.floor(y * scale));
  const wrong: string[] = [];
  for (const [i, price] of across.slice(1).entries()) {
    for (const [k, time] of down.slice(1).entries()) {
      const [foot, top] = [across[i]?.line[0].y ?? 0, price.line[0].y];
      const [left, right] = [down[k]?.line[0].x ?? 0, time.line[0].x];
      const name = `${BOX_COEFFS[i + 1]} by ${BOX_COEFFS[k + 1]}`;
      // Each cell: a fifth of its price band's color, then a fifth of its time band's over it.
      const want = over(time.color, 0.2, over(price.color, 0.2));
      const y = (foot + top) / 2;
      const cell = shareOf(between(left + 2, right - 2), (x) => near(pixel(x, y), want));
      if (cell < 0.8) wrong.push(`${name}: ${cell} of its cell`);
      // Its price line under the time band, both halves; the half further from the first point
      // under the next price band too; the last level's outside the box, under neither.
      const next = across[i + 2];
      const own = rgb(price.color);
      const tinted = (under: readonly number[]) => over(time.color, 0.2, under);
      const halves = [
        [0.5, tinted(own)],
        [-0.5, next ? tinted(over(next.color, 0.2, own)) : own],
      ] as const;
      for (const [out, under] of halves) {
        const line = shareOf(between(left + 2, right - 2), (x) =>
          near(pixel(x, top + out), under, 6),
        );
        if (line < 0.8) wrong.push(`${name}: ${line} of its price line, ${out} px off its middle`);
      }
    }
  }
  expect(wrong).toEqual([]);
});

test('paints a square’s arcs’ bands over its lines, each arc’s outer half under the next', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async (at) => [await fixed(page, at)]);
  const { arcs, lines } = await shapeOf(page, 'fixed');
  const { at, scale } = await pixelsOf(page);
  const pixel = (p: Pt) => at(Math.floor(p.x * scale), Math.floor(p.y * scale));
  const on = ({ centre, rx, ry }: Arc, turn: number, out = 0): Pt => ({
    x: centre.x + (rx + out) * Math.cos(turn),
    y: centre.y + (ry + out) * Math.sin(turn),
  });
  const wrong: string[] = [];
  expect(arcs).toHaveLength(11);
  const names = GANN_ARCS.map(gannName);
  for (const [i, arc] of arcs.entries()) {
    const name = names[arc.level];
    const turns = between(arc.from, arc.to, 90);
    const next = arcs[i + 1];
    const outer = next ? over(next.color, 0.2, rgb(arc.color)) : rgb(arc.color);
    const inside = shareOf(turns, (turn) => near(pixel(on(arc, turn, -0.5)), rgb(arc.color), 6));
    const outside = shareOf(turns, (turn) => near(pixel(on(arc, turn, 0.5)), outer, 6));
    if (inside < 0.8) wrong.push(`${name}: ${inside} of its inner half in its color`);
    if (outside < 0.8) wrong.push(`${name}: ${outside} of its outer half under the next band`);
    const before = arcs[i - 1];
    const gap = arc.rx - (before?.rx ?? 0);
    if (gap < 8) continue;
    const band = shareOf(turns, (turn) =>
      near(pixel(on(arc, turn, -gap / 2)), over(arc.color, 0.2)),
    );
    if (band < 0.7) wrong.push(`${name}: ${band} of its band a fifth of its color`);
  }
  // Level 1's line up: orange still under the first arc's orange, tinted by 5x0's blue near its end.
  const [, , , first] = lines;
  const top = lines[0] as LineStep;
  const last = arcs.at(-2);
  const fourth = arcs.at(-4);
  if (!first || !last || !fourth) throw new Error('No lines');
  const x = first.line[0].x;
  const reach = (arc: Arc) => arc.centre.y - Math.sqrt(arc.ry ** 2 - (x - arc.centre.x) ** 2);
  const blue = over(last.color, 0.2, rgb(first.color));
  const share = shareOf(between(reach(last) + 4, reach(arcs.at(-3) ?? last) - 4), (y) =>
    near(pixel({ x, y }), blue, 6),
  );
  if (share < 0.8) wrong.push(`${share} of level 1’s line under the 5x0 band`);
  // Past its last arc, the corner is bare.
  const far = top.line[1].x - 6;
  const bare = shareOf(between(0.02, 0.18), (part) => {
    const high = arcs[0] ? arcs[0].centre.y - 5 * arcs[0].ry * (1 - part) : 0;
    return near(pixel({ x: far, y: high }), [15, 15, 15]);
  });
  if (bare < 0.8) wrong.push(`${bare} of its far corner bare`);
  expect(wrong).toEqual([]);
});

test('paints a fan’s bands between its rays alone, in the colors TradingView’s image has', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async (at) => [
    await fan(page, at, (style) => ({ fib: { ...style.fib, showLevels: false } })),
  ]);
  const { handles, lines } = await shapeOf(page, 'fan');
  const { at, scale } = await pixelsOf(page);
  const { paneWidth } = await chartState(page);
  const pixel = (p: Pt) => at(Math.floor(p.x * scale), Math.floor(p.y * scale));
  const [p1, p2] = handles as [Pt, Pt];
  const angle = (i: number) => {
    const { line } = lines[i] as LineStep;
    return Math.atan2(line[1].y - line[0].y, line[1].x - line[0].x);
  };
  const wrong: string[] = [];
  const reach = Math.min(
    p1.y - 4,
    paneWidth - p1.x - 4,
    Math.hypot(p2.x - p1.x, p2.y - p1.y) * 1.5,
  );
  const spotsAt = (turn: number) =>
    between(reach * 0.7, reach, 60).map((out) => ({
      x: p1.x + out * Math.cos(turn),
      y: p1.y + out * Math.sin(turn),
    }));
  for (let i = 1; i < 9; i++) {
    // Down to 1/1's in the steeper ray's color, 1/2 to 1/1 in 1/1's, from there in the flatter's.
    const color = (lines[i < 4 ? i - 1 : i] as LineStep).color;
    const middle = (angle(i - 1) + angle(i)) / 2;
    const share = shareOf(spotsAt(middle), (spot) => near(pixel(spot), over(color, 0.2)));
    if (share < 0.7) wrong.push(`${FAN_NAMES[i - 1]} to ${FAN_NAMES[i]}: ${share} in ${color}`);
  }
  for (const [name, turn] of [
    ['1/8', angle(0) - 0.04],
    ['8/1', angle(8) + 0.04],
  ] as const) {
    const bare = shareOf(spotsAt(turn), (spot) => near(pixel(spot), [15, 15, 15]));
    if (bare < 0.8) wrong.push(`past ${name}: ${bare} of it bare`);
  }
  expect(wrong).toEqual([]);
});

/** Where the ink is in a part of the pane, CSS px: the pixels at least this bright. */
function inkOf(
  { at, scale }: Awaited<ReturnType<typeof pixelsOf>>,
  area: { left: number; right: number; top: number; bottom: number },
) {
  const ink = { left: Number.POSITIVE_INFINITY, right: 0, top: Number.POSITIVE_INFINITY, foot: 0 };
  for (let y = Math.floor(area.top * scale); y < area.bottom * scale; y++) {
    for (let x = Math.floor(area.left * scale); x < area.right * scale; x++) {
      if (Math.max(...at(x, y)) < 75) continue;
      ink.left = Math.min(ink.left, x / scale);
      ink.right = Math.max(ink.right, (x + 1) / scale);
      ink.top = Math.min(ink.top, y / scale);
      ink.foot = Math.max(ink.foot, (y + 1) / scale);
    }
  }
  return ink;
}

test('writes each one’s labels where TradingView’s images have them', async ({ page, market }) => {
  const half = (style: DrawingStyle) => (level: DrawingStyle['levels'][number]) => ({
    ...level,
    visible: level.coeff === (style.levels.length === 9 ? 8 : 0.5),
  });
  await withDrawings(page, market, async (at) => [
    // The box's 0.5 alone each way, no background: four labels round two lines.
    await stored(
      page,
      at,
      'box',
      'gann-box',
      [
        [0.08, 0.55],
        [0.28, 0.85],
      ],
      (style) => ({
        fill: { ...style.fill, on: false },
        levels: style.levels.map(half(style)),
        timeLevels: style.timeLevels.map(half(style)),
        gann: { ...style.gann, timeFill: { ...style.gann.timeFill, on: false } },
      }),
    ),
    await stored(page, at, 'square', 'gann-square', [
      [0.38, 0.55],
      [0.6, 0.85],
    ]),
    // The fan's 1/8 alone, the steepest, so its line leaves its label's place at once.
    await stored(
      page,
      at,
      'fan',
      'gann-fan',
      [
        [0.7, 0.1],
        [0.84, 0.4],
      ],
      (style) => ({ levels: style.levels.map(half(style)) }),
    ),
  ]);
  const pixels = await pixelsOf(page);
  const about = (value: number, want: number, off = 0.6) =>
    Math.abs(value - want) <= off ? [] : [value];
  const wrong: Record<string, number[]> = {};

  const [b1, b2] = (await shapeOf(page, 'box')).handles as [Pt, Pt];
  const { lines } = await shapeOf(page, 'box');
  const middle = { x: lines[1]?.line[0].x ?? 0, y: lines[0]?.line[0].y ?? 0 };
  const beside = { top: middle.y - 12, bottom: middle.y + 12 };
  const over_ = { left: middle.x - 20, right: middle.x + 20 };
  const left = inkOf(pixels, { left: b1.x - 40, right: b1.x - 3, ...beside });
  const right = inkOf(pixels, { left: b2.x + 3, right: b2.x + 40, ...beside });
  const top = inkOf(pixels, { ...over_, top: b2.y - 30, bottom: b2.y - 3 });
  const foot = inkOf(pixels, { ...over_, top: b1.y + 3, bottom: b1.y + 30 });
  // Measured on its image of 2025: 9.8 px beside, 7.4 over, 10.35 under, 0.4 under its line's
  // middle.
  wrong.left = about(b1.x - left.right, 9.8);
  wrong.right = about(right.left - b2.x, 9.8);
  wrong.top = about(b2.y - top.foot, 7.4);
  wrong.foot = about(foot.top - b1.y, 10.35);
  wrong.middle = about((left.top + left.foot) / 2 - middle.y, 0.4);
  wrong.centred = about((top.left + top.right) / 2 - middle.x, 0);

  const [s1, s2] = (await shapeOf(page, 'square')).handles as [Pt, Pt];
  const range = inkOf(pixels, {
    left: s1.x - 90,
    right: s1.x - 3,
    top: s2.y - 40,
    bottom: s2.y - 3,
  });
  const ratio = inkOf(pixels, {
    left: s2.x + 3,
    right: s2.x + 90,
    top: s2.y - 40,
    bottom: s2.y - 3,
  });
  const bars = inkOf(pixels, {
    left: s2.x + 3,
    right: s2.x + 60,
    top: s1.y + 3,
    bottom: s1.y + 40,
  });
  // 15 px beside its corners, 13.4 over and 16.2 under.
  wrong.range = [...about(s1.x - range.right, 15), ...about(s2.y - range.foot, 13.4)];
  wrong.ratio = [...about(ratio.left - s2.x, 15), ...about(s2.y - ratio.foot, 13.4)];
  wrong.bars = [...about(bars.left - s2.x, 15), ...about(bars.top - s1.y, 16.2)];

  const [f1, f2] = (await shapeOf(page, 'fan')).handles as [Pt, Pt];
  const at = { x: f1.x + (f2.x - f1.x) / 8, y: f2.y };
  const label = { left: at.x + 3, right: at.x + 40, top: at.y - 8, bottom: at.y + 14 };
  // Its digits 5.1 to 5.5 px right of where its ray crosses the height, their foot 4.8 under it:
  // read off its 8, as its slash goes lower.
  const eighth = inkOf(pixels, label);
  const eight = inkOf(pixels, { ...label, left: at.x + 14 });
  wrong.eighth = [...about(eighth.left - at.x, 5.3), ...about(eight.foot - at.y, 4.8)];
  expect(wrong).toEqual(Object.fromEntries(Object.keys(wrong).map((key) => [key, []])));
});

test('dragging a box among sixty of the four keeps every task short', {
  tag: '@speed',
}, async ({ page, market }) => {
  await withDrawings(page, market, async (at) => {
    const many: Drawing[] = [];
    for (let i = 0; i < 60; i++) {
      const [x, y] = [0.05 + (i % 10) * 0.07, 0.1 + Math.floor(i / 10) * 0.1];
      const tool = TOOLS[i % 4]?.[1] ?? 'gann-box';
      // A fixed square's points a fifth as far apart: it's five units of them wide.
      const part = tool === 'gann-square-fixed' ? 5 : 1;
      many.push(
        await stored(page, at, `d${i}`, tool, [
          [x, y],
          [x + 0.12 / part, y + 0.16 / part],
        ]),
      );
    }
    many.push(
      await stored(page, at, 'top', 'gann-box', [
        [0.4, 0.4],
        [0.5, 0.6],
      ]),
    );
    return many;
  });
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(61);
  await page.evaluate(() => {
    const tasks: number[] = [];
    (window as unknown as { tasks: number[] }).tasks = tasks;
    new PerformanceObserver((entries) => {
      for (const entry of entries.getEntries()) tasks.push(entry.duration);
    }).observe({ type: 'longtask' });
  });
  await select(page, ['top']);
  const origin = await paneOrigin(page);
  const before = (await drawingsOf(page)).at(-1)?.points[1]?.price;
  const handle = (await shapeOf(page, 'top')).handles[1];
  if (!handle) throw new Error('No handle');
  const from = { x: origin.x + handle.x, y: origin.y + handle.y };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 40; i++) await page.mouse.move(from.x + i, from.y + i);
  await page.mouse.up();
  await expect.poll(async () => (await drawingsOf(page)).at(-1)?.points[1]?.price).not.toBe(before);
  await settle(page);
  const tasks = await page.evaluate(() => (window as unknown as { tasks: number[] }).tasks);
  test.info().annotations.push({ type: 'long tasks', description: tasks.join(', ') || 'none' });
  // A long task is over 50 ms; none comes near what would make the drag stutter.
  expect(Math.max(0, ...tasks), `long tasks: ${tasks.join(', ')}`).toBeLessThan(100);
});
