import type { Locator, Page } from '@playwright/test';
import {
  type Bar,
  DEFAULT_ICON,
  type Drawing,
  EMOJI_CATEGORIES,
  ICON_CATEGORIES,
  iconName,
  iconOf,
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
 * The Icons group, milestone D5d1 (docs/SPEC.md §5.27): its button after the Annotation group,
 * placing the emoji or icon last picked, and its tab opening its panel beside the toolbar; the
 * panel's Emojis tab (its category tabs, its list 9 to a row, Recently used, its keys) and Icons
 * tab; an emoji or icon placed with a click, sized and turned by its one handle, moved by its
 * picture; their floating toolbars, settings and Object tree rows; a Signpost's Emoji pin, from
 * its Style tab; each drawn at TradingView's sizes (docs/SPEC.md §7.8); and many on the chart.
 *
 * TradingView's own: its Help Center, How to chart with emojis, and Drawing tools available, with
 * their images (September 2025, August 2026), the Charting Library's Emoji, Icon and Signpost
 * tools' overrides, and its image of a Signpost's Style tab (2025). Rules they don't show are ours,
 * provisional (SPEC §11).
 */

const SYMBOL = 'BINANCE:XRPUSDT';

/** Every emoji of the Emojis tab, in its order. */
const EMOJIS = EMOJI_CATEGORIES.flatMap(({ emojis }) => emojis);
/** Every icon of the Icons tab, in its order. */
const ICONS = ICON_CATEGORIES.flatMap(({ icons }) => icons.map(([code]) => code));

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

interface ShapeDebug {
  id: string;
  pane: number;
  shownHandles: Pt[];
  glyph: { centre: Pt; corners: Pt[]; picture: number } | null;
  signpost: {
    pole: Pt[];
    frame: Box | null;
    pin: { centre: Pt; radius: number; ring: number } | null;
  } | null;
}

interface DrawingsDebug {
  drawings: Drawing[];
  selection: string[];
  shapes: ShapeDebug[];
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

/** A drawing as the chart shows it on the price pane, in page px. */
async function shapeOf(page: Page, id: string) {
  const origin = await paneOrigin(page);
  const shape = (await drawingsState(page)).shapes.find((s) => s.id === id && s.pane === 0);
  if (!shape) throw new Error(`Drawing ${id} isn't shown`);
  const move = (p: Pt) => ({ x: origin.x + p.x, y: origin.y + p.y });
  const { glyph, signpost } = shape;
  return {
    shownHandles: shape.shownHandles.map(move),
    glyph: glyph && {
      centre: move(glyph.centre),
      corners: glyph.corners.map(move),
      picture: glyph.picture,
    },
    signpost: signpost && {
      pole: signpost.pole.map(move),
      frame: signpost.frame && {
        left: origin.x + signpost.frame.left,
        top: origin.y + signpost.frame.top,
        right: origin.x + signpost.frame.right,
        bottom: origin.y + signpost.frame.bottom,
      },
      pin: signpost.pin && { ...signpost.pin, centre: move(signpost.pin.centre) },
    },
  };
}

/** An emoji's or icon's centre on the page. */
async function centreOf(page: Page, id: string): Promise<Pt> {
  const glyph = (await shapeOf(page, id)).glyph;
  if (!glyph) throw new Error(`Drawing ${id} isn't an emoji or an icon`);
  return glyph.centre;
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
  /** A bar's time and x, and a price's y, in page px. */
  const at = async (index: number, value: number) => {
    const b = bars[index] as Bar;
    const x = await chartCall<number | null>(page, 'barX', index);
    const y = await chartCall<number | null>(page, 'priceToY', value);
    if (x === null || y === null) throw new Error(`Bar ${index} isn't shown`);
    return { x: origin.x + x, y: origin.y + y, time: b.time, price: value };
  };
  /** A bar's x, its high's y and its low's y, in page px. */
  const candle = async (index: number) => {
    const b = bars[index] as Bar;
    const x = await chartCall<number | null>(page, 'barX', index);
    const high = await chartCall<number | null>(page, 'priceToY', b.high);
    const low = await chartCall<number | null>(page, 'priceToY', b.low);
    if (x === null || high === null || low === null) throw new Error(`Bar ${index} isn't shown`);
    return { x: origin.x + x, high: origin.y + high, low: origin.y + low, time: b.time };
  };
  return { bar, price, at, candle, origin, bars };
}

const toolbarOf = (page: Page) => page.getByRole('navigation', { name: 'Drawing tools' });
const floating = (page: Page) => page.getByRole('toolbar', { name: 'Drawing toolbar' });
const panelOf = (page: Page) => page.getByRole('dialog', { name: 'Icons', exact: true });
/** The Icons group's tab, which shows while the pointer is on the group. */
const iconsTab = (page: Page) =>
  toolbarOf(page).getByRole('button', { name: 'Icons', exact: true, includeHidden: true });
/** The Icons group's button, named for the tool it takes up: Emoji or Icon. */
const groupButton = (page: Page, name: 'Emoji' | 'Icon') =>
  toolbarOf(page).getByRole('button', { name, exact: true });

async function openIcons(page: Page): Promise<Locator> {
  const tab = iconsTab(page);
  await tab.locator('..').hover();
  await tab.click();
  const panel = panelOf(page);
  await expect(panel).toBeVisible();
  return panel;
}

/** A cell of the panel's list, by its emoji or its icon's name. */
const cellOf = (panel: Locator, name: string) =>
  panel.locator('[data-index]').and(panel.getByRole('button', { name, exact: true }));

/** The list of a panel or an Emoji pin's list: the box that scrolls. */
const listOf = (panel: Locator) => panel.locator('[data-section]').first().locator('..');

/** A section's height in the list: its title's 30 px and its rows of 9, 38 px apart. */
const sectionHeight = (count: number) => 30 + Math.ceil(count / 9) * 38;

/**
 * Picks an emoji as a person would: its category's tab, then the list scrolled with the wheel
 * until it's drawn (only the rows near the list's view are), then a click on it.
 */
async function pickEmoji(panel: Locator, emoji: string): Promise<void> {
  const category = EMOJI_CATEGORIES.find(({ emojis }) => emojis.includes(emoji));
  if (!category) throw new Error(`No category for ${emoji}`);
  await panel
    .getByRole('tablist', { name: 'Emoji categories' })
    .getByRole('tab', { name: category.name, exact: true })
    .click();
  const cell = cellOf(panel.getByRole('region', { name: category.name }), emoji);
  await listOf(panel).hover();
  for (let i = 0; i < 40 && (await cell.count()) === 0; i++) {
    await panel.page().mouse.wheel(0, 150);
  }
  await cell.click();
}

/** The name of the element with the keys. */
const focusedName = (page: Page) =>
  page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? null);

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

/** An emoji or an icon as the gateway would hold it: on a bar of the chart's history. */
function storedGlyph(
  id: string,
  tool: 'emoji' | 'icon',
  point: { time: number; price: number },
  look: Partial<NonNullable<Drawing['glyph']>> = {},
  color?: string,
): Drawing {
  const drawing = newDrawing(id, tool, [{ time: point.time, price: point.price }]);
  const glyph = drawing.glyph;
  if (!glyph) throw new Error(`A new ${tool} has no glyph`);
  return {
    ...drawing,
    glyph: { ...glyph, ...look },
    style: color ? { ...drawing.style, color } : drawing.style,
  };
}

/** A Signpost as the gateway would hold it: on a bar, at a position, its pin as given. */
function storedSignpost(
  id: string,
  bar: Bar,
  position: number,
  text: string,
  pin?: Drawing['style']['pin'],
): Drawing {
  const drawing = newDrawing(id, 'signpost', [{ time: bar.time, price: bar.high }]);
  return {
    ...drawing,
    position,
    style: {
      ...drawing.style,
      text: { ...drawing.style.text, value: text },
      ...(pin ? { pin } : {}),
    },
  };
}

/** The chart with these drawings on the symbol, as the gateway would serve them. */
async function withDrawings(
  page: Page,
  market: { drawings: Map<string, Drawing[]> },
  make: (at: Awaited<ReturnType<typeof spots>>) => Promise<Drawing[]> | Drawing[],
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

const select = (page: Page, id: string) =>
  page.evaluate(
    (id) => (window as unknown as DebugWindow).__tradingNerd?.chart?.selectDrawings([id]),
    id,
  );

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

const hex = (color: string) => ({
  r: Number.parseInt(color.slice(1, 3), 16),
  g: Number.parseInt(color.slice(3, 5), 16),
  b: Number.parseInt(color.slice(5, 7), 16),
});

/** Whether two colors are within `within` of each other on every channel. */
function near(
  a: { r: number; g: number; b: number },
  b: { r: number; g: number; b: number },
  within = 2,
) {
  return Math.max(Math.abs(a.r - b.r), Math.abs(a.g - b.g), Math.abs(a.b - b.b)) <= within;
}

/**
 * A square of the page round a point, at 2×, with the drawings and without: the device px that
 * differ by more than 15 a channel, their box, and the two pictures.
 */
async function inkAround(page: Page, centre: Pt, half: number) {
  const clip = {
    x: Math.round(centre.x - half),
    y: Math.round(centre.y - half),
    width: 2 * half,
    height: 2 * half,
  };
  await page.mouse.move(1, 1);
  await settle(page);
  const shown = PNG.sync.read(await page.screenshot({ clip }));
  await hide(page, { drawings: true });
  const without = PNG.sync.read(await page.screenshot({ clip }));
  await hide(page, { drawings: false });
  let left = Number.POSITIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  for (let y = 0; y < shown.height; y++) {
    for (let x = 0; x < shown.width; x++) {
      if (near(colorAt(shown, x, y), colorAt(without, x, y), 15)) continue;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x + 1);
      bottom = Math.max(bottom, y + 1);
    }
  }
  /** A page point's device px in the pictures. */
  const device = (p: Pt) => ({ x: (p.x - clip.x) * 2, y: (p.y - clip.y) * 2 });
  return { shown, without, box: { left, top, right, bottom }, device };
}

/** An emoji's picture kept from the page until `release`, and how often it was asked for. */
async function holdPicture(page: Page, file: string) {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const asked = { times: 0 };
  await page.route(`**/twemoji/${file}`, async (route) => {
    asked.times++;
    await held;
    await route.continue();
  });
  return { release, asked };
}

/**
 * Whether 😀 is drawn round `centre` from its picture, read as it is on the page, the drawings
 * neither hidden nor shown again: its forehead and its mouth in Twemoji's colors (1f600.svg, its
 * face a circle of 18 in 36, the mouth's middle 10.5 under its centre), 40 px at 2×.
 */
async function faceDrawn(page: Page, centre: Pt): Promise<boolean> {
  const clip = {
    x: Math.round(centre.x - 40),
    y: Math.round(centre.y - 40),
    width: 80,
    height: 80,
  };
  const middle = { x: (centre.x - clip.x) * 2, y: (centre.y - clip.y) * 2 };
  const unit = 60 / 36;
  const shot = PNG.sync.read(await page.screenshot({ clip }));
  return (
    near(colorAt(shot, middle.x, middle.y - 12 * unit), hex('#FFCC4D')) &&
    near(colorAt(shot, middle.x, middle.y + 10.5 * unit), hex('#664500'))
  );
}

test('puts the Icons group after the Annotation group, its tab opening the panel beside the toolbar', async ({
  page,
}) => {
  await openChart(page);
  const labels = await toolbarOf(page)
    .getByRole('button', { includeHidden: true })
    .evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label')));
  // Its button, named for the tool it takes up (an emoji first), then its tab, between the
  // Annotation group and Measure (TradingView's Help Center, Drawing tools available; Measure's
  // and Zoom In's places are measure.spec.ts's, D6a).
  const at = (name: string) => labels.indexOf(name);
  expect(at('Annotation tools')).toBeGreaterThan(-1);
  expect(at('Emoji')).toBe(at('Annotation tools') + 1);
  expect(at('Icons')).toBe(at('Emoji') + 1);
  expect(at('Measure')).toBe(at('Icons') + 1);
  await expect(groupButton(page, 'Emoji')).toHaveAttribute('aria-pressed', 'false');
  const tab = iconsTab(page);
  await expect(tab).toHaveAttribute('aria-haspopup', 'dialog');
  await expect(tab).toHaveAttribute('aria-expanded', 'false');
  const panel = await openIcons(page);
  await expect(tab).toHaveAttribute('aria-expanded', 'true');
  // Beside the toolbar, 354 px wide and 680 tall, its top 8 px over its group's, kept within
  // the window (TradingView's image of September 2025; the window 1,000 px tall here).
  const box = await panel.boundingBox();
  const column = await toolbarOf(page).boundingBox();
  const group = await tab.locator('..').boundingBox();
  if (!box || !column || !group) throw new Error('No panel');
  expect(box.width).toBe(354);
  expect(box.height).toBe(680);
  expect(box.x - (column.x + column.width)).toBeCloseTo(1.5, 1);
  expect(box.y).toBeCloseTo(Math.max(4, Math.min(group.y - 8, 1000 - 680 - 4)), 1);
  // Its tabs at its foot, Emojis first (its Stickers, TradingView's own artwork, left out).
  const foot = panel.getByRole('tablist', { name: 'Icons panel' });
  await expect(foot.getByRole('tab')).toHaveText(['Emojis', 'Icons']);
  await expect(foot.getByRole('tab', { selected: true })).toHaveText('Emojis');
  // Its category tabs, Recently used first; Smiles & People chosen while nothing's been used.
  const head = panel.getByRole('tablist', { name: 'Emoji categories' });
  const names = await head
    .getByRole('tab')
    .evaluateAll((tabs) => tabs.map((t) => t.getAttribute('aria-label')));
  expect(names).toEqual(['Recently used', ...EMOJI_CATEGORIES.map(({ name }) => name)]);
  await expect(head.getByRole('tab', { selected: true })).toHaveAttribute(
    'aria-label',
    'Smiles & People',
  );
  // Each category its section, under its title; no Recently used yet.
  await expect(panel.getByRole('region', { name: 'Recently used' })).toHaveCount(0);
  const sections = await panel
    .getByRole('region')
    .evaluateAll((regions) => regions.map((r) => r.getAttribute('aria-label')));
  expect(sections).toEqual(EMOJI_CATEGORIES.map(({ name }) => name));
  await expect(
    panel.getByRole('region', { name: 'Smiles & People' }).getByRole('heading'),
  ).toHaveText('Smiles & People');
  // Every emoji's place in the list, each section as tall as its title and rows, the first
  // taking the keys; and only the rows in the list's view and 4 more below it drawn, in order
  // (all 1,738 pictures at once held the page for seconds, docs/SPEC.md §11).
  expect(EMOJIS).toHaveLength(1_738);
  expect(await focusedName(page)).toBe(EMOJIS[0]);
  const list = await listOf(panel).evaluate((box) => ({
    view: box.clientHeight,
    height: box.scrollHeight,
    sections: [...box.querySelectorAll<HTMLElement>('[data-section]')].map((s) => s.offsetHeight),
    drawn: [...box.querySelectorAll<HTMLElement>('[data-index]')].map((c) =>
      Number(c.dataset.index),
    ),
  }));
  const heights = EMOJI_CATEGORIES.map(({ emojis }) => sectionHeight(emojis.length));
  expect(list.sections).toEqual(heights);
  expect(list.height).toBe(heights.reduce((sum, height) => sum + height, 0) + 8);
  // The panel's 680 px, inside its 1 px border, less its category tabs' 47 and its foot's 48.
  expect(list.view).toBe(680 - 2 - 47 - 48);
  const rows = Math.ceil((list.view + 4 * 38 - 30) / 38);
  expect(list.drawn).toEqual(Array.from({ length: rows * 9 }, (_, i) => i));
  // Nine to a row, 37.5 px apart, the rows 38 px apart.
  const cells = await panel.locator('[data-index]').evaluateAll((all) =>
    all.slice(0, 10).map((cell) => {
      const rect = cell.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    }),
  );
  const first = cells[0] as Pt;
  for (let i = 1; i < 9; i++) {
    expect(cells[i]?.y).toBeCloseTo(first.y, 1);
    expect((cells[i]?.x ?? 0) - first.x).toBeCloseTo(37.5 * i, 1);
  }
  expect(cells[9]?.x).toBeCloseTo(first.x, 1);
  expect((cells[9]?.y ?? 0) - first.y).toBeCloseTo(38, 1);
  // Escape closes it, nothing taken up.
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(tab).toHaveAttribute('aria-expanded', 'false');
  await expect(groupButton(page, 'Emoji')).toHaveAttribute('aria-pressed', 'false');
});

test('picks an emoji, places it with a click, and places it again from the group’s button', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { bar, price, at } = await spots(page);
  let panel = await openIcons(page);
  await pickEmoji(panel, '🚀');
  // Picking it closes the panel and takes up the Emoji tool ("select the emoji and click on the
  // chart": TradingView's Help Center).
  await expect(panel).toBeHidden();
  await expect(groupButton(page, 'Emoji')).toHaveAttribute('aria-pressed', 'true');
  const spot = await at(bar(0.4), price(0.5));
  await clickAt(page, spot);
  await expect.poll(() => savedOf(market).length).toBe(1);
  const [placed] = savedOf(market);
  expect(placed?.tool).toBe('emoji');
  // 40 px, upright (the Charting Library's Emoji tool: size 40, angle π/2), on its bar.
  expect(placed?.glyph).toEqual({
    emoji: '🚀',
    icon: DEFAULT_ICON,
    size: 40,
    angle: Math.PI / 2,
  });
  expect(placed?.points[0]?.time).toBe(spot.time);
  // Its centre where it was clicked, selected, and the tool put down.
  const centre = await centreOf(page, placed?.id ?? '');
  expect(centre.x).toBeCloseTo(spot.x, 0);
  expect(centre.y).toBeCloseTo(spot.y, 0);
  await expect.poll(async () => (await drawingsState(page)).selection).toEqual([placed?.id]);
  await expect(groupButton(page, 'Emoji')).toHaveAttribute('aria-pressed', 'false');
  // The group's button places the last one picked again.
  await groupButton(page, 'Emoji').click();
  await expect(groupButton(page, 'Emoji')).toHaveAttribute('aria-pressed', 'true');
  await clickAt(page, await at(bar(0.6), price(0.4)));
  await expect.poll(() => savedOf(market).length).toBe(2);
  expect(savedOf(market).map((drawing) => drawing.glyph?.emoji)).toEqual(['🚀', '🚀']);
  // It's first in Recently used, which the panel opens on.
  panel = await openIcons(page);
  const recent = panel.getByRole('region', { name: 'Recently used' });
  await expect(recent.locator('[data-index]')).toHaveCount(1);
  await expect(recent.getByRole('button', { name: '🚀', exact: true })).toBeVisible();
  await expect(
    panel.getByRole('tablist', { name: 'Emoji categories' }).getByRole('tab', { selected: true }),
  ).toHaveAttribute('aria-label', 'Recently used');
  expect(await focusedName(page)).toBe('🚀');
});

test('moves through the emojis with the keys, picks one with Enter and closes with Escape', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { bar, price, at } = await spots(page);
  const panel = await openIcons(page);
  const head = panel.getByRole('tablist', { name: 'Emoji categories' });
  expect(await focusedName(page)).toBe(EMOJIS[0]);
  // The arrows: one along, a row of 9 up or down, never past either end.
  const press = async (key: string, expected: string | undefined) => {
    await page.keyboard.press(key);
    expect(await focusedName(page), key).toBe(expected);
  };
  await press('ArrowRight', EMOJIS[1]);
  await press('ArrowDown', EMOJIS[10]);
  await press('ArrowLeft', EMOJIS[9]);
  await press('ArrowUp', EMOJIS[0]);
  await press('ArrowUp', EMOJIS[0]);
  await press('ArrowLeft', EMOJIS[0]);
  // End and Home: the last flag and the first face, the list scrolled to each and its tab chosen.
  await press('End', EMOJIS.at(-1));
  await expect(cellOf(panel, EMOJIS.at(-1) ?? '')).toBeInViewport();
  await expect(head.getByRole('tab', { selected: true })).toHaveAttribute('aria-label', 'Flags');
  await press('ArrowRight', EMOJIS.at(-1));
  await press('ArrowDown', EMOJIS.at(-1));
  await press('Home', EMOJIS[0]);
  await expect(head.getByRole('tab', { selected: true })).toHaveAttribute(
    'aria-label',
    'Smiles & People',
  );
  // Scrolled away with the wheel, the emoji with the keys keeps them, and the arrows go on from
  // it, the list scrolled back to the next.
  await listOf(panel).hover();
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, 400);
  await expect(head.getByRole('tab', { selected: true })).not.toHaveAttribute(
    'aria-label',
    'Smiles & People',
  );
  expect(await focusedName(page)).toBe(EMOJIS[0]);
  await press('ArrowRight', EMOJIS[1]);
  await expect(cellOf(panel, EMOJIS[1] ?? '')).toBeInViewport();
  await press('ArrowLeft', EMOJIS[0]);
  // The list is one stop for Tab: on to the foot's tabs.
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.activeElement?.textContent)).toBe('Emojis');
  await page.keyboard.press('Shift+Tab');
  expect(await focusedName(page)).toBe(EMOJIS[0]);
  // Escape closes it, nothing taken up.
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(groupButton(page, 'Emoji')).toHaveAttribute('aria-pressed', 'false');
  // Enter picks the one with the keys.
  await openIcons(page);
  await press('ArrowDown', EMOJIS[9]);
  await page.keyboard.press('Enter');
  await expect(panel).toBeHidden();
  await expect(groupButton(page, 'Emoji')).toHaveAttribute('aria-pressed', 'true');
  await clickAt(page, await at(bar(0.5), price(0.5)));
  await expect.poll(() => savedOf(market)[0]?.glyph?.emoji).toBe(EMOJIS[9]);
});

test('scrolls the list to a category from its tab, and chooses the tab of the category scrolled to', async ({
  page,
}) => {
  await openChart(page);
  const panel = await openIcons(page);
  const head = panel.getByRole('tablist', { name: 'Emoji categories' });
  const list = listOf(panel);
  /** A section's top in its list, and the list's scroll. */
  const tops = () =>
    list.evaluate((box) => ({
      scroll: box.scrollTop,
      sections: Object.fromEntries(
        [...box.querySelectorAll<HTMLElement>('[data-section]')].map((section) => [
          section.getAttribute('aria-label'),
          section.offsetTop,
        ]),
      ),
    }));
  // A category's rows are drawn while its tab's scroll is handled, before the frame it shows in:
  // counted by a listener of the list's own after the app's. Left to a task of its own, the
  // drawing came after the next frame, which showed the list empty (measured 20 December 2026).
  const drawn = await list.evaluate(
    (box, id) =>
      new Promise<number>((resolve) => {
        box.addEventListener(
          'scroll',
          () => resolve(box.querySelectorAll(`[data-section="${id}"] [data-index]`).length),
          { once: true },
        );
        box.parentElement?.querySelector<HTMLElement>('[role="tab"][aria-label="Flags"]')?.click();
      }),
    EMOJI_CATEGORIES.find(({ name }) => name === 'Flags')?.id,
  );
  expect(drawn).toBeGreaterThanOrEqual(9 * 15);
  for (const name of ['Flags', 'Food & Drink', 'Smiles & People']) {
    await head.getByRole('tab', { name, exact: true }).click();
    await expect(head.getByRole('tab', { selected: true })).toHaveAttribute('aria-label', name);
    const { scroll, sections } = await tops();
    expect(scroll, name).toBe(sections[name]);
    const category = EMOJI_CATEGORIES.find((c) => c.name === name);
    await expect(cellOf(panel, category?.emojis[0] ?? '')).toBeInViewport();
  }
  // Scrolled by hand into Activity, its tab is chosen; back above it, Food & Drink's.
  const { sections } = await tops();
  const activity = sections.Activity ?? 0;
  await list.hover();
  await list.evaluate((box, top) => {
    box.scrollTop = top;
  }, activity + 10);
  await expect(head.getByRole('tab', { selected: true })).toHaveAttribute('aria-label', 'Activity');
  await list.evaluate((box, top) => {
    box.scrollTop = top;
  }, activity - 10);
  await expect(head.getByRole('tab', { selected: true })).toHaveAttribute(
    'aria-label',
    'Food & Drink',
  );
});

test('gives the Icons tab its icons by section, takes up the Icon tool, and keeps the tab', async ({
  page,
  market,
}) => {
  await openChart(page);
  const { bar, price, at } = await spots(page);
  let panel = await openIcons(page);
  const foot = panel.getByRole('tablist', { name: 'Icons panel' });
  await foot.getByRole('tab', { name: 'Icons' }).click();
  await expect(foot.getByRole('tab', { selected: true })).toHaveText('Icons');
  // No category tabs; each section in TradingView's order, every icon, nothing used yet.
  await expect(panel.getByRole('tablist', { name: 'Emoji categories' })).toHaveCount(0);
  const sections = await panel
    .getByRole('region')
    .evaluateAll((regions) => regions.map((r) => r.getAttribute('aria-label')));
  expect(sections).toEqual(ICON_CATEGORIES.map(({ name }) => name));
  expect(ICONS).toHaveLength(196);
  const heights = await listOf(panel).evaluate((box) =>
    [...box.querySelectorAll<HTMLElement>('[data-section]')].map((s) => s.offsetHeight),
  );
  expect(heights).toEqual(ICON_CATEGORIES.map(({ icons }) => sectionHeight(icons.length)));
  // The keys reach every icon: back from the foot's tabs to the list's first, End to its last,
  // the list scrolled to it, and Home back.
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab');
  expect(await focusedName(page)).toBe(iconName(ICONS[0] ?? 0));
  await page.keyboard.press('End');
  const last = iconName(ICONS.at(-1) ?? 0);
  expect(await focusedName(page)).toBe(last);
  await expect(cellOf(panel, last)).toBeInViewport();
  await page.keyboard.press('Home');
  expect(await focusedName(page)).toBe(iconName(ICONS[0] ?? 0));
  // Each named for its glyph; an arrow up taken up as the Icon tool, the group's button its.
  await cellOf(panel, 'Arrow up').click();
  await expect(panel).toBeHidden();
  await expect(groupButton(page, 'Icon')).toHaveAttribute('aria-pressed', 'true');
  await clickAt(page, await at(bar(0.5), price(0.5)));
  await expect.poll(() => savedOf(market).length).toBe(1);
  const [placed] = savedOf(market);
  expect(placed?.tool).toBe('icon');
  expect(placed?.glyph).toMatchObject({ icon: 0xf062, size: 40, angle: Math.PI / 2 });
  // TradingView's blue, as every new drawing (the Charting Library's Icon tool: color #2962FF).
  expect(placed?.style.color).toBe('#2962FF');
  // The panel opens on its Icons tab again, the arrow first in its Recently used, and so it is
  // after a reload (kept in the browser, as the toolbar's other choices are).
  for (const reload of [false, true]) {
    if (reload) {
      await page.reload();
      await openChart(page);
    }
    await expect(groupButton(page, 'Icon')).toBeVisible();
    panel = await openIcons(page);
    await expect(
      panel.getByRole('tablist', { name: 'Icons panel' }).getByRole('tab', { selected: true }),
    ).toHaveText('Icons');
    const recent = panel.getByRole('region', { name: 'Recently used' });
    await expect(recent.locator('[data-index]')).toHaveCount(1);
    await expect(recent.getByRole('button', { name: 'Arrow up', exact: true })).toBeVisible();
    expect(await focusedName(page)).toBe('Arrow up');
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
  }
});

test('sizes and turns an emoji by its one handle round its centre, and moves it by its picture', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async ({ bar, price, at }) => [
    storedGlyph('e', 'emoji', await at(bar(0.5), price(0.5))),
  ]);
  let centre = await centreOf(page, 'e');
  // A press on its picture selects it: one handle, in the middle of its box's top edge.
  await clickAt(page, centre);
  await expect.poll(async () => (await drawingsState(page)).selection).toEqual(['e']);
  let shape = await shapeOf(page, 'e');
  expect(shape.shownHandles).toHaveLength(1);
  expect(shape.shownHandles[0]?.x).toBeCloseTo(centre.x, 1);
  expect(shape.shownHandles[0]?.y).toBeCloseTo(centre.y - 20, 1);
  // Moved by its picture: its centre follows the pointer (its time to the bar under it).
  const before = savedOf(market)[0]?.points[0];
  await dragFrom(page, centre, { x: centre.x + 60, y: centre.y + 30 });
  await expect.poll(() => savedOf(market)[0]?.points[0]?.price).not.toBe(before?.price);
  const moved = await centreOf(page, 'e');
  expect(moved.y).toBeCloseTo(centre.y + 30, 0);
  expect(Math.abs(moved.x - (centre.x + 60))).toBeLessThan(10);
  expect(savedOf(market)[0]?.glyph).toMatchObject({ size: 40, angle: Math.PI / 2 });
  centre = moved;
  // Its handle dragged 30 px right of its centre: 60 px, its top towards the right.
  shape = await shapeOf(page, 'e');
  const handle = shape.shownHandles[0] as Pt;
  const point = savedOf(market)[0]?.points[0];
  await dragFrom(page, handle, { x: centre.x + 30, y: centre.y });
  await expect.poll(() => savedOf(market)[0]?.glyph?.size).toBeCloseTo(60, 1);
  const turned = savedOf(market)[0]?.glyph;
  expect(turned?.angle).toBeCloseTo(0, 2);
  expect(savedOf(market)[0]?.points[0]).toEqual(point);
  shape = await shapeOf(page, 'e');
  // Its centre kept; its box turned: its top left now over its right.
  expect(shape.glyph?.centre.x).toBeCloseTo(centre.x, 1);
  expect(shape.glyph?.centre.y).toBeCloseTo(centre.y, 1);
  expect(shape.glyph?.corners[0]?.x).toBeCloseTo(centre.x + 30, 0);
  expect(shape.glyph?.corners[0]?.y).toBeCloseTo(centre.y - 30, 0);
  expect(shape.glyph?.picture).toBeCloseTo(45, 1);
  expect(shape.shownHandles[0]?.x).toBeCloseTo(centre.x + 30, 0);
  expect(shape.shownHandles[0]?.y).toBeCloseTo(centre.y, 0);
  // Never smaller than 10 px, however near its centre the handle's let go.
  await dragFrom(page, shape.shownHandles[0] as Pt, { x: centre.x + 1, y: centre.y });
  await expect.poll(() => savedOf(market)[0]?.glyph?.size).toBe(10);
  // Each change an undo step: back to 60 px.
  await page.keyboard.press('ControlOrMeta+KeyZ');
  await expect.poll(() => savedOf(market)[0]?.glyph?.size).toBeCloseTo(60, 1);
});

test('gives an emoji and an icon their floating toolbars, settings and Object tree rows', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async ({ bar, price, at }) => [
    storedGlyph('e', 'emoji', await at(bar(0.3), price(0.5)), { emoji: '🚀' }),
    storedGlyph('i', 'icon', await at(bar(0.6), price(0.5)), { icon: 0xf062 }),
  ]);
  // An emoji: its template, settings, lock, remove and more; no color, as its picture has its own.
  await select(page, 'e');
  await expect(floating(page)).toBeVisible();
  expect(await toolbarNames(page)).toEqual(['Templates', 'Settings', 'Lock', 'Remove', 'More']);
  await floating(page).getByRole('button', { name: 'Settings' }).click();
  let dialog = page.getByRole('dialog', { name: 'Emoji' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('tab')).toHaveText(['Coordinates', 'Visibility']);
  await expect(dialog.getByRole('tab', { selected: true })).toHaveText('Coordinates');
  await expect(dialog.getByRole('spinbutton', { name: 'Price 1' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  // An icon: its color too, named Color (it has no line).
  await select(page, 'i');
  await expect(floating(page)).toBeVisible();
  expect(await toolbarNames(page)).toEqual([
    'Templates',
    'Color',
    'Settings',
    'Lock',
    'Remove',
    'More',
  ]);
  await floating(page).getByRole('button', { name: 'Color' }).click();
  await page.getByRole('button', { name: '#F23645' }).click();
  await page.mouse.click(5, 500);
  await expect.poll(() => savedOf(market).find((d) => d.id === 'i')?.style.color).toBe('#F23645');
  await select(page, 'i');
  await floating(page).getByRole('button', { name: 'Settings' }).click();
  dialog = page.getByRole('dialog', { name: 'Icon' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('tab')).toHaveText(['Style', 'Coordinates', 'Visibility']);
  await expect(dialog.getByRole('tab', { selected: true })).toHaveText('Style');
  await expect(dialog.getByRole('tabpanel').getByRole('button', { name: /^Color/ })).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  // The Object tree: each its own picture by its name.
  await page
    .getByRole('navigation', { name: 'Panels' })
    .getByRole('button', { name: 'Object tree and data window' })
    .click();
  const tree = page
    .getByRole('complementary', { name: 'Object tree panel' })
    .getByRole('tree', { name: 'Objects' });
  const emojiRow = tree.locator('[data-row="d:e"]');
  const iconRow = tree.locator('[data-row="d:i"]');
  await expect(emojiRow).toContainText('Emoji');
  await expect(iconRow).toContainText('Icon');
  await expect(emojiRow.getByRole('img', { name: '🚀' })).toHaveAttribute(
    'src',
    '/twemoji/1f680.svg',
  );
  await expect(iconRow.locator(`svg path[d="${iconOf(0xf062)?.[4]}"]`)).toHaveCount(1);
});

test('gives a Signpost an Emoji pin on its Style tab, its emoji picked from a list under its button', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async ({ bar, bars }) => [
    storedSignpost('s', bars[bar(0.5)] as Bar, 40, 'Hello!'),
  ]);
  expect((await shapeOf(page, 's')).signpost?.pin).toBeNull();
  await select(page, 's');
  await floating(page).getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog', { name: 'Signpost' });
  await expect(dialog).toBeVisible();
  // Its Style tab first and open, then Text, Coordinates and Visibility.
  await expect(dialog.getByRole('tab')).toHaveText(['Style', 'Text', 'Coordinates', 'Visibility']);
  await expect(dialog.getByRole('tab', { selected: true })).toHaveText('Style');
  const pin = dialog.getByRole('checkbox', { name: 'Emoji pin' });
  await expect(pin).not.toBeChecked();
  await pin.check();
  const button = dialog.getByRole('button', { name: 'Emoji', exact: true });
  // 🙂 at first (the Charting Library's Signpost: emoji 🙂, plate #2962FF).
  await expect(button.getByRole('img')).toHaveAttribute('alt', '🙂');
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await button.click();
  const picker = page.getByRole('dialog', { name: 'Emoji', exact: true });
  await expect(picker).toBeVisible();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  // The Emojis tab, 354 × 328, 4 px under its button, its left on the button's; the keys its.
  const at = await button.boundingBox();
  const box = await picker.boundingBox();
  if (!at || !box) throw new Error('No list');
  expect(box.width).toBe(354);
  expect(box.height).toBe(328);
  expect(box.x).toBeCloseTo(Math.round(at.x), 1);
  expect(box.y).toBeCloseTo(Math.round(at.y + at.height + 4), 1);
  await expect(picker.getByRole('tablist', { name: 'Emoji categories' })).toBeVisible();
  expect(await focusedName(page)).toBe(EMOJIS[0]);
  // Escape closes the list alone, the keys back on its button.
  await page.keyboard.press('Escape');
  await expect(picker).toBeHidden();
  await expect(dialog).toBeVisible();
  expect(await focusedName(page)).toBe('Emoji');
  // A press outside it closes it too.
  await button.click();
  await expect(picker).toBeVisible();
  await dialog.getByRole('tab', { name: 'Style' }).click();
  await expect(picker).toBeHidden();
  await expect(dialog).toBeVisible();
  // Picked, it's the pin's, and the list closes.
  await button.click();
  await pickEmoji(picker, '🚀');
  await expect(picker).toBeHidden();
  await expect(button.getByRole('img')).toHaveAttribute('alt', '🚀');
  expect(await focusedName(page)).toBe('Emoji');
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await expect(dialog).toHaveCount(0);
  await expect
    .poll(() => savedOf(market)[0]?.style.pin)
    .toEqual({ on: true, emoji: '🚀', plate: '#2962FF' });
  // On its pole: 8 px under its label, a ring of 1 and a plate 35 px round, on the pole's line.
  const signpost = (await shapeOf(page, 's')).signpost;
  const frame = signpost?.frame;
  const plate = signpost?.pin;
  if (!frame || !plate) throw new Error('No pin');
  expect(plate.radius).toBe(35);
  expect(plate.ring).toBe(1);
  expect(plate.centre.x).toBeCloseTo(signpost.pole[0]?.x ?? 0, 1);
  expect(plate.centre.y).toBeCloseTo(frame.bottom + 0.5 + 8 + 1 + 35, 1);
  // The Icons panel's Recently used has it: the two share their list.
  const panel = await openIcons(page);
  await expect(
    panel.getByRole('region', { name: 'Recently used' }).getByRole('button', { name: '🚀' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  // Off again, it's gone from the chart, its emoji and plate kept.
  await select(page, 's');
  await floating(page).getByRole('button', { name: 'Settings' }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('checkbox', { name: 'Emoji pin' }).uncheck();
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await expect
    .poll(() => savedOf(market)[0]?.style.pin)
    .toEqual({ on: false, emoji: '🚀', plate: '#2962FF' });
  expect((await shapeOf(page, 's')).signpost?.pin).toBeNull();
});

test('draws an emoji at three quarters of its size, turned with it, in device px at 2×', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async ({ bar, price, at }) => [
    storedGlyph('e', 'emoji', await at(bar(0.5), price(0.5))),
  ]);
  await hide(page, { bars: true });
  const centre = await centreOf(page, 'e');
  // Its picture loads once, then it's drawn.
  await expect
    .poll(async () => (await inkAround(page, centre, 40)).box.right, { timeout: 5_000 })
    .toBeGreaterThan(0);
  let ink = await inkAround(page, centre, 40);
  const middle = ink.device(centre);
  // 😀's face fills its picture: 30 px across for 40 (60 device px), round its centre.
  expect(ink.box.right - ink.box.left).toBeGreaterThanOrEqual(59);
  expect(ink.box.right - ink.box.left).toBeLessThanOrEqual(61);
  expect(ink.box.bottom - ink.box.top).toBeGreaterThanOrEqual(59);
  expect(ink.box.bottom - ink.box.top).toBeLessThanOrEqual(61);
  expect((ink.box.left + ink.box.right) / 2).toBeCloseTo(middle.x, 0);
  expect((ink.box.top + ink.box.bottom) / 2).toBeCloseTo(middle.y, 0);
  // Twemoji's colors: its face #FFCC4D at its forehead, its mouth #664500 under its middle
  // (1f600.svg: the face a circle of 18 in 36, the mouth's middle 10.5 under its centre).
  const FACE = hex('#FFCC4D');
  const MOUTH = hex('#664500');
  const unit = 60 / 36;
  expect(near(colorAt(ink.shown, middle.x, middle.y - 12 * unit), FACE)).toBe(true);
  expect(near(colorAt(ink.shown, middle.x, middle.y + 10.5 * unit), MOUTH)).toBe(true);
  // Turned a quarter, its top towards the right: its mouth to the left of its middle.
  const drawing = (await drawingsOf(page))[0] as Drawing;
  market.drawings.set(SYMBOL, [
    { ...drawing, glyph: drawing.glyph && { ...drawing.glyph, angle: 0 } },
  ]);
  await page.reload();
  await openChart(page);
  await expect.poll(async () => (await drawingsOf(page))[0]?.glyph?.angle).toBe(0);
  await hide(page, { bars: true });
  const turned = await centreOf(page, 'e');
  await expect
    .poll(async () => (await inkAround(page, turned, 40)).box.right, { timeout: 5_000 })
    .toBeGreaterThan(0);
  ink = await inkAround(page, turned, 40);
  const across = ink.device(turned);
  expect(near(colorAt(ink.shown, across.x - 10.5 * unit, across.y), MOUTH)).toBe(true);
  expect(near(colorAt(ink.shown, across.x + 12 * unit, across.y), FACE)).toBe(true);
  expect(near(colorAt(ink.shown, across.x, across.y + 10.5 * unit), MOUTH)).toBe(false);
});

test('draws an emoji as its picture comes in, after the chart has drawn it without', async ({
  page,
  market,
}) => {
  // Its picture held until the chart has drawn the emoji without it (nothing while it loads),
  // then let in: the emoji is drawn from it with nothing else done, no pointer moved and the
  // drawings not hidden and shown again. The chart draws again each second anyway (the
  // countdown's tick), so this can't tell the redraw a picture asks for from that one.
  const picture = await holdPicture(page, '1f600.svg');
  await withDrawings(page, market, async ({ bar, price, at }) => [
    storedGlyph('e', 'emoji', await at(bar(0.5), price(0.5))),
  ]);
  await hide(page, { bars: true });
  await page.mouse.move(1, 1);
  await expect.poll(() => picture.asked.times).toBeGreaterThan(0);
  const centre = await centreOf(page, 'e');
  await settle(page);
  expect(await faceDrawn(page, centre)).toBe(false);
  picture.release();
  await expect.poll(() => faceDrawn(page, centre), { timeout: 5_000 }).toBe(true);
});

test('draws an emoji as its picture comes in while a drawing is dragged among still ones', async ({
  page,
  market,
}) => {
  // From 12 drawings standing still round one being moved, the still ones are painted once into
  // a bitmap and copied at each frame (DrawingLayer, STILL_LAYERS_FROM). An emoji among them,
  // painted there before its picture came in, is painted again only because the bitmap's key
  // has the pictures' version in it: the drag is held still meanwhile, so nothing else changes.
  const picture = await holdPicture(page, '1f600.svg');
  let dragged = 0;
  const spot = await withDrawings(page, market, async ({ bar, price, at }) => {
    // Twelve lines low on the chart, the first to be dragged, and the emoji high over them.
    dragged = price(0.1);
    const lines: Drawing[] = [];
    for (let i = 0; i < 12; i++) {
      const { time, price: value } = await at(bar(0.2), price(0.1 + 0.02 * i));
      lines.push(newDrawing(`line-${i}`, 'horizontal-line', [{ time, price: value }]));
    }
    return [...lines, storedGlyph('e', 'emoji', await at(bar(0.7), price(0.75)))];
  });
  await hide(page, { bars: true });
  await expect.poll(() => picture.asked.times).toBeGreaterThan(0);
  const centre = await centreOf(page, 'e');
  // The first line taken and moved up a little, its button kept down.
  const from = await spot.at(spot.bar(0.2), dragged);
  await page.mouse.move(from.x, from.y, { steps: 4 });
  await page.mouse.down();
  await page.mouse.move(from.x, from.y - 20, { steps: 5 });
  await settle(page);
  expect(await faceDrawn(page, centre)).toBe(false);
  picture.release();
  await expect.poll(() => faceDrawn(page, centre), { timeout: 5_000 }).toBe(true);
  await page.mouse.up();
  const line = async () => (await drawingsOf(page)).find((drawing) => drawing.id === 'line-0');
  await expect.poll(async () => (await line())?.points[0]?.price).toBeGreaterThan(dragged);
});

test('draws an icon in its color, its em three quarters of its size, in device px at 2×', async ({
  page,
  market,
}) => {
  await withDrawings(page, market, async ({ bar, price, at }) => [
    storedGlyph('i', 'icon', await at(bar(0.5), price(0.5)), { icon: 0xf062 }, '#F23645'),
  ]);
  await hide(page, { bars: true });
  const centre = await centreOf(page, 'i');
  const ink = await inkAround(page, centre, 40);
  const entry = iconOf(0xf062);
  if (!entry) throw new Error('No arrow');
  const [, , , width, outline] = entry;
  // The arrow's own outline's box, in its glyph's units (512 high), measured by the browser.
  const bounds = await page.evaluate((d) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    svg.appendChild(path);
    document.body.appendChild(svg);
    const { x, y, width, height } = path.getBBox();
    svg.remove();
    return { x, y, width, height };
  }, outline);
  // Its em 30 px for 40 (60 device px), its box centred on its point.
  const scale = (0.75 * 40 * 2) / 512;
  const middle = ink.device(centre);
  const expected = {
    left: middle.x + (bounds.x - width / 2) * scale,
    top: middle.y + (bounds.y - 256) * scale,
    right: middle.x + (bounds.x + bounds.width - width / 2) * scale,
    bottom: middle.y + (bounds.y + bounds.height - 256) * scale,
  };
  for (const side of ['left', 'top', 'right', 'bottom'] as const) {
    expect(Math.abs(ink.box[side] - expected[side]), side).toBeLessThanOrEqual(1.5);
  }
  // Filled in its color, at full strength inside its shaft.
  expect(colorAt(ink.shown, middle.x, middle.y)).toEqual(hex('#F23645'));
  expect(colorAt(ink.shown, middle.x, middle.y + 20)).toEqual(hex('#F23645'));
});

test('draws a Signpost’s Emoji pin: a plate in its color on its pole, its emoji on it', async ({
  page,
  market,
}) => {
  const { candle } = await withDrawings(page, market, async ({ bar, bars }) => [
    storedSignpost('s', bars[bar(0.5)] as Bar, 60, 'Buy the dip', {
      on: true,
      emoji: '😀',
      plate: '#2962FF',
    }),
  ]);
  await hide(page, { bars: true });
  const signpost = (await shapeOf(page, 's')).signpost;
  const plate = signpost?.pin;
  if (!plate) throw new Error('No pin');
  // Its emoji 32 px across (64 device px), its picture loaded once.
  const unit = 64 / 36;
  await expect
    .poll(async () => {
      const ink = await inkAround(page, plate.centre, 40);
      const middle = ink.device(plate.centre);
      return near(colorAt(ink.shown, middle.x, middle.y - 12 * unit), hex('#FFCC4D'));
    })
    .toBe(true);
  const ink = await inkAround(page, plate.centre, 40);
  const middle = ink.device(plate.centre);
  const BLUE = hex('#2962FF');
  // The plate: 35 px round (70 device px), solid blue between its emoji and its edge.
  for (const [dx, dy] of [
    [0, 50],
    [50, 0],
    [-50, 0],
    [36, 36],
  ] as const) {
    expect(colorAt(ink.shown, middle.x + dx, middle.y + dy), `${dx}, ${dy}`).toEqual(BLUE);
  }
  // Its edge 70 device px from its centre, its ring the chart's background beyond it.
  let edge = 0;
  for (let dx = 0; dx < 80; dx++) {
    if (near(colorAt(ink.shown, middle.x + dx, middle.y), BLUE, 8)) edge = dx;
  }
  expect(Math.abs(edge + 1 - 70)).toBeLessThanOrEqual(1);
  // 😀's face at its forehead and its mouth under its middle; the plate over its pole above it.
  expect(near(colorAt(ink.shown, middle.x, middle.y - 12 * unit), hex('#FFCC4D'))).toBe(true);
  expect(near(colorAt(ink.shown, middle.x, middle.y + 10.5 * unit), hex('#664500'))).toBe(true);
  expect(near(colorAt(ink.shown, middle.x, middle.y - 33 * 2), BLUE)).toBe(true);
  // The pole on down from the plate to its bar.
  const on = await candle(
    (await chartBars(page)).findIndex((b) => b.time === savedOf(market)[0]?.points[0]?.time),
  );
  const below = await inkAround(
    page,
    { x: plate.centre.x, y: (plate.centre.y + 36 + on.high) / 2 },
    6,
  );
  expect(below.box.right).toBeGreaterThan(0);
});

test('placing, sizing and panning among fifty emojis and fifty icons keeps every task short', {
  tag: '@speed',
}, async ({ page, market }) => {
  const { bar, price, at } = await withDrawings(page, market, async ({ bar, price, at }) => {
    const many: Drawing[] = [];
    for (let i = 0; i < 100; i++) {
      const spot = await at(bar(0.05 + (i % 25) / 28), price(0.15 + Math.floor(i / 25) * 0.2));
      many.push(
        i % 2 === 0
          ? storedGlyph(`e${i}`, 'emoji', spot, {
              emoji: EMOJIS[i * 17] ?? '😀',
              size: 30 + (i % 5) * 10,
            })
          : storedGlyph(`i${i}`, 'icon', spot, {
              icon: ICONS[i] ?? 0xf118,
              size: 30 + (i % 5) * 10,
            }),
      );
    }
    return many;
  });
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(100);
  const stored = new Set(savedOf(market).map((d) => d.id));
  await page.evaluate(() => {
    const tasks: number[] = [];
    (window as unknown as { tasks: number[] }).tasks = tasks;
    new PerformanceObserver((entries) => {
      for (const entry of entries.getEntries()) tasks.push(entry.duration);
    }).observe({ type: 'longtask' });
  });
  /** The long tasks since the last call, in ms. */
  const longTasks = () =>
    page.evaluate(() => (window as unknown as { tasks: number[] }).tasks.splice(0));
  // The panel opened, its list sent to its last category and back, and an emoji picked, with no
  // task near the seconds its list held the page for while it drew every emoji (docs/SPEC.md
  // §11): drawn by rows since, its open takes one task of 100 to 145 ms in React's development
  // build, which the tests run, in the cloud's Chromium (20 December 2026).
  const panel = await openIcons(page);
  const head = panel.getByRole('tablist', { name: 'Emoji categories' });
  for (const name of ['Flags', 'Smiles & People']) {
    await head.getByRole('tab', { name, exact: true }).click();
    await expect
      .poll(() =>
        listOf(panel).evaluate((box) =>
          [...box.querySelectorAll('img')].every((img) => img.complete),
        ),
      )
      .toBe(true);
  }
  await pickEmoji(panel, '🚀');
  await expect(panel).toBeHidden();
  await settle(page);
  const opening = await longTasks();
  test.info().annotations.push({ type: 'panel tasks', description: opening.join(', ') || 'none' });
  expect(Math.max(0, ...opening), `panel tasks: ${opening.join(', ')}`).toBeLessThan(250);
  // The emoji placed; its handle dragged.
  const spot = await at(bar(0.52), price(0.92));
  await clickAt(page, spot);
  await expect.poll(() => savedOf(market).length).toBe(101);
  const id = savedOf(market).find((d) => !stored.has(d.id))?.id;
  const handle = (await shapeOf(page, id ?? '')).shownHandles[0] as Pt;
  await dragFrom(page, handle, { x: handle.x + 40, y: handle.y - 40 });
  await expect
    .poll(() => savedOf(market).find((d) => d.id === id)?.glyph?.size)
    .toBeGreaterThan(40);
  // The chart panned with them all on it, from between two of their rows.
  const from = await at(bar(0.3), price(0.45));
  await dragFrom(page, from, { x: from.x + 300, y: from.y });
  await settle(page);
  const tasks = await page.evaluate(() => (window as unknown as { tasks: number[] }).tasks);
  test.info().annotations.push({ type: 'long tasks', description: tasks.join(', ') || 'none' });
  expect(Math.max(0, ...tasks), `long tasks: ${tasks.join(', ')}`).toBeLessThan(100);
});
