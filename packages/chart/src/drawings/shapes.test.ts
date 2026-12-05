import { defaultDrawingStyle } from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import type { Pt } from './geometry';
import {
  ARROW_MARK,
  arcPoints,
  arcShape,
  arrowMarkerShape,
  arrowMarkShape,
  CURVE_BEND,
  circleShape,
  curveAt,
  curveBends,
  curveControl,
  curvePoints,
  curveShape,
  DOUBLE_CURVE_BEND,
  doubleCurvePieces,
  dragArc,
  dragCircle,
  dragEllipse,
  dragRectangle,
  dragRotatedRectangle,
  dragShapeHandle,
  ellipseCircle,
  ellipseShape,
  MARKER_DOT,
  MARKER_MIN_LENGTH,
  markerEdge,
  markerHead,
  pathShape,
  polylineShape,
  rectangleShape,
  rotatedCorners,
  rotatedRectangleShape,
  SHAPE_EDGE,
  STROKE_SMOOTH,
  shapeParts,
  smoothStroke,
  squareCorner,
  strokeShape,
  triangleShape,
} from './shapes';

const size = { width: 800, height: 400 };
const close = (a: Pt | undefined, b: Pt, digits = 6) => {
  expect(a?.x).toBeCloseTo(b.x, digits);
  expect(a?.y).toBeCloseTo(b.y, digits);
};

describe('a rectangle (D4a)', () => {
  const style = defaultDrawingStyle('rectangle');

  it('lies between its two corners, filled, with round corner handles and square edge ones', () => {
    const parts = rectangleShape({ x: 300, y: 50 }, { x: 100, y: 150 }, style, size);
    expect(parts.paths?.[0]?.points).toEqual([
      { x: 100, y: 50 },
      { x: 300, y: 50 },
      { x: 300, y: 150 },
      { x: 100, y: 150 },
    ]);
    expect(parts.paths?.[0]?.closed).toBe(true);
    // Its edges run along the pixels, so its border is drawn on whole device pixels.
    expect(parts.paths?.[0]?.square).toBe(true);
    expect(parts.fills[0]?.color).toBe('#9C27B033');
    expect(parts.handles.map(({ x, y, point, square }) => [x, y, point, square])).toEqual([
      [300, 50, 0, false],
      [100, 50, 1, false],
      [100, 150, 2, false],
      [300, 150, 3, false],
      [200, 50, 4, true],
      [100, 100, 5, true],
      [200, 150, 6, true],
      [300, 100, 7, true],
    ]);
    // No middle line until it's turned on.
    expect(parts.looks).toEqual([]);
  });

  it('runs to the pane’s edge on a side it extends to, its handles staying at its corners', () => {
    const both = { ...style, extendLeft: true, extendRight: true };
    const parts = rectangleShape({ x: 100, y: 50 }, { x: 300, y: 150 }, both, size);
    const xs = parts.paths?.[0]?.points.map((point) => point.x);
    expect(xs).toEqual([
      -SHAPE_EDGE,
      size.width + SHAPE_EDGE,
      size.width + SHAPE_EDGE,
      -SHAPE_EDGE,
    ]);
    expect(parts.handles[0]).toMatchObject({ x: 100, y: 50 });
    // Its text runs along the part of it on the pane.
    expect(parts.frame?.upper).toEqual([
      { x: 0, y: 50 },
      { x: size.width, y: 50 },
    ]);
  });

  it('draws its middle line halfway down, on a whole pixel, in its own look', () => {
    const on = { ...style, middleLine: { ...style.middleLine, visible: true } };
    const parts = rectangleShape({ x: 100, y: 50 }, { x: 300, y: 151 }, on, size);
    expect(parts.looks).toEqual([
      { a: { x: 100, y: 100 }, b: { x: 300, y: 100 }, ...on.middleLine },
    ]);
  });

  it('moves the corner or edge dragged, and keeps a square with Shift', () => {
    const points = [
      { x: 100, y: 50 },
      { x: 300, y: 150 },
    ];
    expect(dragRectangle(points, 0, { x: 90, y: 40 })).toEqual([
      { x: 90, y: 40 },
      { x: 300, y: 150 },
    ]);
    expect(dragRectangle(points, 1, { x: 310, y: 45 })).toEqual([
      { x: 100, y: 45 },
      { x: 310, y: 150 },
    ]);
    expect(dragRectangle(points, 3, { x: 95, y: 160 })).toEqual([
      { x: 95, y: 50 },
      { x: 300, y: 160 },
    ]);
    // An edge's middle moves only that edge.
    expect(dragRectangle(points, 5, { x: 350, y: 999 })).toEqual([
      { x: 100, y: 50 },
      { x: 350, y: 150 },
    ]);
    expect(dragRectangle(points, 4, { x: 999, y: 20 })).toEqual([
      { x: 100, y: 20 },
      { x: 300, y: 150 },
    ]);
    expect(squareCorner({ x: 100, y: 100 }, { x: 160, y: 80 })).toEqual({ x: 160, y: 40 });
    expect(squareCorner({ x: 100, y: 100 }, { x: 40, y: 103 })).toEqual({ x: 40, y: 160 });
  });
});

describe('a rotated rectangle (D4a)', () => {
  const style = defaultDrawingStyle('rotated-rectangle');
  // A first edge going right and down at 45°, the third point 10√2 px off it, below.
  const p0 = { x: 0, y: 0 };
  const p1 = { x: 100, y: 100 };
  const p2 = { x: 40, y: 60 };

  it('has its first edge from the first point to the second, as wide as the third is from it', () => {
    const corners = rotatedCorners([p0, p1, p2]);
    close(corners?.[0], p0);
    close(corners?.[1], p1);
    close(corners?.[2], { x: 90, y: 110 });
    close(corners?.[3], { x: -10, y: 10 });
    const parts = rotatedRectangleShape([p0, p1, p2], style);
    expect(parts.handles).toHaveLength(6);
    close(parts.handles[4], { x: 50, y: 50 });
    close(parts.handles[5], { x: 40, y: 60 });
    expect(parts.fills[0]?.color).toBe('#4CAF5033');
  });

  it('turns about one end of its first edge, as wide as before', () => {
    const next = dragRotatedRectangle([p0, p1, p2], 1, { x: 100, y: 0 });
    const corners = rotatedCorners(next ?? []);
    close(corners?.[1], { x: 100, y: 0 });
    close(corners?.[2], { x: 100, y: 10 * Math.SQRT2 });
  });

  it('resizes from a far corner the way it lies, the corner opposite staying', () => {
    const next = dragRotatedRectangle([p0, p1, p2], 2, { x: 50, y: 80 });
    const corners = rotatedCorners(next ?? []);
    close(corners?.[0], p0);
    // Along its edge (50 + 80)/√2, across it (80 − 50)/√2.
    close(corners?.[1], { x: 65, y: 65 });
    close(corners?.[2], { x: 50, y: 80 });
  });

  it('moves its first edge across from that edge’s middle, its far edge staying', () => {
    const next = dragRotatedRectangle([p0, p1, p2], 4, { x: 45, y: 55 });
    const corners = rotatedCorners(next ?? []);
    close(corners?.[0], { x: -5, y: 5 });
    close(corners?.[2], { x: 90, y: 110 });
  });

  it('sets its width from the far edge’s middle', () => {
    const next = dragRotatedRectangle([p0, p1, p2], 5, { x: 30, y: 70 });
    const corners = rotatedCorners(next ?? []);
    close(corners?.[3], { x: -20, y: 20 });
  });

  it('is only a line while its first edge has no length', () => {
    expect(rotatedRectangleShape([p0, p0, p2], style).fills).toEqual([]);
  });
});

describe('a circle (D4a)', () => {
  const style = defaultDrawingStyle('circle');

  it('goes round its centre through its edge point, a radius in pixels', () => {
    const parts = circleShape(
      [
        { x: 200, y: 100 },
        { x: 230, y: 140 },
      ],
      style,
    );
    const ring = parts.paths?.[0]?.points ?? [];
    expect(ring.length).toBeGreaterThanOrEqual(48);
    for (const point of ring) {
      expect(Math.hypot(point.x - 200, point.y - 100)).toBeCloseTo(50, 9);
    }
    expect(parts.handles.map(({ x, y, point }) => [x, y, point])).toEqual([
      [200, 100, 0],
      [230, 140, 1],
    ]);
    expect(parts.frame?.upper).toEqual([
      { x: 150, y: 100 },
      { x: 250, y: 100 },
    ]);
  });

  it('moves whole from its centre and sets its radius from its edge point', () => {
    const points = [
      { x: 200, y: 100 },
      { x: 230, y: 140 },
    ];
    expect(dragCircle(points, 0, { x: 210, y: 90 })).toEqual([
      { x: 210, y: 90 },
      { x: 240, y: 130 },
    ]);
    expect(dragCircle(points, 1, { x: 260, y: 100 })).toEqual([
      { x: 200, y: 100 },
      { x: 260, y: 100 },
    ]);
  });
});

describe('an ellipse (D4a)', () => {
  const style = defaultDrawingStyle('ellipse');
  const p0 = { x: 100, y: 100 };
  const p1 = { x: 300, y: 100 };
  const p2 = { x: 180, y: 60 };

  it('has its first axis between its first two points, its other half as far as the third', () => {
    const parts = ellipseShape([p0, p1, p2], style);
    const ring = parts.paths?.[0]?.points ?? [];
    for (const point of ring) {
      const u = (point.x - 200) / 100;
      const v = (point.y - 100) / 40;
      expect(u * u + v * v).toBeCloseTo(1, 9);
    }
    expect(parts.handles.map(({ x, y }) => [x, y])).toEqual([
      [100, 100],
      [300, 100],
      [200, 60],
      [200, 140],
    ]);
  });

  it('turns with its first axis at any angle', () => {
    const parts = ellipseShape(
      [
        { x: 0, y: 0 },
        { x: 60, y: 80 },
        { x: 50, y: 15 },
      ],
      style,
    );
    // The other axis a quarter turn from the first (0.8, −0.6 the third point's way), as far
    // out as the third point is from the first: |(50, 15) · (−0.8, 0.6)| = 31 px.
    close(parts.handles[2], { x: 30 + 0.8 * 31, y: 40 - 0.6 * 31 });
    close(parts.handles[3], { x: 30 - 0.8 * 31, y: 40 + 0.6 * 31 });
  });

  it('is a circle with Shift: its third point as far out as half its first axis', () => {
    close(ellipseCircle({ x: 0, y: 0 }, { x: 100, y: 0 }), { x: 50, y: 50 });
  });

  it('keeps its other half as an end of its first axis moves, and sets it from the other’s', () => {
    const moved = dragEllipse([p0, p1, p2], 1, { x: 100, y: 300 }) ?? [];
    // Now upright, 40 px out the same side as before.
    close(moved[2], { x: 140, y: 200 });
    const wider = dragEllipse([p0, p1, p2], 3, { x: 250, y: 170 }) ?? [];
    close(wider[2], { x: 200, y: 170 });
  });
});

describe('a triangle (D4a)', () => {
  it('joins its three points, a handle on each, filled', () => {
    const points = [
      { x: 0, y: 0 },
      { x: 50, y: 80 },
      { x: 100, y: 0 },
    ];
    const parts = triangleShape(points, defaultDrawingStyle('triangle'));
    expect(parts.paths?.[0]).toEqual({ points, closed: true });
    expect(parts.handles.map((handle) => handle.point)).toEqual([0, 1, 2]);
    expect(parts.fills[0]?.points).toEqual(points);
  });
});

describe('an arc (D4a)', () => {
  const style = defaultDrawingStyle('arc');

  it('is a 60° circular arc stretched to the bulge, as TradingView’s measured one', () => {
    const p0 = { x: 0, y: 100 };
    const p1 = { x: 400, y: 100 };
    const arc = arcPoints([p0, p1, { x: 123, y: 340 }]);
    expect(arc).not.toBeNull();
    const points = arc?.points ?? [];
    close(points[0], p0);
    close(points[points.length - 1], p1);
    close(arc?.apex, { x: 200, y: 340 });
    // Its depth halfway out from its middle is 76.3% of its height (the 60° cap's; a parabola's
    // would be 75%, a half ellipse's 86.6%).
    const at = points.reduce((best, point) =>
      Math.abs(point.x - 300) < Math.abs(best.x - 300) ? point : best,
    );
    const share = (Math.sqrt(4 - 0.25) - Math.sqrt(3)) / (2 - Math.sqrt(3));
    expect((at.y - 100) / 240).toBeCloseTo(share, 2);
  });

  it('bulges the third point’s way, its handles at its ends and the top of its bulge', () => {
    const parts = arcShape(
      [
        { x: 0, y: 100 },
        { x: 400, y: 100 },
        { x: 300, y: 20 },
      ],
      style,
    );
    close(parts.handles[2], { x: 200, y: 20 });
    expect(Math.min(...(parts.paths?.[0]?.points.map((point) => point.y) ?? []))).toBeCloseTo(
      20,
      6,
    );
    expect(parts.fills[0]?.color).toBe('#E91E6333');
    expect(parts.fillsTakeClicks).toBe(false);
  });

  it('is a line while it bulges less than a pixel', () => {
    const parts = arcShape(
      [
        { x: 0, y: 100 },
        { x: 400, y: 100 },
        { x: 200, y: 100.5 },
      ],
      style,
    );
    expect(parts.paths?.[0]?.points).toEqual([
      { x: 0, y: 100 },
      { x: 400, y: 100 },
    ]);
    expect(parts.fills).toEqual([]);
  });

  it('keeps its bulge as an end moves, and sets it from its middle', () => {
    const points = [
      { x: 0, y: 100 },
      { x: 400, y: 100 },
      { x: 200, y: 300 },
    ];
    const moved = dragArc(points, 0, { x: 0, y: 500 }) ?? [];
    // Still 200 px out from its middle, a quarter turn from its new line: (1, 1)/√2 that way.
    close(moved[2], { x: 200 + 200 / Math.SQRT2, y: 300 + 200 / Math.SQRT2 });
    expect(dragArc(points, 2, { x: 210, y: 50 })?.[2]).toEqual({ x: 210, y: 50 });
  });
});

describe('a curve and a double curve, as TradingView’s (D4b)', () => {
  // TradingView's own curves, measured on the user's screenshots of 30 November 2026 (2x): each
  // handle's centre (its ring's 148 pixels), and points along each curve (its pixels' mean).
  const curve = [
    { x: 354, y: 484 },
    { x: 844, y: 524 },
    { x: 542, y: 850 },
  ];
  const curveSeen = [
    [370.6, 564.4],
    [395.1, 655.8],
    [422.6, 729.9],
    [452.9, 786.3],
    [486.1, 825.1],
    [522.6, 845.9],
    [561.7, 849.1],
    [603.7, 834.8],
    [649.0, 802.5],
    [696.9, 752.9],
    [747.5, 685.5],
    [801.7, 599.5],
  ];
  const double = [
    { x: 264, y: 652 },
    { x: 665, y: 298 },
    { x: 127, y: 399 },
    { x: 801, y: 551 },
  ];
  const doubleSeen = [
    [234.7, 627.2],
    [157.5, 554.5],
    [94.7, 475.5],
    [91.5, 415.4],
    [188.3, 399.2],
    [362.8, 442.1],
    [564.3, 507.3],
    [738.8, 550.6],
    [836.8, 535.2],
    [834.3, 474.7],
    [772.0, 396.0],
    [694.4, 323.1],
  ];
  /** How far a point is from a line through many points. */
  const offBy = (p: Pt, line: readonly Pt[]) => {
    let best = Number.POSITIVE_INFINITY;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1] as Pt;
      const b = line[i] as Pt;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const t = Math.max(
        0,
        Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)),
      );
      best = Math.min(best, Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)));
    }
    return best;
  };

  it('bend after two clicks as D4a’s did: a curve 7.5% off at its middle, a double 10% at its thirds', () => {
    const [bend] = curveBends({ x: 0, y: 0 }, { x: 200, y: 0 }, 1);
    close(bend, { x: 100, y: 200 * CURVE_BEND });
    expect(CURVE_BEND).toBe(0.075);
    const [b1, b2] = curveBends({ x: 0, y: 0 }, { x: 300, y: 0 }, 2);
    close(b1, { x: 100, y: 30 });
    close(b2, { x: 200, y: 30 });
    expect(DOUBLE_CURVE_BEND).toBe(0.1);
  });

  it('run a curve through its bend point at its middle, as TradingView’s, within 2 px of its pixels', () => {
    close(curveAt(curve, 0), curve[0] as Pt);
    close(curveAt(curve, 1), curve[1] as Pt);
    close(curveAt(curve, 0.5), curve[2] as Pt);
    close(curveControl(curve[0] as Pt, curve[1] as Pt, curve[2] as Pt), { x: 485, y: 1196 });
    const line = curvePoints('curve', curve);
    for (const [x, y] of curveSeen)
      expect(offBy({ x: x as number, y: y as number }, line)).toBeLessThan(2);
  });

  it('run a double curve through its four points in order, as TradingView’s, within 2.5 px of its pixels', () => {
    const line = curvePoints('double-curve', double);
    close(line[0], double[0] as Pt);
    close(line[line.length - 1], double[1] as Pt);
    for (const point of double) expect(offBy(point, line)).toBeLessThan(1e-6);
    for (const [x, y] of doubleSeen) {
      expect(offBy({ x: x as number, y: y as number }, line)).toBeLessThan(2.5);
    }
    // Each bend's controls a quarter of next − previous either side of it.
    const [one, two] = doubleCurvePieces(
      double[0] as Pt,
      double[1] as Pt,
      double[2] as Pt,
      double[3] as Pt,
    );
    close(one[2], { x: 127 - (801 - 264) / 4, y: 399 - (551 - 652) / 4 });
    close(two[1], { x: 127 + (801 - 264) / 4, y: 399 + (551 - 652) / 4 });
  });

  it('run on past an end they extend to, with arrows at their ends, and no guide lines', () => {
    const style = { ...defaultDrawingStyle('curve'), extendRight: true, leftEnd: 'arrow' as const };
    const points = [
      { x: 0, y: 0 },
      { x: 200, y: 0 },
      { x: 100, y: 50 },
    ];
    const parts = curveShape('curve', points, style);
    const drawn = parts.paths?.[0]?.points ?? [];
    close(drawn[0], { x: 0, y: 0 });
    // Past its end, on to t = 5.
    close(drawn[drawn.length - 1], curveAt(points, 5));
    expect(parts.arrows).toHaveLength(1);
    close(parts.arrows?.[0]?.[0], { x: 0, y: 0 });
    // The curve alone: no guide lines from its ends to its bend points.
    expect(parts.lines).toEqual([]);
    expect(parts.paths).toHaveLength(1);
    expect(parts.handles.map((h) => [h.x, h.y, h.point])).toEqual([
      [0, 0, 0],
      [200, 0, 1],
      [100, 50, 2],
    ]);
    // Its background, when on, between it and its ends' line, not past them.
    expect(parts.fills).toEqual([]);
    const filled = curveShape('curve', points, {
      ...style,
      fill: { on: true, color: '#2962FF33' },
    });
    const fill = filled.fills[0]?.points ?? [];
    close(fill[fill.length - 1], { x: 200, y: 0 });
    // An arrow at its right end too; an extended end keeps its arrow at its point (D4c).
    const both = curveShape('curve', points, { ...style, extendRight: false, rightEnd: 'arrow' });
    expect(both.arrows).toHaveLength(2);
    close(both.arrows?.[1]?.[0], { x: 200, y: 0 });
    const extended = curveShape('curve', points, { ...style, rightEnd: 'arrow' });
    expect(extended.arrows).toHaveLength(2);
    close(extended.arrows?.[1]?.[0], { x: 200, y: 0 });
    // A double curve runs its end pieces on.
    const doubleStyle = { ...defaultDrawingStyle('double-curve'), extendLeft: true };
    const run = curveShape('double-curve', double, doubleStyle).paths?.[0]?.points ?? [];
    expect(offBy(double[0] as Pt, run)).toBeLessThan(1e-6);
    expect(Math.hypot((run[0]?.x ?? 0) - 264, (run[0]?.y ?? 0) - 652)).toBeGreaterThan(50);
  });

  it('move only the point dragged', () => {
    expect(dragShapeHandle('curve', curve, 2, { x: 0, y: 0 })).toBeUndefined();
    expect(dragShapeHandle('double-curve', double, 3, { x: 0, y: 0 })).toBeUndefined();
    expect(dragShapeHandle('triangle', curve, 1, { x: 0, y: 0 })).toBeUndefined();
  });
});

describe('the Path and Polyline (D4b)', () => {
  const points = [
    { x: 0, y: 0 },
    { x: 100, y: 50 },
    { x: 200, y: 0 },
    { x: 300, y: 80 },
  ];

  it('draws a path through its points, an arrow at its end, a handle on each point', () => {
    const parts = pathShape(points, defaultDrawingStyle('path'));
    expect(parts.paths).toEqual([{ points, closed: false }]);
    expect(parts.fills).toEqual([]);
    expect(parts.handles.map((h) => [h.x, h.y, h.point, h.square])).toEqual(
      points.map((p, i) => [p.x, p.y, i, false]),
    );
    expect(parts.arrows).toEqual([[points[3], points[2]]]);
    const both = pathShape(points, { ...defaultDrawingStyle('path'), leftEnd: 'arrow' });
    expect(both.arrows).toEqual([
      [points[0], points[1]],
      [points[3], points[2]],
    ]);
    const none = pathShape(points, { ...defaultDrawingStyle('path'), rightEnd: 'normal' });
    expect(none.arrows).toEqual([]);
    expect(dragShapeHandle('path', points, 2, { x: 0, y: 0 })).toBeUndefined();
  });

  it('draws a polyline open with no background, or closed into a filled shape', () => {
    const style = defaultDrawingStyle('polyline');
    const open = polylineShape(points, style, false);
    expect(open.paths).toEqual([{ points, closed: false }]);
    expect(open.fills).toEqual([]);
    const shut = polylineShape(points, style, true);
    expect(shut.paths).toEqual([{ points, closed: true }]);
    expect(shut.fills).toEqual([{ points, color: '#00BCD433', opacity: 1 }]);
    expect(shut.fillsTakeClicks).toBe(true);
    expect(shut.handles).toHaveLength(4);
    // Turned off, no background; two points never close.
    expect(
      polylineShape(points, { ...style, fill: { ...style.fill, on: false } }, true).fills,
    ).toEqual([]);
    expect(polylineShape(points.slice(0, 2), style, true).paths?.[0]?.closed).toBe(false);
  });
});

describe('the Brush and Highlighter (D4b)', () => {
  it('smooths a stroke, its ends where they were, a straight one staying straight', () => {
    expect(STROKE_SMOOTH).toBe(5);
    const zigzag = Array.from({ length: 21 }, (_, i) => ({ x: i * 10, y: i % 2 === 0 ? 0 : 20 }));
    const smooth = smoothStroke(zigzag);
    close(smooth[0], zigzag[0] as Pt);
    close(smooth[smooth.length - 1], zigzag[20] as Pt);
    // Each step of 22 px cut into four: more points, and the zigzag's swing mostly gone.
    expect(smooth.length).toBeGreaterThan(zigzag.length);
    const middle = smooth.slice(10, -10);
    const swing = Math.max(...middle.map((p) => p.y)) - Math.min(...middle.map((p) => p.y));
    expect(swing).toBeLessThan(6);
    const straight = Array.from({ length: 10 }, (_, i) => ({ x: i * 30, y: i * 15 }));
    for (const p of smoothStroke(straight)) expect(p.y).toBeCloseTo(p.x / 2, 6);
    // Two points: nothing to smooth.
    expect(smoothStroke(straight.slice(0, 2))).toEqual(straight.slice(0, 2));
  });

  it('smooths by running sums exactly as the mean of each point’s n before and n after', () => {
    // The definition, point by point: the first and last points standing in past the ends.
    const byDefinition = (points: Pt[], n: number): Pt[] => {
      const dense: Pt[] = [points[0] as Pt];
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1] as Pt;
        const b = points[i] as Pt;
        const pieces = Math.min(5, Math.floor(Math.hypot(b.x - a.x, b.y - a.y) / n));
        for (let k = 1; k < pieces; k++) {
          dense.push({ x: a.x + ((b.x - a.x) * k) / pieces, y: a.y + ((b.y - a.y) * k) / pieces });
        }
        dense.push(b);
      }
      const out = dense.map((_, i) => {
        let x = 0;
        let y = 0;
        for (let k = 0; k < n; k++) {
          const before = dense[Math.max(i - k, 0)] as Pt;
          const after = dense[Math.min(i + k, dense.length - 1)] as Pt;
          x += before.x + after.x;
          y += before.y + after.y;
        }
        return { x: x / (2 * n), y: y / (2 * n) };
      });
      out[0] = dense[0] as Pt;
      out[out.length - 1] = dense[dense.length - 1] as Pt;
      return out;
    };
    // Steps short and long, a few points and many.
    let seed = 7;
    const random = () => {
      seed = (seed * 16_807) % 2_147_483_647;
      return seed / 2_147_483_647;
    };
    for (const count of [3, 4, 9, 60, 400]) {
      const stroke: Pt[] = [];
      let at = { x: 100, y: 100 };
      for (let i = 0; i < count; i++) {
        at = { x: at.x + (random() - 0.3) * 40, y: at.y + (random() - 0.5) * 40 };
        stroke.push(at);
      }
      for (const n of [1, 2, 5, 8]) {
        const want = byDefinition(stroke, n);
        const got = smoothStroke(stroke, n);
        expect(got).toHaveLength(want.length);
        got.forEach((p, i) => {
          expect(p.x).toBeCloseTo((want[i] as Pt).x, 9);
          expect(p.y).toBeCloseTo((want[i] as Pt).y, 9);
        });
      }
    }
  });

  it('draws a brush smoothed, filled to its ends’ line when on, handles at its two ends', () => {
    const stroke = Array.from({ length: 8 }, (_, i) => ({ x: i * 20, y: (i - 4) ** 2 }));
    const style = defaultDrawingStyle('brush');
    const parts = strokeShape('brush', stroke, style);
    expect(parts.paths?.[0]?.points).toEqual(smoothStroke(stroke));
    expect(parts.paths?.[0]?.closed).toBe(false);
    expect(parts.fills).toEqual([]);
    expect(parts.handles.map((h) => [h.x, h.y, h.point])).toEqual([
      [0, 16, 0],
      [140, 9, 7],
    ]);
    const filled = strokeShape('brush', stroke, { ...style, fill: { ...style.fill, on: true } });
    expect(filled.fills[0]?.color).toBe('#00BCD41A');
    expect(filled.fillsTakeClicks).toBe(false);
    const arrowed = strokeShape('brush', stroke, { ...style, rightEnd: 'arrow' });
    expect(arrowed.arrows).toHaveLength(1);
  });

  it('draws a highlighter as one wide stroke, with no background or arrows', () => {
    const stroke = Array.from({ length: 8 }, (_, i) => ({ x: i * 20, y: 0 }));
    const style = { ...defaultDrawingStyle('highlighter'), fill: { on: true, color: '#FF000033' } };
    const parts = strokeShape('highlighter', stroke, { ...style, rightEnd: 'arrow' });
    expect(parts.paths).toHaveLength(1);
    expect(parts.fills).toEqual([]);
    expect(parts.arrows).toEqual([]);
  });
});

describe('the Arrow marker (D4c)', () => {
  it('sizes its head and edge by its length, as TradingView’s', () => {
    expect([40, 91, 92, 200, 280, 600].map(markerHead)).toEqual([18, 18, 23, 50, 70, 106]);
    // Never past 90% of a short one's length (the 18 px floor aside).
    expect(markerHead(100)).toBe(25);
    expect([50, 100, 150, 200, 250, 280, 400].map(markerEdge)).toEqual([2, 2, 3, 4, 5, 5, 5]);
  });

  it('runs from a point at its tail to its tip, its barbs swept back past its body', () => {
    const tail = { x: 100, y: 300 };
    const tip = { x: 380, y: 300 };
    const parts = arrowMarkerShape([tail, tip]);
    const [body] = parts.bodies ?? [];
    // 280 px long: a 70 px head, 42.7 px each side; the body 21.35 px each side where it meets
    // the head, 7 px behind the barbs; a 5 px edge.
    expect(body?.edge).toBe(5);
    const points = body?.points ?? [];
    // Six corners, closed back to the tail.
    expect(points).toHaveLength(6);
    close(points[0], tail);
    close(points[1], { x: 100 + 280 - 70 + 7, y: 300 + 21.35 });
    close(points[2], { x: 100 + 280 - 70, y: 300 + 42.7 });
    close(points[3], tip);
    close(points[4], { x: 100 + 280 - 70, y: 300 - 42.7 });
    close(points[5], { x: 100 + 280 - 70 + 7, y: 300 - 21.35 });
    // Handles at its tail and its tip; nothing else drawn.
    expect(parts.handles.map((h) => [h.x, h.y, h.point])).toEqual([
      [100, 300, 0],
      [380, 300, 1],
    ]);
    expect([parts.lines, parts.fills, parts.paths ?? []]).toEqual([[], [], []]);
  });

  it('turns to point where its tip is, the same shape at any angle', () => {
    const tail = { x: 0, y: 0 };
    const along = arrowMarkerShape([tail, { x: 0, y: 200 }]).bodies?.[0]?.points ?? [];
    // Pointing down the screen: its barbs at the same height, either side of it.
    const head = markerHead(200);
    close(along[2], { x: -0.61 * head, y: 200 - head });
    close(along[4], { x: 0.61 * head, y: 200 - head });
  });

  it('is drawn 22 px long when shorter, its tail pushed back, and as a dot with one point', () => {
    const short = arrowMarkerShape([
      { x: 100, y: 100 },
      { x: 110, y: 100 },
    ]);
    const points = short.bodies?.[0]?.points ?? [];
    close(points[0], { x: 110 - MARKER_MIN_LENGTH, y: 100 });
    // Its handle stays where its tail was put.
    expect(short.handles[0]).toMatchObject({ x: 100, y: 100 });
    // No sweep under 35 px.
    close(points[1], { x: 110 - 18, y: 100 + (1.22 * 18) / 4 });
    const dot = arrowMarkerShape([
      { x: 50, y: 60 },
      { x: 50, y: 60 },
    ]);
    const ring = dot.bodies?.[0]?.points ?? [];
    expect(ring.length).toBeGreaterThan(12);
    for (const point of ring)
      expect(Math.hypot(point.x - 50, point.y - 60)).toBeCloseTo(MARKER_DOT, 9);
    expect(dot.bodies?.[0]?.edge).toBe(0);
  });

  it('comes from shapeParts for its tool', () => {
    const points = [
      { x: 10, y: 10 },
      { x: 300, y: 10 },
    ];
    expect(shapeParts('arrow-marker', points, defaultDrawingStyle('arrow-marker'), size)).toEqual(
      arrowMarkerShape(points),
    );
  });
});

describe('the Arrow marks (D4c)', () => {
  it('keep TradingView’s fixed size: a 12 by 19.2 px head on a 10 by 10 px shaft', () => {
    expect(ARROW_MARK).toEqual({
      headLength: 12,
      headWidth: 19.2,
      shaftLength: 10,
      shaftWidth: 10,
    });
  });

  it('point up from under their point, its tip there, its one handle there', () => {
    const tip = { x: 200, y: 100 };
    const parts = arrowMarkShape(true, tip);
    expect(parts.bodies?.[0]?.points).toEqual([
      tip,
      { x: 209.6, y: 112 },
      { x: 205, y: 112 },
      { x: 205, y: 122 },
      { x: 195, y: 122 },
      { x: 195, y: 112 },
      { x: 190.4, y: 112 },
    ]);
    expect(parts.bodies?.[0]?.edge).toBe(0);
    expect(parts.handles).toEqual([{ x: 200, y: 100, point: 0, square: false }]);
  });

  it('point down from over it', () => {
    const points = arrowMarkShape(false, { x: 200, y: 100 }).bodies?.[0]?.points ?? [];
    expect(points.map((p) => p.y)).toEqual([100, 88, 88, 78, 78, 88, 88]);
    const style = defaultDrawingStyle('arrow-mark-down');
    expect(shapeParts('arrow-mark-down', [{ x: 200, y: 100 }], style, size)).toEqual(
      arrowMarkShape(false, { x: 200, y: 100 }),
    );
  });
});
