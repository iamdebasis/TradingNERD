import type { DrawingStyle, FibPriceTool, FibSettings, HAlign, VAlign } from '@tradingnerd/core';
import { fromLogUnits, logDigits, toLogUnits } from '../logPrice';
import { FILL_REACH, lineSegment, opacityOf, type Pt, type Rect, type Size } from './geometry';
import { fontOf } from './paint';
import type { FillArea, LookLine, PartHandle, ShapeParts } from './parts';
import { isBlank, type Measure, SIDE_OF, type TextField } from './textBox';

/**
 * TradingView's Fib retracement, Trend-based fib extension and Fib channel on a pane (docs/SPEC.md
 * §6.24, D7a): each shown level's line, the bands between them, each level's label and its own
 * text. Pure, so each rule is tested on its own against TradingView's own images.
 *
 * Where a level is (its Help Center's images, their numbers checked to the cent, SPEC §4.43):
 * - Retracement: from point 2 (level 0) to point 1 (level 1) in price, and on past it; Reverse
 *   counts from point 1.
 * - Trend-based extension: from point 3 (level 0), the move from point 1 to point 2 at level 1;
 *   Reverse the same move the other way.
 * - Both, with "Fib levels based on log scale" on and the scale logarithmic (D7f): the same rule
 *   in the logarithms of the prices, so the levels are apart on screen as on a regular scale.
 * - Channel: level 0 the line from point 1 to point 2, level 1 parallel to it through point 3,
 *   the others between and past them by their distance on screen, as the channels are built.
 */

/**
 * A dashed line's dash and gap, in line widths: TradingView's, measured along an extension's trend
 * line at 2 px (its Help Center's image: 9.7 and 12.3 CSS px, a dash's edges taken by its ends'
 * blending), the same 5 and 6 as its crosshair's at 1 px in the user's screenshots (SPEC §7).
 */
export const FIB_DASH = [5, 6] as const;

/** A price's place on the pane and a place's price, by the pane's own scale; null off a scale. */
export interface PriceScale {
  y(price: number): number | null;
  price(y: number): number | null;
  /** It's logarithmic (D7f). */
  log?: boolean;
}

/** A shown level on a pane. */
export interface FibLevel {
  /** Which of the style's levels it is. */
  index: number;
  coeff: number;
  /** Its price, a channel's at its line's left end. */
  price: number | null;
  color: string;
  /** Its own two ends, left to right, where its label and text go (a channel's slopes). */
  ends: [Pt, Pt];
  /** Its line runs on to the pane's left edge, to its right edge (Extend). */
  extendLeft: boolean;
  extendRight: boolean;
}

export interface FibParts extends ShapeParts {
  levels: FibLevel[];
}

/** Within what a canvas draws without losing pixels. */
const within = (y: number): number => Math.min(FILL_REACH, Math.max(-FILL_REACH, y));

/**
 * A level's price in a retracement or an extension, from its points' prices: in the prices, or by
 * their logarithms (`log`: "Fib levels based on log scale" on a logarithmic scale, D7f). For a
 * level away from the chart (an alert's): the logarithms' offset is by the span of the points'
 * own prices, where a chart's is by the prices it shows, so below a price of 1 the level can
 * differ from the one drawn in its last decimals (provisional, §11).
 */
export function fibPrice(
  tool: Exclude<FibPriceTool, 'fib-channel'>,
  prices: readonly number[],
  coeff: number,
  reverse: boolean,
  log = false,
): number {
  if (log) {
    const digits = logDigits(Math.max(...prices) - Math.min(...prices));
    const units = prices.map((price) => toLogUnits(price, digits));
    return fromLogUnits(fibPlace(tool, units, coeff, reverse), digits);
  }
  return fibPlace(tool, prices, coeff, reverse);
}

/** Where a level is among its points: their prices, their logarithms, or their ys on a pane. */
function fibPlace(
  tool: Exclude<FibPriceTool, 'fib-channel'>,
  prices: readonly number[],
  coeff: number,
  reverse: boolean,
): number {
  const [p1 = 0, p2 = 0, p3 = 0] = prices;
  if (tool === 'fib-retracement') {
    return reverse ? p1 + coeff * (p2 - p1) : p2 + coeff * (p1 - p2);
  }
  return p3 + coeff * (reverse ? p1 - p2 : p2 - p1);
}

/**
 * A Fib tool as drawn, from its points in CSS px and their prices. A three-point tool with two,
 * its third not down yet, is its first line alone: an extension's trend line, a channel's level 0
 * (ours: TradingView's images show none being placed, provisional §11).
 *
 * The bands go from each shown level to the next in the dialog's order, whatever their
 * coefficients (TradingView's image of a retracement with 1.272 and 1.414 turned on, listed after
 * 4.236: its bands run back over the others), each at the background's opacity. A retracement's
 * and an extension's is in the later level's color; a channel's in the earlier's (each tool's own
 * image: grey under a channel's 0.236, red under a retracement's). A click on a band goes through
 * to the chart, as TradingView's GIFs show: only the lines take it.
 */
export function fibParts(
  tool: FibPriceTool,
  points: readonly Pt[],
  prices: readonly number[],
  style: DrawingStyle,
  size: Size,
  scale: PriceScale,
): FibParts | null {
  const [p1, p2] = points;
  if (!p1 || !p2) return null;
  const first = tool !== 'fib-retracement' && points.length < 3;
  const handles: PartHandle[] = points.map((at, point) => ({ ...at, point, square: false }));
  const levels =
    tool === 'fib-channel'
      ? channelLevels(p1, p2, points[2] ?? p1, style, scale).filter(
          (level) => !first || level.coeff === 0,
        )
      : first
        ? []
        : priceLevels(tool, points, prices, style, scale);
  const drawn = (level: FibLevel, margin?: number) =>
    lineSegment(level.ends[0], level.ends[1], level.extendLeft, level.extendRight, size, margin);
  const lines: [Pt, Pt][] = [];
  // A channel has levels alone (its dialog has no Trend line row).
  if (tool !== 'fib-channel' && style.lineVisible) {
    points.slice(1).forEach((to, i) => {
      const leg = lineSegment(points[i] as Pt, to, false, false, size);
      if (leg) lines.push(leg);
    });
  }
  const looks: LookLine[] = [];
  const fills: FillArea[] = [];
  const opacity = opacityOf(style.fill.color);
  let before: { level: FibLevel; edge: [Pt, Pt] | null } | null = null;
  for (const level of levels) {
    const look = style.levels[level.index];
    if (!look) continue;
    const line = drawn(level);
    if (line) {
      const { width, lineStyle, coeff, color } = look;
      looks.push({ a: line[0], b: line[1], color, width, lineStyle, coeff, level: level.index });
    }
    const edge = edgeOf(level, size, drawn);
    if (style.fill.on && before?.edge && edge) {
      fills.push({
        points: [before.edge[0], before.edge[1], edge[1], edge[0]],
        color: tool === 'fib-channel' ? before.level.color : level.color,
        opacity,
      });
    }
    before = { level, edge };
  }
  return { lines, looks, fills, fillsTakeClicks: false, handles, frame: null, levels };
}

/** A band's edge along a level: a level one's whole width, on or off the pane; a sloped one's. */
function edgeOf(
  level: FibLevel,
  size: Size,
  drawn: (level: FibLevel, margin?: number) => [Pt, Pt] | null,
): [Pt, Pt] | null {
  const [a, b] = level.ends;
  if (a.y !== b.y) return drawn(level, FILL_REACH);
  const y = within(a.y);
  return [
    { x: level.extendLeft ? 0 : within(a.x), y },
    { x: level.extendRight ? size.width : within(b.x), y },
  ];
}

/** A retracement's and an extension's shown levels, each from their points' left to their right. */
function priceLevels(
  tool: Exclude<FibPriceTool, 'fib-channel'>,
  points: readonly Pt[],
  prices: readonly number[],
  style: DrawingStyle,
  scale: PriceScale,
): FibLevel[] {
  // A retracement's across its two points; an extension's across its last two (its image).
  const [a, b] = points.slice(-2) as [Pt, Pt];
  const left = Math.min(a.x, b.x);
  const right = Math.max(a.x, b.x);
  const { reverse, logScale } = style.fib;
  // On a logarithmic scale the ys go evenly with the prices' logarithms, by the scale's own
  // offset: a level based on them is as far between the points' ys as its coefficient says.
  const byLog = logScale && scale.log === true;
  const ys = points.map((point) => point.y);
  const out: FibLevel[] = [];
  style.levels.forEach((level, index) => {
    if (!level.visible) return;
    const at = byLog ? fibPlace(tool, ys, level.coeff, reverse) : null;
    const price = at === null ? fibPrice(tool, prices, level.coeff, reverse) : scale.price(at);
    const y = at ?? scale.y(price ?? Number.NaN);
    if (y === null || !Number.isFinite(y)) return;
    out.push({
      index,
      coeff: level.coeff,
      price,
      color: level.color,
      ends: [
        { x: left, y },
        { x: right, y },
      ],
      extendLeft: style.extendLeft,
      extendRight: style.extendRight,
    });
  });
  return out;
}

/** A channel's shown levels, each parallel to its first line, its price where its left end is. */
function channelLevels(p1: Pt, p2: Pt, p3: Pt, style: DrawingStyle, scale: PriceScale): FibLevel[] {
  const across = { x: p3.x - p1.x, y: p3.y - p1.y };
  // Drawn right to left, its left end is point 2's (provisional, §11).
  const flipped = p2.x < p1.x;
  const [from, to] = flipped ? [p2, p1] : [p1, p2];
  const out: FibLevel[] = [];
  style.levels.forEach((level, index) => {
    if (!level.visible) return;
    const at = (p: Pt): Pt => ({
      x: p.x + across.x * level.coeff,
      y: p.y + across.y * level.coeff,
    });
    const ends: [Pt, Pt] = [at(from), at(to)];
    out.push({
      index,
      coeff: level.coeff,
      price: scale.price(ends[0].y),
      color: level.color,
      ends,
      extendLeft: style.extendLeft,
      extendRight: style.extendRight,
    });
  });
  return out;
}

// ---- the levels' labels and texts ----

/**
 * A label's box this far from its level's end, or in from the pane's edge where the level runs on
 * to it, CSS px; its text a third of its size in from the box (TradingView's images: 8.8 px from
 * a level's end to the last ")", 9 px from the pane's edge to the first digit; the third-party
 * capture has 4 px, then a third of the size).
 */
export const LABEL_OFFSET = 4;
/** Between a label and a text in the same place, "1.618 (157.18) · Text2" (TradingView's GIF). */
export const LABEL_JOIN = ' · ';

/**
 * A coefficient as its label writes it: at most 4 decimals ("0.236", "1"), a channel's 3, or as a
 * percent, always 2 ("23.60%"; the third-party capture's rules, provisional §11).
 */
export function coeffText(coeff: number, percents: boolean, decimals = 4): string {
  if (percents) return `${(coeff * 100).toFixed(2)}%`;
  // Number drops the zeros at its end, and the sign of a rounded −0.
  return String(Number(coeff.toFixed(decimals)) + 0);
}

/**
 * A level's label, as TradingView writes it: "0.236 (179.73)", its level alone with Prices off,
 * its price alone, still in brackets, with Levels off; '' with both off.
 */
export function levelLabel(
  level: Pick<FibLevel, 'coeff'>,
  price: string | null,
  fib: Pick<FibSettings, 'showLevels' | 'showPrices' | 'percents'>,
  decimals = 4,
): string {
  const parts: string[] = [];
  if (fib.showLevels) parts.push(coeffText(level.coeff, fib.percents, decimals));
  if (fib.showPrices && price !== null) parts.push(`(${price})`);
  return parts.join(' ');
}

/**
 * What a level writes, laid out: its label, its own text, and the boxes its line is left out of
 * for them (cut straight at their edges, its image and GIF show, while a line's own ends are
 * round).
 */
export interface LevelTexts {
  label: TextField | null;
  text: TextField | null;
  gaps: Rect[];
}

/** A level's text to lay out: what's written, and what it stands for. */
export interface LevelText {
  value: string;
  /** "+ Add text", where the level has none. */
  placeholder: boolean;
  /** Being typed in: an empty one keeps its place, and a blank one its width. */
  exact: boolean;
}

/**
 * A level's label and text on its pane, each at its own place by the dialog's two alignments: at
 * the level's left end, outside it (or inside the pane's edge the level runs on to), at its
 * middle, or at its right end; over the line, on it, or under it. On the line, the line is left
 * out round them, a third of their size each side (TradingView's GIF of typing on a level: 5 and
 * 6 device px at 2x, size 12). Both in the same place are written as one, the text after the
 * label (its GIF: "1.618 (157.18) · Text2"; its image: "2.618 · Strong resistance").
 *
 * A channel's levels slope, their labels don't (its image): each sits beside its line's own end,
 * whatever the line runs on to (the third-party capture's rule).
 */
export function levelTexts(
  level: FibLevel,
  label: string,
  text: LevelText | null,
  fib: FibSettings,
  paneWidth: number,
  family: string,
  measure: Measure,
): LevelTexts {
  const { size } = fib;
  const font = fontOf(size, family);
  const height = Math.ceil(size);
  const pad = size / 3;
  const [from, to] = level.ends;
  const flat = from.y === to.y;
  /** Where a run of text this wide goes: its left, and its line's top. */
  const place = (along: HAlign, align: VAlign, width: number) => {
    const left = flat && level.extendLeft ? 0 : from.x;
    const right = flat && level.extendRight ? paneWidth : to.x;
    let x: number;
    let y: number;
    if (along === 'left') {
      x = flat && level.extendLeft ? LABEL_OFFSET + pad : left - LABEL_OFFSET - pad - width;
      y = from.y;
    } else if (along === 'right') {
      x =
        flat && level.extendRight ? right - LABEL_OFFSET - pad - width : right + LABEL_OFFSET + pad;
      y = to.y;
    } else {
      x = (left + right - width) / 2;
      y = (from.y + to.y) / 2;
    }
    const side = SIDE_OF[align];
    const top = side === 'above' ? y - pad - height : side === 'below' ? y + pad : y - height / 2;
    return { x, top };
  };
  const field = (x: number, top: number, width: number, line: string): TextField => ({
    left: x,
    top,
    width,
    height,
    lines: [line],
    lineHeight: height,
    font,
    size,
    color: level.color,
    wrapWidth: null,
    breakWords: false,
    align: 'left',
    placeholder: false,
    box: null,
    gap: null,
    angle: 0,
    pivot: { x, y: top },
  });
  const gaps: Rect[] = [];
  const cut = (x: number, top: number, width: number) => {
    const box = {
      left: x - pad,
      top: top - pad,
      right: x + width + pad,
      bottom: top + height + pad,
    };
    if (crosses(level, paneWidth, box)) gaps.push(box);
  };
  const written = text && (text.exact || !isBlank(text.value)) ? text : null;
  const joined =
    label !== '' && written && fib.labelH === fib.textH && fib.labelV === fib.textV
      ? `${label}${LABEL_JOIN}`
      : null;
  if (joined !== null && written) {
    const first = measure(joined, font);
    const width = measure(written.value, font);
    const { x, top } = place(fib.labelH, fib.labelV, first + width);
    cut(x, top, first + width);
    const own = field(x + first, top, width, written.value);
    own.placeholder = written.placeholder;
    return { label: field(x, top, first, joined), text: own, gaps };
  }
  const out: LevelTexts = { label: null, text: null, gaps };
  if (label !== '') {
    const width = measure(label, font);
    const { x, top } = place(fib.labelH, fib.labelV, width);
    cut(x, top, width);
    out.label = field(x, top, width, label);
  }
  if (written) {
    const width = measure(written.value, font);
    const { x, top } = place(fib.textH, fib.textV, width);
    cut(x, top, width);
    out.text = field(x, top, width, written.value);
    out.text.placeholder = written.placeholder;
  }
  return out;
}

/**
 * Whether a level's line goes through a box, not only by it or along its edge (a text over its
 * line rests on it: the line stays whole).
 */
function crosses(level: FibLevel, paneWidth: number, box: Rect): boolean {
  const EDGE = 0.01;
  const [from, to] = level.ends;
  if (from.y === to.y) {
    const left = level.extendLeft ? 0 : from.x;
    const right = level.extendRight ? paneWidth : to.x;
    return (
      from.y > box.top + EDGE && from.y < box.bottom - EDGE && box.right > left && box.left < right
    );
  }
  // Along the line, as shares of the way from its left end to its right one.
  let start = level.extendLeft ? Number.NEGATIVE_INFINITY : 0;
  let end = level.extendRight ? Number.POSITIVE_INFINITY : 1;
  for (const [origin, step, low, high] of [
    [from.x, to.x - from.x, box.left, box.right],
    [from.y, to.y - from.y, box.top, box.bottom],
  ] as const) {
    if (step === 0) {
      if (origin <= low || origin >= high) return false;
      continue;
    }
    const near = (low - origin) / step;
    const far = (high - origin) / step;
    start = Math.max(start, Math.min(near, far));
    end = Math.min(end, Math.max(near, far));
  }
  return end - start > 1e-6;
}
