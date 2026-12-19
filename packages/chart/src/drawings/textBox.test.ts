import { type DrawingText, defaultDrawingStyle, type HAlign, type VAlign } from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import type { Pt } from './geometry';
import { fontOf, type TextSide } from './paint';
import type { TextFrame } from './parts';
import {
  blockTextField,
  borderWidth,
  H_TEXT_INSET,
  LEVEL_TEXT_OFF,
  levelLineTextField,
  lineTextField,
  type Measure,
  moveField,
  onField,
  SIDE_OF,
  shapeTextField,
  sizeOfFont,
  type TextField,
  textBoxField,
  turned,
  verticalLineTextField,
  wrapLines,
} from './textBox';

/** 6 px a character, whatever the font, as the tests need no more. */
const measure: Measure = (text) => text.length * 6;

/**
 * Where the drawings' text went before it was laid out as fields: the capture's layout, as
 * paint.ts's layoutText had it until every drawing's text was drawn from a field (§11 item 302),
 * kept here so the fields are checked against it. Along the line read left to right, turned to
 * it, at its left, centre or right end `inset` in from it, over it, on it or under it a third of
 * its size away, its lines its size apart, rounded up, wrapped to `wrap` (as `wrapLines` does,
 * tested on its own); on the line, the line left out round its middle row, a third of its size
 * past it. Its block's top left is `origin` turned by `angle`, then `x` along and `top` across.
 */
function captureLayout(
  from: Pt,
  to: Pt,
  look: DrawingText,
  along: HAlign,
  side: TextSide,
  inset = look.size / 3,
  wrap: number | null = null,
) {
  const given = look.value.split('\n');
  if (given.every((line) => line.trim() === '')) return null;
  const [l, r] = to.x < from.x ? [to, from] : [from, to];
  const length = Math.hypot(r.x - l.x, r.y - l.y);
  const angle = length > 0 ? Math.atan2(r.y - l.y, r.x - l.x) : 0;
  const font = fontOf(look.size, 'X', look.bold, look.italic);
  const lines = wrap === null ? given : wrapLines(given, wrap, font, measure);
  const width = Math.max(...lines.map((line) => measure(line, font)));
  const lineHeight = Math.ceil(look.size);
  const height = lines.length * lineHeight;
  const pad = look.size / 3;
  const x =
    along === 'left' ? inset : along === 'right' ? length - inset - width : (length - width) / 2;
  const top = side === 'above' ? -pad - height : side === 'below' ? pad : -height / 2;
  const middle = lines.length % 2 === 1 ? lines[(lines.length - 1) / 2] : undefined;
  let gap: [Pt, Pt] | null = null;
  if (side === 'on' && middle !== undefined && middle.trim() !== '' && length > 0) {
    const ux = (r.x - l.x) / length;
    const uy = (r.y - l.y) / length;
    const at = (s: number): Pt => ({ x: l.x + ux * s, y: l.y + uy * s });
    gap = [at(x - pad), at(x + width + pad)];
  }
  return { origin: l, angle, x, top, lines, lineHeight, font, gap };
}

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
        const old = captureLayout(line[0], line[1], look, alignH, side, 4, wrap);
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

describe('lineTextField (typing on lines)', () => {
  /** A line's text, the trend line's defaults but what's given. */
  const lineText = (over: Partial<DrawingText> = {}): DrawingText => ({
    ...defaultDrawingStyle('trend-line').text,
    size: 12,
    ...over,
  });
  const LINES: Record<string, [Pt, Pt]> = {
    flat: [
      { x: 100, y: 200 },
      { x: 300, y: 200 },
    ],
    'drawn right to left': [
      { x: 300, y: 260 },
      { x: 100, y: 200 },
    ],
    sloped: [
      { x: 100, y: 300 },
      { x: 260, y: 180 },
    ],
    steep: [
      { x: 200, y: 400 },
      { x: 215, y: 100 },
    ],
    // A vertical line's, read upwards from its foot.
    vertical: [
      { x: 150, y: 500 },
      { x: 150, y: 0 },
    ],
  };

  it('lays a line’s text out where its text always went, turned with the line', () => {
    for (const [name, [from, to]] of Object.entries(LINES)) {
      for (const alignV of ['top', 'middle', 'bottom'] as VAlign[]) {
        for (const alignH of ['left', 'center', 'right'] as HAlign[]) {
          for (const value of ['Breakout', 'Two\nlines', 'One\ntwo\nthree']) {
            const look = lineText({ value, alignH, alignV });
            const side = SIDE_OF[alignV];
            for (const inset of [4, H_TEXT_INSET]) {
              const field = lineTextField(from, to, look, alignH, side, 'X', measure, inset);
              const old = captureLayout(from, to, look, alignH, side, inset);
              const where = `${name}, ${alignV} ${alignH}, ${JSON.stringify(value)}`;
              expect(field, where).not.toBeNull();
              if (!field || !old) continue;
              expect(field.lines, where).toEqual(old.lines);
              expect(field.angle, where).toBeCloseTo(old.angle, 12);
              expect(field.pivot, where).toEqual(old.origin);
              // Its block, before the turn, where the canvas drew its lines' block.
              expect(field.left, where).toBeCloseTo(old.origin.x + old.x, 9);
              expect(field.top, where).toBeCloseTo(old.origin.y + old.top, 9);
              expect(field.lineHeight, where).toBe(old.lineHeight);
              expect(field.font, where).toBe(old.font);
              expect(field.gap, where).toEqual(old.gap);
              expect([field.wrapWidth, field.box, field.placeholder], where).toEqual([
                null,
                null,
                false,
              ]);
            }
          }
        }
      }
    }
  });

  it('reads left to right whichever way it was drawn, a third of its size in from its end and off it', () => {
    const [from, to] = LINES.flat as [Pt, Pt];
    const look = lineText({ value: 'Hello' });
    // Drawn right to left: its pivot still the left end; its block a third of its size (4 px) in
    // from it, its bottom 4 px over the line.
    const over = lineTextField(to, from, look, 'left', 'above', 'X', measure);
    expect([over?.pivot, over?.angle, over?.left, over?.top]).toEqual([from, 0, 104, 184]);
    // Centred along it ("Hello" 30 px), its top 4 px under it, the line whole.
    const under = lineTextField(from, to, look, 'center', 'below', 'X', measure);
    expect([under?.left, under?.top, under?.gap]).toEqual([185, 204, null]);
    // Turned with the line.
    const up = lineTextField(from, { x: 200, y: 100 }, look, 'left', 'above', 'X', measure);
    expect(up?.angle).toBeCloseTo(-Math.PI / 4, 12);
  });

  it('leaves the line out round its middle row while it sits on it, a third of its size past it', () => {
    const [from, to] = LINES.flat as [Pt, Pt];
    const look = lineText({ value: 'Hello', alignV: 'middle' });
    // "Hello" 30 px, centred on 200; 4 px each way past it.
    expect(lineTextField(from, to, look, 'center', 'on', 'X', measure)?.gap).toEqual([
      { x: 181, y: 200 },
      { x: 219, y: 200 },
    ]);
    // Over or under the line, or with no middle row, the line stays whole.
    expect(lineTextField(from, to, look, 'center', 'above', 'X', measure)?.gap).toBeNull();
    const two = lineText({ value: 'Hello\nthere', alignV: 'middle' });
    expect(lineTextField(from, to, two, 'center', 'on', 'X', measure)?.gap).toBeNull();
  });

  it('reads a vertical line’s text upwards, its block left of it for “above”', () => {
    const [from, to] = LINES.vertical as [Pt, Pt];
    const look = lineText({ value: 'Halving', size: 12 });
    const field = lineTextField(from, to, look, 'center', 'above', 'X', measure);
    if (!field) throw new Error('no field');
    expect(field.angle).toBeCloseTo(-Math.PI / 2, 12);
    expect(field.pivot).toEqual({ x: 150, y: 500 });
    // Its block's corners on the pane: left of the line, its lines read from the bottom up.
    const corners = [
      { x: field.left, y: field.top },
      { x: field.left + field.width, y: field.top + field.height },
    ].map((corner) => turned(corner, field.pivot, field.angle));
    // "Halving" 42 px centred on the pane's 500; 12 px tall, 4 px off the line.
    expect(corners[0]?.x).toBeCloseTo(150 - 4 - 12, 9);
    expect(corners[0]?.y).toBeCloseTo(271, 9);
    expect(corners[1]?.x).toBeCloseTo(150 - 4, 9);
    expect(corners[1]?.y).toBeCloseTo(229, 9);
  });

  it('lays out the text given, a placeholder’s too, and none for a blank text but while typed in', () => {
    const [from, to] = LINES.flat as [Pt, Pt];
    const blank = lineText({ value: ' \n ' });
    expect(lineTextField(from, to, blank, 'center', 'above', 'X', measure)).toBeNull();
    const added = lineTextField(from, to, blank, 'center', 'above', 'X', measure, 4, '+ Add text');
    expect(added?.lines).toEqual(['+ Add text']);
    expect(added?.left).toBe(200 - 30);
    // While it's typed in, a blank line typed is kept; an empty text has none.
    const typed = lineTextField(from, to, blank, 'center', 'on', 'X', measure, 4, '\n', true);
    expect(typed?.lines).toEqual(['', '']);
    expect(lineTextField(from, to, blank, 'center', 'on', 'X', measure, 4, '', true)).toBeNull();
  });
});

describe('blockTextField (D4c; drawn on a field’s baseline, §11 item 302)', () => {
  const at = { x: 400, y: 300 };
  /** An Arrow mark's text: "Hello" (30 px at 6 px a character), 12 px, its box padded 4 px. */
  const look = (over: Partial<DrawingText> = {}): DrawingText => ({
    ...defaultDrawingStyle('arrow-mark-up').text,
    value: 'Hello',
    size: 12,
    ...over,
  });

  it('centres a block over a point, its padded box’s bottom the gap above it', () => {
    const field = blockTextField(at, 'above', 8, look(), 'X', measure);
    expect(field).toMatchObject({ left: 400 - 15, top: 300 - 8 - 12 - 4, width: 30, height: 12 });
    expect([field?.align, field?.lineHeight, field?.angle, field?.gap]).toEqual([
      'center',
      12,
      0,
      null,
    ]);
    expect([field?.box, field?.wrapWidth, field?.placeholder]).toEqual([null, null, false]);
  });

  it('centres one under a point, its box’s top the gap below it', () => {
    const field = blockTextField(at, 'below', 20, look(), 'X', measure);
    expect([field?.left, field?.top, field?.align]).toEqual([385, 300 + 20 + 4, 'center']);
  });

  it('puts one left or right of a point, centred down, lined up towards it', () => {
    const left = blockTextField(at, 'left', 10, look(), 'X', measure);
    expect([left?.left, left?.top, left?.align]).toEqual([
      400 - 10 - 38 + 4,
      300 - 10 + 4,
      'right',
    ]);
    const right = blockTextField(at, 'right', 10, look(), 'X', measure);
    expect([right?.left, right?.top, right?.align]).toEqual([400 + 10 + 4, 300 - 10 + 4, 'left']);
    // Two lines: as tall again, the widest line setting its width.
    const two = blockTextField(at, 'right', 10, look({ value: 'Hi\nHello' }), 'X', measure);
    expect([two?.top, two?.width, two?.height, two?.lines]).toEqual([
      300 - 16 + 4,
      30,
      24,
      ['Hi', 'Hello'],
    ]);
  });

  it('writes its font as the canvas does, bold as an Arrow marker’s, in its color', () => {
    const field = blockTextField(
      at,
      'left',
      10,
      look({ bold: true, color: '#F23645' }),
      'X',
      measure,
    );
    expect([field?.font, field?.size, field?.color]).toEqual(['bold 12px X', 12, '#F23645']);
  });

  it('has nothing to lay out for blank text', () => {
    expect(blockTextField(at, 'above', 8, look({ value: ' \n ' }), 'X', measure)).toBeNull();
  });
});

describe('levelLineTextField (a vertical line’s Text orientation Horizontal)', () => {
  const level = (over: Partial<DrawingText> = {}): DrawingText => ({
    ...defaultDrawingStyle('vertical-line').text,
    orientation: 'horizontal',
    size: 12,
    value: 'Halving',
    ...over,
  });

  it('puts it left of the line, on it or right of it, a third of its size and 5 px off it', () => {
    // "Halving" 42 px; the line at x 150.
    const at = (alignH: HAlign) =>
      levelLineTextField(150, 500, level({ alignH }), 'X', measure)?.left;
    expect(at('left')).toBe(150 - LEVEL_TEXT_OFF - 4 - 42);
    expect(at('center')).toBe(150 - 21);
    expect(at('right')).toBe(150 + LEVEL_TEXT_OFF + 4);
  });

  it('puts it at the pane’s top, middle or bottom, a third of its size in from the edge', () => {
    const at = (alignV: VAlign) =>
      levelLineTextField(150, 500, level({ alignV, value: 'a\nb' }), 'X', measure)?.top;
    expect(at('top')).toBe(4);
    expect(at('middle')).toBe(250 - 12);
    expect(at('bottom')).toBe(500 - 4 - 24);
  });

  it('is level, and leaves the line out over its lines and a third of its size more when on it', () => {
    const on = levelLineTextField(150, 500, level({ alignH: 'center' }), 'X', measure);
    expect(on?.angle).toBe(0);
    expect(on?.gap).toEqual([
      { x: 150, y: 244 - 4 },
      { x: 150, y: 256 + 4 },
    ]);
    const beside = levelLineTextField(150, 500, level({ alignH: 'right' }), 'X', measure);
    expect(beside?.gap).toBeNull();
  });

  it('has none for a blank text but while typed in, and lays out the text given', () => {
    expect(levelLineTextField(150, 500, level({ value: ' ' }), 'X', measure)).toBeNull();
    const typed = levelLineTextField(150, 500, level({ value: '' }), 'X', measure, '\n', true);
    expect(typed?.lines).toEqual(['', '']);
    expect(levelLineTextField(150, 500, level(), 'X', measure, '', true)).toBeNull();
    expect(levelLineTextField(150, 500, level(), 'X', measure, 'Add text')?.lines).toEqual([
      'Add text',
    ]);
  });
});

describe('a turned field (typing on lines)', () => {
  /** "Hello" (30 × 12 px) along a line turned 30° down from (100, 100), 4 px over it. */
  const field = (): TextField => {
    const from = { x: 100, y: 100 };
    const to = { x: 100 + 200 * Math.cos(Math.PI / 6), y: 100 + 200 * Math.sin(Math.PI / 6) };
    const look = { ...defaultDrawingStyle('trend-line').text, value: 'Hello', size: 12 };
    const made = lineTextField(from, to, look, 'left', 'above', 'X', measure);
    if (!made) throw new Error('no field');
    return made;
  };

  it('takes a point on its turned lines, and not one only on where they’d be unturned', () => {
    const f = field();
    // The middle of its block, turned onto the pane, is on it.
    const middle = { x: f.left + f.width / 2, y: f.top + f.height / 2 };
    expect(onField(f, turned(middle, f.pivot, f.angle))).toBe(true);
    // The unturned block's far corner isn't on the turned lines.
    expect(onField(f, { x: f.left + f.width - 1, y: f.top + 1 })).toBe(false);
    // Each corner of its block, turned, within a hair.
    for (const [dx, dy] of [
      [0.01, 0.01],
      [f.width - 0.01, 0.01],
      [0.01, f.height - 0.01],
      [f.width - 0.01, f.height - 0.01],
    ] as const) {
      const corner = turned({ x: f.left + dx, y: f.top + dy }, f.pivot, f.angle);
      expect(onField(f, corner)).toBe(true);
    }
    const outside = turned({ x: f.left - 1, y: f.top + 6 }, f.pivot, f.angle);
    expect(onField(f, outside)).toBe(false);
    expect(onField(f, outside, 2)).toBe(true);
  });

  it('moves whole, its pivot with it', () => {
    const f = field();
    const moved = moveField(f, 10, -20);
    expect(moved.pivot).toEqual({ x: f.pivot.x + 10, y: f.pivot.y - 20 });
    expect([moved.left, moved.top, moved.angle]).toEqual([f.left + 10, f.top - 20, f.angle]);
  });

  it('turns a point round a pivot, clockwise for a positive angle with y down', () => {
    const at = turned({ x: 110, y: 100 }, { x: 100, y: 100 }, Math.PI / 2);
    expect(at.x).toBeCloseTo(100, 12);
    expect(at.y).toBeCloseTo(110, 12);
  });

  it('keeps a Text’s and a shape’s fields level', () => {
    const box = textBoxField({ x: 100, y: 50 }, text({ value: 'Hello', size: 12 }), 'X', measure);
    expect(box.angle).toBe(0);
    expect(box.pivot).toEqual({ x: 100, y: 50 });
  });
});

describe('verticalLineTextField (typing on lines)', () => {
  const vertical = (over: Partial<DrawingText> = {}): DrawingText => ({
    ...defaultDrawingStyle('vertical-line').text,
    size: 12,
    value: 'Halving',
    ...over,
  });
  /** A field's block on the pane, turned: its left, top, right and bottom. */
  const onPane = (field: TextField | null) => {
    if (!field) throw new Error('no field');
    const corners = [
      { x: field.left, y: field.top },
      { x: field.left + field.width, y: field.top + field.height },
    ].map((corner) => turned(corner, field.pivot, field.angle));
    const xs = corners.map((corner) => corner.x);
    const ys = corners.map((corner) => corner.y);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map(
      (value) => Math.round(value * 1e9) / 1e9,
    );
  };

  it('reads its text upwards along it: Top at the pane’s top, Left on its left', () => {
    // "Halving" 42 px along it, 12 px across, 4 px off the line and in from the pane's edge.
    const topLeft = verticalLineTextField(
      150,
      500,
      vertical({ alignV: 'top', alignH: 'left' }),
      'X',
      measure,
    );
    expect(onPane(topLeft)).toEqual([134, 4, 146, 46]);
    const bottomRight = verticalLineTextField(
      150,
      500,
      vertical({ alignV: 'bottom', alignH: 'right' }),
      'X',
      measure,
    );
    expect(onPane(bottomRight)).toEqual([154, 454, 166, 496]);
    // On the line, centred down the pane, the line left out round it.
    const middle = verticalLineTextField(150, 500, vertical(), 'X', measure);
    expect(onPane(middle)).toEqual([144, 229, 156, 271]);
    expect(middle?.gap?.map((point) => Math.round(point.y * 1e9) / 1e9)).toEqual([275, 225]);
  });

  it('lays it level with its Text orientation Horizontal', () => {
    const level = verticalLineTextField(
      150,
      500,
      vertical({ orientation: 'horizontal', alignH: 'right' }),
      'X',
      measure,
    );
    expect(level?.angle).toBe(0);
    expect(onPane(level)).toEqual([159, 244, 201, 256]);
  });
});
