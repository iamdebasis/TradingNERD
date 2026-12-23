import { type DrawingImage, MAX_IMAGE_SIDE } from '@tradingnerd/core';
import { insideRect, type Pt, type Rect } from './geometry';
import type { PartHandle } from './parts';

/**
 * The Image on the chart (docs/SPEC.md §5.27, D5d2): a picture in a box `width` × `height` CSS px
 * round its point, whatever the chart's zoom (the Charting Library's Image tool: one point, a
 * cssWidth and a cssHeight), worked out in CSS px from the pane's top left. Pure, so each rule is
 * tested on its own; `DrawingEngine` places it and `DrawingLayer` paints what comes out.
 *
 * "To resize, just grab one of the corner handles and drag to the desired size" (TradingView's
 * Help Center, How to insert images on the chart). Its four corners each size it with the
 * picture's shape kept and the opposite corner still, as lightweight-charts-drawing's Image does
 * (a third-party library, 0.11.2); TradingView's own handles aren't seen (provisional, §11).
 */

/**
 * A side isn't dragged shorter than this, CSS px, unless it already was (ours, so its four
 * handles stay apart; §11).
 */
export const MIN_DRAGGED_SIDE = 10;

/** An Image as it shows on its pane. */
export interface ImageParts {
  centre: Pt;
  /** Its box, as wide and as tall as it's stored, round its centre. */
  box: Rect;
  /** Its corners' handles: top left (0), top right (1), bottom right (2), bottom left (3). */
  handles: PartHandle[];
}

/** An Image laid out round its centre on the pane. */
export function imageParts(centre: Pt, image: Pick<DrawingImage, 'width' | 'height'>): ImageParts {
  const halfWidth = image.width / 2;
  const halfHeight = image.height / 2;
  const box = {
    left: centre.x - halfWidth,
    top: centre.y - halfHeight,
    right: centre.x + halfWidth,
    bottom: centre.y + halfHeight,
  };
  const corners: Pt[] = [
    { x: box.left, y: box.top },
    { x: box.right, y: box.top },
    { x: box.right, y: box.bottom },
    { x: box.left, y: box.bottom },
  ];
  return {
    centre,
    box,
    handles: corners.map((corner, point) => ({ ...corner, point, square: false })),
  };
}

/** Whether a place on the pane is on an Image: anywhere in its box. */
export function onImage(parts: ImageParts, at: Pt): boolean {
  return insideRect(at, parts.box);
}

/**
 * An Image's box with corner `handle` dragged to `to`: the picture's own shape (its fileWidth
 * over its fileHeight), the opposite corner where it was, and as large as the pointer reaches
 * along either side, the other side following. Never turned inside out: a corner taken past the
 * opposite one leaves the box at its least. The longer side at most MAX_IMAGE_SIDE; the shorter
 * at least MIN_DRAGGED_SIDE, or as short as it was when it was shorter already.
 */
export function imageResized(
  image: DrawingImage,
  centre: Pt,
  handle: number,
  to: Pt,
): { centre: Pt; width: number; height: number } {
  const corner = ((Math.trunc(handle) % 4) + 4) % 4;
  // Which way the dragged corner lies from the opposite one: to its right or left, below or above.
  const sx = corner === 1 || corner === 2 ? 1 : -1;
  const sy = corner === 2 || corner === 3 ? 1 : -1;
  const fixed = { x: centre.x - (sx * image.width) / 2, y: centre.y - (sy * image.height) / 2 };
  const aspect = image.fileWidth / image.fileHeight;
  const wide = aspect >= 1;
  const least = Math.min(MIN_DRAGGED_SIDE, image.width, image.height);
  const leastWidth = wide ? least * aspect : least;
  const mostWidth = wide ? MAX_IMAGE_SIDE : MAX_IMAGE_SIDE * aspect;
  const reach = Math.max(sx * (to.x - fixed.x), sy * (to.y - fixed.y) * aspect);
  const width = Math.min(mostWidth, Math.max(leastWidth, reach));
  const height = width / aspect;
  return {
    centre: { x: fixed.x + (sx * width) / 2, y: fixed.y + (sy * height) / 2 },
    width,
    height,
  };
}
