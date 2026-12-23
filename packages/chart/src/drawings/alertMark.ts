import type { Pt, Size } from './geometry';

/**
 * The clock mark on a drawing that has alerts (D6b): a disc in the drawing's color with a white
 * alarm clock, beside a line, above a channel or a rectangle. TradingView's Help Center image of
 * a vertical line's alert (October 2025, 2×; measured 2026-12-23) shows it about 11.5 px across,
 * its centre 16.5 px left of the line, near the pane's middle. No source shows its place on the
 * other drawings: ours, below, is provisional (docs/SPEC.md §11, items 418 and 419).
 */
export type AlertMarkState = 'active' | 'stopped';

/** The disc's radius, CSS px: 12 px across, TradingView's about 11.5. */
export const ALERT_MARK_RADIUS = 6;
/** A press this near the disc's middle takes the mark, CSS px. */
export const ALERT_MARK_HIT = 8;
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

/**
 * Where a drawing's alert mark goes on its own pane, or null when it's off it: off the middle
 * of the part of its line that shows; a vertical line's left of it, halfway down the pane; a
 * parallel channel's above its higher line; a rectangle's above its top edge, or just inside it
 * where the top is off the pane.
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
    if (bottom < 0 || top > size.height) return null;
    const y = Math.max(top, 0);
    return offLine({ x: Math.min(...xs), y }, { x: Math.max(...xs), y }, size);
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

/** The drawing's own color for an active mark, opaque ("#RRGGBBAA" loses its alpha). */
export const markColor = (color: string, state: AlertMarkState): string =>
  state === 'stopped' ? STOPPED_MARK_COLOR : color.length === 9 ? color.slice(0, 7) : color;
