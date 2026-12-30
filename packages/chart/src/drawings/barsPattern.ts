import {
  type PatternBar,
  type PatternSettings,
  type PatternShape,
  patternPrices,
  patternShape,
} from '@tradingnerd/core';
import { distanceToSegment, LINE_HIT, type Pt, type Rect, type Size } from './geometry';

/**
 * TradingView's Bars pattern on a pane (docs/SPEC.md §4.59, §6.37, D9b): the chart's bars as they
 * were copied, spread evenly between its two points on one straight scale through them, each a bar
 * 3 px wide or all of them a line; and while it's being placed, a line down the pane at each of its
 * two bars and one that joins the clicks. Pure, so each rule is tested on its own;
 * `barsPatternPaint.ts` paints it.
 */

/** One of its bars: its bar's middle, and its top and bottom. */
export interface PatternSpan {
  x: number;
  top: number;
  bottom: number;
}

export interface PatternParts {
  tool: 'bars-pattern';
  /** Its bars on the pane, from its first point to its second; none for a line, or guides. */
  bars: PatternSpan[];
  /** Its line's points on the pane, one past each edge where there is one; none for bars. */
  line: Pt[];
  /** While it's placed: the two bars it goes from and to, and the line between the clicks. */
  guides: { xs: number[]; join: [Pt, Pt] | null; height: number } | null;
  color: string;
  /** The box round all of it that shows, so what's far from it is told at once. */
  box: Rect | null;
}

/** A bar's width at any zoom (measured: 6 device px at 2×, 3 at 1.25×). */
export const PATTERN_BAR = 3;
/** Its line's thickness (measured on a chart published with one). */
export const PATTERN_LINE = 2;
/** Past the pane's edges its bars still run this far, so none is cut where it shows. */
const MARGIN = 20;

/**
 * Its shapes as last worked out, by the bars copied: the same for every pan and zoom, and for each
 * step of a drag, whose drawings share their bars.
 */
const shapes = new WeakMap<readonly PatternBar[], { key: string; shape: PatternShape }>();

function shapeFor(
  bars: readonly PatternBar[],
  settings: PatternSettings,
  log: boolean,
): PatternShape {
  const key = `${settings.mode}|${settings.mirrored}|${settings.flipped}|${log}`;
  const kept = shapes.get(bars);
  if (kept?.key === key) return kept.shape;
  const shape = patternShape(bars, settings, log);
  shapes.set(bars, { key, shape });
  return shape;
}

export interface PatternPlace {
  bars: readonly PatternBar[];
  settings: PatternSettings;
  /** Its two points across the pane, and the prices they're at. */
  x: [number, number];
  prices: [number, number];
  /** Where a price is on the pane, or null where it can't be. */
  yOf: (price: number) => number | null;
  /** The pane's scale is logarithmic. */
  log: boolean;
  color: string;
  size: Size;
}

/** The pattern laid out on its pane: only what shows of it, however many bars it has. */
export function patternParts(place: PatternPlace): PatternParts {
  const { bars, settings, x, prices, yOf, color, size } = place;
  const [first, last] = prices;
  const shape = shapeFor(bars, settings, place.log && first > 0 && last > 0);
  const priceOf = patternPrices(shape, first, last);
  const parts: PatternParts = {
    tool: 'bars-pattern',
    bars: [],
    line: [],
    guides: null,
    color,
    box: null,
  };
  const steps = shape.bars.length - 1;
  if (steps < 1) return parts;
  const pitch = (x[1] - x[0]) / steps;
  const lines = settings.mode !== 'hl' && settings.mode !== 'oc';
  const [from, to] = shownSteps(x[0], pitch, steps, size, lines ? 1 : 0);
  for (let i = from; i <= to; i++) {
    const bar = shape.bars[i];
    if (!bar) continue;
    const top = yOf(priceOf(bar.top));
    const bottom = lines ? top : yOf(priceOf(bar.bottom));
    if (top === null || bottom === null) continue;
    const at = x[0] + pitch * i;
    if (lines) parts.line.push({ x: at, y: top });
    else parts.bars.push({ x: at, top: Math.min(top, bottom), bottom: Math.max(top, bottom) });
  }
  parts.box = boxOf(parts);
  return parts;
}

/** The steps from `start` by `pitch` that show, and `more` beyond each edge: from one to another. */
function shownSteps(
  start: number,
  pitch: number,
  last: number,
  size: Size,
  more: number,
): [number, number] {
  const low = -MARGIN;
  const high = size.width + MARGIN;
  if (pitch === 0) return start >= low && start <= high ? [0, last] : [0, -1];
  const a = (low - start) / pitch;
  const b = (high - start) / pitch;
  const from = Math.max(0, Math.ceil(Math.min(a, b)) - more);
  const to = Math.min(last, Math.floor(Math.max(a, b)) + more);
  return [from, to];
}

function boxOf({ bars, line }: PatternParts): Rect | null {
  const box: Rect = {
    left: Number.POSITIVE_INFINITY,
    top: Number.POSITIVE_INFINITY,
    right: Number.NEGATIVE_INFINITY,
    bottom: Number.NEGATIVE_INFINITY,
  };
  const grow = (x: number, top: number, bottom: number) => {
    box.left = Math.min(box.left, x);
    box.right = Math.max(box.right, x);
    box.top = Math.min(box.top, top);
    box.bottom = Math.max(box.bottom, bottom);
  };
  for (const { x, top, bottom } of bars) grow(x, top, bottom);
  for (const { x, y } of line) grow(x, y, y);
  return box.left <= box.right ? box : null;
}

/**
 * What shows while it's placed (TradingView's GIF of 2025, and videos' stills): a line down the
 * pane at the bar clicked and one at the pointer's, and a line between the two places.
 */
export function patternGuides(points: readonly Pt[], color: string, size: Size): PatternParts {
  const [a, b] = points;
  return {
    tool: 'bars-pattern',
    bars: [],
    line: [],
    guides: {
      xs: points.map(({ x }) => x),
      join: a && b && (a.x !== b.x || a.y !== b.y) ? [a, b] : null,
      height: size.height,
    },
    color,
    box: null,
  };
}

/** Whether a point is on one of its bars, or on its line, within a line's reach. */
export function onPattern({ bars, line, box }: PatternParts, at: Pt): boolean {
  const reach = LINE_HIT + PATTERN_BAR / 2;
  if (
    !box ||
    at.x < box.left - reach ||
    at.x > box.right + reach ||
    at.y < box.top - reach ||
    at.y > box.bottom + reach
  ) {
    return false;
  }
  return (
    bars.some(
      ({ x, top, bottom }) =>
        Math.abs(at.x - x) <= reach && at.y >= top - LINE_HIT && at.y <= bottom + LINE_HIT,
    ) ||
    line.some((point, i) => {
      const next = line[i + 1];
      return (
        next !== undefined && distanceToSegment(at, point, next) <= LINE_HIT + PATTERN_LINE / 2
      );
    })
  );
}
