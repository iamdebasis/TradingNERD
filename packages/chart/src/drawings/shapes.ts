import type { DrawingStyle, ShapeTool } from '@tradingnerd/core';
import type { Pt, Size } from './geometry';
import type { FillArea, PartHandle, ShapeParts, ShapePath, TextFrame } from './parts';

/**
 * TradingView's geometric shapes with a set number of points (docs/SPEC.md §5.27, D4a), worked
 * out in CSS px from the pane's top left, as TradingView draws them from its anchors on screen:
 * a rectangle, a rotated rectangle, a circle, an ellipse, a triangle, an arc, a curve and a
 * double curve. Pure, so each construction is tested on its own; `DrawingEngine` turns their
 * points into pixels and back.
 *
 * Sources: TradingView's Help Center article for each shape (how it's drawn, its settings) and
 * its images of 2024 to 2026 (the handles, the fills, the shapes themselves); where those don't
 * show a construction, the third-party capture (lightweight-charts-drawing 0.11.1, MIT, which
 * says it follows TradingView 3.4.1), checked on TradingView's images where it could be: its arc
 * fits TradingView's own (Help Center 43000516989, image 1) within 0.47 px. Provisional where
 * marked (§11).
 */

/** Beyond the pane's edges an extended edge runs this far, so its end never shows (as lines'). */
export const SHAPE_EDGE = 4;

/**
 * A curve's first bend, from its two clicks: its bend point off the middle of the line between
 * them by 15% of that line's length, a quarter turn from it on screen (the capture's "curve
 * controls"; provisional, §11). A double curve's two, a third and two thirds of the way along.
 */
export const CURVE_BEND = 0.15;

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

/** A curve's or double curve's bend points from its two ends: its first bend (CURVE_BEND). */
export function curveBends(start: Pt, end: Pt, count: 1 | 2): Pt[] {
  const d = sub(end, start);
  const off = { x: -d.y * CURVE_BEND, y: d.x * CURVE_BEND };
  if (count === 1) return [add(mid(start, end), off)];
  return [add(add(start, scale(d, 1 / 3)), off), add(add(start, scale(d, 2 / 3)), off)];
}

/** How far past its ends a curve runs when it extends, in its own steps (the capture's). */
const CURVE_RUN = { curve: 4, 'double-curve': 3 } as const;

/** A point of a curve (start, end, bend) or a double curve (start, end, bend, bend) at `t`. */
export function curveAt(points: readonly Pt[], t: number): Pt {
  const [s, e, c1, c2] = points as [Pt, Pt, Pt, Pt | undefined];
  const r = 1 - t;
  if (!c2) {
    return {
      x: r * r * s.x + 2 * r * t * c1.x + t * t * e.x,
      y: r * r * s.y + 2 * r * t * c1.y + t * t * e.y,
    };
  }
  return {
    x: r * r * r * s.x + 3 * r * r * t * c1.x + 3 * r * t * t * c2.x + t * t * t * e.x,
    y: r * r * r * s.y + 3 * r * r * t * c1.y + 3 * r * t * t * c2.y + t * t * t * e.y,
  };
}

function curveRun(points: readonly Pt[], from: number, to: number): Pt[] {
  const steps = Math.max(2, Math.ceil(64 * (to - from)));
  const out: Pt[] = [];
  for (let i = 0; i <= steps; i++) out.push(curveAt(points, from + ((to - from) * i) / steps));
  return out;
}

/**
 * A curve (its two ends and a bend point between: a quadratic Bézier) or a double curve (two
 * bend points: a cubic one), "useful for rounded tops or bottoms and parabolic trends"
 * (TradingView's Help Center). It runs on past an end it extends to ("Extend: left, right, or
 * both"), its ends arrows where set; its background, when on, between it and the line joining its
 * ends. Handles at its ends and its bend points, each moving its own; while it's selected, thin
 * lines from its ends to its bend points (the capture's, provisional §11).
 */
export function curveShape(
  tool: 'curve' | 'double-curve',
  points: readonly Pt[],
  style: DrawingStyle,
): ShapeParts {
  const parts = emptyParts();
  const own = curveRun(points, 0, 1);
  const run = CURVE_RUN[tool];
  const from = style.extendLeft ? -run : 0;
  const to = style.extendRight ? 1 + run : 1;
  const drawn = from === 0 && to === 1 ? own : curveRun(points, from, to);
  const path: ShapePath = { points: drawn, closed: false };
  parts.paths = [path];
  parts.fills = fillOf(own, style);
  // A curve's background doesn't take a click: only its line does (the capture's; §11).
  parts.fillsTakeClicks = false;
  parts.handles = points.map((point, i) => round(point, i));
  const [s, e, c1, c2] = points as [Pt, Pt, Pt, Pt | undefined];
  parts.guides = [
    [s, c1],
    [e, c2 ?? c1],
  ];
  parts.arrows = [];
  const first = own[1];
  const last = own[own.length - 2];
  if (style.leftEnd === 'arrow' && !style.extendLeft && first) parts.arrows.push([s, first]);
  if (style.rightEnd === 'arrow' && !style.extendRight && last) parts.arrows.push([e, last]);
  return parts;
}

// ---- shared ----

/** A shape whose points don't make one yet (two in one place): the line between its first two. */
function lineOnly(points: readonly Pt[]): ShapeParts {
  const parts = emptyParts();
  const [p0, p1] = points as [Pt, Pt];
  parts.paths = [{ points: [p0, p1], closed: false }];
  parts.fillsTakeClicks = false;
  parts.handles = points.map((point, i) => round(point, i));
  return parts;
}

/** A shape on its pane: its parts from its points on screen. */
export function shapeParts(
  tool: ShapeTool,
  points: readonly Pt[],
  style: DrawingStyle,
  size: Size,
): ShapeParts {
  switch (tool) {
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
  }
}

/**
 * A shape's handle dragged to `to`, by its tool's rule: its points as they are then; undefined
 * for a handle that moves only its own point (a triangle's, a curve's), null when it can't be
 * worked out (its points in one place).
 */
export function dragShapeHandle(
  tool: ShapeTool,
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
