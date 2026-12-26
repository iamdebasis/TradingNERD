import { type DrawingStyle, defaultDrawingStyle } from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import type { PriceScale } from './fibs';
import { gannBox } from './gannBox';
import type { Pt } from './geometry';

/** The Help Center's image is 3,406 × 1,956 device px, 2.5 to a CSS px: 58 bars, its corners. */
const SIZE = { width: 1362, height: 782 };
const LEFT = 1187.5 / 2.5;
const RIGHT = 2578.5 / 2.5;
const TOP = 340 / 2.5;
const BOTTOM = 1567.5 / 2.5;
/** Its prices as its pane has them: a pixel each, down. */
const scale: PriceScale = { y: (price) => -price, price: (y) => -y };
const xOf = (bar: number) => LEFT + (bar * (RIGHT - LEFT)) / 58;

const draw = (
  change: (style: DrawingStyle) => void = () => {},
  points: Pt[] = [
    { x: LEFT, y: TOP },
    { x: RIGHT, y: BOTTOM },
  ],
  bars = [0, 58],
) => {
  const style = defaultDrawingStyle('gann-box');
  change(style);
  const prices = points.map((point) => -point.y);
  const text = (value: string) => value.length * 6;
  const parts = gannBox(points, prices, bars, style, SIZE, scale, xOf, 'sans', text);
  if (!parts) throw new Error('nothing drawn');
  return { ...parts, labels: parts.labels ?? [], steps: parts.steps ?? [] };
};
const near = (values: number[], device: number[]) => {
  expect(values).toHaveLength(device.length);
  values.forEach((value, i) => {
    expect(Math.abs(value - (device[i] as number) / 2.5)).toBeLessThan(0.75);
  });
};

describe('a Gann box', () => {
  it('has its lines where TradingView’s image has them, from point 1, times on whole bars', () => {
    const { looks } = draw();
    const price = looks.slice(0, 7);
    const time = looks.slice(7);
    near(
      price.map((line) => line.a.y),
      [340, 647.6, 809.5, 954.5, 1098.5, 1260.5, 1567.5],
    );
    near(
      time.map((line) => line.a.x),
      [1187.5, 1548.7, 1716.6, 1884.5, 2051.5, 2243.5, 2578.5],
    );
    // 0.25 of 58 bars is 14.5, on the 15th; 0.382's 22.156 on the 22nd.
    expect(time.slice(1, 3).map((line) => line.a.x)).toEqual([
      expect.closeTo(xOf(15)),
      expect.closeTo(xOf(22)),
    ]);
    expect(price.every((line) => line.a.x === LEFT && line.b.x === RIGHT)).toBe(true);
    expect(time.every((line) => line.a.y === TOP && line.b.y === BOTTOM)).toBe(true);
    expect(looks.every((line) => line.width === 2 && line.lineStyle === 'solid')).toBe(true);
    expect([price[1]?.list, price[1]?.level, time[1]?.list, time[1]?.level]).toEqual([
      'levels',
      1,
      'timeLevels',
      1,
    ]);
  });

  it('counts from point 1 whichever way it’s drawn, and from point 2 with Reverse', () => {
    const flipped = [
      { x: RIGHT, y: BOTTOM },
      { x: LEFT, y: TOP },
    ];
    const back = draw(() => {}, flipped, [58, 0]);
    expect(back.looks[0]?.a.y).toBe(BOTTOM);
    expect(back.looks[7]?.a.x).toBe(RIGHT);
    const reversed = draw((style) => {
      style.fib.reverse = true;
    });
    expect(reversed.looks[0]?.a.y).toBe(BOTTOM);
    expect(reversed.looks[7]?.a.x).toBe(RIGHT);
    // 0.25 counted from point 2: 43.5, up to the 44th bar.
    expect(reversed.looks[8]?.a.x).toBeCloseTo(xOf(44));
    expect(reversed.handles.slice(0, 2)).toMatchObject([
      { x: LEFT, y: TOP },
      { x: RIGHT, y: BOTTOM },
    ]);
  });

  it('is painted band then line, the prices first, the times over them, the labels last', () => {
    const { steps, fills } = draw();
    const kinds = steps.map((step) => Object.keys(step)[0]);
    const side = ['line', ...Array.from({ length: 6 }, () => ['fill', 'line']).flat()];
    expect(kinds).toEqual([...side, ...side, ...Array.from({ length: 28 }, () => 'text')]);
    // Each band is its later level's color, from the level before it, at 20%.
    expect(fills.map((fill) => fill.color)).toEqual(
      Array.from({ length: 2 }, () => [
        '#FF9800',
        '#00BCD4',
        '#4CAF50',
        '#089981',
        '#2962FF',
        '#808080',
      ]).flat(),
    );
    expect(fills.every((fill) => Math.abs(fill.opacity - 0.2) < 0.001)).toBe(true);
    const [first] = fills;
    const ys = first?.points.map((point) => point.y) ?? [];
    expect([Math.min(...ys), Math.max(...ys)]).toEqual([
      TOP,
      expect.closeTo(TOP + (BOTTOM - TOP) / 4),
    ]);
  });

  it('has two backgrounds, one between prices, one between times, a click on either taking it', () => {
    const none = draw((style) => {
      style.fill.on = false;
    });
    expect(none.fills).toHaveLength(6);
    expect(none.fills[0]?.points[0]).toEqual({ x: LEFT, y: TOP });
    expect(none.fills[0]?.points[2]?.y).toBe(BOTTOM);
    const faint = draw((style) => {
      style.gann.timeFill = { on: true, color: '#00000080' };
    });
    expect(faint.fills[0]?.opacity).toBeCloseTo(0.2);
    expect(faint.fills[6]?.opacity).toBeCloseTo(0.5, 2);
    expect(faint.fillsTakeClicks).toBe(true);
    const off = draw((style) => {
      style.fill.on = false;
      style.gann.timeFill.on = false;
    });
    expect(off.fills).toEqual([]);
  });

  it('bridges a hidden level: the next one’s band from the last shown', () => {
    const { fills, looks, labels } = draw((style) => {
      const [, quarter] = style.levels;
      if (quarter) quarter.visible = false;
    });
    expect(looks).toHaveLength(13);
    expect(labels).toHaveLength(26);
    expect(fills[0]).toMatchObject({ color: '#00BCD4' });
    expect(fills[0]?.points[0]?.y).toBe(TOP);
  });

  it('writes each level at its sides where TradingView’s image does, in its color', () => {
    const { labels } = draw();
    const [left, right] = labels.slice(2, 4);
    // 0.25's: 9 px off the side, the digits' own margin more; its line of text centred 1 px down.
    expect(left?.lines).toEqual(['0.25']);
    expect(left?.color).toBe('#FF9800');
    expect((left?.left ?? 0) + (left?.width ?? 0)).toBeCloseTo(LEFT - 9);
    expect(right?.left).toBeCloseTo(RIGHT + 9);
    expect(right?.top).toBeCloseTo(TOP + (BOTTOM - TOP) / 4 - 6 + 1);
    const [top, bottom] = labels.slice(16, 18);
    // Each over and under its line's middle.
    const middle = (label?: { left: number; width: number }) =>
      (label?.left ?? 0) + (label?.width ?? 0) / 2;
    expect([middle(top), middle(bottom)]).toEqual([
      expect.closeTo(xOf(15)),
      expect.closeTo(xOf(15)),
    ]);
    expect([top?.lines, bottom?.lines]).toEqual([['0.25'], ['0.25']]);
    // The digits' foot 10 px down its line of 12: 7.6 px over the top side; 19 under the bottom.
    expect((top?.top ?? 0) + 10).toBeCloseTo(TOP - 7.6);
    expect((bottom?.top ?? 0) + 10).toBeCloseTo(BOTTOM + 19);
    const some = draw((style) => {
      style.labelSides = { left: false, right: true, top: false, bottom: false };
    });
    expect(some.labels).toHaveLength(7);
    expect(some.labels.every((label) => label.left > RIGHT)).toBe(true);
    // Each side by its own checkbox alone.
    const under = draw((style) => {
      style.labelSides = { left: false, right: false, top: false, bottom: true };
    });
    expect(under.labels).toHaveLength(7);
    expect(under.labels.every((label) => label.top > BOTTOM)).toBe(true);
  });

  it('draws every corner’s rays with Angles on: to each level on the two sides away from it', () => {
    const { looks, steps } = draw((style) => {
      style.gann.angles = { on: true, color: '#9C9C9C' };
      style.width = 1;
      style.lineStyle = 'dotted';
    });
    const rays = looks.slice(14);
    expect(rays).toHaveLength(56);
    expect(rays.every((ray) => ray.color === '#9C9C9C' && ray.level === undefined)).toBe(true);
    expect(rays.every((ray) => ray.width === 1 && ray.lineStyle === 'dotted')).toBe(true);
    // Over everything else.
    expect(steps.slice(-56).every((step) => 'line' in step)).toBe(true);
    const from = (x: number, y: number) => rays.filter((ray) => ray.a.x === x && ray.a.y === y);
    for (const [x, y] of [
      [LEFT, TOP],
      [LEFT, BOTTOM],
      [RIGHT, TOP],
      [RIGHT, BOTTOM],
    ] as const) {
      const own = from(x, y);
      expect(own).toHaveLength(14);
      expect(own.slice(0, 7).every((ray) => ray.b.x === LEFT + RIGHT - x)).toBe(true);
      expect(own.slice(7).every((ray) => Math.abs(ray.b.y - (TOP + BOTTOM - y)) < 1e-9)).toBe(true);
    }
    // A hidden level has none.
    const fewer = draw((style) => {
      style.gann.angles.on = true;
      for (const level of style.timeLevels) level.visible = false;
    });
    expect(fewer.looks).toHaveLength(7 + 28);
  });

  it('has a handle at each corner, its two points first', () => {
    const { handles } = draw();
    expect(handles).toEqual([
      { x: LEFT, y: TOP, point: 0, square: false },
      { x: RIGHT, y: BOTTOM, point: 1, square: false },
      { x: RIGHT, y: TOP, point: 2, square: false },
      { x: LEFT, y: BOTTOM, point: 3, square: false },
    ]);
  });

  it('cuts its bands to the pane, and has none with both points on one bar', () => {
    const wide = draw(() => {}, [
      { x: -5000, y: -900 },
      { x: 9000, y: 4000 },
    ]);
    for (const { points } of wide.fills) {
      for (const { x, y } of points) {
        expect(x >= -4 && x <= SIZE.width + 4 && y >= -4 && y <= SIZE.height + 4).toBe(true);
      }
    }
    const flat = draw(
      () => {},
      [
        { x: LEFT, y: TOP },
        { x: LEFT, y: BOTTOM },
      ],
      [0, 0],
    );
    expect(flat.fills).toEqual([]);
    expect(flat.looks).toHaveLength(14);
  });
});
