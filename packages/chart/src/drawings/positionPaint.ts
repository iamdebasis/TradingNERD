import type { Rect } from './geometry';
import { arrowArms, fillBox, snapToDevice, strokeSegments } from './paint';
import type { PositionLabel, PositionParts } from './positions';

/**
 * Painting TradingView's Long position and Short position (docs/SPEC.md §6.36, §7.8, D9a).
 * `DrawingLayer` paints each with this, from what `positions.ts` lays out. Its numbers are
 * measured on TradingView's own images (§4.58).
 */

/** The dashed line's dashes and gaps, in its own widths; its arrow's arms are dashed the same. */
const PATH_DASH = [5, 6] as const;
/** Each level's line, in its zone's own color over the zone's edge, CSS px. */
const LEVEL_LINE = 1;
/** Its labels' corners, and the line round the one on its entry, CSS px. */
const LABEL_RADIUS = 4;
const LABEL_EDGE = 1;
/** How far under a line of text's middle it's written, in its size, as a pattern's label is. */
const BASELINE = 0.36;

/** Its zones, how far the trade ran, the levels' and the entry's lines, and the dashed one. */
export function drawPosition(ctx: CanvasRenderingContext2D, parts: PositionParts): void {
  const { box, target, stop, ran, path, line } = parts;
  fillBox(ctx, target.rect, target.color);
  fillBox(ctx, stop.rect, stop.color);
  // The zone's own see-through color once more, so it's deeper there.
  if (ran) fillBox(ctx, ran.rect, ran.color);
  for (const { y, color } of [target, stop]) drawLevel(ctx, box, y, LEVEL_LINE, color);
  drawLevel(ctx, box, parts.entry, line.width, line.color);
  if (!path) return;
  const [from, tip] = path;
  const look = { ...line, lineStyle: 'dashed', dash: PATH_DASH } as const;
  // From the arms' far ends to the tip, one by one, so each starts with a dash (measured).
  const arms = arrowArms(tip, from, line.width) ?? [];
  strokeSegments(ctx, [path], look);
  for (const arm of arms) strokeSegments(ctx, [[arm, tip]], look);
}

/** A level's line across the box, cut flat at its sides, on whole device pixels. */
function drawLevel(
  ctx: CanvasRenderingContext2D,
  { left, right }: Rect,
  y: number,
  width: number,
  color: string,
): void {
  const at = snapToDevice(y, ctx.getTransform().d, width);
  fillBox(ctx, { left, right, top: at - width / 2, bottom: at + width / 2 }, color);
}

/** Its labels, the entry's over the levels'. */
export function drawPositionLabels(ctx: CanvasRenderingContext2D, parts: PositionParts): void {
  for (const label of parts.labels) drawPositionLabel(ctx, label, parts.text);
}

function drawPositionLabel(
  ctx: CanvasRenderingContext2D,
  { kind, lines, box, color }: PositionLabel,
  text: PositionParts['text'],
): void {
  const { a: sx, d: sy } = ctx.getTransform();
  const left = Math.round(box.left * sx) / sx;
  const top = Math.round(box.top * sy) / sy;
  const width = Math.round((box.right - box.left) * sx) / sx;
  const height = Math.round((box.bottom - box.top) * sy) / sy;
  ctx.save();
  ctx.setLineDash([]);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(left, top, width, height, LABEL_RADIUS);
  ctx.fill();
  if (kind === 'entry') {
    // Round its box's edge, half over it and half outside, in its text's color (measured white;
    // no source shows another text color: provisional, §11 item 601).
    ctx.strokeStyle = text.color;
    ctx.lineWidth = LABEL_EDGE;
    ctx.stroke();
  }
  ctx.font = text.font;
  ctx.fillStyle = text.color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  // The lines a size apart, their block in the box's middle.
  const first = top + (height - lines.length * text.size) / 2 + text.size / 2;
  lines.forEach((line, i) => {
    ctx.fillText(line, left + width / 2, first + i * text.size + text.size * BASELINE);
  });
  ctx.restore();
}
