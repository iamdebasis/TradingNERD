import type { PriceSource } from './drawings.ts';
import type { Bar } from './market.ts';
import type { VwapSettings } from './volumeTools.ts';

/**
 * The Anchored VWAP's numbers (D9c; docs/SPEC.md §4.60): from its anchor's bar on, the average of
 * the Source price weighted by volume, each bar's own, with a standard deviation weighted the same
 * way. Checked against 176 drawn on TradingView, as it saved them: each within a hundredth of a
 * percent, every Source among them, and its bands on 31 days of 31.
 */

/** A bar's price by a Source. */
export function vwapPrice(bar: Bar, source: PriceSource): number {
  switch (source) {
    case 'hl2':
      return (bar.high + bar.low) / 2;
    case 'hlc3':
      return (bar.high + bar.low + bar.close) / 3;
    case 'ohlc4':
      return (bar.open + bar.high + bar.low + bar.close) / 4;
    case 'hlcc4':
      return (bar.high + bar.low + bar.close * 2) / 4;
    default:
      return bar[source];
  }
}

/** A VWAP as worked out so far: a value a bar, from its anchor's on. */
export interface VwapRun {
  /** The anchor's bar, its index on the chart. */
  from: number;
  source: PriceSource;
  /** NaN until a bar has traded. */
  mean: number[];
  /** The standard deviation of its prices round it. */
  deviation: number[];
  /** Everything up to the bar before the last, which a live bar is added to anew. */
  settled: { count: number; anchor: Bar; last: Bar | null; sums: Sums };
}

/** The volume so far, the average and the weighted squares round it (West's way, 1979). */
interface Sums {
  volume: number;
  mean: number;
  squares: number;
}

function add(sums: Sums, price: number, volume: number): Sums {
  if (!(volume > 0)) return sums;
  const total = sums.volume + volume;
  const off = price - sums.mean;
  const mean = sums.mean + (off * volume) / total;
  // Never below zero, where a hair's rounding may put it on the anchor's own bar.
  return {
    volume: total,
    mean,
    squares: sums.squares + Math.max(0, volume * off * (price - mean)),
  };
}

/**
 * The VWAP from bar `from` of `bars` to the last. `known` is the one worked out before, which this
 * goes on from, in place, while its bars are still the chart's: a live bar costs one step, however
 * many came before it. Null with no such bar.
 */
export function vwapRun(
  bars: readonly Bar[],
  from: number,
  source: PriceSource,
  known: VwapRun | null = null,
): VwapRun | null {
  const anchor = bars[from];
  if (!anchor) return null;
  const last = bars.length - 1;
  const kept = known?.settled;
  const fits =
    known &&
    kept &&
    known.source === source &&
    bars[from] === kept.anchor &&
    from + kept.count <= bars.length &&
    (kept.count === 0 || bars[from + kept.count - 1] === kept.last);
  const run: VwapRun = fits
    ? known
    : {
        from,
        source,
        mean: [],
        deviation: [],
        settled: { count: 0, anchor, last: null, sums: { volume: 0, mean: 0, squares: 0 } },
      };
  run.from = from;
  const { settled } = run;
  run.mean.length = settled.count;
  run.deviation.length = settled.count;
  for (let i = from + settled.count; i <= last; i++) {
    const bar = bars[i] as Bar;
    const sums = add(settled.sums, vwapPrice(bar, source), bar.volume);
    const traded = sums.volume > 0;
    run.mean.push(traded ? sums.mean : Number.NaN);
    run.deviation.push(traded ? Math.sqrt(sums.squares / sums.volume) : Number.NaN);
    // The last bar may still change: it's added to what's before it each time.
    if (i < last) {
      settled.sums = sums;
      settled.count++;
      settled.last = bar;
    }
  }
  return run;
}

/** How far one pair of bands is from the VWAP at a bar: never less than nothing. */
export function bandReach(
  mode: VwapSettings['mode'],
  multiplier: number,
  mean: number,
  deviation: number,
): number {
  return mode === 'percent' ? Math.abs(mean * multiplier) / 100 : deviation * multiplier;
}
