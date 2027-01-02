import { TimeMap } from '@tradingnerd/chart';
import {
  type Bar,
  type BarClock,
  type DrawingPoint,
  parseResolution,
  type VwapRun,
  vwapRun,
} from '@tradingnerd/core';
import {
  crossedDown,
  crossedUp,
  type DrawingCondition,
  type DrawingOperator,
  isFibAlertTool,
  levelPrice,
  type PriceMove,
  priceConditionMet,
} from './alertModel';

/**
 * Where a drawing alert's drawing is at a bar (D6b): a line's price there, a parallel channel's
 * two lines, a rectangle's bottom and top, a Fib tool's zone between two levels (D7b). A line's,
 * and a Fib tool's one level's, `lower` and `upper` are its one price.
 */
export interface Band {
  lower: number;
  upper: number;
}

/** A bar's time as the drawings place it: a tick bar's is its first trade's (TimeMap.fromBars). */
export const barTime = (bar: Bar): number =>
  bar.start !== undefined ? bar.start / 1000 : bar.time;

/** The tools whose place at a bar depends on the bars between their points: the sloped ones. */
export const isSloped = (tool: DrawingCondition['tool']): boolean =>
  tool === 'trend-line' ||
  tool === 'ray' ||
  tool === 'extended-line' ||
  tool === 'parallel-channel';

/**
 * A drawing's place on its alert's bars, as the chart draws it on the same bars (docs/SPEC.md
 * §6.25). Its points' times map to bars as the chart's drawings' do (TimeMap): on the timeframe it
 * was drawn on each point is on its bar, and a line runs straight through the bars' places, the
 * hours a market is closed left out. The line goes on past its points, as TradingView's alert on a
 * trend line that ended months before shows (Help Center, Trendline, its image of September 2025):
 * a ray and a segment take the whole line, and a channel both of its lines (provisional, §11). A
 * rectangle is its two prices at any time, a horizontal line its price, and a Fib retracement's
 * or Trend-based fib extension's level its price, past its ends too, as a horizontal ray's
 * (provisional, §11). A vertical line has no price: its alert is a time (verticalCrossed), and so
 * has a line whose two points share a bar's place, which stands on end (null). An Anchored VWAP is
 * its own line, worked out from every bar since its anchor's, as on the chart: never from a part of
 * them (null), and again as the last one trades (moved; D9c).
 */
export class DrawingLevels {
  private readonly map: TimeMap;
  private readonly band: (logical: number) => Band | null;
  private readonly condition: DrawingCondition;
  /** An Anchored VWAP as last worked out, and its anchor's bar; null before its anchor's here. */
  private vwap: VwapRun | null = null;
  private readonly anchor: number | null = null;

  /** `ended`: whether the symbol has no bars older than the first of these. */
  constructor(
    condition: DrawingCondition,
    bars: readonly Bar[],
    timeframe: string,
    clock?: BarClock,
    ended = false,
  ) {
    this.condition = condition;
    this.map = TimeMap.fromBars(bars, parseResolution(timeframe), clock);
    if (condition.tool === 'anchored-vwap') {
      const at = this.map.logicalOf(condition.points[0]?.time ?? Number.NaN);
      // The bar that holds it, as the chart's (DrawingEngine's volumeBar).
      const bar = Math.floor(at + 1e-6);
      this.anchor = bar >= 0 ? bar : ended ? 0 : null;
      this.moved(bars);
      this.band = (logical) => this.vwapAt(Math.floor(logical + 1e-6));
    } else {
      this.band =
        bars.length === 0 ? () => null : bandOf(condition, (time) => this.map.logicalOf(time));
    }
  }

  /** The last bar traded: an Anchored VWAP moves with it. */
  moved(bars: readonly Bar[]): void {
    const { source } = this.condition;
    if (this.anchor === null || !source) return;
    this.vwap = vwapRun(bars, this.anchor, source, this.vwap);
  }

  private vwapAt(bar: number): Band | null {
    const price = this.vwap?.mean[bar - (this.anchor ?? 0)];
    return price === undefined || Number.isNaN(price) ? null : { lower: price, upper: price };
  }

  /** The drawing's band at a time, UTC seconds (a bar's, as barTime gives it). */
  at(time: number): Band | null {
    return this.band(this.map.logicalOf(time));
  }
}

/** A drawing's band at each logical index of its bars, from where its points' times fall. */
function bandOf(
  condition: DrawingCondition,
  logicalOf: (time: number) => number,
): (logical: number) => Band | null {
  const { tool, points, fib } = condition;
  if (isFibAlertTool(tool)) {
    // The zone's bounds whichever is the higher: moving the drawing can turn them round.
    const prices = (fib?.levels ?? []).map((level) =>
      levelPrice({ tool, points, reverse: fib?.reverse ?? false, log: fib?.log }, level.coeff),
    );
    if (prices.length === 0 || !prices.every(Number.isFinite)) return () => null;
    const band = { lower: Math.min(...prices), upper: Math.max(...prices) };
    return () => band;
  }
  const [a, b, c] = points as [DrawingPoint, DrawingPoint, DrawingPoint];
  switch (tool) {
    case 'horizontal-line':
    case 'horizontal-ray': {
      const band = { lower: a.price, upper: a.price };
      return () => band;
    }
    // A time, and three prices of its own (positionWatch.ts), and one worked out from the bars.
    case 'vertical-line':
    case 'long-position':
    case 'short-position':
    case 'anchored-vwap':
      return () => null;
    case 'rectangle': {
      const band = { lower: Math.min(a.price, b.price), upper: Math.max(a.price, b.price) };
      return () => band;
    }
    case 'parallel-channel': {
      // Its second line through point 3, parallel to the first (channels.ts, channelOffset).
      const line = lineThrough(a, b, logicalOf);
      if (!line) return () => null;
      const offset = c.price - line(logicalOf(c.time));
      return (logical) => {
        const first = line(logical);
        const second = first + offset;
        return { lower: Math.min(first, second), upper: Math.max(first, second) };
      };
    }
    default: {
      const line = lineThrough(a, b, logicalOf);
      if (!line) return () => null;
      return (logical) => {
        const price = line(logical);
        return { lower: price, upper: price };
      };
    }
  }
}

/** The line through two points, as its price at a logical index; null when it stands on end. */
function lineThrough(
  a: DrawingPoint,
  b: DrawingPoint,
  logicalOf: (time: number) => number,
): ((logical: number) => number) | null {
  const from = logicalOf(a.time);
  const to = logicalOf(b.time);
  if (!Number.isFinite(from) || !Number.isFinite(to) || from === to) return null;
  const slope = (b.price - a.price) / (to - from);
  return (logical) => a.price + slope * (logical - from);
}

/** A move against a level that moves: each price less the level where it was. */
function against(move: PriceMove, before: number, now: number): PriceMove {
  return {
    from: move.from - before,
    low: move.low - now,
    high: move.high - now,
    close: move.close - now,
  };
}

/**
 * Whether one update of the price meets a drawing alert's operator, against the drawing's band at
 * the update's bar (`now`) and at the bar of the update before it (`before`; null for the first
 * price seen, as is a move whose `from` is NaN). Each price is measured from the drawing where it
 * was, so a sloped line moving on with the bars isn't a move of the price.
 *
 * - **Crossing, Crossing Up, Crossing Down** on a line: the price reached it from one side, as a
 *   price alert's value (priceConditionMet).
 * - **Greater Than, Less Than**: above the line, or a rectangle's top ("Tracks when price is above
 *   the upper boundary of the rectangle"); below it, or its bottom (TradingView's blog, Rectangle
 *   alerts now support Greater than and Less than conditions, 21 August 2026).
 * - **Entering, Exiting**: "Trigger when the value reaches a channel's boundaries from a certain
 *   direction" (Help Center, Getting started with technical alerts): from outside to a boundary,
 *   or from inside to one, each a crossing of that boundary.
 * - **Inside, Outside**: strictly between the boundaries, or strictly beyond one: for 100,000 to
 *   105,000, "The Inside channel operator will trigger the alert at $100,000.01 and $104,999.99.
 *   The Outside channel operator will trigger the alert at $99,999.99 and $105,000.01" (Help
 *   Center, Learn how to configure alerts).
 *
 * The first price seen crosses, enters and exits nothing; where it stands meets the other four.
 */
export function drawingConditionMet(
  operator: DrawingOperator,
  move: PriceMove,
  before: Band | null,
  now: Band,
): boolean {
  const first = before === null || Number.isNaN(move.from);
  const lower = against(move, first ? Number.NaN : before.lower, now.lower);
  const upper = against(move, first ? Number.NaN : before.upper, now.upper);
  switch (operator) {
    case 'crossing':
    case 'crossing_up':
    case 'crossing_down':
      return priceConditionMet({ operator, value: 0 }, lower);
    case 'greater_than':
      return first ? upper.close > 0 : upper.high > 0;
    case 'less_than':
      return first ? lower.close < 0 : lower.low < 0;
    case 'entering':
      return !first && (crossedUp(lower, 0) || crossedDown(upper, 0));
    case 'exiting':
      return !first && (crossedDown(lower, 0) || crossedUp(upper, 0));
    case 'inside':
      return first ? lower.close > 0 && upper.close < 0 : lower.high > 0 && upper.low < 0;
    case 'outside':
      return first ? lower.close < 0 || upper.close > 0 : lower.low < 0 || upper.high > 0;
    // A position's three levels are watched on their own (positionWatch.ts).
    case 'hits':
      return false;
  }
}

/**
 * Whether a vertical line at `time` (UTC seconds) was crossed between two checks at `before` and
 * `now` (ms): "Symbol crosses Vertical Line … Once the line is crossed, the alert will trigger"
 * (Help Center, How do I set an alert at a preset time?). A line already behind when its alert
 * starts was crossed before it, and never triggers it (provisional, docs/SPEC.md §11).
 */
export const verticalCrossed = (time: number, before: number, now: number): boolean =>
  before < time * 1000 && time * 1000 <= now;
