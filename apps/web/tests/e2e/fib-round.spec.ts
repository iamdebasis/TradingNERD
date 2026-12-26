import type { Locator, Page } from '@playwright/test';
import {
  type Bar,
  type Drawing,
  type DrawingStyle,
  type DrawingTool,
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
 * The round Fib tools, milestone D7d (docs/SPEC.md §4.48, §5.27): the Fib circles, spiral, speed
 * resistance arcs and wedge placed, following the pointer between the clicks; taken by their
 * rings and never by a band; set in their dialogs and on their floating toolbars; and how they're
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

type Step =
  | { line: [Pt, Pt]; color: string; width: number; lineStyle: string }
  | { curve: [Pt, Pt][]; color: string; width: number; lineStyle: string }
  | { band: true; color: string }
  | { text: TextShown; color: string };

interface Arc {
  /** Its level's place among the drawing's levels. */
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
  lines: [Pt, Pt][];
  arcs: Arc[];
  steps: Step[] | null;
}

interface RoundDebug {
  drawings: Drawing[];
  selection: string[];
  settings: { tool: string | null };
  placing: { tool: string } | null;
  shapes: Shape[];
}

type DebugWindow = {
  __tradingNerd?: {
    chart: {
      debugDrawings(): RoundDebug;
      selectDrawings(ids: string[]): void;
      setSeriesHidden(hidden: boolean): void;
    } | null;
  };
};

async function debugOf(page: Page): Promise<RoundDebug> {
  const state = await page.evaluate(
    () => (window as unknown as DebugWindow).__tradingNerd?.chart?.debugDrawings() ?? null,
  );
  if (!state) throw new Error('The chart is not mounted');
  return state;
}

const drawingsOf = async (page: Page) => (await debugOf(page)).drawings;

/** A drawing's shape in chart px, with its rings, bands and texts in the order they're painted. */
async function shapeOf(page: Page, id: string) {
  const shape = (await debugOf(page)).shapes.find((s) => s.id === id && s.pane === 0);
  if (!shape) throw new Error(`${id} isn't shown`);
  const steps = shape.steps ?? [];
  return {
    ...shape,
    steps,
    curves: steps.flatMap((step) => ('curve' in step ? [step] : [])),
    bands: steps.flatMap((step) => ('band' in step ? [step] : [])),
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
const circles = (page: Page, at: Spots, change?: Change) =>
  stored(
    page,
    at,
    'circles',
    'fib-circles',
    [
      [0.45, 0.42],
      [0.52, 0.56],
    ],
    change,
  );
const arcs = (page: Page, at: Spots, change?: Change) =>
  stored(
    page,
    at,
    'arcs',
    'fib-speed-resistance-arcs',
    [
      [0.5, 0.2],
      [0.55, 0.32],
    ],
    change,
  );
const spiral = (page: Page, at: Spots, change?: Change) =>
  stored(
    page,
    at,
    'spiral',
    'fib-spiral',
    [
      [0.5, 0.5],
      [0.53, 0.44],
    ],
    change,
  );
/** A wedge, its third point as far from its first as its second is, straight up. */
async function wedge(page: Page, at: Spots, change?: Change): Promise<Drawing> {
  const [from, along] = [0.35, 0.65];
  const reach = (await at.x(at.bar(along))) - (await at.x(at.bar(from)));
  const foot = await at.y(at.price(0.15));
  const top = await chartCall<number | null>(page, 'yToPrice', foot - reach);
  if (top === null) throw new Error('No room for the wedge');
  const drawing = await stored(
    page,
    at,
    'wedge',
    'fib-wedge',
    [
      [from, 0.15],
      [along, 0.15],
      [from, 0.15],
    ],
    change,
  );
  const points = drawing.points.map((point, i) => (i === 2 ? { ...point, price: top } : point));
  return { ...drawing, points };
}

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

/** A point on an arc, on the pane: `turn` radians clockwise from its right. */
const onArc = ({ centre, rx, ry }: Arc, turn: number, out = 0): Pt => ({
  x: centre.x + (rx + out) * Math.cos(turn),
  y: centre.y + (ry + out) * Math.sin(turn),
});

const RING_COEFFS = [0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618, 2.618, 3.618, 4.236, 4.618];
const WEDGE_COEFFS = [0.236, 0.382, 0.5, 0.618, 0.786, 1];

test('places the circles with two clicks, an ellipse between them for level 1, the rest round it', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { at } = await spots(page);
  await takeTool(page, 'Fib circles');
  await clickAt(page, await at(0.4, 0.4));
  await moveTo(page, await at(0.44, 0.5));
  // After one click its rings are drawn already, following the pointer.
  await expect.poll(async () => (await placingShape(page))?.arcs.length).toBe(11);
  const early = await placingShape(page);
  await clickAt(page, await at(0.5, 0.6));
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
  const [drawing] = await drawingsOf(page);
  if (!drawing) throw new Error('Not placed');
  expect(drawing.tool).toBe('fib-circles');
  const shape = await shapeOf(page, drawing.id);
  const [p1, p2] = shape.handles as [Pt, Pt];
  expect(shape.handles).toHaveLength(2);
  expect(drawing.style.levels.map((level) => level.coeff)).toEqual(RING_COEFFS);
  for (const [i, arc] of shape.arcs.entries()) {
    const coeff = RING_COEFFS[i] ?? 0;
    expect(arc.centre.x).toBeCloseTo((p1.x + p2.x) / 2, 6);
    expect(arc.centre.y).toBeCloseTo((p1.y + p2.y) / 2, 6);
    // Level 1's as wide and as high as the box its two points make.
    expect(arc.rx, `level ${coeff}`).toBeCloseTo((coeff * Math.abs(p2.x - p1.x)) / 2, 6);
    expect(arc.ry, `level ${coeff}`).toBeCloseTo((coeff * Math.abs(p2.y - p1.y)) / 2, 6);
    expect(arc.to - arc.from).toBeCloseTo(2 * Math.PI, 6);
  }
  expect(early?.arcs[5]?.rx).not.toBe(shape.arcs[5]?.rx);
  // Its trend line over everything, in TradingView's dashes; its labels plain numbers.
  expect(shape.steps.at(-1)).toMatchObject({ color: '#808080', width: 2, lineStyle: 'dashed' });
  expect(shape.steps.at(-1)).toHaveProperty('line', [p1, p2]);
  expect(shape.texts.map((text) => text.value).slice(0, 6)).toEqual(
    RING_COEFFS.slice(0, 6).map(String),
  );
  await expect.poll(() => savedOf(market, drawing.id)?.tool).toBe('fib-circles');
  expect((await debugOf(page)).settings.tool).toBeNull();
  await page.reload();
  await openChart(page);
  await expect.poll(async () => (await drawingsOf(page))[0]?.id).toBe(drawing.id);
});

test('makes the circles perfectly round with Shift held', async ({ page }) => {
  await openChart(page);
  const { at } = await spots(page);
  await takeTool(page, 'Fib circles');
  await clickAt(page, await at(0.4, 0.4));
  await page.keyboard.down('Shift');
  await moveTo(page, await at(0.5, 0.45));
  await expect
    .poll(async () => {
      const [ring] = (await placingShape(page))?.arcs ?? [];
      return ring && ring.rx > 5 && Math.abs(ring.rx - ring.ry) < 1e-6;
    })
    .toBe(true);
  await clickAt(page, await at(0.5, 0.45));
  await page.keyboard.up('Shift');
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
  const id = (await drawingsOf(page))[0]?.id ?? '';
  const one = async () => (await shapeOf(page, id)).arcs[5];
  const round = await one();
  expect(round?.rx).toBeCloseTo(round?.ry ?? 0, 6);
  // Its second point dragged alone, an ellipse; with Shift, round again.
  const { origin } = await spots(page);
  const handle = async () => {
    const [, second] = (await shapeOf(page, id)).handles;
    return { x: origin.x + (second?.x ?? 0), y: origin.y + (second?.y ?? 0) };
  };
  const from = await handle();
  await drag(page, from, { x: from.x + 60, y: from.y });
  const flat = await one();
  expect((flat?.rx ?? 0) - (flat?.ry ?? 0)).toBeGreaterThan(20);
  const again = await handle();
  await page.keyboard.down('Shift');
  await drag(page, again, { x: again.x + 10, y: again.y });
  await page.keyboard.up('Shift');
  const back = await one();
  expect(back?.rx).toBeCloseTo(back?.ry ?? 0, 6);
});

test('places the arcs over their first point, towards the second, level 1 through it', async ({
  page,
}) => {
  await openChart(page);
  const { at } = await spots(page);
  for (const [i, up] of [0.6, 0.3].entries()) {
    await takeTool(page, 'Fib speed resistance arcs');
    await clickAt(page, await at(0.5, 0.45));
    await moveTo(page, await at(0.52, up));
    await expect.poll(async () => (await placingShape(page))?.arcs.length).toBe(11);
    await clickAt(page, await at(0.55, up));
    await expect.poll(async () => (await drawingsOf(page)).length).toBe(i + 1);
    const drawing = (await drawingsOf(page)).at(-1);
    const shape = await shapeOf(page, drawing?.id ?? '');
    const [p1, p2] = shape.handles as [Pt, Pt];
    const reach = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    for (const [k, arc] of shape.arcs.entries()) {
      const want = (RING_COEFFS[k] ?? 0) * reach;
      expect(arc.centre).toEqual(p1);
      expect(arc.rx).toBeCloseTo(want, 6);
      expect(arc.ry).toBeCloseTo(want, 6);
      // Half a turn: over the first point when the second is over it, else under it.
      expect(arc.to - arc.from).toBeCloseTo(Math.PI, 6);
      expect(Math.sin((arc.from + arc.to) / 2)).toBeCloseTo(p2.y < p1.y ? -1 : 1, 6);
    }
    await page.keyboard.press('Escape');
  }
});

test('places a wedge with three clicks, its third point as far from the first as its second', async ({
  page,
}) => {
  await openChart(page);
  const { at, y } = await spots(page);
  await takeTool(page, 'Fib wedge');
  await clickAt(page, await at(0.35, 0.15));
  await moveTo(page, await at(0.5, 0.2));
  // The line between its first two points alone, until the second.
  await expect.poll(async () => (await placingShape(page))?.lines.length).toBe(1);
  expect((await placingShape(page))?.arcs).toEqual([]);
  await clickAt(page, await at(0.55, 0.2));
  await moveTo(page, await at(0.45, 0.9));
  await expect.poll(async () => (await placingShape(page))?.arcs.length).toBe(6);
  await clickAt(page, await at(0.4, 0.95));
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
  const id = (await drawingsOf(page))[0]?.id ?? '';
  const shape = await shapeOf(page, id);
  const [p1, p2, p3] = shape.handles as [Pt, Pt, Pt];
  const reach = (p: Pt) => Math.hypot(p.x - p1.x, p.y - p1.y);
  // Its stored price is a whole tick, so it can be under a pixel off the arc.
  expect(Math.abs(reach(p3) - reach(p2))).toBeLessThan(1);
  // It's kept there too, not where the click was and only drawn there.
  const kept = (await drawingsOf(page))[0]?.points[2]?.price ?? 0;
  expect(Math.abs((await y(kept)) - p3.y)).toBeLessThan(0.01);
  const [first, last] = [p2, p3]
    .map((p) => Math.atan2(p.y - p1.y, p.x - p1.x))
    .sort((a, b) => a - b);
  for (const [i, arc] of shape.arcs.entries()) {
    expect(arc.rx).toBeCloseTo((WEDGE_COEFFS[i] ?? 0) * reach(p2), 6);
    expect(arc.to - arc.from).toBeCloseTo((last ?? 0) - (first ?? 0), 6);
  }
  // Its second point dragged in along its side: the third follows, on the new arc; one undo.
  const { origin } = await spots(page);
  const onPage = (p: Pt): Pt => ({ x: origin.x + p.x, y: origin.y + p.y });
  await drag(page, onPage(p2), onPage({ x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 }));
  const [q1, q2, q3] = (await shapeOf(page, id)).handles as [Pt, Pt, Pt];
  expect(q1).toEqual(p1);
  expect(reach(q2)).toBeLessThan(reach(p2) * 0.6);
  expect(Math.abs(reach(q3) - reach(q2))).toBeLessThan(1);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await shapeOf(page, id)).handles[2]).toEqual(p3);
});

test('places a spiral with two clicks, its second point on its curve a whole turn round', async ({
  page,
}) => {
  await openChart(page);
  const { at } = await spots(page);
  await takeTool(page, 'Fib spiral');
  await clickAt(page, await at(0.5, 0.5));
  await moveTo(page, await at(0.52, 0.45));
  await expect.poll(async () => (await placingShape(page))?.steps?.length ?? 0).toBeGreaterThan(1);
  await clickAt(page, await at(0.53, 0.44));
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
  const id = (await drawingsOf(page))[0]?.id ?? '';
  const shape = await shapeOf(page, id);
  expect([shape.handles.length, shape.arcs.length, shape.texts.length]).toEqual([2, 0, 0]);
  const { color, width, levels, fib } = await styleOf(page, id);
  expect([color, width, levels.length, fib.counterclockwise]).toEqual(['#00BCD4', 2, 0, false]);
  // Its ray and its curve, and nothing else.
  expect(shape.steps.map((step) => ('curve' in step ? 'curve' : 'line'))).toEqual([
    'line',
    'curve',
  ]);
});

test('is taken by its rings, never by a band between them, and moved by them', async ({
  page,
  market,
}) => {
  const made = await withDrawings(page, market, async (at) => [
    await circles(page, at),
    await arcs(page, at),
    await wedge(page, at),
  ]);
  for (const id of ['circles', 'arcs', 'wedge']) {
    // Each on its own: the others hidden.
    market.drawings.set(
      SYMBOL,
      (market.drawings.get(SYMBOL) ?? []).map((d) => ({ ...d, hidden: d.id !== id })),
    );
    await page.reload();
    await openChart(page);
    await expect.poll(async () => (await debugOf(page)).shapes.map((s) => s.id)).toEqual([id]);
    const shape = await shapeOf(page, id);
    const onPage = (p: Pt): Pt => ({ x: made.origin.x + p.x, y: made.origin.y + p.y });
    const [inner, outer] = id === 'wedge' ? shape.arcs.slice(4) : shape.arcs.slice(5);
    if (!inner || !outer) throw new Error('No rings');
    // Off its trend line, its labels and its sides.
    const turn = id === 'circles' ? 0.3 : id === 'arcs' ? -0.5 : -Math.PI / 4 - 0.3;
    const [a, b] = [onArc(inner, turn), onArc(outer, turn)];
    await clickAt(page, onPage({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }));
    expect((await debugOf(page)).selection, `${id}'s band`).toEqual([]);
    const before = (await drawingsOf(page)).find((drawing) => drawing.id === id)?.points;
    await clickAt(page, onPage(b));
    await expect.poll(async () => (await debugOf(page)).selection, id).toEqual([id]);
    const from = onPage(b);
    await drag(page, from, { x: from.x - 60, y: from.y });
    // Every point by the same bars, at its own price.
    const after = (await drawingsOf(page)).find((drawing) => drawing.id === id)?.points ?? [];
    const steps = after.map((point, i) => point.time - (before?.[i]?.time ?? 0));
    expect(new Set(steps).size, `${id} moved whole`).toBe(1);
    expect(steps[0], id).toBeLessThan(0);
    for (const [i, point] of after.entries()) {
      expect(point.price, id).toBeCloseTo(before?.[i]?.price ?? 0, 6);
    }
    await expect.poll(() => savedOf(market, id)?.points[0]?.time).toBe(after[0]?.time);
    await page.keyboard.press('Escape');
  }
});

test('is taken by the spiral’s curve and its ray, and turned the other way in its dialog', async ({
  page,
  market,
}) => {
  const { origin } = await withDrawings(page, market, async (at) => [await spiral(page, at)]);
  const [p1, p2] = (await shapeOf(page, 'spiral')).handles as [Pt, Pt];
  const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
  const fifth = Math.hypot(p2.x - p1.x, p2.y - p1.y) / 5;
  /** `out` fifths from its centre, `quarters` clockwise from its ray. */
  const place = (out: number, quarters: number): Pt => ({
    x: origin.x + p1.x + out * fifth * Math.cos(angle + (quarters * Math.PI) / 2),
    y: origin.y + p1.y + out * fifth * Math.sin(angle + (quarters * Math.PI) / 2),
  });
  const taken = async (point: Pt) => {
    await page.keyboard.press('Escape');
    await clickAt(page, point);
    return (await debugOf(page)).selection.length === 1;
  };
  // Seven quarters round, 21 fifths out; on its ray past point 2; and between two turns.
  expect(await taken(place(21, 3))).toBe(true);
  expect(await taken(place(9, 0))).toBe(true);
  expect(await taken(place(14, 3))).toBe(false);
  expect(await taken(place(13, 1))).toBe(false);
  const dialog = await openSettings(page, 'spiral', 'Fib spiral');
  await dialog.getByRole('checkbox', { name: 'Counterclockwise', exact: true }).check();
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await expect.poll(() => savedOf(market, 'spiral')?.style.fib.counterclockwise).toBe(true);
  // Its mirror in the ray: seven quarters the other way are one clockwise.
  expect(await taken(place(21, 1))).toBe(true);
  expect(await taken(place(21, 3))).toBe(false);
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
        const named = node.tagName === 'H3' || text === 'Use one color';
        return named ? [text] : [];
      }),
    );

test('shows each one’s dialog row by row as TradingView’s', async ({ page, market }) => {
  await withDrawings(page, market, async (at) => [
    await circles(page, at),
    await spiral(page, at),
    await arcs(page, at),
    await wedge(page, at),
  ]);
  const levels = (on: number) =>
    Array.from({ length: 11 }, (_, i) => `${i < on ? '☑' : '☐'} Level ${i + 1}`);
  const wanted = {
    circles: {
      name: 'Fib circles',
      rows: [
        '☑ Trend line',
        ...levels(11),
        'Use one color',
        '☑ Levels',
        '☐ Coeffs as percents',
        '☑ Background',
      ],
    },
    spiral: { name: 'Fib spiral', rows: ['☐ Counterclockwise'] },
    arcs: {
      name: 'Fib speed resistance arcs',
      rows: [
        '☑ Trend line',
        ...levels(11),
        'Use one color',
        '☑ Background',
        '☑ Levels',
        '☐ Full circles',
      ],
    },
    wedge: {
      name: 'Fib wedge',
      rows: ['☑ Trend line', ...levels(6), 'Use one color', '☑ Background', '☑ Levels'],
    },
  };
  for (const [id, { name, rows }] of Object.entries(wanted)) {
    const dialog = await openSettings(page, id, name);
    // A wedge has no Coordinates (its Help Center's images).
    const tabs = id === 'wedge' ? ['Style', 'Visibility'] : ['Style', 'Coordinates', 'Visibility'];
    expect(await dialog.getByRole('tab').allTextContents(), id).toEqual(tabs);
    expect(await rowsOf(dialog), id).toEqual(rows);
    if (id === 'spiral') {
      await expect(dialog.getByRole('button', { name: /^Line:/ })).toBeVisible();
    }
    if (id !== 'wedge') {
      await dialog.getByRole('tab', { name: 'Coordinates' }).click();
      const panel = dialog.getByRole('tabpanel');
      await expect(panel.getByText(/^#\d \(price, bar\)$/)).toHaveCount(2);
    }
    await dialog.getByRole('button', { name: 'Cancel' }).click();
  }
});

test('sets the circles’ levels, labels and bands in their dialog', async ({ page, market }) => {
  await withDrawings(page, market, async (at) => [await circles(page, at)]);
  const dialog = await openSettings(page, 'circles', 'Fib circles');
  const labels = async () => (await shapeOf(page, 'circles')).texts.map((text) => text.value);
  expect((await labels()).slice(0, 3)).toEqual(['0.236', '0.382', '0.5']);
  await dialog.getByRole('checkbox', { name: 'Coeffs as percents', exact: true }).check();
  await expect
    .poll(async () => (await labels()).slice(0, 3))
    .toEqual(['23.60%', '38.20%', '50.00%']);
  // A level off: its ring, its label and its band's place, the next band reaching in to the last.
  await dialog.getByRole('checkbox', { name: 'Level 2', exact: true }).uncheck();
  await expect.poll(async () => (await shapeOf(page, 'circles')).arcs.length).toBe(10);
  expect((await shapeOf(page, 'circles')).bands).toHaveLength(10);
  // Another coefficient.
  const field = dialog.getByRole('spinbutton', { name: 'Level 6 coefficient' });
  await field.fill('2');
  await field.press('Enter');
  await expect
    .poll(async () => {
      const { arcs: rings, handles } = await shapeOf(page, 'circles');
      const [p1, p2] = handles as [Pt, Pt];
      const ring = rings.find(({ level }) => level === 5);
      return ring && Math.abs(ring.rx - Math.abs(p2.x - p1.x)) < 1e-6;
    })
    .toBe(true);
  // Its labels off, its bands off, its trend line off: the rings alone.
  for (const name of ['Levels', 'Background', 'Trend line']) {
    await dialog.getByRole('checkbox', { name, exact: true }).uncheck();
  }
  await expect
    .poll(async () => {
      const { steps, curves } = await shapeOf(page, 'circles');
      return [steps.length, curves.length];
    })
    .toEqual([10, 10]);
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await expect.poll(() => savedOf(market, 'circles')?.style.fib.percents).toBe(true);
  // One step to undo, as for any dialog.
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await shapeOf(page, 'circles')).arcs.length).toBe(11);
  expect((await styleOf(page, 'circles')).fib.percents).toBe(false);
});

test('gives the arcs their other half with Full circles', async ({ page, market }) => {
  await withDrawings(page, market, async (at) => [await arcs(page, at)]);
  const turns = async () => [
    ...new Set((await shapeOf(page, 'arcs')).arcs.map((arc) => (arc.to - arc.from) / Math.PI)),
  ];
  expect((await turns()).map((turn) => Math.round(turn * 1e6) / 1e6)).toEqual([1]);
  const dialog = await openSettings(page, 'arcs', 'Fib speed resistance arcs');
  await dialog.getByRole('checkbox', { name: 'Full circles', exact: true }).check();
  await expect.poll(turns).toEqual([2]);
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await expect.poll(() => savedOf(market, 'arcs')?.style.fib.fullCircles).toBe(true);
});

test('shows TradingView’s floating toolbar on each, one color and one thickness for all its lines', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async (at) => [
    await circles(page, at),
    await spiral(page, at),
    await arcs(page, at),
    await wedge(page, at),
  ]);
  const names = () =>
    floatingOf(page)
      .getByRole('button')
      .evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label')));
  const rest = ['Settings', 'Lock', 'Remove', 'More'];
  for (const id of ['circles', 'spiral', 'arcs', 'wedge']) {
    await select(page, [id]);
    await expect.poll(names, id).toEqual(['Templates', 'Line color', 'Line thickness', ...rest]);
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
    // Every line painted: its rings and its trend line, its sides, or its curve and ray.
    await expect
      .poll(async () => {
        const { steps } = await shapeOf(page, id);
        const lines = steps.flatMap((step) => ('width' in step ? [step] : []));
        return [...new Set(lines.map(({ color, width }) => `${color} ${width}`))];
      }, id)
      .toEqual(['#9C27B0 3']);
    await page.keyboard.press('Escape');
  }
});

test('gives a tool’s next drawing its last look, and takes a template', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async (at) => [
    await spiral(page, at, (style) => ({ fib: { ...style.fib, counterclockwise: true } })),
  ]);
  await select(page, ['spiral']);
  await floatingOf(page).getByRole('button', { name: 'Templates' }).click();
  await page.getByRole('menuitem', { name: 'Save drawing template as…' }).click();
  const naming = page.getByRole('dialog', { name: 'Save drawing template as' });
  await naming.getByRole('textbox').fill('Leftwards');
  await naming.getByRole('button', { name: 'Save' }).click();
  await expect(naming).toHaveCount(0);
  const { at } = await spots(page);
  const place = async (name: string, from: Pt, to: Pt, count: number) => {
    await page.keyboard.press('Escape');
    await takeTool(page, name);
    await clickAt(page, from);
    await clickAt(page, to);
    await expect.poll(async () => (await drawingsOf(page)).length).toBe(count);
    return (await drawingsOf(page)).at(-1)?.id ?? '';
  };
  const next = await place('Fib spiral', await at(0.7, 0.3), await at(0.72, 0.35), 2);
  const turned = async () => (await styleOf(page, next)).fib.counterclockwise;
  // The default look: the template isn't a new drawing's until it's picked.
  expect(await turned()).toBe(false);
  await floatingOf(page).getByRole('button', { name: 'Templates' }).click();
  await page.getByRole('menuitem', { name: 'Leftwards', exact: true }).click();
  await expect.poll(turned).toBe(true);
  // Arcs made full circles with a level off: the next arcs the same.
  const first = await place(
    'Fib speed resistance arcs',
    await at(0.25, 0.4),
    await at(0.27, 0.5),
    3,
  );
  const dialog = await openSettings(page, first, 'Fib speed resistance arcs');
  await dialog.getByRole('checkbox', { name: 'Full circles', exact: true }).check();
  await dialog.getByRole('checkbox', { name: 'Level 11', exact: true }).uncheck();
  await dialog.getByRole('button', { name: 'Ok' }).click();
  const second = await place(
    'Fib speed resistance arcs',
    await at(0.4, 0.7),
    await at(0.42, 0.8),
    4,
  );
  const { fib, levels } = await styleOf(page, second);
  expect([fib.fullCircles, levels[10]?.visible, levels[9]?.visible]).toEqual([true, false, true]);
});

test('removes one ring with the Eraser and ⌘ held, or with ⌘ and the wheel’s click', async ({
  page,
  market,
}) => {
  const { origin } = await withDrawings(page, market, async (at) => [await circles(page, at)]);
  const on = async () => (await shapeOf(page, 'circles')).arcs.map((arc) => RING_COEFFS[arc.level]);
  const ring = async (coeff: number): Promise<Pt> => {
    const arc = (await shapeOf(page, 'circles')).arcs.find(
      (each) => RING_COEFFS[each.level] === coeff,
    );
    if (!arc) throw new Error(`No ring ${coeff}`);
    const point = onArc(arc, 0.3);
    return { x: origin.x + point.x, y: origin.y + point.y };
  };
  const cursors = page
    .getByRole('navigation', { name: 'Drawing tools' })
    .getByRole('button', { name: 'Cursors', exact: true, includeHidden: true });
  await cursors.locator('..').hover();
  await cursors.click();
  await page.getByRole('menuitemradio', { name: 'Eraser' }).click();
  const first = await ring(1.618);
  await page.keyboard.down('ControlOrMeta');
  await clickAt(page, first);
  await page.keyboard.up('ControlOrMeta');
  await expect.poll(on).toEqual(RING_COEFFS.filter((coeff) => coeff !== 1.618));
  await page.keyboard.press('Escape');
  const second = await ring(1);
  await page.keyboard.down('ControlOrMeta');
  await page.mouse.move(second.x, second.y);
  await page.mouse.click(second.x, second.y, { button: 'middle' });
  await page.keyboard.up('ControlOrMeta');
  await expect.poll(on).toEqual(RING_COEFFS.filter((coeff) => coeff !== 1.618 && coeff !== 1));
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(on).toEqual(RING_COEFFS);
});

test('copies, hides and locks one as any drawing', async ({ page, market }) => {
  const { at, origin } = await withDrawings(page, market, async (spot) => [
    await wedge(page, spot),
  ]);
  await select(page, ['wedge']);
  await page.keyboard.press('ControlOrMeta+c');
  const rest = await at(0.7, 0.5);
  await page.mouse.move(rest.x, rest.y);
  await page.keyboard.press('ControlOrMeta+v');
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(2);
  const copy = (await drawingsOf(page))[1];
  expect([copy?.tool, copy?.points.length]).toEqual(['fib-wedge', 3]);
  expect(copy?.style).toEqual(await styleOf(page, 'wedge'));
  await page.keyboard.press('Delete');
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
  const drawn = async () => (await debugOf(page)).shapes.map((shape) => shape.id);
  await select(page, ['wedge']);
  await floatingOf(page).getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Hide', exact: true }).click();
  await expect.poll(drawn).toEqual([]);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(drawn).toEqual(['wedge']);
  await select(page, ['wedge']);
  await floatingOf(page).getByRole('button', { name: 'Lock' }).click();
  await expect.poll(() => savedOf(market, 'wedge')?.locked).toBe(true);
  // Locked, a drag of an arc leaves it where it is.
  const points = (await drawingsOf(page))[0]?.points;
  const outer = (await shapeOf(page, 'wedge')).arcs[5];
  if (!outer) throw new Error('No arc');
  const grab = onArc(outer, -Math.PI / 4 - 0.3);
  const from = { x: origin.x + grab.x, y: origin.y + grab.y };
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

/** How many of `turns` pass, their share: a few cross a label, the trend line or the grid. */
const shareOf = (turns: readonly number[], is: (turn: number) => boolean) =>
  turns.filter(is).length / turns.length;

test('paints each band over the ring before it and under its own, as TradingView’s images do', async ({
  page,
  market,
}) => {
  // Without their trend lines, which cross every ring.
  const bare: Change = () => ({ lineVisible: false });
  await withDrawings(page, market, async (at) => [
    await circles(page, at, bare),
    { ...(await arcs(page, at, bare)), hidden: true },
  ]);
  const wrong: string[] = [];
  for (const id of ['circles', 'arcs']) {
    if (id === 'arcs') {
      const both = market.drawings.get(SYMBOL) ?? [];
      market.drawings.set(
        SYMBOL,
        both.map((d) => ({ ...d, hidden: d.id !== id })),
      );
      await page.reload();
      await openChart(page);
      await expect.poll(async () => (await debugOf(page)).shapes.map((s) => s.id)).toEqual([id]);
    }
    const { arcs: rings } = await shapeOf(page, id);
    const { at, scale } = await pixelsOf(page);
    const pixel = (p: Pt) => at(Math.floor(p.x * scale), Math.floor(p.y * scale));
    // Its right side, where no label is, and off the arcs' ends.
    const turns = Array.from({ length: 80 }, (_, i) => -0.05 - (i / 80) * 1.4);
    for (const [i, ring] of rings.entries()) {
      const next = rings[i + 1];
      const outer = next ? over(next.color, 0.2, rgb(ring.color)) : rgb(ring.color);
      // Half a px within the ring's middle, and half a px outside it: a ring is 2 px wide.
      const inside = shareOf(turns, (turn) =>
        near(pixel(onArc(ring, turn, -0.5)), rgb(ring.color), 6),
      );
      const outside = shareOf(turns, (turn) => near(pixel(onArc(ring, turn, 0.5)), outer, 6));
      const name = `${id} ${RING_COEFFS[ring.level]}`;
      if (inside < 0.8) wrong.push(`${name}: ${inside} of its inner half in its color`);
      if (outside < 0.8) wrong.push(`${name}: ${outside} of its outer half under the next band`);
      const before = rings[i - 1];
      if (ring.rx - (before?.rx ?? 0) < 6) continue;
      const band = shareOf(turns, (turn) => {
        const [a, b] = [onArc(before ?? { ...ring, rx: 0, ry: 0 }, turn), onArc(ring, turn)];
        return near(pixel({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }), over(ring.color, 0.2));
      });
      if (band < 0.7) wrong.push(`${name}: ${band} of its band a fifth of its color`);
    }
    if (id === 'arcs') {
      // Flat along the first point's height: bands to it, nothing under it, and no line on it.
      const last = rings.at(-1);
      if (!last) throw new Error('No arcs');
      const base = last.centre.y * scale;
      const columns = Array.from({ length: 200 }, (_, i) => i / 200);
      const x = (share: number) => Math.floor((last.centre.x + share * last.rx) * scale);
      const under = shareOf(columns, (share) =>
        near(at(x(share), Math.ceil(base) + 3), [15, 15, 15]),
      );
      if (under < 0.95) wrong.push(`${under} of the pane bare under the arcs`);
      const bright = shareOf(columns, (share) => {
        const [r, g, b] = at(x(share), Math.floor(base));
        return Math.max(r, g, b) > 100;
      });
      // The arcs' own ends alone, 4 device px wide each.
      if (bright > 0.12) wrong.push(`a line over ${bright} of the arcs' flat edge`);
    }
  }
  expect(wrong).toEqual([]);
});

test('paints a wedge’s arcs pure over every band, its sides under them', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async (at) => [await wedge(page, at)]);
  const { arcs: rings, handles } = await shapeOf(page, 'wedge');
  const { at, scale } = await pixelsOf(page);
  const pixel = (p: Pt) => at(Math.floor(p.x * scale), Math.floor(p.y * scale));
  const wrong: string[] = [];
  // Off its sides and the labels at its arcs' middles.
  const turns = Array.from({ length: 60 }, (_, i) => -0.08 - (i / 60) * 0.35);
  for (const [i, ring] of rings.entries()) {
    const name = `${WEDGE_COEFFS[i]}`;
    for (const out of [-0.5, 0.5]) {
      const own = shareOf(turns, (turn) => near(pixel(onArc(ring, turn, out)), rgb(ring.color), 6));
      if (own < 0.8) wrong.push(`${name}: ${own} of it in its color, ${out} px off its middle`);
    }
    const before = rings[i - 1] ?? { ...ring, rx: 0, ry: 0 };
    const band = shareOf(turns, (turn) => {
      const middle = { ...ring, rx: (before.rx + ring.rx) / 2, ry: (before.ry + ring.ry) / 2 };
      return near(pixel(onArc(middle, turn)), over(ring.color, 0.2));
    });
    if (band < 0.7) wrong.push(`${name}: ${band} of its band a fifth of its color`);
  }
  // Its first side runs level: grey under it, the bands' color over its inner half.
  const [p1, p2] = handles as [Pt, Pt];
  const [inner, outer] = rings.slice(4);
  if (!inner || !outer) throw new Error('No arcs');
  const along = Array.from({ length: 60 }, (_, i) => p1.x + inner.rx + 6 + i);
  expect(p2.x).toBeGreaterThan((along.at(-1) ?? 0) + 4);
  const row = (dy: number, want: readonly number[]) =>
    shareOf(along, (x) => near(at(Math.floor(x * scale), Math.floor(p1.y * scale) + dy), want, 6));
  const grey = rgb('#808080');
  if (row(1, grey) < 0.9) wrong.push(`${row(1, grey)} of its side's outer half grey`);
  // Level 1 is as grey as the side is: 0.786's cyan says the band is over it, nearer the first.
  const near1 = Array.from({ length: 30 }, (_, i) => p1.x + (rings[3]?.rx ?? 0) + 6 + i);
  const tinted = shareOf(near1, (x) =>
    near(at(Math.floor(x * scale), Math.floor(p1.y * scale) - 1), over(inner.color, 0.2, grey), 6),
  );
  if (tinted < 0.9) wrong.push(`${tinted} of its side's inner half under the bands`);
  expect(wrong).toEqual([]);
});

test('writes a level left of its circle’s foot, where TradingView does', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async (at) => [
    await circles(page, at, (style) => ({
      lineVisible: false,
      fill: { ...style.fill, on: false },
      levels: style.levels.map((level) => ({ ...level, visible: level.coeff === 4.618 })),
    })),
  ]);
  const { arcs: rings, texts } = await shapeOf(page, 'circles');
  const [ring] = rings;
  const [text] = texts;
  if (!ring || !text) throw new Error('No ring');
  const foot = onArc(ring, Math.PI / 2);
  const { at, scale } = await pixelsOf(page);
  expect(text.value).toBe('4.618');
  expect(text.left + text.width).toBeCloseTo(foot.x - 8, 6);
  // Its last two digits' ink, red, read over and under the ring's own line, which crosses them.
  const red = { right: 0, top: Number.POSITIVE_INFINITY, foot: 0 };
  for (let y = Math.floor((foot.y - 12) * scale); y < (foot.y + 12) * scale; y++) {
    for (let x = Math.floor((foot.x - 22) * scale); x < (foot.x - 4) * scale; x++) {
      const line = foot.y - y / scale;
      if (line < 2.5 && line > -2) continue;
      const [r, g] = at(x, y);
      if (r < 120 || r < g + 60) continue;
      red.right = Math.max(red.right, (x + 1) / scale);
      red.top = Math.min(red.top, y / scale);
      red.foot = Math.max(red.foot, (y + 1) / scale);
    }
  }
  // Measured on its images: the ink ends 8.6 to 8.9 px left of the point, its foot 5 px under it.
  expect(foot.x - red.right).toBeGreaterThan(7.9);
  expect(foot.x - red.right).toBeLessThan(10);
  expect(Math.abs(red.foot - foot.y - 5)).toBeLessThanOrEqual(1);
  expect(Math.abs((red.top + red.foot) / 2 - foot.y - 0.75)).toBeLessThanOrEqual(1);
});

test('curls a spiral as TradingView’s does, clockwise from its second point', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async (at) => [
    await stored(page, at, 'spiral', 'fib-spiral', [
      [0.45, 0.5],
      [0.465, 0.48],
    ]),
  ]);
  const [p1, p2] = (await shapeOf(page, 'spiral')).handles as [Pt, Pt];
  const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
  const fifth = Math.hypot(p2.x - p1.x, p2.y - p1.y) / 5;
  const { at, scale } = await pixelsOf(page);
  const { paneWidth, paneHeight } = await chartState(page);
  const cyan = (x: number, y: number) => {
    const [r, g, b] = at(x, y);
    return b > 150 && g > 130 && r < 60;
  };
  // Read along the curve in its Help Center's image: degrees turned, and how many fifths out.
  const read = [
    [300, 3.567],
    [400, 6.192],
    [470, 8.878],
    [520, 11.733],
    [565, 14.821],
    [600, 18.01],
    [650, 23.306],
    [700, 30.743],
    [745, 38.816],
    [790, 49.729],
  ] as const;
  const missing: string[] = [];
  let checked = 0;
  for (const [turned, out] of read) {
    const turn = angle + (turned * Math.PI) / 180;
    const point = {
      x: p1.x + out * fifth * Math.cos(turn),
      y: p1.y + out * fifth * Math.sin(turn),
    };
    if (point.x < 2 || point.x > paneWidth - 2 || point.y < 2 || point.y > paneHeight - 2) continue;
    checked++;
    // Within half a px of where it was read, and nothing 6 px further out.
    const [x, y] = [Math.floor(point.x * scale), Math.floor(point.y * scale)];
    const hit = [-1, 0, 1].some((dx) => [-1, 0, 1].some((dy) => cyan(x + dx, y + dy)));
    if (!hit) missing.push(`${turned}°: no line ${out} fifths out`);
    const off = out * fifth + 6;
    const bare = { x: p1.x + off * Math.cos(turn), y: p1.y + off * Math.sin(turn) };
    if (cyan(Math.floor(bare.x * scale), Math.floor(bare.y * scale))) {
      missing.push(`${turned}°: a line 6 px too far out`);
    }
  }
  expect(checked).toBeGreaterThan(6);
  expect(missing).toEqual([]);
});

test('dragging the circles among sixty of the four keeps every task short', {
  tag: '@speed',
}, async ({ page, market }) => {
  await withDrawings(page, market, async (at) => {
    const many: Drawing[] = [];
    const tools = ['fib-circles', 'fib-spiral', 'fib-speed-resistance-arcs', 'fib-wedge'] as const;
    for (let i = 0; i < 60; i++) {
      const [x, y] = [0.05 + (i % 10) * 0.07, 0.1 + Math.floor(i / 10) * 0.1];
      const points: [number, number][] = [
        [x, y],
        [x + 0.06, y + 0.08],
        [x + 0.01, y + 0.2],
      ];
      const tool = tools[i % 4] ?? 'fib-circles';
      many.push(
        await stored(page, at, `d${i}`, tool, tool === 'fib-wedge' ? points : points.slice(0, 2)),
      );
    }
    many.push(
      await stored(page, at, 'top', 'fib-circles', [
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
