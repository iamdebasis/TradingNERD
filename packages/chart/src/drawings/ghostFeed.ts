import { type GhostSettings, ghostCandle } from '@tradingnerd/core';
import { candleWidth, onCandle } from '../pick';
import { distanceToSegment, LINE_HIT, type Pt, type Rect, type Size } from './geometry';

/**
 * TradingView's Ghost feed on a pane (docs/SPEC.md §4.59, §6.37, D9b): made-up candles along the
 * lines between its points, a leg at a time, and the lines over them. Which candles a drawing has is
 * the core's (`ghostCandle`); here is where they go. Pure, so each rule is tested on its own;
 * `ghostFeedPaint.ts` paints it.
 */

/** A made-up candle on the pane: its bar's middle and its prices' heights. */
export interface GhostBar {
  x: number;
  high: number;
  low: number;
  open: number;
  close: number;
}

export interface GhostParts {
  tool: 'ghost-feed';
  candles: GhostBar[];
  /** The lines between its points. */
  line: Pt[];
  lineLook: { color: string; width: number };
  /** Its candles' look, and how far apart the chart's bars are, which their width goes by. */
  settings: GhostSettings;
  spacing: number;
  /** How much of its candles shows: 1 less its Transparency. */
  opacity: number;
}

export interface GhostPlace {
  /** Its points on the pane, and the bars they're on (logical indexes). */
  points: readonly Pt[];
  bars: readonly number[];
  seed: number;
  settings: GhostSettings;
  transparency: number;
  color: string;
  width: number;
  /** The symbol's smallest move, which Avg HL counts in. */
  tick: number;
  xOf: (bar: number) => number | null;
  yOf: (price: number) => number | null;
  priceOf: (y: number) => number | null;
  spacing: number;
  size: Size;
}

/** Past the pane's edges its candles still run this far, CSS px. */
const MARGIN = 20;
/** A bar's index this near a whole one is it: a time ahead may come back a hair off. */
const NEAR = 1e-6;

/**
 * The feed laid out on its pane. A leg has a candle on every bar from its left end up to its right
 * one, the bar before it the last: as many as there are bars between its points, as TradingView
 * saves them (twelve legs of a chart published there). They step evenly from the left point's
 * height to the right one's, the last at the right one's (measured on 52 of them), and each has the
 * step's price somewhere in it. A candle's place in the feed is counted from the point its leg
 * starts at, so a leg dragged longer keeps those it had (ours).
 */
export function ghostParts(place: GhostPlace): GhostParts {
  const { points, bars, settings, xOf, size } = place;
  const candles: GhostBar[] = [];
  for (let leg = 0; leg + 1 < points.length; leg++) {
    const a = points[leg] as Pt;
    const b = points[leg + 1] as Pt;
    const from = bars[leg] as number;
    const to = bars[leg + 1] as number;
    const forward = to >= from;
    const [left, right] = forward ? [a, b] : [b, a];
    const first = Math.ceil(Math.min(from, to) - NEAR);
    const count = Math.ceil(Math.max(from, to) - NEAR) - first;
    // Only the bars on the pane, however long the leg.
    const { spacing } = place;
    const x0 = xOf(first);
    if (count < 1 || x0 === null || !(spacing > 0)) continue;
    const start = Math.max(0, Math.ceil((-MARGIN - x0) / spacing));
    const end = Math.min(count - 1, Math.floor((size.width + MARGIN - x0) / spacing));
    for (let i = start; i <= end; i++) {
      const y = left.y + (count > 1 ? ((right.y - left.y) * i) / (count - 1) : 0);
      const candle = candleAt(place, leg, forward ? i : count - 1 - i, y);
      if (candle) candles.push({ x: x0 + i * spacing, ...candle });
    }
  }
  return {
    tool: 'ghost-feed',
    candles,
    line: [...points],
    lineLook: { color: place.color, width: place.width },
    settings,
    spacing: place.spacing,
    opacity: 1 - place.transparency / 100,
  };
}

/** A candle with its step's price, at `y` on the pane, somewhere in it. */
function candleAt(
  { seed, settings, tick, yOf, priceOf }: GhostPlace,
  leg: number,
  index: number,
  y: number,
): Omit<GhostBar, 'x'> | null {
  const price = priceOf(y);
  if (price === null) return null;
  const candle = ghostCandle(seed, leg, index, settings);
  const height = candle.height * tick;
  const bottom = price - candle.at * height;
  const at = (share: number) => yOf(bottom + share * height);
  const [low, high, open, close] = [at(0), at(1), at(candle.open), at(candle.close)];
  if (low === null || high === null || open === null || close === null) return null;
  return { low, high, open, close };
}

/** Whether a point is on the line between its points, or on one of its candles. */
export function onGhost(parts: GhostParts, at: Pt): boolean {
  const { line, lineLook, candles, spacing, settings } = parts;
  const reach = LINE_HIT + lineLook.width / 2;
  if (
    line.some((point, i) => {
      const next = line[i + 1];
      return next !== undefined && distanceToSegment(at, point, next) <= reach;
    })
  ) {
    return true;
  }
  const width = candleWidth(spacing);
  return candles.some((candle) => {
    if (Math.abs(at.x - candle.x) > width / 2 + 1) return false;
    const { open, close } = candle;
    // With no wick shown there's its body alone to take.
    const [high, low] = settings.wick
      ? [candle.high, candle.low]
      : [Math.min(open, close), Math.max(open, close)];
    return onCandle(at, { x: candle.x, open, close, high, low, width });
  });
}

/** Whether a box drawn to select touches one of its candles; its line is the shape's own path. */
export function ghostTouches({ candles, spacing }: GhostParts, rect: Rect): boolean {
  const half = candleWidth(spacing) / 2;
  return candles.some(
    ({ x, high, low }) =>
      x + half >= rect.left && x - half <= rect.right && low >= rect.top && high <= rect.bottom,
  );
}
