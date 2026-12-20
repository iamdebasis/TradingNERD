import {
  type DrawingGlyph,
  GLYPH_ANGLE,
  glyphAngle,
  MAX_GLYPH_SIZE,
  MIN_GLYPH_SIZE,
} from '@tradingnerd/core';
import { insidePolygon, type Pt, type Rect, segmentTouchesRect } from './geometry';
import type { PartHandle } from './parts';

/**
 * An emoji or an icon on the chart (docs/SPEC.md §5.27, D5d1): a picture in a square box `size`
 * CSS px across round its point, whatever the chart's zoom, turned so that its angle points from
 * its centre to its top (the Charting Library's Emoji and Icon tools: a point, a size, an angle
 * of π/2 upright). Worked out in CSS px from the pane's top left. Pure, so each rule is tested on
 * its own; `DrawingEngine` places it and `DrawingLayer` paints what comes out.
 *
 * TradingView's own sources show neither a selected emoji's handles nor its box. The one handle
 * here, on the box's top edge, sizes and turns it (the Charting Library's two properties, and
 * its v25's "smooth resizing of icons, stickers and emojis"); provisional, §11.
 */

/**
 * The picture's share of the box (TradingView's Help Center's image of placed emojis, How to
 * chart with emojis, September 2025: a face's ink 30.4 CSS px across, a Twemoji face filling its
 * picture, at the library's size of 40 if those were new; provisional §11). An icon's em, which
 * its glyph is 512 units of, is as tall.
 */
export const GLYPH_PICTURE = 0.75;

/** An emoji or an icon as it shows on its pane. */
export interface GlyphParts {
  centre: Pt;
  /** Its box's corners, turned with it, from its top left round to its bottom left. */
  corners: [Pt, Pt, Pt, Pt];
  /** The picture's size across, CSS px. */
  picture: number;
  /** How far the canvas turns to draw it, radians clockwise: none upright. */
  turn: number;
  /** Its one handle, in the middle of its box's top edge. */
  handle: PartHandle;
}

/** A glyph laid out round its centre on the pane. */
export function glyphParts(centre: Pt, glyph: DrawingGlyph): GlyphParts {
  const half = glyph.size / 2;
  // Towards its top, on the screen (y down), and towards its right: a quarter turn clockwise.
  const up = { x: Math.cos(glyph.angle), y: -Math.sin(glyph.angle) };
  const right = { x: -up.y, y: up.x };
  const at = (across: number, upwards: number): Pt => ({
    x: centre.x + right.x * across + up.x * upwards,
    y: centre.y + right.y * across + up.y * upwards,
  });
  return {
    centre,
    corners: [at(-half, half), at(half, half), at(half, -half), at(-half, -half)],
    picture: glyph.size * GLYPH_PICTURE,
    turn: GLYPH_ANGLE - glyph.angle,
    handle: { ...at(0, half), point: 0, square: false },
  };
}

/** Whether a place on the pane is on a glyph: anywhere in its box. */
export function onGlyph(parts: GlyphParts, at: Pt): boolean {
  return insidePolygon(at, parts.corners);
}

/**
 * Whether a box on the pane touches a glyph: an edge of its box in it (through it, or the glyph
 * inside it), or the box inside the glyph's, its corner then in it.
 */
export function glyphTouches(parts: GlyphParts, rect: Rect): boolean {
  const { corners } = parts;
  if (corners.some((corner, i) => segmentTouchesRect(corner, corners[(i + 1) % 4] as Pt, rect))) {
    return true;
  }
  return insidePolygon({ x: rect.left, y: rect.top }, corners);
}

/**
 * Its size and angle with its handle dragged to `at` (its centre staying): twice as far from the
 * centre across, within MIN_GLYPH_SIZE and MAX_GLYPH_SIZE, its top towards the pointer; its
 * angle as it was with the pointer on its centre.
 */
export function glyphHandled(
  glyph: DrawingGlyph,
  centre: Pt,
  at: Pt,
): Pick<DrawingGlyph, 'size' | 'angle'> {
  const across = at.x - centre.x;
  // Up the screen, y down: a difference, so level with the centre is 0, never -0.
  const upwards = centre.y - at.y;
  const distance = Math.hypot(across, upwards);
  const size = Math.min(MAX_GLYPH_SIZE, Math.max(MIN_GLYPH_SIZE, 2 * distance));
  const angle = distance > 0 ? glyphAngle(Math.atan2(upwards, across)) : glyph.angle;
  return { size, angle };
}
