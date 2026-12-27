/**
 * The rings on the selected candles or indicator (docs/SPEC.md §4.52), as TradingView's own
 * images draw them: on every line, column and close at the same bars, one bar in so many that
 * they're at most 120 px apart. Measured on ten of its images, 2025 and 2026: 20 bars at 6 px a
 * bar, 5 at 23.5, 17 at 6.94, 27 at 4.3.
 */

/** At most this far apart, CSS px. */
const RING_SPACING = 120;

/**
 * The number the last bar of a chart's first load has: in most of the images measured, bars
 * counted so that the last is 299 to 301 have their rings where TradingView's are. Two fit others,
 * so where the rings start is provisional (§11).
 */
export const LAST_BAR_NUMBER = 300;

/**
 * A ring every so many bars, at this many px a bar. The library works the bar's width out again as
 * the chart is scrolled, and 6 px can come back as 6.000000000000002 (measured 2026-12-27): 20
 * bars still, not 19, or every ring would jump to another bar.
 */
export const ringStep = (barSpacing: number): number =>
  Math.max(1, Math.floor(RING_SPACING / barSpacing + 1e-6));

/**
 * The bars from `from` to `to` that carry a ring: those whose number is half a step past a whole
 * one. `origin` is bar 0's number, which older history moves back, so the rings stay on their bars.
 */
export function ringBars(from: number, to: number, barSpacing: number, origin: number): number[] {
  const step = ringStep(barSpacing);
  const half = Math.floor(step / 2);
  const first = Math.ceil(from);
  const past = (((first + origin - half) % step) + step) % step;
  const bars: number[] = [];
  for (let bar = past === 0 ? first : first + step - past; bar <= to; bar += step) bars.push(bar);
  return bars;
}
