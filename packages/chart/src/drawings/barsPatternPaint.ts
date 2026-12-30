import { PATTERN_BAR, PATTERN_LINE, type PatternParts } from './barsPattern';
import { strokePath, strokeSegments, withAlpha } from './paint';

/**
 * Painting TradingView's Bars pattern (docs/SPEC.md §6.37, §7.8, D9b), from what `barsPattern.ts`
 * lays out.
 */

/** The lines that show while it's placed: grey, 1 px (its GIF of 2025). */
const GUIDE = { color: '#808080', width: 1, lineStyle: 'solid' } as const;

export function drawPattern(ctx: CanvasRenderingContext2D, parts: PatternParts): void {
  const { bars, line, guides, color } = parts;
  if (guides) {
    const { xs, join, height } = guides;
    strokeSegments(
      ctx,
      [
        ...xs.map(
          (x) =>
            [
              { x, y: 0 },
              { x, y: height },
            ] as const,
        ),
        ...(join ? [join] : []),
      ],
      GUIDE,
    );
    return;
  }
  if (line.length > 0) {
    strokePath(ctx, line, false, { color, width: PATTERN_LINE, lineStyle: 'solid' });
    return;
  }
  drawBars(ctx, bars, color);
}

/**
 * Its bars on whole device pixels, round the same ones as the chart's own candles, 3 px wide and one
 * high at least, so a bar that opened where it
 * closed is still seen. All of them one shape, so a see-through color is as deep where two lie over
 * each other, as they do once many are squeezed together (ours).
 */
function drawBars(ctx: CanvasRenderingContext2D, bars: PatternParts['bars'], color: string): void {
  const { a: sx, d: sy } = ctx.getTransform();
  const wide = Math.max(1, Math.floor(PATTERN_BAR * sx));
  const least = Math.max(1, Math.round(sy));
  const solid = color.length < 9;
  ctx.save();
  ctx.fillStyle = withAlpha(color, 1);
  ctx.beginPath();
  for (const { x, top, bottom } of bars) {
    const left = Math.round(x * sx) - Math.floor(wide / 2);
    const from = Math.round(top * sy);
    const to = Math.round(bottom * sy);
    const high = Math.max(least, to - from);
    // A flat one round its price.
    const start = to - from < least ? Math.round(((top + bottom) / 2) * sy - high / 2) : from;
    if (solid) ctx.fillRect(left / sx, start / sy, wide / sx, high / sy);
    else ctx.rect(left / sx, start / sy, wide / sx, high / sy);
  }
  if (!solid) ctx.fill();
  ctx.restore();
}
