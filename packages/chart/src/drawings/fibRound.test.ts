import { type DrawingStyle, defaultDrawingStyle, type FibRoundTool } from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import { type Curve, FULL_TURN } from './ellipses';
import { fibRound, spiralLine, wedgeEnd } from './fibRound';
import type { Pt } from './geometry';

/** The Help Center's images are 3,418 × 1,960 device px, 2.5 to a CSS px. */
const SIZE = { width: 1367, height: 784 };
const device = (x: number, y: number): Pt => ({ x: x / 2.5, y: y / 2.5 });

const draw = (
  tool: FibRoundTool,
  points: Pt[],
  change: (style: DrawingStyle) => void = () => {},
  barWidth = 10,
) => {
  const style = defaultDrawingStyle(tool);
  change(style);
  const parts = fibRound(tool, points, style, SIZE, barWidth, 'sans', (text) => text.length * 6);
  if (!parts) throw new Error('nothing drawn');
  return { ...parts, arcs: parts.arcs ?? [], labels: parts.labels ?? [], steps: parts.steps ?? [] };
};
/** What's painted, in its order: a band's color, a curve's, a label's text, a line's color. */
const painted = ({ steps }: ReturnType<typeof draw>) =>
  steps.map((step) =>
    'band' in step
      ? `band ${step.band.color} ${step.band.opacity.toFixed(1)}`
      : 'curve' in step
        ? `curve ${step.curve.color}`
        : 'text' in step
          ? step.text.lines[0]
          : 'line' in step
            ? `line ${step.line.color} ${step.line.lineStyle}`
            : 'fill',
  );
const only = (coeffs: number[]) => (style: DrawingStyle) => {
  for (const level of style.levels) level.visible = coeffs.includes(level.coeff);
};
const degrees = (angle: number) => (angle * 180) / Math.PI;

describe('Fib circles', () => {
  /** TradingView's image: its two handles, device px. */
  const POINTS = [device(880, 1114), device(1170, 823)];

  it('are as big as TradingView’s, to half a CSS px, round the middle of their points', () => {
    const { arcs } = draw('fib-circles', POINTS);
    // Each ring's middle on its image, as a share of level 1's: down the image, from the centre.
    const down = [0.233, 0.38, 0.498, 0.617, 0.785, 0.999, 1.619, 2.619, 3.621, 4.239, 4.621];
    expect(arcs).toHaveLength(down.length);
    arcs.forEach((arc, i) => {
      expect(arc.centre).toEqual({ x: 410, y: 968.5 / 2.5 });
      expect(Math.abs(arc.ry - ((down[i] as number) * 145.5) / 2.5)).toBeLessThan(0.5);
      expect(arc.rx / arc.ry).toBeCloseTo(145 / 145.5);
      expect([arc.from, arc.to]).toEqual([0, FULL_TURN]);
    });
    expect(arcs.map((arc) => arc.level)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('fill the box of their points, touching its sides, not through the points', () => {
    const { arcs } = draw(
      'fib-circles',
      [
        { x: 300, y: 500 },
        { x: 700, y: 400 },
      ],
      only([1]),
    );
    expect(arcs).toMatchObject([{ centre: { x: 500, y: 450 }, rx: 200, ry: 50 }]);
  });

  it('are painted from the inside out, band, ring and label, the trend line over them all', () => {
    const parts = draw('fib-circles', POINTS, only([0.236, 0.5, 1]));
    expect(painted(parts)).toEqual([
      ...['band #F23645 0.2', 'curve #F23645', '0.236'],
      ...['band #089981 0.2', 'curve #089981', '0.5'],
      ...['band #808080 0.2', 'curve #808080', '1'],
      'line #808080 dashed',
    ]);
    // The first band is all of its circle; the next leave out what's inside the one before.
    const bands = parts.steps.flatMap((step) => ('band' in step ? [step.band.loops.length] : []));
    expect(bands).toEqual([1, 2, 2]);
  });

  it('have each label at the foot of its circle, where TradingView’s are', () => {
    const { labels, arcs } = draw('fib-circles', POINTS);
    labels.forEach((label, i) => {
      const { centre, ry } = arcs[i] as (typeof arcs)[number];
      // Its image: the text's own end 8 px left of the circle's lowest point.
      expect(label.left + label.width).toBeCloseTo(centre.x - 8);
      expect(label.top + label.height / 2).toBeCloseTo(centre.y + ry + 1);
      expect([label.size, label.color]).toEqual([12, (arcs[i] as { color: string }).color]);
    });
    const percents = draw('fib-circles', POINTS, (style) => {
      style.fib.percents = true;
    });
    expect(percents.labels.slice(0, 3).map((label) => label.lines[0])).toEqual([
      '23.60%',
      '38.20%',
      '50.00%',
    ]);
  });

  it('leave out what the settings turn off', () => {
    const off = (change: (style: DrawingStyle) => void) =>
      painted(
        draw('fib-circles', POINTS, (style) => {
          only([1, 1.618])(style);
          change(style);
        }),
      );
    expect(off((style) => Object.assign(style, { lineVisible: false }))).not.toContain(
      'line #808080 dashed',
    );
    expect(off((style) => Object.assign(style.fill, { on: false }))).toEqual([
      ...['curve #808080', '1', 'curve #2962FF', '1.618', 'line #808080 dashed'],
    ]);
    expect(off((style) => Object.assign(style.fib, { showLevels: false }))).toEqual([
      ...['band #808080 0.2', 'curve #808080', 'band #2962FF 0.2', 'curve #2962FF'],
      'line #808080 dashed',
    ]);
  });

  it('draw nothing for a level at 0, and one below 0 as far out as above it', () => {
    const { arcs } = draw(
      'fib-circles',
      [
        { x: 0, y: 0 },
        { x: 200, y: 100 },
      ],
      (style) => {
        only([0.236, 0.5])(style);
        Object.assign(style.levels[0] as object, { coeff: 0 });
        Object.assign(style.levels[2] as object, { coeff: -0.5 });
      },
    );
    expect(arcs).toMatchObject([{ coeff: -0.5, rx: 50, ry: 25, level: 2 }]);
  });

  it('have no band where the pane is all inside the circle before', () => {
    const near = [device(1700, 980), device(1702, 978)];
    const far = [
      { x: -4000, y: -4000 },
      { x: 5000, y: 5000 },
    ];
    const bands = (points: Pt[]) =>
      painted(draw('fib-circles', points, only([1, 1.618]))).filter((step) =>
        step?.startsWith('band'),
      );
    expect(bands(near)).toEqual(['band #808080 0.2', 'band #2962FF 0.2']);
    // Level 1's circle holds the whole pane, 1.618's round it: the one band is level 1's.
    expect(bands(far)).toEqual(['band #808080 0.2']);
  });

  it('are lines with no bands where their points are on one bar', () => {
    const parts = draw(
      'fib-circles',
      [
        { x: 300, y: 500 },
        { x: 300, y: 400 },
      ],
      only([1, 1.618]),
    );
    expect(painted(parts).filter((step) => step?.startsWith('band'))).toEqual([]);
    expect(parts.arcs.map((arc) => [arc.rx, arc.ry])).toEqual([
      [0, 50],
      [0, expect.closeTo(80.9)],
    ]);
  });
});

describe('Fib speed resistance arcs', () => {
  /** TradingView's image: its centre, and a point 2 as far from it as its 1 is, up and right. */
  const CENTRE = device(1743, 1555.75);
  const R = 253.65 / 2.5;
  const POINTS = [CENTRE, { x: CENTRE.x + R * Math.SQRT1_2, y: CENTRE.y - R * Math.SQRT1_2 }];

  it('are half circles over point 1, as big as TradingView’s', () => {
    const { arcs } = draw('fib-speed-resistance-arcs', POINTS);
    const image = { 1.618: 410.41, 2.618: 663.04, 3.618: 917.84, 4.236: 1074.67, 4.618: 1171.38 };
    for (const [coeff, r] of Object.entries(image)) {
      const arc = arcs.find((one) => one.coeff === Number(coeff));
      expect(Math.abs((arc?.rx ?? 0) - r / 2.5)).toBeLessThan(0.5);
      expect(arc?.rx).toBe(arc?.ry);
    }
    for (const arc of arcs) {
      expect([degrees(arc.from), degrees(arc.to)]).toEqual([180, 360]);
      expect(arc.centre).toEqual(CENTRE);
    }
  });

  it('are under point 1 where point 2 is, and over it with both at one price', () => {
    const half = (p2: Pt) => {
      const { arcs, labels } = draw('fib-speed-resistance-arcs', [CENTRE, p2], only([1]));
      const [arc] = arcs;
      return [arc?.from, (labels[0]?.top ?? 0) + 5 > CENTRE.y ? 'under' : 'over'];
    };
    expect(half({ x: CENTRE.x + 50, y: CENTRE.y + 80 })).toEqual([0, 'under']);
    expect(half({ x: CENTRE.x - 50, y: CENTRE.y - 80 })).toEqual([Math.PI, 'over']);
    expect(half({ x: CENTRE.x + 50, y: CENTRE.y })).toEqual([Math.PI, 'over']);
  });

  it('end their bands on point 1’s own height, as TradingView’s do, and nothing with the line', () => {
    const { steps } = draw('fib-speed-resistance-arcs', POINTS, only([1, 1.618]));
    const loops = steps.flatMap((step) => ('band' in step ? step.band.loops : []));
    for (const { from, pieces } of loops) {
      const ys = [from, ...pieces.map((piece) => piece.to)].map((p) => p.y);
      expect(Math.max(...ys)).toBeCloseTo(CENTRE.y, 6);
    }
    expect(painted(draw('fib-speed-resistance-arcs', POINTS, only([1, 1.618])))).toEqual([
      ...['band #808080 0.2', 'curve #808080', '1'],
      ...['band #2962FF 0.2', 'curve #2962FF', '1.618'],
      'line #808080 dashed',
    ]);
  });

  it('go all the way round with Full circles, their labels where the half’s are', () => {
    const full = (style: DrawingStyle) => {
      only([1])(style);
      style.fib.fullCircles = true;
    };
    const half = draw('fib-speed-resistance-arcs', POINTS, only([1]));
    const { arcs, labels, steps } = draw('fib-speed-resistance-arcs', POINTS, full);
    expect(arcs[0]).toMatchObject({ from: Math.PI, to: 3 * Math.PI });
    expect(labels).toEqual(half.labels);
    const [band] = steps.flatMap((step) => ('band' in step ? step.band.loops : []));
    const lowest = Math.max(...(band as Curve).pieces.map((piece) => piece.to.y));
    expect(lowest).toBeCloseTo(CENTRE.y + R);
  });
});

describe('a Fib wedge', () => {
  /** TradingView's image: its apex, its sides' angles and its arcs' own radius, device px. */
  const APEX = device(1167.73, 299.82);
  const at = (angle: number, r: number): Pt => ({
    x: APEX.x + (r / 2.5) * Math.cos((angle * Math.PI) / 180),
    y: APEX.y + (r / 2.5) * Math.sin((angle * Math.PI) / 180),
  });
  // Its third point is on a bar, 2.5 device px further out than its second.
  const POINTS = [APEX, at(35.463, 1194.05), at(58.227, 1196.5)];

  it('has its arcs where TradingView’s are, between its two sides', () => {
    const { arcs, lines } = draw('fib-wedge', POINTS);
    const image = [281.89, 456.19, 597.04, 737.94, 938.61, 1194.03];
    expect(arcs).toHaveLength(6);
    arcs.forEach((arc, i) => {
      expect(Math.abs(arc.rx - (image[i] as number) / 2.5)).toBeLessThan(0.2);
      expect(degrees(arc.from)).toBeCloseTo(35.463);
      expect(degrees(arc.to)).toBeCloseTo(58.227);
    });
    // Each side ends at its own point, the second past the arc as in its image.
    expect(lines).toEqual([
      [POINTS[0], POINTS[1]],
      [POINTS[0], POINTS[2]],
    ]);
  });

  it('is painted sides first, then every band, then each arc and its label', () => {
    expect(painted(draw('fib-wedge', POINTS, only([0.236, 0.5, 1])))).toEqual([
      ...['line #808080 solid', 'line #808080 solid'],
      ...['band #F23645 0.2', 'band #4CAF50 0.2', 'band #808080 0.2'],
      ...['curve #F23645', '0.236', 'curve #4CAF50', '0.5', 'curve #808080', '1'],
    ]);
  });

  it('has each label at its arc’s middle, as TradingView’s', () => {
    const { labels } = draw('fib-wedge', POINTS);
    // Its image's anchors: 0.5's at (1576.1, 735.4), 1's at (1984.4, 1170.9) device px.
    for (const [text, x, y] of [
      ['0.5', 1576.1, 735.4],
      ['1', 1984.4, 1170.9],
    ] as const) {
      const label = labels.find((one) => one.lines[0] === text);
      expect((label?.left ?? 0) + (label?.width ?? 0) + 8).toBeCloseTo(x / 2.5, 0);
      expect((label?.top ?? 0) + 5).toBeCloseTo(y / 2.5, 0);
    }
  });

  it('is the narrower side of its two, whichever way round they are', () => {
    const angles = (second: number, third: number) => {
      const { arcs } = draw('fib-wedge', [APEX, at(second, 300), at(third, 300)], only([1]));
      const [arc] = arcs;
      return [arc?.from ?? 0, (arc?.to ?? 0) - (arc?.from ?? 0)].map((angle) =>
        Math.round((degrees(angle) + 360) % 360),
      );
    };
    expect(angles(20, 80)).toEqual([20, 60]);
    expect(angles(80, 20)).toEqual([20, 60]);
    // Across the angle they're counted from, both ways.
    expect(angles(170, 200)).toEqual([170, 30]);
    expect(angles(200, 170)).toEqual([170, 30]);
    expect(angles(10, 300)).toEqual([300, 70]);
  });

  it('fills the same bands whichever way round its sides are', () => {
    const corners = (points: Pt[]) =>
      draw('fib-wedge', points, only([0.5, 1])).steps.flatMap((step) =>
        'band' in step
          ? step.band.loops.flatMap(({ from, pieces }) =>
              [from, ...pieces.map((piece) => piece.to)].map(
                (p) => `${p.x.toFixed(3)} ${p.y.toFixed(3)}`,
              ),
            )
          : [],
      );
    const one = corners([APEX, at(20, 300), at(80, 300)]);
    expect(one.length).toBeGreaterThan(8);
    expect(new Set(corners([APEX, at(80, 300), at(20, 300)]))).toEqual(new Set(one));
  });

  it('is the line between its first two until its third is down', () => {
    const parts = draw('fib-wedge', POINTS.slice(0, 2));
    expect(painted(parts)).toEqual(['line #808080 solid']);
    expect([parts.arcs, parts.handles.length]).toEqual([[], 2]);
  });

  it('ends its second side on its arc once a scale has moved its point off it', () => {
    const far = at(58.227, 1000);
    const { lines, handles } = draw('fib-wedge', [...POINTS.slice(0, 2), far]);
    const end = lines[1]?.[1] as Pt;
    expect(Math.hypot(end.x - APEX.x, end.y - APEX.y)).toBeCloseTo(1194.05 / 2.5);
    expect(handles[2]).toMatchObject({ x: end.x, y: end.y, point: 2 });
    // Half a bar off it is where its bar puts it: kept.
    const near = at(58.227, 1194.05 + 2.5 * 5);
    expect(draw('fib-wedge', [...POINTS.slice(0, 2), near]).lines[1]?.[1]).toEqual(near);
  });

  it('takes its third point on its arc, towards the pointer', () => {
    const p1 = { x: 100, y: 100 };
    const p2 = { x: 400, y: 100 };
    expect(wedgeEnd(p1, p2, { x: 100, y: 160 })).toEqual({ x: 100, y: 400 });
    expect(wedgeEnd(p1, p2, p1)).toEqual(p2);
  });
});

/** Read along the curve of its image: how far it has turned, degrees, and how many fifths out. */
const SPIRAL_READ = [
  [300, 3.567],
  [400, 6.192],
  [470, 8.878],
  [520, 11.733],
  [565, 14.821],
  [600, 18.01],
  [650, 23.306],
  [700, 30.743],
  [745, 38.816],
  [790, 49.729],
  [840, 64.602],
  [870, 76.313],
] as const;

describe('a Fib spiral', () => {
  /** TradingView's image, 2,560 × 1,600 at 2: its centre, its ray's angle and a fifth of it. */
  const CENTRE = { x: 1303.03 / 2, y: 413.77 / 2 };
  const UNIT = 13.556 / 2;
  const ANGLE = (39.966 * Math.PI) / 180;
  const P2 = { x: CENTRE.x + 5 * UNIT * Math.cos(ANGLE), y: CENTRE.y + 5 * UNIT * Math.sin(ANGLE) };
  const reach = (p: Pt) => Math.hypot(p.x - CENTRE.x, p.y - CENTRE.y) / UNIT;

  it('is a Fibonacci number of fifths out at each quarter turn, clockwise', () => {
    const line = spiralLine(CENTRE, P2, false);
    expect(line).toHaveLength(500);
    const quarters = Array.from({ length: 10 }, (_, i) => line[i * 50] as Pt);
    expect(quarters.map((p) => Math.round(reach(p) * 1000) / 1000)).toEqual([
      0, 1, 2, 3, 5, 8, 13, 21, 34, 55,
    ]);
    // A quarter turn on from the ray, clockwise on screen: down and to its left.
    const quarter = quarters[1] as Pt;
    expect(quarter.x).toBeLessThan(CENTRE.x);
    expect(quarter.y).toBeGreaterThan(CENTRE.y);
    // Back on the ray after a whole turn, where 5 fifths is point 2 itself.
    expect((quarters[4] as Pt).x).toBeCloseTo(P2.x);
    expect((quarters[4] as Pt).y).toBeCloseTo(P2.y);
  });

  it('is where TradingView’s is between its quarters', () => {
    // Read along its image's curve: turned this far, this many fifths out.
    const line = spiralLine(CENTRE, P2, false);
    for (const [turned, out] of SPIRAL_READ) {
      const step = (turned / 90) * 50;
      const [a, b] = [line[Math.floor(step)] as Pt, line[Math.ceil(step)] as Pt];
      const mine = reach(a) + (reach(b) - reach(a)) * (step - Math.floor(step));
      expect(Math.abs(mine - out) * UNIT, `${turned}°`).toBeLessThan(0.5);
    }
  });

  it('turns the other way with Counterclockwise', () => {
    const other = spiralLine(CENTRE, P2, true);
    const line = spiralLine(CENTRE, P2, false);
    // One the other's mirror in the ray: as far out, turned as far the other way.
    for (const i of [30, 150, 333]) {
      const [a, b] = [line[i] as Pt, other[i] as Pt];
      expect(reach(a)).toBeCloseTo(reach(b));
      const turned = (p: Pt) => Math.atan2(p.y - CENTRE.y, p.x - CENTRE.x) - ANGLE;
      expect(Math.cos(turned(a))).toBeCloseTo(Math.cos(turned(b)));
      expect(Math.sin(turned(a))).toBeCloseTo(-Math.sin(turned(b)));
    }
  });

  it('has a ray from its centre through point 2, on to the pane’s edge, in its own color', () => {
    const parts = draw('fib-spiral', [CENTRE, P2]);
    const [ray] = parts.lines;
    expect(ray?.[0]).toEqual(CENTRE);
    expect(ray?.[1].y).toBeGreaterThan(SIZE.height);
    expect(new Set(painted(parts))).toEqual(new Set(['line #00BCD4 solid', 'curve #00BCD4']));
    expect(parts.paths).toEqual([{ points: spiralLine(CENTRE, P2, false), closed: false }]);
    expect([parts.arcs, parts.labels]).toEqual([[], []]);
  });
});
