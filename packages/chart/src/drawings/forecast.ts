import {
  type DrawingPoint,
  type DrawingStyle,
  type ForecastResult,
  type ForecastSettings,
  forecastResult,
} from '@tradingnerd/core';
import { formatPrice } from '../format';
import {
  type Arc,
  arcRuns,
  distanceToArc,
  lineRuns,
  partsWithin,
  pointAt,
  type Run,
} from './ellipses';
import {
  distanceToSegment,
  formatDuration,
  insideRect,
  type Pt,
  type Rect,
  type Size,
  segmentTouchesRect,
} from './geometry';
import { fontOf } from './paint';
import { MINUS } from './ranges';
import type { Measure } from './textBox';

/**
 * TradingView's Position forecast on a pane (docs/SPEC.md §4.59, §6.37, D9b): a curve from its
 * source to its target with an arrow at its end, a dot on each, a label on each saying its price
 * and date, and under or over the target's whether it came true. Its sizes are measured on
 * TradingView's own image at 2.5 device px per CSS px (its Help Center, Position forecast). Pure,
 * so each rule is tested on its own; `forecastPaint.ts` paints it.
 */

/** A label's box and its pointer, whose tip is towards its point. */
export interface ForecastLabel {
  box: Rect;
  /** Where the pointer leaves the box, its tip, and where it comes back. */
  pointer: [Pt, Pt, Pt];
  /** Its lines, each from its left edge on its baseline. */
  texts: { text: string; at: Pt; font: string }[];
  /** The clock before the target's date: its centre. */
  clock: Pt | null;
  text: string;
  background: string;
  border: string;
}

/** The bar that says whether a forecast came true. */
export interface ForecastVerdict {
  result: ForecastResult;
  box: Rect;
  /** Its word's middle, on its baseline, and its mark's: a check or a sad face. */
  word: Pt;
  mark: Pt;
  font: string;
  text: string;
  background: string;
}

export interface ForecastParts {
  tool: 'position-forecast';
  /** Its curve: a quarter of an ellipse; null where its points are level or on one bar, a line. */
  arc: Arc | null;
  /** The parts of its curve or line on the pane, up to its arrow's back. */
  runs: Run[];
  /** Its arrow: a filled triangle, its tip on the target. */
  head: [Pt, Pt, Pt];
  points: [Pt, Pt];
  look: { color: string; width: number };
  source: ForecastLabel;
  target: ForecastLabel;
  verdict: ForecastVerdict | null;
}

/**
 * Its arrow is as long as it's wide: 8 px at the default 2 px line (measured), and four times a
 * thicker one's thickness (ours, provisional §11).
 */
const HEAD = 8;
const HEAD_WIDTHS = 4;
/** A label's left edge is this far left of its point, and it stays this far inside the pane. */
const LABEL_LEFT = 20;
const LABEL_INSET = 5;
/** Its pointer: how high and how wide it is, and how far its tip is from the point. */
const POINTER = { height: 5, width: 10, gap: 6 } as const;
/** Its box's corners, which its pointer keeps clear of. */
export const LABEL_RADIUS = 3;
/** Its text's sides, its lines' sizes and their baselines from its box's top, CSS px. */
const PAD = 6;
const SOURCE = { height: 32, sizes: [12, 10], baselines: [13.5, 26] } as const;
const TARGET = { height: 38, sizes: [14, 10], baselines: [16.5, 31] } as const;
/** The target's clock: as wide as this, this far from the text on each side of it. */
export const CLOCK = 9.2;
const CLOCK_GAP = 3.5;
/** How far its centre is over its line's baseline. */
const CLOCK_UP = 3.25;
/**
 * The result's bar: this far from the target's box, as high as this, and as wide as the box with its
 * border's outer half, so their sides are in one line.
 */
const BAR = { gap: 2, height: 18, size: 14, baseline: 14.5, out: 1 } as const;
/** Its mark: as wide as this, this far from its word (the face on a video's still of 2026). */
const MARK = {
  success: { width: 11.2, gap: 4.8 },
  failure: { width: 8.4, gap: 3.8 },
} as const;

export interface ForecastWords {
  source: [string, string];
  /** Its change and how long it takes; its price, and its date after the clock. */
  target: [string, string, string];
}

/**
 * What its labels write, as TradingView's do ("−1.05 (−8.03%) in 161d", "539.25 (1.87%) in 2d 13h
 * 20m", "0.0694 (0.49%) in 53m": its Help Center's image and videos' stills, docs/SPEC.md §4.59).
 */
export function forecastWords(
  source: DrawingPoint,
  target: DrawingPoint,
  price: (value: number) => string,
  /** The change between them, whose decimals may be other than a price's. */
  changed: (value: number) => string,
  /** A time as "2024-01-12", or "2026-05-10 21:55" intraday with this many spaces between. */
  date: (time: number, spaces: number) => string,
): ForecastWords {
  const change = target.price - source.price;
  // No per cent of nothing.
  const percent =
    source.price === 0 ? '' : ` (${formatPrice((change / Math.abs(source.price)) * 100, 2)}%)`;
  const seconds = target.time - source.time;
  const time = `${seconds < 0 ? MINUS : ''}${formatDuration(Math.abs(seconds))}`;
  return {
    source: [price(source.price), date(source.time, 1)],
    target: [`${changed(change)}${percent} in ${time}`, price(target.price), date(target.time, 2)],
  };
}

export interface ForecastPlace {
  /** Its two points on the pane, and as they're kept. */
  points: [Pt, Pt];
  anchors: [DrawingPoint, DrawingPoint];
  /** Its target date's own bar's close, or null while there's no such bar. */
  close: number | null;
  size: Size;
  style: DrawingStyle;
  family: string;
  measure: Measure;
}

/** The forecast laid out on its pane. */
export function forecastParts(place: ForecastPlace, words: ForecastWords): ForecastParts {
  const { points, anchors, close, size, style } = place;
  const [from, to] = points;
  const look = { color: style.color, width: style.width };
  const arc = forecastArc(from, to);
  const { runs, head } = arrowed(arc, from, to, size, style.width);
  // Falling, its source's label is over its point and its target's under it, else the other way.
  const falls = anchors[1].price < anchors[0].price;
  const colors = style.forecast;
  const source = sourceLabel(from, words, falls, place, colors);
  const verdict = close === null ? null : forecastResult(anchors[0], anchors[1], close);
  const target = targetLabel(to, words, !falls, verdict, place, colors);
  return {
    tool: 'position-forecast',
    arc,
    runs,
    head,
    points,
    look,
    source,
    target,
    verdict: verdict && verdictBar(target.box, verdict, falls, place, colors),
  };
}

/**
 * The curve: a quarter of an ellipse, level where it leaves the source and upright where it reaches
 * the target (measured: within 0.002 of one over 20 of its points). Null where there's no curve,
 * its points level or on one bar.
 */
export function forecastArc(from: Pt, to: Pt): Arc | null {
  const rx = Math.abs(to.x - from.x);
  const ry = Math.abs(to.y - from.y);
  if (rx < 0.5 || ry < 0.5) return null;
  const right = to.x > from.x;
  const down = to.y > from.y;
  // Its centre is over or under the source, level with the target; angles go clockwise on screen.
  const start = right ? (down ? -QUARTER : 0) : down ? 2 * QUARTER : QUARTER;
  return { centre: { x: from.x, y: to.y }, rx, ry, from: start, to: start + QUARTER };
}

const QUARTER = Math.PI / 2;

/**
 * Its arrow, and its curve up to the arrow's back, whose middle is on the curve, so it points the
 * way the curve comes in (measured). Between points no further apart than the arrow is long,
 * there's the arrow alone.
 */
function arrowed(
  arc: Arc | null,
  from: Pt,
  to: Pt,
  size: Size,
  width: number,
): { back: Pt; runs: Run[]; head: [Pt, Pt, Pt] } {
  const length = Math.max(HEAD, HEAD_WIDTHS * width);
  const apart = Math.hypot(to.x - from.x, to.y - from.y);
  let back: Pt;
  let runs: Run[] = [];
  if (!arc || apart <= length) {
    const share = apart === 0 ? 0 : length / apart;
    back = { x: to.x - (to.x - from.x) * share, y: to.y - (to.y - from.y) * share };
    if (apart > length) runs = lineRuns([from, back], size);
  } else {
    // The end of the arc's angles the target is at, walked in from until it's an arrow away.
    const atEnd = to.x > from.x === to.y > from.y;
    let near = atEnd ? arc.to : arc.from;
    let far = atEnd ? arc.from : arc.to;
    const source = far;
    for (let i = 0; i < 40; i++) {
      const middle = (near + far) / 2;
      const p = pointAt(arc, middle);
      if (Math.hypot(p.x - to.x, p.y - to.y) < length) near = middle;
      else far = middle;
    }
    back = pointAt(arc, near);
    const shown = { ...arc, from: Math.min(near, source), to: Math.max(near, source) };
    runs = arcRuns(shown, size);
  }
  const long = Math.hypot(to.x - back.x, to.y - back.y) || 1;
  const across = {
    x: (-(to.y - back.y) / long) * (length / 2),
    y: ((to.x - back.x) / long) * (length / 2),
  };
  return {
    back,
    runs,
    head: [
      to,
      { x: back.x + across.x, y: back.y + across.y },
      { x: back.x - across.x, y: back.y - across.y },
    ],
  };
}

/**
 * A label's box and pointer over its point (`up`) or under it: from 20 px left of the point, moved
 * to stay 5 px inside the pane's right edge (measured) and its left one (ours, provisional §11), as
 * far as its pointer lets it.
 */
export function labelPlace(
  point: Pt,
  up: boolean,
  width: number,
  height: number,
  size: Size,
): Pick<ForecastLabel, 'box' | 'pointer'> {
  const reach = POINTER.width / 2 + LABEL_RADIUS;
  let left = Math.min(point.x - LABEL_LEFT, size.width - LABEL_INSET - width);
  left = Math.max(left, LABEL_INSET);
  left = Math.min(Math.max(left, point.x + reach - width), point.x - reach);
  const way = up ? -1 : 1;
  const tip = { x: point.x, y: point.y + way * POINTER.gap };
  const near = tip.y + way * POINTER.height;
  const side = (x: number): Pt => ({ x: point.x + x, y: near });
  return {
    box: {
      left,
      right: left + width,
      top: up ? near - height : near,
      bottom: up ? near : near + height,
    },
    pointer: [side(-POINTER.width / 2), tip, side(POINTER.width / 2)],
  };
}

function sourceLabel(
  point: Pt,
  words: ForecastWords,
  up: boolean,
  { size, family, measure }: ForecastPlace,
  colors: ForecastSettings,
): ForecastLabel {
  const fonts = SOURCE.sizes.map((px) => fontOf(px, family));
  const widths = words.source.map((text, i) => measure(text, fonts[i] as string));
  const width = Math.max(...widths) + 2 * PAD;
  const place = labelPlace(point, up, width, SOURCE.height, size);
  const { left, top } = place.box;
  return {
    ...place,
    texts: words.source.map((text, i) => ({
      text,
      at: { x: left + PAD, y: top + (SOURCE.baselines[i] as number) },
      font: fonts[i] as string,
    })),
    clock: null,
    text: colors.sourceText,
    background: colors.sourceBackground,
    border: colors.sourceBorder,
  };
}

function targetLabel(
  point: Pt,
  words: ForecastWords,
  up: boolean,
  verdict: ForecastResult | null,
  { size, family, measure }: ForecastPlace,
  colors: ForecastSettings,
): ForecastLabel {
  const [first, second] = TARGET.sizes.map((px) => fontOf(px, family)) as [string, string];
  const [change, price, date] = words.target;
  const priceWidth = measure(price, second);
  const between = 2 * CLOCK_GAP + CLOCK;
  // Wide enough for the result's bar too, which is as wide, its word in its middle (ours, §11).
  const bar = verdict
    ? measure(wordOf(verdict), fontOf(BAR.size, family, true)) +
      2 * (MARK[verdict].gap + MARK[verdict].width)
    : 0;
  const width =
    Math.max(measure(change, first), priceWidth + between + measure(date, second), bar) + 2 * PAD;
  const place = labelPlace(point, up, width, TARGET.height, size);
  const left = place.box.left + PAD;
  const [one, two] = TARGET.baselines.map((y) => place.box.top + y) as [number, number];
  return {
    ...place,
    texts: [
      { text: change, at: { x: left, y: one }, font: first },
      { text: price, at: { x: left, y: two }, font: second },
      { text: date, at: { x: left + priceWidth + between, y: two }, font: second },
    ],
    clock: { x: left + priceWidth + CLOCK_GAP + CLOCK / 2, y: two - CLOCK_UP },
    text: colors.targetText,
    background: colors.targetBackground,
    border: colors.targetBorder,
  };
}

/** What the bar says, in TradingView's words. */
export function wordOf(result: ForecastResult): string {
  return result === 'success' ? 'SUCCESS' : 'FAILURE';
}

/** The result's bar past the target's box, on the side away from its point. */
function verdictBar(
  target: Rect,
  result: ForecastResult,
  under: boolean,
  { family, measure }: ForecastPlace,
  colors: ForecastSettings,
): ForecastVerdict {
  const { left, right } = target;
  const top = under ? target.bottom + BAR.gap : target.top - BAR.gap - BAR.height;
  const font = fontOf(BAR.size, family, true);
  const middle = (left + right) / 2;
  const half = measure(wordOf(result), font) / 2;
  const won = result === 'success';
  const { gap, width } = MARK[result];
  return {
    result,
    box: { left: left - BAR.out, right: right + BAR.out, top, bottom: top + BAR.height },
    word: { x: middle, y: top + BAR.baseline },
    mark: { x: middle - half - gap - width / 2, y: top + BAR.height / 2 },
    font,
    text: won ? colors.successText : colors.failureText,
    background: won ? colors.successBackground : colors.failureBackground,
  };
}

/** A label's box with its pointer, or the result's bar: everything of it a click takes. */
function boxesOf({ source, target, verdict }: ForecastParts): Rect[] {
  return [source.box, target.box, ...(verdict ? [verdict.box] : [])];
}

/** Whether a point is on it: its curve within `reach`, its arrow with it, or a label. */
export function onForecast(parts: ForecastParts, at: Pt, reach: number): boolean {
  const { arc, points } = parts;
  const away = arc ? distanceToArc(at, arc) : distanceToSegment(at, points[0], points[1]);
  return away <= reach || boxesOf(parts).some((box) => insideRect(at, box));
}

/** Whether a box drawn to select touches it. */
export function forecastTouches(parts: ForecastParts, rect: Rect): boolean {
  const { arc, points } = parts;
  // Half a px round it, so a box with no height or width still has an inside for the curve.
  const round = [
    { x: rect.left - 0.5, y: rect.top - 0.5 },
    { x: rect.right + 0.5, y: rect.top - 0.5 },
    { x: rect.right + 0.5, y: rect.bottom + 0.5 },
    { x: rect.left - 0.5, y: rect.bottom + 0.5 },
  ];
  return (
    (arc ? partsWithin(arc, round).length > 0 : segmentTouchesRect(points[0], points[1], rect)) ||
    boxesOf(parts).some(
      (box) =>
        box.left <= rect.right &&
        rect.left <= box.right &&
        box.top <= rect.bottom &&
        rect.top <= box.bottom,
    )
  );
}
