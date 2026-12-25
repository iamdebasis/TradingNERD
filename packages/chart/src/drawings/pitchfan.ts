import type { DrawingStyle } from '@tradingnerd/core';
import { lineSegment, opacityOf, type Pt, type Size, wedge } from './geometry';
import type { FillArea, LookLine, PaintStep, PartHandle, ShapeParts } from './parts';

/**
 * TradingView's Pitchfan on a pane (docs/SPEC.md §6.24, D7c), its three points in CSS px: rays
 * from point 1, the median through the middle of points 2 and 3, and each shown level's two beside
 * it, through the points its coefficient times half the way from that middle to point 2 and to
 * point 3 (so the level at 1 runs through points 2 and 3), with the bands between them filled. A
 * pitchfork's levels, fanned out from point 1 in place of parallel to its median (its Help
 * Center's image, measured: SPEC §4.45).
 *
 * Painted in TradingView's order, from the same image's pixels: the median and the line from point
 * 2 to point 3, both in the median's look, under the bands, then on each side the band out to a
 * level, that level's ray over it, and the next band over that ray's outer half. So the median
 * shows the bands' tint on it, and the outermost rays none.
 *
 * With two points, its third not down yet, it's the line between them in the median's look, as a
 * pitchfork being placed is (ours: no picture shows TradingView's, provisional §11).
 */
export function pitchfan(
  points: readonly Pt[],
  style: DrawingStyle,
  size: Size,
): ShapeParts | null {
  const [p1, p2, p3] = points;
  if (!p1 || !p2) return null;
  const handles: PartHandle[] = points.map((at, point) => ({ ...at, point, square: false }));
  const lines: [Pt, Pt][] = [];
  const looks: LookLine[] = [];
  const fills: FillArea[] = [];
  const steps: PaintStep[] = [];
  const { color, width, lineStyle } = style;
  const main = (a: Pt, b: Pt, on: boolean) => {
    const line = lineSegment(a, b, false, on, size);
    if (!line) return;
    lines.push(line);
    steps.push({ line: { a: line[0], b: line[1], color, width, lineStyle } });
  };
  const parts = { lines, looks, fills, fillsTakeClicks: false, handles, frame: null, steps };
  if (!p3) {
    main(p1, p2, false);
    return parts;
  }
  const base = { x: (p2.x + p3.x) / 2, y: (p2.y + p3.y) / 2 };
  const half = { x: (p3.x - p2.x) / 2, y: (p3.y - p2.y) / 2 };
  const away = (p: Pt) => p.x !== p1.x || p.y !== p1.y;
  if (style.lineVisible && away(base)) main(p1, base, true);
  // Kept with the median off, as the pitchforks' is (provisional, §11).
  main(p2, p3, false);
  const opacity = opacityOf(style.fill.color);
  for (const side of [1, -1] as const) {
    let before: Pt = base;
    for (const [index, level] of style.levels.entries()) {
      if (!level.visible) continue;
      const reach = level.coeff * side;
      const through = { x: base.x + half.x * reach, y: base.y + half.y * reach };
      const band = style.fill.on ? wedge(p1, before, through, size) : null;
      if (band) {
        const fill = { points: band, color: level.color, opacity };
        fills.push(fill);
        steps.push({ fill });
      }
      const ray = away(through) ? lineSegment(p1, through, false, true, size) : null;
      if (ray) {
        const line: LookLine = {
          a: ray[0],
          b: ray[1],
          color: level.color,
          width: level.width,
          lineStyle: level.lineStyle,
          coeff: level.coeff,
          level: index,
        };
        looks.push(line);
        steps.push({ line });
      }
      before = through;
    }
  }
  return parts;
}
