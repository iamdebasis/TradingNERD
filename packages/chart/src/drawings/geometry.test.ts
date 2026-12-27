import { describe, expect, it } from 'vitest';
import {
  angleOf,
  dashOf,
  distanceToSegment,
  formatAngle,
  formatDuration,
  lineSegment,
  rectOf,
  segmentTouchesRect,
  snap45,
  wedge,
} from './geometry';

const pane = { width: 800, height: 400 };

describe('lineSegment', () => {
  it('keeps a line inside the pane as drawn', () => {
    expect(lineSegment({ x: 100, y: 100 }, { x: 300, y: 200 }, false, false, pane)).toEqual([
      { x: 100, y: 100 },
      { x: 300, y: 200 },
    ]);
  });

  it('carries a ray on past its second point to the pane’s edge, whichever way it runs', () => {
    const right = lineSegment({ x: 100, y: 100 }, { x: 200, y: 100 }, false, true, pane);
    expect(right?.[0]).toEqual({ x: 100, y: 100 });
    expect(right?.[1].x).toBe(804);
    // Drawn from right to left, it runs on to the left edge.
    const left = lineSegment({ x: 300, y: 100 }, { x: 200, y: 100 }, false, true, pane);
    expect(left?.[0]).toEqual({ x: 300, y: 100 });
    expect(left?.[1].x).toBe(-4);
  });

  it('carries an extended line along its slope to the edges it reaches first', () => {
    const line = lineSegment({ x: 100, y: 100 }, { x: 200, y: 150 }, true, true, pane);
    // Left out through the left edge, right out through the bottom one.
    expect(line?.[0]).toEqual({ x: -4, y: 48 });
    expect(line?.[1]).toEqual({ x: 708, y: 404 });
  });

  it('gives nothing for a line wholly off the pane', () => {
    expect(lineSegment({ x: 900, y: 100 }, { x: 1_000, y: 200 }, false, false, pane)).toBeNull();
    expect(lineSegment({ x: 900, y: 100 }, { x: 1_000, y: 200 }, false, true, pane)).toBeNull();
  });

  it('clips a line that leaves the pane at the edge it crosses', () => {
    const line = lineSegment({ x: 700, y: 200 }, { x: 900, y: 200 }, false, false, pane);
    expect(line).toEqual([
      { x: 700, y: 200 },
      { x: 804, y: 200 },
    ]);
  });
});

describe('distanceToSegment', () => {
  it('is the distance to the nearest point of the segment, its ends included', () => {
    const a = { x: 0, y: 0 };
    const b = { x: 100, y: 0 };
    expect(distanceToSegment({ x: 50, y: 4 }, a, b)).toBe(4);
    expect(distanceToSegment({ x: 103, y: 4 }, a, b)).toBe(5);
    expect(distanceToSegment({ x: 3, y: 4 }, a, a)).toBe(5);
  });
});

describe('snap45', () => {
  const from = { x: 100, y: 100 };

  it('turns a near-flat line flat and a near-upright one upright', () => {
    expect(snap45(from, { x: 200, y: 110 })).toEqual({ x: 200, y: 100 });
    expect(snap45(from, { x: 105, y: 20 })).toEqual({ x: 100, y: 20 });
  });

  it('keeps the bar and sets the height for 45°', () => {
    expect(snap45(from, { x: 160, y: 50 })).toEqual({ x: 160, y: 40 });
    expect(snap45(from, { x: 40, y: 150 })).toEqual({ x: 40, y: 160 });
  });
});

describe('angleOf', () => {
  it('measures up from the right, as the eye reads the screen', () => {
    expect(angleOf({ x: 0, y: 0 }, { x: 10, y: -10 })).toBeCloseTo(45, 12);
    expect(angleOf({ x: 0, y: 0 }, { x: 10, y: 10 })).toBeCloseTo(-45, 12);
  });
});

describe('dashOf', () => {
  it('is the capture’s dashes at 2 px, in step with the width', () => {
    expect(dashOf('solid', 2)).toEqual([]);
    expect(dashOf('dotted', 2)).toEqual([2, 3]);
    expect(dashOf('dashed', 2)).toEqual([6, 4]);
    expect(dashOf('dashed', 1)).toEqual([3, 2]);
  });

  it('takes a dash and a gap of its own, for a dashed line alone (a Fib’s, D7a)', () => {
    expect(dashOf('dashed', 2, [5, 6])).toEqual([10, 12]);
    expect(dashOf('dotted', 2, [5, 6])).toEqual([2, 3]);
    expect(dashOf('solid', 2, [5, 6])).toEqual([]);
  });
});

describe('formatDuration', () => {
  it('writes days, hours, minutes and seconds, leaving out those that are zero', () => {
    expect(formatDuration(163_800)).toBe('1d 21h 30m');
    expect(formatDuration(86_400 + 5)).toBe('1d 5s');
    expect(formatDuration(45)).toBe('45s');
    expect(formatDuration(0)).toBe('0s');
    expect(formatDuration(-7_200)).toBe('-2h');
    // “39 bars, 1,187d” (a TradingView chart of December 2026, §4.53).
    expect(formatDuration(1_187 * 86_400)).toBe('1,187d');
    expect(formatDuration(-1_034 * 86_400 - 3_600)).toBe('-1,034d 1h');
  });
});

describe('formatAngle', () => {
  it('writes up to two decimals and the capture’s º', () => {
    expect(formatAngle(45)).toBe('45º');
    expect(formatAngle(45.5)).toBe('45.5º');
    expect(formatAngle(-12.345_6)).toBe('-12.35º');
    expect(formatAngle(-0.001)).toBe('0º');
  });
});

describe('a selecting box (D3a)', () => {
  const box = rectOf({ x: 300, y: 200 }, { x: 100, y: 100 });

  it('is the same box whichever corner it’s drawn from', () => {
    expect(box).toEqual({ left: 100, top: 100, right: 300, bottom: 200 });
  });

  it('touches a segment inside it, through it or with one end in it, not one beside it', () => {
    expect(segmentTouchesRect({ x: 150, y: 150 }, { x: 160, y: 160 }, box)).toBe(true);
    expect(segmentTouchesRect({ x: 0, y: 150 }, { x: 400, y: 150 }, box)).toBe(true);
    expect(segmentTouchesRect({ x: 50, y: 50 }, { x: 150, y: 150 }, box)).toBe(true);
    expect(segmentTouchesRect({ x: 0, y: 0 }, { x: 400, y: 50 }, box)).toBe(false);
    // Cutting across the box's corner, and passing it by just outside.
    expect(segmentTouchesRect({ x: 0, y: 220 }, { x: 220, y: 0 }, box)).toBe(true);
    expect(segmentTouchesRect({ x: 0, y: 150 }, { x: 150, y: 0 }, box)).toBe(false);
  });
});

describe('the area between two rays (D7c’s fans)', () => {
  const from = { x: 100, y: 200 };
  /** Twice its area, by its corners in order: the same whichever corner they start at. */
  const doubled = (points: readonly { x: number; y: number }[] | null) =>
    Math.abs(
      (points ?? []).reduce((sum, a, i, all) => {
        const b = all[(i + 1) % all.length] as { x: number; y: number };
        return sum + a.x * b.y - b.x * a.y;
      }, 0),
    );

  it('runs from their start to the pane’s edges, cut there', () => {
    // Between level and 45° down, on an 800 × 400 pane: to its right edge and its foot.
    const area = wedge(from, { x: 110, y: 200 }, { x: 110, y: 210 }, pane, 0);
    expect(area?.every((p) => p.x >= 0 && p.x <= 800.001 && p.y >= 0 && p.y <= 400.001)).toBe(true);
    // 700 × 200 less the triangle under the 45° ray, 200 × 200 / 2.
    expect(doubled(area)).toBeCloseTo(2 * (700 * 200 - 20_000), 3);
    // The same whichever ray comes first.
    expect(doubled(wedge(from, { x: 110, y: 210 }, { x: 110, y: 200 }, pane, 0))).toBeCloseTo(
      doubled(area),
      3,
    );
  });

  it('goes on past the pane by its margin on every side, so no edge of it shows', () => {
    // The whole pane and 4 px round it, between two rays from far to its left.
    const area = wedge({ x: -50, y: 200 }, { x: -49, y: 100 }, { x: -49, y: 300 }, pane) ?? [];
    const across = (by: 'x' | 'y') => {
      const values = area.map((p) => p[by]);
      return [Math.min(...values), Math.max(...values)].map((value) => Math.round(value));
    };
    expect([across('x'), across('y')]).toEqual([
      [-4, 804],
      [-4, 404],
    ]);
  });

  it('fills to the pixel from a point years off the pane', () => {
    const far = { x: -6_000_000, y: 200 };
    const area = wedge(far, { x: 0, y: 100 }, { x: 0, y: 300 }, pane, 0);
    // Its rays cross the pane's left edge at 100 and 300 and part by next to nothing over it.
    expect(area).toHaveLength(4);
    expect(doubled(area) / 2).toBeCloseTo(800 * 200, -2);
  });

  it('is nothing where none of it shows, between rays opposite each other, or without one', () => {
    expect(wedge({ x: 900, y: 200 }, { x: 910, y: 200 }, { x: 910, y: 210 }, pane)).toBeNull();
    expect(wedge(from, { x: 90, y: 200 }, { x: 110, y: 200 }, pane)).toBeNull();
    expect(wedge(from, from, { x: 110, y: 200 }, pane)).toBeNull();
  });
});
