import { type DrawingStyle, defaultDrawingStyle } from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import { gannFan } from './gannFan';
import type { Pt } from './geometry';

const SIZE = { width: 1000, height: 700 };
const P1 = { x: 100, y: 100 };
const P2 = { x: 900, y: 500 };

const draw = (change: (style: DrawingStyle) => void = () => {}, points: Pt[] = [P1, P2]) => {
  const style = defaultDrawingStyle('gann-fan');
  change(style);
  const parts = gannFan(points, style, SIZE, 'sans', (text) => text.length * 6);
  if (!parts) throw new Error('nothing drawn');
  return { ...parts, labels: parts.labels ?? [], steps: parts.steps ?? [] };
};

describe('a Gann fan', () => {
  it('sends its nine rays from point 1, 1/1 through point 2, on to the pane’s edge', () => {
    const { looks, handles } = draw();
    expect(looks).toHaveLength(9);
    expect(looks.every((line) => line.a.x === 100 && line.a.y === 100)).toBe(true);
    // How steep each is, over 1/1's half a pixel down a pixel along.
    const steep = looks.map((line) => (2 * (line.b.y - line.a.y)) / (line.b.x - line.a.x));
    expect(steep).toEqual(
      [8, 4, 3, 2, 1, 1 / 2, 1 / 3, 1 / 4, 1 / 8].map((n) => expect.closeTo(n)),
    );
    expect(looks[4]?.b.x).toBeGreaterThan(SIZE.width);
    expect(looks[0]?.b.y).toBeGreaterThan(SIZE.height);
    expect(handles.map(({ x, y, point }) => [x, y, point])).toEqual([
      [100, 100, 0],
      [900, 500, 1],
    ]);
  });

  it('colors each band as TradingView’s image: by the steeper past 1/1, else by its own ray', () => {
    const { fills, steps, fillsTakeClicks } = draw();
    expect(fills.map((fill) => fill.color)).toEqual([
      '#FF9800',
      '#089981',
      '#4CAF50',
      '#00BCD4',
      '#2962FF',
      '#9C27B0',
      '#E91E63',
      '#F23645',
    ]);
    expect(fills.every((fill) => Math.abs(fill.opacity - 0.2) < 0.001)).toBe(true);
    expect(fillsTakeClicks).toBe(false);
    expect(steps.map((step) => Object.keys(step)[0])).toEqual([
      'line',
      'text',
      ...Array.from({ length: 8 }, () => ['fill', 'line', 'text']).flat(),
    ]);
  });

  it('writes each ray’s name right of where it leaves the box of its points, in its color', () => {
    const { labels } = draw();
    expect(labels.map((label) => label.lines[0])).toEqual([
      '1/8',
      '1/4',
      '1/3',
      '1/2',
      '1/1',
      '2/1',
      '3/1',
      '4/1',
      '8/1',
    ]);
    // Steep ones on point 2's price, the rest on its bar: 5 px right, their line 1 px down.
    expect(labels.map((label) => [label.left - 5, label.top + 5])).toEqual([
      [200, 500],
      [300, 500],
      [expect.closeTo(366.67, 1), 500],
      [500, 500],
      [900, 500],
      [900, 300],
      [900, expect.closeTo(233.33, 1)],
      [900, 200],
      [900, 150],
    ]);
    expect(labels[8]?.color).toBe('#F23645');
    const none = draw((style) => {
      style.fib.showLevels = false;
    });
    expect(none.labels).toEqual([]);
  });

  it('goes whichever way its second point is', () => {
    const { looks } = draw(() => {}, [P2, { x: 700, y: 400 }]);
    expect(looks.every((line) => line.b.x < 900 && line.b.y < 500)).toBe(true);
    expect((looks[4]?.b.y ?? 0) - 500).toBeCloseTo(((looks[4]?.b.x ?? 0) - 900) / 2);
  });

  it('bridges a hidden ray, and keeps each ray’s own line', () => {
    const { fills, looks } = draw((style) => {
      const [, , , half, one] = style.levels;
      if (half) half.visible = false;
      if (one) {
        one.visible = false;
        one.color = '#000000';
      }
      const [first] = style.levels;
      if (first) Object.assign(first, { width: 4, lineStyle: 'dashed' });
    });
    expect(looks).toHaveLength(7);
    expect(looks[0]).toMatchObject({ width: 4, lineStyle: 'dashed', level: 0 });
    // 1/3 to 2/1 in 2/1's.
    expect(fills.map((fill) => fill.color).slice(0, 3)).toEqual(['#FF9800', '#089981', '#2962FF']);
    expect(draw((style) => void Object.assign(style.fill, { on: false })).fills).toEqual([]);
  });

  it('is one line with both points on one bar or at one price, none on one spot', () => {
    const { looks, fills } = draw(() => {}, [P1, { x: 100, y: 400 }]);
    expect(looks.every((line) => line.a.x === 100 && line.b.x === 100)).toBe(true);
    expect(fills).toEqual([]);
    expect(draw(() => {}, [P1, P1]).looks).toEqual([]);
  });
});
