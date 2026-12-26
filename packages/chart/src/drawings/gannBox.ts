import type { DrawingLevel, DrawingStyle } from '@tradingnerd/core';
import { FAN_LABEL_SIZE, fanBar } from './fibFan';
import { coeffText, fibPrice, type PriceScale } from './fibs';
import { cutRect, lineSegment, opacityOf, type Pt, type Rect, rectOf, type Size } from './geometry';
import { fontOf } from './paint';
import type { FillArea, LevelList, LookLine, PaintStep, PartHandle, ShapeParts } from './parts';
import { type Measure, plainField, type TextField } from './textBox';

/**
 * TradingView's Gann box on a pane (docs/SPEC.md §6.24, D7e), its two points opposite corners: a
 * line across it at each price level, one down it at each time level, the bands between them, each
 * level's label outside its four sides, and with Angles a line from every corner to every level on
 * the two sides away from it.
 *
 * Its levels count from point 1 (level 0) to point 2 (level 1), whichever way it's drawn, a price
 * level at its price, a time level on the nearest whole bar; with Reverse from point 2 to point 1.
 * Measured on its Help Center's images (SPEC §4.49).
 *
 * Painted in those images' own order: the price levels, each one's band (from the level before it,
 * in its own color) and its line over it, then the time levels the same way over them, then the
 * Angles over everything. Every line has the box's one width and style.
 */

/**
 * Where a label's line of text goes, CSS px from the side it's outside of, or from its level for
 * the ones beside the box (measured on every label of its image: the digits stand 7.4 px over the
 * top side and 10.4 under the bottom one, 9.8 beside the left and the right, and 0.4 px under the
 * middle of their level).
 */
const BESIDE = 9;
const OVER = 5.6;
const UNDER = 9;
export const LABEL_DOWN = 1;
/** The labels' size, CSS px: its dialog has none to choose. */
export const GANN_LABEL_SIZE = FAN_LABEL_SIZE;

/** A shown level where it is on the pane: a price level's y, a time level's x. */
interface Placed {
  level: DrawingLevel;
  /** Its place in its own list. */
  index: number;
  at: number;
}

/**
 * The box as drawn, from its points in CSS px, their prices and the bars they're on (as logical
 * indexes); `scale` and `xOf` place a price and a bar on the pane.
 */
export function gannBox(
  points: readonly Pt[],
  prices: readonly number[],
  bars: readonly number[],
  style: DrawingStyle,
  size: Size,
  scale: PriceScale,
  xOf: (bar: number) => number | null,
  family: string,
  measure: Measure,
): ShapeParts | null {
  const [p1, p2] = points;
  const [bar1, bar2] = bars;
  if (!p1 || !p2 || bar1 === undefined || bar2 === undefined) return null;
  // The fan's and the retracement's levels count from point 2: a box's from point 1.
  const fromFirst = !style.fib.reverse;
  const shown = (levels: readonly DrawingLevel[], at: (coeff: number) => number | null) =>
    levels.flatMap((level, index): Placed[] => {
      const place = level.visible ? at(level.coeff) : null;
      return place === null || !Number.isFinite(place) ? [] : [{ level, index, at: place }];
    });
  const priceLevels = shown(style.levels, (coeff) =>
    scale.y(fibPrice('fib-retracement', prices, coeff, fromFirst)),
  );
  const timeLevels = shown(style.timeLevels, (coeff) =>
    xOf(fanBar([bar1, bar2], coeff, fromFirst)),
  );

  const looks: LookLine[] = [];
  const fills: FillArea[] = [];
  const labels: TextField[] = [];
  const steps: PaintStep[] = [];
  const box = rectOf(p1, p2);
  const { width, lineStyle } = style;
  const stroke = (a: Pt, b: Pt, look: Pick<LookLine, 'color' | 'coeff' | 'level' | 'list'>) => {
    const ends = lineSegment(a, b, false, false, size);
    if (!ends) return;
    const line: LookLine = { a: ends[0], b: ends[1], width, lineStyle, ...look };
    looks.push(line);
    steps.push({ line });
  };
  /** One list's bands and lines: each level's `across` the box, `between` two of them. */
  const paint = (
    levels: readonly Placed[],
    list: LevelList,
    background: { on: boolean; color: string },
    across: (at: number) => [Pt, Pt],
    between: (a: number, b: number) => Rect,
  ) => {
    let before: number | null = null;
    const opacity = opacityOf(background.color);
    for (const { level, index, at } of levels) {
      const { color, coeff } = level;
      const band = background.on && before !== null ? cutRect(between(before, at), size) : null;
      if (band) {
        const fill: FillArea = { points: band, color, opacity };
        fills.push(fill);
        steps.push({ fill });
      }
      stroke(...across(at), { color, coeff, level: index, list });
      before = at;
    }
  };
  paint(
    priceLevels,
    'levels',
    style.fill,
    (y) => [
      { x: box.left, y },
      { x: box.right, y },
    ],
    (a, b) => ({ ...box, top: Math.min(a, b), bottom: Math.max(a, b) }),
  );
  paint(
    timeLevels,
    'timeLevels',
    style.gann.timeFill,
    (x) => [
      { x, y: box.top },
      { x, y: box.bottom },
    ],
    (a, b) => ({ ...box, left: Math.min(a, b), right: Math.max(a, b) }),
  );

  const font = fontOf(GANN_LABEL_SIZE, family);
  const height = GANN_LABEL_SIZE;
  const write = (level: DrawingLevel, place: (width: number) => { left: number; top: number }) => {
    const text = coeffText(level.coeff, false);
    const wide = measure(text, font);
    const field = plainField(text, { ...place(wide), width: wide }, font, height, level.color);
    labels.push(field);
    steps.push({ text: field });
  };
  const sides = style.labelSides;
  for (const { level, at: y } of priceLevels) {
    const top = y - height / 2 + LABEL_DOWN;
    if (sides.left) write(level, (wide) => ({ left: box.left - BESIDE - wide, top }));
    if (sides.right) write(level, () => ({ left: box.right + BESIDE, top }));
  }
  for (const { level, at: x } of timeLevels) {
    if (sides.top) write(level, (wide) => ({ left: x - wide / 2, top: box.top - OVER - height }));
    if (sides.bottom) write(level, (wide) => ({ left: x - wide / 2, top: box.bottom + UNDER }));
  }

  const { angles } = style.gann;
  if (angles.on) {
    const { color } = angles;
    for (const [x, away] of [
      [box.left, box.right],
      [box.right, box.left],
    ] as const) {
      for (const [y, beyond] of [
        [box.top, box.bottom],
        [box.bottom, box.top],
      ] as const) {
        const corner = { x, y };
        for (const { at } of priceLevels) stroke(corner, { x: away, y: at }, { color });
        for (const { at } of timeLevels) stroke(corner, { x: at, y: beyond }, { color });
      }
    }
  }
  // Its four corners, its two points first (a box selected: its Help Center's image; SPEC §4.49).
  const corners = [p1, p2, { x: p2.x, y: p1.y }, { x: p1.x, y: p2.y }];
  const handles: PartHandle[] = corners.map((at, point) => ({ ...at, point, square: false }));
  return {
    lines: [],
    looks,
    fills,
    fillsTakeClicks: true,
    handles,
    frame: null,
    steps,
    labels,
  };
}
