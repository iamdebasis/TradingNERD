import { iconOf } from '@tradingnerd/core';
import type { GlyphParts } from './glyph';
import { withAlpha } from './paint';

/**
 * Painting an icon (docs/SPEC.md §5.27, D5d1): its Font Awesome outline filled in its color, its
 * em (512 units, Font Awesome 5's) as big as its picture, its box centred on its point and turned
 * with it. `DrawingLayer` paints an emoji's picture with `EmojiPictures`.
 */

/** Font Awesome 5's em, which an icon's outline is drawn in: 512 units high. */
export const ICON_EM = 512;

/** Each icon's outline made once into a canvas path, null where there's none (a test's Node). */
const paths = new Map<number, Path2D | null>();

function pathOf(code: number, outline: string): Path2D | null {
  let path = paths.get(code);
  if (path === undefined) {
    path = typeof Path2D === 'undefined' ? null : new Path2D(outline);
    paths.set(code, path);
  }
  return path;
}

/** An icon filled in its color, its box round its centre, turned by its turn. */
export function drawIcon(
  ctx: CanvasRenderingContext2D,
  code: number,
  parts: GlyphParts,
  color: string,
): void {
  const entry = iconOf(code);
  if (!entry || parts.picture <= 0) return;
  const [, , , width, outline] = entry;
  const path = pathOf(code, outline);
  if (!path) return;
  const scale = parts.picture / ICON_EM;
  ctx.save();
  ctx.translate(parts.centre.x, parts.centre.y);
  if (parts.turn !== 0) ctx.rotate(parts.turn);
  ctx.scale(scale, scale);
  ctx.translate(-width / 2, -ICON_EM / 2);
  ctx.fillStyle = withAlpha(color, 1);
  ctx.fill(path);
  ctx.restore();
}
