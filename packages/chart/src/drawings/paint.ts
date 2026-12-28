import type { DrawingLineStyle } from '@tradingnerd/core';
import { luminance } from '../plugins/ValueLabelsPrimitive';
import type { Curve, Run } from './ellipses';
import { angleOf, dashOf, formatAngle, HANDLE_RADIUS, type Pt, type Rect } from './geometry';
import type { DotsStep, LabelStep, MarkStep } from './parts';
import { RANGE_LABEL, type RangeLabelLayout } from './ranges';
import type { StatsIcon, StatsRow } from './stats';
import type { TextField } from './textBox';

/**
 * How the drawing tools look on the canvas (docs/SPEC.md §7.8). The sizes and colors are a
 * third-party capture of TradingView's (deepentropy/lightweight-charts-drawing, MIT), provisional
 * until measured from the user's screenshots (§11).
 */

/** A handle's ring (the capture's TV_ANCHOR_COLOR). */
export const ANCHOR_COLOR = '#1E53E5';
const ANCHOR_HALO = 'rgba(30, 83, 229, 0.2)';

/** The stats' box beside a line (Info line). */
export const STATS_BOX = {
  background: 'rgba(70, 70, 70, 0.9)',
  text: '#FFFFFF',
  icon: '#F9F9F9',
  fontSize: 12,
  padding: 12,
  rowHeight: 18,
  rowGap: 8,
  iconSize: 18,
  radius: 4,
  /** Its corner from the point it's at, right and up or down. */
  offset: 12,
} as const;

/** Trend angle's arc, from its first point (CSS px). */
export const TREND_ANGLE_RADIUS = 50;
/** An open arrowhead's arms, in line widths, back along the line and to each side. */
const ARROW_ARM = 5;

/** The library's time-axis label, measured from its code (5.2.1): paddings in 12ths of the font. */
const TIME_LABEL = { border: 1, tick: 5, radius: 2 } as const;

const DARK_TEXT = '#000000';
const LIGHT_TEXT = '#FFFFFF';

/** "#RRGGBB" or "#RRGGBBAA" at an opacity, its own alpha kept. */
export function withAlpha(color: string, alpha: number): string {
  const value = Number.parseInt(color.slice(1, 7), 16);
  const own = color.length === 9 ? Number.parseInt(color.slice(7, 9), 16) / 255 : 1;
  const a = Math.round(own * alpha * 1000) / 1000;
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${a})`;
}

/** Black on a light label, white on the rest (the capture's textOnColor). */
export function textOn(background: string): string {
  return luminance(background) > 0.5 ? DARK_TEXT : LIGHT_TEXT;
}

/** A font as canvas writes it. */
export function fontOf(size: number, family: string, bold = false, italic = false): string {
  return `${italic ? 'italic ' : ''}${bold ? 'bold ' : ''}${size}px ${family}`;
}

export interface LineLook {
  color: string;
  width: number;
  lineStyle: DrawingLineStyle;
  /** A dashed line's dash and gap, in line widths, where they're not `dashOf`'s (a Fib's, D7a). */
  dash?: readonly [number, number];
}

/** Lines in a drawing's look: solid ones with round ends, as TradingView's. */
export function strokeSegments(
  ctx: CanvasRenderingContext2D,
  segments: readonly (readonly [Pt, Pt])[],
  look: LineLook,
): void {
  if (segments.length === 0) return;
  ctx.save();
  ctx.strokeStyle = look.color;
  ctx.lineWidth = look.width;
  ctx.setLineDash(dashOf(look.lineStyle, look.width, look.dash));
  ctx.lineCap = look.lineStyle === 'solid' ? 'round' : 'butt';
  ctx.beginPath();
  for (const [a, b] of segments) {
    const [p, q] = crisp(ctx, a, b, look.width);
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(q.x, q.y);
  }
  ctx.stroke();
  ctx.restore();
}

/**
 * A Fib level's line (D7a), left out inside `gaps`: cut straight at their edges, as TradingView's
 * is round a level's text, while its own ends stay round.
 */
export function strokeLevel(
  ctx: CanvasRenderingContext2D,
  line: readonly [Pt, Pt],
  look: LineLook,
  gaps: readonly Rect[],
): void {
  if (gaps.length === 0) {
    strokeSegments(ctx, [line], look);
    return;
  }
  const [a, b] = line;
  const left = Math.min(a.x, b.x) - look.width;
  const top = Math.min(a.y, b.y) - look.width;
  const width = Math.abs(b.x - a.x) + 2 * look.width;
  const height = Math.abs(b.y - a.y) + 2 * look.width;
  ctx.save();
  for (const gap of gaps) {
    // Everything but the gap: each on its own, so two that overlap stay out both.
    ctx.beginPath();
    ctx.rect(left, top, width, height);
    ctx.rect(gap.left, gap.top, gap.right - gap.left, gap.bottom - gap.top);
    ctx.clip('evenodd');
  }
  strokeSegments(ctx, [line], look);
  ctx.restore();
}

/** A coordinate on whole device pixels for a line this wide: an odd width centred on one. */
export function snapToDevice(value: number, scale: number, width: number): number {
  const device = Math.round(width * scale);
  const half = device % 2 === 1 ? 0.5 : 0;
  return (Math.round(value * scale - half) + half) / scale;
}

/**
 * A line of many points in a drawing's look, drawn as one so its dashes run on round its corners
 * and curves (D4a's shapes): closed back to its first point for an outline. One whose edges run
 * along the pixels (a rectangle's) lies on whole device pixels with square corners, as sharp as
 * the chart's own lines; a round one has round joins.
 */
export function strokePath(
  ctx: CanvasRenderingContext2D,
  points: readonly Pt[],
  closed: boolean,
  look: LineLook,
  square = false,
): void {
  const [first, ...rest] = points;
  if (!first || rest.length === 0) return;
  const { a: sx, d: sy } = ctx.getTransform();
  const at = (point: Pt): Pt =>
    square
      ? { x: snapToDevice(point.x, sx, look.width), y: snapToDevice(point.y, sy, look.width) }
      : point;
  ctx.save();
  ctx.strokeStyle = look.color;
  ctx.lineWidth = look.width;
  ctx.setLineDash(dashOf(look.lineStyle, look.width));
  ctx.lineCap = look.lineStyle === 'solid' ? 'round' : 'butt';
  ctx.lineJoin = square ? 'miter' : 'round';
  ctx.beginPath();
  const start = at(first);
  ctx.moveTo(start.x, start.y);
  for (const point of rest) {
    const next = at(point);
    ctx.lineTo(next.x, next.y);
  }
  if (closed) ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

/**
 * A chart pattern's dotted line (D8a): square dots as long as it's wide, twice that apart (measured
 * on TradingView's images, SPEC §4.54), counted from the whole line's start, so they stay put on it
 * as the chart is dragged.
 */
export function strokeDots(ctx: CanvasRenderingContext2D, { line, start }: DotsStep): void {
  const { width } = line;
  const every = 3 * width;
  const [a, b] = crisp(ctx, line.a, line.b, width);
  ctx.save();
  ctx.strokeStyle = line.color;
  ctx.lineWidth = width;
  ctx.setLineDash([width, 2 * width]);
  ctx.lineDashOffset = ((start % every) + every) % every;
  ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
  ctx.restore();
}

/**
 * How far under its box's middle a chart pattern's label writes its line, in its text's size: 4.5
 * px at 12, as TradingView's images at 2 device px have it (their letters' feet 14.5 px down a 20
 * px box; at 2.5 device px 14.8; §4.54).
 */
const LABEL_BASELINE = 0.375;
/** Its box's corners are this round, CSS px, at any size of text (measured at 12 and 14 px). */
const PATTERN_LABEL_RADIUS = 4;

/** A chart pattern's label (D8a): its box on whole device pixels, its text centred in it. */
export function drawLabelBox(ctx: CanvasRenderingContext2D, { field, color }: LabelStep): void {
  const { box, size, lines } = field;
  if (!box) return;
  const { a: sx, d: sy } = ctx.getTransform();
  const left = Math.round(box.left * sx) / sx;
  const top = Math.round(box.top * sy) / sy;
  const width = Math.round((box.right - box.left) * sx) / sx;
  const height = Math.round((box.bottom - box.top) * sy) / sy;
  ctx.save();
  ctx.setLineDash([]);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(left, top, width, height, PATTERN_LABEL_RADIUS);
  ctx.fill();
  ctx.font = field.font;
  ctx.fillStyle = field.color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(lines[0] ?? '', left + width / 2, top + height / 2 + size * LABEL_BASELINE);
  ctx.restore();
}

/** The line round an Elliott wave's circled number or letter, CSS px, at every degree (D8b). */
const MARK_CIRCLE = 1;
/**
 * How far under its middle it's written, in its text's size: 6.5 px at 18, half the height of a
 * digit in the Mac's font, as TradingView's pictures from a Mac have it, circled or not (§4.55).
 * The canvas's own "middle" would write it 1 px higher there.
 */
const MARK_BASELINE = 0.36;

/**
 * An Elliott wave's number or letter (D8b), centred across by its width and down by a digit's
 * height, so letters and numbers sit alike round their middles. Its circle, 1 px in the text's
 * color with nothing inside, fills a square on whole device pixels, and its text is centred in it.
 */
export function drawMark(ctx: CanvasRenderingContext2D, { field }: MarkStep): void {
  const { box, lines, size } = field;
  let x = field.left + field.width / 2;
  let y = field.top + field.height / 2;
  ctx.save();
  if (box) {
    const { a: sx, d: sy } = ctx.getTransform();
    const width = box.right - box.left;
    x = Math.round(box.left * sx) / sx + width / 2;
    y = Math.round(box.top * sy) / sy + width / 2;
    ctx.setLineDash([]);
    ctx.strokeStyle = field.color;
    ctx.lineWidth = MARK_CIRCLE;
    ctx.beginPath();
    ctx.arc(x, y, (width - MARK_CIRCLE) / 2, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.font = field.font;
  ctx.fillStyle = field.color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(lines[0] ?? '', x, y + size * MARK_BASELINE);
  ctx.restore();
}

/**
 * A horizontal or vertical line on whole device pixels (an odd width centred on one), so it's as
 * sharp as the chart's own; a slanted line as it is.
 */
function crisp(ctx: CanvasRenderingContext2D, a: Pt, b: Pt, width: number): [Pt, Pt] {
  const { a: sx, d: sy } = ctx.getTransform();
  const snap = (value: number, scale: number) => snapToDevice(value, scale, width);
  if (a.y === b.y) {
    const y = snap(a.y, sy);
    return [
      { x: a.x, y },
      { x: b.x, y },
    ];
  }
  if (a.x === b.x) {
    const x = snap(a.x, sx);
    return [
      { x, y: a.y },
      { x, y: b.y },
    ];
  }
  return [a, b];
}

/** The far ends of an open arrowhead's two arms, its tip away from `from`; null with no length. */
export function arrowArms(tip: Pt, from: Pt, width: number): [Pt, Pt] | null {
  const length = Math.hypot(tip.x - from.x, tip.y - from.y);
  if (length === 0) return null;
  const ux = (tip.x - from.x) / length;
  const uy = (tip.y - from.y) / length;
  const arm = ARROW_ARM * width;
  const bx = tip.x - ux * arm;
  const by = tip.y - uy * arm;
  return [
    { x: bx - uy * arm, y: by + ux * arm },
    { x: bx + uy * arm, y: by - ux * arm },
  ];
}

/** An open arrowhead at `tip`, pointing away from `from`. */
export function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  tip: Pt,
  from: Pt,
  color: string,
  width: number,
): void {
  const arms = width < 1 ? null : arrowArms(tip, from, width);
  if (!arms) return;
  const [a, b] = arms;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.setLineDash([]);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(tip.x, tip.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
  ctx.restore();
}

export interface HandleLook {
  /** A rounded square (a horizontal or vertical line's), else a circle. */
  square: boolean;
  /** Its fill: the chart's background. */
  fill: string;
  /** Its drawing is selected (a thicker ring), not only hovered. */
  selected: boolean;
  /** The pointer is on this handle: a halo round it. */
  hovered: boolean;
}

/** A drawing's handle at a point. */
export function drawHandle(ctx: CanvasRenderingContext2D, at: Pt, look: HandleLook): void {
  const ring = look.selected ? 2 : 1;
  const r = HANDLE_RADIUS;
  ctx.save();
  ctx.setLineDash([]);
  const outline = (extra: number) => {
    ctx.beginPath();
    if (look.square) {
      const side = 2 * r - ring + 2 * extra;
      ctx.roundRect(at.x - side / 2, at.y - side / 2, side, side, 3 + extra);
    } else {
      ctx.arc(at.x, at.y, r + extra, 0, Math.PI * 2);
    }
  };
  if (look.hovered) {
    ctx.strokeStyle = ANCHOR_HALO;
    ctx.lineWidth = 3;
    outline(1.5 + ring / 2);
    ctx.stroke();
  }
  ctx.fillStyle = look.fill;
  ctx.strokeStyle = ANCHOR_COLOR;
  ctx.lineWidth = ring;
  outline(0);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/**
 * A ring of the selected candles or indicator (docs/SPEC.md §4.52), measured from TradingView's
 * images at 2×: 8 px across, its line 1 px in the handles' blue, the chart's background in it and
 * 1 px round it, over whatever is there.
 */
export function drawRing(ctx: CanvasRenderingContext2D, at: Pt, background: string): void {
  ctx.save();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(at.x, at.y, 5, 0, Math.PI * 2);
  ctx.fillStyle = background;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(at.x, at.y, 3.5, 0, Math.PI * 2);
  ctx.strokeStyle = ANCHOR_COLOR;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

/** The stats box's size for these rows, CSS px. */
export function statsBoxSize(
  ctx: CanvasRenderingContext2D,
  rows: readonly StatsRow[],
  family: string,
): { width: number; height: number } {
  const { padding, iconSize, rowHeight, rowGap, fontSize } = STATS_BOX;
  ctx.font = fontOf(fontSize, family);
  const text = Math.max(0, ...rows.map((row) => ctx.measureText(row.text).width));
  const width = Math.ceil(text + padding + iconSize + padding + padding);
  return {
    width: width + (width % 2),
    height: rows.length * rowHeight + Math.max(0, rows.length - 1) * rowGap + 2 * padding,
  };
}

/**
 * The stats beside a line: right of `at`, above it when the line runs down to the right (or up
 * to the left) so the box stays off the line, else below.
 */
export function drawStatsBox(
  ctx: CanvasRenderingContext2D,
  at: Pt,
  rows: readonly StatsRow[],
  above: boolean,
  family: string,
): void {
  if (rows.length === 0) return;
  const { padding, iconSize, rowHeight, rowGap, offset, radius } = STATS_BOX;
  const { width, height } = statsBoxSize(ctx, rows, family);
  const left = at.x + offset;
  const top = above ? at.y - offset - height : at.y + offset;
  ctx.save();
  ctx.setLineDash([]);
  ctx.fillStyle = STATS_BOX.background;
  ctx.beginPath();
  ctx.roundRect(left, top, width, height, radius);
  ctx.fill();
  ctx.font = fontOf(STATS_BOX.fontSize, family);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  rows.forEach((row, i) => {
    const rowTop = top + padding + i * (rowHeight + rowGap);
    drawStatsIcon(ctx, row.icon, left + padding, rowTop + (rowHeight - iconSize) / 2);
    ctx.fillStyle = STATS_BOX.text;
    ctx.fillText(row.text, left + padding + iconSize + padding, rowTop + rowHeight / 2);
  });
  ctx.restore();
}

/**
 * A measurer's label's shadow (D6a): the Charting Library docs' "shadow": "rgba(0, 0, 0, 0.2)"
 * for the Date range and the Date and price range, about 4 px soft and 1 px down in TradingView's
 * images of August 2026 (measured 2026-12-23; provisional §11).
 */
const RANGE_SHADOW = { color: 'rgba(0, 0, 0, 0.2)', blur: 4, y: 1 } as const;

export interface RangeLabelLook {
  font: string;
  color: string;
  /** Its box's color, or null for none (Label background off). */
  background: string | null;
  /** A shadow under its box: a measurer's; Measure's has none (its GIF of January 2025). */
  shadow: boolean;
}

/**
 * A measurer's or Measure's label (D6a; ranges.ts lays it out): its rounded box, its rows
 * centred on it. A canvas doesn't scale a shadow with its transform, so it's scaled here.
 */
export function drawRangeLabel(
  ctx: CanvasRenderingContext2D,
  layout: RangeLabelLayout,
  look: RangeLabelLook,
): void {
  ctx.save();
  ctx.setLineDash([]);
  if (look.background !== null) {
    if (look.shadow) {
      const { a: scale } = ctx.getTransform();
      ctx.shadowColor = RANGE_SHADOW.color;
      ctx.shadowBlur = RANGE_SHADOW.blur * scale;
      ctx.shadowOffsetY = RANGE_SHADOW.y * scale;
    }
    ctx.fillStyle = look.background;
    ctx.beginPath();
    ctx.roundRect(layout.left, layout.top, layout.width, layout.height, RANGE_LABEL.radius);
    ctx.fill();
    ctx.shadowColor = 'transparent';
  }
  ctx.font = look.font;
  ctx.fillStyle = look.color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const row of layout.rows) ctx.fillText(row.text, row.x, row.y);
  ctx.restore();
}

/**
 * A row's icon in an 18 px square: ours, drawn to the size of TradingView's (its own icons are
 * its art): a double arrow up and down for the price, left and right for bars and time, and an
 * angle for the angle.
 */
function drawStatsIcon(ctx: CanvasRenderingContext2D, icon: StatsIcon, x: number, y: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = STATS_BOX.icon;
  ctx.lineWidth = 1;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  switch (icon) {
    case 'price':
      ctx.moveTo(9, 3.5);
      ctx.lineTo(9, 14.5);
      ctx.moveTo(6, 6.5);
      ctx.lineTo(9, 3.5);
      ctx.lineTo(12, 6.5);
      ctx.moveTo(6, 11.5);
      ctx.lineTo(9, 14.5);
      ctx.lineTo(12, 11.5);
      break;
    case 'bars':
      ctx.moveTo(3.5, 9);
      ctx.lineTo(14.5, 9);
      ctx.moveTo(6.5, 6);
      ctx.lineTo(3.5, 9);
      ctx.lineTo(6.5, 12);
      ctx.moveTo(11.5, 6);
      ctx.lineTo(14.5, 9);
      ctx.lineTo(11.5, 12);
      break;
    case 'angle':
      ctx.moveTo(14.5, 14.5);
      ctx.lineTo(3.5, 14.5);
      ctx.lineTo(12.5, 4.5);
      ctx.moveTo(8.5, 14.5);
      ctx.arc(3.5, 14.5, 5, 0, -Math.atan2(10, 9), true);
      break;
  }
  ctx.stroke();
  ctx.restore();
}

/**
 * Trend angle's measure at its first point: a dotted line along the horizontal and an arc to the
 * line, both 50 px, and the angle right of the arc in the line's color ("45º").
 */
export function drawTrendAngle(
  ctx: CanvasRenderingContext2D,
  a: Pt,
  b: Pt,
  color: string,
  font: string,
  fontSize: number,
): void {
  const r = TREND_ANGLE_RADIUS;
  const end = Math.atan2(b.y - a.y, b.x - a.x);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.setLineDash([1, 2]);
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(a.x + r, a.y);
  // Up the screen is a negative canvas angle: the arc turns counterclockwise to reach it.
  if (b.x !== a.x || b.y !== a.y) ctx.arc(a.x, a.y, r, 0, end, end < 0);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = color;
  ctx.font = font;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(formatAngle(angleOf(a, b)), a.x + r + 5 + fontSize / 3, a.y);
  ctx.restore();
}

/** Which side of its line a text sits on: above, on (with a gap in the line), or below. */
export type TextSide = 'above' | 'on' | 'below';

/**
 * Where a box text's line puts its baseline, down from the line's top (D5a): as a text field lays
 * it out, so the text painted here and the same text typed in the app's field over it line up.
 * CSS's line box: the font's ascent and descent centred in the line's height, the room over them
 * rounded down (Blink's CalculateLeadingSpace), from the font's own ascent and descent, which the
 * canvas gives as its font bounding box (whole pixels, as layout rounds them).
 */
export function fieldBaseline(
  ctx: CanvasRenderingContext2D,
  lineHeight: number,
  size: number,
): number {
  const metrics = ctx.measureText(' ');
  const ascent = Math.round(metrics.fontBoundingBoxAscent ?? size * 0.8);
  const descent = Math.round(metrics.fontBoundingBoxDescent ?? size * 0.2);
  return Math.floor((lineHeight - (ascent + descent)) / 2) + ascent;
}

/**
 * A text field's lines (D5a): one under the other, each at the field's left, or centred in its
 * width or at its right by its alignment (a Table's cells, a Signpost's label: D5c; an Arrow
 * marker's and an Arrow mark's text), a placeholder's at half its color (TradingView's "Add text"
 * and "+ Add text", its GIFs of November 2024); a line's turned with it round its pivot (typing
 * on lines). Every drawing's text is drawn here, on the field's baseline (§11 item 302).
 */
export function drawField(ctx: CanvasRenderingContext2D, field: TextField, opacity: number): void {
  ctx.save();
  if (field.angle !== 0) {
    const { pivot } = field;
    ctx.translate(pivot.x, pivot.y);
    ctx.rotate(field.angle);
    ctx.translate(-pivot.x, -pivot.y);
  }
  ctx.font = field.font;
  ctx.fillStyle = opacity === 1 ? field.color : withAlpha(field.color, opacity);
  ctx.textAlign = field.align;
  ctx.textBaseline = 'alphabetic';
  const baseline = fieldBaseline(ctx, field.lineHeight, field.size);
  const x =
    field.align === 'left'
      ? field.left
      : field.align === 'right'
        ? field.left + field.width
        : field.left + field.width / 2;
  field.lines.forEach((line, i) => {
    ctx.fillText(line, x, field.top + i * field.lineHeight + baseline);
  });
  ctx.restore();
}

/** A box's edges on whole device pixels, the nearest each. */
function deviceRect(ctx: CanvasRenderingContext2D, rect: Rect): Rect {
  const { a: sx, d: sy } = ctx.getTransform();
  return {
    left: Math.round(rect.left * sx) / sx,
    top: Math.round(rect.top * sy) / sy,
    right: Math.round(rect.right * sx) / sx,
    bottom: Math.round(rect.bottom * sy) / sy,
  };
}

/** A box filled in a color, its edges on whole device pixels (the Text's background, D5a). */
export function fillBox(ctx: CanvasRenderingContext2D, rect: Rect, color: string): void {
  const box = deviceRect(ctx, rect);
  ctx.save();
  ctx.fillStyle = withAlpha(color, 1);
  ctx.fillRect(box.left, box.top, box.right - box.left, box.bottom - box.top);
  ctx.restore();
}

/**
 * A frame `width` CSS px wide round the outside of a box, on whole device pixels and a device
 * pixel wide at least, so it's as sharp as the chart's lines (the Text's border, and its blue
 * outline while it's selected, D5a). The box it's round, grown by it.
 */
export function frameBox(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  width: number,
  color: string,
): Rect {
  const { a: sx, d: sy } = ctx.getTransform();
  const inner = deviceRect(ctx, rect);
  const wx = Math.max(1, Math.round(width * sx)) / sx;
  const wy = Math.max(1, Math.round(width * sy)) / sy;
  const outer = {
    left: inner.left - wx,
    top: inner.top - wy,
    right: inner.right + wx,
    bottom: inner.bottom + wy,
  };
  ctx.save();
  ctx.fillStyle = withAlpha(color, 1);
  ctx.beginPath();
  ctx.rect(outer.left, outer.top, outer.right - outer.left, outer.bottom - outer.top);
  ctx.rect(inner.left, inner.top, inner.right - inner.left, inner.bottom - inner.top);
  ctx.fill('evenodd');
  ctx.restore();
  return outer;
}

/** Where a block of text goes from a point: over it or under it, centred, or left or right of it. */
export type BlockSide = 'above' | 'below' | 'left' | 'right';

/**
 * Which side of an Arrow marker's tail its text goes, away from where it points (TradingView's,
 * as the capture has it, and its image of two markers, 2026): over the tail when it points
 * mostly down the screen, under it when mostly up, else left of it when it points right and
 * right of it when it points left; right of it with its points in one place.
 */
export function markerTextSide(tail: Pt, tip: Pt): BlockSide {
  const dx = tip.x - tail.x;
  const dy = tip.y - tail.y;
  if (dx === 0 && dy === 0) return 'right';
  // 0 straight down the screen, ±π straight up.
  const angle = Math.atan2(dx, dy);
  if (angle > -Math.PI / 4 && angle < Math.PI / 4) return 'above';
  if (angle > (3 * Math.PI) / 4 || angle < (-3 * Math.PI) / 4) return 'below';
  return angle < 0 ? 'right' : 'left';
}

/**
 * An Arrow marker's text box: this far over or under its tail, and this far beside it (the
 * capture's 8 and 10 px; `blockTextField`). With the box's padding, a 16 px text's foot sits
 * about 16.3 px over the tail by SF Pro's ascent and descent (not yet measured on the Mac; 15.3 by
 * Inter's) and 16 px beside it, where TradingView's image of two markers shows 17.8 and 16.6
 * (2026; D4c, provisional §11 item 261).
 */
export const MARKER_TEXT_GAP = { vertical: 8, horizontal: 10 } as const;

/**
 * An Arrow mark's text box: this far under an up mark's tip, over a down mark's (the capture's;
 * TradingView's image of an Arrow mark up's text, September 2025, within 1 px; D4c).
 */
export const MARK_TEXT_GAP = 20;

/**
 * A segment with the part between two points on it left out (the text's gap): what's left of
 * it, none to two pieces.
 */
export function cutSegment(segment: readonly [Pt, Pt], gap: readonly [Pt, Pt]): [Pt, Pt][] {
  const [a, b] = segment;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  if (length === 0) return [[a, b]];
  const t = (p: Pt) => ((p.x - a.x) * dx + (p.y - a.y) * dy) / length;
  const from = Math.min(t(gap[0]), t(gap[1]));
  const to = Math.max(t(gap[0]), t(gap[1]));
  const point = (s: number): Pt => ({ x: a.x + dx * s, y: a.y + dy * s });
  const pieces: [Pt, Pt][] = [];
  if (from > 0) pieces.push([a, point(Math.min(1, from))]);
  if (to < 1) pieces.push([point(Math.max(0, to)), b]);
  return pieces;
}

export interface TimeLabelLook {
  background: string;
  color: string;
  font: string;
  fontSize: number;
}

/**
 * A label on the time axis centred on `x`, kept on the axis, in the shape and size of the
 * crosshair's own (Lightweight Charts 5.2.1's TimeAxisViewRenderer).
 */
export function drawTimeLabel(
  ctx: CanvasRenderingContext2D,
  x: number,
  text: string,
  look: TimeLabelLook,
  axisWidth: number,
): void {
  const { fontSize } = look;
  const paddingTop = (3 * fontSize) / 12;
  const paddingX = (9 * fontSize) / 12;
  ctx.save();
  ctx.font = look.font;
  const width = Math.round(ctx.measureText(text).width) + 2 * paddingX;
  let left = Math.floor(x - width / 2) + 0.5;
  if (left < 0) left = 0.5;
  else if (left + width > axisWidth) left = Math.floor(axisWidth - width) + 0.5;
  const height = Math.ceil(TIME_LABEL.border + TIME_LABEL.tick + 2 * paddingTop + fontSize);
  ctx.fillStyle = look.background;
  ctx.beginPath();
  ctx.roundRect(left, 0, width, height, [0, 0, TIME_LABEL.radius, TIME_LABEL.radius]);
  ctx.fill();
  ctx.fillStyle = look.color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    text,
    left + paddingX,
    TIME_LABEL.border + TIME_LABEL.tick + paddingTop + fontSize / 2,
  );
  ctx.restore();
}

/** A filled area: its color at its opacity (a channel's background, a pitchfork's bands). */
export function fillArea(
  ctx: CanvasRenderingContext2D,
  points: readonly Pt[],
  color: string,
  opacity: number,
): void {
  const [first, ...rest] = points;
  if (!first || rest.length < 2) return;
  ctx.save();
  ctx.fillStyle = withAlpha(color, opacity);
  ctx.beginPath();
  ctx.moveTo(first.x, first.y);
  for (const point of rest) ctx.lineTo(point.x, point.y);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** A curve's pieces from where it starts, added to the canvas's path. */
export function trace(ctx: CanvasRenderingContext2D, { from, pieces, closed }: Curve): void {
  ctx.moveTo(from.x, from.y);
  for (const { to, by } of pieces) {
    if (by) ctx.bezierCurveTo(by[0].x, by[0].y, by[1].x, by[1].y, to.x, to.y);
    else ctx.lineTo(to.x, to.y);
  }
  if (closed) ctx.closePath();
}

/**
 * The parts of a curve that show on the pane (D7d), in one look: each part's dashes where they'd
 * be were the whole curve drawn, so they stay put on it as the chart is dragged.
 */
export function strokeCurve(
  ctx: CanvasRenderingContext2D,
  runs: readonly Run[],
  look: LineLook,
): void {
  ctx.save();
  ctx.strokeStyle = look.color;
  ctx.lineWidth = look.width;
  ctx.setLineDash(dashOf(look.lineStyle, look.width, look.dash));
  ctx.lineCap = look.lineStyle === 'solid' ? 'round' : 'butt';
  ctx.lineJoin = 'round';
  for (const run of runs) {
    ctx.lineDashOffset = run.before;
    ctx.beginPath();
    trace(ctx, run);
    ctx.stroke();
  }
  ctx.restore();
}

/** What's between two edges, filled as one, the inner one's inside left out (a ring's band, D7d). */
export function fillBand(
  ctx: CanvasRenderingContext2D,
  loops: readonly Curve[],
  color: string,
  opacity: number,
): void {
  ctx.save();
  ctx.fillStyle = withAlpha(color, opacity);
  ctx.beginPath();
  for (const loop of loops) trace(ctx, loop);
  ctx.fill('evenodd');
  ctx.restore();
}

/** A short text centred under a point, its top there (a regression trend's Pearson's R). */
export function drawLabel(
  ctx: CanvasRenderingContext2D,
  at: Pt,
  text: string,
  color: string,
  font: string,
): void {
  ctx.save();
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(text, at.x, at.y);
  ctx.restore();
}
