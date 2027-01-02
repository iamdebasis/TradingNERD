import { bandReach, type DrawingStyle, type VwapRun, type VwapSettings } from '@tradingnerd/core';
import type { Pt } from './geometry';
import type { LineLook } from './paint';

/**
 * TradingView's Anchored VWAP on its pane (docs/SPEC.md §4.60, §6.38, D9c): its line from the
 * anchor's bar to the last, a value at each bar's middle, up to three pairs of bands round it, and
 * the first pair's background.
 */
export interface VwapParts {
  tool: 'anchored-vwap';
  /** Bottom to top: the bands, then the VWAP. Each in the stretches it has values over. */
  lines: { chains: Pt[][]; look: LineLook }[];
  /** Between the first pair, as areas with their corners in order; null when it has none. */
  background: { areas: Pt[][]; color: string } | null;
  /** Where its anchor is on the VWAP: its one handle. */
  anchor: Pt;
  /** Its value at the last bar, for the price scale. */
  last: { price: number; y: number } | null;
  /** The places its lines have rings on while it's selected. */
  rings: Pt[];
}

export interface VwapLayout {
  run: VwapRun;
  settings: VwapSettings;
  style: Pick<DrawingStyle, 'color' | 'width' | 'lineStyle'>;
  /** The chart's bars in view, by index, one past each edge. */
  view: [number, number];
  xOf(bar: number): number | null;
  yOf(price: number): number | null;
  /** The bars with rings between two, as the indicators' selected have them. */
  ringBars(from: number, to: number): readonly number[];
}

export function vwapParts(layout: VwapLayout): VwapParts | null {
  const { run, settings, style, view, xOf, yOf, ringBars } = layout;
  const end = run.from + run.mean.length - 1;
  const from = Math.max(run.from, view[0]);
  const to = Math.min(end, view[1]);
  const meanAt = (bar: number) => run.mean[bar - run.from] ?? Number.NaN;
  const at = (bar: number, price: number): Pt | null => {
    const x = Number.isFinite(price) ? xOf(bar) : null;
    const y = x === null ? null : yOf(price);
    return x === null || y === null ? null : { x, y };
  };
  const anchor = at(run.from, meanAt(run.from));
  if (!anchor) return null;

  /** `times`: so many of a pair's reaches over the VWAP (1, −1), or none for the line itself. */
  const priceOf = (times: number, multiplier: number) => (bar: number) => {
    const mean = meanAt(bar);
    if (times === 0) return mean;
    const spread = run.deviation[bar - run.from] ?? Number.NaN;
    return mean + times * bandReach(settings.mode, multiplier, mean, spread);
  };
  const lines: VwapParts['lines'] = [];
  const rings: Pt[] = [];
  const marked = to >= from ? ringBars(from, to) : [];
  const draw = (price: (bar: number) => number, look: LineLook) => {
    const chains = chainsOf(from, to, (bar) => at(bar, price(bar)));
    if (chains.length > 0) lines.push({ chains, look });
    for (const bar of marked) {
      const ring = at(bar, price(bar));
      if (ring) rings.push(ring);
    }
  };
  for (const band of [...settings.bands].reverse()) {
    if (!band.on) continue;
    if (band.lower.visible) draw(priceOf(-1, band.multiplier), band.lower);
    if (band.upper.visible) draw(priceOf(1, band.multiplier), band.upper);
  }
  draw(priceOf(0, 0), style);

  const [first] = settings.bands;
  let background: VwapParts['background'] = null;
  if (first?.on && settings.background.on) {
    const side = (times: number) => {
      const price = priceOf(times, first.multiplier);
      return chainsOf(from, to, (bar) => at(bar, price(bar)));
    };
    const below = side(-1);
    const areas = side(1).map((top, i) => [...top, ...[...(below[i] ?? [])].reverse()]);
    if (areas.length > 0) background = { areas, color: settings.background.color };
  }
  const price = meanAt(end);
  const y = Number.isFinite(price) ? yOf(price) : null;
  return {
    tool: 'anchored-vwap',
    lines,
    background,
    anchor,
    last: y === null ? null : { price, y },
    rings,
  };
}

/** A line's points from one bar to another, in a chain for each stretch it has values over. */
export function chainsOf(from: number, to: number, at: (bar: number) => Pt | null): Pt[][] {
  const chains: Pt[][] = [];
  let chain: Pt[] = [];
  for (let bar = from; bar <= to; bar++) {
    const point = at(bar);
    if (point) {
      if (chain.length === 0) chains.push(chain);
      chain.push(point);
    } else if (chain.length > 0) chain = [];
  }
  return chains;
}
