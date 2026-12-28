import { type CycleTool, type DrawingStyle, defaultDrawingStyle } from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import {
  type CycleParts,
  type CyclicLines,
  cycleParts,
  cycleTouches,
  distanceToCycle,
  halfCircles,
  type SineLine,
  type TimeCycles,
} from './cycles';
import type { Curve, Run } from './ellipses';
import type { Pt } from './geometry';

const SIZE = { width: 800, height: 500 };

type Parts<T extends CycleTool> = Extract<CycleParts, { tool: T }>;
const draw = <T extends CycleTool>(
  tool: T,
  points: Pt[],
  change: (style: DrawingStyle) => void = () => {},
  size = SIZE,
): Parts<T> | null => {
  const style = defaultDrawingStyle(tool);
  change(style);
  return cycleParts(tool, points, style, size) as Parts<T> | null;
};
const drawn = <T extends CycleTool>(...args: Parameters<typeof draw<T>>): Parts<T> => {
  const parts = draw(...args);
  if (!parts) throw new Error('nothing drawn');
  return parts as Parts<T>;
};
const p = (x: number, y: number): Pt => ({ x, y });

/** A drawn curve as a line of many points: each Bézier curve in 40 steps. */
function flat({ from, pieces }: Curve): Pt[] {
  const out = [from];
  let a = from;
  for (const { to, by } of pieces) {
    if (!by) throw new Error('a straight piece');
    for (let i = 1; i <= 40; i++) {
      const t = i / 40;
      const u = 1 - t;
      const at = (q: number, r: number, s: number, v: number) =>
        u ** 3 * q + 3 * u * u * t * r + 3 * u * t * t * s + t ** 3 * v;
      out.push(p(at(a.x, by[0].x, by[1].x, to.x), at(a.y, by[0].y, by[1].y, to.y)));
    }
    a = to;
  }
  return out;
}
const lengthOf = (points: Pt[]) =>
  points.reduce((sum, b, i) => {
    const a = points[i - 1];
    return a ? sum + Math.hypot(b.x - a.x, b.y - a.y) : 0;
  }, 0);
const waveAt = (a: Pt, b: Pt) => (x: number) =>
  (a.y + b.y) / 2 + ((a.y - b.y) / 2) * Math.cos((Math.PI * (x - a.x)) / Math.abs(b.x - a.x));

describe('Cyclic lines', () => {
  const xs = (a: Pt, b?: Pt, size = SIZE): number[] =>
    drawn('cyclic-lines', b ? [a, b] : [a], undefined, size).xs;

  it('run from the first point through the second and on, as far apart, never back', () => {
    expect(xs(p(500, 100), p(600, 300))).toEqual([500, 600, 700, 800]);
    // To the left where the second point is there.
    expect(xs(p(250, 100), p(150, 300))).toEqual([50, 150, 250]);
    // From off the pane they come onto it still in step; past it, or going away, none show.
    expect(xs(p(-1000, 100), p(-730, 100))).toEqual([80, 350, 620]);
    expect(xs(p(900, 100), p(950, 100))).toEqual([]);
    expect(xs(p(900, 100), p(500, 100))).toEqual([100, 500]);
  });

  it('are in step however far off their points are', () => {
    // A million bars back at 6 px a bar, 7 bars apart.
    const first = -6_000_000;
    const lines = xs(p(first, 0), p(first + 42, 0));
    expect(lines.length).toBe(20);
    for (const x of lines) expect((x - first) / 42).toBeCloseTo(Math.round((x - first) / 42), 6);
  });

  it('are one line at the first click, and where both points are on one bar', () => {
    expect(xs(p(300, 100))).toEqual([300]);
    expect(xs(p(300, 100), p(300, 400))).toEqual([300]);
    expect(xs(p(-300, 100), p(-300, 400))).toEqual([]);
  });

  it('have a line that joins their points, but for one spot', () => {
    expect(drawn('cyclic-lines', [p(500, 100), p(600, 300)]).join).toEqual([
      p(500, 100),
      p(600, 300),
    ]);
    expect(drawn('cyclic-lines', [p(300, 100), p(300, 400)]).join).toEqual([
      p(300, 100),
      p(300, 400),
    ]);
    expect(drawn('cyclic-lines', [p(300, 100)]).join).toBeNull();
    expect(drawn('cyclic-lines', [p(300, 100), p(300, 100)]).join).toBeNull();
  });

  it('are taken by a click on a line or on the line that joins their points', () => {
    const parts = drawn('cyclic-lines', [p(500, 100), p(600, 300)]);
    expect(distanceToCycle(parts, p(703, 480))).toBe(3);
    expect(distanceToCycle(parts, p(596, 20))).toBe(4);
    // Halfway along the join, 50 px from either line.
    expect(distanceToCycle(parts, p(550, 200))).toBeCloseTo(0, 6);
    // None before the first.
    expect(distanceToCycle(parts, p(400, 200))).toBe(100);
  });

  it('are in a box that a line or the join passes through', () => {
    const parts = drawn('cyclic-lines', [p(500, 100), p(600, 300)]);
    const box = (left: number, top: number, right: number, bottom: number) =>
      cycleTouches(parts, { left, top, right, bottom });
    expect(box(690, 400, 710, 420)).toBe(true);
    expect(box(610, 0, 690, 500)).toBe(false);
    expect(box(540, 190, 560, 210)).toBe(true);
    expect(box(540, 300, 560, 320)).toBe(false);
    expect(box(390, 0, 410, 500)).toBe(false);
  });
});

describe('Time cycles', () => {
  /** Each half circle's two ends across, and its top, from its line's own curve. */
  const shape = (line: Run[]) => {
    const points = line.flatMap(flat);
    const round = (value: number) => Math.round(value * 100) / 100 + 0;
    return [
      round(Math.min(...points.map(({ x }) => x))),
      round(Math.max(...points.map(({ x }) => x))),
      round(Math.min(...points.map(({ y }) => y))),
      round(Math.max(...points.map(({ y }) => y))),
    ];
  };

  it('are half circles as wide as their points are apart, both ways, half as high', () => {
    const parts = drawn('time-cycles', [p(300, 400), p(500, 400)]);
    const row = [...halfCircles(parts, parts.base)];
    // The first and the last are cut 20 px past the pane.
    expect(row.map(({ line }) => shape(line))).toEqual([
      [-20, 100, 300, 400],
      [100, 300, 300, 400],
      [300, 500, 300, 400],
      [500, 700, 300, 400],
      [700, 820, 300, 400],
    ]);
    // Drawn from the right to the left they're the same.
    const back = drawn('time-cycles', [p(500, 400), p(300, 400)]);
    expect([...halfCircles(back, back.base)].map(({ line }) => shape(line))).toEqual(
      row.map(({ line }) => shape(line)),
    );
  });

  it('are true circles: every spot of a line is half a width from its middle', () => {
    const parts = drawn('time-cycles', [p(300, 400), p(500, 400)]);
    const [, , middle] = [...halfCircles(parts, parts.base)];
    for (const { x, y } of (middle?.line ?? []).flatMap(flat)) {
      expect(Math.hypot(x - 400, y - 400)).toBeCloseTo(100, 3);
      expect(y).toBeLessThanOrEqual(400 + 1e-9);
    }
  });

  it('are filled down to the line they stand on, which isn’t drawn', () => {
    const parts = drawn('time-cycles', [p(300, 400), p(500, 400)]);
    expect(parts.fill).toBe('#6AA84F80');
    const [, , middle] = [...halfCircles(parts, 400)];
    const area = middle?.area;
    expect(area?.closed).toBe(true);
    const ends = area ? [area.from, ...area.pieces.map(({ to }) => to)] : [];
    expect(Math.max(...ends.map(({ y }) => y))).toBeCloseTo(400, 6);
    expect(Math.min(...ends.map(({ x }) => x))).toBeCloseTo(300, 6);
    expect(Math.max(...ends.map(({ x }) => x))).toBeCloseTo(500, 6);
    // Its line is one open curve: no piece along the bottom.
    expect(middle?.line.length).toBe(1);
    expect(middle?.line[0]?.closed).toBe(false);
  });

  it('have no background when it’s off', () => {
    const parts = drawn('time-cycles', [p(300, 400), p(500, 400)], (style) => {
      style.fill.on = false;
    });
    expect(parts.fill).toBeNull();
    expect([...halfCircles(parts, 400)].every(({ area }) => area === null)).toBe(true);
  });

  it('fill the pane where a half circle is larger than it', () => {
    // 40,000 px across, its middle on the pane's left edge, its base line 100 px under the pane.
    const parts = drawn('time-cycles', [p(-20_000, 600), p(20_000, 600)]);
    const rows = [...halfCircles(parts, parts.base)].filter(({ area }) => area);
    expect(rows.length).toBe(1);
    const area = rows[0]?.area as Curve;
    const corners = [area.from, ...area.pieces.map(({ to }) => to)];
    expect(Math.min(...corners.map(({ x }) => x))).toBe(-20);
    expect(Math.max(...corners.map(({ x }) => x))).toBe(820);
    // None of its line shows.
    expect(rows[0]?.line).toEqual([]);
  });

  it('are nothing at the first click, or with both points on one bar', () => {
    expect(draw('time-cycles', [p(300, 400)])).toBeNull();
    expect(draw('time-cycles', [p(300, 400), p(300, 400)])).toBeNull();
  });

  it('are taken by a click on a line, never on their background or base line', () => {
    const parts = drawn('time-cycles', [p(300, 400), p(500, 400)]);
    expect(distanceToCycle(parts, p(400, 303))).toBeCloseTo(3, 6);
    expect(distanceToCycle(parts, p(0, 298))).toBeCloseTo(2, 6);
    expect(distanceToCycle(parts, p(400, 400))).toBeCloseTo(100, 6);
    expect(distanceToCycle(parts, p(400, 350))).toBeCloseTo(50, 6);
    // Under the base line, the ends alone.
    expect(distanceToCycle(parts, p(500, 404))).toBeCloseTo(4, 6);
  });

  it('are in a box that a line passes through, not one inside a half circle', () => {
    const parts = drawn('time-cycles', [p(300, 400), p(500, 400)]);
    const box = (left: number, top: number, right: number, bottom: number) =>
      cycleTouches(parts, { left, top, right, bottom });
    expect(box(390, 290, 410, 310)).toBe(true);
    expect(box(350, 350, 450, 450)).toBe(false);
    expect(box(-100, 290, 10, 310)).toBe(true);
    // Between two half circles, over where they meet.
    expect(box(495, 200, 505, 340)).toBe(false);
    expect(box(495, 200, 505, 380)).toBe(true);
    expect(box(0, 401, 800, 500)).toBe(false);
    expect(box(0, 0, 800, 299)).toBe(false);
    expect(box(0, 350, 800, 351)).toBe(true);
    // Every one of the pixels its line is on, and none a px off it.
    for (const { x, y } of [...halfCircles(parts, 400)].flatMap(({ line }) => line.flatMap(flat))) {
      expect(box(x - 0.01, y - 0.01, x + 0.01, y + 0.01)).toBe(true);
    }
    expect(box(399, 302, 401, 304)).toBe(false);
  });
});

describe('the Sine line', () => {
  it('has its points at a low and the next high, and runs both ways', () => {
    const [a, b] = [p(300, 400), p(420, 160)];
    const { runs, band } = drawn('sine-line', [a, b]);
    expect(band).toBeNull();
    expect(runs.length).toBe(1);
    const points = flat(runs[0] as Run);
    expect(points[0]?.x).toBeLessThanOrEqual(-20);
    expect(points[points.length - 1]?.x).toBeGreaterThanOrEqual(820);
    const wave = waveAt(a, b);
    expect(wave(300)).toBe(400);
    expect(wave(420)).toBeCloseTo(160, 9);
    expect(wave(540)).toBeCloseTo(400, 9);
    // Within the twentieth of a px it promises, everywhere.
    const off = Math.max(...points.map(({ x, y }) => Math.abs(y - wave(x))));
    expect(off).toBeLessThan(0.05);
    // From the other point it's the same wave.
    const back = drawn('sine-line', [b, a]);
    const same = Math.max(...flat(back.runs[0] as Run).map(({ x, y }) => Math.abs(y - wave(x))));
    expect(same).toBeLessThan(0.05);
  });

  it('is as near at any height and width, off the pane by miles or squeezed', () => {
    for (const [a, b] of [
      [p(300, 40_000), p(420, -40_000)],
      [p(-5_000_000, 300), p(-4_999_970, 100)],
      [p(100, 260), p(90_000, 240)],
      [p(100, 200), p(90_000, 100_300)],
      [p(400, 250), p(500, 250)],
      [p(100, 480), p(106, 20)],
    ] as [Pt, Pt][]) {
      const { runs } = drawn('sine-line', [a, b]);
      const wave = waveAt(a, b);
      const points = runs.flatMap(flat);
      expect(points.length).toBeGreaterThan(0);
      const slope = (Math.PI * Math.abs(a.y - b.y)) / 2 / Math.abs(b.x - a.x);
      const off = Math.max(...points.map(({ x, y }) => Math.abs(y - wave(x))));
      // Measured straight up and down; a canvas keeps 7 digits, this 15.
      expect(off).toBeLessThan(0.0501 + slope * 1e-8);
    }
  });

  it('leaves out what’s over or under the pane, its dashes still counted along the whole wave', () => {
    const [a, b] = [p(300, 2400), p(420, -1600)];
    const { runs } = drawn('sine-line', [a, b]);
    // One crossing of the pane to a half wave of 120 px.
    expect(runs.length).toBe(7);
    // From the first point (the wave's start) to where the crossing after it starts.
    const after = runs.find((run) => run.before > 0) as Run;
    const wave = waveAt(a, b);
    const along: Pt[] = [];
    for (let i = 0; i <= 20_000; i++) {
      const x = 300 + ((after.from.x - 300) * i) / 20_000;
      along.push(p(x, wave(x)));
    }
    expect(after.before).toBeCloseTo(lengthOf(along), 0);
    // A whole wave on, as much longer as a whole wave is.
    const [first, , third] = runs as [Run, Run, Run];
    const [second, , fourth] = runs.slice(1) as [Run, Run, Run];
    expect(third.before - first.before).toBeCloseTo(fourth.before - second.before, 6);
  });

  it('draws hundreds of waves a few at a time, one going on where the last ended', () => {
    const { runs } = drawn('sine-line', [p(100, 480), p(101.5, 20)]);
    expect(runs.length).toBeGreaterThan(30);
    for (let i = 1; i < runs.length; i++) {
      const last = runs[i - 1] as Run;
      const run = runs[i] as Run;
      expect(run.from).toEqual(last.pieces[last.pieces.length - 1]?.to);
      expect(run.before).toBeGreaterThan(last.before);
    }
    // 100 half waves on the pane are one line.
    expect(drawn('sine-line', [p(100, 480), p(108, 20)]).runs.length).toBe(1);
  });

  it('is the band it fills where its lines have no gap between them', () => {
    const { runs, band } = drawn('sine-line', [p(100, 480), p(101, 20)]);
    expect(runs).toEqual([]);
    expect(band).toEqual({ left: 0, right: 800, top: 19, bottom: 481 });
    // At 1 px wide the same wave still has gaps.
    const thin = drawn('sine-line', [p(100, 480), p(101, 20)], (style) => {
      style.width = 1;
    });
    expect(thin.band).toBeNull();
  });

  it('is nothing at the first click, or with both points on one bar', () => {
    expect(draw('sine-line', [p(300, 400)])).toBeNull();
    expect(draw('sine-line', [p(300, 400), p(300, 100)])).toBeNull();
  });

  it('is taken by a click on it, how near measured across it, not straight up', () => {
    const [a, b] = [p(300, 400), p(420, 160)];
    const parts = drawn('sine-line', [a, b]);
    // Within the 0.1 px its short straight lines are of it.
    const near = (at: Pt, distance: number) =>
      expect(Math.abs(distanceToCycle(parts, at) - distance)).toBeLessThan(0.11);
    near(p(300, 404), 4);
    // Halfway up its slope is π · 120 / 120: 6 px across is 5.7 from it.
    expect(distanceToCycle(parts, p(366, 280))).toBeCloseTo(6 * Math.sin(Math.atan(Math.PI)), 0);
    near(p(-60, 156), 4);
    expect(distanceToCycle(parts, p(300, 160))).toBeGreaterThan(50);
    // Squeezed, everywhere between its highs and lows, and as far off them as they are.
    const tight = drawn('sine-line', [p(100, 480), p(103, 20)]);
    expect(distanceToCycle(tight, p(500, 250))).toBeLessThan(2);
    expect(distanceToCycle(tight, p(500, 10))).toBeCloseTo(10, 0);
  });

  it('is in a box that it passes through', () => {
    const [a, b] = [p(300, 400), p(420, 160)];
    const parts = drawn('sine-line', [a, b]);
    const box = (left: number, top: number, right: number, bottom: number) =>
      cycleTouches(parts, { left, top, right, bottom });
    expect(box(355, 275, 365, 285)).toBe(true);
    expect(box(290, 200, 310, 300)).toBe(false);
    expect(box(0, 401, 800, 500)).toBe(false);
    expect(box(0, 0, 800, 159)).toBe(false);
    expect(box(0, 200, 800, 201)).toBe(true);
    expect(box(415, 150, 425, 165)).toBe(true);
  });
});

describe('a cycle', () => {
  it('has the drawing’s look', () => {
    const change = (style: DrawingStyle) => {
      Object.assign(style, { color: '#112233', width: 3, lineStyle: 'dotted' });
    };
    for (const tool of ['cyclic-lines', 'time-cycles', 'sine-line'] as const) {
      const parts = drawn(tool, [p(300, 400), p(420, 160)], change) as
        | CyclicLines
        | TimeCycles
        | SineLine;
      expect(parts.look).toEqual({ color: '#112233', width: 3, lineStyle: 'dotted' });
    }
  });
});
