import type { Drawing, DrawingPoint, DrawingStyle } from './drawings.ts';
import type { Bar } from './market.ts';

/**
 * The other four of TradingView's Forecasting tools (D9b; docs/SPEC.md §4.59): the Position
 * forecast, the Bars pattern, the Ghost feed and the Sector. What their settings keep, and the
 * rules the chart, the settings and the templates share: a forecast's result, a pattern's drawn
 * bars and where its second point goes, a ghost feed's made-up candles. The chart draws them
 * (packages/chart: forecast.ts, barsPattern.ts, ghostFeed.ts, sector.ts).
 */

// ---- the Position forecast ----

/** A Position forecast's own colors, in its Style tab's order after its Line. */
export const FORECAST_COLORS = [
  'sourceText',
  'sourceBackground',
  'sourceBorder',
  'targetText',
  'targetBackground',
  'targetBorder',
  'successText',
  'successBackground',
  'failureText',
  'failureBackground',
] as const;
export type ForecastColor = (typeof FORECAST_COLORS)[number];
export type ForecastSettings = Record<ForecastColor, string>;

/** The rows of its Style tab, as TradingView names them (its Help Center's image of 2025). */
export const FORECAST_COLOR_NAMES: Record<ForecastColor, string> = {
  sourceText: 'Source text',
  sourceBackground: 'Source background',
  sourceBorder: 'Source border',
  targetText: 'Target text',
  targetBackground: 'Target background',
  targetBorder: 'Target border',
  successText: 'Success text',
  successBackground: 'Success background',
  failureText: 'Failure text',
  failureBackground: 'Failure background',
};

/**
 * TradingView's own defaults (Charting Library docs, PredictionLineToolOverrides, read
 * 2026-12-28), its boxes and their borders 10% see-through, their text not (its `transparency` 10;
 * measured on its Help Center's image: #4A70F6 over white where the line itself is #3861F6, and
 * #3A62F6 where the border lies over its box).
 */
export const DEFAULT_FORECAST: ForecastSettings = {
  sourceText: '#FFFFFF',
  sourceBackground: '#2962FFE6',
  sourceBorder: '#2962FFE6',
  targetText: '#FFFFFF',
  targetBackground: '#2962FFE6',
  targetBorder: '#2962FFE6',
  successText: '#FFFFFF',
  successBackground: '#4CAF50E6',
  failureText: '#FFFFFF',
  failureBackground: '#F23645E6',
};

export type ForecastResult = 'success' | 'failure';

/**
 * Whether a forecast came true, by the close of its target date's own bar: at the target or past
 * it, on its side of the source. That bar alone counts: on TradingView a target of 29,265.25 whose
 * bar closed at 29,240.50 says FAILURE though earlier bars had traded above 29,300 (NQ1! 5m, a
 * video's still; docs/SPEC.md §4.59). A close just on the target is a success (provisional §11).
 */
export function forecastResult(
  source: DrawingPoint,
  target: DrawingPoint,
  close: number,
): ForecastResult {
  const reached = target.price < source.price ? close <= target.price : close >= target.price;
  return reached ? 'success' : 'failure';
}

// ---- the Bars pattern ----

/** A Bars pattern's Mode drop-down, in its order (TradingView's Help Center's images of 2025). */
export const PATTERN_MODES = ['hl', 'oc', 'close', 'open', 'high', 'low', 'hl2'] as const;
export type PatternMode = (typeof PATTERN_MODES)[number];

export const PATTERN_MODE_NAMES: Record<PatternMode, string> = {
  hl: 'HL bars',
  oc: 'OC bars',
  close: 'Line - close',
  open: 'Line - open',
  high: 'Line - high',
  low: 'Line - low',
  hl2: 'Line - HL/2',
};

/** A Bars pattern's settings; its color is the drawing's own. */
export interface PatternSettings {
  mode: PatternMode;
  /** Upside down (TradingView's Japanese "上下反転"). */
  mirrored: boolean;
  /** Left to right ("左右反転"; the Traditional Chinese "水平翻轉"). */
  flipped: boolean;
}

/** TradingView's own (Charting Library docs, BarspatternLineToolOverrides: mode 0, both off). */
export const DEFAULT_PATTERN: PatternSettings = { mode: 'hl', mirrored: false, flipped: false };

/** A copied bar: its open, high, low and close. */
export type PatternBar = readonly [open: number, high: number, low: number, close: number];

/**
 * The most bars a pattern copies (ours: TradingView gives no limit; this keeps a drawing's save
 * small; provisional §11). The second point goes no further: nothing is cut in silence.
 */
export const MAX_PATTERN_BARS = 5_000;

export function patternBar(bar: Pick<Bar, 'open' | 'high' | 'low' | 'close'>): PatternBar {
  return [bar.open, bar.high, bar.low, bar.close];
}

/**
 * A pattern's bars as they're drawn, from its first point to its second, on a scale of its own
 * (upside down, below zero): each a bar from `top` to `bottom`, or for a line one value, `top` and
 * `bottom` alike. `first` and `last` are the values its two points stand for: the first bar's high
 * and the last bar's low; its open and close for OC bars; the line's two ends for a line (measured
 * on TradingView's images with the bars' own prices, and exact in the points of drawings published
 * there: docs/SPEC.md §4.59).
 */
export interface PatternShape {
  bars: { top: number; bottom: number }[];
  first: number;
  last: number;
  /** Its values are its prices' logarithms, for a logarithmic scale; else the prices themselves. */
  log: boolean;
}

/**
 * `log`: the pane's scale is logarithmic. A pattern keeps its look on the screen there, so it's
 * worked out in logarithms (a TradingView chart of oil, May 2022: the scale it saved, 0.84348, is
 * its points' logarithms' over its bars'; its picture is 1.2 px off that, 3.9 off plain prices).
 * One with a price of zero or under has none: it's worked out in prices (ours).
 */
export function patternShape(
  bars: readonly PatternBar[],
  settings: PatternSettings,
  log = false,
): PatternShape {
  const { mode, mirrored, flipped } = settings;
  const logs = log && bars.every((bar) => bar.every((price) => price > 0));
  const own = logs
    ? bars.map((bar) => bar.map(Math.log) as [number, number, number, number])
    : bars;
  // A bar seen upside down has its high at its low, and one seen backwards opens at its close.
  const seen = own.map(([open, high, low, close]) => {
    const [from, to] = flipped && mode === 'oc' ? [close, open] : [open, close];
    return mirrored
      ? { open: -from, high: -low, low: -high, close: -to }
      : { open: from, high, low, close: to };
  });
  if (flipped) seen.reverse();
  const start = seen[0];
  const end = seen.at(-1);
  if (!start || !end) return { bars: [], first: 0, last: 0, log: logs };
  if (mode === 'hl') {
    return {
      bars: seen.map(({ high, low }) => ({ top: high, bottom: low })),
      first: start.high,
      last: end.low,
      log: logs,
    };
  }
  if (mode === 'oc') {
    return {
      bars: seen.map(({ open, close }) => ({
        top: Math.max(open, close),
        bottom: Math.min(open, close),
      })),
      first: start.open,
      last: end.close,
      log: logs,
    };
  }
  // A line's own price: upside down, the line of the highs is still the highs'.
  const value = ({ open, high, low, close }: (typeof seen)[number]): number => {
    if (mode === 'close') return close;
    if (mode === 'open') return open;
    if (mode === 'hl2') return (high + low) / 2;
    return (mode === 'high') !== mirrored ? high : low;
  };
  return {
    bars: seen.map((bar) => ({ top: value(bar), bottom: value(bar) })),
    first: value(start),
    last: value(end),
    log: logs,
  };
}

/**
 * How a pattern's own values go to the chart's prices: one straight scale through its two points
 * ("stretch it": every bar of a pattern dragged longer is on it, measured on a guide's pictures;
 * docs/SPEC.md §4.59). A pattern whose two values are the same is only moved. A shape in
 * logarithms needs both prices over zero.
 */
export function patternPrices(
  shape: Pick<PatternShape, 'first' | 'last' | 'log'>,
  first: number,
  last: number,
): (value: number) => number {
  const by = scaleOf(shape, first, last);
  if (shape.log) return (value) => first * Math.exp((value - shape.first) * by);
  return (value) => first + (value - shape.first) * by;
}

function scaleOf(
  shape: Pick<PatternShape, 'first' | 'last' | 'log'>,
  first: number,
  last: number,
): number {
  const span = shape.last - shape.first;
  if (span === 0) return 1;
  return (shape.log ? Math.log(last / first) : last - first) / span;
}

/** The price its last value is at, its first at `first`, on a scale `by` times its own. */
function lastPrice(shape: PatternShape, first: number, by: number): number {
  const reach = (shape.last - shape.first) * by;
  return shape.log ? first * Math.exp(reach) : first + reach;
}

/**
 * A pattern's points just placed, its first bar's and its last one's: the one clicked first where it
 * was clicked, the other as its bars have it, at their own size (exact in three patterns published
 * on TradingView: PENN, 1D). `clicked`: which of the two was clicked first, the last one when it was
 * placed from right to left (ours: no source shows that; provisional §11).
 */
export function placedPattern(
  bars: readonly PatternBar[],
  settings: PatternSettings,
  points: readonly [DrawingPoint, DrawingPoint],
  log = false,
  clicked: 'first' | 'last' = 'first',
): [DrawingPoint, DrawingPoint] {
  const [from, to] = points;
  const { price } = clicked === 'first' ? from : to;
  const shape = patternShape(bars, settings, log && price > 0);
  // Backwards from its last, it's as far the other way.
  const other = lastPrice(shape, price, clicked === 'first' ? 1 : -1);
  return clicked === 'first'
    ? [{ ...from }, { time: to.time, price: other }]
    : [{ time: from.time, price: other }, { ...to }];
}

/**
 * The drawing in another style, its text and its points kept, but for a Bars pattern whose Mode,
 * Mirrored or Flipped changed: its first point stays and its second goes where its bars' last one
 * is now, on the scale it had. TradingView's does so with Mode (AAPL on its Help Center's images:
 * 237.75 kept, 255.56 to 257.74 from HL to OC bars) and, by what a published BTCUSD drawing's two
 * points work back to, with Flipped (docs/SPEC.md §4.59); with Mirrored it's provisional (§11).
 * `log`: its pane's scale is logarithmic.
 */
export function withDrawingStyle(drawing: Drawing, style: DrawingStyle, log = false): Drawing {
  const next: Drawing = { ...drawing, style };
  const { bars } = drawing;
  const [from, to] = drawing.points;
  if (drawing.tool !== 'bars-pattern' || !bars || !from || !to) return next;
  const old = drawing.style.pattern;
  const { mode, mirrored, flipped } = style.pattern;
  if (old.mode === mode && old.mirrored === mirrored && old.flipped === flipped) return next;
  const logs = log && from.price > 0 && to.price > 0;
  const by = scaleOf(patternShape(bars, old, logs), from.price, to.price);
  const price = lastPrice(patternShape(bars, style.pattern, logs), from.price, by);
  next.points = [{ ...from }, { ...to, price }];
  return next;
}

// ---- the Ghost feed ----

/** A Ghost feed's Inputs and its candles' look; its Transparency is the style's `transparency`. */
export interface GhostSettings {
  /** "Avg HL in minticks": a candle's usual height, in the symbol's smallest moves. */
  averageHL: number;
  /** "Variance": how far a candle's height strays from it, 0 to 100 (`ghostCandle`). */
  variance: number;
  up: string;
  down: string;
  borders: boolean;
  borderUp: string;
  borderDown: string;
  wick: boolean;
  wickColor: string;
}

/**
 * TradingView's own defaults (Charting Library docs, GhostfeedLineToolOverrides, read 2026-12-28).
 * A new one's Avg HL isn't the docs' 20 but the chart's own, as it is on its site (`ghostAverage`).
 */
export const DEFAULT_GHOST: GhostSettings = {
  averageHL: 20,
  variance: 50,
  up: '#ACE5DC',
  down: '#FAA1A4',
  borders: true,
  borderUp: '#089981',
  borderDown: '#F23645',
  wick: true,
  wickColor: '#808080',
};

export const MIN_GHOST_AVERAGE = 1;
/** Avg HL's most (ours: only to keep the sums whole; provisional §11). */
export const MAX_GHOST_AVERAGE = 1e12;
export const MAX_GHOST_VARIANCE = 100;

/** The bars the chart's average range is over (`averageRange`). */
export const GHOST_AVERAGE_BARS = 14;

/**
 * The average true range at the last bar, as Wilder's ATR has it: each bar's high to low, the gap
 * from the close before it with it, smoothed over `length` bars. 0 with no bars.
 */
export function averageRange(
  bars: readonly Pick<Bar, 'high' | 'low' | 'close'>[],
  length = GHOST_AVERAGE_BARS,
): number {
  // Twenty times the length back, what's before counts for less than a millionth.
  const recent = bars.slice(-20 * length);
  let average = 0;
  recent.forEach((bar, i) => {
    const before = recent[i - 1];
    const high = before ? Math.max(bar.high, before.close) : bar.high;
    const low = before ? Math.min(bar.low, before.close) : bar.low;
    average += (high - low - average) / Math.min(i + 1, length);
  });
  return average;
}

/**
 * A new Ghost feed's Avg HL: the chart's ATR (14) in the symbol's smallest moves. On TradingView's
 * own image AAPL's says 480, and the ATR (14) of the bars it shows, read off it, is 479 (no plain
 * average of 5 to 46 bars is; docs/SPEC.md §4.59).
 */
export function ghostAverage(
  bars: readonly Pick<Bar, 'high' | 'low' | 'close'>[],
  tick: number,
): number {
  const ticks = tick > 0 ? Math.round(averageRange(bars) / tick) : 0;
  return Math.min(MAX_GHOST_AVERAGE, Math.max(MIN_GHOST_AVERAGE, ticks));
}

/** A made-up candle: its height in ticks, and shares of it from its low, 0 to 1. */
export interface GhostCandle {
  height: number;
  /** Where the line's price is in it: always inside. */
  at: number;
  open: number;
  close: number;
}

/** Spreads a whole number over all 32 bits (the finalizer of MurmurHash3, public domain). */
function mix(value: number): number {
  let h = value | 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** A Ghost feed's seed, all its candles come from it: 32 bits of the id it was made with. */
export function ghostSeed(id: string): number {
  let seed = 0;
  for (let i = 0; i < id.length; i++) seed = mix(seed * 31 + id.charCodeAt(i));
  return seed;
}

/**
 * A Ghost feed's candle, `index` bars along leg `leg` from the point the leg starts at. As
 * TradingView makes them (54 candles saved in a chart published there, and 52 measured on its
 * Help Center's image: docs/SPEC.md §4.59): its height is spread evenly round the average, by half
 * the Variance's percents either way (0.754 to 1.243 of it at 50); the line's price is somewhere
 * in it, as likely in one place as in another; so are its open and its close. Always the same one
 * for the same seed, so a drawing's candles stay as they were made, whatever its points, its
 * settings or the chart's zoom do.
 */
export function ghostCandle(
  seed: number,
  leg: number,
  index: number,
  settings: Pick<GhostSettings, 'averageHL' | 'variance'>,
): GhostCandle {
  const start = mix(seed ^ mix(leg * 0x9e3779b1 + mix(index + 0x3c6ef372)));
  const share = (which: number) => mix(start + which * 0x9e3779b1) / 2 ** 32;
  const spread = (share(1) * 2 - 1) * (settings.variance / 200);
  return {
    height: settings.averageHL * (1 + spread),
    at: share(2),
    open: share(3),
    close: share(4),
  };
}

// ---- the Sector ----

/** A Sector's background: the color at its origin, going over into the other at its arc. */
export interface SectorColors {
  from: string;
  to: string;
}

/** TradingView's own (Charting Library docs, ProjectionLineToolOverrides: color1 and color2). */
export const DEFAULT_SECTOR: SectorColors = { from: '#2962FF33', to: '#9C27B033' };
