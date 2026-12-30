import {
  CLOCK,
  type ForecastLabel,
  type ForecastParts,
  type ForecastVerdict,
  LABEL_RADIUS,
  wordOf,
} from './forecast';
import type { Pt } from './geometry';
import { fillArea, strokeCurve, textOn, withAlpha } from './paint';

/**
 * Painting TradingView's Position forecast (docs/SPEC.md §6.37, §7.8, D9b), from what `forecast.ts`
 * lays out. Its numbers are measured on TradingView's own image (§4.59).
 */

/** Its points' dots, under its arrow and over its curve, CSS px. */
const DOT_RADIUS = 3;
/** A label's border: this wide, half of it over the box and half round it. */
const LABEL_EDGE = 2;
/** The result's bar's corners. */
const BAR_RADIUS = 5;
/** How much of its text's color the clock has. */
const CLOCK_ALPHA = 0.7;
/** The clock's hands, cut out of its disc: up to 12 and towards 4. */
const CLOCK_HANDS: readonly Pt[] = [
  { x: -0.5, y: -3.7 },
  { x: 0.5, y: -3.7 },
  { x: 0.5, y: -0.2 },
  { x: 2.55, y: 1.85 },
  { x: 1.85, y: 2.55 },
  { x: -0.5, y: 0.2 },
];
/** The check before SUCCESS, round its middle: thick at its foot, thin at its ends. */
const CHECK: readonly Pt[] = [
  { x: -5.6, y: -2.1 },
  { x: -4.7, y: -2.2 },
  { x: -1, y: 1.1 },
  { x: 4.8, y: -4.9 },
  { x: 5.6, y: -4.9 },
  { x: 5.6, y: -4 },
  { x: -1, y: 4.9 },
  { x: -5.6, y: -1.2 },
];
/** The face before FAILURE, round its middle: two eyes and a mouth (a video's still, 2026). */
const FACE = {
  eye: { x: 2.6, y: -2, radius: 0.9 },
  mouth: { y: 5, radius: 4, width: 1.3 },
} as const;

/** Its curve, its dots, its arrow over the target's, its two labels, then its result. */
export function drawForecast(
  ctx: CanvasRenderingContext2D,
  parts: ForecastParts,
  background: string,
): void {
  const { runs, head, points, look, source, target, verdict } = parts;
  strokeCurve(ctx, runs, { ...look, lineStyle: 'solid' });
  ctx.save();
  ctx.setLineDash([]);
  // White on a dark chart, black on a light one (its images of each).
  ctx.fillStyle = textOn(background);
  for (const { x, y } of points) {
    ctx.beginPath();
    ctx.arc(x, y, DOT_RADIUS, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  fillArea(ctx, head, look.color, 1);
  drawForecastLabel(ctx, source);
  drawForecastLabel(ctx, target);
  if (verdict) drawVerdict(ctx, verdict, target);
}

/** How far a label goes for its box to start on a whole device pixel, so its edges are sharp. */
function sharpen(ctx: CanvasRenderingContext2D, { box }: Pick<ForecastLabel, 'box'>): Pt {
  const { a: sx, d: sy } = ctx.getTransform();
  return {
    x: Math.round(box.left * sx) / sx - box.left,
    y: Math.round(box.top * sy) / sy - box.top,
  };
}

function drawForecastLabel(ctx: CanvasRenderingContext2D, label: ForecastLabel): void {
  const shift = sharpen(ctx, label);
  ctx.save();
  ctx.translate(shift.x, shift.y);
  ctx.setLineDash([]);
  outline(ctx, label);
  ctx.fillStyle = label.background;
  ctx.fill();
  ctx.strokeStyle = label.border;
  ctx.lineWidth = LABEL_EDGE;
  ctx.lineJoin = 'miter';
  ctx.stroke();
  ctx.fillStyle = label.text;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  for (const { text, at, font } of label.texts) {
    ctx.font = font;
    ctx.fillText(text, at.x, at.y);
  }
  if (label.clock) {
    ctx.translate(label.clock.x, label.clock.y);
    ctx.fillStyle = withAlpha(label.text, CLOCK_ALPHA);
    ctx.beginPath();
    ctx.arc(0, 0, CLOCK / 2, 0, Math.PI * 2);
    polygon(ctx, CLOCK_HANDS);
    ctx.fill('evenodd');
  }
  ctx.restore();
}

/** A label's box with round corners and its pointer, as one shape. */
function outline(ctx: CanvasRenderingContext2D, { box, pointer }: ForecastLabel): void {
  const { left, top, right, bottom } = box;
  const r = LABEL_RADIUS;
  const [a, tip, b] = pointer;
  ctx.beginPath();
  ctx.moveTo(left + r, top);
  // Over its point its pointer is on its foot, else on its top.
  if (tip.y < top) for (const { x, y } of [a, tip, b]) ctx.lineTo(x, y);
  ctx.arcTo(right, top, right, bottom, r);
  ctx.arcTo(right, bottom, left, bottom, r);
  if (tip.y > bottom) for (const { x, y } of [b, tip, a]) ctx.lineTo(x, y);
  ctx.arcTo(left, bottom, left, top, r);
  ctx.arcTo(left, top, right, top, r);
  ctx.closePath();
}

function polygon(ctx: CanvasRenderingContext2D, points: readonly Pt[]): void {
  points.forEach(({ x, y }, i) => {
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
}

/** The result's bar, moved with the box it's under or over: its word in its middle, its mark. */
function drawVerdict(
  ctx: CanvasRenderingContext2D,
  { result, box, word, mark, font, text, background }: ForecastVerdict,
  target: ForecastLabel,
): void {
  const shift = sharpen(ctx, target);
  ctx.save();
  ctx.translate(shift.x, shift.y);
  ctx.setLineDash([]);
  ctx.fillStyle = background;
  ctx.beginPath();
  ctx.roundRect(box.left, box.top, box.right - box.left, box.bottom - box.top, BAR_RADIUS);
  ctx.fill();
  ctx.fillStyle = text;
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(wordOf(result), word.x, word.y);
  ctx.translate(mark.x, mark.y);
  ctx.beginPath();
  if (result === 'success') {
    polygon(ctx, CHECK);
    ctx.fill();
  } else {
    const { eye, mouth } = FACE;
    for (const side of [-1, 1]) {
      ctx.moveTo(side * eye.x + eye.radius, eye.y);
      ctx.arc(side * eye.x, eye.y, eye.radius, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, mouth.y, mouth.radius, Math.PI * 1.22, Math.PI * 1.78);
    ctx.strokeStyle = text;
    ctx.lineWidth = mouth.width;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.restore();
}
