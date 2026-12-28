import type { CycleLook, CycleParts, CyclicLines, SineLine, TimeCycles } from './cycles';
import { halfCircles } from './cycles';
import type { Run } from './ellipses';
import { fillBand, strokeSegments, trace } from './paint';

/**
 * Painting TradingView's three cycles (docs/SPEC.md §6.34, §7.8, D8c). `DrawingLayer` paints each
 * with this, from what `cycles.ts` lays out.
 */

/** The dashed grey line that joins Cyclic lines' two points, 1 px at every thickness (measured). */
const JOIN = { color: '#808080', width: 1, lineStyle: 'dashed', dash: [5, 6] } as const;

/**
 * A cycle's dashes and dots, in its own widths: dashes of 5 with gaps of 6, square dots with gaps
 * of 2, as Cyclic lines' are on published charts (measured, §4.56; the other two's provisional).
 */
export function cycleDash({ lineStyle, width }: CycleLook): [number, number] | null {
  if (lineStyle === 'dashed') return [5 * width, 6 * width];
  return lineStyle === 'dotted' ? [width, 2 * width] : null;
}

export function drawCycle(ctx: CanvasRenderingContext2D, parts: CycleParts): void {
  if (parts.tool === 'cyclic-lines') drawCyclicLines(ctx, parts);
  else if (parts.tool === 'time-cycles') drawTimeCycles(ctx, parts);
  else drawSineLine(ctx, parts);
}

/** Lines that run into each other as one: where each starts and ends, left to right. */
export function mergeSpans(spans: readonly [number, number][]): [number, number][] {
  const merged: [number, number][] = [];
  for (const [from, to] of spans) {
    const last = merged[merged.length - 1];
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else merged.push([from, to]);
  }
  return merged;
}

/**
 * The vertical lines, each on whole device pixels, as sharp as the chart's own; their dashes
 * counted from the pane's top (measured). Filled as boxes, all the lines' dashes at one height at
 * once: hundreds of dotted lines squeezed together take a canvas 7 times as long to stroke (518 ms
 * to 78, measured in Chromium, 28 December 2026), and lines that touch are one, so a see-through
 * color is as deep all over.
 */
function drawCyclicLines(ctx: CanvasRenderingContext2D, parts: CyclicLines): void {
  const { xs, height, look, join } = parts;
  const { a: scale } = ctx.getTransform();
  const wide = Math.max(1, Math.round(look.width * scale));
  const lines = mergeSpans(
    xs.map((x): [number, number] => {
      const left = Math.round(x * scale - wide / 2);
      return [left / scale, (left + wide) / scale];
    }),
  );
  const dash = cycleDash(look);
  const [on, every] = dash ? [dash[0], dash[0] + dash[1]] : [height, height];
  ctx.save();
  ctx.fillStyle = look.color;
  for (let top = 0; top < height; top += every) {
    ctx.beginPath();
    for (const [from, to] of lines) ctx.rect(from, top, to - from, Math.min(on, height - top));
    ctx.fill();
  }
  ctx.restore();
  if (join) strokeSegments(ctx, [join], JOIN);
}

/**
 * The half circles, left to right: each one's line, then its background over the line's inner half,
 * then the next, whose line lies over this one's background where they meet (measured). They stand
 * on a whole device pixel, their ends cut flat there, with no line along it.
 */
function drawTimeCycles(ctx: CanvasRenderingContext2D, parts: TimeCycles): void {
  const { d: scale } = ctx.getTransform();
  const base = Math.round(parts.base * scale) / scale;
  for (const { line, area } of halfCircles(parts, base)) {
    strokeRuns(ctx, line, parts.look);
    if (area && parts.fill) fillBand(ctx, [area], parts.fill, 1);
  }
}

function drawSineLine(ctx: CanvasRenderingContext2D, { runs, band, look }: SineLine): void {
  if (!band) {
    strokeRuns(ctx, runs, look);
    return;
  }
  ctx.save();
  ctx.fillStyle = look.color;
  ctx.fillRect(band.left, band.top, band.right - band.left, band.bottom - band.top);
  ctx.restore();
}

/** A curve's parts in a cycle's look, their ends cut flat, each part's dashes where they'd be. */
function strokeRuns(ctx: CanvasRenderingContext2D, runs: readonly Run[], look: CycleLook): void {
  ctx.save();
  ctx.strokeStyle = look.color;
  ctx.lineWidth = look.width;
  ctx.setLineDash(cycleDash(look) ?? []);
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  for (const run of runs) {
    ctx.lineDashOffset = run.before;
    ctx.beginPath();
    trace(ctx, run);
    ctx.stroke();
  }
  ctx.restore();
}
