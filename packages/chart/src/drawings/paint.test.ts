import { describe, expect, it } from 'vitest';
import {
  cutSegment,
  drawField,
  drawText,
  fillArea,
  layoutBlock,
  layoutText,
  markerTextSide,
  strokePath,
  textOn,
  withAlpha,
} from './paint';
import type { TextField } from './textBox';

/** A canvas context that measures text at 6 px a character, as the tests need no more. */
const ctx = {
  font: '',
  save() {},
  restore() {},
  measureText: (text: string) => ({ width: text.length * 6 }),
} as unknown as CanvasRenderingContext2D;

const look = { value: 'Hello', color: '#2962FF', size: 12, bold: false, italic: false };

describe('withAlpha', () => {
  it('gives a color at an opacity, its own opacity kept', () => {
    expect(withAlpha('#2962FF', 0.25)).toBe('rgba(41, 98, 255, 0.25)');
    expect(withAlpha('#2962FF80', 0.5)).toBe('rgba(41, 98, 255, 0.251)');
  });
});

describe('textOn', () => {
  it('writes black on a light label and white on a dark one', () => {
    expect(textOn('#FFEB3B')).toBe('#000000');
    expect(textOn('#2962FF')).toBe('#FFFFFF');
  });
});

describe('layoutText', () => {
  const from = { x: 100, y: 200 };
  const to = { x: 300, y: 200 };

  it('reads left to right whichever way the line was drawn', () => {
    const layout = layoutText(ctx, to, from, look, 'sans-serif', 'left', 'above');
    expect(layout?.origin).toEqual(from);
    expect(layout?.angle).toBe(0);
    // A third of its size in from the left end, its bottom a third above the line.
    expect(layout?.x).toBe(4);
    expect(layout?.top).toBe(-4 - 12);
  });

  it('centres along the line and sits below it for the top alignment', () => {
    const layout = layoutText(ctx, from, to, look, 'sans-serif', 'center', 'below');
    expect(layout?.x).toBe((200 - 30) / 2);
    expect(layout?.top).toBe(4);
    expect(layout?.gap).toBeNull();
  });

  it('leaves a gap in the line for text on it', () => {
    const layout = layoutText(ctx, from, to, look, 'sans-serif', 'right', 'on');
    // 30 px of text ending 4 px in from the right end, and 4 px either side of it.
    expect(layout?.gap).toEqual([
      { x: 100 + 166 - 4, y: 200 },
      { x: 100 + 196 + 4, y: 200 },
    ]);
  });

  it('turns with the line', () => {
    const layout = layoutText(ctx, from, { x: 200, y: 100 }, look, 'sans-serif', 'left', 'above');
    expect(layout?.angle).toBeCloseTo(-Math.PI / 4, 12);
  });

  it('has nothing to lay out for blank text', () => {
    expect(layoutText(ctx, from, to, { ...look, value: ' \n ' }, 'x', 'left', 'on')).toBeNull();
  });

  it('wraps at spaces to the width given, a word longer than that kept whole (D4a)', () => {
    const lay = (value: string, wrap: number | null) =>
      layoutText(ctx, from, to, { ...look, value }, 'x', 'center', 'on', 4, wrap)?.lines;
    // 6 px a character: "one two" is 42 px, "one two three" 78.
    expect(lay('one two three four', 50)).toEqual(['one two', 'three', 'four']);
    expect(lay('extraordinarily long', 30)).toEqual(['extraordinarily', 'long']);
    expect(lay('a b\nc', 100)).toEqual(['a b', 'c']);
    expect(lay('one two three four', null)).toEqual(['one two three four']);
  });
});

describe('strokePath (D4a)', () => {
  /** A context at 2× that keeps the path it's given. */
  function recorder() {
    const path: [string, number, number][] = [];
    const ctx = {
      strokeStyle: '',
      lineWidth: 0,
      lineCap: '',
      lineJoin: '',
      save() {},
      restore() {},
      setLineDash() {},
      beginPath() {},
      closePath: () => path.push(['close', 0, 0]),
      moveTo: (x: number, y: number) => path.push(['move', x, y]),
      lineTo: (x: number, y: number) => path.push(['line', x, y]),
      stroke() {},
      getTransform: () => ({ a: 2, d: 2 }),
    };
    return { ctx: ctx as unknown as CanvasRenderingContext2D, path, raw: ctx };
  }
  const look = { color: '#9C27B0', width: 2, lineStyle: 'solid' as const };
  const points = [
    { x: 10.3, y: 20.2 },
    { x: 50.3, y: 20.2 },
    { x: 50.3, y: 60.7 },
  ];

  it('lays a square one on whole device pixels with square corners, as sharp as the chart', () => {
    const { ctx, path, raw } = recorder();
    strokePath(ctx, points, true, look, true);
    // 2 px is 4 device px: an even width, its edges on whole device pixels.
    expect(path).toEqual([
      ['move', 10.5, 20],
      ['line', 50.5, 20],
      ['line', 50.5, 60.5],
      ['close', 0, 0],
    ]);
    expect(raw.lineJoin).toBe('miter');
    // An odd width in device px is centred on a pixel instead.
    const odd = recorder();
    strokePath(odd.ctx, points.slice(0, 2), false, { ...look, width: 1.5 }, true);
    expect(odd.path[0]).toEqual(['move', 10.25, 20.25]);
  });

  it('keeps a round one where it is, with round joins', () => {
    const { ctx, path, raw } = recorder();
    strokePath(ctx, points, false, look);
    expect(path).toEqual([
      ['move', 10.3, 20.2],
      ['line', 50.3, 20.2],
      ['line', 50.3, 60.7],
    ]);
    expect(raw.lineJoin).toBe('round');
  });
});

describe('cutSegment', () => {
  const segment: [{ x: number; y: number }, { x: number; y: number }] = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
  ];

  it('leaves out the part between the gap’s ends', () => {
    expect(
      cutSegment(segment, [
        { x: 40, y: 0 },
        { x: 60, y: 0 },
      ]),
    ).toEqual([
      [
        { x: 0, y: 0 },
        { x: 40, y: 0 },
      ],
      [
        { x: 60, y: 0 },
        { x: 100, y: 0 },
      ],
    ]);
  });

  it('keeps one piece when the gap runs past an end, none when it covers it all', () => {
    expect(
      cutSegment(segment, [
        { x: 80, y: 0 },
        { x: 120, y: 0 },
      ]),
    ).toEqual([
      [
        { x: 0, y: 0 },
        { x: 80, y: 0 },
      ],
    ]);
    expect(
      cutSegment(segment, [
        { x: -10, y: 0 },
        { x: 110, y: 0 },
      ]),
    ).toEqual([]);
  });
});

describe('fillArea', () => {
  /** A context that writes down the path it's given and the color it's filled with. */
  function recorder() {
    const calls: string[] = [];
    const context = {
      fillStyle: '',
      save() {},
      restore() {},
      beginPath: () => calls.push('begin'),
      moveTo: (x: number, y: number) => calls.push(`move ${x} ${y}`),
      lineTo: (x: number, y: number) => calls.push(`line ${x} ${y}`),
      closePath: () => calls.push('close'),
      fill() {
        calls.push(`fill ${context.fillStyle}`);
      },
    };
    return { calls, context: context as unknown as CanvasRenderingContext2D };
  }

  it('fills the area through its corners in its color at its opacity', () => {
    const { calls, context } = recorder();
    fillArea(
      context,
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 5 },
      ],
      '#2962FF33',
      1,
    );
    expect(calls).toEqual([
      'begin',
      'move 0 0',
      'line 10 0',
      'line 10 5',
      'close',
      'fill rgba(41, 98, 255, 0.2)',
    ]);
  });

  it('fills nothing with fewer than three corners', () => {
    const { calls, context } = recorder();
    fillArea(
      context,
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
      ],
      '#2962FF',
      0.2,
    );
    expect(calls).toEqual([]);
  });
});

describe('layoutBlock (D4c)', () => {
  const at = { x: 400, y: 300 };
  // 'Hello' at 6 px a character: 30 px wide; 12 px lines; padding 4 px.
  it('centres a block over a point, its padded box’s bottom the gap above it', () => {
    const layout = layoutBlock(ctx, at, 'above', 8, look, 'sans-serif');
    expect(layout?.origin).toEqual({ x: 400 - 15, y: 300 - 8 - 12 - 4 });
    expect([layout?.align, layout?.width, layout?.lineHeight]).toEqual(['center', 30, 12]);
    expect(layout?.angle).toBe(0);
  });

  it('centres one under a point, its box’s top the gap below it', () => {
    const layout = layoutBlock(ctx, at, 'below', 20, look, 'sans-serif');
    expect(layout?.origin).toEqual({ x: 385, y: 300 + 20 + 4 });
  });

  it('puts one left or right of a point, centred down, lined up towards it', () => {
    const left = layoutBlock(ctx, at, 'left', 10, look, 'sans-serif');
    expect(left?.origin).toEqual({ x: 400 - 10 - 38 + 4, y: 300 - 10 + 4 });
    expect(left?.align).toBe('right');
    const right = layoutBlock(ctx, at, 'right', 10, look, 'sans-serif');
    expect(right?.origin).toEqual({ x: 400 + 10 + 4, y: 300 - 10 + 4 });
    expect(right?.align).toBe('left');
    // Two lines: as tall again, the widest line setting its width.
    const two = layoutBlock(ctx, at, 'right', 10, { ...look, value: 'Hi\nHello' }, 'sans-serif');
    expect([two?.origin.y, two?.width, two?.lines]).toEqual([300 - 16 + 4, 30, ['Hi', 'Hello']]);
  });

  it('has nothing to lay out for blank text', () => {
    expect(layoutBlock(ctx, at, 'above', 8, { ...look, value: ' \n ' }, 'sans-serif')).toBeNull();
  });

  it('draws each line where its alignment says', () => {
    const drawn: [string, number, number, string][] = [];
    let align = '';
    const canvas = {
      font: '',
      fillStyle: '',
      textBaseline: '',
      save() {},
      restore() {},
      translate() {},
      rotate() {},
      measureText: (text: string) => ({ width: text.length * 6 }),
      get textAlign() {
        return align;
      },
      set textAlign(value: string) {
        align = value;
      },
      fillText(text: string, x: number, y: number) {
        drawn.push([text, x, y, align]);
      },
    } as unknown as CanvasRenderingContext2D;
    const layout = layoutBlock(
      canvas,
      at,
      'above',
      8,
      { ...look, value: 'Hi\nHello' },
      'sans-serif',
    );
    if (layout) drawText(canvas, layout);
    expect(drawn).toEqual([
      ['Hi', 15, 0, 'center'],
      ['Hello', 15, 12, 'center'],
    ]);
  });
});

describe('markerTextSide (D4c)', () => {
  const tail = { x: 100, y: 100 };
  it('puts an Arrow marker’s text away from where it points', () => {
    expect(markerTextSide(tail, { x: 120, y: 300 })).toBe('above');
    expect(markerTextSide(tail, { x: 80, y: -100 })).toBe('below');
    expect(markerTextSide(tail, { x: 300, y: 50 })).toBe('left');
    expect(markerTextSide(tail, { x: -100, y: 150 })).toBe('right');
    expect(markerTextSide(tail, tail)).toBe('right');
  });

  it('turns at the diagonals as TradingView’s two markers show: down-right mostly down, up-right mostly right', () => {
    // Its 2026 image: one 404 px right and 420 down (text over the tail), one 400 right and 383
    // up (text left of it).
    expect(markerTextSide(tail, { x: 504, y: 520 })).toBe('above');
    expect(markerTextSide(tail, { x: 500, y: -283 })).toBe('left');
  });
});

describe('drawField (typing on lines)', () => {
  /** A canvas recording what's drawn, and each turn and move of its frame. */
  const recorder = () => {
    const calls: string[] = [];
    const canvas = {
      font: '',
      fillStyle: '',
      textAlign: '',
      textBaseline: '',
      save: () => calls.push('save'),
      restore: () => calls.push('restore'),
      translate: (x: number, y: number) => calls.push(`translate ${x} ${y}`),
      rotate: (angle: number) => calls.push(`rotate ${angle}`),
      measureText: () => ({ fontBoundingBoxAscent: 11, fontBoundingBoxDescent: 3 }),
      fillText: (text: string, x: number, y: number) => calls.push(`text ${text} ${x} ${y}`),
    };
    return { calls, canvas: canvas as unknown as CanvasRenderingContext2D };
  };
  const field = (change: Partial<TextField> = {}): TextField => ({
    left: 100,
    top: 50,
    width: 30,
    height: 24,
    lines: ['Hello', 'there'],
    lineHeight: 12,
    font: '12px X',
    size: 12,
    color: '#2962FF',
    wrapWidth: null,
    breakWords: false,
    align: 'left',
    placeholder: false,
    box: null,
    gap: null,
    angle: 0,
    pivot: { x: 100, y: 50 },
    ...change,
  });

  it('draws a level field’s lines one under the other, at their baseline', () => {
    const { calls, canvas } = recorder();
    drawField(canvas, field(), 1);
    // Ascent 11 and descent 3 in a 12 px line: the room over them -1, then the ascent, 10 down.
    expect(calls).toEqual(['save', 'text Hello 100 60', 'text there 100 72', 'restore']);
  });

  it('turns a line’s field round its pivot, its lines where they’d be unturned', () => {
    const { calls, canvas } = recorder();
    drawField(canvas, field({ angle: -Math.PI / 2, pivot: { x: 90, y: 80 } }), 1);
    expect(calls).toEqual([
      'save',
      'translate 90 80',
      `rotate ${-Math.PI / 2}`,
      'translate -90 -80',
      'text Hello 100 60',
      'text there 100 72',
      'restore',
    ]);
  });
});
