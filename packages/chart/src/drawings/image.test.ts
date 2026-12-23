import type { DrawingImage } from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import { imageParts, imageResized, MIN_DRAGGED_SIDE, onImage } from './image';

const CENTRE = { x: 300, y: 200 };

/** A picture 400 × 200 pixels shown 200 × 100 CSS px: twice as wide as it's tall. */
function imageOf(change: Partial<DrawingImage> = {}): DrawingImage {
  return {
    file: `${'a'.repeat(64)}.png`,
    fileWidth: 400,
    fileHeight: 200,
    width: 200,
    height: 100,
    ...change,
  };
}

describe('an Image’s box (D5d2)', () => {
  it('is as wide and as tall as it’s stored, round its point', () => {
    const parts = imageParts(CENTRE, imageOf());
    expect(parts.centre).toEqual(CENTRE);
    expect(parts.box).toEqual({ left: 200, top: 150, right: 400, bottom: 250 });
  });

  it('keeps a fraction of a px, which its painting puts on whole device pixels', () => {
    const parts = imageParts({ x: 10.25, y: 20.5 }, imageOf({ width: 31.5, height: 15.75 }));
    expect(parts.box).toEqual({ left: -5.5, top: 12.625, right: 26, bottom: 28.375 });
  });

  it('has a round handle at each corner, from its top left round to its bottom left', () => {
    const { handles } = imageParts(CENTRE, imageOf());
    expect(handles).toEqual([
      { x: 200, y: 150, point: 0, square: false },
      { x: 400, y: 150, point: 1, square: false },
      { x: 400, y: 250, point: 2, square: false },
      { x: 200, y: 250, point: 3, square: false },
    ]);
  });

  it('is clicked anywhere in its box, its edges too, and nowhere else', () => {
    const parts = imageParts(CENTRE, imageOf());
    for (const at of [CENTRE, { x: 200, y: 150 }, { x: 400, y: 250 }, { x: 399.9, y: 151 }]) {
      expect(onImage(parts, at)).toBe(true);
    }
    for (const at of [
      { x: 199.9, y: 200 },
      { x: 400.1, y: 200 },
      { x: 300, y: 149.9 },
      { x: 300, y: 250.1 },
    ]) {
      expect(onImage(parts, at)).toBe(false);
    }
  });
});

describe('an Image’s corner dragged', () => {
  it('sizes it with its shape kept and the opposite corner still', () => {
    // Bottom right, from (400, 250) to (500, 300): 300 across from the top left, 150 down.
    expect(imageResized(imageOf(), CENTRE, 2, { x: 500, y: 300 })).toEqual({
      centre: { x: 350, y: 225 },
      width: 300,
      height: 150,
    });
  });

  it('goes as far as the pointer reaches along either side, the other side following', () => {
    // 220 across but 250 down: as tall as 250, so 500 wide.
    expect(imageResized(imageOf(), CENTRE, 2, { x: 420, y: 400 })).toEqual({
      centre: { x: 450, y: 275 },
      width: 500,
      height: 250,
    });
  });

  it('keeps the opposite corner still from each corner', () => {
    // Top left: the bottom right (400, 250) stays.
    const topLeft = imageResized(imageOf(), CENTRE, 0, { x: 100, y: 150 });
    expect(topLeft).toEqual({ centre: { x: 250, y: 175 }, width: 300, height: 150 });
    expect([topLeft.centre.x + 150, topLeft.centre.y + 75]).toEqual([400, 250]);
    // Top right: the bottom left (200, 250) stays.
    const topRight = imageResized(imageOf(), CENTRE, 1, { x: 450, y: 100 });
    expect(topRight).toEqual({ centre: { x: 350, y: 175 }, width: 300, height: 150 });
    expect([topRight.centre.x - 150, topRight.centre.y + 75]).toEqual([200, 250]);
    // Bottom left: the top right (400, 150) stays.
    const bottomLeft = imageResized(imageOf(), CENTRE, 3, { x: 150, y: 260 });
    expect(bottomLeft).toEqual({ centre: { x: 275, y: 212.5 }, width: 250, height: 125 });
    expect([bottomLeft.centre.x + 125, bottomLeft.centre.y - 62.5]).toEqual([400, 150]);
  });

  it('stays as it is with the corner where it was', () => {
    expect(imageResized(imageOf(), CENTRE, 2, { x: 400, y: 250 })).toEqual({
      centre: CENTRE,
      width: 200,
      height: 100,
    });
  });

  it('is never turned inside out: a corner past the opposite one leaves it at its least', () => {
    expect(MIN_DRAGGED_SIDE).toBe(10);
    // Its shorter side 10 px, so 20 wide; the top left still at (200, 150).
    expect(imageResized(imageOf(), CENTRE, 2, { x: 100, y: 100 })).toEqual({
      centre: { x: 210, y: 155 },
      width: 20,
      height: 10,
    });
  });

  it('isn’t made bigger by a drag when it was smaller than that already', () => {
    const tiny = imageOf({ width: 6, height: 3 });
    expect(imageResized(tiny, CENTRE, 2, { x: 0, y: 0 })).toEqual({
      centre: CENTRE,
      width: 6,
      height: 3,
    });
  });

  it('stops its longer side at 10,000 px, whichever way the picture is', () => {
    const wide = imageResized(imageOf(), CENTRE, 2, { x: 99_999, y: 99_999 });
    expect([wide.width, wide.height]).toEqual([10_000, 5_000]);
    const tall = imageOf({ fileWidth: 200, fileHeight: 400, width: 100, height: 200 });
    const grown = imageResized(tall, CENTRE, 2, { x: 99_999, y: 99_999 });
    expect([grown.width, grown.height]).toEqual([5_000, 10_000]);
  });

  it('takes the picture’s own shape, even where the box it had was a little off it', () => {
    const off = imageOf({ width: 201, height: 100 });
    const next = imageResized(off, CENTRE, 2, { x: 600, y: 250 });
    expect(next.width / next.height).toBe(2);
    // From the box's own top left, (199.5, 150).
    expect(next.centre.x - next.width / 2).toBe(199.5);
    expect(next.centre.y - next.height / 2).toBe(150);
  });

  it('takes any handle number as one of its four corners', () => {
    expect(imageResized(imageOf(), CENTRE, 6, { x: 500, y: 300 })).toEqual(
      imageResized(imageOf(), CENTRE, 2, { x: 500, y: 300 }),
    );
    expect(imageResized(imageOf(), CENTRE, -1, { x: 150, y: 260 })).toEqual(
      imageResized(imageOf(), CENTRE, 3, { x: 150, y: 260 }),
    );
  });
});
