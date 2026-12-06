import type { DrawingText, HAlign, VAlign } from '@tradingnerd/core';
import type { Pt, Rect } from './geometry';
import { fontOf } from './paint';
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
  /** It has no text: its lines are a placeholder's ("Add text", "+ Add text"), drawn faint. */
  placeholder: boolean;
  /** The Text's box round its lines (its background's edges), else null. */
  box: Rect | null;
  /** Where a line under it is left out for it (a rectangle's middle line), or null. */
  gap: [Pt, Pt] | null;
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
function widest(lines: readonly string[], font: string, measure: Measure): number {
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
    placeholder,
    box: { left: at.x, top: at.y, right: at.x + width + 2 * pad, bottom: at.y + height + 2 * pad },
    gap: null,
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
    placeholder: false,
    box: null,
    gap,
  };
}

const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** A field moved by some pixels: its lines, its box and its gap with it. */
export function moveField(field: TextField, dx: number, dy: number): TextField {
  const { box, gap } = field;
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

/** Whether a point is on a field's lines (or its placeholder's), `reach` px round them. */
export function onField(field: TextField, at: Pt, reach = 0): boolean {
  const box = field.box ?? {
    left: field.left,
    top: field.top,
    right: field.left + field.width,
    bottom: field.top + field.height,
  };
  return (
    at.x >= box.left - reach &&
    at.x <= box.right + reach &&
    at.y >= box.top - reach &&
    at.y <= box.bottom + reach
  );
}

/**
 * The Text's border: a twelfth of its size, 1 px at least, drawn round its box, outside it (its
 * image of 2025: 1.6 px at size 20; provisional §11).
 */
export function borderWidth(size: number): number {
  return Math.max(1, size / 12);
}
