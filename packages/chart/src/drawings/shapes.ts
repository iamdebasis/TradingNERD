import type { DrawingStyle, GeometricTool } from '@tradingnerd/core';
import type { Pt, Size } from './geometry';
import type { FillArea, PartHandle, ShapeParts, ShapePath, TextFrame } from './parts';

/** The Geometric shapes group's tools drawn here: all but the Arrow, which is a line (D4c). */
export type ShapeKind = Exclude<GeometricTool, 'arrow'>;

/**
 * TradingView's Geometric shapes group (docs/SPEC.md §5.27), worked out in CSS px from the pane's
 * top left, as TradingView draws them from its anchors on screen: D4a's rectangle, rotated
 * rectangle, circle, ellipse, triangle, arc, curve and double curve; D4b's Path, Polyline, Brush
 * and Highlighter; D4c's Arrow marker and Arrow marks. Pure, so each construction is tested on its
 * own; `DrawingEngine` turns their points into pixels and back.
 *
 * Sources: TradingView's Help Center article for each shape (how it's drawn, its settings) and
 * its images of 2024 to 2026 (the handles, the fills, the shapes themselves); the user's
 * screenshots of its curves (30 November 2026), measured; where those don't show a
 * construction, the third-party capture (lightweight-charts-drawing 0.11.1, MIT, which says it
 * follows TradingView 3.4.1), checked on TradingView's images where it could be: its arc fits
 * TradingView's own (Help Center 43000516989, image 1) within 0.47 px. Provisional where marked
 * (§11).
 */

/** Beyond the pane's edges an extended edge runs this far, so its end never shows (as lines'). */
export const SHAPE_EDGE = 4;

const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });
const add = (a: Pt, b: Pt): Pt => ({ x: a.x + b.x, y: a.y + b.y });
const scale = (a: Pt, k: number): Pt => ({ x: a.x * k, y: a.y * k });
const dot = (a: Pt, b: Pt) => a.x * b.x + a.y * b.y;
const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const length = (a: Pt) => Math.hypot(a.x, a.y);

/** Along a line, and a quarter turn from it (y down): the frame a slanted shape is built in. */
interface Axes {
  u: Pt;
  n: Pt;
  length: number;
}

function axesOf(from: Pt, to: Pt): Axes | null {
  const d = sub(to, from);
  const l = length(d);
  if (l < 1e-9) return null;
  const u = scale(d, 1 / l);
  return { u, n: { x: -u.y, y: u.x }, length: l };
}

const round = (point: Pt, n: number): PartHandle => ({ ...point, point: n, square: false });

function fillOf(points: Pt[], style: DrawingStyle): FillArea[] {
  return style.fill.on ? [{ points, color: style.fill.color, opacity: 1 }] : [];
}

/** A shape's parts with nothing in them yet. */
function emptyParts(): ShapeParts {
  return { lines: [], looks: [], fills: [], fillsTakeClicks: true, handles: [], frame: null };
}

/** The line its centred text runs along: across its middle, level, as wide as it is. */
function centreFrame(centre: Pt, half: number): TextFrame {
  const line: [Pt, Pt] = [
    { x: centre.x - half, y: centre.y },
    { x: centre.x + half, y: centre.y },
  ];
  return { upper: line, lower: line };
}

// ---- the rectangle ----

/**
 * A rectangle between two opposite corners (TradingView's Help Center, Rectangle drawing tool):
 * its border, its background, its Middle line halfway down it, each carried to the pane's edge
 * on a side it extends to ("Extends the rectangle to the left indefinitely"). Eight handles, at
 * its own corners and edges even when it extends: round ones at the corners, rounded squares
 * halfway along its edges (TradingView's image of a selected rectangle, September 2025). Handles
 * 0 to 3 are the corners from the first point round to the second's, 4 to 7 the edges' middles:
 * the first point's row, the second's column, the second's row, the first's column.
 */
export function rectangleShape(p0: Pt, p1: Pt, style: DrawingStyle, size: Size): ShapeParts {
  const parts = emptyParts();
  const top = Math.min(p0.y, p1.y);
  const bottom = Math.max(p0.y, p1.y);
  const left = style.extendLeft ? -SHAPE_EDGE : Math.min(p0.x, p1.x);
  const right = style.extendRight ? size.width + SHAPE_EDGE : Math.max(p0.x, p1.x);
  const corners: Pt[] = [
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom },
  ];
  parts.paths = [{ points: corners, closed: true, square: true }];
  parts.fills = fillOf(corners, style);
  if (style.middleLine.visible) {
    // Halfway down it, on a whole pixel (the capture's Math.floor of the middle).
    const y = Math.floor((top + bottom) / 2);
    parts.looks = [{ a: { x: left, y }, b: { x: right, y }, ...style.middleLine }];
  }
  const midX = (p0.x + p1.x) / 2;
  const midY = (p0.y + p1.y) / 2;
  parts.handles = [
    round(p0, 0),
    round({ x: p1.x, y: p0.y }, 1),
    round(p1, 2),
    round({ x: p0.x, y: p1.y }, 3),
    { x: midX, y: p0.y, point: 4, square: true },
    { x: p1.x, y: midY, point: 5, square: true },
    { x: midX, y: p1.y, point: 6, square: true },
    { x: p0.x, y: midY, point: 7, square: true },
  ];
  // Its text over its top edge, inside it, or under its bottom one (its one "Text alignment"
  // row: Top above it, as TradingView's image of September 2025 shows), across the part of it
  // that's on the pane.
  const from = Math.max(left, 0);
  const to = Math.min(right, size.width);
  parts.frame = {
    upper: [
      { x: from, y: top },
      { x: to, y: top },
    ],
    lower: [
      { x: from, y: bottom },
      { x: to, y: bottom },
    ],
  };
  return parts;
}

/** A rectangle's handle dragged to `to`: its two points as they are then. */
export function dragRectangle(points: readonly Pt[], handle: number, to: Pt): Pt[] {
  const [p0, p1] = points as [Pt, Pt];
  const a = { ...p0 };
  const b = { ...p1 };
  switch (handle) {
    case 0:
      a.x = to.x;
      a.y = to.y;
      break;
    case 1:
      b.x = to.x;
      a.y = to.y;
      break;
    case 2:
      b.x = to.x;
      b.y = to.y;
      break;
    case 3:
      a.x = to.x;
      b.y = to.y;
      break;
    case 4:
      a.y = to.y;
      break;
    case 5:
      b.x = to.x;
      break;
    case 6:
      b.y = to.y;
      break;
    case 7:
      a.x = to.x;
      break;
  }
  return [a, b];
}

/**
 * The corner opposite a dragged one with Shift held: a square on screen ("If you want to draw a
 * square, hold down the Shift key while drawing": TradingView's Help Center), as wide as the
 * pointer is across, as tall the way it is up or down.
 */
export function squareCorner(from: Pt, to: Pt): Pt {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const side = Math.abs(dx);
  return { x: to.x, y: from.y + (dy < 0 ? -side : side) };
}

// ---- the rotated rectangle ----

/**
 * A rotated rectangle: its first edge from the first point to the second, its width as far as the
 * third point is from that edge, either side ("Click on the chart to set the first corner",
 * "Move the cursor to set the length and angle of the first edge", "move the cursor
 * perpendicular to that edge to set the width": TradingView's Help Center). Corners 0 and 1 its
 * first edge's, 2 and 3 the far edge's; six handles, its corners and the middles of the edges
 * along its first (TradingView's image of a selected one, August 2026).
 */
export function rotatedRectangleShape(points: readonly Pt[], style: DrawingStyle): ShapeParts {
  const parts = emptyParts();
  const corners = rotatedCorners(points);
  if (!corners) return lineOnly(points);
  const [c0, c1, c2, c3] = corners;
  parts.paths = [{ points: corners, closed: true }];
  parts.fills = fillOf(corners, style);
  parts.handles = [
    round(c0, 0),
    round(c1, 1),
    round(c2, 2),
    round(c3, 3),
    round(mid(c0, c1), 4),
    round(mid(c2, c3), 5),
  ];
  return parts;
}

/** A rotated rectangle's corners: its first edge's two, then the far edge's from the second's. */
export function rotatedCorners(points: readonly Pt[]): [Pt, Pt, Pt, Pt] | null {
  const [p0, p1, p2] = points;
  if (!p0 || !p1 || !p2) return null;
  const axes = axesOf(p0, p1);
  if (!axes) return null;
  const width = dot(sub(p2, p0), axes.n);
  const across = scale(axes.n, width);
  return [p0, p1, add(p1, across), add(p0, across)];
}

/**
 * A rotated rectangle's handle dragged to `to` (ours, provisional §11: TradingView doesn't show
 * them): a first edge's corner moves freely, the width kept; a far corner resizes it the way it
 * lies, the corner opposite it staying; the first edge's middle moves that edge across, the far
 * edge staying; the far edge's middle sets the width. Its points as they are then, the third on
 * the far edge's first corner.
 */
export function dragRotatedRectangle(points: readonly Pt[], handle: number, to: Pt): Pt[] | null {
  const [p0, p1, p2] = points as [Pt, Pt, Pt];
  const axes = axesOf(p0, p1);
  if (!axes) return null;
  const { u, n } = axes;
  const width = dot(sub(p2, p0), n);
  const far = (from: Pt, w: number) => add(from, scale(n, w));
  switch (handle) {
    case 0:
    case 1: {
      const a = handle === 0 ? to : p0;
      const b = handle === 1 ? to : p1;
      const next = axesOf(a, b);
      if (!next) return null;
      return [a, b, add(a, scale(next.n, width))];
    }
    case 2: {
      const along = dot(sub(to, p0), u);
      const w = dot(sub(to, p0), n);
      return [p0, add(p0, scale(u, along)), far(p0, w)];
    }
    case 3: {
      const along = dot(sub(p1, to), u);
      const w = dot(sub(to, p1), n);
      const a = sub(p1, scale(u, along));
      return [a, p1, far(a, w)];
    }
    case 4: {
      const shift = dot(sub(to, mid(p0, p1)), n);
      const a = far(p0, shift);
      return [a, far(p1, shift), far(a, width - shift)];
    }
    case 5:
      return [p0, p1, far(p0, dot(sub(to, p0), n))];
    default:
      return null;
  }
}

// ---- the circle ----

/** Enough points for a round line that looks round: about every 3 px, at least 48. */
function stepsFor(span: number): number {
  return Math.min(720, Math.max(48, Math.ceil(span / 3)));
}

/**
 * A circle round its first point through its second: its radius their distance on screen, so it
 * stays round as the scales change ("When the scale changes, the circle keeps its shape":
 * TradingView's Help Center). Two handles, its centre and its edge point (its image of a selected
 * one, September 2025); its text in its middle.
 */
export function circleShape(points: readonly Pt[], style: DrawingStyle): ShapeParts {
  const parts = emptyParts();
  const [c, e] = points as [Pt, Pt];
  const r = length(sub(e, c));
  const steps = stepsFor(2 * Math.PI * r);
  const ring: Pt[] = [];
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    ring.push({ x: c.x + r * Math.cos(t), y: c.y + r * Math.sin(t) });
  }
  parts.paths = [{ points: ring, closed: true }];
  parts.fills = fillOf(ring, style);
  parts.handles = [round(c, 0), round(e, 1)];
  parts.frame = centreFrame(c, r);
  return parts;
}

/**
 * A circle's handle dragged to `to`: its centre moves it whole (its edge point with it), its edge
 * point sets its radius (ours, provisional §11).
 */
export function dragCircle(points: readonly Pt[], handle: number, to: Pt): Pt[] {
  const [c, e] = points as [Pt, Pt];
  if (handle === 0) return [to, add(e, sub(to, c))];
  return [c, to];
}

// ---- the ellipse ----

/**
 * An ellipse: its first axis from the first point to the second, at any angle, its other half as
 * far from that axis as the third point is (TradingView's images of 2024 and 2025 show them
 * slanted, with four handles at its axes' ends; the capture's three points). Handles 0 and 1 the
 * first axis' ends, 2 and 3 the other's, 2 on the third point's side; its text in its middle.
 */
export function ellipseShape(points: readonly Pt[], style: DrawingStyle): ShapeParts {
  const parts = emptyParts();
  const frame = ellipseFrame(points);
  if (!frame) return lineOnly(points);
  const { centre, axes, a, b, side } = frame;
  const steps = stepsFor(Math.PI * (a + b));
  const ring: Pt[] = [];
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    ring.push(add(centre, add(scale(axes.u, a * Math.cos(t)), scale(axes.n, b * Math.sin(t)))));
  }
  const [p0, p1] = points as [Pt, Pt];
  parts.paths = [{ points: ring, closed: true }];
  parts.fills = fillOf(ring, style);
  parts.handles = [
    round(p0, 0),
    round(p1, 1),
    round(add(centre, scale(axes.n, b * side)), 2),
    round(add(centre, scale(axes.n, -b * side)), 3),
  ];
  parts.frame = centreFrame(centre, Math.max(a, b));
  return parts;
}

interface EllipseFrame {
  centre: Pt;
  axes: Axes;
  /** Half its first axis, and half its other one. */
  a: number;
  b: number;
  /** The third point's side of the first axis: 1 or -1. */
  side: number;
}

function ellipseFrame(points: readonly Pt[]): EllipseFrame | null {
  const [p0, p1, p2] = points;
  if (!p0 || !p1 || !p2) return null;
  const axes = axesOf(p0, p1);
  if (!axes) return null;
  const centre = mid(p0, p1);
  const across = dot(sub(p2, centre), axes.n);
  return { centre, axes, a: axes.length / 2, b: Math.abs(across), side: across < 0 ? -1 : 1 };
}

/**
 * The third point of a circle drawn as an ellipse, Shift held: as far out from the middle of its
 * first axis as half that axis.
 */
export function ellipseCircle(p0: Pt, p1: Pt): Pt {
  const axes = axesOf(p0, p1);
  if (!axes) return p1;
  return add(mid(p0, p1), scale(axes.n, axes.length / 2));
}

/**
 * An ellipse's handle dragged to `to`: an end of its first axis moves, its other half kept ("anchor
 * 0 / 1 drag keeps the minor radius", the capture's account of TradingView); an end of its other
 * axis sets that half, as far from the first axis as the pointer is.
 */
export function dragEllipse(points: readonly Pt[], handle: number, to: Pt): Pt[] | null {
  const frame = ellipseFrame(points);
  if (!frame) return null;
  const [p0, p1] = points as [Pt, Pt];
  if (handle === 0 || handle === 1) {
    const a = handle === 0 ? to : p0;
    const b = handle === 1 ? to : p1;
    const next = axesOf(a, b);
    if (!next) return null;
    return [a, b, add(mid(a, b), scale(next.n, frame.b * frame.side))];
  }
  return [p0, p1, add(frame.centre, scale(frame.axes.n, dot(sub(to, frame.centre), frame.axes.n)))];
}

// ---- the triangle ----

/** A triangle through its three points, a handle on each (TradingView's image, September 2025). */
export function triangleShape(points: readonly Pt[], style: DrawingStyle): ShapeParts {
  const parts = emptyParts();
  const corners = points.slice(0, 3);
  parts.paths = [{ points: corners, closed: true }];
  parts.fills = fillOf(corners, style);
  parts.handles = corners.map((point, i) => round(point, i));
  return parts;
}

// ---- the arc ----

/** A 60° arc's height, as a share of its radius: 1 − cos 30°. */
const CAP_HEIGHT = 1 - Math.sqrt(3) / 2;

/**
 * An arc from its first point to its second, bulging out as far as the third point is from the
 * line between them, either side: a 60° circular arc stretched across that line to that height
 * (the capture's account of TradingView; measured on TradingView's own arc, Help Center
 * 43000516989 image 1, September 2025: within 0.47 px over 345 columns, where a parabola is 1.27 px
 * off and a half ellipse 27 px), its background between it and that line. Three handles: its
 * ends, and its middle at the top of the bulge (TradingView's image of a selected one). Just a
 * line while it bulges less than a pixel.
 */
export function arcShape(points: readonly Pt[], style: DrawingStyle): ShapeParts {
  const parts = emptyParts();
  const curve = arcPoints(points);
  const [p0, p1, p2] = points as [Pt, Pt, Pt];
  if (!curve) {
    parts.paths = [{ points: [p0, p1], closed: false }];
    parts.handles = [round(p0, 0), round(p1, 1), round(p2, 2)];
    return parts;
  }
  parts.paths = [{ points: curve.points, closed: false }];
  parts.fills = fillOf(curve.points, style);
  // Its background doesn't take a click, only its line (the capture lists the backgrounds that
  // do, and an arc's isn't one; provisional §11).
  parts.fillsTakeClicks = false;
  parts.handles = [round(p0, 0), round(p1, 1), round(curve.apex, 2)];
  return parts;
}

/** An arc's points from its first end to its second, and the top of its bulge; null for a line. */
export function arcPoints(points: readonly Pt[]): { points: Pt[]; apex: Pt } | null {
  const [p0, p1, p2] = points;
  if (!p0 || !p1 || !p2) return null;
  const axes = axesOf(p0, p1);
  if (!axes) return null;
  const { u, n, length: chord } = axes;
  const height = dot(sub(p2, p0), n);
  if (Math.abs(height) < 1) return null;
  // A circle as wide as the line, its 60° cap from 120° round to 60°, stretched to the height.
  const stretch = height / (chord * CAP_HEIGHT);
  const steps = Math.min(720, Math.max(48, Math.ceil(chord / 4)));
  const out: Pt[] = [];
  for (let i = 0; i <= steps; i++) {
    const angle = (2 * Math.PI) / 3 - (i / steps) * (Math.PI / 3);
    const x = chord / 2 + chord * Math.cos(angle);
    const y = stretch * chord * (Math.sin(angle) - Math.sqrt(3) / 2);
    out.push(add(p0, add(scale(u, x), scale(n, y))));
  }
  return { points: out, apex: add(mid(p0, p1), scale(n, height)) };
}

/**
 * An arc's handle dragged to `to`: an end moves, its bulge kept as high; its middle sets the
 * bulge, as far from the line between its ends as the pointer is (ours, provisional §11).
 */
export function dragArc(points: readonly Pt[], handle: number, to: Pt): Pt[] | null {
  const [p0, p1, p2] = points as [Pt, Pt, Pt];
  const axes = axesOf(p0, p1);
  if (!axes) return null;
  if (handle === 2) return [p0, p1, to];
  const height = dot(sub(p2, p0), axes.n);
  const a = handle === 0 ? to : p0;
  const b = handle === 1 ? to : p1;
  const next = axesOf(a, b);
  if (!next) return null;
  return [a, b, add(mid(a, b), scale(next.n, height))];
}

// ---- the curves ----

/**
 * A curve's bend point, or a double curve's two, from its two ends as placed: on the curve, off
 * the line between its ends by a share of that line's length, a quarter turn from it on screen.
 * A curve's middle 7.5% off (D4a's control point 15% off: the same curve); a double curve's a
 * third and two thirds of the way along, 10% off (D4a's curve's own points there; provisional §11).
 */
export const CURVE_BEND = 0.075;
export const DOUBLE_CURVE_BEND = 0.1;

/** A curve's or double curve's bend points from its two ends (CURVE_BEND, DOUBLE_CURVE_BEND). */
export function curveBends(start: Pt, end: Pt, count: 1 | 2): Pt[] {
  const d = sub(end, start);
  const off = (k: number): Pt => ({ x: -d.y * k, y: d.x * k });
  if (count === 1) return [add(mid(start, end), off(CURVE_BEND))];
  return [
    add(add(start, scale(d, 1 / 3)), off(DOUBLE_CURVE_BEND)),
    add(add(start, scale(d, 2 / 3)), off(DOUBLE_CURVE_BEND)),
  ];
}

/**
 * A curve's Bézier control point, from its ends and the point it bends through at its middle.
 * TradingView's curve is one quadratic curve through its bend handle at t = 0.5: fitted to the
 * user's screenshot of it (30 November 2026) within 1.09 px over 3,089 pixels; one step either
 * side (t = 0.49, 0.51) is 2.5 px off.
 */
export function curveControl(start: Pt, end: Pt, through: Pt): Pt {
  return sub(scale(through, 2), scale(add(start, end), 0.5));
}

/** A cubic Bézier piece: its start, two controls and end. */
type Cubic = [Pt, Pt, Pt, Pt];

/**
 * A double curve's three pieces through its four points, in order along it: its start, its
 * first bend, its second, its end. TradingView's double curve passes through all four of its
 * handles; each bend's controls lie a quarter of (next − previous) either side of it, an end's a
 * quarter of the way to the next bend's near control (in slopes: ¾ of next − previous at a bend,
 * half the natural end slope). Fitted to the user's screenshot of it (30 November 2026) within
 * 1.12 px over 4,736 pixels, where no single cubic Bézier comes closer than 3.73 px. From that
 * one, nearly symmetric curve: provisional (§11).
 */
export function doubleCurvePieces(
  start: Pt,
  end: Pt,
  first: Pt,
  second: Pt,
): [Cubic, Cubic, Cubic] {
  const quarter = (a: Pt, b: Pt) => scale(sub(b, a), 0.25);
  const firstIn = sub(first, quarter(start, second));
  const firstOut = add(first, quarter(start, second));
  const secondIn = sub(second, quarter(first, end));
  const secondOut = add(second, quarter(first, end));
  const startOut = add(start, quarter(start, firstIn));
  const endIn = add(end, quarter(end, secondOut));
  return [
    [start, startOut, firstIn, first],
    [first, firstOut, secondIn, second],
    [second, secondOut, endIn, end],
  ];
}

function cubicAt([p0, c0, c1, p1]: Cubic, t: number): Pt {
  const r = 1 - t;
  const a = r * r * r;
  const b = 3 * r * r * t;
  const c = 3 * r * t * t;
  const d = t * t * t;
  return {
    x: a * p0.x + b * c0.x + c * c1.x + d * p1.x,
    y: a * p0.y + b * c0.y + c * c1.y + d * p1.y,
  };
}

/** A point of a curve (start, end, the point it bends through) at `t`, 0 at its start. */
export function curveAt(points: readonly Pt[], t: number): Pt {
  const [s, e, through] = points as [Pt, Pt, Pt];
  const c = curveControl(s, e, through);
  const r = 1 - t;
  return {
    x: r * r * s.x + 2 * r * t * c.x + t * t * e.x,
    y: r * r * s.y + 2 * r * t * c.y + t * t * e.y,
  };
}

/** How far past its ends a curve runs when it extends: in a curve's steps, a double curve's end pieces' (the capture's). */
const CURVE_RUN = { curve: 4, 'double-curve': 3 } as const;

function sampled(at: (t: number) => Pt, from: number, to: number, perUnit: number): Pt[] {
  const steps = Math.max(2, Math.ceil(perUnit * (to - from)));
  const out: Pt[] = [];
  for (let i = 0; i <= steps; i++) out.push(at(from + ((to - from) * i) / steps));
  return out;
}

/**
 * A curve's or double curve's points on screen, start to end, run on past an end it extends to:
 * `from` below 0 before its start, `to` above 1 after its end (a double curve's end pieces run on).
 */
export function curvePoints(
  tool: 'curve' | 'double-curve',
  points: readonly Pt[],
  from = 0,
  to = 1,
): Pt[] {
  if (tool === 'curve') return sampled((t) => curveAt(points, t), from, to, 64);
  const [s, e, a, b] = points as [Pt, Pt, Pt, Pt];
  const [one, two, three] = doubleCurvePieces(s, e, a, b);
  return [
    ...sampled((t) => cubicAt(one, t), from, 1, 48),
    ...sampled((t) => cubicAt(two, t), 0, 1, 48).slice(1),
    ...sampled((t) => cubicAt(three, t), 0, to, 48).slice(1),
  ];
}

/**
 * A curve (its two ends and the point it bends through) or a double curve (two such points),
 * "useful for rounded tops or bottoms and parabolic trends" (TradingView's Help Center). It runs
 * on past an end it extends to ("Extend: left, right, or both"), its ends arrows where set; its
 * background, when on, between it and the line joining its ends. Its handles sit on it, at its
 * ends and the points it bends through, each moving its own, with no guide lines (the user's
 * screenshots of TradingView's, 30 November 2026).
 */
export function curveShape(
  tool: 'curve' | 'double-curve',
  points: readonly Pt[],
  style: DrawingStyle,
): ShapeParts {
  const parts = emptyParts();
  const own = curvePoints(tool, points);
  const run = CURVE_RUN[tool];
  const from = style.extendLeft ? -run : 0;
  const to = style.extendRight ? 1 + run : 1;
  const drawn = from === 0 && to === 1 ? own : curvePoints(tool, points, from, to);
  const path: ShapePath = { points: drawn, closed: false };
  parts.paths = [path];
  parts.fills = fillOf(own, style);
  // A curve's background doesn't take a click: only its line does (the capture's; §11).
  parts.fillsTakeClicks = false;
  parts.handles = points.map((point, i) => round(point, i));
  const [s, e] = points as [Pt, Pt];
  parts.arrows = [];
  const first = own[1];
  const last = own[own.length - 2];
  // An end's arrow stays at its point when the curve runs on past it, as a line's (D4c;
  // provisional §11).
  if (style.leftEnd === 'arrow' && first) parts.arrows.push([s, first]);
  if (style.rightEnd === 'arrow' && last) parts.arrows.push([e, last]);
  return parts;
}

// ---- the Path and Polyline (D4b) ----

/**
 * A Path: straight segments through its points, "a chain of segments that ends with an arrow"
 * (TradingView's blog, 18 September 2020), an arrow at an end set to one ("the arrow can mark the
 * beginning as well as the end"). A handle on each point, each moving its own; no background.
 */
export function pathShape(points: readonly Pt[], style: DrawingStyle): ShapeParts {
  const parts = emptyParts();
  parts.paths = [{ points: [...points], closed: false }];
  parts.fillsTakeClicks = false;
  parts.handles = points.map((point, i) => round(point, i));
  parts.arrows = endArrows(points, style);
  return parts;
}

/**
 * A Polyline: straight segments through its points, closed into a shape when its last point was
 * put on its first ("the shape will be completed"), its background then filled; open otherwise,
 * with no background ("the shape will remain open": TradingView's Help Center, Polyline). A
 * handle on each corner (its images, September 2025), each moving its own.
 */
export function polylineShape(
  points: readonly Pt[],
  style: DrawingStyle,
  closed: boolean,
): ShapeParts {
  const parts = emptyParts();
  const shut = closed && points.length >= 3;
  parts.paths = [{ points: [...points], closed: shut }];
  parts.fills = shut ? fillOf([...points], style) : [];
  parts.handles = points.map((point, i) => round(point, i));
  return parts;
}

/** Arrows at a line's ends set to one: each tip, and the point before it along the line. */
function endArrows(points: readonly Pt[], style: DrawingStyle): [Pt, Pt][] {
  const arrows: [Pt, Pt][] = [];
  const [first, second] = points;
  const last = points[points.length - 1];
  const beforeLast = points[points.length - 2];
  if (style.leftEnd === 'arrow' && first && second) arrows.push([first, second]);
  if (style.rightEnd === 'arrow' && last && beforeLast) arrows.push([last, beforeLast]);
  return arrows;
}

// ---- the Brush and Highlighter (D4b) ----

/**
 * How much a stroke is smoothed: TradingView's `smooth` for both, 5 (Charting Library docs,
 * BrushLineToolOverrides, HighlighterLineToolOverrides), which they don't describe. Ours is the
 * third-party capture's reading of it: each step of the pointer's path cut into pieces about 5 px
 * long (at most 5), then each point the mean of the 10 around it (provisional, §11).
 */
export const STROKE_SMOOTH = 5;

/**
 * A stroke's points smoothed as drawn (STROKE_SMOOTH): its ends where they were. Each point the
 * mean of the n before it (itself among them) and the n after it (itself again), the first and
 * last points standing in for those past the ends; worked out with running sums, so a
 * thousand-point stroke costs a few thousand steps whatever n is.
 */
export function smoothStroke(points: readonly Pt[], smooth = STROKE_SMOOTH): Pt[] {
  if (points.length < 3) return [...points];
  const n = Math.max(1, Math.round(smooth));
  const dense: Pt[] = [points[0] as Pt];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as Pt;
    const b = points[i] as Pt;
    const pieces = Math.min(5, Math.floor(length(sub(b, a)) / n));
    for (let k = 1; k < pieces; k++) dense.push(add(a, scale(sub(b, a), k / pieces)));
    dense.push(b);
  }
  const count = dense.length;
  const last = count - 1;
  // sumX[j]: the x of the points before j, added up (and y's).
  const sumX = new Float64Array(count + 1);
  const sumY = new Float64Array(count + 1);
  for (let j = 0; j < count; j++) {
    const point = dense[j] as Pt;
    sumX[j + 1] = (sumX[j] as number) + point.x;
    sumY[j + 1] = (sumY[j] as number) + point.y;
  }
  const first = dense[0] as Pt;
  const end = dense[last] as Pt;
  const out: Pt[] = new Array(count);
  for (let i = 0; i < count; i++) {
    // The n points from i − n + 1 to i, the first standing in for any before it…
    const from = Math.max(0, i - n + 1);
    const early = n - (i - from + 1);
    // …and the n from i to i + n − 1, the last standing in for any after it.
    const to = Math.min(last, i + n - 1);
    const late = n - (to - i + 1);
    const x =
      (sumX[i + 1] as number) -
      (sumX[from] as number) +
      early * first.x +
      (sumX[to + 1] as number) -
      (sumX[i] as number) +
      late * end.x;
    const y =
      (sumY[i + 1] as number) -
      (sumY[from] as number) +
      early * first.y +
      (sumY[to + 1] as number) -
      (sumY[i] as number) +
      late * end.y;
    out[i] = { x: x / (2 * n), y: y / (2 * n) };
  }
  out[0] = first;
  out[last] = end;
  return out;
}

/**
 * A Brush or Highlighter stroke: its points smoothed, drawn as one line with round joins and
 * ends, so a highlighter's color is never darker where it crosses itself (its image, 2026). A
 * brush's background, when on, fills it to the line joining its ends (its image, September 2025);
 * its ends' arrows where set. Its handles at its two ends (the capture's; TradingView's image shows
 * one, a loop's ends together), each moving it whole, as its line does (ours, provisional §11).
 */
export function strokeShape(
  tool: 'brush' | 'highlighter',
  points: readonly Pt[],
  style: DrawingStyle,
): ShapeParts {
  const parts = emptyParts();
  const line = smoothStroke(points);
  parts.paths = [{ points: line, closed: false }];
  parts.fills = tool === 'brush' ? fillOf(line, style) : [];
  parts.fillsTakeClicks = false;
  const first = points[0];
  const last = points[points.length - 1];
  parts.handles = first && last ? [round(first, 0), round(last, points.length - 1)] : [];
  parts.arrows = tool === 'brush' ? endArrows(line, style) : [];
  return parts;
}

// ---- shared ----

// ---- the arrows (D4c) ----

/** An Arrow marker drawn shorter than this is drawn this long, its tail pushed back. */
export const MARKER_MIN_LENGTH = 22;
/** An Arrow marker with its two points in one place: a dot this wide across, CSS px. */
export const MARKER_DOT = 9;

/**
 * An Arrow marker's head, along it: 18 px on one under 92 px long, else a quarter of its length,
 * from 18 to 106 px and at most 90% of it.
 */
export function markerHead(length: number): number {
  if (length < 92) return 18;
  return Math.min(Math.max(length * 0.25, 18), 106, length * 0.9);
}

/** An Arrow marker's edge: 2% of its length, rounded, from 2 to 5 px. */
export function markerEdge(length: number): number {
  return Math.min(5, Math.max(2, Math.round(length * 0.02)));
}

/**
 * An Arrow marker from its tail (its first point) to its tip (its second), as TradingView draws
 * it: a body that widens from a point at its tail, then a head whose barbs sweep back past the
 * body's end, filled in its color, with a round-joined edge of the same color round it all. Its
 * head is a quarter of its length (`markerHead`), as wide each side as 61% of that, the body as
 * wide as 30.5% of it where it meets the head, a tenth of the head behind the barbs; the edge 2%
 * of its length (`markerEdge`). Fitted to TradingView's own image of two markers (Help Center,
 * Arrow marker drawing tool, 2026; each about 280 px long): every edge pixel lies within 0.7 px
 * of this outline, 0.26 px RMS, once its 5 px edge is counted. The construction, and what it does
 * under 92 px, under 22 px (drawn 22 px long) and with its points in one place (a 9 px dot),
 * are the third-party capture's (lightweight-charts-drawing 0.11.1, MIT); only the 280 px case is
 * measured (provisional, §11). Handles at its tail and its tip.
 */
export function arrowMarkerShape(points: readonly Pt[]): ShapeParts {
  const parts = emptyParts();
  const [given, tip] = points as [Pt, Pt];
  parts.handles = [round(given, 0), round(tip, 1)];
  const raw = length(sub(tip, given));
  if (raw < 1) {
    const steps = 24;
    const dot: Pt[] = [];
    for (let i = 0; i < steps; i++) {
      const t = (i / steps) * Math.PI * 2;
      dot.push({ x: tip.x + MARKER_DOT * Math.cos(t), y: tip.y + MARKER_DOT * Math.sin(t) });
    }
    parts.bodies = [{ points: dot, edge: 0 }];
    return parts;
  }
  const len = Math.max(raw, MARKER_MIN_LENGTH);
  const u = scale(sub(tip, given), 1 / raw);
  const n = { x: -u.y, y: u.x };
  const tail = sub(tip, scale(u, len));
  const head = markerHead(len);
  const back = len >= 35 ? head * 0.1 : 0;
  // Its half outline from the tail to the tip, along it and across it, then back on the other side.
  const half: [number, number][] = [
    [0, 0],
    [len - head + back, (1.22 * head) / 4],
    [len - head, (1.22 * head) / 2],
    [len, 0],
  ];
  const at = ([x, y]: [number, number], side: 1 | -1): Pt =>
    add(tail, add(scale(u, x), scale(n, y * side)));
  const outline = [
    ...half.map((p) => at(p, 1)),
    ...half
      .slice(1, -1)
      .reverse()
      .map((p) => at(p, -1)),
  ];
  parts.bodies = [{ points: outline, edge: markerEdge(len) }];
  return parts;
}

/**
 * An Arrow mark's sizes, CSS px: its head 12 px long and 19.2 wide, its shaft 10 by 10, 22 px in
 * all. Measured on TradingView's 2x image of two up marks and a down mark (Help Center, Drawing
 * tools available, June 2025), by the area each row covers: the shaft 10.0 wide, the head 12.0
 * long and, by its area, 19.2 wide (the third-party capture: 19.5, 12 and 10 by 10); "The size of
 * the arrows is fixed" (TradingView's Help Center, Arrow marks).
 */
export const ARROW_MARK = { headLength: 12, headWidth: 19.2, shaftLength: 10, shaftWidth: 10 };

/**
 * An Arrow mark pointing at its point, up from under it or down from over it: its tip on the
 * point, its one handle there (TradingView's images of a selected one, September 2025).
 */
export function arrowMarkShape(up: boolean, tip: Pt): ShapeParts {
  const parts = emptyParts();
  const k = up ? 1 : -1;
  const { headLength, headWidth, shaftLength, shaftWidth } = ARROW_MARK;
  const hw = headWidth / 2;
  const sw = shaftWidth / 2;
  const base = tip.y + k * headLength;
  const end = base + k * shaftLength;
  const outline: Pt[] = [
    tip,
    { x: tip.x + hw, y: base },
    { x: tip.x + sw, y: base },
    { x: tip.x + sw, y: end },
    { x: tip.x - sw, y: end },
    { x: tip.x - sw, y: base },
    { x: tip.x - hw, y: base },
  ];
  parts.bodies = [{ points: outline, edge: 0 }];
  parts.handles = [round(tip, 0)];
  return parts;
}

/** A shape whose points don't make one yet (two in one place): the line between its first two. */
function lineOnly(points: readonly Pt[]): ShapeParts {
  const parts = emptyParts();
  const [p0, p1] = points as [Pt, Pt];
  parts.paths = [{ points: [p0, p1], closed: false }];
  parts.fillsTakeClicks = false;
  parts.handles = points.map((point, i) => round(point, i));
  return parts;
}

/** A shape on its pane: its parts from its points on screen (a polyline's `closed`, D4b). */
export function shapeParts(
  tool: ShapeKind,
  points: readonly Pt[],
  style: DrawingStyle,
  size: Size,
  closed = false,
): ShapeParts {
  switch (tool) {
    case 'arrow-marker':
      return arrowMarkerShape(points);
    case 'arrow-mark-up':
    case 'arrow-mark-down':
      return arrowMarkShape(tool === 'arrow-mark-up', points[0] as Pt);
    case 'rectangle':
      return rectangleShape(points[0] as Pt, points[1] as Pt, style, size);
    case 'rotated-rectangle':
      return rotatedRectangleShape(points, style);
    case 'circle':
      return circleShape(points, style);
    case 'ellipse':
      return ellipseShape(points, style);
    case 'triangle':
      return triangleShape(points, style);
    case 'arc':
      return arcShape(points, style);
    case 'curve':
    case 'double-curve':
      return curveShape(tool, points, style);
    case 'path':
      return pathShape(points, style);
    case 'polyline':
      return polylineShape(points, style, closed);
    case 'brush':
    case 'highlighter':
      return strokeShape(tool, points, style);
  }
}

/**
 * A shape's handle dragged to `to`, by its tool's rule: its points as they are then; undefined
 * for a handle that moves only its own point (a triangle's, a curve's, a path's, a polyline's),
 * null when it can't be worked out (its points in one place). A stroke's ends aren't dragged on
 * their own: they move it whole, as its line does (DrawingEngine).
 */
export function dragShapeHandle(
  tool: ShapeKind,
  points: readonly Pt[],
  handle: number,
  to: Pt,
): Pt[] | null | undefined {
  switch (tool) {
    case 'rectangle':
      return dragRectangle(points, handle, to);
    case 'rotated-rectangle':
      return dragRotatedRectangle(points, handle, to);
    case 'circle':
      return dragCircle(points, handle, to);
    case 'ellipse':
      return dragEllipse(points, handle, to);
    case 'arc':
      return dragArc(points, handle, to);
    default:
      return undefined;
  }
}
