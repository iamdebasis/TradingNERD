import type { DrawingLevel, DrawingStyle } from '@tradingnerd/core';
import { coeffText, fibPrice, type PriceScale } from './fibs';
import { lineSegment, opacityOf, type Pt, rectOf, type Size, wedge } from './geometry';
import { fontOf } from './paint';
import type { FillArea, LookLine, PaintStep, PartHandle, ShapeParts } from './parts';
import type { Measure, TextField } from './textBox';

/**
 * TradingView's Fib speed resistance fan on a pane (docs/SPEC.md §6.24, D7c), its two points a
 * box's opposite corners: rays from point 1, on to the pane's edge, through the box's far sides,
 * the price levels' where they cross point 2's bar and the time levels' where they cross point
 * 2's price; the bands between them; a grid of every level in the box; and each level's label
 * outside the box's four sides.
 *
 * Its levels count from point 2 (level 0) to point 1 (level 1), a price level at its price, a time
 * level on the nearest whole bar, and with Reverse from point 1 to point 2 (its Help Center's
 * image and its GIF of Reverse, measured: SPEC §4.45). So 0's ray is the box's diagonal, on both
 * sides, and 1's are the box's two sides at point 1, carried on.
 */

/** A label this far off the box's side, then a third of its size, CSS px (its image). */
const OFFSET = 5;
/** The labels' size, CSS px: its dialog has none to choose. */
export const FAN_LABEL_SIZE = 12;

/** The bar a time level is on, from the bars its two points are on. */
export function fanBar(bars: readonly [number, number], coeff: number, reverse: boolean): number {
  const [first, second] = bars;
  const from = reverse ? first : second;
  return Math.round(from + coeff * (reverse ? second - first : first - second));
}

/** A shown level where it is on the pane: a price level's y, a time level's x. */
interface Placed {
  level: DrawingLevel;
  /** Its place in its own list, the price levels' or the time levels'. */
  index: number;
  at: number;
}

/**
 * The fan as drawn, from its points in CSS px, their prices and the bars they're on (as logical
 * indexes); `scale` and `xOf` place a price and a bar on the pane.
 *
 * Painted in TradingView's order, from its image's pixels: the grid, the labels, then the price
 * side and after it the time side, each level's band (from the ray before it, in its own color)
 * and then its ray. So a band tints the grid, the labels it reaches and half of the ray before
 * it. Labels that crowd each other overlap, as its images and videos show them. Every ray has the
 * drawing's one width and style, each its level's color.
 */
export function fibFan(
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
  const { reverse } = style.fib;
  const shown = (levels: readonly DrawingLevel[], at: (coeff: number) => number | null) =>
    levels.flatMap((level, index): Placed[] => {
      const place = level.visible ? at(level.coeff) : null;
      return place === null || !Number.isFinite(place) ? [] : [{ level, index, at: place }];
    });
  const priceLevels = shown(style.levels, (coeff) =>
    scale.y(fibPrice('fib-retracement', prices, coeff, reverse)),
  );
  const timeLevels = shown(style.timeLevels, (coeff) => xOf(fanBar([bar1, bar2], coeff, reverse)));

  const looks: LookLine[] = [];
  const fills: FillArea[] = [];
  const labels: TextField[] = [];
  const steps: PaintStep[] = [];
  const box = rectOf(p1, p2);
  const stroke = (a: Pt, b: Pt, on: boolean, look: Omit<LookLine, 'a' | 'b'>) => {
    const ends = lineSegment(a, b, false, on, size);
    if (!ends) return;
    const line: LookLine = { a: ends[0], b: ends[1], ...look };
    looks.push(line);
    steps.push({ line });
  };
  const { visible, ...grid } = style.grid;
  if (visible) {
    for (const { at: y } of priceLevels) {
      stroke({ x: box.left, y }, { x: box.right, y }, false, grid);
    }
    for (const { at: x } of timeLevels) {
      stroke({ x, y: box.top }, { x, y: box.bottom }, false, grid);
    }
  }

  const font = fontOf(FAN_LABEL_SIZE, family);
  const height = FAN_LABEL_SIZE;
  const away = OFFSET + FAN_LABEL_SIZE / 3;
  const write = (level: DrawingLevel, place: (width: number) => { left: number; top: number }) => {
    const text = coeffText(level.coeff, false);
    const width = measure(text, font);
    const { left, top } = place(width);
    const field: TextField = {
      left,
      top,
      width,
      height,
      lines: [text],
      lineHeight: height,
      font,
      size: FAN_LABEL_SIZE,
      color: level.color,
      wrapWidth: null,
      breakWords: false,
      align: 'left',
      placeholder: false,
      box: null,
      gap: null,
      angle: 0,
      pivot: { x: left, y: top },
    };
    labels.push(field);
    steps.push({ text: field });
  };
  const sides = style.labelSides;
  for (const { level, at: y } of priceLevels) {
    const top = y - height / 2;
    if (sides.left) write(level, (width) => ({ left: box.left - away - width, top }));
    if (sides.right) write(level, () => ({ left: box.right + away, top }));
  }
  for (const { level, at: x } of timeLevels) {
    if (sides.top) {
      write(level, (width) => ({ left: x - width / 2, top: box.top - away - height }));
    }
    if (sides.bottom) write(level, (width) => ({ left: x - width / 2, top: box.bottom + away }));
  }

  const opacity = opacityOf(style.fill.color);
  const { width, lineStyle } = style;
  const side = (levels: readonly Placed[], through: (at: number) => Pt, time?: true) => {
    let before: Pt | null = null;
    for (const { level, index, at } of levels) {
      const target = through(at);
      const band = style.fill.on && before ? wedge(p1, before, target, size) : null;
      if (band) {
        const fill: FillArea = { points: band, color: level.color, opacity };
        fills.push(fill);
        steps.push({ fill });
      }
      // On point 1 itself (both points on one bar, or at one price) it has no way to run.
      if (target.x !== p1.x || target.y !== p1.y) {
        const { color, coeff } = level;
        const own = { color, width, lineStyle, coeff, level: index };
        stroke(p1, target, true, time ? { ...own, time } : own);
      }
      before = target;
    }
  };
  side(priceLevels, (y) => ({ x: p2.x, y }));
  side(timeLevels, (x) => ({ x, y: p2.y }), true);
  const handles: PartHandle[] = [p1, p2].map((at, point) => ({ ...at, point, square: false }));
  return {
    lines: [],
    looks,
    fills,
    fillsTakeClicks: false,
    handles,
    frame: null,
    steps,
    labels,
  };
}
