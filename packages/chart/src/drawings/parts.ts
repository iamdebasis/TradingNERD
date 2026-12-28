import type { DrawingLineStyle } from '@tradingnerd/core';
import type { Arc, Curve, Run } from './ellipses';
import type { Pt } from './geometry';
import type { TextField } from './textBox';

/**
 * A channel, pitchfork or regression trend as it shows on a pane, in CSS px from the pane's top
 * left (docs/SPEC.md §6.24): its main lines, drawn in the drawing's own look; the lines with a
 * look of their own (levels, a regression's Up and Down); its filled areas; its handles; and the
 * two lines its text runs along. Built by the pure functions of `channels.ts`, `pitchforks.ts`
 * and `regression.ts`, so each construction is tested on its own.
 */

/**
 * Which of its style's lists a level's line is from: its levels; a fan's or a Gann box's time
 * levels (D7c, D7e); a Gann square's fans or arcs (D7e).
 */
export type LevelList = 'levels' | 'timeLevels' | 'fans' | 'arcs';

/** A line with its own look. */
export interface LookLine {
  a: Pt;
  b: Pt;
  color: string;
  width: number;
  lineStyle: DrawingLineStyle;
  /** The level it draws, if it's a level's. */
  coeff?: number;
  /** Which of the style's levels it is: a Fib tool's, whose texts cut their own line (D7a). */
  level?: number;
  /** The list it's one of, `levels` if none is named (D7c, D7e). */
  list?: LevelList;
}

/** A level's circle, or an arc of one, with its own look (D7d's round Fib tools, D7e's squares). */
export interface LookArc extends Arc {
  color: string;
  width: number;
  lineStyle: DrawingLineStyle;
  /** The level it draws, and which of the style's levels that is. */
  coeff: number;
  level: number;
  /** The list it's one of, `levels` if none is named (D7e). */
  list?: LevelList;
}

/** A filled area: its corners in order, its color and that color's opacity on top of its own. */
export interface FillArea {
  points: Pt[];
  color: string;
  opacity: number;
}

/** A handle: where it is, which handle of the drawing it is, and its shape. */
export interface PartHandle extends Pt {
  point: number;
  /** A rounded square (one that moves only part of the drawing), else a circle. */
  square: boolean;
}

/** Where a channel's text goes: along its upper line, its lower one, or between them. */
export interface TextFrame {
  upper: [Pt, Pt];
  lower: [Pt, Pt];
}

/** A short text the drawing writes beside itself (a regression trend's Pearson's R). */
export interface PartLabel {
  /** Its top middle. */
  at: Pt;
  text: string;
  color: string;
  size: number;
}

/**
 * A line of many points drawn as one, in the drawing's own look, so its dashes run on round its
 * corners and curves: a shape's border, a circle, an arc, a curve (D4a).
 */
export interface ShapePath {
  points: Pt[];
  /** Back to its first point (a shape's outline), else open (an arc, a curve). */
  closed: boolean;
  /** Its edges run along the pixels (a rectangle's): drawn on whole device pixels, as sharp. */
  square?: boolean;
}

/**
 * A solid part of a drawing, filled in its color with a round-joined edge of the same color: an
 * Arrow marker's body, an Arrow mark (D4c). A click inside it is on the drawing, as one on its
 * lines is, not on a background that only takes what nothing else does.
 */
export interface ShapeBody {
  points: Pt[];
  /** Its edge's width, CSS px, or 0 for none. */
  edge: number;
}

/** The parts of a curve that show on the pane, in one look (D7d). */
export interface CurveStep {
  runs: Run[];
  color: string;
  width: number;
  lineStyle: DrawingLineStyle;
}

/** What's filled between two edges, the inner one's inside left out (a ring's band, D7d). */
export interface BandStep {
  loops: Curve[];
  color: string;
  opacity: number;
}

/**
 * A chart pattern's dotted line (D8a): its dots as long as it's wide and twice that apart, where
 * they'd be were the whole line drawn, `start` CSS px along it, so they stay put on it as the
 * chart is dragged.
 */
export interface DotsStep {
  line: LookLine;
  start: number;
}

/**
 * A solid line of many points, its corners round, in one look: a chart pattern's zigzag (D8a), an
 * Elliott wave's line (D8b).
 */
export interface PathStep extends ShapePath {
  color: string;
  width: number;
}

/** A line of text in a filled box with round corners, the field's `box` (a chart pattern, D8a). */
export interface LabelStep {
  field: TextField;
  /** The box's color. */
  color: string;
}

/**
 * An Elliott wave's number or letter (D8b): one line of text round its middle, with a circle round
 * it where its degree has one (the field's `box`, the square the circle fills), in one color.
 */
export interface MarkStep {
  field: TextField;
  /** Its start's "0": painted, and taken by a click, only while its handles show. */
  start: boolean;
}

/**
 * One step of a drawing painted in an order of its own: a line, a filled area or a text (D7c), a
 * curve or the band between two (D7d). In TradingView's fans a band lies over the line before it
 * and under its own, so no one order of all the bands and all the lines gives their look; its
 * circles' and arcs' bands and rings lie as those do. A chart pattern's dotted lines, zigzag and
 * labels are steps too (D8a), and an Elliott wave's line and labels (D8b).
 */
export type PaintStep =
  | { line: LookLine }
  | { fill: FillArea }
  | { text: TextField }
  | { curve: CurveStep }
  | { band: BandStep }
  | { dots: DotsStep }
  | { path: PathStep }
  | { label: LabelStep }
  | { mark: MarkStep };

export interface ShapeParts {
  lines: [Pt, Pt][];
  looks: LookLine[];
  fills: FillArea[];
  /** A click inside the fills takes the drawing (a channel's background), else only its lines. */
  fillsTakeClicks: boolean;
  handles: PartHandle[];
  frame: TextFrame | null;
  label?: PartLabel | null;
  /** Lines of many points in the drawing's look (D4a's and D4b's shapes). */
  paths?: ShapePath[];
  /** Its ends' arrows: each tip, and the point it points away from (a curve's, a path's). */
  arrows?: [Pt, Pt][];
  /** Its solid parts (D4c's arrows). */
  bodies?: ShapeBody[];
  /** Its levels' circles and arcs (D7d's, a Gann square's: D7e). */
  arcs?: LookArc[];
  /** What to paint, in its order, in place of the lines and fills above (D7c's fans, D7d, D7e). */
  steps?: PaintStep[];
  /** The texts among its steps, where a click takes the drawing (D7c's fan's to D8b's waves'). */
  labels?: TextField[];
  /** An Elliott wave's "0", where a click takes it only while its handles show (D8b). */
  startLabel?: TextField | null;
}

/** The upper and lower of two lines on screen, by where they are halfway across the first. */
export function frameOf(first: [Pt, Pt], second: [Pt, Pt]): TextFrame {
  const x = (first[0].x + first[1].x) / 2;
  const yAt = ([a, b]: [Pt, Pt]) =>
    b.x === a.x ? (a.y + b.y) / 2 : a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
  return yAt(first) <= yAt(second)
    ? { upper: first, lower: second }
    : { upper: second, lower: first };
}
