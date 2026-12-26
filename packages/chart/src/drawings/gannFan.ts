import { type DrawingStyle, levelName } from '@tradingnerd/core';
import { GANN_LABEL_SIZE, LABEL_DOWN } from './gannBox';
import { lineSegment, opacityOf, type Pt, type Size, wedge } from './geometry';
import { fontOf } from './paint';
import type { FillArea, LookLine, PaintStep, PartHandle, ShapeParts } from './parts';
import { type Measure, plainField, type TextField } from './textBox';

/**
 * TradingView's Gann fan on a pane (docs/SPEC.md §6.24, D7e), its two points in CSS px: nine rays
 * from point 1 on to the pane's edge, 1/1's through point 2, each other one so many units of time
 * by so many of price: 1/8's crosses point 2's price an eighth of the way to its bar, 8/1's its
 * bar an eighth of the way to its price. On screen, so they turn as either scale stretches.
 *
 * Painted as its Help Center's image has it (measured: SPEC §4.49): each ray in its list's order,
 * the band from the ray before it first, then its line, then its label, so the next band tints the
 * outer half of the line and the part of the label it reaches. No band goes past the outer two.
 */

/**
 * A label starts this far right of its point, CSS px: its ink 5.1 to 5.5 px on its image, and our
 * font's digits start 0.3 to 0.55 px into theirs.
 */
const LABEL_RIGHT = 5;

export function gannFan(
  points: readonly Pt[],
  style: DrawingStyle,
  size: Size,
  family: string,
  measure: Measure,
): ShapeParts | null {
  const [p1, p2] = points;
  if (!p1 || !p2) return null;
  const run = p2.x - p1.x;
  const rise = p2.y - p1.y;
  const looks: LookLine[] = [];
  const fills: FillArea[] = [];
  const labels: TextField[] = [];
  const steps: PaintStep[] = [];
  const font = fontOf(GANN_LABEL_SIZE, family);
  const opacity = opacityOf(style.fill.color);
  // With both points on one bar or at one price every ray is the one line: nothing between them.
  const apart = run !== 0 && rise !== 0;
  let before: { through: Pt; color: string } | null = null;
  for (const [index, level] of style.levels.entries()) {
    if (!level.visible) continue;
    const { coeff, color, width, lineStyle } = level;
    // Where it leaves the box its two points make: its far side, or its top or foot.
    const through =
      coeff > 1 ? { x: p1.x + run / coeff, y: p2.y } : { x: p2.x, y: p1.y + rise * coeff };
    const steep = coeff > 1;
    const between = style.fill.on && apart ? before : null;
    const band = between && wedge(p1, between.through, through, size);
    if (between && band) {
      // Between two steeper than 1/1 it's in the steeper's color, else in this one's: the image.
      const fill: FillArea = { points: band, color: steep ? between.color : color, opacity };
      fills.push(fill);
      steps.push({ fill });
    }
    before = { through, color };
    const ends =
      through.x !== p1.x || through.y !== p1.y ? lineSegment(p1, through, false, true, size) : null;
    if (ends) {
      const line: LookLine = {
        a: ends[0],
        b: ends[1],
        color,
        width,
        lineStyle,
        coeff,
        level: index,
      };
      looks.push(line);
      steps.push({ line });
    }
    if (!style.fib.showLevels) continue;
    const text = levelName('gann-fan', index) ?? '';
    const place = {
      left: through.x + LABEL_RIGHT,
      top: through.y - GANN_LABEL_SIZE / 2 + LABEL_DOWN,
      width: measure(text, font),
    };
    const field = plainField(text, place, font, GANN_LABEL_SIZE, color);
    labels.push(field);
    steps.push({ text: field });
  }
  const handles: PartHandle[] = [p1, p2].map((at, point) => ({ ...at, point, square: false }));
  return {
    lines: [],
    looks,
    fills,
    fillsTakeClicks: false,
    handles,
    frame: null,
    steps,
    labels,
  };
}
