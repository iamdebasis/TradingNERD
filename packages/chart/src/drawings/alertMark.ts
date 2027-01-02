import type { FibLevel } from './fibs';
import type { Pt, Rect, Size } from './geometry';

/**
 * The clock mark on a drawing that has alerts (D6b): an alarm clock in the drawing's color, a disc
 * with its hands cut out and its two bells outside it. Its look and its places on a rectangle and
 * a Fib tool's level are measured from TradingView's images and videos of 2026 (D7b, 2026-12-25;
 * docs/SPEC.md §7.8), its place beside a vertical line from its Help Center image of October 2025
 * (2×: its centre 16.5 px left of the line, near the pane's middle). No source shows its place on
 * the other lines and a channel: ours, below, is provisional (docs/SPEC.md §11, item 419).
 */
export type AlertMarkState = 'active' | 'stopped';

/** A drawing, or one of a Fib tool's levels, that has alerts. */
export interface AlertMark {
  drawing: string;
  /** The Fib tool's level the mark sits on, by its row in the drawing's style; null for others. */
  level: number | null;
  /** In its color while one of its alerts is active, grey while they're all stopped. */
  state: AlertMarkState;
  /** What hovering the mark shows: its alerts in words, one a line. */
  title: string;
}

/** The disc's radius, CSS px: TradingView's is 12 across (its Help Center images, 2×). */
export const ALERT_MARK_RADIUS = 6;
/**
 * The hands, cut out of the disc so what's behind shows, from its middle: 1 px wide, up 3 and
 * across to the left 2, meeting at the bottom right (the same images, within a tenth of a px).
 */
export const ALERT_MARK_HANDS: readonly Pt[] = [
  { x: 0, y: -3 },
  { x: 1, y: -3 },
  { x: 1, y: 1 },
  { x: -2, y: 1 },
  { x: -2, y: 0 },
  { x: 0, y: 0 },
];
/**
 * The left bell, a line 1 px thick from its foot to its top, from the disc's middle; the right one
 * mirrors it.
 */
export const ALERT_MARK_BELL: readonly [Pt, Pt] = [
  { x: -7.15, y: -4.35 },
  { x: -3.925, y: -7.65 },
];
/** A press this near the disc's middle takes the mark, its bells too, CSS px. */
export const ALERT_MARK_HIT = 9;
/** What the mark covers, from its middle: its bells' tips at its sides and top, its disc below. */
const MARK_BOX: Rect = { left: -7.5, top: -8, right: 7.5, bottom: 6 };
/**
 * On a Fib tool's level: its middle this far past the level's right end (13.5 px on TradingView's
 * image of a retracement, 14.1 on its extension's), and its level's line left out as far each side
 * of it where it runs on under it (13.6 on its announcement's video, 27 May 2026).
 */
export const LEVEL_MARK_GAP = 14;
/** Where the level runs on to the pane's edge, its middle is this far inside it (the video: 18.3). */
export const LEVEL_MARK_INSET = 18;
/** Off a rectangle's top left corner: 14.1 px left and 13.3 above (its video, 21 August 2026). */
const RECTANGLE_MARK_OFFSET: Pt = { x: -14, y: -13 };
const VWAP_MARK_OFFSET: Pt = { x: -8, y: 19 };
/** It keeps this far inside the pane's edges, where a corner is off it or too near them. */
const EDGE = 9;
/** How far the disc's middle sits off its line, CSS px: TradingView's 16.5 off a vertical line. */
export const ALERT_MARK_OFFSET = 17;
/** A stopped alert's mark: TradingView's grey (its text's secondary color, #787B86). */
export const STOPPED_MARK_COLOR = '#787B86';

/** What the mark's place is worked out from: a placed shape's parts. */
export interface MarkShape {
  tool: string;
  /** Its lines as drawn, carried to the pane's edges where they extend. */
  lines: readonly (readonly [Pt, Pt])[];
  /** Its outlines: a rectangle's corners, top left first. */
  paths: readonly { points: readonly Pt[] }[];
  size: Size;
}

/** The part of a segment inside the pane, or null when none of it is. */
export function visiblePart(a: Pt, b: Pt, size: Size): [Pt, Pt] | null {
  // Liang–Barsky: the segment's parameter range inside each edge of the pane.
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let from = 0;
  let to = 1;
  const edges: [number, number][] = [
    [-dx, a.x],
    [dx, size.width - a.x],
    [-dy, a.y],
    [dy, size.height - a.y],
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const t = q / p;
    if (p < 0) from = Math.max(from, t);
    else to = Math.min(to, t);
    if (from > to) return null;
  }
  return [
    { x: a.x + from * dx, y: a.y + from * dy },
    { x: a.x + to * dx, y: a.y + to * dy },
  ];
}

const inside = (p: Pt, size: Size) =>
  p.x >= ALERT_MARK_RADIUS &&
  p.x <= size.width - ALERT_MARK_RADIUS &&
  p.y >= ALERT_MARK_RADIUS &&
  p.y <= size.height - ALERT_MARK_RADIUS;

/**
 * The mark off a line's visible middle: ALERT_MARK_OFFSET along its normal, above it (left of an
 * upright one), or below (right) when that's off the pane; null when neither fits, or none of
 * the line shows.
 */
function offLine(a: Pt, b: Pt, size: Size): Pt | null {
  const shown = visiblePart(a, b, size);
  if (!shown) return null;
  const [from, to] = shown;
  const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (length === 0) return null;
  // The normal that points up, or left for an upright line.
  let nx = (b.y - a.y) / length;
  let ny = -(b.x - a.x) / length;
  if (ny > 0 || (ny === 0 && nx > 0)) {
    nx = -nx;
    ny = -ny;
  }
  for (const side of [1, -1]) {
    const place = {
      x: middle.x + side * ALERT_MARK_OFFSET * nx,
      y: middle.y + side * ALERT_MARK_OFFSET * ny,
    };
    if (inside(place, size)) return place;
  }
  return null;
}

const between = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

/**
 * Where a drawing's alert mark goes on its own pane, or null when it's off it: off the middle
 * of the part of its line that shows; a vertical line's left of it, halfway down the pane; a
 * parallel channel's above its higher line; a rectangle's outside its top left corner, or as near
 * it as the pane has room for (provisional where the corner is off the pane, §11); a position's
 * left of its entry's point (D9a: 16.4 px on TradingView's video of 28 August 2026), kept on the
 * pane the same way.
 */
export function alertMarkPlace(shape: MarkShape): Pt | null {
  const { size } = shape;
  if (shape.tool === 'rectangle') {
    const corners = shape.paths[0]?.points;
    if (!corners || corners.length < 4) return null;
    const ys = corners.map((p) => p.y);
    const xs = corners.map((p) => p.x);
    const top = Math.min(...ys);
    const bottom = Math.max(...ys);
    const left = Math.min(...xs);
    if (bottom < 0 || top > size.height || Math.max(...xs) < 0 || left > size.width) return null;
    return {
      x: between(left + RECTANGLE_MARK_OFFSET.x, EDGE, size.width - EDGE),
      y: between(top + RECTANGLE_MARK_OFFSET.y, EDGE, size.height - EDGE),
    };
  }
  if (shape.tool === 'long-position' || shape.tool === 'short-position') {
    // Its entry's line first, then its levels' (DrawingEngine's positionShape).
    const [entry, ...levels] = shape.lines;
    if (!entry) return null;
    const ys = levels.map(([from]) => from.y);
    const [left, right] = entry;
    if (right.x < 0 || left.x > size.width) return null;
    if (Math.max(...ys) < 0 || Math.min(...ys) > size.height) return null;
    return {
      x: between(left.x - ALERT_MARK_OFFSET, EDGE, size.width - EDGE),
      y: between(left.y, EDGE, size.height - EDGE),
    };
  }
  if (shape.tool === 'parallel-channel') {
    // Its higher line: the one whose visible middle is nearer the top.
    let best: { line: readonly [Pt, Pt]; y: number } | null = null;
    for (const line of shape.lines) {
      const shown = visiblePart(line[0], line[1], size);
      if (!shown) continue;
      const y = (shown[0].y + shown[1].y) / 2;
      if (!best || y < best.y) best = { line, y };
    }
    return best ? offLine(best.line[0], best.line[1], size) : null;
  }
  const line = shape.lines[0];
  if (!line) return null;
  if (shape.tool === 'vertical-line') {
    const x = line[0].x;
    const y = size.height / 2;
    for (const place of [
      { x: x - ALERT_MARK_OFFSET, y },
      { x: x + ALERT_MARK_OFFSET, y },
    ]) {
      if (x >= 0 && x <= size.width && inside(place, size)) return place;
    }
    return null;
  }
  return offLine(line[0], line[1], size);
}

/**
 * An Anchored VWAP's mark: under the end of its line that shows, 8 px left of its last bar and 19
 * below it (D9c: TradingView's blog's GIF of 13 October 2021), or as far over it where that's off
 * the pane. Null while none of the line shows.
 */
export function vwapMarkPlace(line: readonly (readonly Pt[])[], size: Size): Pt | null {
  const end = line.flat().findLast(({ x }) => x >= 0 && x <= size.width);
  if (!end || end.y < 0 || end.y > size.height) return null;
  const x = between(end.x + VWAP_MARK_OFFSET.x, EDGE, size.width - EDGE);
  const y = end.y + VWAP_MARK_OFFSET.y;
  return { x, y: y <= size.height - EDGE ? y : end.y - VWAP_MARK_OFFSET.y };
}

/** The mark's box at a place, a little room round it. */
const markBox = (at: Pt): Rect => ({
  left: at.x + MARK_BOX.left - 1,
  top: at.y + MARK_BOX.top - 1,
  right: at.x + MARK_BOX.right + 1,
  bottom: at.y + MARK_BOX.bottom + 1,
});

const overlap = (a: Rect, b: Rect) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/**
 * Where the mark goes on a Fib tool's level: on its line, just past its right end, or just inside
 * the pane's edge where the level runs on to it (or ends too near it). Null while none of the
 * level shows. A label or a text of the level's in that place (`written`) keeps it: the mark goes
 * past it, or before it at the pane's edge (ours: TradingView's images have theirs at the left,
 * provisional §11).
 */
export function levelMarkPlace(
  level: Pick<FibLevel, 'ends' | 'extendLeft' | 'extendRight'>,
  written: readonly Rect[],
  size: Size,
): Pt | null {
  const [from, to] = level.ends;
  const { y } = to;
  if (y < 0 || y > size.height) return null;
  if ((!level.extendRight && to.x < 0) || (!level.extendLeft && from.x > size.width)) return null;
  const last = size.width - LEVEL_MARK_INSET;
  const inside = level.extendRight || to.x + LEVEL_MARK_GAP > last;
  let x = inside ? last : to.x + LEVEL_MARK_GAP;
  for (const box of written) {
    if (!overlap(markBox({ x, y }), box)) continue;
    x = inside ? box.left + MARK_BOX.left - 1 : Math.min(last, box.right - MARK_BOX.left + 1);
  }
  return { x, y };
}

/** Where a level's line is left out round its mark, LEVEL_MARK_GAP each side of its middle. */
export const levelMarkGap = (at: Pt): Rect => ({
  left: at.x - LEVEL_MARK_GAP,
  top: at.y - LEVEL_MARK_GAP,
  right: at.x + LEVEL_MARK_GAP,
  bottom: at.y + LEVEL_MARK_GAP,
});

/** The drawing's own color for an active mark, opaque ("#RRGGBBAA" loses its alpha). */
export const markColor = (color: string, state: AlertMarkState): string =>
  state === 'stopped' ? STOPPED_MARK_COLOR : color.length === 9 ? color.slice(0, 7) : color;
