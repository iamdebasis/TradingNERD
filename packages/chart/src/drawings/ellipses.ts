import { cutArea, distanceToSegment, type Pt, type Size } from './geometry';

/**
 * Circles, ellipses and their arcs on a pane (docs/SPEC.md §6.24, D7d), in CSS px: cut to the pane
 * by calculation and drawn as Bézier curves, so a circle whose radius is years of bars is as exact
 * at the pane as a small one (a canvas keeps 7 digits, and its dashes would run on for miles off
 * the pane). Pure, so each rule is tested on its own.
 */

/**
 * An ellipse with level axes, or the part of it from one angle to another: in radians, clockwise
 * on screen from its right, as a canvas counts them, `to` past `from` by a whole turn at most.
 */
export interface Arc {
  centre: Pt;
  rx: number;
  ry: number;
  from: number;
  to: number;
}

/** One piece of a drawn curve: a Bézier curve by its two control points, else a straight line. */
export interface CurvePiece {
  to: Pt;
  by?: [Pt, Pt];
}

/** A drawn curve, piece after piece from where it starts. */
export interface Curve {
  from: Pt;
  pieces: CurvePiece[];
  /** Back to its start: a whole ellipse, or an area's edge. */
  closed: boolean;
}

/** A part of a line that shows on the pane, and how long the line is before it (its dashes'). */
export interface Run extends Curve {
  before: number;
}

export const FULL_TURN = 2 * Math.PI;
/** Past the pane's edges a line still runs this far, so its cut end never shows. */
const MARGIN = 20;
/** Under this, CSS px, an ellipse is flat: a line, with no area. */
const FLAT = 1e-6;
/** Two angles this near each other are one. */
const NEAR = 1e-9;
/** A curve's piece turns this far at most: a Bézier curve is then within 1 in 200,000 of it. */
const PIECE = Math.PI / 4;

/** The pane's corners and a margin round it, clockwise on screen from its top left. */
export function paneCorners(size: Size, margin = MARGIN): Pt[] {
  return [
    { x: -margin, y: -margin },
    { x: size.width + margin, y: -margin },
    { x: size.width + margin, y: size.height + margin },
    { x: -margin, y: size.height + margin },
  ];
}

/**
 * How far a point is inside the edge from `a` to `b`, with the inside on its right as one walks it
 * (the inside of corners that go clockwise on screen), in px times the edge's length.
 */
const depthOf = (a: Pt, b: Pt, p: Pt): number =>
  (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);

/**
 * What's left of an area with no dents, its corners clockwise on screen, on the right of the line
 * from `a` to `b` as one walks it: none of its corners when it's all on the left.
 */
export function onRightOf(corners: readonly Pt[], a: Pt, b: Pt): Pt[] {
  const kept = cutArea(corners, (p) => depthOf(a, b, p));
  return kept.length < 3 ? [] : kept;
}

/** The point of an ellipse at an angle. */
export function pointAt(arc: Omit<Arc, 'from' | 'to'>, angle: number): Pt {
  const { centre, rx, ry } = arc;
  return { x: centre.x + rx * Math.cos(angle), y: centre.y + ry * Math.sin(angle) };
}

/**
 * The parts of an arc inside an area with no dents, its corners clockwise on screen, each as its
 * two angles, in order.
 */
export function partsWithin(arc: Arc, corners: readonly Pt[]): [number, number][] {
  const { centre, rx, ry, from, to } = arc;
  if (corners.length < 3 || to - from <= 0) return [];
  // Where it crosses each edge's line: A cos t + B sin t + C = 0.
  const cuts: number[] = [from, to];
  corners.forEach((b, i) => {
    const a = corners[(i + corners.length - 1) % corners.length] as Pt;
    const A = -(b.y - a.y) * rx;
    const B = (b.x - a.x) * ry;
    const C = depthOf(a, b, centre);
    const reach = Math.hypot(A, B);
    if (reach === 0 || Math.abs(C) > reach) return;
    const middle = Math.atan2(B, A);
    const half = Math.acos(-C / reach);
    for (const angle of [middle - half, middle + half]) {
      const first = angle - Math.floor((angle - from) / FULL_TURN) * FULL_TURN;
      for (let t = first; t < to; t += FULL_TURN) cuts.push(t);
    }
  });
  cuts.sort((a, b) => a - b);
  const parts: [number, number][] = [];
  for (let i = 1; i < cuts.length; i++) {
    const start = cuts[i - 1] as number;
    const end = cuts[i] as number;
    if (end - start < NEAR) continue;
    const middle = pointAt(arc, (start + end) / 2);
    const inside = corners.every((b, n) => {
      const a = corners[(n + corners.length - 1) % corners.length] as Pt;
      return depthOf(a, b, middle) >= 0;
    });
    if (!inside) continue;
    const last = parts[parts.length - 1];
    if (last && start - last[1] < NEAR) last[1] = end;
    else parts.push([start, end]);
  }
  return parts;
}

/** An ellipse from one angle to another as Bézier curves, appended to `pieces`. */
function bend(arc: Omit<Arc, 'from' | 'to'>, from: number, to: number, pieces: CurvePiece[]): void {
  const { rx, ry } = arc;
  const count = Math.max(1, Math.ceil((to - from) / PIECE - NEAR));
  const step = (to - from) / count;
  const reach = (4 / 3) * Math.tan(step / 4);
  let angle = from;
  let start = pointAt(arc, from);
  for (let i = 1; i <= count; i++) {
    const next = from + step * i;
    const end = pointAt(arc, next);
    pieces.push({
      to: end,
      by: [
        { x: start.x - reach * rx * Math.sin(angle), y: start.y + reach * ry * Math.cos(angle) },
        { x: end.x + reach * rx * Math.sin(next), y: end.y - reach * ry * Math.cos(next) },
      ],
    });
    angle = next;
    start = end;
  }
}

/**
 * How long an ellipse is from one angle to another (Simpson's rule, to a tenth of a px for one of
 * 3,000 px, however flat): a circle's is its radius times the angle.
 */
export function arcLength(rx: number, ry: number, from: number, to: number): number {
  if (rx === ry) return rx * (to - from);
  const count = 2 * Math.max(8, Math.ceil(((to - from) / FULL_TURN) * 128));
  const step = (to - from) / count;
  const speed = (t: number) => Math.hypot(rx * Math.sin(t), ry * Math.cos(t));
  let sum = speed(from) + speed(to);
  for (let i = 1; i < count; i++) sum += speed(from + step * i) * (i % 2 === 1 ? 4 : 2);
  return (sum * step) / 3;
}

/** The parts of an arc that show on the pane, as they're drawn. */
export function arcRuns(arc: Arc, size: Size): Run[] {
  const whole = arc.to - arc.from >= FULL_TURN - NEAR;
  return partsWithin(arc, paneCorners(size)).map(([from, to]) => {
    const pieces: CurvePiece[] = [];
    bend(arc, from, to, pieces);
    return {
      from: pointAt(arc, from),
      pieces,
      closed: whole && to - from >= FULL_TURN - NEAR,
      before: arcLength(arc.rx, arc.ry, arc.from, from),
    };
  });
}

/**
 * The parts of a line of many points that show on the pane, each with a point past the pane's edge
 * where it's cut: a spiral's, most of whose length is off it.
 */
export function lineRuns(points: readonly Pt[], size: Size, margin = MARGIN): Run[] {
  const runs: Run[] = [];
  let before = 0;
  let run: Run | null = null;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as Pt;
    const b = points[i] as Pt;
    const near =
      Math.max(a.x, b.x) >= -margin &&
      Math.min(a.x, b.x) <= size.width + margin &&
      Math.max(a.y, b.y) >= -margin &&
      Math.min(a.y, b.y) <= size.height + margin;
    if (!near) run = null;
    else {
      if (!run) {
        run = { from: a, pieces: [], closed: false, before };
        runs.push(run);
      }
      run.pieces.push({ to: b });
    }
    before += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return runs;
}

/** Where a point is along an area's edge: its side's number, and how far along that side. */
function placeOn(corners: readonly Pt[], p: Pt): number {
  let place = 0;
  let nearest = Number.POSITIVE_INFINITY;
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % corners.length] as Pt;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length === 0) return;
    const distance = distanceToSegment(p, a, b);
    if (distance >= nearest) return;
    nearest = distance;
    const along = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (length * length);
    place = i + Math.min(1, Math.max(0, along));
  });
  return place;
}

/**
 * The area an ellipse and an area with no dents share, its corners clockwise on screen: its edge,
 * the ellipse where that's inside the area and the area's own edge between, or null for none.
 */
export function areaWithin(arc: Omit<Arc, 'from' | 'to'>, corners: readonly Pt[]): Curve | null {
  const { rx, ry, centre } = arc;
  const [corner] = corners;
  if (!corner || corners.length < 3 || rx < FLAT || ry < FLAT) return null;
  const parts = partsWithin({ ...arc, from: 0, to: FULL_TURN }, corners);
  const first = parts[0];
  if (!first) {
    // All of the area inside the ellipse, or none.
    const inside = Math.hypot((corner.x - centre.x) / rx, (corner.y - centre.y) / ry) <= 1;
    if (!inside) return null;
    return { from: corner, pieces: corners.slice(1).map((to) => ({ to })), closed: true };
  }
  // A part that runs on past the angle they're counted from is one.
  const last = parts[parts.length - 1] as [number, number];
  if (parts.length > 1 && first[0] < NEAR && last[1] > FULL_TURN - NEAR) {
    parts.pop();
    first[0] = last[0] - FULL_TURN;
  }
  const pieces: CurvePiece[] = [];
  parts.forEach((part, i) => {
    bend(arc, part[0], part[1], pieces);
    if (part[1] - part[0] >= FULL_TURN - NEAR) return;
    // Out of the area here: clockwise along its edge to where the ellipse comes back in.
    const next = parts[(i + 1) % parts.length] as [number, number];
    const back = pointAt(arc, next[0]);
    const out = placeOn(corners, pointAt(arc, part[1]));
    const into = placeOn(corners, back);
    const turns = into < out ? into + corners.length : into;
    for (let n = Math.floor(out) + 1; n < turns; n++) {
      pieces.push({ to: corners[n % corners.length] as Pt });
    }
    pieces.push({ to: back });
  });
  return { from: pointAt(arc, first[0]), pieces, closed: true };
}

/**
 * The edges of the band between two sizes of one ellipse, `outer` and `inner` times as big, in an
 * area with no dents: none where the area has none of the band, all of it outside both sizes or
 * inside the smaller one (D7d's rings, a Gann square's arcs).
 */
export function bandLoops(
  { centre, rx, ry }: Omit<Arc, 'from' | 'to'>,
  outer: number,
  inner: number,
  area: readonly Pt[],
): Curve[] {
  if (outer === inner) return [];
  const loops = [outer, inner].flatMap((reach): Curve[] => {
    const loop = areaWithin({ centre, rx: rx * reach, ry: ry * reach }, area);
    return loop ? [loop] : [];
  });
  const straight = loops.every((loop) => loop.pieces.every((piece) => !piece.by));
  return loops.length === 2 && straight ? [] : loops;
}

/**
 * How far a point is from an arc: exactly for a circle's, and for an ellipse's by walking its
 * nearest point in from the centre of its bend there (each step a tenth of the error before).
 */
export function distanceToArc(p: Pt, arc: Arc): number {
  const { centre, rx, ry, from, to } = arc;
  const dx = p.x - centre.x;
  const dy = p.y - centre.y;
  const ends = () =>
    Math.min(
      ...[from, to].map((angle) => {
        const end = pointAt(arc, angle);
        return Math.hypot(p.x - end.x, p.y - end.y);
      }),
    );
  const reaches = (angle: number) => {
    const past = angle - from - Math.floor((angle - from) / FULL_TURN) * FULL_TURN;
    return past <= to - from;
  };
  // A flat one is the line between its two far ends.
  if (rx < FLAT || ry < FLAT) {
    const { x, y } = centre;
    return distanceToSegment(p, { x: x - rx, y: y - ry }, { x: x + rx, y: y + ry });
  }
  if (rx === ry) {
    return reaches(Math.atan2(dy, dx)) ? Math.abs(Math.hypot(dx, dy) - rx) : ends();
  }
  // In one quarter, the other three its mirrors.
  const px = Math.abs(dx);
  const py = Math.abs(dy);
  let cos = Math.SQRT1_2;
  let sin = Math.SQRT1_2;
  const squares = rx * rx - ry * ry;
  for (let i = 0; i < 6; i++) {
    const x = rx * cos;
    const y = ry * sin;
    // The centre of the circle that fits the ellipse's bend here.
    const ex = (squares * cos ** 3) / rx;
    const ey = (-squares * sin ** 3) / ry;
    const radius = Math.hypot(x - ex, y - ey);
    const away = Math.hypot(px - ex, py - ey) || 1;
    cos = Math.min(1, Math.max(0, (((px - ex) * radius) / away + ex) / rx));
    sin = Math.min(1, Math.max(0, (((py - ey) * radius) / away + ey) / ry));
    const length = Math.hypot(cos, sin) || 1;
    cos /= length;
    sin /= length;
  }
  const angle = Math.atan2(dy < 0 ? -sin : sin, dx < 0 ? -cos : cos);
  return reaches(angle) ? Math.hypot(px - rx * cos, py - ry * sin) : ends();
}
