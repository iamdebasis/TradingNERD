import { describe, expect, it } from 'vitest';
import {
  cutSegment,
  drawField,
  drawLabelBox,
  drawMark,
  drawRangeLabel,
  fillArea,
  fillBand,
  markerTextSide,
  strokeCurve,
  strokeDots,
  strokeLevel,
  strokePath,
  textOn,
  withAlpha,
} from './paint';
import { plainField, type TextField } from './textBox';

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

describe('strokeLevel (D7a)', () => {
  /** A context that keeps its clips' boxes, each with its rule, its dashes and its strokes. */
  function recorder() {
    const calls: string[] = [];
    let boxes: number[][] = [];
    const ctx = {
      strokeStyle: '',
      lineWidth: 0,
      lineCap: '',
      save: () => calls.push('save'),
      restore: () => calls.push('restore'),
      setLineDash: (dash: number[]) => calls.push(`dash ${dash.join(' ')}`),
      beginPath() {
        boxes = [];
      },
      rect: (...box: number[]) => boxes.push(box),
      clip: (rule: string) =>
        calls.push(`clip ${rule} ${boxes.map((box) => box.join(' ')).join(' | ')}`),
      moveTo: (x: number, y: number) => calls.push(`from ${x} ${y}`),
      lineTo: (x: number, y: number) => calls.push(`to ${x} ${y}`),
      stroke: () => calls.push('stroke'),
      getTransform: () => ({ a: 1, d: 1 }),
    };
    return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
  }
  const line = [
    { x: 100, y: 300 },
    { x: 500, y: 300 },
  ] as const;
  const look = { color: '#4CAF50', width: 2, lineStyle: 'solid' as const };

  it('draws the whole line with nothing written on it', () => {
    const { ctx, calls } = recorder();
    strokeLevel(ctx, line, look, []);
    expect(calls).toEqual(['save', 'dash ', 'from 100 300', 'to 500 300', 'stroke', 'restore']);
  });

  it('leaves out each gap by a clip of its own, so two that overlap are both left out', () => {
    const { ctx, calls } = recorder();
    const gaps = [
      { left: 280, top: 290, right: 320, bottom: 310 },
      { left: 300, top: 290, right: 360, bottom: 310 },
    ];
    strokeLevel(ctx, line, { ...look, lineStyle: 'dashed', dash: [5, 6] }, gaps);
    // Everything round the line but the gap, 2 px (its width) past it each side.
    expect(calls).toEqual([
      'save',
      'clip evenodd 98 298 404 4 | 280 290 40 20',
      'clip evenodd 98 298 404 4 | 300 290 60 20',
      'save',
      'dash 10 12',
      'from 100 300',
      'to 500 300',
      'stroke',
      'restore',
      'restore',
    ]);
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

  it('lines a block’s lines up at its centre or its right, on their baseline (§11 item 302)', () => {
    // An Arrow mark's text, centred under its tip, and an Arrow marker's left of its tail, lined
    // up towards it: each line where its alignment puts it, 10 px down from its line's top.
    for (const [align, x] of [
      ['center', 115],
      ['right', 130],
    ] as const) {
      const { calls, canvas } = recorder();
      drawField(canvas, field({ align }), 1);
      expect(calls).toEqual(['save', `text Hello ${x} 60`, `text there ${x} 72`, 'restore']);
      expect(canvas.textAlign).toBe(align);
      expect(canvas.textBaseline).toBe('alphabetic');
    }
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

describe('drawRangeLabel (D6a)', () => {
  /** A context at 2× that writes down its fills, with their shadow, and its text. */
  function recorder() {
    const calls: string[] = [];
    const ctx = {
      fillStyle: '',
      font: '',
      textAlign: '',
      textBaseline: '',
      shadowColor: 'transparent',
      shadowBlur: 0,
      shadowOffsetY: 0,
      getTransform: () => ({ a: 2, d: 2 }),
      save() {},
      restore() {},
      setLineDash() {},
      beginPath() {},
      roundRect: (x: number, y: number, w: number, h: number, r: number) =>
        calls.push(`roundRect ${x} ${y} ${w} ${h} ${r}`),
      fill() {
        calls.push(
          `fill ${ctx.fillStyle} ${ctx.shadowColor} ${ctx.shadowBlur} ${ctx.shadowOffsetY}`,
        );
      },
      fillText(text: string, x: number, y: number) {
        calls.push(`text ${text} ${x} ${y} ${ctx.fillStyle} ${ctx.textAlign} ${ctx.shadowColor}`);
      },
    };
    return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
  }
  const layout = {
    left: 10,
    top: 20,
    width: 60,
    height: 25,
    rows: [{ text: '52 bars, 364d', x: 40, y: 32.5 }],
  };

  it('fills its rounded box with a shadow scaled to the canvas, its rows centred over it', () => {
    const { ctx, calls } = recorder();
    const look = { font: '12px x', color: '#FFFFFF', background: '#2E2E2E', shadow: true };
    drawRangeLabel(ctx, layout, look);
    expect(calls).toEqual([
      'roundRect 10 20 60 25 4',
      'fill #2E2E2E rgba(0, 0, 0, 0.2) 8 2',
      'text 52 bars, 364d 40 32.5 #FFFFFF center transparent',
    ]);
  });

  it('draws its rows alone with its background off, no shadow without one asked', () => {
    const { ctx, calls } = recorder();
    drawRangeLabel(ctx, layout, {
      font: '12px x',
      color: '#2962FF',
      background: null,
      shadow: true,
    });
    expect(calls).toEqual(['text 52 bars, 364d 40 32.5 #2962FF center transparent']);
    const plain = recorder();
    const look = { font: '12px x', color: '#FFFFFF', background: '#2962FF', shadow: false };
    drawRangeLabel(plain.ctx, layout, look);
    expect(plain.calls[1]).toBe('fill #2962FF transparent 0 0');
  });
});

describe('a curve and the band between two (D7d)', () => {
  /** A context that writes down what it's told. */
  function recorder() {
    const calls: string[] = [];
    const ctx = {
      strokeStyle: '',
      fillStyle: '',
      lineWidth: 0,
      lineCap: '',
      lineJoin: '',
      lineDashOffset: 0,
      save() {},
      restore() {},
      beginPath: () => calls.push('begin'),
      closePath: () => calls.push('close'),
      setLineDash: (dash: number[]) => calls.push(`dash ${dash.join(' ')}`),
      moveTo: (x: number, y: number) => calls.push(`move ${x} ${y}`),
      lineTo: (x: number, y: number) => calls.push(`line ${x} ${y}`),
      bezierCurveTo: (...at: number[]) => calls.push(`curve ${at.join(' ')}`),
      stroke: () => calls.push(`stroke ${ctx.strokeStyle} ${ctx.lineWidth} +${ctx.lineDashOffset}`),
      fill: (rule: string) => calls.push(`fill ${ctx.fillStyle} ${rule}`),
    };
    return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
  }
  const by: [{ x: number; y: number }, { x: number; y: number }] = [
    { x: 1, y: 2 },
    { x: 3, y: 4 },
  ];
  const run = { from: { x: 0, y: 0 }, pieces: [{ to: { x: 5, y: 6 }, by }], closed: false };

  it('draws each part that shows with its dashes where the whole curve’s would be', () => {
    const { ctx, calls } = recorder();
    const look = {
      color: '#2962FF',
      width: 2,
      lineStyle: 'dashed' as const,
      dash: [5, 6] as const,
    };
    strokeCurve(
      ctx,
      [
        { ...run, before: 0 },
        { ...run, before: 321.5, closed: true },
      ],
      look,
    );
    expect(calls).toEqual([
      'dash 10 12',
      ...['begin', 'move 0 0', 'curve 1 2 3 4 5 6', 'stroke #2962FF 2 +0'],
      ...['begin', 'move 0 0', 'curve 1 2 3 4 5 6', 'close', 'stroke #2962FF 2 +321.5'],
    ]);
  });

  it('fills what’s between two edges in one go, the inner one’s inside left out', () => {
    const { ctx, calls } = recorder();
    const inner = { from: { x: 9, y: 9 }, pieces: [{ to: { x: 8, y: 7 } }], closed: true };
    fillBand(ctx, [{ ...run, closed: true }, inner], '#2962FF', 0.2);
    expect(calls).toEqual([
      ...['begin', 'move 0 0', 'curve 1 2 3 4 5 6', 'close'],
      ...['move 9 9', 'line 8 7', 'close'],
      'fill rgba(41, 98, 255, 0.2) evenodd',
    ]);
  });
});

describe('a chart pattern’s dotted line and label (D8a)', () => {
  /** A context at a scale that writes down what it's told. */
  function recorder(scale: number) {
    const calls: string[] = [];
    const ctx = {
      strokeStyle: '',
      fillStyle: '',
      font: '',
      textAlign: '',
      textBaseline: '',
      lineWidth: 0,
      lineCap: '',
      lineDashOffset: 0,
      getTransform: () => ({ a: scale, d: scale }),
      save() {},
      restore() {},
      beginPath() {},
      setLineDash: (dash: number[]) => calls.push(`dash ${dash.join(' ')}`),
      moveTo: (x: number, y: number) => calls.push(`move ${x} ${y}`),
      lineTo: (x: number, y: number) => calls.push(`line ${x} ${y}`),
      stroke: () => {
        const { strokeStyle, lineWidth, lineCap, lineDashOffset } = ctx;
        calls.push(`stroke ${strokeStyle} ${lineWidth} ${lineCap} +${lineDashOffset}`);
      },
      roundRect: (...at: number[]) => calls.push(`roundRect ${at.join(' ')}`),
      fill: () => calls.push(`fill ${ctx.fillStyle}`),
      fillText(text: string, x: number, y: number) {
        const { font, fillStyle, textAlign, textBaseline } = ctx;
        calls.push(`text ${text} ${x} ${y} ${font} ${fillStyle} ${textAlign} ${textBaseline}`);
      },
    };
    return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
  }
  const line = {
    a: { x: 3, y: 4 },
    b: { x: 33, y: 44 },
    color: '#089981',
    width: 2,
    lineStyle: 'dotted' as const,
  };

  it('has square dots as long as it’s wide, twice that apart, counted from its own start', () => {
    const { ctx, calls } = recorder(2);
    strokeDots(ctx, { line, start: 20 });
    strokeDots(ctx, { line, start: -20 });
    strokeDots(ctx, { line: { ...line, width: 1 }, start: 0 });
    const drawn = ['move 3 4', 'line 33 44'];
    expect(calls).toEqual([
      ...['dash 2 4', ...drawn, 'stroke #089981 2 butt +2'],
      ...['dash 2 4', ...drawn, 'stroke #089981 2 butt +4'],
      ...['dash 1 2', ...drawn, 'stroke #089981 1 butt +0'],
    ]);
  });

  it('has its box on whole device pixels, 4 px round, its text centred, 0.375 of its size down', () => {
    const box = { left: 100.3, top: 50.2, right: 116.3, bottom: 70.2 };
    const place = { left: 104.3, top: 54.2, width: 8 };
    const field = { ...plainField('A', place, '12px x', 12, '#FFFFFF'), box };
    const { ctx, calls } = recorder(2);
    drawLabelBox(ctx, { field, color: '#2962FF' });
    // From 100.5, 50 to 116.5, 70: its text's feet 14.5 px down it, as TradingView's image has it.
    expect(calls.slice(1)).toEqual([
      'roundRect 100.5 50 16 20 4',
      'fill #2962FF',
      'text A 108.5 64.5 12px x #FFFFFF center alphabetic',
    ]);
    const none = recorder(2);
    drawLabelBox(none.ctx, { field: { ...field, box: null }, color: '#2962FF' });
    expect(none.calls).toEqual([]);
  });
});

describe('an Elliott wave’s number or letter (D8b)', () => {
  /** A context at a scale that writes down what it's told. */
  function recorder(scale: number) {
    const calls: string[] = [];
    const ctx = {
      strokeStyle: '',
      fillStyle: '',
      font: '',
      textAlign: '',
      textBaseline: '',
      lineWidth: 0,
      getTransform: () => ({ a: scale, d: scale }),
      save() {},
      restore() {},
      beginPath() {},
      setLineDash() {},
      arc: (...to: number[]) => calls.push(`arc ${to.slice(0, 3).join(' ')}`),
      stroke: () => calls.push(`stroke ${ctx.strokeStyle} ${ctx.lineWidth}`),
      fillText(text: string, x: number, y: number) {
        const { font, fillStyle, textAlign, textBaseline } = ctx;
        calls.push(`text ${text} ${x} ${y} ${font} ${fillStyle} ${textAlign} ${textBaseline}`);
      },
    };
    return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
  }
  const field = plainField('(3)', { left: 90, top: 70.3, width: 21 }, '18px x', 18, '#3D85C6');

  it('stands 0.36 of its size under its middle: 6.5 px at 18, as TradingView’s', () => {
    const { ctx, calls } = recorder(2);
    drawMark(ctx, { field, start: false });
    // Its middle at 79.3: 6.48 px over its foot, 13 device px on a Mac's screen.
    expect(calls).toEqual(['text (3) 100.5 85.78 18px x #3D85C6 center alphabetic']);
  });

  it('has its circle 1 px wide inside a square on whole device pixels, its text in its middle', () => {
    // 22 px across, from 89.4 and 68.4: at 2 device px to one, from 89.5 and 68.5.
    const box = { left: 89.4, top: 68.4, right: 111.4, bottom: 90.4 };
    const { ctx, calls } = recorder(2);
    drawMark(ctx, { field: { ...field, lines: ['3'], box }, start: false });
    expect(calls).toEqual([
      'arc 100.5 79.5 10.5',
      'stroke #3D85C6 1',
      'text 3 100.5 85.98 18px x #3D85C6 center alphabetic',
    ]);
  });
});
