import { TimeMap } from '@tradingnerd/chart';
import {
  type Bar,
  type BarClock,
  type PositionLevels,
  parseResolution,
  positionLevels,
  positionRun,
} from '@tradingnerd/core';
import { type DrawingCondition, type PriceMove, PriceWatch } from './alertModel';

/**
 * An alert on a Long or Short position drawing (D9a; docs/SPEC.md §6.36), by TradingView's rules
 * (its blog, Alerts come to long and short position drawings, 28 August 2026): "A single alert
 * watches your entry, stop loss, and take profit. … Entry hit — you get a notification, while the
 * alert keeps watching your exits. Stop or target hit — another notification, and the alert stops.
 * Already past your entry? It still catches your exit."
 */
export type PositionHit = 'entry' | 'target' | 'stop';

/**
 * What {{position.level}} writes: "En" is TradingView's (Help Center, How to use long and short
 * position drawing tools: "price hits En at 54"); its words for the other two aren't shown
 * anywhere: the settings dialog's short names (provisional, docs/SPEC.md §11 item 596).
 */
export const HIT_WORDS: Record<PositionHit, string> = { entry: 'En', target: 'TP', stop: 'SL' };

/**
 * The levels one move of the price reaches, in the order it does: its entry while it hasn't been
 * (`entered`), then its target or its stop, which ends it. A level is reached when the price comes
 * to it from either side; one the price already stands at isn't, nor is any by the first price
 * seen.
 *
 * All three are watched from the start, so a target or a stop reached before the entry ends the
 * alert too: "A single condition covers all three levels (entry, stop-loss, and take-profit)
 * simultaneously" (Help Center). What TradingView does then isn't said: provisional, §11 item 604.
 *
 * Of the low and the high, which came first isn't known (PriceMove): the nearer to where the price
 * was, as the drawing reads its bars (positionRun, §11 item 594).
 */
export function positionHits(
  move: PriceMove,
  { entry, target, stop }: PositionLevels,
  entered: boolean,
): PositionHit[] {
  if (Number.isNaN(move.from)) return [];
  const { from, close } = move;
  const high = Math.max(from, move.high);
  const low = Math.min(from, move.low);
  const path = high - from <= from - low ? [high, low, close] : [low, high, close];
  const hits: PositionHit[] = [];
  let open = entered;
  let at = from;
  for (const to of path) {
    while (at !== to) {
      const ahead: [PositionHit, number][] = [
        ['target', target],
        ['stop', stop],
      ];
      if (!open) ahead.push(['entry', entry]);
      // The nearest one between where it is and where this leg ends.
      let next: [PositionHit, number] | null = null;
      for (const level of ahead) {
        const [, price] = level;
        const between = to > at ? price > at && price <= to : price < at && price >= to;
        if (between && (!next || Math.abs(price - at) < Math.abs(next[1] - at))) next = level;
      }
      if (!next) break;
      hits.push(next[0]);
      if (next[0] !== 'entry') return hits;
      open = true;
      at = entry;
    }
    at = to;
  }
  return hits;
}

/** A level reached, and the bar it was reached on. */
export interface HitOnBar {
  hit: PositionHit;
  bar: Bar;
}

/** A position's alert over its symbol's bars, kept between their updates. */
export class PositionWatch {
  private readonly levels: PositionLevels;
  private readonly watch = new PriceWatch();
  private entered: boolean;
  private last: number;

  /**
   * It starts where the price is. Its entry has been reached when its notification has gone out, or
   * when a bar since the box's left edge holds the entry's price, as the chart shows an open trade
   * (its "Open PnL"): there's no notification for it then.
   */
  constructor(
    condition: DrawingCondition,
    bars: readonly Bar[],
    timeframe: string,
    clock?: BarClock,
  ) {
    const { points, position, tool } = condition;
    this.levels = positionLevels(points) as PositionLevels;
    const last = bars.at(-1) as Bar;
    this.last = last.time;
    this.watch.move(last);
    this.entered = position?.entered ?? false;
    if (this.entered) return;
    const map = TimeMap.fromBars(bars, parseResolution(timeframe), clock);
    const from = Math.floor(map.logicalOf(points[0]?.time ?? Number.NaN) + 1e-6);
    const run = positionRun(bars, from, bars.length - 1, tool === 'long-position', this.levels);
    this.entered = run !== null && run.entry !== null;
  }

  /**
   * The levels reached since the last look, bar by bar: several came in when the computer slept, or
   * the exchange's connection was lost. Up to its target or its stop, where the alert ends.
   */
  update(bars: readonly Bar[]): HitOnBar[] {
    const hits: HitOnBar[] = [];
    let i = bars.length - 1;
    while (i > 0 && (bars[i] as Bar).time > this.last) i--;
    for (; i < bars.length; i++) {
      const bar = bars[i] as Bar;
      const move = this.watch.move(bar);
      if (!move) continue;
      this.last = bar.time;
      for (const hit of positionHits(move, this.levels, this.entered)) {
        hits.push({ hit, bar });
        if (hit !== 'entry') return hits;
        this.entered = true;
      }
    }
    return hits;
  }
}
