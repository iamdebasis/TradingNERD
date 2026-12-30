import type { DrawingLevel, DrawingStyle, FibRoundTool } from '@tradingnerd/core';
import {
  type Arc,
  arcRuns,
  bandLoops,
  FULL_TURN,
  lineRuns,
  onRightOf,
  paneCorners,
  pointAt,
} from './ellipses';
import { coeffText, LABEL_OFFSET } from './fibs';
import { lineSegment, opacityOf, type Pt, type Size } from './geometry';
import { fontOf } from './paint';
import type { LookArc, PaintStep, PartHandle, ShapeParts } from './parts';
import { type Measure, plainField, type TextField } from './textBox';

/**
 * TradingView's round Fibonacci tools on a pane (docs/SPEC.md §6.24, D7d), their points in CSS
 * px: the Fib circles, speed resistance arcs, wedge and spiral. Their sizes come from the pixels
 * between their points, so they stretch as either scale does, as its Help Center's images show
 * them (measured: SPEC §4.48).
 *
 * Painted in those images' own order:
 * - Circles and arcs, from the inside out: each level's band, its ring over it, its label. So the
 *   next band tints a ring's outer half. The dashed trend line is over all of it.
 * - The wedge: its two sides, the bands over them, then each arc with its label.
 */

/** The labels' size, CSS px: their dialogs have none to choose. */
export const ROUND_LABEL_SIZE = 12;
/**
 * A label's end is this far left of its point, and its line this far under the middle of it, CSS
 * px (measured on fourteen labels of the three tools' images).
 */
const LABEL_LEFT = LABEL_OFFSET + ROUND_LABEL_SIZE / 3;
const LABEL_DOWN = 1;

/** The spiral's radius each quarter turn, in fifths of the way between its points. */
const SPIRAL_QUARTERS = [0, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89];
/** How the radius grows through a quarter (its image: measured within half a px all the way). */
const SPIRAL_GROWTH = 1.15;
const SPIRAL_STEPS = 50;

/** What the four share: how it's drawn, and where. */
interface Pane {
  style: DrawingStyle;
  size: Size;
  family: string;
  measure: Measure;
}

export function fibRound(
  tool: FibRoundTool,
  points: readonly Pt[],
  style: DrawingStyle,
  size: Size,
  barWidth: number,
  family: string,
  measure: Measure,
): ShapeParts | null {
  const pane: Pane = { style, size, family, measure };
  if (tool === 'fib-circles') return fibCircles(points, pane);
  if (tool === 'fib-speed-resistance-arcs') return fibArcs(points, pane);
  if (tool === 'fib-wedge') return fibWedge(points, pane, barWidth);
  return fibSpiral(points, pane);
}

/** Its parts, with nothing drawn yet. */
function partsOf(points: readonly Pt[]) {
  const handles: PartHandle[] = points.map((at, point) => ({ ...at, point, square: false }));
  const lines: [Pt, Pt][] = [];
  const arcs: LookArc[] = [];
  const labels: TextField[] = [];
  const steps: PaintStep[] = [];
  const base = { looks: [], fills: [], fillsTakeClicks: false, frame: null };
  return { ...base, lines, handles, arcs, labels, steps } satisfies ShapeParts;
}

type Parts = ReturnType<typeof partsOf>;

/** A line from one point to another, or on past it, in the drawing's own look. */
function mainLine(parts: Parts, a: Pt, b: Pt, on: boolean, { style, size }: Pane): void {
  const line = lineSegment(a, b, false, on, size);
  if (!line) return;
  const { color, width, lineStyle } = style;
  parts.lines.push(line);
  parts.steps.push({ line: { a: line[0], b: line[1], color, width, lineStyle } });
}

/** A shown level, how far out it is, and how far the shown one before it was. */
interface Ring {
  level: DrawingLevel;
  index: number;
  reach: number;
  before: number;
}

/**
 * The levels that show, in the dialog's order, each band from the one before it: the first one's
 * all of its circle, as its images show 0.236's. A level at 0 has no circle to draw, and one
 * below 0 is as far out as above it (ours: provisional, §11).
 */
function ringsOf(levels: readonly DrawingLevel[]): Ring[] {
  let before = 0;
  return levels.flatMap((level, index) => {
    if (!level.visible) return [];
    const reach = Math.abs(level.coeff);
    const ring = { level, index, reach, before };
    before = reach;
    return reach === 0 ? [] : [ring];
  });
}

/** What a level's band is filled in: the part of `area` between two sizes of one ellipse. */
function band(
  parts: Parts,
  ring: Ring,
  ellipse: Omit<Arc, 'from' | 'to'>,
  area: readonly Pt[],
  { style }: Pane,
): void {
  if (!style.fill.on) return;
  const loops = bandLoops(ellipse, ring.reach, ring.before, area);
  if (loops.length === 0) return;
  const { color } = ring.level;
  parts.steps.push({ band: { loops, color, opacity: opacityOf(style.fill.color) } });
}

/** A level's curve in its own look, and its label beside the point of it at `labelAt`. */
function curve(
  parts: Parts,
  ring: Ring,
  whole: Arc,
  labelAt: number,
  { style, size, family, measure }: Pane,
): void {
  const { level, index, reach } = ring;
  const { color, width, lineStyle, coeff } = level;
  const arc: LookArc = {
    ...{ centre: whole.centre, rx: whole.rx * reach, ry: whole.ry * reach },
    ...{ from: whole.from, to: whole.to },
    ...{ color, width, lineStyle, coeff, level: index },
  };
  parts.arcs.push(arc);
  const runs = arcRuns(arc, size);
  if (runs.length > 0) parts.steps.push({ curve: { runs, color, width, lineStyle } });
  if (!style.fib.showLevels) return;
  const text = coeffText(coeff, style.fib.percents);
  const font = fontOf(ROUND_LABEL_SIZE, family);
  const at = pointAt(arc, labelAt);
  const long = measure(text, font);
  const place = {
    left: at.x - LABEL_LEFT - long,
    top: at.y - ROUND_LABEL_SIZE / 2 + LABEL_DOWN,
    width: long,
  };
  const field = plainField(text, place, font, ROUND_LABEL_SIZE, color);
  parts.labels.push(field);
  parts.steps.push({ text: field });
}

/**
 * The Fib circles: ellipses round the middle of its two points, level 1's as wide and as high as
 * the two are apart (so it's in the box they make, touching its four sides, not through them), a
 * level's that many times as big; each label at its circle's foot. Round only where the points
 * are as far apart along the bars as up and down, as Shift puts them.
 */
export function fibCircles(points: readonly Pt[], pane: Pane): ShapeParts | null {
  const [p1, p2] = points;
  if (!p1 || !p2) return null;
  const parts = partsOf(points);
  const centre = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
  const whole: Arc = {
    centre,
    rx: Math.abs(p2.x - p1.x) / 2,
    ry: Math.abs(p2.y - p1.y) / 2,
    from: 0,
    to: FULL_TURN,
  };
  const area = paneCorners(pane.size);
  for (const ring of ringsOf(pane.style.levels)) {
    band(parts, ring, whole, area, pane);
    curve(parts, ring, whole, Math.PI / 2, pane);
  }
  if (pane.style.lineVisible) mainLine(parts, p1, p2, false, pane);
  return parts;
}

/**
 * The Fib speed resistance arcs: half circles round point 1, level 1's through point 2, on point
 * 2's side of it: over point 1 where point 2 is higher, under it where it's lower. Full circles
 * adds the other half. A label is at the middle of its half, its top or its foot. With both
 * points at one price they're over it (ours: provisional, §11).
 */
export function fibArcs(points: readonly Pt[], pane: Pane): ShapeParts | null {
  const [p1, p2] = points;
  if (!p1 || !p2) return null;
  const parts = partsOf(points);
  const down = p2.y > p1.y;
  const r = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  const from = down ? 0 : Math.PI;
  const { fullCircles } = pane.style.fib;
  const whole: Arc = {
    centre: p1,
    rx: r,
    ry: r,
    from,
    to: from + (fullCircles ? FULL_TURN : Math.PI),
  };
  // Walked to the right, the line through point 1 has what's under it on its right.
  const beside = { x: p1.x + 1, y: p1.y };
  const corners = paneCorners(pane.size);
  const area = fullCircles
    ? corners
    : down
      ? onRightOf(corners, p1, beside)
      : onRightOf(corners, beside, p1);
  for (const ring of ringsOf(pane.style.levels)) {
    band(parts, ring, whole, area, pane);
    curve(parts, ring, whole, from + Math.PI / 2, pane);
  }
  if (pane.style.lineVisible) mainLine(parts, p1, p2, false, pane);
  return parts;
}

/** Where a wedge's third point goes for the pointer: on its arc, as far out as its second point. */
export function wedgeEnd(p1: Pt, p2: Pt, towards: Pt): Pt {
  const r = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  const away = Math.hypot(towards.x - p1.x, towards.y - p1.y);
  if (away === 0) return p2;
  return {
    x: p1.x + ((towards.x - p1.x) * r) / away,
    y: p1.y + ((towards.y - p1.y) * r) / away,
  };
}

/** Two sides from one point and the arc between them: a Fib wedge's (D7d), a Sector's (D9b). */
export interface WedgeSides {
  /** The third point where its side ends. */
  p3: Pt;
  /** The arc between the sides' ends, round the first point. */
  arc: Arc;
  /** The part of the pane between the two sides: its corners, clockwise on screen. */
  area: Pt[];
}

/**
 * The sides from `p1` to `p2` and, as long, towards `stored`: always the narrower side of the two,
 * at most half a turn (ours: no picture shows a wider one, provisional §11).
 *
 * The third point is stored on a whole bar, so up to half a bar off that arc, and TradingView's
 * side runs to it as it's stored (its image of a Fib wedge: 1 px past the arc). Once a scale has
 * moved it further off, as the two points' distances stretch each their own way, the side ends on
 * the arc (ours).
 */
export function wedgeSides(p1: Pt, p2: Pt, stored: Pt, size: Size, barWidth: number): WedgeSides {
  const r = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  const onArc = wedgeEnd(p1, p2, stored);
  const off = Math.abs(Math.hypot(stored.x - p1.x, stored.y - p1.y) - r);
  const p3 = off <= barWidth / 2 + 1 ? stored : onArc;
  const first = Math.atan2(p2.y - p1.y, p2.x - p1.x);
  let turn = Math.atan2(onArc.y - p1.y, onArc.x - p1.x) - first;
  if (turn > Math.PI) turn -= FULL_TURN;
  else if (turn < -Math.PI) turn += FULL_TURN;
  const from = turn < 0 ? first + turn : first;
  const arc: Arc = { centre: p1, rx: r, ry: r, from, to: from + Math.abs(turn) };
  const [start, end] = turn < 0 ? [onArc, p2] : [p2, onArc];
  return { p3, arc, area: onRightOf(onRightOf(paneCorners(size), p1, start), end, p1) };
}

/**
 * The Fib wedge: a side from point 1 to point 2 and one as long towards point 3 (`wedgeSides`), and
 * between them an arc round point 1 for each level, level 1's at the sides' ends; each label at its
 * arc's middle.
 *
 * Until its third point is down it's the line between the two, as the Pitchfan is.
 */
export function fibWedge(points: readonly Pt[], pane: Pane, barWidth: number): ShapeParts | null {
  const [p1, p2, stored] = points;
  if (!p1 || !p2) return null;
  if (!stored) {
    const parts = partsOf(points);
    mainLine(parts, p1, p2, false, pane);
    return parts;
  }
  const { p3, arc: whole, area } = wedgeSides(p1, p2, stored, pane.size, barWidth);
  const parts = partsOf([p1, p2, p3]);
  if (pane.style.lineVisible) {
    mainLine(parts, p1, p2, false, pane);
    mainLine(parts, p1, p3, false, pane);
  }
  const rings = ringsOf(pane.style.levels);
  for (const ring of rings) band(parts, ring, whole, area, pane);
  for (const ring of rings) curve(parts, ring, whole, (whole.from + whole.to) / 2, pane);
  return parts;
}

/**
 * The Fib spiral: from point 1, its first quarter starting towards point 2, each quarter turn
 * further out by the Fibonacci numbers in fifths of the way between the two; clockwise on screen,
 * or the other way with Counterclockwise. With it a ray from point 1 through point 2. It has no
 * levels, and ends a fiftieth short of ten quarters, as its image's does.
 */
export function fibSpiral(points: readonly Pt[], pane: Pane): ShapeParts | null {
  const [p1, p2] = points;
  if (!p1 || !p2) return null;
  const parts = partsOf(points);
  const { color, width, lineStyle } = pane.style;
  const line = spiralLine(p1, p2, pane.style.fib.counterclockwise);
  const runs = lineRuns(line, pane.size);
  mainLine(parts, p1, p2, true, pane);
  if (runs.length > 0) parts.steps.push({ curve: { runs, color, width, lineStyle } });
  return { ...parts, paths: [{ points: line, closed: false }] };
}

/** The spiral's own points, 50 a quarter. */
export function spiralLine(p1: Pt, p2: Pt, counterclockwise: boolean): Pt[] {
  const unit = Math.hypot(p2.x - p1.x, p2.y - p1.y) / 5;
  const first = Math.atan2(p2.y - p1.y, p2.x - p1.x);
  const way = counterclockwise ? -1 : 1;
  const line: Pt[] = [];
  const quarters = SPIRAL_QUARTERS.length - 1;
  for (let step = 0; step < quarters * SPIRAL_STEPS; step++) {
    const quarter = Math.floor(step / SPIRAL_STEPS);
    const through = (step % SPIRAL_STEPS) / SPIRAL_STEPS;
    const from = SPIRAL_QUARTERS[quarter] as number;
    const to = SPIRAL_QUARTERS[quarter + 1] as number;
    const r = unit * (from + (to - from) * through ** SPIRAL_GROWTH);
    const angle = first + (way * step * Math.PI) / (2 * SPIRAL_STEPS);
    line.push({ x: p1.x + r * Math.cos(angle), y: p1.y + r * Math.sin(angle) });
  }
  return line;
}
