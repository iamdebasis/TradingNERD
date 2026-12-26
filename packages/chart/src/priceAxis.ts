import { type ISeriesApi, PriceScaleMode, type SeriesType } from 'lightweight-charts';
import { fromLogUnits, toLogUnits } from './logPrice';
import type { PriceRange } from './priceZoom';

/**
 * A price scale as its gestures move it (docs/SPEC.md §6.28, D7f): its range in the scale's own
 * units, which go up the pane evenly. On a regular scale they're the prices themselves; on a
 * logarithmic one, their logarithms. Stretching and shifting the range is then the same straight
 * sum on both (priceZoom.ts), and a price keeps its place under the pointer.
 */
export interface PriceAxis {
  /** What it shows, from the bottom margin to the top one, in its units. */
  range: PriceRange;
  /** Shows another range, in its units, with auto-scale off, as the library's own drags leave it. */
  setRange(range: PriceRange): void;
  toUnits(price: number): number;
  toPrice(units: number): number;
}

/** Two places on a logarithmic scale with room above every offset: what the scale is asked with. */
const PROBE: PriceRange = { from: 20, to: 21 };

export const isLogScale = (series: ISeriesApi<SeriesType>): boolean =>
  series.priceScale().options().mode === PriceScaleMode.Logarithmic;

/**
 * A pane's price scale, by the series it's of and the pane's height (px); null while it shows
 * nothing.
 *
 * Lightweight Charts 5.2.1 takes a logarithmic scale's range in its own units but gives it back as
 * prices rounded to the tick, and keeps to itself the offset it uses (logPrice.ts), which stays as
 * it was while auto-scale is off. So the scale is asked: given a known range, its prices say the
 * offset, and where its ends lie say the margins. The range it had, and its auto-scale, go back
 * before anything is painted.
 */
export function readPriceAxis(series: ISeriesApi<SeriesType>, height: number): PriceAxis | null {
  const scale = series.priceScale();
  const shown = scale.getVisibleRange();
  if (!shown) return null;
  const setRange = (range: PriceRange) => scale.setVisibleRange(range);
  if (!isLogScale(series)) {
    return { range: shown, setRange, toUnits: (price) => price, toPrice: (units) => units };
  }
  const low = series.coordinateToPrice(height - 1);
  const high = series.coordinateToPrice(0);
  if (low === null || high === null || height <= 1) return null;
  const auto = scale.options().autoScale;
  setRange(PROBE);
  const digits = Math.round(PROBE.from - Math.log10(scale.getVisibleRange()?.from ?? 1));
  const toUnits = (price: number) => toLogUnits(price, digits);
  const toPrice = (units: number) => fromLogUnits(units, digits);
  const bottom = series.priceToCoordinate(toPrice(PROBE.from)) ?? height - 1;
  const top = series.priceToCoordinate(toPrice(PROBE.to)) ?? 0;
  const perPixel = (toUnits(high) - toUnits(low)) / (height - 1);
  const at = (y: number) => toUnits(high) - y * perPixel;
  const range = { from: at(bottom), to: at(top) };
  setRange(range);
  if (auto) scale.setAutoScale(true);
  return { range, setRange, toUnits, toPrice };
}

/**
 * A pane's price scale logarithmic, or regular again. With auto-scale on it fits the bars either
 * way; with it off, the prices at its ends stay there. The library means to keep them too, but
 * applyOptions merges the new mode before the scale compares it with its old one (5.2.1), so the
 * old range would be read in the new units: a scale of 4,803 to 176,266 as logarithms.
 */
export function setLogScale(series: ISeriesApi<SeriesType>, height: number, log: boolean): void {
  const scale = series.priceScale();
  if (isLogScale(series) === log) return;
  const mode = log ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal;
  const before = scale.options().autoScale ? null : readPriceAxis(series, height);
  if (!before) {
    scale.applyOptions({ mode });
    return;
  }
  const from = before.toPrice(before.range.from);
  const to = before.toPrice(before.range.to);
  // Auto-scale on for a moment, so the library picks the offset for the bars shown.
  scale.applyOptions({ mode, autoScale: true });
  const now = readPriceAxis(series, height);
  if (now) now.setRange({ from: now.toUnits(from), to: now.toUnits(to) });
  else scale.applyOptions({ autoScale: false });
}
