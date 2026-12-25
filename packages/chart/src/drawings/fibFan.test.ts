import { type DrawingStyle, defaultDrawingStyle } from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import { fanBar, fibFan } from './fibFan';
import type { PriceScale } from './fibs';
import type { Pt } from './geometry';

const SIZE = { width: 1367, height: 700 };
const FAMILY = 'sans-serif';
/** The Help Center's image, in CSS px: eight bars 25.224 px apart, its box's corners. */
const LEFT = 998 / 2.5;
const RIGHT = 1502.5 / 2.5;
const TOP = 397 / 2.5;
const BOTTOM = 1050.5 / 2.5;
/** Its prices as its pane has them: a pixel each, down. */
const scale: PriceScale = { y: (price) => -price, price: (y) => -y };
const xOf = (bar: number) => LEFT + (bar * (RIGHT - LEFT)) / 8;

const draw = (
  change: (style: DrawingStyle) => void = () => {},
  points: Pt[] = [
    { x: LEFT, y: TOP },
    { x: RIGHT, y: BOTTOM },
  ],
  bars = [0, 8],
) => {
  const style = defaultDrawingStyle('fib-speed-resistance-fan');
  change(style);
  const prices = points.map((point) => -point.y);
  return fibFan(points, prices, bars, style, SIZE, scale, xOf, FAMILY, (text) => text.length * 6);
};
/** Its rays: its lines after the grid's fourteen. */
const rays = (parts: ReturnType<typeof draw>) => (parts?.looks ?? []).slice(14);

describe('the bar a fan’s time level is on', () => {
  it('counts from point 2 back to point 1, on whole bars, the other way with Reverse', () => {
    const coeffs = [0, 0.25, 0.382, 0.5, 0.618, 0.75, 1];
    // The Help Center's image: 0.382 of 8 bars on the 3rd, 0.618 on the 5th.
    expect(coeffs.map((coeff) => 8 - fanBar([0, 8], coeff, false))).toEqual([0, 2, 3, 4, 5, 6, 8]);
    expect(coeffs.map((coeff) => fanBar([0, 8], coeff, true))).toEqual([0, 2, 3, 4, 5, 6, 8]);
  });
});

describe('a Fib speed resistance fan', () => {
  it('has its grid where TradingView’s image has it, to half a CSS px', () => {
    const grid = draw()?.looks.slice(0, 14) ?? [];
    const near = (values: number[], device: number[]) => {
      expect(values).toHaveLength(device.length);
      values.forEach((value, i) => {
        expect(Math.abs(value - (device[i] as number) / 2.5)).toBeLessThan(0.5);
      });
    };
    near(
      grid.slice(0, 7).map((line) => line.a.y),
      [1050.5, 886.5, 800.5, 723.5, 646.5, 559.5, 397],
    );
    near(
      grid.slice(7).map((line) => line.a.x),
      [1502.5, 1377, 1313.5, 1251, 1187, 1124, 998],
    );
    expect(grid[0]).toMatchObject({ color: '#153899CC', width: 1, lineStyle: 'solid' });
    // Each across the box alone.
    expect(grid.slice(0, 7).every((line) => line.a.x === LEFT && line.b.x === RIGHT)).toBe(true);
    expect(grid.slice(7).every((line) => line.a.y === TOP && line.b.y === BOTTOM)).toBe(true);
  });

  it('sends rays from point 1 through the box’s far sides, on to the pane’s edge', () => {
    const lines = rays(draw());
    expect(lines).toHaveLength(14);
    expect(lines.every((line) => line.a.x === LEFT && line.a.y === TOP)).toBe(true);
    // 0's is the diagonal, on both sides; 1's the sides at point 1, carried on.
    const slope = (BOTTOM - TOP) / (RIGHT - LEFT);
    for (const line of [lines[0], lines[7]]) {
      expect(((line?.b.y ?? 0) - TOP) / ((line?.b.x ?? 0) - LEFT)).toBeCloseTo(slope);
      expect(line?.b.y).toBeCloseTo(704);
    }
    expect(lines[6]?.b).toEqual({ x: 1371, y: TOP });
    expect(lines[13]?.b).toEqual({ x: LEFT, y: 704 });
    // 0.5's price ray crosses point 2's bar halfway up.
    const half = lines[3];
    const at = TOP + (((half?.b.y ?? 0) - TOP) * (RIGHT - LEFT)) / ((half?.b.x ?? 0) - LEFT);
    expect(at).toBeCloseTo((TOP + BOTTOM) / 2);
    expect(half).toMatchObject({ color: '#4CAF50', width: 2, lineStyle: 'solid' });
  });

  it('is painted grid, labels, then each side’s bands and rays, a band before its own ray', () => {
    const kinds = (draw()?.steps ?? []).map((step) =>
      'line' in step ? 'line' : 'fill' in step ? 'band' : 'text',
    );
    const times = (kind: string, count: number) => Array.from({ length: count }, () => kind);
    const side = ['line', ...times('band line', 6).join(' ').split(' ')];
    expect(kinds).toEqual([...times('line', 14), ...times('text', 28), ...side, ...side]);
    const fills = draw()?.fills ?? [];
    expect(fills.map((fill) => fill.color)).toEqual(
      [0, 1].flatMap(() => ['#FF9800', '#00BCD4', '#4CAF50', '#089981', '#2962FF', '#808080']),
    );
    expect(fills[0]?.opacity).toBeCloseTo(0.2);
  });

  it('labels its four sides, 9 px off the box, centred on their level', () => {
    const labels = draw()?.labels ?? [];
    expect(labels).toHaveLength(28);
    // The price levels' two by two (left, right), then the time levels' (top, bottom).
    const [left, right] = labels.slice(2, 4);
    const y = BOTTOM - (BOTTOM - TOP) / 4;
    expect(left).toMatchObject({ lines: ['0.25'], color: '#FF9800', width: 24, height: 12 });
    expect(left?.left).toBeCloseTo(LEFT - 9 - 24);
    expect(right?.left).toBeCloseTo(RIGHT + 9);
    expect([left?.top, right?.top].map((top) => (top ?? 0) + 6 - y)).toEqual([0, 0]);
    const [top, bottom] = labels.slice(16, 18);
    expect(top?.lines).toEqual(['0.25']);
    expect((top?.left ?? 0) + 12).toBeCloseTo(xOf(6));
    expect(top?.top).toBeCloseTo(TOP - 9 - 12);
    expect(bottom?.top).toBeCloseTo(BOTTOM + 9);
    expect((bottom?.left ?? 0) + 12).toBeCloseTo(xOf(6));
  });

  it('leaves out each side’s labels, the grid and the bands when they’re off', () => {
    expect(draw((style) => (style.labelSides.left = false))?.labels).toHaveLength(21);
    expect(
      draw((style) => {
        style.labelSides = { left: false, right: false, top: false, bottom: false };
      })?.labels,
    ).toEqual([]);
    expect(draw((style) => (style.grid.visible = false))?.looks).toHaveLength(14);
    expect(draw((style) => (style.fill.on = false))?.fills).toEqual([]);
  });

  it('hides price and time levels each by their own list', () => {
    const parts = draw((style) => {
      for (const level of style.timeLevels) level.visible = false;
    });
    expect(parts?.looks).toHaveLength(14);
    expect(parts?.labels).toHaveLength(14);
    expect(parts?.fills).toHaveLength(6);
  });

  it('counts from point 1 with Reverse', () => {
    const grid = draw((style) => (style.fib.reverse = true))?.looks.slice(0, 14) ?? [];
    expect(grid[0]?.a.y).toBeCloseTo(TOP);
    expect(grid[6]?.a.y).toBeCloseTo(BOTTOM);
    expect(grid[1]?.a.y).toBeCloseTo(TOP + (BOTTOM - TOP) / 4);
    expect(grid[7]?.a.x).toBeCloseTo(LEFT);
    expect(grid[8]?.a.x).toBeCloseTo(xOf(2));
  });

  it('gives every ray the drawing’s one thickness and style', () => {
    const lines = rays(
      draw((style) => {
        style.width = 3;
        style.lineStyle = 'dashed';
      }),
    );
    expect(lines.every((line) => line.width === 3 && line.lineStyle === 'dashed')).toBe(true);
  });

  it('draws no ray without a way to run: both points on one bar, or one point', () => {
    const flat = draw(
      undefined,
      [
        { x: LEFT, y: TOP },
        { x: LEFT, y: BOTTOM },
      ],
      [0, 0],
    );
    // The price level at 1 is point 1 itself.
    expect(rays(flat)).toHaveLength(13);
    expect(draw(undefined, [{ x: LEFT, y: TOP }], [0])).toBeNull();
  });
});
