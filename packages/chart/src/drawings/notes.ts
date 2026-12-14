import type { DrawingStyle, NoteTool } from '@tradingnerd/core';
import {
  distanceToSegment,
  insidePolygon,
  insideRect,
  LINE_HIT,
  type Pt,
  type Rect,
  type Size,
  segmentTouchesRect,
} from './geometry';
import { fontOf } from './paint';
import type { PartHandle } from './parts';
import {
  ADD_TEXT,
  isBlank,
  lineTextField,
  type Measure,
  SIDE_OF,
  type TextField,
  widest,
  wrapLines,
} from './textBox';

/**
 * TradingView's notes (docs/SPEC.md §5.27, D5b): the Annotation group's Note, Price note, Pin,
 * Callout, Comment, Price label and Flag mark, worked out in CSS px from the pane's top left, as
 * TradingView draws them round their points on screen. Pure, so each construction is tested on
 * its own; `DrawingEngine` places their points and `DrawingLayer` paints what comes out.
 *
 * Sources: TradingView's Help Center article for each tool and its images (2024 to 2026: the
 * Note's, the Price note's, the Pin's, the Comment's, the Callout's, the Price label's and the
 * Flag mark's), measured at their own pixel ratios (1.25, 2 and 2.5 device px a CSS px); its blog,
 * "New note tool added" (3 October 2024); and where those don't show a rule, the third-party
 * capture (lightweight-charts-drawing 0.11.2, MIT), read for comparison only, whose numbers match
 * TradingView's images within 1 CSS px for the Note, the Comment, the Callout, the Price label and
 * the Pin's tooltip. Provisional where marked (§11).
 */

/** One step along an outline: a straight piece to a point, or an arc, a straight piece to its start first. */
export type OutlineStep = Pt | Arc;

/**
 * A piece of a circle: its centre and radius, and the angles it runs between, radians (y down,
 * so a larger angle is further clockwise on screen): clockwise from `from` to `to`, or
 * anticlockwise when `back`.
 */
export interface Arc {
  cx: number;
  cy: number;
  r: number;
  from: number;
  to: number;
  back: boolean;
}

/** A closed edge: its steps in order, the last joined back to the first. */
export type Outline = readonly OutlineStep[];

/** A note's solid part: a box, a balloon, a label, a marker, a flag and its pole. */
export interface NoteBody {
  outline: Outline;
  /** Holes through it (the Pin's head): the chart shows through them. */
  holes: Outline[];
  /** Its color, or null for none. */
  fill: string | null;
  /** Its edge, a line centred on its outline, or null for none. */
  border: { color: string; width: number } | null;
  /** A soft shadow under it (a Note's box, a Pin's text). */
  shadow: boolean;
  /**
   * Its box (a Flag's pole), which the painting puts on whole device pixels, the note's other
   * parts with it, so its edges are as sharp as the chart's lines; null for none (a Pin's marker).
   */
  frame: Rect | null;
}

/** A dot at a point, in a color, ringed `ring` px wide in the chart's background (0 for none). */
export interface NoteDot {
  at: Pt;
  radius: number;
  ring: number;
  color: string;
}

/**
 * A Note's and a Price note's line from their point to their box, 1 px in the drawing's color,
 * with a dot at the point.
 */
export interface NoteLeader {
  from: Pt;
  to: Pt;
  color: string;
  dot: NoteDot;
}

/** What a note shows on its pane. */
export interface NoteParts {
  /**
   * The line and dot drawn under the bars, as TradingView's images of a Note and a Price note show
   * them (a candle over the dot and line: its Note image of 2024, its Price note images of 2026,
   * its blog's of 2024), unless the whole drawing is under them. Null for the others.
   */
  leader: NoteLeader | null;
  /** Its solid parts, painted in order, over the bars. */
  bodies: NoteBody[];
  /** A Price label's dot at its point, over its tail (its image of 2025: its ring cuts a wick). */
  dot: NoteDot | null;
  /**
   * Its text: a Note's, a Callout's or a Comment's in its box, typed on the chart there; a Price
   * note's along its line, as a trend line's.
   */
  field: TextField | null;
  /** The price it writes: a Price note's label's, a Price label's. */
  price: TextField | null;
  /** A Pin's text, in a box over it with a caret, shown while it's hovered or selected. */
  tip: { body: NoteBody; field: TextField } | null;
  handles: PartHandle[];
}

/** What a note is laid out from. */
export interface NoteInput {
  /** Its points on the pane, CSS px: a Pin's where it's anchored, when it is. */
  points: readonly Pt[];
  style: DrawingStyle;
  /** The pane's size: a Pin's text stays on it. */
  size: Size;
  family: string;
  measure: Measure;
  /** Its first point's price as the pane's scale writes it: a Price note's and a Price label's text. */
  price: string;
  /**
   * Its text is typed on the chart now: only an empty one shows "Add text", and its blank lines
   * stay as typed, as the field over it shows them (D5a's rule).
   */
  exact: boolean;
}

/**
 * A Note's box: its text padded 8 px across and 6 down, its corners 4 px round (TradingView's image
 * of a Note, 2024, at 2.5 device px: 92 × 26 for "Hello there!" at 14 px; the capture's model).
 * Its border, when it's on, 1 px on its edge (the capture's; TradingView's default has none,
 * provisional §11). Its width a whole number of px, as the Callout's and the Price label's, so its
 * edges stay sharp (ours).
 */
export const NOTE_BOX = { padX: 8, padY: 6, radius: 4, border: 1 } as const;

/**
 * The dot at a Note's or Price note's point, and a Price label's: 2 px round, a Price note's and a
 * Price label's ringed 1 px in the chart's background, which cuts the line or tail it's on
 * (TradingView's images: a Price note's line stops 3 px from its dot's centre, 2026; a Price
 * label's dot 2 px with a 1 to 1.5 px halo over a wick, 2025). A Note's has no ring: its line
 * runs into its dot (its image of 2024).
 */
export const NOTE_DOT = { radius: 2, ring: 1 } as const;

/**
 * A Price note's label: its price padded 8 px across and 6 down, as wide as an even number of px
 * (TradingView's text box), corners 4 px round, a 2 px border on its edge: 70 × 26 outside for an
 * 8-character price at 12 px, corners 5 px round (its image of 2026 at 2 device px, measured on
 * its 8 corners; the capture's padding with a 1 px border comes out 1 px smaller each way;
 * provisional §11).
 */
export const PRICE_NOTE_LABEL = { padX: 8, padY: 6, radius: 4, border: 2 } as const;

/**
 * The Pin's marker, 24 × 30 standing on its point: a head 12 px round, its centre 18 px over the
 * point, its sides straight from the point to where they meet the head, a hole 5 px round in its
 * middle (TradingView's image of a Pin, 2026, at 2 device px: the head's centre 17.75 to 18 px up).
 */
export const PIN = { radius: 12, centre: 18, hole: 5, height: 30 } as const;

/**
 * The Pin's text: in a box 236 px wide (the pane's width at most), padded 12 px, its lines broken
 * to fit, 5 px apart; its bottom 13 px over the marker, a caret 12 × 10 under it pointing at the
 * pin; under the pin instead, the caret on top, when it would come within 10 px of the pane's top;
 * kept 10 px in from the pane's sides, with no caret when the pin is within 24 px of one; corners
 * 4 px round (TradingView's image of a Pin's text, 2026: 236 × 38 for one line at 14 px, its
 * bottom 43.5 px over the point; the capture's rules for the rest).
 */
export const PIN_TIP = {
  width: 236,
  pad: 12,
  spacing: 5,
  gap: 13,
  margin: 10,
  edge: 24,
  radius: 4,
  caretWidth: 12,
  caretHeight: 10,
  border: 1,
} as const;

/**
 * The Callout's box: centred on its second point, its text padded 10 px, its corners 8 px round;
 * its pointer's base 16 px wide on the side facing its first point, centred on the box, where the
 * side is long enough, else the whole side; from a corner, the pointer takes the corner's place
 * (TradingView's image of a Callout, 2025, at 1.25 device px: the base centred on the box's middle,
 * ±8.4 px; its GIF of November 2024; the capture's construction).
 */
export const CALLOUT = { pad: 10, radius: 8, base: 8 } as const;

/**
 * The Comment's balloon: its bottom left corner at its point, its text padded 12 px across and its
 * size ÷ 1.3 down, as wide as an even number of px; its corners as round as half its height (half
 * its width if that's less) but the one at the point, 2 px; a 2 px border (TradingView's images of
 * a Comment, 2024 and 2025: 56 × 42 outside for "Text" at 16 px, 82 × 42 for "Maybe?"; the
 * capture's model).
 */
export const COMMENT = { padX: 12, padY: 1 / 1.3, corner: 2, border: 2 } as const;

/**
 * The Price label: its price, bold, padded 10 px across and 5 down, its corners 3 px round, a 2 px
 * border; its bottom left corner 9 px right of its point and 15 px over it, a tail from its bottom
 * edge 5 to 12 px in down to the point (TradingView's image of a Price label, 2025, at 2.5 device
 * px: 73 × 26 outside for "144.89" at 14 px, 8 px right of the point and 14 over it; the capture's
 * model).
 */
export const PRICE_LABEL = {
  padX: 10,
  padY: 5,
  radius: 3,
  border: 2,
  right: 9,
  up: 15,
  tailFrom: 5,
  tailTo: 12,
} as const;

/**
 * The Flag mark: a pennant 16.8 × 10 px with a notch 2.8 px deep in its right side, and 1 px to its
 * left a grey pole 1 px wide, 19.2 px from the pennant's top down to the point (TradingView's image
 * of a Flag mark, January 2025, at 2.5 device px). Its size never changes.
 */
export const FLAG = {
  width: 16.8,
  height: 10,
  notch: 2.8,
  gap: 1,
  pole: 19.2,
  poleWidth: 1,
  poleColor: '#808080',
} as const;

/**
 * A soft shadow under a Note's box and a Pin's text: black at 40%, blurred 4 px, 2 px down (the
 * capture's; TradingView's image of a Pin's text, 2026, light theme: about 1 px down, 2.5 px of
 * blur, 20% at its darkest, which these give under a box; provisional §11).
 */
export const NOTE_SHADOW = { color: 'rgba(0, 0, 0, 0.4)', blur: 4, y: 2 } as const;

const TURN = 2 * Math.PI;

/** A note's parts with nothing in them yet. */
function emptyParts(): NoteParts {
  return {
    leader: null,
    bodies: [],
    dot: null,
    field: null,
    price: null,
    tip: null,
    handles: [],
  };
}

const ring = (point: Pt, n: number): PartHandle => ({
  x: point.x,
  y: point.y,
  point: n,
  square: false,
});

/** A number made even, up by one when it's odd (TradingView's text boxes' widths). */
const even = (value: number) => (value % 2 === 0 ? value : value + 1);

export function isArc(step: OutlineStep): step is Arc {
  return 'r' in step;
}

function arc(cx: number, cy: number, r: number, from: number, to: number, back = false): Arc {
  return { cx, cy, r, from, to, back };
}

/** A circle, all the way round. */
export function circleOutline(centre: Pt, r: number): Outline {
  return [arc(centre.x, centre.y, r, 0, TURN)];
}

/**
 * A box with round corners, each as round as its own radius (top left, top right, bottom right,
 * bottom left), no rounder than half the box's width or height.
 */
export function roundedRect(
  rect: Rect,
  radii: number | readonly [number, number, number, number],
): Outline {
  const { left, top, right, bottom } = rect;
  const most = Math.max(0, Math.min(right - left, bottom - top) / 2);
  const [tl, tr, br, bl] = (typeof radii === 'number' ? [radii, radii, radii, radii] : radii).map(
    (r) => Math.min(Math.max(0, r), most),
  ) as [number, number, number, number];
  return [
    arc(left + tl, top + tl, tl, Math.PI, 1.5 * Math.PI),
    arc(right - tr, top + tr, tr, -0.5 * Math.PI, 0),
    arc(right - br, bottom - br, br, 0, 0.5 * Math.PI),
    arc(left + bl, bottom - bl, bl, 0.5 * Math.PI, Math.PI),
  ];
}

/**
 * The angle an arc turns through, radians: positive clockwise (y down), negative anticlockwise,
 * as a canvas draws it (a whole turn or more stays one).
 */
export function sweepOf(step: Arc): number {
  const turn = step.to - step.from;
  if (!step.back) return turn >= TURN ? TURN : ((turn % TURN) + TURN) % TURN;
  return -turn >= TURN ? -TURN : -(((-turn % TURN) + TURN) % TURN);
}

/**
 * An outline as straight pieces, its arcs in pieces short enough to stay within 0.1 px of them: for
 * the pointer's hits and the tests.
 */
export function outlinePoints(outline: Outline): Pt[] {
  const out: Pt[] = [];
  for (const step of outline) {
    if (!isArc(step)) {
      out.push({ x: step.x, y: step.y });
      continue;
    }
    const { cx, cy, r, from } = step;
    if (r <= 0) {
      out.push({ x: cx, y: cy });
      continue;
    }
    const sweep = sweepOf(step);
    // A piece's middle is r (1 - cos(θ / 2)) ≈ r θ² / 8 off the arc: θ = √(0.8 / r) keeps it 0.1 px.
    const most = Math.min(Math.PI / 8, Math.sqrt(0.8 / r));
    const pieces = Math.max(1, Math.ceil(Math.abs(sweep) / most));
    for (let i = 0; i <= pieces; i++) {
      const angle = from + (sweep * i) / pieces;
      out.push({ x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) });
    }
  }
  return out;
}

/** Where a box goes from the point it's put at: over it, right of it, under it or left of it. */
export type BoxSide = 'above' | 'right' | 'below' | 'left';

/**
 * Which way a Note's or a Price note's box goes from its second point, by the way its line runs
 * from the first, in whole degrees (y down): over it from -135° to -45°, right of it between -45°
 * and 45°, under it from 45° to 135°, else left of it (TradingView's images of four Notes and of a
 * Price note fit it, 2024 to 2026; the capture's rule). Two points in one place: right of it.
 */
export function boxSide(from: Pt, to: Pt): BoxSide {
  const angle = Math.round((Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI);
  if (angle >= -135 && angle <= -45) return 'above';
  if (angle > -45 && angle < 45) return 'right';
  if (angle >= 45 && angle <= 135) return 'below';
  return 'left';
}

/**
 * A box `width` × `height` at a point on its side: centred over it or under it, or starting or
 * ending at it, halfway down.
 */
export function boxAt(at: Pt, side: BoxSide, width: number, height: number): Rect {
  const left = side === 'right' ? at.x : side === 'left' ? at.x - width : at.x - width / 2;
  const top = side === 'above' ? at.y - height : side === 'below' ? at.y : at.y - height / 2;
  return { left, top, right: left + width, bottom: top + height };
}

/**
 * A text's lines in a note: its own, or with none an "Add text" (`placeholder`), drawn faint; while
 * it's typed in (`exact`), only an empty one's, its blank lines kept as typed.
 */
export function linesOf(value: string, exact: boolean): { lines: string[]; placeholder: boolean } {
  const placeholder = exact ? value === '' : isBlank(value);
  return { lines: (placeholder ? ADD_TEXT : value).split('\n'), placeholder };
}

/** A text's look: its CSS font, its size and color, and its lines' height (its size, whole). */
interface Look {
  font: string;
  size: number;
  color: string;
  lineHeight: number;
}

function lookOf(
  look: { size: number; color: string; bold: boolean; italic: boolean },
  family: string,
): Look {
  return {
    font: fontOf(look.size, family, look.bold, look.italic),
    size: look.size,
    color: look.color,
    lineHeight: Math.ceil(look.size),
  };
}

/** A box's text field: its lines from `left`, `top`, level, in the box given (the field typed in goes over it). */
function boxedField(
  look: Look,
  lines: string[],
  left: number,
  top: number,
  width: number,
  box: Rect | null,
  placeholder: boolean,
  wrapWidth: number | null = null,
  lineHeight = look.lineHeight,
): TextField {
  return {
    left,
    top,
    width,
    height: lines.length * lineHeight,
    lines,
    lineHeight,
    font: look.font,
    size: look.size,
    color: look.color,
    wrapWidth,
    breakWords: true,
    align: 'left',
    placeholder,
    box,
    gap: null,
    angle: 0,
    pivot: { x: left, y: top },
  };
}

/** A box's color when it's on, else none. */
const shown = (part: { on: boolean; color: string }) => (part.on ? part.color : null);

/**
 * A note as it shows on its pane, from its points there (a Note's, a Price note's and a Callout's
 * two; the others' one). Null without the points it needs.
 */
export function noteParts(tool: NoteTool, input: NoteInput): NoteParts | null {
  const [a, b] = input.points;
  if (!a) return null;
  switch (tool) {
    case 'note':
      return b ? noteShape(a, b, input) : null;
    case 'price-note':
      return b ? priceNoteShape(a, b, input) : null;
    case 'pin':
      return pinShape(a, input);
    case 'callout':
      return b ? calloutShape(a, b, input) : null;
    case 'comment':
      return commentShape(a, input);
    case 'price-label':
      return priceLabelShape(a, input);
    default:
      return flagShape(a, input.style);
  }
}

/**
 * The Note (TradingView's website tool of 2024): a line from its first point to its second, a dot
 * at the first; its text in a box at the second, on the side its line runs to (`boxSide`), its
 * lines one under the other (ours: its images show one line; provisional §11). Its box's
 * background and border, each when it's on, with a soft shadow under them; a handle at each point.
 */
function noteShape(a: Pt, b: Pt, input: NoteInput): NoteParts {
  const { style, family, measure, exact } = input;
  const { text } = style;
  const look = lookOf(text, family);
  const { lines, placeholder } = linesOf(text.value, exact);
  const width = widest(lines, look.font, measure);
  const rect = boxAt(
    b,
    boxSide(a, b),
    Math.round(width + 2 * NOTE_BOX.padX),
    lines.length * look.lineHeight + 2 * NOTE_BOX.padY,
  );
  const fill = shown(text.background);
  const border = text.border.on ? { color: text.border.color, width: NOTE_BOX.border } : null;
  return {
    ...emptyParts(),
    leader: {
      from: a,
      to: b,
      color: style.color,
      dot: { at: a, radius: NOTE_DOT.radius, ring: 0, color: style.color },
    },
    bodies: [
      {
        outline: roundedRect(rect, NOTE_BOX.radius),
        holes: [],
        fill,
        border,
        shadow: fill !== null || border !== null,
        frame: rect,
      },
    ],
    field: boxedField(
      look,
      lines,
      rect.left + NOTE_BOX.padX,
      rect.top + NOTE_BOX.padY,
      width,
      rect,
      placeholder,
    ),
    handles: [ring(a, 0), ring(b, 1)],
  };
}

/**
 * The Price note: a line from its first point to its second, a ringed dot at the first; at the
 * second, the first's price as the pane's scale writes it, in a label on the side the line runs
 * to, centred in it; its text along the line, as a trend line's (TradingView's idea "Meet Our New
 * Drawing Tool: Price Note", 2021: "Optionally, you can add text to appear along the line";
 * provisional §11). A handle at each point.
 */
function priceNoteShape(a: Pt, b: Pt, input: NoteInput): NoteParts {
  const { style, family, measure, price } = input;
  const { label, text } = style;
  const look = lookOf(label, family);
  const width = measure(price, look.font);
  const rect = boxAt(
    b,
    boxSide(a, b),
    even(Math.round(width + 2 * PRICE_NOTE_LABEL.padX)),
    look.lineHeight + 2 * PRICE_NOTE_LABEL.padY,
  );
  return {
    ...emptyParts(),
    leader: {
      from: a,
      to: b,
      color: style.color,
      dot: { at: a, radius: NOTE_DOT.radius, ring: NOTE_DOT.ring, color: style.color },
    },
    bodies: [
      {
        outline: roundedRect(rect, PRICE_NOTE_LABEL.radius),
        holes: [],
        fill: label.background,
        border: { color: label.border, width: PRICE_NOTE_LABEL.border },
        shadow: false,
        frame: rect,
      },
    ],
    price: boxedField(
      look,
      [price],
      rect.left + (rect.right - rect.left - width) / 2,
      rect.top + PRICE_NOTE_LABEL.padY,
      width,
      null,
      false,
    ),
    field: lineTextField(a, b, text, text.alignH, SIDE_OF[text.alignV], family, measure),
    handles: [ring(a, 0), ring(b, 1)],
  };
}

/**
 * The Pin's marker on its point: its head's circle from where one straight side meets it round
 * over the top to where the other does, the sides meeting at the point (the tangents from it).
 */
export function pinOutline(at: Pt): Outline {
  const cy = at.y - PIN.centre;
  // The sides meet the head where its radius is square to them: cos φ = r / d from the head's
  // centre, either side of straight down.
  const side = Math.acos(PIN.radius / PIN.centre);
  const down = Math.PI / 2;
  const right = down - side;
  const left = down + side;
  // From the point, straight to where the right side meets the head (the arc's start), round
  // over the top, and back down the left side to the point.
  return [{ x: at.x, y: at.y }, arc(at.x, cy, PIN.radius, right, left, true)];
}

/**
 * The Pin: its marker in its color, standing on its point, a handle there; its text in a box
 * over it (`PIN_TIP`), its lines broken to fit, with no text an "Add text" (the capture's;
 * TradingView's isn't seen; provisional §11), shown while it's hovered or selected (the capture's;
 * TradingView's Help Center: "hidden until the pin is clicked"; provisional §11).
 */
function pinShape(p: Pt, input: NoteInput): NoteParts {
  const { style, size, family, measure } = input;
  const { text } = style;
  const centre = { x: p.x, y: p.y - PIN.centre };
  const look = lookOf(text, family);
  const width = Math.min(PIN_TIP.width, size.width);
  const { lines: given, placeholder } = linesOf(text.value, false);
  const lines = wrapLines(given, width - 2 * PIN_TIP.pad, look.font, measure, true);
  const height =
    lines.length * look.lineHeight + 2 * PIN_TIP.pad + PIN_TIP.spacing * (lines.length - 1);
  let top = Math.round(p.y - PIN.height - PIN_TIP.gap - height);
  // No caret by a side of the pane: the box can't be centred on the pin there.
  const edge = p.x < PIN_TIP.edge || p.x + PIN_TIP.edge > size.width;
  let caret: 'top' | 'bottom' | null = edge ? null : 'bottom';
  if (top < PIN_TIP.margin) {
    top = Math.round(p.y + PIN_TIP.gap);
    caret = edge ? null : 'top';
  }
  let left = Math.round(p.x - width / 2);
  if (left < PIN_TIP.margin) left = PIN_TIP.margin;
  else if (left + width + PIN_TIP.margin > size.width) left = size.width - width - PIN_TIP.margin;
  const rect = { left, top, right: left + width, bottom: top + height };
  const fill = shown(text.background);
  const border = text.border.on ? { color: text.border.color, width: PIN_TIP.border } : null;
  return {
    ...emptyParts(),
    bodies: [
      {
        outline: pinOutline(p),
        holes: [circleOutline(centre, PIN.hole)],
        fill: style.color,
        border: null,
        shadow: false,
        frame: null,
      },
    ],
    tip: {
      body: {
        outline: tipOutline(rect, p.x, caret),
        holes: [],
        fill,
        border,
        shadow: fill !== null || border !== null,
        frame: rect,
      },
      // Its lines 5 px apart: each line's height takes the spacing, half over it and half under,
      // so each line's middle is where a line its size tall would have it.
      field: boxedField(
        look,
        lines,
        left + PIN_TIP.pad,
        top + PIN_TIP.pad - PIN_TIP.spacing / 2,
        widest(lines, look.font, measure),
        null,
        placeholder,
        null,
        look.lineHeight + PIN_TIP.spacing,
      ),
    },
    handles: [ring(p, 0)],
  };
}

/** A Pin's text's box, its corners round, its caret at `x` on the side facing the pin, if any. */
export function tipOutline(rect: Rect, x: number, caret: 'top' | 'bottom' | null): Outline {
  const { left, top, right, bottom } = rect;
  const r = PIN_TIP.radius;
  const half = PIN_TIP.caretWidth / 2;
  const steps: OutlineStep[] = [arc(left + r, top + r, r, Math.PI, 1.5 * Math.PI)];
  if (caret === 'top') {
    steps.push(
      { x: x - half, y: top },
      { x, y: top - PIN_TIP.caretHeight },
      { x: x + half, y: top },
    );
  }
  steps.push(arc(right - r, top + r, r, -0.5 * Math.PI, 0));
  steps.push(arc(right - r, bottom - r, r, 0, 0.5 * Math.PI));
  if (caret === 'bottom') {
    steps.push(
      { x: x + half, y: bottom },
      { x, y: bottom + PIN_TIP.caretHeight },
      { x: x - half, y: bottom },
    );
  }
  steps.push(arc(left + r, bottom - r, r, 0.5 * Math.PI, Math.PI));
  return steps;
}

/**
 * The Callout: its text in a box centred on its second point, its lines from the box's top left,
 * its size apart, broken to fit its wrap width with Text wrap (the box then as wide); the box's
 * outline drawn out to its first point (`calloutOutline`), filled with its background and edged in
 * its line. A handle at its first point only: its box moves its second (TradingView's GIF of
 * November 2024); with Text wrap, a rounded square on the box's right edge, halfway down, that
 * sets the wrap width (the capture's; as the Text's, D5a; provisional §11).
 */
function calloutShape(a: Pt, b: Pt, input: NoteInput): NoteParts {
  const { style, family, measure, exact } = input;
  const { text } = style;
  const look = lookOf(text, family);
  const { lines: given, placeholder } = linesOf(text.value, exact);
  const wrapWidth = text.wrap ? text.wrapWidth : null;
  const lines =
    wrapWidth !== null && !placeholder
      ? wrapLines(given, wrapWidth, look.font, measure, true)
      : given;
  const width = wrapWidth ?? widest(lines, look.font, measure);
  const boxWidth = Math.round(width + 2 * CALLOUT.pad);
  const boxHeight = lines.length * look.lineHeight + 2 * CALLOUT.pad;
  const rect = {
    left: b.x - boxWidth / 2,
    top: b.y - boxHeight / 2,
    right: b.x + boxWidth / 2,
    bottom: b.y + boxHeight / 2,
  };
  const handles = [ring(a, 0)];
  if (text.wrap) handles.push({ x: rect.right, y: b.y, point: 2, square: true });
  return {
    ...emptyParts(),
    bodies: [
      {
        outline: calloutOutline(rect, a),
        holes: [],
        fill: shown(text.background),
        border: { color: style.color, width: style.width },
        shadow: false,
        frame: rect,
      },
    ],
    field: boxedField(
      look,
      lines,
      rect.left + CALLOUT.pad,
      rect.top + CALLOUT.pad,
      width,
      rect,
      placeholder,
      wrapWidth,
    ),
    handles,
  };
}

/**
 * A Callout's outline, clockwise from its top left corner, drawn out to the point it points at by
 * where that is round its box: past a side, a pointer from that side, its base 16 px wide on the
 * box's middle where the side's straight part is longer than that, else the whole straight part;
 * past a corner, the pointer in the corner's place; inside the box, none.
 */
export function calloutOutline(rect: Rect, to: Pt): Outline {
  const { left, top, right, bottom } = rect;
  const r = Math.max(0, Math.min(CALLOUT.radius, (right - left) / 2, (bottom - top) / 2));
  const base = CALLOUT.base;
  const middle = { x: (left + right) / 2, y: (top + bottom) / 2 };
  const col = to.x <= left ? 0 : to.x <= right ? 1 : 2;
  const row = to.y <= top ? 0 : to.y <= bottom ? 1 : 2;
  const across = right - left - 2 * r > 2 * base;
  const down = bottom - top - 2 * r > 2 * base;
  const steps: OutlineStep[] = [];
  const corner = (c: number, w: number) => col === c && row === w;
  // The top left corner, then the top side, left to right.
  if (corner(0, 0)) steps.push({ x: left, y: top + r }, to, { x: left + r, y: top });
  else steps.push(arc(left + r, top + r, r, Math.PI, 1.5 * Math.PI));
  if (corner(1, 0)) {
    if (across) steps.push({ x: middle.x - base, y: top }, to, { x: middle.x + base, y: top });
    else steps.push(to);
  }
  // The top right corner, then the right side, down.
  if (corner(2, 0)) steps.push({ x: right - r, y: top }, to, { x: right, y: top + r });
  else steps.push(arc(right - r, top + r, r, -0.5 * Math.PI, 0));
  if (corner(2, 1)) {
    if (down) steps.push({ x: right, y: middle.y - base }, to, { x: right, y: middle.y + base });
    else steps.push(to);
  }
  // The bottom right corner, then the bottom side, right to left.
  if (corner(2, 2)) steps.push({ x: right, y: bottom - r }, to, { x: right - r, y: bottom });
  else steps.push(arc(right - r, bottom - r, r, 0, 0.5 * Math.PI));
  if (corner(1, 2)) {
    if (across)
      steps.push({ x: middle.x + base, y: bottom }, to, { x: middle.x - base, y: bottom });
    else steps.push(to);
  }
  // The bottom left corner, then the left side, up.
  if (corner(0, 2)) steps.push({ x: left + r, y: bottom }, to, { x: left, y: bottom - r });
  else steps.push(arc(left + r, bottom - r, r, 0.5 * Math.PI, Math.PI));
  if (corner(0, 1)) {
    if (down) steps.push({ x: left, y: middle.y + base }, to, { x: left, y: middle.y - base });
    else steps.push(to);
  }
  return steps;
}

/**
 * The Comment: a balloon over and right of its point, its bottom left corner there (`COMMENT`),
 * filled with its background and edged in its line, its text's lines its size apart from the
 * top left of its padding (ours: its images show one line, the corners keep one line's radius;
 * provisional §11). A handle at its point.
 */
function commentShape(p: Pt, input: NoteInput): NoteParts {
  const { style, family, measure, exact } = input;
  const { text } = style;
  const look = lookOf(text, family);
  const { lines, placeholder } = linesOf(text.value, exact);
  const padY = Math.round(text.size * COMMENT.padY);
  const width = widest(lines, look.font, measure);
  const boxWidth = even(Math.round(width + 2 * COMMENT.padX));
  const boxHeight = lines.length * look.lineHeight + 2 * padY;
  const rect = { left: p.x, top: p.y - boxHeight, right: p.x + boxWidth, bottom: p.y };
  const round = Math.min(boxWidth, look.lineHeight + 2 * padY) / 2;
  return {
    ...emptyParts(),
    bodies: [
      {
        outline: roundedRect(rect, [round, round, round, COMMENT.corner]),
        holes: [],
        fill: shown(text.background),
        border: { color: style.color, width: COMMENT.border },
        shadow: false,
        frame: rect,
      },
    ],
    field: boxedField(
      look,
      lines,
      rect.left + COMMENT.padX,
      rect.top + padY,
      width,
      rect,
      placeholder,
    ),
    handles: [ring(p, 0)],
  };
}

/**
 * The Price label: its point's price as the pane's scale writes it, in its text's look, in a label
 * over and right of the point with a tail down to it (`PRICE_LABEL`), filled with its background
 * and edged in its line; a ringed dot at the point in its line's color. A handle at its point.
 */
function priceLabelShape(p: Pt, input: NoteInput): NoteParts {
  const { style, family, measure, price } = input;
  const look = lookOf(style.text, family);
  const width = measure(price, look.font);
  const left = p.x + PRICE_LABEL.right;
  const bottom = p.y - PRICE_LABEL.up;
  const top = bottom - look.lineHeight - 2 * PRICE_LABEL.padY;
  const right = left + Math.round(width + 2 * PRICE_LABEL.padX);
  const r = PRICE_LABEL.radius;
  // From the tail's right foot down to the point and back up, then clockwise round the label.
  const outline: Outline = [
    { x: left + PRICE_LABEL.tailTo, y: bottom },
    { x: p.x, y: p.y },
    { x: left + PRICE_LABEL.tailFrom, y: bottom },
    arc(left + r, bottom - r, r, 0.5 * Math.PI, Math.PI),
    arc(left + r, top + r, r, Math.PI, 1.5 * Math.PI),
    arc(right - r, top + r, r, -0.5 * Math.PI, 0),
    arc(right - r, bottom - r, r, 0, 0.5 * Math.PI),
  ];
  return {
    ...emptyParts(),
    bodies: [
      {
        outline,
        holes: [],
        fill: shown(style.text.background),
        border: { color: style.color, width: PRICE_LABEL.border },
        shadow: false,
        frame: { left, top, right, bottom },
      },
    ],
    dot: { at: p, radius: NOTE_DOT.radius, ring: NOTE_DOT.ring, color: style.color },
    price: boxedField(
      look,
      [price],
      left + PRICE_LABEL.padX,
      top + PRICE_LABEL.padY,
      width,
      null,
      false,
    ),
    handles: [ring(p, 0)],
  };
}

/**
 * The Flag mark: its pole standing on its point, grey, and its pennant in its color flying right
 * of it, level with the pole's top (`FLAG`). A handle at its point.
 */
function flagShape(p: Pt, style: DrawingStyle): NoteParts {
  const top = p.y - FLAG.pole;
  const poleLeft = p.x - FLAG.poleWidth / 2;
  const poleRight = poleLeft + FLAG.poleWidth;
  const left = poleRight + FLAG.gap;
  const right = left + FLAG.width;
  const bottom = top + FLAG.height;
  const pole: Outline = [
    { x: poleLeft, y: top },
    { x: poleRight, y: top },
    { x: poleRight, y: p.y },
    { x: poleLeft, y: p.y },
  ];
  const pennant: Outline = [
    { x: left, y: top },
    { x: right, y: top },
    { x: right - FLAG.notch, y: (top + bottom) / 2 },
    { x: right, y: bottom },
    { x: left, y: bottom },
  ];
  const frame = { left: poleLeft, top, right: poleRight, bottom: p.y };
  const solid = (outline: Outline, fill: string): NoteBody => ({
    outline,
    holes: [],
    fill,
    border: null,
    shadow: false,
    frame,
  });
  return {
    ...emptyParts(),
    bodies: [solid(pole, FLAG.poleColor), solid(pennant, style.color)],
    handles: [ring(p, 0)],
  };
}

/** A closed outline's edges, its last point joined back to its first. */
function edgesOf(points: readonly Pt[]): [Pt, Pt][] {
  const out: [Pt, Pt][] = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i] as Pt;
    const b = points[(i + 1) % points.length] as Pt;
    out.push([a, b]);
  }
  return out;
}

/** A point on a body: inside its outline (its holes too), or within reach of its edge. */
export function onBody(body: NoteBody, at: Pt): boolean {
  const points = outlinePoints(body.outline);
  if (insidePolygon(at, points)) return true;
  const reach = LINE_HIT + (body.border?.width ?? 0) / 2;
  return edgesOf(points).some(([a, b]) => distanceToSegment(at, a, b) <= reach);
}

/**
 * A point on a note: within reach of its line or its dot, or on one of its bodies. A Pin's text
 * takes the pointer only while it shows, which the engine knows.
 */
export function onNote(parts: NoteParts, at: Pt): boolean {
  const { leader, dot } = parts;
  if (leader && distanceToSegment(at, leader.from, leader.to) <= LINE_HIT + 0.5) return true;
  if (dot && Math.hypot(at.x - dot.at.x, at.y - dot.at.y) <= LINE_HIT + dot.radius) return true;
  return parts.bodies.some((body) => onBody(body, at));
}

/** A box on a pane touches a note: its line through it, its dot or a body's edge in it, or it inside a body. */
export function noteTouches(
  parts: Pick<NoteParts, 'leader' | 'dot' | 'bodies'>,
  rect: Rect,
): boolean {
  const { leader, dot } = parts;
  if (leader && segmentTouchesRect(leader.from, leader.to, rect)) return true;
  if (dot && insideRect(dot.at, rect)) return true;
  const corners = [
    { x: rect.left, y: rect.top },
    { x: rect.right, y: rect.top },
    { x: rect.right, y: rect.bottom },
    { x: rect.left, y: rect.bottom },
  ];
  return parts.bodies.some((body) => {
    const points = outlinePoints(body.outline);
    return (
      edgesOf(points).some(([a, b]) => segmentTouchesRect(a, b, rect)) ||
      corners.some((corner) => insidePolygon(corner, points))
    );
  });
}
