/**
 * A price scale's range, low to high, in its own units: prices, or their logarithms on a
 * logarithmic scale (priceAxis.ts).
 */
export interface PriceRange {
  from: number;
  to: number;
}

/**
 * Stretches a price range by `factor` around `anchor`, a price that keeps its place on screen.
 * Above 1 zooms in (taller candles), below 1 zooms out. The price scale maps its range linearly
 * onto the pane (inside the margins), so keeping the anchor's share of the range keeps its y.
 */
export function scalePriceRange(range: PriceRange, factor: number, anchor: number): PriceRange {
  return {
    from: anchor - (anchor - range.from) / factor,
    to: anchor + (range.to - anchor) / factor,
  };
}

/**
 * The range that shows prices `low` to `high` from the pane's top edge to its bottom (Zoom in's
 * area, D6a). The scale maps its range onto the pane inside its margins, its highest price at
 * `top` px and its lowest at `bottom` px (where they show now: the margins' size doesn't change
 * with the range), so the range is the area's less the share of it the margins show. `height`:
 * the pane's, px.
 */
export function priceRangeShowing(
  low: number,
  high: number,
  height: number,
  top: number,
  bottom: number,
): PriceRange {
  const perPixel = (high - low) / (height - 1);
  const to = high - top * perPixel;
  return { from: to - (bottom - top) * perPixel, to };
}
