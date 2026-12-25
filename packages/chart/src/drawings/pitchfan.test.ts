import { type DrawingLevel, type DrawingStyle, defaultDrawingStyle } from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import type { Pt } from './geometry';
import { pitchfan } from './pitchfan';

const SIZE = { width: 1000, height: 600 };
const P1 = { x: 100, y: 300 };
const P2 = { x: 300, y: 200 };
const P3 = { x: 300, y: 400 };
const POINTS = [P1, P2, P3];

const styled = (change: (style: DrawingStyle) => void = () => {}) => {
  const style = defaultDrawingStyle('pitchfan');
  change(style);
  return style;
};
/** Where a line would be at a bar's x, following it. */
const yAt = (line: { a: Pt; b: Pt }, x: number) =>
  line.a.y + ((line.b.y - line.a.y) * (x - line.a.x)) / (line.b.x - line.a.x);

describe('a Pitchfan', () => {
  it('fans its median and levels out from point 1, the level at 1 through points 2 and 3', () => {
    const parts = pitchfan(POINTS, styled(), SIZE);
    // The median through the middle of points 2 and 3, on to the pane's edge; then that side.
    const [median, side] = parts?.lines ?? [];
    expect([median?.[0], side]).toEqual([P1, [P2, P3]]);
    expect([median?.[1].x, median?.[1].y]).toEqual([expect.closeTo(1004), 300]);
    const looks = parts?.looks ?? [];
    expect(looks.map((look) => [look.coeff, look.color, yAt(look, 300)])).toEqual([
      [0.5, '#00BCD4', 350],
      [1, '#2962FF', 400],
      [0.5, '#00BCD4', 250],
      [1, '#2962FF', 200],
    ]);
    expect(looks.every((look) => look.a.x === 100 && look.a.y === 300)).toBe(true);
    expect(parts?.handles.map((handle) => handle.point)).toEqual([0, 1, 2]);
  });

  it('is painted median and side first, then band and ray, out from the middle, on each side', () => {
    const steps = pitchfan(POINTS, styled(), SIZE)?.steps ?? [];
    const names = steps.map((step) =>
      'line' in step
        ? `line ${step.line.color}`
        : 'fill' in step
          ? `band ${step.fill.color} ${step.fill.opacity.toFixed(1)}`
          : 'text',
    );
    const side = ['band #00BCD4 0.2', 'line #00BCD4', 'band #2962FF 0.2', 'line #2962FF'];
    expect(names).toEqual(['line #F23645', 'line #F23645', ...side, ...side]);
  });

  it('fills each band from the ray before it, the first from the median', () => {
    // Each band's two edges from point 1, by where they cross points 2 and 3's bar: whole
    // corners of the area are on both rays (cut at the pane's foot, top or right edge).
    const edges = (pitchfan(POINTS, styled(), SIZE)?.fills ?? []).map(({ points }) => {
      const crossed = points
        .filter((p) => p.x > 101)
        .map((p) => Math.round(300 + ((p.y - 300) * 200) / (p.x - 100)));
      return [Math.min(...crossed), Math.max(...crossed)];
    });
    expect(edges).toEqual([
      [300, 350],
      [350, 400],
      [250, 300],
      [200, 250],
    ]);
  });

  it('leaves out what’s off: its median (the side stays), its levels, its bands', () => {
    const count = (change: (style: DrawingStyle) => void) => {
      const parts = pitchfan(POINTS, styled(change), SIZE);
      return [parts?.lines.length, parts?.looks.length, parts?.fills.length];
    };
    expect(count((style) => (style.lineVisible = false))).toEqual([1, 4, 4]);
    expect(count((style) => (style.fill.on = false))).toEqual([2, 4, 0]);
    expect(
      count((style) => {
        (style.levels[2] as DrawingLevel).visible = false;
      }),
    ).toEqual([2, 2, 2]);
  });

  it('gives each level its own thickness and style', () => {
    const parts = pitchfan(
      POINTS,
      styled((style) => {
        Object.assign(style.levels[5] as DrawingLevel, { width: 4, lineStyle: 'dotted' });
      }),
      SIZE,
    );
    expect(parts?.looks.map((look) => [look.width, look.lineStyle])).toEqual([
      [2, 'solid'],
      [4, 'dotted'],
      [2, 'solid'],
      [4, 'dotted'],
    ]);
  });

  it('is the line from point 1 to point 2 while its third isn’t down, nothing with one', () => {
    const parts = pitchfan([P1, P2], styled(), SIZE);
    expect(parts?.lines).toEqual([[P1, P2]]);
    expect([parts?.looks, parts?.fills, parts?.steps?.length]).toEqual([[], [], 1]);
    expect(pitchfan([P1], styled(), SIZE)).toBeNull();
  });

  it('has no median where point 1 is the middle of points 2 and 3', () => {
    const parts = pitchfan([{ x: 300, y: 300 }, P2, P3], styled(), SIZE);
    expect(parts?.lines).toEqual([[P2, P3]]);
    expect(parts?.looks).toHaveLength(4);
  });
});
