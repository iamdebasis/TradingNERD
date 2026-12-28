import type { CycleTool, DrawingLineStyle, DrawingStyle } from '@tradingnerd/core';
import {
  type Arc,
  arcRuns,
  areaWithin,
  type Curve,
  type CurvePiece,
  distanceToArc,
  FULL_TURN,
  paneCorners,
  type Run,
} from './ellipses';
import {
  cutArea,
  distanceToSegment,
  type Pt,
  type Rect,
  type Size,
  segmentTouchesRect,
} from './geometry';

/**
 * TradingView's three cycles on a pane (docs/SPEC.md §4.56, §6.34, D8c), in CSS px: Cyclic lines,
 * vertical lines as far apart as its two points, from the first through the second and on; Time
 * cycles, a row of half circles as wide as its points are apart, both ways; the Sine line, whose
 * points are a low and the next high, or a high and the next low, both ways. None has an end, so
 * each is worked out for the pane alone, whatever its points' distance from it. Built as
 * TradingView's own images have them, measured (§4.56). Pure, so each rule is tested on its own;
 * `cyclePaint.ts` paints them.
 */

/** A cycle's lines' look. */
export interface CycleLook {
  color: string;
  width: number;
  lineStyle: DrawingLineStyle;
}

export interface CyclicLines {
  tool: 'cyclic-lines';
  /** The lines that show on the pane, left to right. */
  xs: number[];
  /** The line that joins its two points; null while there's one, or both are one spot. */
  join: [Pt, Pt] | null;
  height: number;
  look: CycleLook;
}

export interface TimeCycles {
  tool: 'time-cycles';
  /** Where the first half circle that shows starts, how wide each is, and how many show. */
  left: number;
  width: number;
  count: number;
  /** The line the half circles stand on, which isn't drawn. */
  base: number;
  /** Their background, or null when it's off. */
  fill: string | null;
  size: Size;
  look: CycleLook;
}

export interface SineLine {
  tool: 'sine-line';
  /** The wave is `middle` + `reach` · cos(π · (x − `from`) / `half`). */
  from: number;
  half: number;
  middle: number;
  reach: number;
  /** Its parts that show on the pane, or none where its lines run into each other: `band`. */
  runs: Run[];
  /** The box a wave fills whose lines are nowhere further apart than they're wide. */
  band: Rect | null;
  look: CycleLook;
}

export type CycleParts = CyclicLines | TimeCycles | SineLine;

/** Past the pane's edges a cycle still runs this far, so nothing of it is cut where it shows. */
const MARGIN = 20;

/**
 * A cycle through its points, each already on its bar's middle: one while it's being placed, which
 * Cyclic lines alone draws, a line. Null where nothing is drawn: Time cycles or a Sine line whose
 * two points are on one bar, as wide as nothing.
 */
export function cycleParts(
  tool: CycleTool,
  points: readonly Pt[],
  style: DrawingStyle,
  size: Size,
): CycleParts | null {
  const [a, b = a] = points;
  if (!a || !b) return null;
  const look: CycleLook = {
    color: style.color,
    width: style.width,
    lineStyle: style.lineStyle,
  };
  if (tool === 'cyclic-lines') return cyclicLines(a, b, size, look);
  if (a.x === b.x) return null;
  if (tool === 'sine-line') return sineLine(a, b, size, look);
  return timeCycles(a, b, size, look, style.fill.on ? style.fill.color : null);
}

/** The whole steps from `first` that are on the pane, each at `first` + n · `step`: from n, to n. */
function stepsOn(first: number, step: number, size: Size): [number, number] {
  const edges = [(-MARGIN - first) / step, (size.width + MARGIN - first) / step];
  return [Math.min(...edges), Math.max(...edges)];
}

/** A line at the first point, one at the second, and on that way alone, never back (measured). */
function cyclicLines(a: Pt, b: Pt, size: Size, look: CycleLook): CyclicLines {
  const step = b.x - a.x;
  const xs: number[] = [];
  if (step === 0) {
    if (a.x >= -MARGIN && a.x <= size.width + MARGIN) xs.push(a.x);
  } else {
    const [from, to] = stepsOn(a.x, step, size);
    for (let n = Math.max(0, Math.ceil(from)); n <= to; n++) xs.push(a.x + step * n);
    if (step < 0) xs.reverse();
  }
  const join: [Pt, Pt] | null = step === 0 && a.y === b.y ? null : [a, b];
  return { tool: 'cyclic-lines', xs, join, height: size.height, look };
}

/**
 * Half circles from one point to the other and on, both ways: true circles on screen, whatever the
 * price scale, each half as high as it's wide (measured). Both points are at one price, the first's.
 */
function timeCycles(a: Pt, b: Pt, size: Size, look: CycleLook, fill: string | null): TimeCycles {
  const width = Math.abs(b.x - a.x);
  const [from, to] = stepsOn(a.x, width, size);
  const first = Math.floor(from);
  return {
    tool: 'time-cycles',
    left: a.x + width * first,
    width,
    count: Math.ceil(to) - first,
    base: a.y,
    fill,
    size,
    look,
  };
}

/** The half circle at a place in the row, on a base line of its own: its left end to its right. */
function halfCircle(parts: TimeCycles, index: number, base = parts.base): Arc {
  const r = parts.width / 2;
  const centre = { x: parts.left + parts.width * index + r, y: base };
  return { centre, rx: r, ry: r, from: Math.PI, to: FULL_TURN };
}

/**
 * What's painted of each half circle that shows, left to right: its line's parts on the pane, and
 * the area under it. On a base line of the painter's, which puts it on a whole device pixel.
 */
export function* halfCircles(
  parts: TimeCycles,
  base: number,
): Generator<{ line: Run[]; area: Curve | null }> {
  const { size } = parts;
  const above = cutArea(paneCorners(size, MARGIN), (p) => base - p.y);
  for (let i = 0; i < parts.count; i++) {
    const arc = halfCircle(parts, i, base);
    const area = parts.fill && above.length >= 3 ? areaWithin(arc, above) : null;
    yield { line: arcRuns(arc, size), area };
  }
}

/** A drawn sine is this near the real one, CSS px: less than anyone sees. */
const SINE_ERROR = 0.05;
/** A piece of it is no narrower than this, CSS px, where a wave has four at least. */
const PIECE_WIDTH = 0.5;
const LEAST_PIECES = 4;
/**
 * More half waves than this on the pane are painted this many at a time: a canvas takes one line of
 * thousands of steep waves 20 times as long as the same in parts (1.7 s to 0.09, measured in
 * Chromium, 28 December 2026).
 */
const MANY_WAVES = 400;
const WAVES_AT_ONCE = 16;

/**
 * A sine through a high and the low next to it, whichever comes first, and on both ways: a sine on
 * screen, on a logarithmic scale too (measured). TradingView draws it as some 30 straight pieces to
 * a half wave; here it's Bézier curves with the wave's own slope at both ends, within `SINE_ERROR`
 * of it, so it's smooth at any size.
 */
function sineLine(a: Pt, b: Pt, size: Size, look: CycleLook): SineLine {
  const half = Math.abs(b.x - a.x);
  const middle = (a.y + b.y) / 2;
  const reach = (a.y - b.y) / 2;
  const wave = { tool: 'sine-line', from: a.x, half, middle, reach, look } as const;
  // Its lines pass 2 · half apart at most, near a crest: no wider than the line itself, no gap.
  if (2 * half <= look.width) {
    const high = Math.abs(reach) + look.width / 2;
    const band = { left: 0, right: size.width, top: middle - high, bottom: middle + high };
    return { ...wave, runs: [], band };
  }
  return { ...wave, runs: sineRuns(wave, size), band: null };
}

function sineRuns(
  { from, half, middle, reach }: Pick<SineLine, 'from' | 'half' | 'middle' | 'reach'>,
  size: Size,
): Run[] {
  const high = Math.abs(reach);
  // A cubic with both ends' slopes is within reach · turn⁴ / 384 of the wave.
  const turn = (384 * SINE_ERROR) / Math.max(high, SINE_ERROR);
  const exact = Math.ceil(Math.PI / Math.min(turn ** 0.25, Math.PI / LEAST_PIECES));
  // Nor longer than the pane is wide, so the canvas' numbers stay small.
  const count = Math.max(
    Math.min(exact, Math.max(LEAST_PIECES, Math.floor(half / PIECE_WIDTH))),
    Math.ceil(half / Math.max(1, size.width)),
  );
  const step = Math.PI / count;
  const width = half / count;
  const lengths = waveLengths(half, high, count);
  const whole = lengths[count] as number;
  const at = (n: number): Pt => ({ x: from + width * n, y: middle + reach * Math.cos(step * n) });
  // A piece's own slope, as far down as it would go in a third of its width.
  const fall = (n: number) => (-reach * Math.sin(step * n) * step) / 3;
  const first = Math.floor((-MARGIN - from) / width);
  const last = Math.ceil((size.width + MARGIN - from) / width);
  const most = (last - first) / count > MANY_WAVES ? WAVES_AT_ONCE * count : Infinity;
  const runs: Run[] = [];
  let run: Run | null = null;
  let a = at(first);
  for (let n = first; n < last; n++) {
    const b = at(n + 1);
    // It only climbs or only falls between them.
    const shows = Math.max(a.y, b.y) >= -MARGIN && Math.min(a.y, b.y) <= size.height + MARGIN;
    if (!shows) run = null;
    else {
      if (!run || run.pieces.length >= most) {
        const waves = Math.floor(n / count);
        const before = waves * whole + (lengths[n - waves * count] as number);
        run = { from: a, pieces: [], closed: false, before };
        runs.push(run);
      }
      const piece: CurvePiece = {
        to: b,
        by: [
          { x: a.x + width / 3, y: a.y + fall(n) },
          { x: b.x - width / 3, y: b.y - fall(n + 1) },
        ],
      };
      run.pieces.push(piece);
    }
    a = b;
  }
  return runs;
}

/**
 * How long a half wave is from its start to each of its pieces' ends (Simpson's rule): with it a
 * dash stays where it is on the wave as the chart is dragged, whichever part of it shows.
 */
function waveLengths(half: number, high: number, count: number): number[] {
  const step = Math.PI / count;
  const speed = (t: number) => Math.hypot(half / Math.PI, high * Math.sin(t));
  const parts = 2 * Math.max(1, Math.ceil(32 / count));
  const lengths = [0];
  let sum = 0;
  for (let n = 0; n < count; n++) {
    const small = step / parts;
    let piece = speed(step * n) + speed(step * (n + 1));
    for (let i = 1; i < parts; i++) piece += speed(step * n + small * i) * (i % 2 === 1 ? 4 : 2);
    sum += (piece * small) / 3;
    lengths.push(sum);
  }
  return lengths;
}

/** How near a spot on the pane is to a cycle's lines, CSS px: not to a Time cycles' background. */
export function distanceToCycle(parts: CycleParts, p: Pt): number {
  if (parts.tool === 'cyclic-lines') {
    const { xs, join } = parts;
    let nearest = join ? distanceToSegment(p, join[0], join[1]) : Number.POSITIVE_INFINITY;
    for (const x of xs) nearest = Math.min(nearest, Math.abs(p.x - x));
    return nearest;
  }
  if (parts.tool === 'time-cycles') {
    // Its nearest half circle is the one it's over or under, or one beside that.
    const over = Math.floor((p.x - parts.left) / parts.width);
    const near = [over - 1, over, over + 1];
    return Math.min(...near.map((i) => distanceToArc(p, halfCircle(parts, i))));
  }
  // A wave's nearest spot is half a wave off at most: past that, the same height comes again nearer.
  let nearest = Number.POSITIVE_INFINITY;
  eachChord(parts, p.x - parts.half, p.x + parts.half, (a, b) => {
    nearest = Math.min(nearest, distanceToSegment(p, a, b));
  });
  return nearest;
}

/** Whether any of a cycle's lines passes through a box on the pane (selecting several with ⌘). */
export function cycleTouches(parts: CycleParts, box: Rect): boolean {
  if (parts.tool === 'cyclic-lines') {
    const { xs, join } = parts;
    return (
      xs.some((x) => x >= box.left && x <= box.right) ||
      (join !== null && segmentTouchesRect(join[0], join[1], box))
    );
  }
  if (parts.tool === 'time-cycles') {
    const { left, width, base } = parts;
    if (box.top > base || box.bottom < base - width / 2) return false;
    // Two whole half circles across it: it has their every height.
    const first = Math.floor((box.left - left) / width);
    const last = Math.min(Math.floor((box.right - left) / width), first + 2);
    for (let i = first; i <= last; i++) {
      if (arcTouches(halfCircle(parts, i), box)) return true;
    }
    return false;
  }
  const { half, middle, reach } = parts;
  const high = Math.abs(reach);
  if (box.top > middle + high || box.bottom < middle - high) return false;
  if (box.right - box.left >= 2 * half) return true;
  let touches = false;
  eachChord(parts, box.left, box.right, (a, b) => {
    touches ||= segmentTouchesRect(a, b, box);
  });
  return touches;
}

/** Whether a half circle, its flat side down, passes through a box. */
function arcTouches({ centre, rx }: Arc, box: Rect): boolean {
  // The box's part over the base line, from the circle's centre: up is positive.
  const low = Math.max(0, centre.y - box.bottom);
  const high = centre.y - box.top;
  if (high < 0) return false;
  const left = box.left - centre.x;
  const right = box.right - centre.x;
  const nearest = Math.hypot(left > 0 ? left : right < 0 ? right : 0, low);
  const farthest = Math.hypot(Math.max(Math.abs(left), Math.abs(right)), high);
  return nearest <= rx && farthest >= rx;
}

/** A wave between two places across, as short straight lines within 0.1 px of it. */
function eachChord(
  { from, half, middle, reach }: SineLine,
  left: number,
  right: number,
  visit: (a: Pt, b: Pt) => void,
): void {
  const start = ((left - from) / half) * Math.PI;
  const end = ((right - from) / half) * Math.PI;
  // A chord is within reach · turn² / 8 of the wave. 5,000 at most, for a wave zoomed far taller
  // than the pane.
  const turn = Math.sqrt(0.8 / Math.max(Math.abs(reach), 0.8));
  const count = Math.min(5000, Math.max(1, Math.ceil((end - start) / turn)));
  const at = (t: number): Pt => ({
    x: from + (t / Math.PI) * half,
    y: middle + reach * Math.cos(t),
  });
  let a = at(start);
  for (let i = 1; i <= count; i++) {
    const b = at(start + ((end - start) * i) / count);
    visit(a, b);
    a = b;
  }
}
