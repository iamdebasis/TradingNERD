import { describe, expect, it } from 'vitest';
import {
  type Arc,
  arcLength,
  arcRuns,
  areaWithin,
  type Curve,
  distanceToArc,
  FULL_TURN,
  lineRuns,
  onRightOf,
  paneCorners,
  partsWithin,
  pointAt,
} from './ellipses';
import { insidePolygon, type Pt } from './geometry';

const SIZE = { width: 800, height: 500 };
/** The pane alone, no margin round it. */
const PANE = paneCorners(SIZE, 0);

const whole = (x: number, y: number, rx: number, ry = rx): Arc => ({
  centre: { x, y },
  rx,
  ry,
  from: 0,
  to: FULL_TURN,
});

/** A drawn curve as a line of many points: each Bézier curve in 40 steps. */
function flat({ from, pieces }: Curve): Pt[] {
  const out = [from];
  let p = from;
  for (const { to, by } of pieces) {
    if (by) {
      for (let i = 1; i < 40; i++) {
        const t = i / 40;
        const u = 1 - t;
        const at = (a: number, b: number, c: number, d: number) =>
          u ** 3 * a + 3 * u * u * t * b + 3 * u * t * t * c + t ** 3 * d;
        out.push({ x: at(p.x, by[0].x, by[1].x, to.x), y: at(p.y, by[0].y, by[1].y, to.y) });
      }
    }
    out.push(to);
    p = to;
  }
  return out;
}

/** A grid of points over the pane, between whole px. */
const GRID = Array.from({ length: 40 * 25 }, (_, i) => ({
  x: 10.3 + (i % 40) * 20,
  y: 10.7 + Math.floor(i / 40) * 20,
}));

/**
 * The points of the grid an area and what it should hold don't agree on, but those within a tenth
 * of a px of the ellipse's own edge.
 */
const wrongIn = (area: Curve | null, ellipse: Arc, holds: (p: Pt) => boolean) => {
  const edge = area ? flat(area) : [];
  return GRID.filter((p) => {
    if (distanceToArc(p, ellipse) < 0.1) return false;
    const { centre, rx, ry } = ellipse;
    const inside = Math.hypot((p.x - centre.x) / rx, (p.y - centre.y) / ry) <= 1;
    return insidePolygon(p, edge) !== (inside && holds(p));
  });
};

describe('the parts of an ellipse inside an area', () => {
  it('are all of one that’s inside, and none of one that’s apart or all round it', () => {
    expect(partsWithin(whole(400, 250, 100), PANE)).toEqual([[0, FULL_TURN]]);
    expect(partsWithin(whole(-300, 250, 100), PANE)).toEqual([]);
    expect(partsWithin(whole(400, 250, 2000), PANE)).toEqual([]);
    // One that touches an edge from outside has a point there, not a part.
    expect(partsWithin(whole(-100, 250, 100), PANE)).toEqual([]);
  });

  it('start and end where it crosses the area’s edges, clockwise from its right', () => {
    // Its foot, 60 px over the pane's: past it from 60 px either side, at 53.13° and 126.87°.
    const [first, second, ...more] = partsWithin(whole(400, 440, 100), PANE);
    const degrees = (part?: [number, number]) => part?.map((t) => (t * 180) / Math.PI);
    expect(degrees(first)).toEqual([0, expect.closeTo(36.87, 2)]);
    expect(degrees(second)).toEqual([expect.closeTo(143.13, 2), 360]);
    expect(more).toEqual([]);
  });

  it('keep to the arc’s own two angles', () => {
    const half: Arc = { ...whole(400, 250, 100), from: Math.PI, to: FULL_TURN };
    expect(partsWithin(half, PANE)).toEqual([[Math.PI, FULL_TURN]]);
    // A whole turn counted from its left.
    const turned: Arc = { ...whole(400, 440, 100), from: Math.PI, to: 3 * Math.PI };
    const [part, ...more] = partsWithin(turned, PANE);
    expect(part?.map((t) => (t * 180) / Math.PI)).toEqual([180, expect.closeTo(396.87, 2)]);
    expect(more).toHaveLength(1);
  });
});

describe('a circle as it’s drawn', () => {
  it('is within a thousandth of a px of itself at any size', () => {
    for (const r of [3, 60, 245]) {
      const [run] = arcRuns(whole(400, 250, r), SIZE);
      const off = flat(run as Curve).map((p) => Math.abs(Math.hypot(p.x - 400, p.y - 250) - r));
      expect(Math.max(...off)).toBeLessThan(0.002);
      expect([run?.closed, run?.pieces.length, run?.before]).toEqual([true, 8, 0]);
    }
  });

  it('with a radius of years of bars is drawn on the pane alone, still to the pixel', () => {
    // A million px round, its left side crossing the pane's middle.
    const [run, ...more] = arcRuns(whole(1_000_400, 250, 1_000_000), SIZE);
    expect(more).toEqual([]);
    expect(run?.closed).toBe(false);
    const points = flat(run as Curve);
    expect(points.every((p) => p.y > -21 && p.y < 521 && Math.abs(p.x - 400) < 0.05)).toBe(true);
    // Half a turn less the part of it past the pane's foot.
    expect(run?.before).toBeCloseTo(1_000_000 * Math.PI - 270, 1);
  });

  it('comes in as many parts as show, each with its length before it', () => {
    // Past the pane's top and foot: its left and right sides show.
    const runs = arcRuns(whole(400, 250, 300), SIZE);
    expect(runs.map((run) => run.closed)).toEqual([false, false, false]);
    const side = Math.asin(270 / 300);
    expect(runs.map((run) => run.before)).toEqual([
      0,
      expect.closeTo(300 * (Math.PI - side), 6),
      expect.closeTo(300 * (FULL_TURN - side), 6),
    ]);
  });

  it('is a line where its two points are on one bar', () => {
    const [run] = arcRuns(whole(400, 250, 0, 80), SIZE);
    const ys = flat(run as Curve).map((p) => p.y);
    expect(flat(run as Curve).every((p) => Math.abs(p.x - 400) < 1e-9)).toBe(true);
    expect([Math.min(...ys), Math.max(...ys)]).toEqual([expect.closeTo(170), expect.closeTo(330)]);
  });
});

describe('the length of an arc', () => {
  it('is a circle’s radius times its angle, and an ellipse’s as measured along it', () => {
    expect(arcLength(100, 100, 1, 3)).toBe(200);
    // Ramanujan's for a whole one of 300 by 100.
    const h = (200 / 400) ** 2;
    const round = Math.PI * 400 * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)));
    expect(arcLength(300, 100, 0, FULL_TURN)).toBeCloseTo(round, 1);
    // A flat one's there and back.
    expect(Math.abs(arcLength(300, 0, 0, FULL_TURN) - 1200)).toBeLessThan(0.5);
  });
});

describe('the area an ellipse shares with another', () => {
  it('is its inside where that’s on the pane, wherever it is and however big', () => {
    const cases = [
      whole(400, 250, 100),
      whole(400, 250, 300, 60),
      whole(0, 0, 200),
      whole(790, 250, 40, 900),
      whole(400, 250, 420),
      whole(400, -1000, 1200),
      whole(-50_000, 250, 50_400),
      whole(400, 250, 100_000),
      whole(-300, 250, 100),
    ];
    for (const ellipse of cases) {
      expect(wrongIn(areaWithin(ellipse, PANE), ellipse, () => true)).toEqual([]);
    }
    expect(areaWithin(whole(-300, 250, 100), PANE)).toBeNull();
    // All of the pane: its four corners, no curve.
    expect(areaWithin(whole(400, 250, 100_000), PANE)?.pieces.map((p) => p.by)).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('runs on past the angle it’s counted from, with no step of no length', () => {
    const area = areaWithin(whole(100, 250, 200), PANE);
    let from = area?.from as Pt;
    const lengths = (area?.pieces ?? []).map(({ to }) => {
      const length = Math.hypot(to.x - from.x, to.y - from.y);
      from = to;
      return length;
    });
    expect(lengths.length).toBeGreaterThan(2);
    expect(Math.min(...lengths)).toBeGreaterThan(1);
  });

  it('stops at a line through it, on either side', () => {
    for (const ellipse of [whole(400, 250, 180), whole(400, 100, 700), whole(400, 490, 60)]) {
      const { y } = ellipse.centre;
      const right = { x: ellipse.centre.x + 1, y };
      const under = onRightOf(PANE, ellipse.centre, right);
      const over = onRightOf(PANE, right, ellipse.centre);
      expect(wrongIn(areaWithin(ellipse, under), ellipse, (p) => p.y >= y)).toEqual([]);
      expect(wrongIn(areaWithin(ellipse, over), ellipse, (p) => p.y <= y)).toEqual([]);
    }
  });

  it('stops at both sides of a wedge', () => {
    const ellipse = whole(100, 100, 400);
    const at = (degrees: number) => pointAt(ellipse, (degrees * Math.PI) / 180);
    const area = onRightOf(onRightOf(PANE, ellipse.centre, at(10)), at(70), ellipse.centre);
    const between = (p: Pt) => {
      const angle = (Math.atan2(p.y - 100, p.x - 100) * 180) / Math.PI;
      return angle >= 10 && angle <= 70;
    };
    expect(wrongIn(areaWithin(ellipse, area), ellipse, between)).toEqual([]);
  });

  it('is nothing for a flat one, and nothing of a wedge with no width', () => {
    expect(areaWithin(whole(400, 250, 0, 80), PANE)).toBeNull();
    const { x, y } = { x: 300, y: 200 };
    const centre = { x: 100, y: 100 };
    const area = onRightOf(onRightOf(PANE, centre, { x, y }), { x, y }, centre);
    const thin = areaWithin(whole(100, 100, 400), area);
    expect(wrongIn(thin, whole(100, 100, 400), () => false)).toEqual([]);
  });
});

describe('how far a point is from an arc', () => {
  it('is along the radius for a circle, and to its nearer end past its ends', () => {
    const half: Arc = { ...whole(400, 250, 100), from: Math.PI, to: FULL_TURN };
    expect(distanceToArc({ x: 400, y: 130 }, half)).toBeCloseTo(20);
    expect(distanceToArc({ x: 400, y: 170 }, half)).toBeCloseTo(20);
    // Under it, where only the other half would be: its right end.
    expect(distanceToArc({ x: 480, y: 350 }, half)).toBeCloseTo(Math.hypot(20, 100));
    expect(distanceToArc({ x: 400, y: 350 }, whole(400, 250, 100))).toBeCloseTo(0);
  });

  it('is to the nearest point of an ellipse, however long, from inside it and out', () => {
    // Against the nearest of a point each 20,000th of a turn round it.
    const nearest = (p: Pt, ellipse: Arc) => {
      let best = Number.POSITIVE_INFINITY;
      for (let i = 0; i < 20_000; i++) {
        const on = pointAt(ellipse, (i / 20_000) * FULL_TURN);
        best = Math.min(best, Math.hypot(p.x - on.x, p.y - on.y));
      }
      return best;
    };
    for (const [rx, ry] of [
      [300, 60],
      [60, 300],
      [900, 5],
    ] as const) {
      const ellipse = whole(400, 250, rx, ry);
      for (const p of [
        { x: 620, y: 310 },
        { x: 455, y: 262 },
        { x: 390, y: 190 },
        { x: 130, y: 244 },
        { x: 346, y: 480 },
      ]) {
        expect(Math.abs(distanceToArc(p, ellipse) - nearest(p, ellipse))).toBeLessThan(0.02);
      }
    }
  });

  it('is to the nearer end of a part of an ellipse, past its ends', () => {
    const half: Arc = { ...whole(400, 250, 200, 80), to: Math.PI };
    expect(distanceToArc({ x: 400, y: 340 }, half)).toBeCloseTo(10);
    // Over the middle, where its other half would be: its ends are at its sides.
    expect(distanceToArc({ x: 400, y: 170 }, half)).toBeCloseTo(Math.hypot(200, 80));
  });

  it('is to the line a flat one makes', () => {
    expect(distanceToArc({ x: 410, y: 250 }, whole(400, 250, 0, 80))).toBe(10);
    expect(distanceToArc({ x: 400, y: 340 }, whole(400, 250, 0, 80))).toBe(10);
  });
});

describe('a long line of many points', () => {
  it('is drawn where it shows, each part with its length before it', () => {
    const line = [
      { x: 100, y: 100 },
      { x: 200, y: 100 },
      { x: 200, y: -900 },
      { x: 5000, y: -900 },
      { x: 5000, y: 300 },
      { x: 700, y: 300 },
    ];
    const runs = lineRuns(line, SIZE);
    expect(runs.map((run) => [run.from, run.pieces.length, run.before])).toEqual([
      [line[0], 2, 0],
      [line[4], 1, 100 + 1000 + 4800 + 1200],
    ]);
    expect(lineRuns(line.slice(2, 5), SIZE)).toEqual([]);
  });
});
