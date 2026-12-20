import type { EmojiPictures } from './emojiPictures';
import type { Pt } from './geometry';
import {
  isArc,
  NOTE_SHADOW,
  type NoteBody,
  type NoteDot,
  type Outline,
  type OutlineStep,
} from './notes';
import { drawField, snapToDevice, withAlpha } from './paint';
import { SIGNPOST, type SignpostParts } from './signpost';
import { PLACEHOLDER_ALPHA } from './textBox';

/**
 * Painting TradingView's notes (docs/SPEC.md §6.24, D5b): their outlines traced as canvas paths,
 * a solid part's shadow, fill, holes and border, a dot ringed in the chart's background, and the
 * shift that puts a note's box on whole device pixels; and the Signpost, a note's box on a pole
 * (D5c). `DrawingLayer` paints each with these, from what notes.ts and signpost.ts lay out.
 */

/** Where an outline's step starts: a point, or an arc's start. */
function startOf(step: OutlineStep): Pt {
  if (!isArc(step)) return step;
  return { x: step.cx + step.r * Math.cos(step.from), y: step.cy + step.r * Math.sin(step.from) };
}

/**
 * An outline traced into the context's path, a closed piece of its own: its straight pieces and
 * its arcs, each arc joined to the pen's place by a straight piece, as a canvas draws one.
 */
export function traceOutline(ctx: CanvasRenderingContext2D, outline: Outline): void {
  const [first] = outline;
  if (!first) return;
  const start = startOf(first);
  ctx.moveTo(start.x, start.y);
  for (const step of outline) {
    if (isArc(step)) ctx.arc(step.cx, step.cy, step.r, step.from, step.to, step.back);
    else ctx.lineTo(step.x, step.y);
  }
  ctx.closePath();
}

/**
 * A note's solid part: a soft shadow under it (a canvas doesn't scale a shadow with its transform,
 * so it's scaled here), its fill with its holes left out, then its border on its outline, half
 * inside it and half out.
 */
export function drawNoteBody(ctx: CanvasRenderingContext2D, body: NoteBody): void {
  const { outline, holes, fill, border, shadow } = body;
  if (fill === null && border === null) return;
  ctx.save();
  if (shadow) {
    const { a: scale } = ctx.getTransform();
    ctx.shadowColor = NOTE_SHADOW.color;
    ctx.shadowBlur = NOTE_SHADOW.blur * scale;
    ctx.shadowOffsetY = NOTE_SHADOW.y * scale;
  }
  if (fill !== null) {
    ctx.beginPath();
    traceOutline(ctx, outline);
    for (const hole of holes) traceOutline(ctx, hole);
    ctx.fillStyle = withAlpha(fill, 1);
    ctx.fill('evenodd');
    // Its border casts no shadow of its own over the fill's.
    ctx.shadowColor = 'transparent';
  }
  if (border !== null) {
    ctx.beginPath();
    traceOutline(ctx, outline);
    ctx.strokeStyle = withAlpha(border.color, 1);
    ctx.lineWidth = border.width;
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * A dot at a point in its color, ringed in the chart's background when it has a ring, which cuts
 * the line or tail it's on (a Price note's, a Price label's).
 */
export function drawNoteDot(ctx: CanvasRenderingContext2D, dot: NoteDot, background: string): void {
  const { at, radius, ring } = dot;
  ctx.save();
  if (ring > 0) {
    ctx.fillStyle = background;
    ctx.beginPath();
    ctx.arc(at.x, at.y, radius + ring, 0, 2 * Math.PI);
    ctx.fill();
  }
  ctx.fillStyle = withAlpha(dot.color, 1);
  ctx.beginPath();
  ctx.arc(at.x, at.y, radius, 0, 2 * Math.PI);
  ctx.fill();
  ctx.restore();
}

/**
 * How far a note's solid parts and text move so the box of the first that has one lies on whole
 * device pixels (its border, an odd number of them wide, centred on one), as sharp as the chart's
 * lines: at most half a device pixel each way, none without a box (ours).
 */
export function noteShift(ctx: CanvasRenderingContext2D, bodies: readonly NoteBody[]): Pt {
  const body = bodies.find((item) => item.frame !== null);
  const frame = body?.frame;
  if (!body || !frame) return { x: 0, y: 0 };
  const { a: sx, d: sy } = ctx.getTransform();
  const width = body.border?.width ?? 0;
  return {
    x: snapToDevice(frame.left, sx, width) - frame.left,
    y: snapToDevice(frame.top, sy, width) - frame.top,
  };
}

/**
 * A Signpost (D5c): its pole, a line on whole device pixels from by its bar into its label's
 * border, so no gap shows between them, then its label over it, on whole device pixels as a
 * note's box (`noteShift`), and its text in it, but while it's typed in, which the app's field
 * shows. The pole is under the label's middle, moved with it. Its Emoji pin over the pole, on its
 * middle: its plate ringed in the chart's `background`, which cuts the pole, and its emoji's
 * picture on it from `pictures` (D5d1).
 */
export function drawSignpost(
  ctx: CanvasRenderingContext2D,
  parts: SignpostParts,
  typed: boolean,
  background: string = SIGNPOST.fill,
  pictures: EmojiPictures | null = null,
): void {
  const { pole, label, field, above, pin } = parts;
  const shift = noteShift(ctx, [label]);
  const { a: sx, d: sy } = ctx.getTransform();
  const [start, end] = pole;
  const middle = snapToDevice(start.x + shift.x, sx, SIGNPOST.poleWidth);
  const width = Math.max(1, Math.round(SIGNPOST.poleWidth * sx)) / sx;
  const into = above ? -SIGNPOST.border : SIGNPOST.border;
  const from = Math.round(start.y * sy) / sy;
  const to = Math.round((end.y + shift.y + into) * sy) / sy;
  ctx.save();
  ctx.fillStyle = SIGNPOST.pole;
  ctx.fillRect(middle - width / 2, Math.min(from, to), width, Math.abs(to - from));
  if (pin) {
    const centre = { x: middle, y: pin.centre.y + shift.y };
    ctx.fillStyle = background;
    ctx.beginPath();
    ctx.arc(centre.x, centre.y, pin.radius + pin.ring, 0, 2 * Math.PI);
    ctx.fill();
    ctx.fillStyle = withAlpha(pin.plate, 1);
    ctx.beginPath();
    ctx.arc(centre.x, centre.y, pin.radius, 0, 2 * Math.PI);
    ctx.fill();
    pictures?.draw(ctx, pin.emoji, centre, pin.size, 0);
  }
  ctx.translate(shift.x, shift.y);
  drawNoteBody(ctx, label);
  if (!typed) drawField(ctx, field, field.placeholder ? PLACEHOLDER_ALPHA : 1);
  ctx.restore();
}
