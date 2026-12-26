import type { Bar, DrawingStats, DrawingStyle } from '@tradingnerd/core';
import { formatVolume } from '../format';
import { formatDuration, type Pt, type Rect, type Size } from './geometry';
import type { LookLine, ShapeParts } from './parts';

/**
 * The measurers (D6a; docs/SPEC.md §6.24): the Price range, the Date range and the Date and price
 * range, as TradingView draws them (its Help Center, Date and price range drawing tools, whose
 * images of 18 August 2026 show all three on ETHUSDT 1W; measured 2026-12-23), and the label the
 * Measure tool shares with them (its Help Center, How to use Measure Tool quickly?, January
 * 2025). Pure, so each part is tested on its own; the engine places them and the layer paints.
 *
 * - A Price range: a line at each price across the box, and a line down its middle with an arrow
 *   at the second point's price; Extend left and right carry its box and lines to the pane's
 *   edges ("extend the drawing horizontally (for Price range)").
 * - A Date range: a line at each time down the box, and a line across its middle with an arrow
 *   at the second point's time; Extend top and bottom carry them up and down the pane.
 * - A Date and price range: both middle lines with their arrows, its Border round the box (off
 *   at first).
 *
 * Each in its line's color and thickness over its Background; the arrows open, 5 line widths
 * back and to each side, drawn on a middle line at least 15 widths long (25 on a Date and price
 * range: the third-party capture's rule, deepentropy/lightweight-charts-drawing, MIT; read,
 * never copied; provisional §11).
 */

export type Measures = 'price' | 'time' | 'both';

/** Beyond the pane's edges an extended line runs this far, so its end never shows. */
const EDGE = 4;
/** A middle line's arrow shows from this many line widths long (provisional §11). */
const ARROW_FROM = 15;
const BOTH_ARROW_FROM = 25;

/** A measurer's parts, and its middle lines, which the engine cuts round its text. */
export interface RangeParts extends ShapeParts {
  /** The box between its points, carried to the pane's edges where it extends. */
  box: Rect;
  /** Its middle lines: the Price range's down, the Date range's across, both on the third. */
  middles: [Pt, Pt][];
}

/** A measurer between its two points on a pane, in the drawing's style. */
export function rangeParts(
  measures: Measures,
  a: Pt,
  b: Pt,
  style: DrawingStyle,
  size: Size,
): RangeParts {
  const price = measures !== 'time';
  const time = measures !== 'price';
  let left = Math.min(a.x, b.x);
  let right = Math.max(a.x, b.x);
  let top = Math.min(a.y, b.y);
  let bottom = Math.max(a.y, b.y);
  if (measures === 'price') {
    if (style.extendLeft) left = -EDGE;
    if (style.extendRight) right = size.width + EDGE;
  } else if (measures === 'time') {
    if (style.extendTop) top = -EDGE;
    if (style.extendBottom) bottom = size.height + EDGE;
  }
  const box: Rect = { left, top, right, bottom };
  const corners: Pt[] = [
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom },
  ];
  const lines: [Pt, Pt][] = [];
  if (measures === 'price') {
    lines.push(
      [
        { x: left, y: a.y },
        { x: right, y: a.y },
      ],
      [
        { x: left, y: b.y },
        { x: right, y: b.y },
      ],
    );
  } else if (measures === 'time') {
    lines.push(
      [
        { x: a.x, y: top },
        { x: a.x, y: bottom },
      ],
      [
        { x: b.x, y: top },
        { x: b.x, y: bottom },
      ],
    );
  }
  // The middle lines from the first point's side to the second's, where their arrows point.
  const middles: [Pt, Pt][] = [];
  const arrows: [Pt, Pt][] = [];
  const from = (measures === 'both' ? BOTH_ARROW_FROM : ARROW_FROM) * style.width;
  if (price) {
    const x = (a.x + b.x) / 2;
    const line: [Pt, Pt] = [
      { x, y: a.y },
      { x, y: b.y },
    ];
    middles.push(line);
    if (Math.abs(b.y - a.y) >= from) arrows.push([line[1], line[0]]);
  }
  if (time) {
    const y = (a.y + b.y) / 2;
    const line: [Pt, Pt] = [
      { x: a.x, y },
      { x: b.x, y },
    ];
    middles.push(line);
    if (Math.abs(b.x - a.x) >= from) arrows.push([line[1], line[0]]);
  }
  const looks: LookLine[] = [];
  if (measures === 'both' && style.border.visible) {
    const { color, width, lineStyle } = style.border;
    corners.forEach((corner, i) => {
      const next = corners[(i + 1) % corners.length] as Pt;
      looks.push({ a: corner, b: next, color, width, lineStyle });
    });
  }
  // Its text in the middle of the part of its box that's on the pane (the capture's; §11).
  const across: [number, number] = [Math.max(left, 0), Math.min(right, size.width)];
  const down: [number, number] = [Math.max(top, 0), Math.min(bottom, size.height)];
  return {
    lines,
    looks,
    fills: style.fill.on ? [{ points: corners, color: style.fill.color, opacity: 1 }] : [],
    // Its box takes a click only while it's filled; its lines always (the capture's rule).
    fillsTakeClicks: style.fill.on,
    handles: [
      { ...a, point: 0, square: false },
      { ...b, point: 1, square: false },
    ],
    frame: {
      upper: [
        { x: across[0], y: down[0] },
        { x: across[1], y: down[0] },
      ],
      lower: [
        { x: across[0], y: down[1] },
        { x: across[1], y: down[1] },
      ],
    },
    arrows,
    box,
    middles,
  };
}

/**
 * A middle line with the part through `rect` left out (its text's box, padded): none to two
 * pieces; the line whole when it misses the box.
 */
export function cutAround(line: [Pt, Pt], rect: Rect): [Pt, Pt][] {
  const [p, q] = line;
  if (p.x === q.x) {
    if (p.x < rect.left || p.x > rect.right) return [line];
    return outside(p.y, q.y, rect.top, rect.bottom).map(([from, to]) => [
      { x: p.x, y: from },
      { x: p.x, y: to },
    ]);
  }
  if (p.y < rect.top || p.y > rect.bottom) return [line];
  return outside(p.x, q.x, rect.left, rect.right).map(([from, to]) => [
    { x: from, y: p.y },
    { x: to, y: p.y },
  ]);
}

/** The parts of the run from `from` to `to` outside `low` to `high`, in the run's direction. */
function outside(from: number, to: number, low: number, high: number): [number, number][] {
  const pieces: [number, number][] = [];
  if (to >= from) {
    if (low > from) pieces.push([from, Math.min(low, to)]);
    if (high < to) pieces.push([Math.max(high, from), to]);
  } else {
    if (high < from) pieces.push([from, Math.max(high, to)]);
    if (low > to) pieces.push([Math.min(low, from), to]);
  }
  return pieces;
}

// ---- the label ----

export const MINUS = '−';
/** A narrow space, between a volume and its unit ("Vol 3.58 T": TradingView's images, 2026). */
const NARROW_SPACE = '\u202F';

/** What a measurer's label is worked out from. */
export interface RangeInput {
  measures: Measures;
  /** Its first and second points: their prices and times (UTC seconds). */
  from: { price: number; time: number };
  to: { price: number; time: number };
  /** Bars from the first point to the second (logical indexes apart). */
  bars: number;
  stats: DrawingStats;
  /** A price in its pane's format: "1.2955", "−0.0042". */
  formatPrice: (value: number) => string;
  /** One step of the price (a pip), for the change in pips. */
  tickSize: number;
  /** The volume traded in its time range, or null where the symbol has none (§6.16). */
  volume: number | null;
}

/**
 * A measurer's label, a row each (TradingView's images of August 2026, and its Measure GIF of
 * January 2025): the price change, its percent of the first price in brackets and the change in
 * pips ("−3,040.00 (−61.31%) −304,000"); the bars and the time between the points ("52 bars,
 * 364d"; "1 bars" too, as TradingView writes it); the volume ("Vol 3.58 T"). Each part shows when
 * its stat is on and the tool measures it; thousands are separated by commas; a fall has a true
 * minus, and so has a range drawn back in time ("−52 bars, −364d": ours, provisional §11).
 */
export function rangeRows(input: RangeInput): string[] {
  const { measures, from, to, stats } = input;
  const rows: string[] = [];
  if (measures !== 'time') {
    const change = to.price - from.price;
    const parts: string[] = [];
    if (stats.priceRange) parts.push(withThousands(input.formatPrice(change)));
    if (stats.percentChange && from.price !== 0) {
      const percent = (change / Math.abs(from.price)) * 100;
      const text = `${signed(withThousands(Math.abs(percent).toFixed(2)), percent)}%`;
      parts.push(parts.length > 0 ? `(${text})` : text);
    }
    if (stats.pips && input.tickSize > 0) {
      const pips = Math.round(change / input.tickSize);
      parts.push(signed(withThousands(String(Math.abs(pips))), pips));
    }
    if (parts.length > 0) rows.push(parts.join(' '));
  }
  if (measures !== 'price') {
    const parts: string[] = [];
    if (stats.barsRange) {
      const bars = Math.round(input.bars);
      parts.push(`${signed(withThousands(String(Math.abs(bars))), bars)} bars`);
    }
    if (stats.dateTimeRange) {
      // None at all for no time: "0 bars, " (TradingView's Measure GIF, January 2025).
      const seconds = to.time - from.time;
      parts.push(seconds === 0 ? '' : signed(formatDuration(Math.abs(seconds)), seconds));
    }
    if (parts.some((part) => part !== '')) rows.push(parts.join(', '));
    if (stats.volume && input.volume !== null) rows.push(`Vol ${formatRangeVolume(input.volume)}`);
  }
  return rows;
}

/** A number's text with a true minus before it when the value is below zero and it isn't 0. */
function signed(text: string, value: number): string {
  return value < 0 && /[1-9]/.test(text) ? `${MINUS}${text}` : text;
}

/** The places in a whole number's digits where a comma goes, every three from the right. */
const THOUSANDS = /\B(?=(\d{3})+(?!\d))/g;

/** "−3040.00" → "−3,040.00", "1234567" → "1,234,567"; "2.65T" and "0.0042" as they are. */
export function withThousands(text: string): string {
  return text.replace(/^(\D*)(\d+)/, (_, sign: string, digits: string) => {
    return `${sign}${digits.replace(THOUSANDS, ',')}`;
  });
}

/** A volume as the label writes it: "3.58 T", "9.79 B", "532.47" (ours: §11). */
export function formatRangeVolume(volume: number): string {
  return formatVolume(volume).replace(/([KMBT])$/, `${NARROW_SPACE}$1`);
}

/**
 * The volume traded from the earlier point's bar to the later one's, both counted ("the total
 * accumulated trading volume that occurred strictly within the selected time range": TradingView's
 * Help Center). Its Measure GIF of January 2025 (AAPL, 1D) counts both ends: "0 bars" shows
 * "Vol 53.42 M", 20 March 2024's bar alone; "1 bars" from it "Vol 159.6 M", with 21 March's 106.18
 * M; "7 bars" "Vol 514.63 M", eight bars'. `from` and `to` are the points' logical indexes, as the
 * chart places them: a point between two bars' opens is in the earlier bar, at either end, as a
 * time inside a bar is on another interval (a 1h point at 13:00 is in the 4h bar of 12:00: the
 * real check of 23 December); past the last bar it's in none. `bars` are in time order.
 */
export function volumeBetween(bars: readonly Bar[], from: number, to: number): number {
  if (!Number.isFinite(from) || !Number.isFinite(to)) return 0;
  // Whole on a bar's own time; the hair is for a sum's rounding, so it never lands a bar early.
  const first = Math.max(0, Math.floor(Math.min(from, to) + 1e-9));
  const last = Math.min(bars.length - 1, Math.floor(Math.max(from, to) + 1e-9));
  let total = 0;
  for (let i = first; i <= last; i++) {
    const volume = (bars[i] as Bar).volume;
    if (Number.isFinite(volume)) total += volume;
  }
  return total;
}

/**
 * The label's box (TradingView's images of August 2026, measured at 2x): a row each, centred,
 * 8 px apart, rounded 4 px; centred across on the points' middle, 10 px off the box, over it when
 * the second point is higher (a rise) and under it otherwise, and kept on the pane. Its padding,
 * and whether it goes to the box's other side where it doesn't fit, are its tool's: RangePlace.
 */
export const RANGE_LABEL = { rowGap: 8, offset: 10, radius: 4 } as const;

/** A label's padding across and down, px, and whether it goes over or under the box to fit. */
export interface RangePlace {
  padX: number;
  padY: number;
  flip: boolean;
}

/**
 * The measurers' (TradingView's images of August 2026): padded 0.4 and a third of the font's size
 * across (8.8 px at 12), 0.2 and a third down (6.4 px), so one row is 25 px tall and three 65; on
 * the box's other side where it doesn't fit (the capture's rule, §11).
 */
export function rangePlace(fontSize: number): RangePlace {
  return { padX: fontSize * 0.4 + fontSize / 3, padY: fontSize * 0.2 + fontSize / 3, flip: true };
}

/**
 * Measure's (TradingView's GIF, How to use Measure Tool quickly?, January 2025, measured at 2x):
 * 9 px round its rows, so its three are 70 px tall and "81.83 (49.49%) 8,183" 130 wide; where it
 * doesn't fit, only kept on the pane (its first frames: a measurement at the pane's foot, its
 * label under it pushed up over its point, not moved over the box). Provisional, §11.
 */
export const MEASURE_PLACE: RangePlace = { padX: 9, padY: 9, flip: false };

/**
 * Measure's look (TradingView's GIF, How to use Measure Tool quickly?, January 2025, AAPL 1D in
 * the light theme, measured at 2x): its box TradingView's blue at 20% (P3 212, 224, 255 over
 * white); its middle lines 1 px in the blue's 600 (30, 83, 229: #1E53E5), each with an open arrow
 * at the second point's side once it's long enough; its label in the blue with white text and no
 * shadow; its prices and times on the axes in the blue, the span between them at 25%. A fall's in
 * TradingView's red, its 500 and 600 (#F23645, #CC2F3C): no source shows one (ours, §11).
 */
export const MEASURE_LOOK = {
  rise: { color: '#2962FF', line: '#1E53E5' },
  fall: { color: '#F23645', line: '#CC2F3C' },
  fill: 0.2,
  band: 0.25,
  text: '#FFFFFF',
  /** Its label's font size, px: three rows are 70 px tall with MEASURE_PLACE's padding. */
  fontSize: 12,
  /**
   * A middle line's arrow shows from this long, px: the GIF shows none on lines 43 and 44 px long
   * and one on lines 53 and 62.5 px long (provisional, §11).
   */
  arrowFrom: 50,
} as const;

/** Every stat Measure's label shows: "81.83 (49.49%) 8,183", "169 bars, 244d", "Vol 9.79 B". */
export const MEASURE_STATS: DrawingStats = {
  priceRange: true,
  percentChange: true,
  pips: true,
  barsRange: true,
  dateTimeRange: true,
  distance: false,
  angle: false,
  volume: true,
};

/** A measurement's parts on its pane (D6a). */
export interface MeasureParts {
  /** The box between its points. */
  box: Rect;
  /** Its middle lines, across and down, each from the first point's side to the second's. */
  lines: [Pt, Pt][];
  /** On each middle line long enough: its arrow's tip, and the point it points away from. */
  arrows: [Pt, Pt][];
  /** Its label's, box's and axis marks' color, and its lines': a fall's red, else the blue. */
  color: string;
  line: string;
}

/**
 * A measurement from `a` to `b` (its points on the pane): its box, its lines across and down its
 * middle (none where it has no width or height: the GIF's Shift+click shows its label alone),
 * and their arrows; red for a fall in price, blue for a rise or none.
 */
export function measureParts(a: Pt, b: Pt, fall: boolean): MeasureParts {
  const box = {
    left: Math.min(a.x, b.x),
    top: Math.min(a.y, b.y),
    right: Math.max(a.x, b.x),
    bottom: Math.max(a.y, b.y),
  };
  const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const lines: [Pt, Pt][] = [];
  if (a.x !== b.x) {
    lines.push([
      { x: a.x, y: middle.y },
      { x: b.x, y: middle.y },
    ]);
  }
  if (a.y !== b.y) {
    lines.push([
      { x: middle.x, y: a.y },
      { x: middle.x, y: b.y },
    ]);
  }
  const arrows = lines
    .filter(([p, q]) => Math.hypot(q.x - p.x, q.y - p.y) >= MEASURE_LOOK.arrowFrom)
    .map(([p, q]): [Pt, Pt] => [q, p]);
  const look = fall ? MEASURE_LOOK.fall : MEASURE_LOOK.rise;
  return { box, lines, arrows, color: look.color, line: look.line };
}

export interface RangeLabelLayout {
  /** Its box on the pane. */
  left: number;
  top: number;
  width: number;
  height: number;
  /** Each row's middle, across and down. */
  rows: { text: string; x: number; y: number }[];
}

export function rangeLabelLayout(
  rows: readonly string[],
  box: Rect,
  a: Pt,
  b: Pt,
  fontSize: number,
  measure: (text: string) => number,
  size: Size,
  place: RangePlace = rangePlace(fontSize),
): RangeLabelLayout | null {
  if (rows.length === 0) return null;
  const { padX, padY } = place;
  // On whole pixels: TradingView's one row is 25 px tall, its three 65 (24.8 and 64.8 here).
  const width = Math.round(Math.max(...rows.map(measure)) + 2 * padX);
  const height = Math.round(
    rows.length * fontSize + (rows.length - 1) * RANGE_LABEL.rowGap + 2 * padY,
  );
  const above = b.y < a.y;
  const over = box.top - RANGE_LABEL.offset - height;
  const under = box.bottom + RANGE_LABEL.offset;
  const fitsOver = over >= 0;
  const fitsUnder = under + height <= size.height;
  let top: number;
  if (!place.flip) top = above ? over : under;
  else if (above) top = fitsOver || !fitsUnder ? over : under;
  else top = fitsUnder || !fitsOver ? under : over;
  top = Math.round(Math.max(0, Math.min(top, size.height - height)));
  const centre = (a.x + b.x) / 2;
  const left = Math.round(Math.max(0, Math.min(centre - width / 2, size.width - width)));
  // The rows' block in the box's middle, as its padding rounds.
  const block = rows.length * fontSize + (rows.length - 1) * RANGE_LABEL.rowGap;
  const first = top + (height - block) / 2 + fontSize / 2;
  return {
    left,
    top,
    width,
    height,
    rows: rows.map((text, i) => ({
      text,
      x: left + width / 2,
      y: first + i * (fontSize + RANGE_LABEL.rowGap),
    })),
  };
}
