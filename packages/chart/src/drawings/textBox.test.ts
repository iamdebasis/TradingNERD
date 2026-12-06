import { type DrawingText, defaultDrawingStyle, type HAlign, type VAlign } from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import type { Pt } from './geometry';
import { layoutText, type TextSide } from './paint';
import type { TextFrame } from './parts';
import {
  borderWidth,
  type Measure,
  moveField,
  onField,
  shapeTextField,
  sizeOfFont,
  textBoxField,
  wrapLines,
} from './textBox';

/** 6 px a character, whatever the font, as the tests need no more. */
const measure: Measure = (text) => text.length * 6;

/** A canvas context measuring the same way, for paint.ts's layouts. */
const ctx = {
  font: '',
  save() {},
  restore() {},
  measureText: (text: string) => ({ width: text.length * 6 }),
} as unknown as CanvasRenderingContext2D;

/** The Text's text, its defaults but what's given. */
const text = (over: Partial<DrawingText> = {}): DrawingText => ({
  ...defaultDrawingStyle('text').text,
  ...over,
});

describe('wrapLines (D5a)', () => {
  it('breaks lines at their spaces to fit the width, the line breaks given kept', () => {
    // "one two" is 42 px, "one two three" 78.
    expect(wrapLines(['one two three four', 'five'], 50, 'f', measure)).toEqual([
      'one two',
      'three',
      'four',
      'five',
    ]);
  });

  it('keeps a word wider than the width whole, or breaks it where it overflows', () => {
    expect(wrapLines(['abcdefghij xy'], 30, 'f', measure)).toEqual(['abcdefghij', 'xy']);
    // As a text field's overflow-wrap: break-word: five characters a line, the rest on.
    expect(wrapLines(['abcdefghij xy'], 30, 'f', measure, true)).toEqual(['abcde', 'fghij', 'xy']);
    expect(wrapLines(['ab abcdefgh'], 30, 'f', measure, true)).toEqual(['ab', 'abcde', 'fgh']);
  });

  it('breaks a word character by character where not even two fit', () => {
    expect(wrapLines(['abc'], 8, 'f', measure, true)).toEqual(['a', 'b', 'c']);
  });

  it('keeps empty lines', () => {
    expect(wrapLines(['', 'a', ''], 30, 'f', measure, true)).toEqual(['', 'a', '']);
  });
});

describe('textBoxField (D5a)', () => {
  const at: Pt = { x: 100, y: 50 };

  it('puts its box’s top left at its point, its lines a sixth of its size in, as wide as the widest', () => {
    const field = textBoxField(at, text({ value: 'Hello\nworld!!', size: 12 }), 'Arial', measure);
    // Padded 2 px; lines 12 px apart; "world!!" 42 px.
    expect(field).toMatchObject({
      left: 102,
      top: 52,
      width: 42,
      height: 24,
      lines: ['Hello', 'world!!'],
      lineHeight: 12,
      font: '12px Arial',
      size: 12,
      color: '#2962FF',
      wrapWidth: null,
      placeholder: false,
      gap: null,
    });
    expect(field.box).toEqual({ left: 100, top: 50, right: 146, bottom: 78 });
  });

  it('writes its font as the canvas and the field typed in do, its line height whole pixels', () => {
    const field = textBoxField(
      at,
      text({ value: 'a', size: 21, bold: true, italic: true }),
      'X',
      measure,
    );
    expect(field.font).toBe('italic bold 21px X');
    expect(textBoxField(at, text({ value: 'a', size: 10.5 }), 'X', measure).lineHeight).toBe(11);
  });

  it('is its wrap width wide with Text wrap, its lines broken to fit it, a long word too', () => {
    const value = 'one two three abcdefghijklmnop';
    const field = textBoxField(
      at,
      text({ value, size: 12, wrap: true, wrapWidth: 50 }),
      'X',
      measure,
    );
    expect(field.lines).toEqual(['one two', 'three', 'abcdefgh', 'ijklmnop']);
    expect(field.width).toBe(50);
    expect(field.wrapWidth).toBe(50);
    expect(field.breakWords).toBe(true);
    expect(field.box).toEqual({ left: 100, top: 50, right: 154, bottom: 50 + 48 + 4 });
  });

  it('holds "Add text" while it has none, a placeholder', () => {
    const field = textBoxField(at, text({ value: '  \n ', size: 12 }), 'X', measure);
    expect(field.lines).toEqual(['Add text']);
    expect(field.placeholder).toBe(true);
    expect(field.width).toBe(48);
  });

  it('keeps the lines typed while it’s typed in: only an empty one holds "Add text"', () => {
    const typed = textBoxField(at, text({ value: '\n', size: 12 }), 'X', measure, true);
    expect(typed.lines).toEqual(['', '']);
    expect(typed.placeholder).toBe(false);
    expect(typed.height).toBe(24);
    const empty = textBoxField(at, text({ value: '', size: 12 }), 'X', measure, true);
    expect(empty.lines).toEqual(['Add text']);
    expect(empty.placeholder).toBe(true);
  });
});

describe('shapeTextField (D5a)', () => {
  const frame: TextFrame = {
    upper: [
      { x: 100, y: 100 },
      { x: 300, y: 100 },
    ],
    lower: [
      { x: 100, y: 200 },
      { x: 300, y: 200 },
    ],
  };
  const inside: [Pt, Pt] = [
    { x: 100, y: 150 },
    { x: 300, y: 150 },
  ];
  const SIDES: Record<VAlign, TextSide> = { top: 'above', middle: 'on', bottom: 'below' };
  const LINES: Record<VAlign, [Pt, Pt]> = { top: frame.upper, middle: inside, bottom: frame.lower };

  it('lays a rectangle’s text out where the drawings’ text always went', () => {
    for (const alignV of ['top', 'middle', 'bottom'] as const) {
      for (const alignH of ['left', 'center', 'right'] as HAlign[]) {
        const look = text({ value: 'Hello there friend\nyou', size: 12, alignH, alignV });
        const field = shapeTextField(frame, look, 'box', 'X', measure);
        const side = SIDES[alignV];
        const line = LINES[alignV];
        // Inside it, wrapped to its width less a third of the size at each end (D4a's layout).
        const wrap = side === 'on' ? 200 - 8 : null;
        const old = layoutText(ctx, line[0], line[1], look, 'X', alignH, side, 4, wrap);
        expect(field?.lines).toEqual(old?.lines);
        expect(field?.left).toBeCloseTo((old?.origin.x ?? 0) + (old?.x ?? 0), 9);
        expect(field?.top).toBeCloseTo((old?.origin.y ?? 0) + (old?.top ?? 0), 9);
        expect(field?.gap).toEqual(old?.gap);
        expect(field?.wrapWidth).toBe(wrap);
        expect(field?.box).toBeNull();
      }
    }
  });

  it('puts a circle’s and an ellipse’s in their middle whatever was set, no line left out', () => {
    const line: [Pt, Pt] = [
      { x: 100, y: 150 },
      { x: 300, y: 150 },
    ];
    const centre: TextFrame = { upper: line, lower: line };
    const look = text({ value: 'Look first', size: 12, alignH: 'left', alignV: 'top' });
    const field = shapeTextField(centre, look, 'centre', 'X', measure);
    // 60 px of text centred on 200, 12 px tall centred on 150.
    expect(field).toMatchObject({ left: 170, top: 144, width: 60, height: 12, gap: null });
    expect(field?.wrapWidth).toBeNull();
  });

  it('lays out the text given: a placeholder’s, centred where the text would be', () => {
    const look = text({ value: '', size: 12, alignH: 'center', alignV: 'middle' });
    const field = shapeTextField(frame, look, 'box', 'X', measure, '+ Add text');
    expect(field?.lines).toEqual(['+ Add text']);
    expect(field?.left).toBe(200 - 30);
  });

  it('has none for a blank text, but a blank line typed while it’s typed in', () => {
    expect(shapeTextField(frame, text({ value: ' \n ' }), 'box', 'X', measure)).toBeNull();
    const typed = shapeTextField(frame, text({ value: '\n' }), 'box', 'X', measure, '\n', true);
    expect(typed?.lines).toEqual(['', '']);
    expect(shapeTextField(frame, text({ value: '' }), 'box', 'X', measure, '', true)).toBeNull();
  });
});

describe('onField, borderWidth, moveField and sizeOfFont (D5a)', () => {
  it('takes a point on a Text’s box, or on a shape’s lines’ block, within reach', () => {
    const box = textBoxField({ x: 100, y: 50 }, text({ value: 'Hello', size: 12 }), 'X', measure);
    expect(onField(box, { x: 100, y: 50 })).toBe(true);
    expect(onField(box, { x: 134, y: 66 })).toBe(true);
    expect(onField(box, { x: 135, y: 66 })).toBe(false);
    expect(onField(box, { x: 136, y: 66 }, 2)).toBe(true);
    const frame: TextFrame = {
      upper: [
        { x: 0, y: 100 },
        { x: 200, y: 100 },
      ],
      lower: [
        { x: 0, y: 100 },
        { x: 200, y: 100 },
      ],
    };
    const lines = shapeTextField(frame, text({ value: 'Hello', size: 12 }), 'centre', 'X', measure);
    if (!lines) throw new Error('no field');
    expect(onField(lines, { x: 100, y: 100 })).toBe(true);
    expect(onField(lines, { x: 60, y: 100 })).toBe(false);
  });

  it('makes a border a twelfth of the size, a pixel at least', () => {
    expect(borderWidth(20)).toBeCloseTo(5 / 3, 12);
    expect(borderWidth(6)).toBe(1);
  });

  it('moves a field whole', () => {
    const field = textBoxField({ x: 0, y: 0 }, text({ value: 'a', size: 12 }), 'X', measure);
    const moved = moveField(field, 10, 20);
    expect(moved).toMatchObject({ left: 12, top: 22, lines: ['a'] });
    expect(moved.box).toEqual({ left: 10, top: 20, right: 20, bottom: 36 });
    expect(field.left).toBe(2);
  });

  it('reads a font’s size from its CSS', () => {
    expect(sizeOfFont('italic bold 21px X')).toBe(21);
    expect(sizeOfFont('10.5px X')).toBe(10.5);
  });
});
