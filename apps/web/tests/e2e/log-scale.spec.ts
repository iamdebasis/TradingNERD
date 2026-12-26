import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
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
  dispatchWheel,
  expect,
  indexAtX,
  LAST_DAY,
  MAC,
  openChart,
  paneOrigin,
  settle,
  test,
} from './fixtures';

/**
 * The logarithmic price scale, milestone D7f (docs/SPEC.md §4.50, §5.8, §6.28, §7.8): the gear
 * under the price scale, its menu, which a right-click on the scale opens too, and the A and L over
 * its foot while the pointer is on it, compared with the user's screenshot of TradingView
 * (docs/reference/01) or held to the sizes measured on its Help Center's images; the scale turned
 * logarithmic by each of them and by ⌥L, and what our gestures, Zoom In and Zoom Out do on it;
 * the choice kept; "Fib levels based on log scale", and the alerts on such levels.
 */

const SYMBOL = 'BINANCE:XRPUSDT';
const AUTO = 'Auto (fits data to screen)';
const LOG = 'Logarithmic';
const OPTION = 'Fib levels based on log scale';
/** The shortcuts as each platform's menus write them. */
const [RESET_KEYS, LOG_KEYS] = MAC ? ['⌥ R', '⌥ L'] : ['Alt + R', 'Alt + L'];

interface Pt {
  x: number;
  y: number;
}

type Box = Pt & { width: number; height: number };
type Gray = [number, number, number];

interface LogDebug {
  drawings: Drawing[];
  alertMarks: { level: number | null; y: number; state: string }[];
  shapes: {
    id: string;
    levels:
      | { index: number; price: number | null; ends: [Pt, Pt]; label: { value: string } | null }[]
      | null;
  }[];
}

type DebugWindow = {
  __tradingNerd?: {
    chart: { debugDrawings(): LogDebug; selectDrawings(ids: string[]): void } | null;
  };
};

const debugOf = (page: Page) =>
  page.evaluate(() => {
    const chart = (window as unknown as DebugWindow).__tradingNerd?.chart;
    if (!chart) throw new Error('The chart is not mounted');
    return chart.debugDrawings();
  });

const chartOf = (page: Page) => page.getByRole('main', { name: 'Chart' });
const gearOf = (page: Page) => chartOf(page).getByRole('button', { name: 'Price scale' });
const modeOf = (page: Page, name: string) =>
  chartOf(page).getByRole('button', { name, exact: true });
const menuOf = (page: Page) => page.getByRole('menu', { name: 'Price scale' });
const optionOf = (page: Page, name: string) =>
  menuOf(page).getByRole('menuitemcheckbox', {
    name: new RegExp(`^${name.replace(/[()]/g, '\\$&')}`),
  });

/** The chart open, its state and where its pane starts on the page. */
async function open(page: Page) {
  await openChart(page);
  await settle(page);
  const state = await chartState(page);
  const origin = await paneOrigin(page);
  /** A page point on the price scale, `y` px down it. */
  const onScale = (y: number): Pt => ({
    x: origin.x + state.paneWidth + state.priceAxisWidth / 2,
    y: origin.y + y,
  });
  return { state, origin, onScale };
}

/** Turns the scale logarithmic with ⌥L, and waits for it. */
async function goLog(page: Page): Promise<void> {
  await page.keyboard.press('Alt+KeyL');
  await expect.poll(async () => (await chartState(page)).logScale).toBe(true);
  await settle(page);
}

const yOf = async (page: Page, price: number) => {
  const y = await chartCall<number | null>(page, 'priceToY', price);
  if (y === null) throw new Error(`${price} is not on the scale`);
  return y;
};
const priceAt = async (page: Page, y: number) => {
  const price = await chartCall<number | null>(page, 'yToPrice', y);
  if (price === null) throw new Error(`No price at ${y}`);
  return price;
};

const boxOf = async (locator: Locator): Promise<Box> => {
  const box = await locator.boundingBox();
  if (!box) throw new Error('not visible');
  return box;
};

/** A 2× shot of a box of whole CSS px, and the color of a device px in it. */
async function shotOf(page: Page, clip: Box) {
  const png = PNG.sync.read(await page.screenshot({ clip }));
  const at = (x: number, y: number): Gray => {
    const i = (y * png.width + x) * 4;
    return [png.data[i] ?? 0, png.data[i + 1] ?? 0, png.data[i + 2] ?? 0];
  };
  return { png, at };
}

const gray = (level: number): Gray => [level, level, level];

test('puts TradingView’s gear in the corner under the price scale, both lit with the pointer on it (docs/reference/01)', async ({
  page,
}) => {
  const { state, origin } = await open(page);
  await page.mouse.move(0, 0);
  const gear = await boxOf(gearOf(page));
  // The corner: as wide as the scale, in the time scale's row under the pane.
  expect(gear).toEqual({
    x: origin.x + state.paneWidth,
    y: origin.y + state.paneHeight,
    width: state.priceAxisWidth,
    height: 28,
  });
  const icon = await boxOf(gearOf(page).locator('svg'));
  expect([icon.width, icon.height]).toEqual([15, 13]);
  const clip = { x: Math.floor(icon.x), y: icon.y, width: 16, height: 13 };
  const reference = PNG.sync.read(
    readFileSync(
      fileURLToPath(new URL('../../../../docs/reference/01-chart-layout.png', import.meta.url)),
    ),
  );
  // Theirs starts at 2536, 1880 device px. CSS pixel by CSS pixel, each the mean of its four, as
  // icons.spec.ts compares slanted edges.
  const mean = (at: (x: number, y: number) => number, x: number, y: number) =>
    (at(x, y) + at(x + 1, y) + at(x, y + 1) + at(x + 1, y + 1)) / 4;
  const theirs = (x: number, y: number) =>
    reference.data[((1880 + y) * reference.width + 2536 + x) * 4 + 1] ?? 0;
  const off = Math.round((icon.x - clip.x) * 2);
  const { at } = await shotOf(page, clip);
  let total = 0;
  for (let y = 0; y < 26; y += 2) {
    for (let x = 0; x < 30; x += 2) {
      total += Math.abs(mean((px, py) => at(px + off, py)[1], x, y) - mean(theirs, x, y));
    }
  }
  // 3.2 as it is: theirs was drawn with four samples a pixel (icons.spec.ts), and the gear is
  // nearly all slants and a circle.
  expect(total / (15 * 13)).toBeLessThan(3.6);

  // Lit: the corner and the whole scale, and as before once the pointer has left. Sampled where
  // next to nothing is written: the corner's edge, and the scale's left edge from end to end.
  const corner = { x: gear.x + 2, y: gear.y + 2, width: 4, height: 4 };
  const edge = { x: gear.x + 1, y: origin.y, width: 1, height: state.paneHeight };
  /** The commonest gray in a box, and how much of the box it is. */
  const level = async (box: Box) => {
    const { png } = await shotOf(page, box);
    const seen = new Map<number, number>();
    for (let i = 1; i < png.data.length; i += 4) {
      const value = png.data[i] ?? 0;
      seen.set(value, (seen.get(value) ?? 0) + 1);
    }
    const [[value, count] = [0, 0]] = [...seen].sort((a, b) => b[1] - a[1]);
    expect(count / (png.data.length / 4), 'one gray').toBeGreaterThan(0.9);
    return value;
  };
  expect(await level(corner)).toBe(0x0f);
  await gearOf(page).hover();
  expect(await level(corner)).toBe(0x2e);
  expect(await level(edge)).toBe(0x1f);
  // A and L are the scale's own: not shown from its gear.
  await expect(modeOf(page, LOG)).toHaveCount(0);
  await page.mouse.move(0, 0);
  expect(await level(corner)).toBe(0x0f);
  expect(await level(edge)).toBe(0x0f);
});

test('shows A and L over the scale’s foot while the pointer is on it, in TradingView’s sizes, and they work', async ({
  page,
}) => {
  const { state, origin, onScale } = await open(page);
  const [auto, log] = [modeOf(page, AUTO), modeOf(page, LOG)];
  await page.mouse.move(origin.x + 300, origin.y + 300);
  await expect(auto).toHaveCount(0);
  const spot = onScale(300);
  await page.mouse.move(spot.x, spot.y);
  await expect(auto).toHaveAttribute('title', AUTO);
  await expect(log).toHaveAttribute('title', LOG);
  await expect(auto).toHaveAttribute('aria-pressed', 'true');
  await expect(log).toHaveAttribute('aria-pressed', 'false');
  // 20 × 22 px each, 4 px apart, the pair in the scale's middle, 4 px over the pane's end.
  const [a, l] = [await boxOf(auto), await boxOf(log)];
  const left = origin.x + state.paneWidth + (state.priceAxisWidth - 44) / 2;
  const top = origin.y + state.paneHeight - 26;
  expect(a).toEqual({ x: left, y: top, width: 20, height: 22 });
  expect(l).toEqual({ x: left + 24, y: top, width: 20, height: 22 });
  // A on: #F2F2F2 with a dark letter; L off: the chart's background in a #2E2E2E edge, its letter
  // light. Between and beside them the background, whatever the scale writes there.
  const { at } = await shotOf(page, {
    x: Math.floor(left) - 4,
    y: top - 4,
    width: 53,
    height: 30,
  });
  const x0 = Math.round((left - Math.floor(left) + 4) * 2);
  expect(at(x0 + 8, 8 + 22)).toEqual(gray(0xf2));
  expect(at(x0 + 48, 8 + 22)).toEqual(gray(0x2e));
  expect(at(x0 + 56, 8 + 22)).toEqual(gray(0x0f));
  for (const [x, y] of [
    [x0 + 44, 30],
    [x0 - 4, 30],
    [x0 + 20, 3],
    [x0 + 20, 56],
  ] as const) {
    expect(at(x, y), `${x}, ${y}`).toEqual(gray(0x0f));
  }
  /** The letter's box in a button, in device px from the button's own corner, by its color. */
  const letter = (from: number, isInk: (level: number) => boolean) => {
    const xs: number[] = [];
    const ys: number[] = [];
    for (let y = 6; y < 38; y++) {
      for (let x = 6; x < 34; x++) {
        if (!isInk(at(from + x, 8 + y)[1])) continue;
        xs.push(x);
        ys.push(y);
      }
    }
    return { top: Math.min(...ys), height: Math.max(...ys) + 1 - Math.min(...ys), ink: xs.length };
  };
  // Capitals of 14 px text: 10 px high, in the button's middle.
  for (const box of [
    letter(x0, (level) => level < 0x80),
    letter(x0 + 48, (level) => level > 0x80),
  ]) {
    expect(box.ink).toBeGreaterThan(20);
    expect(Math.abs(box.height - 20)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.top + box.height / 2 - 22)).toBeLessThanOrEqual(2);
  }

  // Under the pointer: the one on #DBDBDB, the one off filled #2E2E2E.
  for (const [button, level] of [
    [auto, 0xdb],
    [log, 0x2e],
  ] as const) {
    await button.hover();
    const { x, y } = await boxOf(button);
    const lit = await shotOf(page, { x: Math.ceil(x), y, width: 19, height: 22 });
    expect(lit.at(10, 10)).toEqual(gray(level));
  }

  // L: logarithmic, still fitting the bars; again, regular.
  await log.click();
  await expect(log).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await chartState(page)).logScale).toBe(true);
  expect((await chartState(page)).autoScale).toBe(true);
  await log.click();
  await expect.poll(async () => (await chartState(page)).logScale).toBe(false);
  // A goes off with the library's own drag of the scale, and with a click; and on with either.
  await page.mouse.move(spot.x, spot.y);
  await page.mouse.down();
  for (let i = 1; i <= 5; i++) {
    await page.mouse.move(spot.x, spot.y + 10 * i);
    await settle(page);
  }
  await page.mouse.up();
  await expect(auto).toHaveAttribute('aria-pressed', 'false');
  await auto.click();
  await expect(auto).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await chartState(page)).autoScale).toBe(true);
  await auto.click();
  await expect(auto).toHaveAttribute('aria-pressed', 'false');
  await page.mouse.dblclick(spot.x, spot.y);
  await expect(auto).toHaveAttribute('aria-pressed', 'true');

  // The wheel over them is the scale's, between them too.
  const span = async () => {
    const { priceRange } = await chartState(page);
    return priceRange ? priceRange.to - priceRange.from : 0;
  };
  const before = await span();
  await page.mouse.move(l.x + 10, l.y + 11);
  await page.mouse.wheel(0, -200);
  await expect.poll(span).toBeLessThan(before * 0.95);
  expect((await chartState(page)).logicalRange).toEqual(state.logicalRange);
  // Off the scale they go, onto the chart or straight out of it.
  await page.mouse.move(origin.x + 300, origin.y + 300);
  await expect(auto).toHaveCount(0);
  await page.mouse.move(spot.x, spot.y);
  await expect(auto).toHaveCount(1);
  await page.mouse.move(2, 2);
  await expect(auto).toHaveCount(0);
});

test('opens the scale’s menu from the gear or a right-click on the scale, its rows as TradingView’s', async ({
  page,
}) => {
  const { state, origin, onScale } = await open(page);
  await gearOf(page).click();
  const menu = menuOf(page);
  const rows = () =>
    menu.locator(':scope > *').evaluateAll((list) =>
      list.map((row) => {
        if (row.tagName === 'HR') return '-';
        const ticked = row.getAttribute('aria-checked');
        const tick = ticked === 'true' ? '✓ ' : '';
        return (
          tick +
          [...row.querySelectorAll('span')]
            .map((s) => s.textContent)
            .join(' ')
            .trim()
        );
      }),
    );
  expect(await rows()).toEqual([`✓ ${AUTO}`, '-', '✓ Regular', `${LOG} ${LOG_KEYS}`]);
  // Over the time scale's row, 1 px clear of it, its right edge the scale's.
  const box = await boxOf(menu);
  expect(box.x + box.width).toBe(origin.x + state.paneWidth + state.priceAxisWidth);
  expect(box.y + box.height).toBe(origin.y + state.paneHeight - 1);
  // A ticked row has its ✓ in the icons' column, and isn't filled: the menu's own #1F1F1F.
  await page.mouse.move(0, 0);
  const auto = await boxOf(optionOf(page, AUTO));
  const row = await shotOf(page, { x: auto.x, y: auto.y, width: 42, height: auto.height });
  expect(row.at(4, 4)).toEqual(gray(0x1f));
  let ink = 0;
  for (let y = 0; y < 64; y++) for (let x = 24; x < 80; x++) if (row.at(x, y)[1] > 125) ink++;
  expect(ink).toBeGreaterThan(40);
  await optionOf(page, LOG).click();
  await expect(menu).toBeHidden();
  await expect.poll(async () => (await chartState(page)).logScale).toBe(true);
  // A logarithmic scale isn't a reason to reset it (Charting Library, Price Scale).
  await gearOf(page).click();
  expect(await rows()).toEqual([`✓ ${AUTO}`, '-', 'Regular', `✓ ${LOG} ${LOG_KEYS}`]);
  await optionOf(page, AUTO).click();
  await expect.poll(async () => (await chartState(page)).autoScale).toBe(false);
  await gearOf(page).click();
  await expect(menu).toBeVisible();
  await gearOf(page).click(); // its own press closes it
  await expect(menu).toBeHidden();

  // At a right-click on the scale, with A and L still there; off, Auto brings the Reset row.
  const spot = onScale(200);
  await page.mouse.click(spot.x, spot.y, { button: 'right' });
  await expect(menu).toBeVisible();
  expect(await rows()).toEqual([
    `Reset price scale ${RESET_KEYS}`,
    '-',
    AUTO,
    '-',
    'Regular',
    `✓ ${LOG} ${LOG_KEYS}`,
  ]);
  expect((await boxOf(menu)).y).toBeCloseTo(spot.y, 0);
  await page.mouse.move(origin.x + 300, origin.y + 100);
  await expect(modeOf(page, LOG)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(modeOf(page, LOG)).toHaveCount(0);
  await page.mouse.click(spot.x, spot.y, { button: 'right' });
  await menu.getByRole('menuitem', { name: 'Reset price scale' }).click();
  await expect.poll(async () => (await chartState(page)).autoScale).toBe(true);
  expect((await chartState(page)).logScale).toBe(true);
  await gearOf(page).click();
  await optionOf(page, 'Regular').click();
  await expect.poll(async () => (await chartState(page)).logScale).toBe(false);
  // Chosen again it stays: it's the scale's kind, not an option on and off.
  await gearOf(page).click();
  await optionOf(page, 'Regular').click();
  await expect(menu).toBeHidden();
  await settle(page);
  expect((await chartState(page)).logScale).toBe(false);
  // Beside the pane alone: not under it, on the time scale.
  await page.mouse.click(origin.x + 300, origin.y + state.paneHeight + 14, { button: 'right' });
  await expect(menu).toBeHidden();
});

test('draws the reset arrow at TradingView’s size (its Help Center’s image of March 2025)', async ({
  page,
}) => {
  const { onScale } = await open(page);
  const spot = onScale(200);
  await dispatchWheel(page, (await chartState(page)).paneWidth + 20, 200, [{ deltaY: -100 }]);
  await expect.poll(async () => (await chartState(page)).autoScale).toBe(false);
  await page.mouse.click(spot.x, spot.y, { button: 'right' });
  const row = menuOf(page).getByRole('menuitem', { name: 'Reset price scale' });
  await expect(row).toBeVisible();
  await page.mouse.move(0, 0);
  const icon = await boxOf(row.locator('svg'));
  expect([icon.width, icon.height]).toEqual([28, 28]);
  const clip = { x: Math.floor(icon.x), y: Math.floor(icon.y), width: 29, height: 29 };
  const { at } = await shotOf(page, clip);
  // The menu's first row, it's lit as the menu opens: the ink is counted from its own background.
  const back = at(1, 1)[1];
  const [ox, oy] = [(icon.x - clip.x) * 2, (icon.y - clip.y) * 2].map(Math.round) as [
    number,
    number,
  ];
  const xs: number[] = [];
  const ys: number[] = [];
  let ink = 0;
  for (let y = 0; y < 56; y++) {
    for (let x = 0; x < 56; x++) {
      const cover = (at(ox + x, oy + y)[1] - back) / (0xdb - back);
      ink += Math.max(0, cover) / 4;
      if (cover < 0.5) continue;
      xs.push(x / 2);
      ys.push(y / 2);
    }
  }
  // Theirs: from 5.6 to 23.2 across and 3.2 to 24 down, 52 to 57 px of ink by how black its
  // black is; measured on an image at 1.25×, so to within one of its pixels, 0.8 px.
  const edges = [Math.min(...xs), Math.min(...ys), Math.max(...xs) + 0.5, Math.max(...ys) + 0.5];
  [5.6, 3.2, 23.2, 24].forEach((edge, i) => {
    expect(Math.abs((edges[i] ?? 0) - edge), `edge ${i}: ${edges[i]}`).toBeLessThanOrEqual(0.8);
  });
  expect(Math.abs(ink / 55 - 1)).toBeLessThan(0.1);
});

test('spaces prices by their ratios on the logarithmic scale, and keeps the prices at its ends with Auto off', async ({
  page,
}) => {
  await open(page);
  const even = async () => {
    // Three prices, each as far above the last: on a regular scale evenly apart.
    const [a, b, c] = [await yOf(page, 1), await yOf(page, 1.5), await yOf(page, 2)];
    return (a - b) / (b - c);
  };
  expect(await even()).toBeCloseTo(1, 6);
  await goLog(page);
  // By their ratios: log 1.5 to log 2 − log 1.5 (the offset of 0.0001 or less moves it by less).
  expect(await even()).toBeCloseTo(Math.log(1.5) / Math.log(2 / 1.5), 3);
  const state = await chartState(page);
  expect(state.autoScale).toBe(true);
  // Fitting the bars shown: the highest and lowest stay inside, near the ends.
  const bars = (await chartBars(page)).slice(Math.max(0, Math.ceil(state.logicalRange?.from ?? 0)));
  expect(await yOf(page, Math.max(...bars.map((bar) => bar.high)))).toBeGreaterThan(0);
  expect(await yOf(page, Math.min(...bars.map((bar) => bar.low)))).toBeLessThan(state.paneHeight);

  // With Auto off, both ways, the prices at the ends stay where they are.
  await dispatchWheel(page, state.paneWidth + 20, 300, [{ deltaY: 100 }, { deltaY: 100 }]);
  await expect.poll(async () => (await chartState(page)).autoScale).toBe(false);
  await settle(page);
  const ends = async () => (await chartState(page)).priceRange ?? { from: 0, to: 0 };
  const before = await ends();
  for (const log of [false, true, false]) {
    await page.keyboard.press('Alt+KeyL');
    await expect.poll(async () => (await chartState(page)).logScale).toBe(log);
    await settle(page);
    const after = await ends();
    expect(after.from, `log ${log}`).toBeCloseTo(before.from, 3);
    expect(after.to, `log ${log}`).toBeCloseTo(before.to, 3);
    expect((await chartState(page)).autoScale).toBe(false);
  }
});

test('⌥L is off while typing, and the wheel, a drag and the keys work on a logarithmic scale as on a regular one', async ({
  page,
}) => {
  const { state, origin } = await open(page);
  await goLog(page);
  // The wheel over the scale: around its range's middle, a tenth closer in the scale's own units.
  const shown = (await chartState(page)).priceRange ?? { from: 0, to: 0 };
  const center = ((await yOf(page, shown.from)) + (await yOf(page, shown.to))) / 2;
  const half = 300;
  const middle = await priceAt(page, center);
  const [high, low] = [await priceAt(page, center - half), await priceAt(page, center + half)];
  await dispatchWheel(page, state.paneWidth + 20, 300, [{ deltaY: -100 }]);
  await settle(page);
  expect((await chartState(page)).autoScale).toBe(false);
  expect(await yOf(page, middle)).toBeCloseTo(center, 0);
  expect(await yOf(page, high)).toBeCloseTo(center - half * 1.1, 0);
  expect(await yOf(page, low)).toBeCloseTo(center + half * 1.1, 0);

  // Dragging the chart: the price under the pointer stays there, and one above it as far away.
  const under = await priceAt(page, 400);
  const above = await priceAt(page, 250);
  await page.mouse.move(origin.x + 400, origin.y + 400);
  await page.mouse.down();
  // The library's own drag, Auto being off: it starts once the pointer has gone 5 px, and moves the
  // prices from the move after that one, here 6 px down.
  for (const y of [405, 406, 430, 460, 490, 520, 460]) {
    await page.mouse.move(origin.x + 400, origin.y + y);
    await settle(page);
    expect(Math.abs((await yOf(page, under)) - Math.max(400, y - 6)), `at ${y}`).toBeLessThan(1);
  }
  await page.mouse.up();
  expect((await yOf(page, under)) - (await yOf(page, above))).toBeCloseTo(150, 0);
  // With Auto on it's ours (verticalDrag.ts), and turns it off.
  await page.keyboard.press('Alt+KeyR');
  await expect.poll(async () => (await chartState(page)).autoScale).toBe(true);
  await settle(page);
  const fitted = await priceAt(page, 400);
  await page.mouse.down();
  for (const y of [410, 430, 460, 490]) {
    await page.mouse.move(origin.x + 400, origin.y + y - 60);
    await settle(page);
  }
  await page.mouse.up();
  expect((await chartState(page)).autoScale).toBe(false);
  expect(Math.abs((await yOf(page, fitted)) - 370)).toBeLessThan(1);

  // ⌥R: its auto-scale back, the scale still logarithmic.
  await page.keyboard.press('Alt+KeyR');
  await expect.poll(async () => (await chartState(page)).autoScale).toBe(true);
  expect((await chartState(page)).logScale).toBe(true);

  // Typing: the keys are the field's.
  await page.getByRole('banner').getByRole('button', { name: 'Indicators', exact: true }).click();
  await page.keyboard.press('Alt+KeyL');
  await settle(page);
  expect((await chartState(page)).logScale).toBe(true);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Alt+KeyL');
  await expect.poll(async () => (await chartState(page)).logScale).toBe(false);
});

test('zooms into an area on a logarithmic scale, and back, whichever the scale is by then', async ({
  page,
}) => {
  const { state, origin } = await open(page);
  await goLog(page);
  const zoomIn = page.getByRole('button', { name: 'Zoom In', exact: true });
  const zoomOut = page.getByRole('button', { name: 'Zoom Out', exact: true });
  const drag = async () => {
    await zoomIn.click();
    await page.mouse.move(origin.x + 400, origin.y + 250, { steps: 2 });
    await page.mouse.down();
    await page.mouse.move(origin.x + 700, origin.y + 500, { steps: 6 });
    await page.mouse.up();
    await settle(page);
  };
  const [high, low] = [await priceAt(page, 250), await priceAt(page, 500)];
  const range = state.logicalRange;
  if (!range) throw new Error('No range');
  await drag();
  const shown = await chartState(page);
  expect(shown.autoScale).toBe(false);
  expect(await yOf(page, high)).toBeCloseTo(0, 0);
  expect(await yOf(page, low)).toBeCloseTo(shown.paneHeight - 1, 0);
  if (!shown.logicalRange) throw new Error('No range');
  expect(indexAtX(shown.logicalRange, shown.paneWidth, 0)).toBeCloseTo(
    indexAtX(range, state.paneWidth, 400),
    1,
  );
  // A second step and back to the first one's prices, the range's ends where they were: on the
  // logarithmic scale, then with the scale turned regular in between.
  const stepBack = async () => {
    await zoomOut.click();
    await settle(page);
    const back = (await chartState(page)).priceRange;
    expect(back?.from).toBeCloseTo(shown.priceRange?.from ?? 0, 1);
    expect(back?.to).toBeCloseTo(shown.priceRange?.to ?? 0, 1);
  };
  await drag();
  await stepBack();
  await drag();
  await page.keyboard.press('Alt+KeyL');
  await expect.poll(async () => (await chartState(page)).logScale).toBe(false);
  await stepBack();
  await zoomOut.click();
  await settle(page);
  expect((await chartState(page)).autoScale).toBe(true);
  await expect(zoomOut).toHaveCount(0);
});

test('keeps the logarithmic scale for every symbol and across a reload, the indicators’ own panes regular', async ({
  page,
}) => {
  await open(page);
  await goLog(page);
  const add = async (name: string) => {
    await page.getByRole('banner').getByRole('button', { name: 'Indicators', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Indicators, metrics, and strategies' });
    await dialog.getByRole('option', { name }).click();
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toBeHidden();
  };
  await add('Relative Strength Index');
  const scales = async () => (await chartState(page)).panes.map((pane) => pane.logScale);
  await expect.poll(scales).toEqual([true, false]);
  await page.reload();
  await openChart(page);
  await expect.poll(scales).toEqual([true, false]);
  await page
    .getByRole('complementary', { name: 'Watchlist' })
    .getByRole('button', { name: 'LINKUSDT', exact: true })
    .click();
  await expect(page.getByRole('banner')).toContainText('LINKUSDT');
  await expect.poll(scales).toEqual([true, false]);
  // The gear and its menu are the candles' scale's, under it, the indicator's pane between.
  await gearOf(page).click();
  await expect(optionOf(page, LOG)).toHaveAttribute('aria-checked', 'true');
});

// ---- "Fib levels based on log scale" ----

/** A Fib tool as the gateway would hold it, at bars and prices of the chart's history. */
async function stored(
  page: Page,
  id: string,
  tool: DrawingTool,
  points: [number, number][],
  change: (style: DrawingStyle) => void = () => {},
): Promise<Drawing> {
  const bars = await chartBars(page);
  const drawing = newDrawing(
    id,
    tool,
    points.map(([bar, price]) => ({ time: (bars[bar] as Bar).time, price })),
  );
  change(drawing.style);
  return drawing;
}

/** The chart opened again on these drawings, kept by the fake gateway. */
async function seed(page: Page, market: { drawings: Map<string, Drawing[]> }, list: Drawing[]) {
  market.drawings.set(SYMBOL, list);
  await page.reload();
  await openChart(page);
  await expect.poll(async () => (await debugOf(page)).drawings.length).toBe(list.length);
  await settle(page);
}

const select = (page: Page, id: string) =>
  page.evaluate(
    (ids) => (window as unknown as DebugWindow).__tradingNerd?.chart?.selectDrawings(ids),
    [id],
  );
const floating = (page: Page) => page.getByRole('toolbar', { name: 'Drawing toolbar' });

const rowOf = (drawing: Drawing, coeff: number) =>
  drawing.style.levels.findIndex((level) => level.coeff === coeff);

/** A drawing's level as it's drawn: its y in the pane, its price and its label. */
async function levelOf(page: Page, drawing: Drawing, coeff: number) {
  const shape = (await debugOf(page)).shapes.find((s) => s.id === drawing.id);
  const level = shape?.levels?.find((item) => item.index === rowOf(drawing, coeff));
  if (!level) throw new Error(`Level ${coeff} of ${drawing.id} isn't shown`);
  return { y: level.ends[0].y, price: level.price ?? Number.NaN, label: level.label?.value };
}

test('bases a retracement’s and an extension’s levels on the logarithmic scale by their option, greyed on a regular one', async ({
  page,
  market,
}) => {
  await openChart(page);
  const last = (await chartBars(page)).length - 1;
  const fib = await stored(page, 'f', 'fib-retracement', [
    [last - 60, 1],
    [last - 30, 2.25],
  ]);
  const extension = await stored(page, 'e', 'trend-based-fib-extension', [
    [last - 90, 1],
    [last - 80, 1.44],
    [last - 70, 1.2],
  ]);
  await seed(page, market, [fib, extension]);
  const openSettings = async (id: string, name: string) => {
    await select(page, id);
    await floating(page).getByRole('button', { name: 'Settings' }).click();
    const dialog = page.getByRole('dialog', { name });
    await expect(dialog).toBeVisible();
    return dialog;
  };
  // Regular: greyed, off, its words faint.
  let dialog = await openSettings('f', 'Fib retracement');
  await expect(dialog.getByRole('checkbox', { name: OPTION })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  expect((await levelOf(page, fib, 0.5)).price).toBeCloseTo(1.625, 9);

  // Logarithmic: still even in price until the option is on, then halfway up the pane between its
  // points: √(1 × 2.25) = 1.5.
  await goLog(page);
  expect((await levelOf(page, fib, 0.5)).price).toBeCloseTo(1.625, 9);
  dialog = await openSettings('f', 'Fib retracement');
  const option = dialog.getByRole('checkbox', { name: OPTION });
  await expect(option).toBeEnabled();
  await expect(option).not.toBeChecked();
  await option.check();
  await expect.poll(async () => (await levelOf(page, fib, 0.5)).label).toBe('0.5 (1.5000)');
  const [zero, half, one] = [
    await levelOf(page, fib, 0),
    await levelOf(page, fib, 0.5),
    await levelOf(page, fib, 1),
  ];
  expect(half.y).toBeCloseTo((zero.y + one.y) / 2, 6);
  expect(half.price).toBeCloseTo(1.5, 3);
  expect([zero.price, one.price].map((price) => price.toFixed(4))).toEqual(['2.2500', '1.0000']);
  const far = await levelOf(page, fib, 1.618);
  expect(far.price).toBeCloseTo(2.25 * (1 / 2.25) ** 1.618, 3);
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await expect
    .poll(() => market.drawings.get(SYMBOL)?.find((d) => d.id === 'f')?.style.fib.logScale)
    .toBe(true);
  // An extension's, from its third point: 1.2 × 1.44 at its 1.
  dialog = await openSettings('e', 'Trend-based fib extension');
  await dialog.getByRole('checkbox', { name: OPTION }).check();
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await expect.poll(async () => (await levelOf(page, extension, 1)).label).toBe('1 (1.7280)');

  // The scale moved: the levels keep their prices, each on its own.
  const at = async () => (await levelOf(page, fib, 0.618)).price;
  const price = await at();
  await dispatchWheel(page, (await chartState(page)).paneWidth + 20, 300, [{ deltaY: -100 }]);
  await settle(page);
  expect(await at()).toBeCloseTo(price, 6);
  // Regular again: even in price, the option remembered and greyed.
  await page.keyboard.press('Alt+KeyL');
  await expect.poll(async () => (await levelOf(page, fib, 0.5)).price).toBeCloseTo(1.625, 9);
  dialog = await openSettings('f', 'Fib retracement');
  await expect(dialog.getByRole('checkbox', { name: OPTION })).toBeDisabled();
  await expect(dialog.getByRole('checkbox', { name: OPTION })).toBeChecked();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await goLog(page);
  expect((await levelOf(page, fib, 0.5)).price).toBeCloseTo(1.5, 3);
});

test('an alert on a level based on log scale triggers where the level is drawn, and follows the scale', async ({
  page,
  market,
}) => {
  await openChart(page);
  const last = (await chartBars(page)).length - 1;
  // 0.5 at √(0.9 × 2.1) = 1.3748, over the live bar's high of 1.3226; even in price it's at 1.5.
  const fib = await stored(
    page,
    'f',
    'fib-retracement',
    [
      [last - 60, 0.9],
      [last - 30, 2.1],
    ],
    (style) => {
      style.fib.logScale = true;
    },
  );
  await seed(page, market, [fib]);
  await goLog(page);
  await select(page, 'f');
  await floating(page).getByRole('button', { name: 'Add alert' }).click();
  const dialog = page.getByRole('dialog', { name: 'Create alert on XRPUSDT' });
  await expect(dialog.getByRole('button', { name: 'Level' })).toHaveText('0.5 (1.3748)');
  await dialog.getByRole('button', { name: 'Trigger' }).click();
  await page.getByRole('option', { name: 'Once per bar', exact: true }).click();
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(dialog).toBeHidden();
  // Its clock mark is on the level as drawn.
  const marks = async () => (await debugOf(page)).alertMarks;
  await expect.poll(async () => (await marks()).length).toBe(1);
  expect((await marks())[0]?.y).toBeCloseTo((await levelOf(page, fib, 0.5)).y, 6);

  const toasts = page.getByRole('region', { name: 'Alert notifications' }).getByRole('status');
  const send = (close: number, days = 0) =>
    market.sendBar({
      time: LAST_DAY + days * 86_400,
      open: 1.3115,
      high: Math.max(1.3226, close),
      low: 1.2902,
      close,
      volume: 2e7,
    });
  await expect.poll(() => market.streams('bars')).toBe(2);
  await send(1.374);
  await page.waitForTimeout(300);
  await expect(toasts).toHaveCount(0);
  await send(1.375);
  await expect(toasts).toHaveCount(1);
  // Regular again: the level is drawn at 1.5, and the alert is there with it.
  await page.keyboard.press('Alt+KeyL');
  await expect.poll(async () => (await levelOf(page, fib, 0.5)).price).toBeCloseTo(1.5, 9);
  await expect
    .poll(async () => (await marks())[0]?.y)
    .toBeCloseTo((await levelOf(page, fib, 0.5)).y, 6);
  await send(1.49, 1);
  await page.waitForTimeout(300);
  await expect(toasts).toHaveCount(1);
  await send(1.501, 1);
  await expect(toasts).toHaveCount(2);
});
