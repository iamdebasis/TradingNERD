import { distanceToSegment, type Pt } from './drawings/geometry';

/**
 * What the pointer is on where a line and a candle meet (docs/SPEC.md §4.52). Lightweight Charts
 * gives a candle its whole slot between its high and its low, so an average running through the
 * candles could never be pressed there, even brought in front of them. Ours: the one seen at the
 * pointer. No source of TradingView's shows its rule, so this one is provisional (§11).
 */

/** How far from a line's edge the pointer is still on it, in px: the library's own reach. */
export const LINE_REACH = 3;

/** A point of a plot's line; `drawn` is false where its color is clear. */
export interface LinePoint extends Pt {
  drawn: boolean;
}

/**
 * The pointer's distance from a line through `points`, drawn in steps or straight, or from its
 * points alone when it's drawn as circles. A stretch takes the color of the point it starts at, as
 * the library paints it. Infinite where nothing is drawn.
 */
export function lineDistance(
  at: Pt,
  points: readonly LinePoint[],
  look: 'line' | 'steps' | 'points',
): number {
  let least = Number.POSITIVE_INFINITY;
  points.forEach((point, i) => {
    if (!point.drawn) return;
    const next = points[i + 1];
    if (look === 'points') {
      least = Math.min(least, Math.hypot(at.x - point.x, at.y - point.y));
    } else if (next && look === 'steps') {
      const corner = { x: next.x, y: point.y };
      least = Math.min(least, distanceToSegment(at, point, corner));
      if (next.drawn) least = Math.min(least, distanceToSegment(at, corner, next));
    } else if (next) {
      least = Math.min(least, distanceToSegment(at, point, next));
    }
  });
  return least;
}

/**
 * A candle's body's width in px at this bar spacing, as Lightweight Charts 5.2.1 paints it
 * (optimalCandlestickWidth): 3 px from 2.5 to 4 px a bar, then nearly all of the bar's width and,
 * as bars grow wider, four fifths of it.
 */
export function candleWidth(barSpacing: number): number {
  if (barSpacing >= 2.5 && barSpacing <= 4) return 3;
  const share = 1 - (0.2 * Math.atan(Math.max(4, barSpacing) - 4)) / (Math.PI / 2);
  return Math.max(1, barSpacing * share);
}

/** A candle as painted: the middle of its bar, its prices' heights and its body's width, in px. */
export interface CandleBox {
  x: number;
  open: number;
  high: number;
  low: number;
  close: number;
  width: number;
}

/** Whether the pointer is on the candle itself: its body, or its wick, 1 px wide. */
export function onCandle(at: Pt, { x, open, high, low, close, width }: CandleBox): boolean {
  const off = Math.abs(at.x - x);
  const body = at.y >= Math.min(open, close) - 1 && at.y <= Math.max(open, close) + 1;
  return (off <= width / 2 && body) || (off <= 1 && at.y >= high && at.y <= low);
}
