import { defaultDrawingStyle } from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import { forecastingTouches } from './forecasting';
import type { Pt } from './geometry';
import { insideSector, onSector, sectorParts } from './sector';

/** A Sector's layout (D9b), against TradingView's own image, 2560 px wide (SPEC §4.59). */

const p = (x: number, y: number): Pt => ({ x, y });
const SIZE = { width: 1200, height: 800 };
const laid = (points: [Pt, Pt, Pt], size = SIZE, bar = 1.8) =>
  sectorParts(points, defaultDrawingStyle('sector'), size, bar);

describe('a Sector’s layout', () => {
  it('is a slice of a true circle, its third point on the arc', () => {
    // Its image's three points at 2 device px a CSS px: 953.5 and 953.9 px from the first.
    const image: [Pt, Pt, Pt] = [p(146.25, 279.25), p(592.25, 110.75), p(566.25, 505.25)];
    const { arc, points } = laid(image);
    expect(arc.rx).toBe(arc.ry);
    expect(arc.rx).toBeCloseTo(476.8, 1);
    expect(points[2]).toEqual(image[2]);
    // From 21° up to 28° down.
    expect(((arc.to - arc.from) * 180) / Math.PI).toBeCloseTo(48.99, 1);
  });

  it('takes the third point’s angle alone once it’s off the arc, as after a scale’s change', () => {
    const { points, arc } = laid([p(100, 100), p(200, 100), p(100, 700)]);
    expect(points[2].x).toBeCloseTo(100, 9);
    expect(points[2].y).toBeCloseTo(200, 9);
    expect([arc.from, arc.to].map((angle) => Math.round((angle * 180) / Math.PI))).toEqual([0, 90]);
  });

  it('is the narrower side of the two (provisional, §11)', () => {
    const { arc } = laid([p(400, 400), p(500, 400), p(330, 330)]);
    expect(((arc.to - arc.from) * 180) / Math.PI).toBeCloseTo(135, 6);
  });

  it('fills what shows of it, and nothing off the pane', () => {
    expect(laid([p(100, 100), p(200, 100), p(100, 200)]).area).not.toBeNull();
    expect(laid([p(-900, 100), p(-800, 100), p(-900, 200)]).area).toBeNull();
    const far = laid([p(-2000, 400), p(3000, 390), p(3000, 410)]);
    expect(far.sides).toHaveLength(2);
    expect(far.runs).toEqual([]);
  });
});

describe('taking a Sector', () => {
  const parts = laid([p(100, 100), p(200, 100), p(100, 200)]);
  it('is on its two sides and its arc', () => {
    expect(onSector(parts, p(150, 104), 6)).toBe(true);
    expect(onSector(parts, p(96, 150), 6)).toBe(true);
    expect(onSector(parts, p(100 + 105 * Math.SQRT1_2, 100 + 105 * Math.SQRT1_2), 6)).toBe(true);
    expect(onSector(parts, p(140, 140), 6)).toBe(false);
  });

  it('is inside it between its sides, no further out than its arc', () => {
    expect(insideSector(parts, p(140, 140))).toBe(true);
    expect(insideSector(parts, p(180, 180))).toBe(false);
    expect(insideSector(parts, p(80, 140))).toBe(false);
    expect(insideSector(parts, p(140, 80))).toBe(false);
  });

  it('is touched by a box over its border, or inside it whole', () => {
    const box = (left: number, top: number, size = 10) => ({
      left,
      top,
      right: left + size,
      bottom: top + size,
    });
    expect(forecastingTouches(parts, box(145, 95))).toBe(true);
    expect(forecastingTouches(parts, box(165, 165))).toBe(true);
    expect(forecastingTouches(parts, box(130, 130))).toBe(true);
    expect(forecastingTouches(parts, box(185, 185))).toBe(false);
    expect(forecastingTouches(parts, box(80, 80))).toBe(false);
  });
});
