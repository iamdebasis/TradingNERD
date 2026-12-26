import { type DrawingStyle, GANN_ARCS, GANN_FANS, type GannSquareTool } from '@tradingnerd/core';
import {
  type Arc,
  arcRuns,
  areaWithin,
  bandLoops,
  type Curve,
  type CurvePiece,
  partsWithin,
} from './ellipses';
import { cutRect, lineSegment, opacityOf, type Pt, type Rect, rectOf, type Size } from './geometry';
import { fontOf } from './paint';
import type { FillArea, LookArc, LookLine, PaintStep, PartHandle, ShapeParts } from './parts';
import { MINUS } from './ranges';
import { type Measure, plainField, type TextField } from './textBox';

/**
 * TradingView's Gann square and Gann square fixed on a pane (docs/SPEC.md §6.24, D7e): a box of
 * five units a side with a line both ways at each unit, lines from its first corner through so
 * many units of time by so many of price (the fans), and arcs round that corner through the same
 * (the arcs), with the bands between those.
 *
 * - The Gann square's two points are its opposite corners, so its units are a fifth of its width
 *   and a fifth of its height, and its arcs ellipses.
 * - The fixed one's unit is as long on screen as its two points are apart, both ways: always
 *   square, its arcs round, opening from point 1 to the side point 2 is on.
 *
 * Its units are even on screen, none moved to a whole bar (its image, measured: SPEC §4.49).
 * Reverse counts all of it from the opposite corner ("reflects it diagonally": its Help Center's
 * page; no picture shows one: provisional §11).
 *
 * Painted in its images' own order: every level's two lines, the fans, then the arcs from its list,
 * each one's band (from the arc before it, in its own color) and its line over it.
 */

/** A square's side, in units. */
const UNITS = 5;
/** Under this, CSS px, a side has no width: its lines alone. */
const FLAT = 1e-6;
/**
 * Where the Gann square's three texts go from the corner each is outside of, CSS px, at a third of
 * their size more (measured on its image at 12 px: the digits 15 px beside the corner, 13.4 over it
 * or 16.2 under it).
 */
const TEXT = { beside: 10, over: 7.5, under: 10.5 };

/** What the Gann square's Ranges and ratio say, from its points' own prices and bars. */
export interface GannMetrics {
  /** Point 2's price less point 1's, as its pane writes prices. */
  range: string;
  bars: number;
  /** The price range a bar, or null with both points on one bar. */
  ratio: number | null;
}

/** The price range a bar, always above 0: the dialog's Price/bar ratio too. */
export function gannRatio(prices: readonly number[], bars: readonly number[]): number | null {
  const [price1, price2] = prices;
  const [bar1, bar2] = bars;
  if (price1 === undefined || price2 === undefined) return null;
  if (bar1 === undefined || bar2 === undefined || bar1 === bar2) return null;
  return Math.abs(price2 - price1) / Math.abs(bar2 - bar1);
}

/**
 * A ratio as the square's label and its dialog write it: 7 decimals ("1.0757901", its Help
 * Center's image), more only for a coin so small that 7 would leave under 3 digits of it (ours:
 * docs/SPEC.md §11).
 */
export function gannRatioText(ratio: number): string {
  return ratio.toFixed(
    ratio > 0 ? Math.min(Math.max(7, 2 - Math.floor(Math.log10(ratio))), 20) : 7,
  );
}

/** The corner opposite a fixed square's first point: five times its two points' distance away. */
export function fixedCorner(p1: Pt, p2: Pt): Pt {
  const side = UNITS * Math.hypot(p2.x - p1.x, p2.y - p1.y);
  // Right and up from point 1 where point 2 is straight above it or level with it (ours: §11).
  return {
    x: p1.x + (p2.x < p1.x ? -side : side),
    y: p1.y + (p2.y > p1.y ? side : -side),
  };
}

const cornersOf = (box: Rect): Pt[] => [
  { x: box.left, y: box.top },
  { x: box.right, y: box.top },
  { x: box.right, y: box.bottom },
  { x: box.left, y: box.bottom },
];

/** The square as drawn, from its points in CSS px. */
export function gannSquare(
  tool: GannSquareTool,
  points: readonly Pt[],
  metrics: GannMetrics | null,
  style: DrawingStyle,
  size: Size,
  family: string,
  measure: Measure,
): ShapeParts | null {
  const [p1, p2] = points;
  if (!p1 || !p2) return null;
  const end = tool === 'gann-square' ? p2 : fixedCorner(p1, p2);
  const from = style.fib.reverse ? end : p1;
  const to = style.fib.reverse ? p1 : end;
  const unit = { x: (to.x - from.x) / UNITS, y: (to.y - from.y) / UNITS };
  const at = (time: number, price: number): Pt => ({
    x: from.x + unit.x * time,
    y: from.y + unit.y * price,
  });

  const looks: LookLine[] = [];
  const fills: FillArea[] = [];
  const arcs: LookArc[] = [];
  const steps: PaintStep[] = [];
  const stroke = (a: Pt, b: Pt, look: Omit<LookLine, 'a' | 'b' | 'lineStyle'>) => {
    const ends = lineSegment(a, b, false, false, size);
    if (!ends) return;
    const line: LookLine = { a: ends[0], b: ends[1], lineStyle: 'solid', ...look };
    looks.push(line);
    steps.push({ line });
  };
  for (const [index, { visible, coeff, color, width }] of style.levels.entries()) {
    if (!visible) continue;
    const look = { color, width, coeff, level: index };
    stroke(at(0, coeff), at(UNITS, coeff), look);
    stroke(at(coeff, 0), at(coeff, UNITS), look);
  }
  for (const [index, [time, price]] of GANN_FANS.entries()) {
    const line = style.gann.fans[index];
    if (!line?.visible) continue;
    // On to the square's edge, the way it goes first.
    const reach = UNITS / Math.max(time, price);
    const { color, width } = line;
    const look = { color, width, coeff: price / time, level: index, list: 'fans' as const };
    stroke(at(0, 0), at(time * reach, price * reach), look);
  }

  const box = rectOf(p1, end);
  const inPane = cutRect(box, size);
  const opacity = opacityOf(style.fill.color);
  const round = Math.min(Math.abs(unit.x), Math.abs(unit.y)) > FLAT;
  let before = 0;
  for (const [index, [time, price]] of GANN_ARCS.entries()) {
    const line = style.gann.arcs[index];
    if (!line?.visible || !round) continue;
    const { color, width } = line;
    const reach = Math.hypot(time, price);
    const one = { centre: from, rx: Math.abs(unit.x), ry: Math.abs(unit.y) };
    const loops = style.fill.on && inPane ? bandLoops(one, reach, before, inPane) : [];
    if (loops.length > 0) steps.push({ band: { loops, color, opacity } });
    before = reach;
    // A quarter of it, on the square's side of the corner, as far as the square goes.
    const start = (unit.x > 0 ? (unit.y > 0 ? 0 : 3) : unit.y > 0 ? 1 : 2) * (Math.PI / 2);
    const quarter: Arc = {
      centre: from,
      rx: one.rx * reach,
      ry: one.ry * reach,
      from: start,
      to: start + Math.PI / 2,
    };
    const [part] = partsWithin(quarter, cornersOf(box));
    if (!part) continue;
    const arc = { ...quarter, from: part[0], to: part[1] };
    const look = { color, width, lineStyle: 'solid' as const };
    arcs.push({ ...arc, ...look, coeff: reach, level: index, list: 'arcs' });
    const runs = arcRuns(arc, size);
    if (runs.length > 0) steps.push({ curve: { runs, ...look } });
  }
  if (style.fill.on && before > 0) {
    // What a click on the bands takes: the last arc's area in the square.
    const ellipse = { centre: from, rx: Math.abs(unit.x) * before, ry: Math.abs(unit.y) * before };
    const area = inPane ? areaWithin(ellipse, inPane) : null;
    if (area) fills.push({ points: outlineOf(area), color: style.fill.color, opacity });
  }

  const labels: TextField[] = [];
  const { on, size: fontSize, bold, italic } = style.gann.metrics;
  if (metrics && on) {
    // They take the color of the square's own sides (two published charts recolored whole have
    // them in the one color; which level's isn't seen: provisional §11).
    const color = style.levels[style.levels.length - 1]?.color ?? style.color;
    const font = fontOf(fontSize, family, bold, italic);
    const more = fontSize / 3;
    const write = (text: string, corner: Pt) => {
      const wide = measure(text, font);
      const left =
        corner.x === box.left && box.left !== box.right
          ? corner.x - TEXT.beside - more - wide
          : corner.x + TEXT.beside + more;
      const top =
        corner.y === box.top && box.top !== box.bottom
          ? corner.y - TEXT.over - more - fontSize
          : corner.y + TEXT.under + more;
      const field = plainField(text, { left, top, width: wide }, font, fontSize, color);
      labels.push(field);
      steps.push({ text: field });
    };
    const { range, bars, ratio } = metrics;
    write(range, { x: p1.x, y: p2.y });
    if (ratio !== null) write(gannRatioText(ratio), p2);
    write(`${bars < 0 ? MINUS : ''}${Math.abs(bars)}`, { x: p2.x, y: p1.y });
  }
  const handles: PartHandle[] = [p1, p2].map((place, point) => ({
    ...place,
    point,
    square: false,
  }));
  return {
    lines: [],
    looks,
    fills,
    fillsTakeClicks: true,
    handles,
    frame: null,
    arcs,
    steps,
    labels,
  };
}

/** A closed curve's points, for whether a click is inside it: within a tenth of a px of it. */
function outlineOf(area: Curve): Pt[] {
  const out: Pt[] = [area.from];
  let start = area.from;
  for (const piece of area.pieces) {
    out.push(...bendPoints(start, piece));
    start = piece.to;
  }
  return out;
}

const BEND_STEPS = 16;

function bendPoints(start: Pt, { to, by }: CurvePiece): Pt[] {
  if (!by) return [to];
  const [c, d] = by;
  return Array.from({ length: BEND_STEPS }, (_, i) => {
    const t = (i + 1) / BEND_STEPS;
    const s = 1 - t;
    const mix = (key: 'x' | 'y') =>
      s ** 3 * start[key] + 3 * s * s * t * c[key] + 3 * s * t * t * d[key] + t ** 3 * to[key];
    return { x: mix('x'), y: mix('y') };
  });
}
