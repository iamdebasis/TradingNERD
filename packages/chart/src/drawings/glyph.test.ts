import {
  type DrawingGlyph,
  GLYPH_ANGLE,
  GLYPH_SIZE,
  MAX_GLYPH_SIZE,
  MIN_GLYPH_SIZE,
  newGlyph,
} from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import { GLYPH_PICTURE, glyphHandled, glyphParts, glyphTouches, onGlyph } from './glyph';

const CENTRE = { x: 300, y: 200 };

function glyphOf(change: Partial<DrawingGlyph> = {}): DrawingGlyph {
  return { ...newGlyph(), ...change };
}

/** A point rounded to a thousandth of a px, so turned boxes compare exactly. */
const round = ({ x, y }: { x: number; y: number }) => ({
  x: Math.round(x * 1000) / 1000 + 0,
  y: Math.round(y * 1000) / 1000 + 0,
});

describe('an emoji’s or an icon’s box (D5d1)', () => {
  it('is its size across, upright round its point by default, its picture 0.75 of it', () => {
    const parts = glyphParts(CENTRE, glyphOf());
    expect(GLYPH_SIZE).toBe(40);
    expect(parts.corners.map(round)).toEqual([
      { x: 280, y: 180 },
      { x: 320, y: 180 },
      { x: 320, y: 220 },
      { x: 280, y: 220 },
    ]);
    expect(parts.picture).toBe(30);
    expect(GLYPH_PICTURE).toBe(0.75);
    expect(parts.turn).toBe(0);
  });

  it('puts its one handle on its box’s top edge, a circle that moves its first point', () => {
    const parts = glyphParts(CENTRE, glyphOf({ size: 100 }));
    expect(round(parts.handle)).toEqual({ x: 300, y: 150 });
    expect(parts.handle.point).toBe(0);
    expect(parts.handle.square).toBe(false);
  });

  it('turns with its angle: its top to the right at 0, the canvas a quarter turn clockwise', () => {
    const parts = glyphParts(CENTRE, glyphOf({ angle: 0 }));
    expect(parts.turn).toBeCloseTo(Math.PI / 2);
    expect(round(parts.handle)).toEqual({ x: 320, y: 200 });
    // Its top left is now its top right on the screen, its corners in the same order round it.
    expect(parts.corners.map(round)).toEqual([
      { x: 320, y: 180 },
      { x: 320, y: 220 },
      { x: 280, y: 220 },
      { x: 280, y: 180 },
    ]);
  });

  it('turns the other way past upright: its top to the left at π, upside down at -π/2', () => {
    expect(round(glyphParts(CENTRE, glyphOf({ angle: Math.PI })).handle)).toEqual({
      x: 280,
      y: 200,
    });
    const down = glyphParts(CENTRE, glyphOf({ angle: -Math.PI / 2 }));
    expect(round(down.handle)).toEqual({ x: 300, y: 220 });
    expect(down.turn).toBeCloseTo(Math.PI);
  });

  it('turns by its angle at 45°: its handle up and right, its corners on the axes', () => {
    const parts = glyphParts(CENTRE, glyphOf({ angle: Math.PI / 4, size: 40 }));
    const reach = 20 * Math.SQRT2;
    expect(round(parts.handle)).toEqual(
      round({ x: 300 + 20 / Math.SQRT2, y: 200 - 20 / Math.SQRT2 }),
    );
    expect(parts.corners.map(round)).toEqual(
      [
        { x: 300, y: 200 - reach },
        { x: 300 + reach, y: 200 },
        { x: 300, y: 200 + reach },
        { x: 300 - reach, y: 200 },
      ].map(round),
    );
  });
});

describe('taking an emoji or an icon (D5d1)', () => {
  it('takes the pointer anywhere in its box, not beside it', () => {
    const parts = glyphParts(CENTRE, glyphOf());
    expect(onGlyph(parts, CENTRE)).toBe(true);
    expect(onGlyph(parts, { x: 282, y: 182 })).toBe(true);
    expect(onGlyph(parts, { x: 318, y: 218 })).toBe(true);
    expect(onGlyph(parts, { x: 277, y: 200 })).toBe(false);
    expect(onGlyph(parts, { x: 300, y: 223 })).toBe(false);
  });

  it('takes it in its turned box: a diamond at 45°', () => {
    const parts = glyphParts(CENTRE, glyphOf({ angle: Math.PI / 4 }));
    // The upright box's corner is outside the diamond, its tip beyond the upright box inside.
    expect(onGlyph(parts, { x: 318, y: 182 })).toBe(false);
    expect(onGlyph(parts, { x: 300, y: 174 })).toBe(true);
  });

  it('is in a box that touches it: across its edge, round it, or inside it', () => {
    const parts = glyphParts(CENTRE, glyphOf());
    const box = (left: number, top: number, right: number, bottom: number) => ({
      left,
      top,
      right,
      bottom,
    });
    // Across its right edge.
    expect(glyphTouches(parts, box(310, 150, 400, 250))).toBe(true);
    // Round the whole of it.
    expect(glyphTouches(parts, box(0, 0, 800, 500))).toBe(true);
    // Inside it, touching none of its edges.
    expect(glyphTouches(parts, box(295, 195, 305, 205))).toBe(true);
    // Beside it.
    expect(glyphTouches(parts, box(330, 150, 400, 250))).toBe(false);
    expect(glyphTouches(parts, box(200, 230, 400, 300))).toBe(false);
  });

  it('is in a small box inside its turned box but off its centre', () => {
    const parts = glyphParts(CENTRE, glyphOf({ angle: Math.PI / 4, size: 200 }));
    expect(glyphTouches(parts, { left: 330, top: 190, right: 340, bottom: 200 })).toBe(true);
  });
});

describe('dragging an emoji’s or an icon’s handle (D5d1)', () => {
  it('makes it twice as big across as the pointer is far from its centre', () => {
    const glyph = glyphOf();
    expect(glyphHandled(glyph, CENTRE, { x: 300, y: 150 })).toEqual({
      size: 100,
      angle: GLYPH_ANGLE,
    });
  });

  it('turns its top towards the pointer', () => {
    const glyph = glyphOf();
    const right = glyphHandled(glyph, CENTRE, { x: 330, y: 200 });
    expect(right.size).toBe(60);
    expect(right.angle).toBe(0);
    const downLeft = glyphHandled(glyph, CENTRE, { x: 290, y: 210 });
    expect(downLeft.angle).toBeCloseTo((-3 * Math.PI) / 4);
    expect(downLeft.size).toBeCloseTo(20 * Math.SQRT2);
    // Straight left is π, never -π.
    expect(glyphHandled(glyph, CENTRE, { x: 250, y: 200 }).angle).toBe(Math.PI);
  });

  it('keeps it within its smallest and largest sizes', () => {
    const glyph = glyphOf();
    expect(glyphHandled(glyph, CENTRE, { x: 300, y: 198 }).size).toBe(MIN_GLYPH_SIZE);
    expect(glyphHandled(glyph, CENTRE, { x: 300, y: -5000 }).size).toBe(MAX_GLYPH_SIZE);
  });

  it('keeps its angle with the pointer on its centre', () => {
    const glyph = glyphOf({ angle: 1 });
    expect(glyphHandled(glyph, CENTRE, CENTRE)).toEqual({ size: MIN_GLYPH_SIZE, angle: 1 });
  });
});
