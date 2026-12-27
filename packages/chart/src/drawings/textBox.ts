import type { DrawingText, HAlign, VAlign } from '@tradingnerd/core';
import type { Pt, Rect } from './geometry';
import { type BlockSide, fontOf } from './paint';
import type { TextFrame } from './parts';

/**
 * A drawing's text field (docs/SPEC.md §6.24, D5a): where its text is on its pane, or would be,
 * worked out once for both the painting and the pointer, so a click on it, the field typed in
 * over it and the text painted after all agree. Pure, so each rule is tested on its own; the
 * width of a line comes from `Measure` (a canvas' measureText in the app, a fake in the tests).
 */

/** A line of text's width in a CSS font, CSS px. */
export type Measure = (text: string, font: string) => number;

/** A text field on a pane, in CSS px from its top left: its lines from their block's top left. */
export interface TextField {
  /** Its lines' block: its left, top, width (its widest line, or its wrap width) and height. */
  left: number;
  top: number;
  width: number;
  height: number;
  lines: string[];
  lineHeight: number;
  /** Its CSS font, as the canvas and the field typed in write it, and that font's size. */
  font: string;
  size: number;
  color: string;
  /**
   * The width its lines break at spaces to fit, CSS px (Text wrap; a rectangle's text inside
   * it), or null when they don't: the field typed in wraps at it too.
   */
  wrapWidth: number | null;
  /** A long word breaks where it overflows, as a text field's does (the Text's wrap). */
  breakWords: boolean;
  /**
   * Where each line goes across its block: at its left, centred in its width, or at its right (a
   * Table's cells, by their Text alignment; a Signpost's label, centred: D5c; an Arrow marker's
   * and an Arrow mark's text, towards their point: `blockTextField`). Every other field's lines
   * line up at their left, their block placed by the alignment instead.
   */
  align: HAlign;
  /** It has no text: its lines are a placeholder's ("Add text", "+ Add text"), drawn faint. */
  placeholder: boolean;
  /** The Text's box round its lines (its background's edges), else null. */
  box: Rect | null;
  /**
   * Where a line under it is left out for it (a rectangle's middle line, a line's own where its
   * text sits on it), or null: on the pane, as drawn.
   */
  gap: [Pt, Pt] | null;
  /**
   * Its lines turned round `pivot` by this angle, radians (a line's text along it, a vertical
   * line's read upwards; typing on lines): its left, top, width, height and box are where they'd
   * be before the turn. 0 for a level one (a Text's, a shape's, a vertical line's Horizontal).
   */
  angle: number;
  pivot: Pt;
}

/** An empty Text's placeholder, and a shape's while it's selected with no text (TradingView's). */
export const ADD_TEXT = 'Add text';
export const PLUS_ADD_TEXT = '+ Add text';
/** A placeholder's opacity on its text's color (its GIFs of November 2024: 50% measured). */
export const PLACEHOLDER_ALPHA = 0.5;

/**
 * The Text's box round its lines: padded a sixth of its size, its lines its size apart (its image
 * of a selected Text, 2025, at 2.5 device px: 67 px tall at size 20 = 20 + 2 × 3.33; the
 * third-party capture's rule).
 */
export const TEXT_BOX_PAD = 1 / 6;

/** A text with nothing in it but spaces and line breaks counts as none. */
export function isBlank(value: string): boolean {
  return value.trim() === '';
}

/**
 * Lines broken at their spaces into lines no wider than `width`, the next word starting the next
 * line, a space where a line breaks left out (it hangs at the line's end, as a text field's).
 * A word wider than `width` stays whole, or with `breakWords` breaks where it overflows, as CSS's
 * overflow-wrap: break-word does.
 */
export function wrapLines(
  lines: readonly string[],
  width: number,
  font: string,
  measure: Measure,
  breakWords = false,
): string[] {
  const out: string[] = [];
  const fits = (text: string) => measure(text, font) <= width;
  for (const line of lines) {
    // A line that fits stays as it is, its spaces too, as the field typed in keeps them
    // (TradingView's wordWrap: only a line wider than the width breaks; D5c).
    if (fits(line)) {
      out.push(line);
      continue;
    }
    let current = '';
    for (const word of line.split(' ')) {
      const next = current === '' ? word : `${current} ${word}`;
      if (fits(next) || (current === '' && !breakWords)) {
        current = next;
        continue;
      }
      if (current !== '') out.push(current);
      current = word;
      // A word too wide alone: broken where it overflows, each piece a line of its own.
      while (breakWords && current !== '' && !fits(current)) {
        let cut = 1;
        while (cut < current.length && fits(current.slice(0, cut + 1))) cut++;
        out.push(current.slice(0, cut));
        current = current.slice(cut);
      }
    }
    out.push(current);
  }
  return out;
}

/** The widest of some lines, CSS px. */
export function widest(lines: readonly string[], font: string, measure: Measure): number {
  let width = 0;
  for (const line of lines) width = Math.max(width, measure(line, font));
  return width;
}

/** A text's look as its field writes it: the CSS font, and the line height (its size, whole). */
function lookOf(text: DrawingText, family: string): { font: string; lineHeight: number } {
  return {
    font: fontOf(text.size, family, text.bold, text.italic),
    lineHeight: Math.ceil(text.size),
  };
}

/**
 * The Text's field (D5a): its box's top left at its point, its lines a sixth of its size in from
 * the box's edges; as wide as its widest line, or with Text wrap as its wrap width, its lines
 * broken to fit it. With no text, the box holds "Add text" (`placeholder`), as a new one does;
 * while it's typed in (`exact`), only an empty one does, so its box holds the lines typed, blank
 * ones too, as the field over it shows them.
 */
export function textBoxField(
  at: Pt,
  text: DrawingText,
  family: string,
  measure: Measure,
  exact = false,
): TextField {
  const { value } = text;
  const { font, lineHeight } = lookOf(text, family);
  const placeholder = exact ? value === '' : isBlank(value);
  const given = (placeholder ? ADD_TEXT : value).split('\n');
  const lines =
    text.wrap && !placeholder ? wrapLines(given, text.wrapWidth, font, measure, true) : given;
  const width = text.wrap ? text.wrapWidth : widest(lines, font, measure);
  const pad = text.size * TEXT_BOX_PAD;
  const height = lines.length * lineHeight;
  return {
    left: at.x + pad,
    top: at.y + pad,
    width,
    height,
    lines,
    lineHeight,
    font,
    size: text.size,
    color: text.color,
    wrapWidth: text.wrap ? text.wrapWidth : null,
    breakWords: true,
    align: 'left',
    placeholder,
    box: { left: at.x, top: at.y, right: at.x + width + 2 * pad, bottom: at.y + height + 2 * pad },
    gap: null,
    angle: 0,
    pivot: { x: at.x, y: at.y },
  };
}

/** TradingView's vertical alignment says which side of a shape's text line its text is on. */
type Side = 'above' | 'on' | 'below';

/**
 * A rectangle's, circle's or ellipse's text field (D4a's layout, D5a's typing): along its frame's
 * line, level, as the drawings' text was laid out before (the capture's layout: a third of its
 * size off the line or in from its ends, its lines its size apart, rounded up). A rectangle's
 * text over its top edge, inside it or under its bottom one, by its vertical alignment, and at
 * its left, centre or right, inside it wrapped to its width; a circle's and an ellipse's in their
 * middle ('centre'). Its lines line up at their left in a block placed by the alignment. Null
 * when the text is blank, or only when it's empty while it's typed in (`exact`): the text given
 * (`value`) is what's laid out, a placeholder's too.
 */
export function shapeTextField(
  frame: TextFrame,
  text: DrawingText,
  place: 'box' | 'centre',
  family: string,
  measure: Measure,
  value = text.value,
  exact = false,
): TextField | null {
  if (exact ? value === '' : isBlank(value)) return null;
  const alignV: VAlign = place === 'centre' ? 'middle' : text.alignV;
  const alignH: HAlign = place === 'centre' ? 'center' : text.alignH;
  const { upper, lower } = frame;
  const inside: [Pt, Pt] = [mid(upper[0], lower[0]), mid(upper[1], lower[1])];
  const [line, side]: [[Pt, Pt], Side] =
    alignV === 'top' ? [upper, 'above'] : alignV === 'middle' ? [inside, 'on'] : [lower, 'below'];
  // Left to right on screen.
  const [l, r] = line[1].x < line[0].x ? [line[1], line[0]] : [line[0], line[1]];
  const length = r.x - l.x;
  const { font, lineHeight } = lookOf(text, family);
  const inset = text.size / 3;
  // A rectangle's text inside it wraps to its width; a long word stays whole.
  const wrapWidth = place === 'box' && side === 'on' ? Math.max(0, length - 2 * inset) : null;
  const given = value.split('\n');
  const lines = wrapWidth === null ? given : wrapLines(given, wrapWidth, font, measure);
  const width = widest(lines, font, measure);
  const height = lines.length * lineHeight;
  const pad = text.size / 3;
  const x =
    alignH === 'left' ? inset : alignH === 'right' ? length - inset - width : (length - width) / 2;
  const top = side === 'above' ? -pad - height : side === 'below' ? pad : -height / 2;
  const left = l.x + x;
  // On a rectangle's middle line, the line makes room for the text's middle row, when it has one
  // with something in it (the capture's rule).
  const middle = lines.length % 2 === 1 ? lines[(lines.length - 1) / 2] : undefined;
  const gap: [Pt, Pt] | null =
    place === 'box' && side === 'on' && middle !== undefined && !isBlank(middle) && length > 0
      ? [
          { x: left - pad, y: l.y },
          { x: left + width + pad, y: l.y },
        ]
      : null;
  return {
    left,
    top: l.y + top,
    width,
    height,
    lines,
    lineHeight,
    font,
    size: text.size,
    color: text.color,
    wrapWidth,
    breakWords: false,
    align: 'left',
    placeholder: false,
    box: null,
    gap,
    angle: 0,
    pivot: { x: left, y: l.y + top },
  };
}

const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/**
 * TradingView's vertical alignment of a line's text says which side of the line it's on (what's
 * stored: 'bottom' is the dialog's Top, over the line; D4c, §11 item 158).
 */
export const SIDE_OF: Record<VAlign, Side> = { bottom: 'above', middle: 'on', top: 'below' };

/** A horizontal line's and horizontal ray's text sits this far in from their ends (the capture's). */
export const H_TEXT_INSET = 3;

/**
 * A line's text field (typing on lines): along the line from `from` to `to`, read left to right
 * and turned to it (straight up from the first point given, a vertical line's), at its left,
 * centre or right end, `inset` in from it, over the line, on it or under it, a third of its size
 * away (the capture's layout; a channel's text along its lines too). Its lines are its size
 * apart, rounded up, lined up at their left. On the line, the line is left out round its
 * middle row, from a third of its size before it to as far after (`gap`), when that row has
 * something in it (the capture's rule; TradingView's GIFs of typing on a horizontal and a
 * vertical line, November 2024, show the gap following the text and its placeholder). Null when
 * the text is blank, or only when it's empty while it's typed in (`exact`): the text given
 * (`value`) is what's laid out, a placeholder's too.
 */
export function lineTextField(
  from: Pt,
  to: Pt,
  text: DrawingText,
  along: HAlign,
  side: Side,
  family: string,
  measure: Measure,
  inset = text.size / 3,
  value = text.value,
  exact = false,
): TextField | null {
  if (exact ? value === '' : isBlank(value)) return null;
  // Left to right on screen; straight up (a vertical line's) from the first point given.
  const [l, r] = to.x < from.x ? [to, from] : [from, to];
  const length = Math.hypot(r.x - l.x, r.y - l.y);
  const angle = length > 0 ? Math.atan2(r.y - l.y, r.x - l.x) : 0;
  const { font, lineHeight } = lookOf(text, family);
  const lines = value.split('\n');
  const width = widest(lines, font, measure);
  const height = lines.length * lineHeight;
  const pad = text.size / 3;
  const x =
    along === 'left' ? inset : along === 'right' ? length - inset - width : (length - width) / 2;
  const top = side === 'above' ? -pad - height : side === 'below' ? pad : -height / 2;
  const middle = lines.length % 2 === 1 ? lines[(lines.length - 1) / 2] : undefined;
  let gap: [Pt, Pt] | null = null;
  if (side === 'on' && middle !== undefined && !isBlank(middle) && length > 0) {
    const ux = (r.x - l.x) / length;
    const uy = (r.y - l.y) / length;
    const at = (s: number): Pt => ({ x: l.x + ux * s, y: l.y + uy * s });
    gap = [at(x - pad), at(x + width + pad)];
  }
  return {
    left: l.x + x,
    top: l.y + top,
    width,
    height,
    lines,
    lineHeight,
    font,
    size: text.size,
    color: text.color,
    wrapWidth: null,
    breakWords: false,
    align: 'left',
    placeholder: false,
    box: null,
    gap,
    angle,
    pivot: { x: l.x, y: l.y },
  };
}

/**
 * An Arrow marker's or an Arrow mark's text field (D4c): a block of lines beside a point, in a box
 * padded by a third of its size, its lines its size apart, rounded up (TradingView's text
 * renderer, as the third-party capture has it), the box's edge `gap` px from the point; over or
 * under it, centred, its lines centred; left or right of it, centred down, its lines lined up on
 * the side towards the point. A field only to draw, on a field's baseline as every drawing's
 * text is (§11 item 302): TradingView types on neither. Null for a blank text.
 */
export function blockTextField(
  at: Pt,
  side: BlockSide,
  gap: number,
  text: DrawingText,
  family: string,
  measure: Measure,
): TextField | null {
  if (isBlank(text.value)) return null;
  const { font, lineHeight } = lookOf(text, family);
  const lines = text.value.split('\n');
  const width = widest(lines, font, measure);
  const height = lines.length * lineHeight;
  const pad = text.size / 3;
  const boxWidth = width + 2 * pad;
  const boxHeight = height + 2 * pad;
  const boxLeft =
    side === 'left' ? at.x - gap - boxWidth : side === 'right' ? at.x + gap : at.x - boxWidth / 2;
  const boxTop =
    side === 'above'
      ? at.y - gap - boxHeight
      : side === 'below'
        ? at.y + gap
        : at.y - boxHeight / 2;
  const left = boxLeft + pad;
  const top = boxTop + pad;
  return {
    left,
    top,
    width,
    height,
    lines,
    lineHeight,
    font,
    size: text.size,
    color: text.color,
    wrapWidth: null,
    breakWords: false,
    align: side === 'left' ? 'right' : side === 'right' ? 'left' : 'center',
    placeholder: false,
    box: null,
    gap: null,
    angle: 0,
    pivot: { x: left, y: top },
  };
}

/**
 * How far a vertical line's level text is off the line beyond its third of its size: the
 * capture's (its box padded a third of the size, 5 px off the line), which TradingView's blog GIF
 * of a vertical line's Text orientation (16 April 2020) bears out: "Made with love", 16 px bold,
 * about 10 px from the line, measured (5 + 16 / 3 = 10.3; provisional, §11 item 300).
 */
export const LEVEL_TEXT_OFF = 5;

/**
 * A vertical line's level text (its Text orientation "Horizontal", TradingView's image of 19
 * September 2025 and its blog GIF of 16 April 2020): beside the line at `x`, left of it or right
 * of it, a third of its size and 5 px off it, or centred on it, the line left out over its lines
 * and a third of its size more each way (Left, Center, Right: the capture's layout); at the
 * pane's top, middle or bottom, a third of its size in from the edge (Top, Middle, Bottom: what's
 * stored, as the vertical line's text along it). Null as `lineTextField`'s.
 */
export function levelLineTextField(
  x: number,
  height: number,
  text: DrawingText,
  family: string,
  measure: Measure,
  value = text.value,
  exact = false,
): TextField | null {
  if (exact ? value === '' : isBlank(value)) return null;
  const { font, lineHeight } = lookOf(text, family);
  const lines = value.split('\n');
  const width = widest(lines, font, measure);
  const block = lines.length * lineHeight;
  const pad = text.size / 3;
  const left =
    text.alignH === 'left'
      ? x - LEVEL_TEXT_OFF - pad - width
      : text.alignH === 'right'
        ? x + LEVEL_TEXT_OFF + pad
        : x - width / 2;
  const top =
    text.alignV === 'top'
      ? pad
      : text.alignV === 'bottom'
        ? height - pad - block
        : (height - block) / 2;
  const gap: [Pt, Pt] | null =
    text.alignH === 'center'
      ? [
          { x, y: top - pad },
          { x, y: top + block + pad },
        ]
      : null;
  return {
    left,
    top,
    width,
    height: block,
    lines,
    lineHeight,
    font,
    size: text.size,
    color: text.color,
    wrapWidth: null,
    breakWords: false,
    align: 'left',
    placeholder: false,
    box: null,
    gap,
    angle: 0,
    pivot: { x: left, y: top },
  };
}

/**
 * A vertical line's text read upwards (its Text orientation "Vertical", TradingView's default):
 * along it by its vertical alignment (Top at the pane's top), beside it by its horizontal one
 * (Left on its left: TradingView's blog GIF of 16 April 2020, Middle and Left).
 */
const ALONG_VERTICAL: Record<VAlign, HAlign> = { top: 'right', middle: 'center', bottom: 'left' };
const BESIDE_VERTICAL: Record<HAlign, Side> = { left: 'above', center: 'on', right: 'below' };

/**
 * A vertical line's text field at `x` on a pane `height` px tall (typing on lines): along it,
 * read from its foot upwards, or level beside it (its Text orientation, protocol 24).
 */
export function verticalLineTextField(
  x: number,
  height: number,
  text: DrawingText,
  family: string,
  measure: Measure,
  value = text.value,
  exact = false,
): TextField | null {
  if (text.orientation === 'horizontal') {
    return levelLineTextField(x, height, text, family, measure, value, exact);
  }
  return lineTextField(
    { x, y: height },
    { x, y: 0 },
    text,
    ALONG_VERTICAL[text.alignV],
    BESIDE_VERTICAL[text.alignH],
    family,
    measure,
    text.size / 3,
    value,
    exact,
  );
}

/** One short line of text at a place of its own, never typed in: a level's label (D7c, D7d). */
export function plainField(
  text: string,
  place: { left: number; top: number; width: number },
  font: string,
  size: number,
  color: string,
): TextField {
  const { left, top, width } = place;
  return {
    left,
    top,
    width,
    height: size,
    lines: [text],
    lineHeight: size,
    font,
    size,
    color,
    wrapWidth: null,
    breakWords: false,
    align: 'left',
    placeholder: false,
    box: null,
    gap: null,
    angle: 0,
    pivot: { x: left, y: top },
  };
}

/** A field moved by some pixels: its lines, its box, its gap and its turn's pivot with it. */
export function moveField(field: TextField, dx: number, dy: number): TextField {
  const { box, gap, pivot } = field;
  return {
    ...field,
    left: field.left + dx,
    top: field.top + dy,
    box: box && {
      left: box.left + dx,
      top: box.top + dy,
      right: box.right + dx,
      bottom: box.bottom + dy,
    },
    gap: gap && [
      { x: gap[0].x + dx, y: gap[0].y + dy },
      { x: gap[1].x + dx, y: gap[1].y + dy },
    ],
    pivot: { x: pivot.x + dx, y: pivot.y + dy },
  };
}

/**
 * The font's size in a CSS font ("bold 14px …"), for a measure that has no canvas to ask (the
 * tests' fake host: about 0.6 of it a character).
 */
export function sizeOfFont(font: string): number {
  const match = /(\d+(?:\.\d+)?)px/.exec(font);
  return match ? Number(match[1]) : 12;
}

/** A field's box, or where its lines are without one: before its turn, if it's turned. */
export function fieldRect({ box, left, top, width, height }: TextField): Rect {
  return box ?? { left, top, right: left + width, bottom: top + height };
}

/**
 * Whether a point is on a field's lines (or its placeholder's), `reach` px round them: a turned
 * field's in its own turned frame, the point turned back round its pivot first.
 */
export function onField(field: TextField, at: Pt, reach = 0): boolean {
  const box = fieldRect(field);
  const { x, y } = field.angle === 0 ? at : turned(at, field.pivot, -field.angle);
  return (
    x >= box.left - reach &&
    x <= box.right + reach &&
    y >= box.top - reach &&
    y <= box.bottom + reach
  );
}

/** A point turned round a pivot by an angle, radians (y down: a positive angle turns clockwise). */
export function turned(at: Pt, pivot: Pt, angle: number): Pt {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const dx = at.x - pivot.x;
  const dy = at.y - pivot.y;
  return { x: pivot.x + dx * cos - dy * sin, y: pivot.y + dx * sin + dy * cos };
}

/**
 * The Text's border: a twelfth of its size, 1 px at least, drawn round its box, outside it (its
 * image of 2025: 1.6 px at size 20; provisional §11).
 */
export function borderWidth(size: number): number {
  return Math.max(1, size / 12);
}
