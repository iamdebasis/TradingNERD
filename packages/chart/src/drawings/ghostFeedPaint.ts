import type { GhostParts } from './ghostFeed';
import { strokePath, withAlpha } from './paint';

/**
 * Painting TradingView's Ghost feed (docs/SPEC.md §6.37, §7.8, D9b), from what `ghostFeed.ts` lays
 * out. Its candles are as wide as the chart's own, on the same device pixels: Lightweight Charts
 * 5.2.1's own sums (`PaneRendererCandlesticks`). Its Transparency is of all of a candle, its wick
 * and its border with it, and no part lies over another, so each is as see-through as the rest; the
 * line between its points isn't (measured on TradingView's images, §4.59).
 */
export function drawGhost(ctx: CanvasRenderingContext2D, parts: GhostParts): void {
  const { candles, line, lineLook, settings, opacity, spacing } = parts;
  const { a: sx, d: sy } = ctx.getTransform();
  const { width, wick, edge } = candleSizes(spacing, sx);
  const colors = {
    up: withAlpha(settings.up, opacity),
    down: withAlpha(settings.down, opacity),
    borderUp: withAlpha(settings.borderUp, opacity),
    borderDown: withAlpha(settings.borderDown, opacity),
    wick: withAlpha(settings.wickColor, opacity),
  };
  // In device pixels, so every edge is on one.
  const fill = (color: string, left: number, top: number, wide: number, high: number) => {
    if (wide <= 0 || high <= 0) return;
    ctx.fillStyle = color;
    ctx.fillRect(left / sx, top / sy, wide / sx, high / sy);
  };
  ctx.save();
  for (const { x, high, low, open, close } of candles) {
    const middle = Math.round(x * sx);
    const left = middle - Math.floor(width / 2);
    // Its rows from the body's first to its last, both its own.
    const top = Math.round(Math.min(open, close) * sy);
    const bottom = Math.round(Math.max(open, close) * sy) + 1;
    // A candle that closed over its open rose: on the screen, higher up.
    const rose = close <= open;
    if (settings.wick) {
      const at = middle - Math.floor(wick / 2);
      const first = Math.round(high * sy);
      const last = Math.round(low * sy) + 1;
      fill(colors.wick, at, first, wick, top - first);
      fill(colors.wick, at, bottom, wick, last - bottom);
    }
    const body = rose ? colors.up : colors.down;
    if (!settings.borders) {
      fill(body, left, top, width, bottom - top);
      continue;
    }
    const border = rose ? colors.borderUp : colors.borderDown;
    if (width <= 2 * edge || bottom - top <= 2 * edge) {
      fill(border, left, top, width, bottom - top);
      continue;
    }
    fill(border, left, top, width, edge);
    fill(border, left, bottom - edge, width, edge);
    fill(border, left, top + edge, edge, bottom - top - 2 * edge);
    fill(border, left + width - edge, top + edge, edge, bottom - top - 2 * edge);
    fill(body, left + edge, top + edge, width - 2 * edge, bottom - top - 2 * edge);
  }
  ctx.restore();
  strokePath(ctx, line, false, { ...lineLook, lineStyle: 'solid' });
}

/** A candle's body's, wick's and border's widths, device px, as the chart's own candles have them. */
export function candleSizes(
  spacing: number,
  ratio: number,
): { width: number; wick: number; edge: number } {
  const thin = Math.max(1, Math.floor(ratio));
  let width: number;
  if (spacing >= 2.5 && spacing <= 4) width = Math.floor(3 * ratio);
  else {
    const share = 1 - (0.2 * Math.atan(Math.max(4, spacing) - 4)) / (Math.PI / 2);
    width = Math.max(
      thin,
      Math.min(Math.floor(spacing * share * ratio), Math.floor(spacing * ratio)),
    );
  }
  // As odd or as even as the wick, which is in its middle.
  if (width >= 2 && width % 2 !== thin % 2) width -= 1;
  return { width, wick: Math.min(thin, width), edge: thin };
}
