import { defaultDrawingStyle } from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import type { Pt } from './geometry';
import {
  arcPoints,
  arcShape,
  CURVE_BEND,
  circleShape,
  curveAt,
  curveBends,
  curveShape,
  dragArc,
  dragCircle,
  dragEllipse,
  dragRectangle,
  dragRotatedRectangle,
  dragShapeHandle,
  ellipseCircle,
  ellipseShape,
  rectangleShape,
  rotatedCorners,
  rotatedRectangleShape,
  SHAPE_EDGE,
  squareCorner,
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

describe('a curve and a double curve (D4a)', () => {
  it('bend 15% of their length off the line between their ends, a quarter turn from it', () => {
    const [bend] = curveBends({ x: 0, y: 0 }, { x: 200, y: 0 }, 1);
    close(bend, { x: 100, y: 200 * CURVE_BEND });
    const [b1, b2] = curveBends({ x: 0, y: 0 }, { x: 300, y: 0 }, 2);
    close(b1, { x: 100, y: 45 });
    close(b2, { x: 200, y: 45 });
  });

  it('run from end to end through the pull of their bend points', () => {
    const curve = [
      { x: 0, y: 0 },
      { x: 200, y: 0 },
      { x: 100, y: 100 },
    ];
    close(curveAt(curve, 0), { x: 0, y: 0 });
    close(curveAt(curve, 1), { x: 200, y: 0 });
    // A quadratic Bézier's middle is halfway to its bend point.
    close(curveAt(curve, 0.5), { x: 100, y: 50 });
    const double = [
      { x: 0, y: 0 },
      { x: 300, y: 0 },
      { x: 100, y: 90 },
      { x: 200, y: 90 },
    ];
    close(curveAt(double, 0.5), { x: 150, y: 67.5 });
  });

  it('run on past an end they extend to, with arrows at ends that don’t, and guide lines', () => {
    const style = { ...defaultDrawingStyle('curve'), extendRight: true, leftEnd: 'arrow' as const };
    const points = [
      { x: 0, y: 0 },
      { x: 200, y: 0 },
      { x: 100, y: 100 },
    ];
    const parts = curveShape('curve', points, style);
    const drawn = parts.paths?.[0]?.points ?? [];
    close(drawn[0], { x: 0, y: 0 });
    // Past its end, on to t = 5.
    close(drawn[drawn.length - 1], curveAt(points, 5));
    expect(parts.arrows).toHaveLength(1);
    close(parts.arrows?.[0]?.[0], { x: 0, y: 0 });
    expect(parts.guides).toEqual([
      [points[0], points[2]],
      [points[1], points[2]],
    ]);
    // Its background, when on, between it and its ends' line, not past them.
    expect(parts.fills).toEqual([]);
    const filled = curveShape('curve', points, {
      ...style,
      fill: { on: true, color: '#2962FF33' },
    });
    const fill = filled.fills[0]?.points ?? [];
    close(fill[fill.length - 1], { x: 200, y: 0 });
    // An arrow at its right end too, once that end doesn't extend; an extended end has none.
    const both = curveShape('curve', points, { ...style, extendRight: false, rightEnd: 'arrow' });
    expect(both.arrows).toHaveLength(2);
    close(both.arrows?.[1]?.[0], { x: 200, y: 0 });
    const extended = curveShape('curve', points, { ...style, rightEnd: 'arrow' });
    expect(extended.arrows).toHaveLength(1);
  });

  it('move only the point dragged', () => {
    const points = [
      { x: 0, y: 0 },
      { x: 200, y: 0 },
      { x: 100, y: 100 },
    ];
    expect(dragShapeHandle('curve', points, 2, { x: 0, y: 0 })).toBeUndefined();
    expect(dragShapeHandle('triangle', points, 1, { x: 0, y: 0 })).toBeUndefined();
  });
});
