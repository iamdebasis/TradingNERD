import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Locator, Page } from '@playwright/test';
import { type Bar, type Drawing, type DrawingTool, newDrawing } from '@tradingnerd/core';
import { PNG } from 'pngjs';
import { chartBars, chartState, expect, openChart, test } from './fixtures';

/**
 * The icons' calibration (docs/SPEC.md §7.8; §11 items 216 and 293): the floating toolbar, the
 * drawings' menu, the menus' › and the interval menu's +, carets and stars, compared with the
 * user's screenshots of TradingView at 2× (docs/reference/03, 07, 09 and 10). Where only
 * TradingView's own Help Center images show an icon, it's held to the sizes measured on them:
 * those images aren't ours to keep in this repository.
 *
 * TradingView's screenshots were drawn by the Mac's GPU, which smooths an edge with four samples
 * per device pixel (its icons' pixels take only five levels: 19, 60, 102, 143 and 184 on the
 * floating toolbar), and our test browser draws in software, with exact coverage. A slanted edge
 * can so differ by a level or two per device pixel while the ink in each CSS pixel is the same:
 * where icons have slanted edges, they're compared CSS pixel by CSS pixel, each the mean of its
 * four device pixels (measured 2026-12-12: the same icons differ by 0.18 to 0.87 drawn the GPU's
 * way, 0.34 to 1.33 per CSS pixel drawn in software, 6.41 or more for the icons they replace).
 */

const SYMBOL = 'BINANCE:XRPUSDT';

type DebugWindow = {
  __tradingNerd?: {
    chart: { debugDrawings(): { drawings: Drawing[] }; selectDrawings(ids: string[]): void } | null;
  };
};

type Box = { x: number; y: number; width: number; height: number };

const reference = (name: string) =>
  PNG.sync.read(
    readFileSync(fileURLToPath(new URL(`../../../../docs/reference/${name}`, import.meta.url))),
  );

const green = (png: PNG, x: number, y: number) => png.data[(y * png.width + x) * 4 + 1] ?? 0;

/** Mean green-channel difference over a box of device px, ours at (ox, oy), theirs at (rx, ry). */
function grayDiff(
  ours: PNG,
  ox: number,
  oy: number,
  theirs: PNG,
  rx: number,
  ry: number,
  w: number,
  h: number,
) {
  let total = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++)
      total += Math.abs(green(ours, ox + x, oy + y) - green(theirs, rx + x, ry + y));
  }
  return total / (w * h);
}

/**
 * The same, CSS pixel by CSS pixel: each the mean of its four device pixels, over a box of w × h
 * CSS px (the file's comment says why).
 */
function cssDiff(
  ours: PNG,
  ox: number,
  oy: number,
  theirs: PNG,
  rx: number,
  ry: number,
  w: number,
  h: number,
) {
  const block = (png: PNG, x: number, y: number) =>
    (green(png, x, y) + green(png, x + 1, y) + green(png, x, y + 1) + green(png, x + 1, y + 1)) / 4;
  let total = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      total += Math.abs(
        block(ours, ox + 2 * x, oy + 2 * y) - block(theirs, rx + 2 * x, ry + 2 * y),
      );
    }
  }
  return total / (w * h);
}

async function boxOf(locator: Locator): Promise<Box> {
  const box = await locator.boundingBox();
  if (!box) throw new Error('not visible');
  return box;
}

/** On whole device pixels at 2×. */
const onDevicePixels = (box: Box) =>
  [box.x, box.y, box.width, box.height].every((value) => Number.isInteger(value * 2));

/**
 * A screenshot of the page around a box, from whole CSS px, and where the box starts in it in
 * device px (Playwright crops at whole CSS px).
 */
async function around(page: Page, box: Box, margin: number) {
  const clip = {
    x: Math.floor(box.x) - margin,
    y: Math.floor(box.y) - margin,
    width: Math.ceil(box.width) + 2 * margin + 1,
    height: Math.ceil(box.height) + 2 * margin + 1,
  };
  const png = PNG.sync.read(await page.screenshot({ clip }));
  return { png, x: Math.round((box.x - clip.x) * 2), y: Math.round((box.y - clip.y) * 2) };
}

/** Drawings stored for the chart's symbol, at shares of its view, then the chart reloaded. */
async function openWith(
  page: Page,
  market: { drawings: Map<string, Drawing[]> },
  drawings: [id: string, tool: DrawingTool, points: [bar: number, price: number][]][],
) {
  await openChart(page);
  const state = await chartState(page);
  const range = state.logicalRange;
  const prices = state.priceRange;
  if (!range || !prices) throw new Error('The chart has no range yet');
  const bars = await chartBars(page);
  const at = (share: number) =>
    (bars[Math.round(range.from + (range.to - range.from) * share)] as Bar).time;
  const price = (share: number) => prices.from + (prices.to - prices.from) * share;
  market.drawings.set(
    SYMBOL,
    drawings.map(([id, tool, points]) =>
      newDrawing(
        id,
        tool,
        points.map(([bar, share]) => ({ time: at(bar), price: price(share) })),
      ),
    ),
  );
  await page.reload();
  await openChart(page);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as DebugWindow).__tradingNerd?.chart?.debugDrawings().drawings
            .length ?? 0,
      ),
    )
    .toBe(drawings.length);
}

/** One drawing selected, its floating toolbar showing, nothing under the mouse. */
async function selected(page: Page, id: string): Promise<Locator> {
  await page.evaluate(
    (chosen) => (window as unknown as DebugWindow).__tradingNerd?.chart?.selectDrawings([chosen]),
    id,
  );
  const bar = page.getByRole('toolbar', { name: 'Drawing toolbar' });
  await expect(bar).toBeVisible();
  await page.mouse.move(5, 995);
  return bar;
}

/** A curve or a double curve, as in the user's screenshots, selected. */
async function selectedCurve(
  page: Page,
  market: { drawings: Map<string, Drawing[]> },
  tool: 'curve' | 'double-curve',
): Promise<Locator> {
  await openWith(page, market, [
    [
      'curve',
      tool,
      tool === 'curve'
        ? [
            [0.3, 0.4],
            [0.5, 0.4],
            [0.4, 0.5],
          ]
        : [
            [0.3, 0.4],
            [0.4, 0.4],
            [0.5, 0.4],
            [0.6, 0.4],
          ],
    ],
  ]);
  return selected(page, 'curve');
}

/**
 * The floating toolbar's parts, in CSS px from its top-left corner (TradingView's, measured in the
 * user's screenshots of 30 November 2026): the grip's six dots, 1 px round them (the grip's box is
 * mostly the bar's own color, which would hide a change in theirs); each icon's 28 px box, the line
 * color's pencil apart from its color bar; the thickness's line sample, not its text (the fonts
 * differ).
 */
const TOOLBAR_PARTS: [name: string, x: number, y: number, w: number, h: number][] = [
  ['the grip’s dots', 7, 12, 10, 14],
  ['Templates', 29, 5, 28, 28],
  ['the line color’s pencil', 67, 5, 28, 22],
  ['the thickness’s line', 106, 14, 26, 10],
  ['Line style', 174.5, 5, 28, 28],
  ['Settings', 212.5, 5, 28, 28],
  ['Lock', 250.5, 5, 28, 28],
  ['Remove', 288.5, 5, 28, 28],
  ['More', 326.5, 5, 28, 28],
];

/** Where each button's icon starts, in CSS px from the bar's left (TradingView's, measured). */
const ICON_LEFTS: [name: string, left: number][] = [
  ['Templates', 29],
  ['Line color', 67],
  ['Line style', 174.5],
  ['Settings', 212.5],
  ['Lock', 250.5],
  ['Remove', 288.5],
  ['More', 326.5],
];

/** The drawings' colors, sRGB. */
const COLORS = { curve: [41, 98, 255], 'double-curve': [103, 58, 183] };

/** The user's screenshots: the bar's top-left corner in device px. */
const SCREENSHOTS = [
  ['curve', '09-floating-toolbar-curve.png', 118, 28],
  ['double-curve', '10-floating-toolbar-double-curve.png', 116, 58],
] as const;

for (const [tool, file, left, top] of SCREENSHOTS) {
  test(`a ${tool}'s floating toolbar is TradingView's, part by part (docs/reference/${file.slice(0, 2)})`, async ({
    page,
    market,
  }) => {
    const bar = await selectedCurve(page, market, tool);
    const box = await boxOf(bar);
    // TradingView's, 359.5 × 38 px, on whole device pixels.
    expect([box.width, box.height]).toEqual([359.5, 38]);
    expect(onDevicePixels(box)).toBe(true);
    // Every icon on whole device pixels where TradingView's is: after the "— 2px" button too,
    // which is 65.5 px wide.
    expect((await boxOf(bar.getByRole('button', { name: 'Line thickness' }))).width).toBe(65.5);
    for (const [name, x] of ICON_LEFTS) {
      const icon = await boxOf(
        bar.getByRole('button', { name, exact: true }).locator('svg').first(),
      );
      expect(onDevicePixels(icon), name).toBe(true);
      expect(icon.x - box.x, name).toBe(x);
    }

    const shot = await around(page, box, 0);
    const theirs = reference(file);
    for (const [name, x, y, w, h] of TOOLBAR_PARTS) {
      const diff = cssDiff(
        shot.png,
        shot.x + x * 2,
        shot.y + y * 2,
        theirs,
        left + x * 2,
        top + y * 2,
        w,
        h,
      );
      expect(diff, name).toBeLessThan(1.5);
    }

    // The grip's dots, 2 px across, #555 (85) where they're whole: each one's middle four device
    // px, the same in both (their edges differ by the rasterizer, 74 here for TradingView's 83).
    const dots = (png: PNG, x0: number, y0: number) =>
      [16, 28].flatMap((x) =>
        [26, 36, 46].flatMap((y) =>
          [0, 1, 2, 3].map((i) => green(png, x0 + x + 1 + (i % 2), y0 + y + 1 + (i >> 1))),
        ),
      );
    expect(new Set(dots(theirs, left, top)), 'TradingView’s dots').toEqual(new Set([85]));
    expect(dots(shot.png, shot.x, shot.y), 'the grip’s dots').toEqual(dots(theirs, left, top));

    // The line color's bar: the drawing's own color (TradingView's, its screenshots' Display P3
    // 56, 97, 246 and 97, 60, 176, are #2962FF and #673AB7 in sRGB, the drawings' defaults), in
    // the same pixels at half its strength or more (its channel farthest from the toolbar's).
    const middle = (png: PNG, x: number, y: number) => {
      const i = ((y + 58) * png.width + x + 162) * 4;
      return [...png.data.subarray(i, i + 3)];
    };
    expect(middle(shot.png, shot.x, shot.y), 'its color').toEqual(COLORS[tool]);
    const strength = (png: PNG, x0: number, y0: number) => {
      const full = middle(png, x0, y0);
      const c = [0, 1, 2].reduce((best, k) =>
        Math.abs((full[k] ?? 0) - 19) > Math.abs((full[best] ?? 0) - 19) ? k : best,
      );
      return (x: number, y: number) =>
        ((png.data[((y0 + y) * png.width + x0 + x) * 4 + c] ?? 0) - 19) / ((full[c] ?? 0) - 19);
    };
    const ourStrength = strength(shot.png, shot.x, shot.y);
    const theirStrength = strength(theirs, left, top);
    let mismatched = 0;
    for (let y = 26 * 2; y < 33 * 2; y++) {
      for (let x = 68 * 2; x < 94 * 2; x++) {
        if (ourStrength(x, y) >= 0.5 !== theirStrength(x, y) >= 0.5) mismatched++;
      }
    }
    expect(mismatched, 'color bar pixels that differ').toBe(0);
  });
}

/**
 * How much the toolbar's shadow darkens what's under it, d device px from its edge, as a share of
 * the background (0 none, 1 black): below the bar, above it and left of it, along its straight
 * edges. A column (or row) is left out where anything brighter than the background shows (the
 * chart's grid lines and drawing, in TradingView's screenshots).
 */
function darkening(png: PNG, bar: Box, side: 'below' | 'above' | 'left', reach: number) {
  const { x, y, width: w, height: h } = bar;
  // Along the edge (its corners left out), then out from it.
  const along =
    side === 'left'
      ? Array.from({ length: h - 24 }, (_, i) => y + 12 + i)
      : Array.from({ length: w - 48 }, (_, i) => x + 24 + i);
  const at = (d: number, k: number) =>
    side === 'below'
      ? green(png, k, y + h + d)
      : side === 'above'
        ? green(png, k, y - 1 - d)
        : green(png, x - 1 - d, k);
  // The background past the shadow's reach (below, past a grid line under TradingView's bar).
  const far: [number, number] = side === 'below' ? [32, 40] : [18, 26];
  const band = along.flatMap((k) =>
    Array.from({ length: far[1] - far[0] }, (_, i) => at(far[0] + i, k)),
  );
  const typical = band.sort((a, b) => a - b)[Math.floor(band.length / 2)] ?? 0;
  const clean = along.filter((k) => {
    for (let d = 0; d < far[1]; d++) {
      if ((d < reach || d >= far[0]) && at(d, k) > typical + 3) return false;
    }
    return true;
  });
  const mean = (d: number) => clean.reduce((sum, k) => sum + at(d, k), 0) / clean.length;
  let background = 0;
  for (let d = far[0]; d < far[1]; d++) background += mean(d) / (far[1] - far[0]);
  return {
    clean: clean.length,
    profile: Array.from({ length: reach }, (_, d) => 1 - mean(d) / background),
  };
}

/** Out from each edge, in device px, as far as TradingView's shadow reaches. */
const SHADOW_REACH = { below: 28, above: 16, left: 22 } as const;

test("the floating toolbar's shadow darkens as TradingView's, within 3%", async ({
  page,
  market,
}) => {
  const bar = await selectedCurve(page, market, 'curve');
  // Ours, cloned onto a plain gray sheet: its darkening read without the chart behind it.
  await bar.evaluate((element) => {
    const sheet = document.createElement('div');
    sheet.style.cssText = 'position:fixed;inset:0;z-index:10000;background:rgb(200,200,200)';
    const clone = element.cloneNode(true) as HTMLElement;
    clone.style.left = '100px';
    clone.style.top = '100px';
    sheet.append(clone);
    document.body.append(sheet);
  });
  const ours = PNG.sync.read(
    await page.screenshot({ clip: { x: 60, y: 60, width: 440, height: 120 } }),
  );
  const ourBar = { x: 80, y: 80, width: 719, height: 76 };
  for (const [, file, left, top] of SCREENSHOTS) {
    const theirs = reference(file);
    const theirBar = { x: left, y: top, width: 719, height: 76 };
    for (const side of ['below', 'above', 'left'] as const) {
      const a = darkening(theirs, theirBar, side, SHADOW_REACH[side]);
      const b = darkening(ours, ourBar, side, SHADOW_REACH[side]);
      // Most of the edge is read in TradingView's screenshot, all of it in ours.
      expect(a.clean, `${file} ${side}`).toBeGreaterThan(side === 'left' ? 30 : 300);
      const gaps = a.profile.map((value, d) => Math.abs(value - (b.profile[d] ?? 0)));
      const meanGap = gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length;
      expect(meanGap, `${file} ${side}: mean gap`).toBeLessThan(0.03);
      expect(Math.max(...gaps), `${file} ${side}: largest gap`).toBeLessThan(0.06);
    }
  }
});

/**
 * TradingView's drawings' menu icons, measured in its Help Center's image of a drawing's menu
 * (43000629998, 7 October 2025, 2×): each one's ink at half coverage or more, in CSS px from its
 * 28 px box's top-left (left, top, right, bottom), and its ink in CSS px².
 */
const MENU_ICONS: [item: string, box: [number, number, number, number], ink: number][] = [
  ['Visual order', [3, 5, 25, 24], 73.9],
  ['Clone', [5, 5, 23, 23], 79.1],
  ['Original', [6, 8, 22, 20], 31.2],
  ['Lock', [6, 3, 22, 24], 72.8],
  ['Hide', [3.5, 6, 24.5, 22], 76.8],
  ['Remove', [5, 4, 23, 24], 69.2],
  ['Settings…', [3.5, 5, 24.5, 23], 81.5],
];

/** Ink per device px, 0 to 1, between the background's and the ink's grays. */
function coverage(png: PNG, x: number, y: number, bg: number, fg: number) {
  return Math.min(1, Math.max(0, (green(png, x, y) - bg) / (fg - bg)));
}

test("the drawings' menu's icons are TradingView's sizes, and its › is TradingView's (docs/reference/07)", async ({
  page,
  market,
}) => {
  await openWith(page, market, [
    [
      'fork',
      'pitchfork',
      [
        [0.3, 0.4],
        [0.45, 0.6],
        [0.5, 0.3],
      ],
    ],
    [
      'line',
      'trend-line',
      [
        [0.6, 0.5],
        [0.7, 0.6],
      ],
    ],
  ]);
  const bar = await selected(page, 'fork');
  await bar.getByRole('button', { name: 'More', exact: true }).click();
  const menu = page.getByRole('menu', { name: 'Drawing', exact: true });
  await expect(menu).toBeVisible();
  await page.mouse.move(5, 995);
  const panel = await boxOf(menu);
  // The menu's #1F1F1F and its text's #DBDBDB.
  const [bg, fg] = [31, 219];
  const item = (name: string) => menu.getByRole('menuitem', { name: new RegExp(`^${name}`) });

  for (const [name, [left, top, right, bottom], ink] of MENU_ICONS) {
    const icon = await boxOf(item(name).locator('svg').first());
    expect([icon.width, icon.height], name).toEqual([28, 28]);
    const shot = await around(page, icon, 1);
    let total = 0;
    const xs: number[] = [];
    const ys: number[] = [];
    for (let y = 0; y < 56; y++) {
      for (let x = 0; x < 56; x++) {
        const c = coverage(shot.png, shot.x + x, shot.y + y, bg, fg);
        total += c;
        if (c >= 0.5) {
          xs.push(x);
          ys.push(y);
        }
      }
    }
    const ours = [
      Math.min(...xs) / 2,
      Math.min(...ys) / 2,
      (Math.max(...xs) + 1) / 2,
      (Math.max(...ys) + 1) / 2,
    ];
    const theirs = [left, top, right, bottom];
    ours.forEach((edge, i) => {
      expect(Math.abs(edge - (theirs[i] ?? 0)), `${name}: edge ${i}`).toBeLessThanOrEqual(0.5);
    });
    expect(Math.abs(total / 4 / ink - 1), `${name}: ink`).toBeLessThan(0.08);
  }

  // The ›, as on TradingView's row menu: its 12 × 15 px box 20 px from the menu's right edge and
  // 9 px below its row's top, compared with the user's screenshot (its box at 686, 308 device px).
  const row = await boxOf(item('Visual order'));
  const chevron = await boxOf(item('Visual order').locator('svg').last());
  expect([chevron.width, chevron.height]).toEqual([12, 15]);
  expect(panel.x + panel.width - (chevron.x + chevron.width)).toBeCloseTo(20, 5);
  expect(chevron.y - row.y).toBeCloseTo(9, 5);
  const shot = await around(page, chevron, 1);
  const rowMenu = reference('07-watchlist-row-menu.png');
  expect(cssDiff(shot.png, shot.x, shot.y, rowMenu, 686, 308, 12, 15), '›').toBeLessThan(1.5);
});

test("the interval menu's +, caret and star are TradingView's (docs/reference/03)", async ({
  page,
}) => {
  await openChart(page);
  await page
    .getByRole('banner')
    .getByRole('button', { name: 'Interval menu', exact: true })
    .click();
  const menu = page.getByRole('region', { name: 'Interval menu' });
  await expect(menu).toBeVisible();
  await page.mouse.move(5, 995);
  const panel = await boxOf(menu);
  const theirs = reference('03-interval-menu.png');

  // The +: 17 px, 16 px in, its 1.25 px bars centered on device pixel edges, as TradingView's
  // (78, 219, 219, 78 across each, its screenshot's box at 1202, 22 device px).
  const plus = await boxOf(
    menu.getByRole('button', { name: 'Add custom interval…' }).locator('svg'),
  );
  expect([plus.width, plus.height]).toEqual([17, 17]);
  expect(plus.x - panel.x).toBeCloseTo(16, 5);
  const add = await around(page, plus, 1);
  const across = (png: PNG, x: number, y: number, dx: number, dy: number) =>
    [0, 1, 2, 3].map((i) => green(png, x + i * dx, y + i * dy));
  expect(across(add.png, add.x + 15, add.y + 6, 1, 0), 'its upright bar').toEqual(
    across(theirs, 1217, 28, 1, 0),
  );
  expect(across(add.png, add.x + 6, add.y + 15, 0, 1), 'its crossbar').toEqual(
    across(theirs, 1208, 37, 0, 1),
  );
  expect(grayDiff(add.png, add.x, add.y, theirs, 1202, 22, 34, 34), '+').toBeLessThan(1.5);

  // A section's caret, up while it's open: 18 px from the menu's right edge and 9 px below the
  // header's top, its apex 4.53 px in (its screenshot's box at 1506, 116 device px).
  const header = menu.getByRole('button', { name: 'Ticks', exact: true });
  const caret = await boxOf(header.locator('svg'));
  const headerBox = await boxOf(header);
  expect([caret.width, caret.height]).toEqual([9.5, 6]);
  expect(panel.x + panel.width - (caret.x + caret.width)).toBeCloseTo(18, 5);
  expect(caret.y - headerBox.y).toBeCloseTo(9, 5);
  const up = await around(page, caret, 2);
  expect(cssDiff(up.png, up.x - 4, up.y - 4, theirs, 1502, 112, 13, 10), '⌃').toBeLessThan(1.5);

  // A favorite's star: its 16.5 × 16 px box 16 px from the menu's right edge, on its row's
  // middle (its screenshot's box at 1496, 950 device px).
  const favorite = menu.getByRole('button', { name: 'Favorite 1 minute', exact: true });
  const star = await boxOf(favorite.locator('svg'));
  const rowBox = await boxOf(menu.getByRole('button', { name: '1 minute', exact: true }));
  expect([star.width, star.height]).toEqual([16.5, 16]);
  expect(panel.x + panel.width - (star.x + star.width)).toBeCloseTo(16, 5);
  expect(star.y - rowBox.y).toBeCloseTo(8, 5);
  const filled = await around(page, star, 1);
  expect(
    cssDiff(filled.png, filled.x - 2, filled.y - 2, theirs, 1494, 948, 18, 18),
    '★',
  ).toBeLessThan(1.5);
});

/**
 * The left toolbar's Lock all drawings, its shackle swung open while it's off, and its Remove
 * objects' trash, against the user's screenshot of TradingView's left toolbar (docs/reference/08,
 * 25 November 2026, 2×), where their 28 px boxes start at (24, 1060) and (24, 1316) device px.
 * TradingView's column is black there and ours #0F0F0F, so they're compared by their ink: in each
 * CSS px, how far it is from the column's color toward the icons' #B8B8B8, and the ink that
 * differs as a share of TradingView's (measured 2026-12-12: 6.0% and 3.7%; a device px off, 46%
 * and more).
 */
const LEFT_ICONS = [
  ['Lock all drawings', 1060],
  ['Remove objects', 1316],
] as const;

test("the left toolbar's padlock and trash are TradingView's (docs/reference/08)", async ({
  page,
}) => {
  await openChart(page);
  await page.mouse.move(5, 995);
  const toolbar = page.getByRole('navigation', { name: 'Drawing tools' });
  const theirs = reference('08-drawing-lines-menu.png');
  // A CSS px's ink, the mean of its four device px, over a background of `bg`.
  const ink = (png: PNG, x: number, y: number, bg: number) =>
    [0, 1, 2, 3].reduce((sum, i) => sum + coverage(png, x + (i % 2), y + (i >> 1), bg, 184), 0) / 4;
  for (const [name, top] of LEFT_ICONS) {
    const icon = await boxOf(
      toolbar.getByRole('button', { name, exact: true }).locator('svg').first(),
    );
    expect([icon.width, icon.height], name).toEqual([28, 28]);
    expect(onDevicePixels(icon), name).toBe(true);
    const shot = await around(page, icon, 0);
    let differs = 0;
    let total = 0;
    for (let y = 0; y < 28; y++) {
      for (let x = 0; x < 28; x++) {
        const t = ink(theirs, 24 + 2 * x, top + 2 * y, 0);
        differs += Math.abs(ink(shot.png, shot.x + 2 * x, shot.y + 2 * y, 15) - t);
        total += t;
      }
    }
    expect(differs / total, name).toBeLessThan(0.15);
  }
});

/**
 * The Text's T (docs/SPEC.md §11 item 331), held to the size TradingView's Annotation menu of
 * spring 2026 draws it at 2× (its image isn't ours to keep): in device px of the icon's 56, ink
 * from column 16 to 45 and row 10 to 45; the bar's ends turned down to row 17; the stem on
 * columns 30 and 31 from the bar to the foot; the foot from column 26 to 35 (measured 2026-12-19,
 * a mean difference of 0.19% with ours; D5a's smaller T inked columns 16 to 41, rows 12 to 43).
 */
test("the Text's T is TradingView's size (its Annotation menu of spring 2026)", async ({
  page,
}) => {
  await openChart(page);
  await page.mouse.move(5, 995);
  const toolbar = page.getByRole('navigation', { name: 'Drawing tools' });
  const icon = await boxOf(
    toolbar.getByRole('button', { name: 'Text', exact: true }).locator('svg').first(),
  );
  expect([icon.width, icon.height]).toEqual([28, 28]);
  expect(onDevicePixels(icon)).toBe(true);
  const shot = await around(page, icon, 0);
  // A device px is inked when it's more than halfway from the toolbar's color to the icon's.
  const inked = (x: number, y: number) => coverage(shot.png, shot.x + x, shot.y + y, 15, 184) > 0.5;
  const all = [...Array(56).keys()];
  const span = (cells: boolean[]) => [cells.indexOf(true), cells.lastIndexOf(true)];
  const columns = all.filter((x) => all.some((y) => inked(x, y)));
  const rows = all.filter((y) => all.some((x) => inked(x, y)));
  expect([columns[0], columns.at(-1), rows[0], rows.at(-1)], 'the ink’s box').toEqual([
    16, 45, 10, 45,
  ]);
  expect(span(all.map((y) => inked(16, y))), 'the bar’s left end').toEqual([10, 17]);
  expect(span(all.map((y) => inked(45, y))), 'the bar’s right end').toEqual([10, 17]);
  expect(span(all.map((y) => inked(30, y))), 'the stem').toEqual([10, 45]);
  expect(span(all.map((x) => inked(x, 44))), 'the foot').toEqual([26, 35]);
});

/**
 * TradingView's Add Alert icon, fitted stroke by stroke to its Help Center's image of the
 * rectangle's floating toolbar (43000516984, 7 November 2025, 1.5×; docs/SPEC.md §7.8), in CSS px
 * of its 28 px box: a ring of radius 8 round (13.5, 14.5), open from 3 to 6 o'clock, hands to 12
 * and 9, a bell either side, the plus crossing at (19.5, 20.5), 77.5 px² of ink in all.
 */
const ALERT_BELLS: [x1: number, y1: number, x2: number, y2: number][] = [
  [3.87, 9.18, 7.83, 4.84],
  [23.13, 9.18, 19.17, 4.84],
];

test("the Add Alert icon is TradingView's (its rectangle toolbar of November 2025)", async ({
  page,
  market,
}) => {
  await openWith(page, market, [
    [
      'box',
      'rectangle',
      [
        [0.3, 0.3],
        [0.6, 0.6],
      ],
    ],
  ]);
  const bar = await selected(page, 'box');
  const icon = await boxOf(
    bar.getByRole('button', { name: 'Add alert', exact: true }).locator('svg').first(),
  );
  expect([icon.width, icon.height]).toEqual([28, 28]);
  expect(onDevicePixels(icon)).toBe(true);
  const shot = await around(page, icon, 0);
  // Ink per device px between the floating toolbar's #131313 and its icons' #B8B8B8.
  const ink = (x: number, y: number) => coverage(shot.png, shot.x + x, shot.y + y, 19, 184);
  const inked = (x: number, y: number) => ink(x, y) > 0.5;
  const span = (from: number, to: number, at: (i: number) => boolean) => {
    const hits = [...Array(to - from + 1).keys()].map((i) => from + i).filter(at);
    return [hits[0], hits.at(-1)];
  };
  // The most ink in the 2 × 2 device px round a point in CSS px: 1 on a stroke, 0 off it.
  const near = (x: number, y: number) => {
    const [i, j] = [Math.floor(x * 2 - 0.5), Math.floor(y * 2 - 0.5)];
    return Math.max(ink(i, j), ink(i + 1, j), ink(i, j + 1), ink(i + 1, j + 1));
  };

  // The hands, device px: to 12 from y 9, to 9 from x 10, meeting at the ring's centre.
  expect(
    span(14, 40, (y) => inked(27, y)),
    'the hand to 12',
  ).toEqual([18, 29]);
  expect(
    span(12, 36, (x) => inked(x, 29)),
    'the hand to 9',
  ).toEqual([20, 27]);
  // The plus: 9 px arms, x 15 to 24 and y 16 to 25.
  expect(
    span(28, 55, (y) => inked(39, y)),
    'the plus, up and down',
  ).toEqual([32, 49]);
  expect(
    span(28, 55, (x) => inked(x, 41)),
    'the plus, across',
  ).toEqual([30, 47]);
  // The ring: inked from 6 o'clock round by 9 and 12 to 3, and open from 3 to 6 but for the plus.
  for (let angle = 0; angle < 360; angle += 5) {
    const x = 13.5 + 8 * Math.sin((angle * Math.PI) / 180);
    const y = 14.5 - 8 * Math.cos((angle * Math.PI) / 180);
    if (angle <= 90 || angle >= 180)
      expect(near(x, y), `the ring at ${angle}°`).toBeGreaterThan(0.5);
    else if (angle >= 100 && angle <= 170 && Math.abs(x - 19.5) > 1.5 && Math.abs(y - 20.5) > 1.5)
      expect(near(x, y), `the ring's gap at ${angle}°`).toBeLessThan(0.25);
  }
  // The bells: along each stroke, and nothing past its ends.
  for (const [x1, y1, x2, y2] of ALERT_BELLS) {
    const at = (t: number) => near(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t);
    for (const t of [0.1, 0.5, 0.9]) expect(at(t), `a bell at ${t}`).toBeGreaterThan(0.5);
    for (const t of [-0.25, 1.25]) expect(at(t), `past a bell's end, ${t}`).toBeLessThan(0.25);
  }
  // Its ink, within 8% of TradingView's.
  let total = 0;
  for (let y = 0; y < 56; y++) for (let x = 0; x < 56; x++) total += ink(x, y);
  expect(Math.abs(total / 4 / 77.5 - 1), 'its ink').toBeLessThan(0.08);
});

/**
 * The same button while the drawing has an alert, fitted to TradingView's video of a Fib alert
 * (27 May 2026; docs/SPEC.md §7.8), its strokes 1 px thick in CSS px of the 28 px box: a ring of
 * radius 8.5 round (14, 15.5), hands from (14.5, 10.5) down to (14.5, 16) and left to 11, a bell
 * either side. How far a point is from the nearest stroke's middle, its ends cut square.
 */
function toLitClock(x: number, y: number): number {
  const [ax, ay, bx, by] = [3.25, 10.1, 8.15, 4.7];
  const length = Math.hypot(bx - ax, by - ay);
  const [ux, uy] = [(bx - ax) / length, (by - ay) / length];
  const px = x < 14 ? x : 28 - x;
  const along = (px - ax) * ux + (y - ay) * uy;
  const across = (px - ax) * -uy + (y - ay) * ux;
  const past = (value: number, from: number, to: number) => Math.max(from - value, value - to);
  return Math.min(
    Math.abs(Math.hypot(x - 14, y - 15.5) - 8.5) - 0.5,
    Math.max(Math.abs(x - 14.5) - 0.5, past(y, 10.5, 16.5)),
    Math.max(Math.abs(y - 16) - 0.5, past(x, 11, 15)),
    Math.max(Math.abs(across) - 0.5, past(along, 0, length)),
  );
}

test("the alert button of a drawing with an alert is light with TradingView's whole clock (its video of May 2026)", async ({
  page,
  market,
}) => {
  await openWith(page, market, [
    [
      'box',
      'rectangle',
      [
        [0.3, 0.3],
        [0.6, 0.6],
      ],
    ],
  ]);
  const bar = await selected(page, 'box');
  const add = await boxOf(bar.getByRole('button', { name: 'Add alert', exact: true }));
  await page.keyboard.press('Alt+KeyA');
  await page.getByRole('dialog').getByRole('button', { name: 'Create', exact: true }).click();
  const button = bar.getByRole('button', { name: 'Edit alert', exact: true });
  await expect(button).toBeVisible();
  await page.mouse.move(5, 995);
  // In the same place, the bar no wider.
  expect(await boxOf(button)).toEqual(add);
  const icon = await boxOf(button.locator('svg').first());
  expect([icon.width, icon.height]).toEqual([28, 28]);
  expect(onDevicePixels(icon)).toBe(true);
  // Its box #F2F2F2 with the icon #0F0F0F, the dark theme's of TradingView's light #282828 with
  // white.
  await expect(button).toHaveCSS('background-color', 'rgb(242, 242, 242)');
  const shot = await around(page, icon, 0);
  const wrong: string[] = [];
  let ink = 0;
  let strokes = 0;
  for (let j = 0; j < 56; j++) {
    for (let i = 0; i < 56; i++) {
      const seen = coverage(shot.png, shot.x + i, shot.y + j, 242, 15);
      ink += seen;
      const far = toLitClock((i + 0.5) / 2, (j + 0.5) / 2);
      if (far < -0.36) strokes++;
      if (far < -0.36 ? seen < 0.95 : far > 0.36 && seen > 0.05)
        wrong.push(
          `(${i}, ${j}) has ${seen.toFixed(2)} of ink, ${far.toFixed(2)} px from a stroke`,
        );
    }
  }
  expect(strokes).toBeGreaterThan(20);
  expect(wrong.length, `${wrong.length} wrong px, ${wrong.slice(0, 5)}`).toBe(0);
  // A ring, two hands and two bells, 1 px thick, no plus: 75.7 px² of ink.
  const want = 2 * Math.PI * 8.5 + 6 + 3 + 2 * Math.hypot(4.9, 5.4);
  expect(Math.abs(ink / 4 / want - 1), 'its ink').toBeLessThan(0.03);
});
