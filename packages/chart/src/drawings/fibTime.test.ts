import { type DrawingStyle, defaultDrawingStyle } from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import type { FibLevel } from './fibs';
import { fibTimeParts, timeLevelBar, timeLevelTexts } from './fibTime';

const SIZE = { width: 1400, height: 600 };
/** A chart whose bars are this far apart, its bar 0 at `from`. */
const chart = (from: number, bar: number) => (index: number) => from + index * bar;

const zone = (change: (style: DrawingStyle) => void = () => {}) => {
  const style = defaultDrawingStyle('fib-time-zone');
  change(style);
  return style;
};
const time = (change: (style: DrawingStyle) => void = () => {}) => {
  const style = defaultDrawingStyle('trend-based-fib-time');
  change(style);
  return style;
};

describe('the bar a time tool’s level is on', () => {
  it('counts a time zone’s from point 1, the bars to point 2 its unit', () => {
    const at = (coeff: number) => timeLevelBar('fib-time-zone', [100, 111], coeff);
    expect([0, 1, 2, 3, 5, 8, 13, 89].map(at)).toEqual([100, 111, 122, 133, 155, 188, 243, 1079]);
  });

  it('puts a time zone’s level between whole ones on the nearest bar (326 weeks, 2021)', () => {
    // TradingView's community chart n5i4GK0M: 0.382 on the 125th bar and 0.618 on the 201st.
    const at = (coeff: number) => timeLevelBar('fib-time-zone', [0, 326], coeff);
    expect([at(0.382), at(0.618)]).toEqual([125, 201]);
  });

  it('counts a trend-based time’s from point 3, point 1 to point 2 its unit (36 bars)', () => {
    // The Help Center's image: every line on a whole bar.
    const at = (coeff: number) => timeLevelBar('trend-based-fib-time', [10, 46, 60], coeff);
    expect(
      [0, 0.382, 0.618, 1, 1.382, 1.618, 2, 2.382, 2.618, 3].map((c) => (at(c) as number) - 60),
    ).toEqual([0, 14, 22, 36, 50, 58, 72, 86, 94, 108]);
  });

  it('runs to the left when the points go right to left', () => {
    expect(timeLevelBar('fib-time-zone', [50, 40], 3)).toBe(20);
    expect(timeLevelBar('trend-based-fib-time', [50, 40, 45], 2)).toBe(25);
  });

  it('has none before the points it needs, nor from points 1 and 2 on one bar', () => {
    expect(timeLevelBar('fib-time-zone', [5], 1)).toBeNull();
    expect(timeLevelBar('trend-based-fib-time', [5, 9], 1)).toBeNull();
    expect(timeLevelBar('trend-based-fib-time', [5, 5, 9], 1)).toBeNull();
    // A time zone's unit is nothing then: every line on the one bar.
    expect(timeLevelBar('fib-time-zone', [5, 5], 8)).toBe(5);
  });
});

describe('a time tool as drawn', () => {
  // The Help Center's time zone, in CSS px: bars 5.76 px apart, 11 between its points.
  const x = chart(409.2, 5.76);
  const points = [
    { x: x(0), y: 400 },
    { x: x(11), y: 200 },
  ];

  it('draws a time zone’s levels down the whole pane, each in its own look', () => {
    const parts = fibTimeParts('fib-time-zone', points, [0, 11], zone(), SIZE, x);
    const measured = [1023, 1181, 1339, 1498, 1815, 2290, 3082].map((device) => device / 2.5);
    expect(parts?.looks).toHaveLength(11);
    parts?.looks.slice(0, 7).forEach((look, i) => {
      expect(Math.abs(look.a.x - (measured[i] as number))).toBeLessThan(0.6);
      expect(look.b.x).toBe(look.a.x);
      expect([look.a.y, look.b.y]).toEqual([-4, 604]);
    });
    expect(parts?.looks[0]).toMatchObject({ color: '#808080', width: 2, lineStyle: 'solid' });
    expect(parts?.looks[1]).toMatchObject({ color: '#2962FF', coeff: 1, level: 1 });
    const own = zone((style) => {
      Object.assign(style.levels[2] as object, { width: 4, lineStyle: 'dotted' });
    });
    const styled = fibTimeParts('fib-time-zone', points, [0, 11], own, SIZE, x)?.looks ?? [];
    expect(styled.slice(1, 4).map((look) => `${look.width} ${look.lineStyle}`)).toEqual([
      '2 solid',
      '4 dotted',
      '2 solid',
    ]);
    // Its line from point 1 to point 2, and no bands until the Background is on.
    expect(parts?.lines).toHaveLength(1);
    expect(parts?.fills).toEqual([]);
    expect(parts?.handles.map((handle) => handle.point)).toEqual([0, 1]);
  });

  it('fills between consecutive shown levels in the later one’s color, line to line', () => {
    const style = zone((each) => {
      each.fill.on = true;
      each.levels.forEach((level, i) => {
        level.visible = [0, 1, 3].includes(i);
      });
      (each.levels[3] as { color: string }).color = '#FF0000';
    });
    const parts = fibTimeParts('fib-time-zone', points, [0, 11], style, SIZE, x);
    expect(parts?.fills.map((fill) => [fill.color, fill.points[0]?.x, fill.points[2]?.x])).toEqual([
      ['#2962FF', x(0), x(11)],
      ['#FF0000', x(11), x(33)],
    ]);
    expect(parts?.fills[0]?.opacity).toBeCloseTo(0.2);
    expect(parts?.fillsTakeClicks).toBe(false);
  });

  it('draws a trend-based time’s trend line alone until its third point is down', () => {
    const three = [...points, { x: x(20), y: 300 }];
    const two = fibTimeParts('trend-based-fib-time', points, [0, 11], time(), SIZE, x);
    expect([two?.lines.length, two?.looks.length, two?.fills.length]).toEqual([1, 0, 0]);
    const all = fibTimeParts('trend-based-fib-time', three, [0, 11, 20], time(), SIZE, x);
    // Ten of its eleven levels shown (0.5 is off), nine bands between them.
    expect([all?.lines.length, all?.looks.length, all?.fills.length]).toEqual([2, 10, 9]);
    expect(all?.looks[0]?.a.x).toBe(x(20));
    // Off, its trend line goes; its levels stay.
    const off = time((style) => {
      style.lineVisible = false;
    });
    const bare = fibTimeParts('trend-based-fib-time', three, [0, 11, 20], off, SIZE, x);
    expect([bare?.lines.length, bare?.looks.length]).toEqual([0, 10]);
  });

  it('leaves out what can’t be placed, and keeps far bars within a canvas’ reach', () => {
    const none = fibTimeParts('fib-time-zone', points, [0, 11], zone(), SIZE, () => null);
    expect([none?.looks.length, none?.levels.length]).toEqual([0, 0]);
    const far = fibTimeParts('fib-time-zone', points, [0, 90_000], zone(), SIZE, x);
    expect(far?.looks.every((look) => Math.abs(look.a.x) <= 100_000)).toBe(true);
    expect(fibTimeParts('fib-time-zone', points.slice(0, 1), [0], zone(), SIZE, x)).toBeNull();
  });
});

describe('a time tool’s labels', () => {
  const level: FibLevel = {
    index: 4,
    coeff: 0.618,
    price: null,
    color: '#4CAF50',
    ends: [
      { x: 500, y: -4 },
      { x: 500, y: 604 },
    ],
    extendLeft: false,
    extendRight: false,
  };
  const texts = (
    labelH: 'left' | 'center' | 'right',
    labelV: 'top' | 'middle' | 'bottom',
    width = 2,
  ) =>
    timeLevelTexts(
      level,
      width,
      { showLevels: true, labelH, labelV },
      SIZE,
      'sans-serif',
      () => 30,
    );

  it('sit right of their line at the pane’s foot, 4 px and the line’s width off', () => {
    const { label, text, gaps } = texts('right', 'bottom');
    expect(label).toMatchObject({
      lines: ['0.618'],
      left: 506,
      // Its line box 4 px over the pane's end: a digit's foot 6 px over it.
      top: 584,
      width: 30,
      height: 12,
      color: '#4CAF50',
      font: '12px sans-serif',
    });
    expect([text, gaps]).toEqual([null, []]);
    expect(texts('right', 'bottom', 1).label?.left).toBe(505);
  });

  it('go left of it, and to the pane’s top and middle', () => {
    expect(texts('left', 'top').label).toMatchObject({ left: 464, top: 4 });
    expect(texts('left', 'middle').label).toMatchObject({ left: 464, top: 294 });
  });

  it('cut the line where they’re centred on it, down to the pane’s end', () => {
    const { label, gaps } = texts('center', 'bottom');
    expect(label).toMatchObject({ left: 485, top: 584 });
    expect(gaps).toEqual([{ left: 481, top: 580, right: 519, bottom: 600 }]);
    expect(texts('left', 'bottom').gaps).toEqual([]);
  });

  it('write nothing with Labels off', () => {
    const off = { showLevels: false, labelH: 'center', labelV: 'top' } as const;
    expect(timeLevelTexts(level, 2, off, SIZE, 'sans-serif', () => 30)).toEqual({
      label: null,
      text: null,
      gaps: [],
    });
  });
});
