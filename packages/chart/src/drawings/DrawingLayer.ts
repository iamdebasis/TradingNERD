import { isFibTool, seriesUnder, TOOL_OPTIONS } from '@tradingnerd/core';
import type {
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  SeriesAttachedParameter,
  SeriesType,
  Time,
} from 'lightweight-charts';
import type { GapPainter } from '../PaneStack';
import { AXIS_LABEL, type DrawTarget, drawAxisLabel } from '../plugins/axisLabel';
import { ALERT_MARK_BELL, ALERT_MARK_HANDS, ALERT_MARK_RADIUS, levelMarkGap } from './alertMark';
import { drawCycle } from './cyclePaint';
import type {
  AxisPoint,
  DrawingEngine,
  Measured,
  PlacedAlertMark,
  PlacedShape,
} from './DrawingEngine';
import type { EmojiPictures } from './emojiPictures';
import { FIB_DASH } from './fibs';
import { drawForecasting } from './forecastingPaint';
import { along, type Pt, type Rect, type Size } from './geometry';
import type { GlyphParts } from './glyph';
import { drawIcon } from './glyphPaint';
import type { ImageParts } from './image';
import type { ImagePictures } from './imagePictures';
import { drawNoteBody, drawNoteDot, drawSignpost, noteShift } from './notePaint';
import type { NoteBody, NoteParts } from './notes';
import {
  cutSegment,
  drawArrowHead,
  drawField,
  drawHandle,
  drawLabel,
  drawLabelBox,
  drawMark,
  drawRangeLabel,
  drawRing,
  drawStatsBox,
  drawTimeLabel,
  drawTrendAngle,
  fillArea,
  fillBand,
  fillBox,
  fontOf,
  frameBox,
  MARK_TEXT_GAP,
  MARKER_TEXT_GAP,
  markerTextSide,
  snapToDevice,
  strokeCurve,
  strokeDots,
  strokeLevel,
  strokePath,
  strokeSegments,
  type TextSide,
  textOn,
  withAlpha,
} from './paint';
import type { PaintStep } from './parts';
import { drawPosition, drawPositionLabels } from './positionPaint';
import {
  MEASURE_LOOK,
  MEASURE_PLACE,
  MEASURE_STATS,
  measureParts,
  type RangeLabelLayout,
  rangeLabelLayout,
  rangeRows,
} from './ranges';
import { statsRows } from './stats';
import type { TableLayout } from './table';
import { drawTable } from './tablePaint';
import {
  blockTextField,
  borderWidth,
  lineTextField,
  type Measure,
  PLACEHOLDER_ALPHA,
  type TextField,
} from './textBox';
import { drawVolume } from './volumePaint';

/** What a pane's drawing layer needs of the chart around it. */
export interface DrawingLayerHost {
  engine: DrawingEngine;
  /** The chart's background: a handle's fill. */
  background: string;
  fontFamily: string;
  /** The axes' font size, px. */
  fontSize: number;
  /** A price as pane `pane`'s scale writes it. */
  formatPrice(pane: number, price: number): string;
  /** A time (UTC seconds) as the crosshair writes it on the time axis. */
  formatTime(time: number): string;
  /** A pip on pane `pane`: the symbol's tick on the price pane. */
  tickSize(pane: number): number;
  /** Pane y of each tick label on pane `pane`'s price axis, so labels hide those they cover. */
  tickYs(pane: number): readonly number[];
  /** The price axis' background. */
  axisBackground: string;
  /** The emojis' pictures (D5d1); without them an emoji isn't drawn (a test's host). */
  pictures?: EmojiPictures;
  /** The Image's pictures (D5d2); without them an Image isn't drawn (a test's host). */
  images?: ImagePictures;
  /** The candles' place in the paint order: 0 until they're moved (docs/SPEC.md §4.47). */
  barsPlace(): number;
  /** The rings of the candles or the indicator selected (§4.52). */
  rings?: {
    /** Where they go on pane `pane`. */
    at(pane: number): readonly Pt[];
    /** Whether the pointer is on what's selected, so that it's painted over the pane's stack. */
    pointed(): boolean;
  };
}

/**
 * A selected drawing's marks on the axes: its labels in TradingView's blue with white text, the
 * span between them the same blue at 25%, whatever the drawing's own color (12 of its images,
 * 2025 and 2026: P3 56, 97, 246, which is #2962FF, the band 201 to 205, 216, 252 over white).
 * A drawing's own price and time labels stay in its color, selected or not (its trend line's
 * images, 18 September 2025; D4c).
 */
const SELECTION_BLUE = '#2962FF';
const AXIS_BAND = 0.25;
/** A selected position's mark beside each of its price labels, CSS px wide (D9a). */
const AXIS_MARK = 3;
/**
 * A line's middle point (its Middle point option): a ring in the line's color round the chart's
 * background, 11.5 px across with a 1.5 px ring, shown while the line is selected (TradingView's
 * images of a trend line, 18 September 2025: on it selected, not on it unselected, its other
 * settings kept; D4c, provisional §11).
 */
const MIDDLE_POINT = { radius: 5, ring: 1.5 } as const;

/**
 * The lowest and highest of a drawing's marks on an axis, across (x) or down (y), or null with
 * fewer than two: worked out only for a drawing selected, with no array made for it, as a
 * stroke has a thousand marks and the axes paint at every frame (D4b).
 */
function spanOf(axis: readonly AxisPoint[], along: 'x' | 'y'): [number, number] | null {
  let low = Number.POSITIVE_INFINITY;
  let high = Number.NEGATIVE_INFINITY;
  let count = 0;
  for (const point of axis) {
    const value = point[along];
    if (value === null) continue;
    count++;
    if (value < low) low = value;
    if (value > high) high = value;
  }
  return count >= 2 ? [low, high] : null;
}
/**
 * The box Ctrl/⌘ + drag draws to select: a thin border in the drawings' blue over a light fill of
 * it (ours: TradingView's box isn't measured yet, provisional §11).
 */
const BOX_COLOR = '#2962FF';
const BOX_FILL = 0.1;

/**
 * From this many drawings standing still at one place of the stack while others are moved or
 * placed, they're painted once into a bitmap and copied each frame: a hundred channels' and
 * pitchforks' bands take too long to paint again at every move (measured in the cloud's software
 * canvas, 2026-11-26: 110 to 126 ms a frame).
 */
const STILL_LAYERS_FROM = 12;

/**
 * A line of another pane crossing this one (a crossline, a vertical line extended): under this
 * pane's own lines, as its drawings start, unless it's over the candles, wherever they stand
 * (ours: no source shows it; provisional, docs/SPEC.md §11).
 */
const across = (z: number, bars: number, places: readonly number[]) =>
  z > bars ? places.length : 0;

interface StillLayer {
  canvas: HTMLCanvasElement;
  /** What it was painted from: each drawing, its state and its points, and the bitmap's size. */
  key: string;
}

/**
 * One pane's user drawings (docs/SPEC.md §6.24, §6.26), attached to the series whose scale the
 * pane has: the candles on the price pane, an indicator's first plot on its own pane. The drawings
 * themselves are painted between the pane's series, each at its place in the paint order (the
 * PaneStack's clear series call `drawGap`); its own view, over them all and the crosshair, paints
 * the alert marks, every handle and the selecting box; the axis views paint under the crosshair's
 * own labels.
 */
export class DrawingLayer implements ISeriesPrimitive<Time>, GapPainter {
  private readonly host: DrawingLayerHost;
  private readonly pane: readonly IPrimitivePaneView[];
  private readonly priceAxis: readonly IPrimitivePaneView[];
  private readonly timeAxis: readonly IPrimitivePaneView[];
  private series: ISeriesApi<SeriesType> | null = null;
  private redraw: (() => void) | null = null;
  /** The places of the pane's candles and indicators, the lowest first. */
  private places: readonly number[] = [];
  /** The still drawings of each gap, while others move. */
  private readonly still = new Map<number, StillLayer>();
  /** A number for each shape the engine works out, so a still layer knows when one changed. */
  private readonly serials = new WeakMap<object, number>();
  private serial = 0;

  constructor(host: DrawingLayerHost) {
    this.host = host;
    this.pane = [{ zOrder: () => 'top', renderer: () => ({ draw: (t) => this.drawTop(t) }) }];
    this.priceAxis = [
      { zOrder: () => 'normal', renderer: () => ({ draw: (t) => this.drawPriceAxis(t) }) },
    ];
    this.timeAxis = [
      { zOrder: () => 'normal', renderer: () => ({ draw: (t) => this.drawTimeAxis(t) }) },
    ];
  }

  attached({ series, requestUpdate }: SeriesAttachedParameter<Time>): void {
    this.series = series;
    this.redraw = requestUpdate;
  }

  detached(): void {
    this.series = null;
    this.redraw = null;
  }

  isAttached(): boolean {
    return this.series !== null;
  }

  requestUpdate(): void {
    this.redraw?.();
  }

  /** The pane it's on now (panes move as indicators come and go). */
  paneIndex(): number | null {
    try {
      return this.series?.getPane().paneIndex() ?? null;
    } catch {
      return null;
    }
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return this.pane;
  }

  priceAxisPaneViews(): readonly IPrimitivePaneView[] {
    return this.priceAxis;
  }

  timeAxisPaneViews(): readonly IPrimitivePaneView[] {
    return this.timeAxis;
  }

  setPlaces(places: readonly number[]): void {
    const same =
      places.length === this.places.length && places.every((z, i) => z === this.places[i]);
    if (same) return;
    this.places = places.slice();
    this.still.clear();
    this.requestUpdate();
  }

  takesPointer(): boolean {
    return this.host.engine.takesPointer();
  }

  /**
   * The drawings over `gap` of the pane's candles and indicators and under the next, over the
   * grid, but those lifted (drawLifted).
   */
  drawGap(target: DrawTarget, gap: number): void {
    const pane = this.paneIndex();
    if (pane === null) return;
    const { engine } = this.host;
    const bars = this.host.barsPlace();
    const resting = engine.shapes(pane).filter(({ drawing: { id, z }, own }) => {
      if (engine.isHovered(id) || engine.isSelected(id)) return false;
      return (own ? seriesUnder(z, this.places) : across(z, bars, this.places)) === gap;
    });
    if (engine.activeIds() === null || resting.length < STILL_LAYERS_FROM) {
      this.still.delete(gap);
      this.drawShapes(target, resting);
      return;
    }
    // Some moving over many: the still ones copied from their bitmap. Those moving are among the
    // lifted, painted afresh.
    target.useBitmapCoordinateSpace(
      ({ context: ctx, bitmapSize, horizontalPixelRatio: h, verticalPixelRatio: v }) => {
        const still = this.stillLayer(gap, resting, bitmapSize, h, v);
        if (still) ctx.drawImage(still, 0, 0);
      },
    );
  }

  /**
   * The drawings selected and, over them, the one under the pointer, wherever they stand in the
   * paint order, as TradingView lifts them (its GIF of November 2024, measured frame by frame: the
   * thing under the pointer over all, then the selected one, then the rest in their order; a
   * candle under the pointer covers even a selected drawing: §4.46). Under them, the rings of the
   * candles or the indicator selected, which the stack has lifted to just below: whatever else the
   * pointer is on covers them with it (its GIF of dragging the candles' row, 43000474299: §4.52).
   */
  drawLifted(target: DrawTarget): void {
    const pane = this.paneIndex();
    if (pane === null) return;
    const { engine } = this.host;
    const lifted = engine.shapes(pane).filter(({ drawing: { id } }) => {
      return engine.isSelected(id) || engine.isHovered(id);
    });
    if (!this.host.rings?.pointed()) this.drawRings(target, pane);
    const rank = ({ drawing }: PlacedShape) => (engine.isHovered(drawing.id) ? 1 : 0);
    this.drawShapes(
      target,
      lifted.sort((a, b) => rank(a) - rank(b)),
    );
  }

  private drawRings(target: DrawTarget, pane: number): void {
    const rings = this.host.rings?.at(pane) ?? [];
    if (rings.length === 0) return;
    target.useMediaCoordinateSpace(({ context: ctx }) => {
      for (const ring of rings) drawRing(ctx, ring, this.host.background);
    });
  }

  private drawShapes(target: DrawTarget, shapes: readonly PlacedShape[]): void {
    if (shapes.length === 0) return;
    target.useMediaCoordinateSpace(({ context: ctx }) => {
      for (const shape of shapes) this.drawShape(ctx, shape);
    });
  }

  /**
   * Over the pane's series and the crosshair: the rings of the candles or the indicator selected
   * while the pointer is on it, painted over everything else itself (§4.52), the box Ctrl/⌘ + drag
   * is drawing or Zoom in's area, Measure's measurement (D6a), and what each drawing has over it
   * (`drawOverlay`).
   */
  private drawTop(target: DrawTarget): void {
    const pane = this.paneIndex();
    if (pane === null) return;
    const { engine } = this.host;
    const shapes = engine.shapes(pane);
    // Zoom in's area looks as the selecting box does (ours, §11); never both at once.
    const box = engine.selectionBox(pane) ?? engine.zoomBox(pane);
    const measured = engine.measured(pane);
    if (!measured) this.labels.delete('measure');
    if (this.host.rings?.pointed()) this.drawRings(target, pane);
    if (shapes.length === 0 && !box && !measured) return;
    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      this.drawOverlay(ctx, pane, shapes, box, measured, mediaSize);
    });
  }

  /**
   * Over every drawing: a Pin's text box while it shows (D5b), the alert marks (D6b), the
   * handles, the selecting box or Zoom in's area, then a measurement (D6a).
   */
  private drawOverlay(
    ctx: CanvasRenderingContext2D,
    pane: number,
    shapes: readonly PlacedShape[],
    box: Rect | null,
    measured: Measured | null,
    size: Size,
  ): void {
    const { engine } = this.host;
    for (const shape of shapes) {
      const tip = engine.pinTip(shape);
      if (tip) this.drawPinTip(ctx, tip);
    }
    for (const mark of engine.alertMarksOn(pane, shapes)) drawAlertMark(ctx, mark);
    this.drawHandles(ctx, shapes);
    if (box) this.drawBox(ctx, box);
    if (measured) this.drawMeasure(ctx, measured, size);
  }

  /** The box Ctrl/⌘ + drag selects with, or Zoom in's area (D6a). */
  private drawBox(ctx: CanvasRenderingContext2D, box: Rect): void {
    const width = box.right - box.left;
    const height = box.bottom - box.top;
    ctx.save();
    ctx.fillStyle = withAlpha(BOX_COLOR, BOX_FILL);
    ctx.fillRect(box.left, box.top, width, height);
    ctx.strokeStyle = BOX_COLOR;
    ctx.lineWidth = 1;
    ctx.strokeRect(
      Math.round(box.left) + 0.5,
      Math.round(box.top) + 0.5,
      Math.round(width),
      Math.round(height),
    );
    ctx.restore();
  }

  /**
   * A measurement (D6a; ranges.ts has its look): its box, its lines across and down its middle on
   * whole device pixels with their arrows, then its label of every stat, placed as TradingView's
   * Measure places it.
   */
  private drawMeasure(ctx: CanvasRenderingContext2D, measured: Measured, size: Size): void {
    const { a, b, from, to } = measured;
    const parts = measureParts(a, b, to.price < from.price);
    const alpha = Math.round(MEASURE_LOOK.fill * 255)
      .toString(16)
      .padStart(2, '0');
    fillBox(ctx, parts.box, `${parts.color}${alpha}`);
    const { a: sx, d: sy } = ctx.getTransform();
    const sharp = ([p, q]: [Pt, Pt]): [Pt, Pt] =>
      p.y === q.y
        ? [
            { x: p.x, y: snapToDevice(p.y, sy, 1) },
            { x: q.x, y: snapToDevice(q.y, sy, 1) },
          ]
        : [
            { x: snapToDevice(p.x, sx, 1), y: p.y },
            { x: snapToDevice(q.x, sx, 1), y: q.y },
          ];
    const line = { color: parts.line, width: 1, lineStyle: 'solid' as const };
    strokeSegments(ctx, parts.lines.map(sharp), line);
    for (const arrow of parts.arrows) {
      const [tip, away] = sharp(arrow);
      drawArrowHead(ctx, tip, away, parts.line, 1);
    }
    const pane = this.paneIndex() ?? 0;
    const rows = rangeRows({
      measures: 'both',
      from,
      to,
      bars: measured.bars,
      stats: MEASURE_STATS,
      formatPrice: (value) => this.host.formatPrice(pane, value),
      tickSize: this.host.tickSize(pane),
      volume: measured.volume,
    });
    const { fontSize } = MEASURE_LOOK;
    const font = fontOf(fontSize, this.host.fontFamily);
    ctx.save();
    ctx.font = font;
    const measure = (text: string) => ctx.measureText(text).width;
    const layout = rangeLabelLayout(rows, parts.box, a, b, fontSize, measure, size, MEASURE_PLACE);
    ctx.restore();
    if (!layout) return;
    this.labels.set('measure', layout);
    const look = { font, color: MEASURE_LOOK.text, background: parts.color, shadow: false };
    drawRangeLabel(ctx, layout, look);
  }

  /** Handles over every line: a selected drawing's, a hovered one's. */
  private drawHandles(ctx: CanvasRenderingContext2D, shapes: readonly PlacedShape[]): void {
    const { engine } = this.host;
    const hovered = engine.hoveredHandle();
    for (const shape of shapes) {
      if (!engine.showsHandles(shape.drawing)) continue;
      const selected = engine.isSelected(shape.drawing.id);
      // An Anchored VWAP's rings along its lines, and a profile's along its developing ones, under
      // its own handles, while it's selected (TradingView's images: docs/SPEC.md §4.60; D9c).
      if (selected && shape.volume && shape.volume.tool !== 'waiting') {
        for (const ring of shape.volume.rings) drawRing(ctx, ring, this.host.background);
      }
      for (const handle of engine.handlesOf(shape)) {
        drawHandle(ctx, handle, {
          square: handle.square,
          fill: this.host.background,
          selected,
          hovered: hovered?.id === shape.drawing.id && hovered.point === handle.point,
        });
      }
    }
  }

  /**
   * The ranges' and Measure's labels as last painted, by drawing id ('measure' for Measure's),
   * for the browser tests: their rows and boxes on the pane (D6a).
   */
  readonly labels = new Map<string, RangeLabelLayout>();

  /** The still drawings of a gap, painted once while they stay so. */
  private stillLayer(
    gap: number,
    shapes: readonly PlacedShape[],
    size: { width: number; height: number },
    h: number,
    v: number,
  ): HTMLCanvasElement | null {
    const { engine } = this.host;
    // Each shape as the engine worked it out: a new one whenever its drawing, the view or the
    // bars change (DrawingEngine.shapes), so its number stands for everything about it, however
    // many points it has (a stroke's thousand, D4b); and the emojis' and Images' pictures come in
    // since, which one drawn before its picture lacks (D5d1, D5d2).
    const key = [
      size.width,
      size.height,
      h,
      v,
      this.host.pictures?.version ?? 0,
      this.host.images?.version ?? 0,
      ...shapes.map((shape) => {
        const level = engine.hoveredLevel(shape.drawing.id) ?? '';
        return `${this.serialOf(shape)}.${level}`;
      }),
    ].join('|');
    const kept = this.still.get(gap);
    if (kept?.key === key) return kept.canvas;
    const canvas = kept?.canvas ?? document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.setTransform(h, 0, 0, v, 0, 0);
    for (const shape of shapes) this.drawShape(ctx, shape);
    this.still.set(gap, { canvas, key });
    return canvas;
  }

  private serialOf(drawing: object): number {
    let serial = this.serials.get(drawing);
    if (serial === undefined) {
      serial = ++this.serial;
      this.serials.set(drawing, serial);
    }
    return serial;
  }

  /** A drawing, whole. */
  private drawShape(ctx: CanvasRenderingContext2D, shape: PlacedShape): void {
    if (shape.note) {
      this.drawNote(ctx, shape, shape.note);
      return;
    }
    if (shape.table) {
      this.drawTableShape(ctx, shape, shape.table);
      return;
    }
    if (shape.signpost) {
      const typed = this.host.engine.typingId() === shape.drawing.id;
      const { background, pictures } = this.host;
      drawSignpost(ctx, shape.signpost, typed, background, pictures ?? null);
      return;
    }
    if (shape.glyph) {
      this.drawGlyph(ctx, shape, shape.glyph);
      return;
    }
    if (shape.image) {
      this.drawImageShape(ctx, shape, shape.image);
      return;
    }
    if (shape.cycle) {
      drawCycle(ctx, shape.cycle);
      return;
    }
    if (shape.position) {
      drawPosition(ctx, shape.position);
      if (this.host.engine.showsStats(shape.drawing)) drawPositionLabels(ctx, shape.position);
      return;
    }
    if (shape.forecasting) {
      drawForecasting(ctx, shape.forecasting, this.host.background);
      return;
    }
    if (shape.volume) {
      drawVolume(ctx, shape.volume, this.host.fontFamily);
      return;
    }
    if (shape.steps) {
      this.drawSteps(ctx, shape.steps, this.host.engine.showsHandles(shape.drawing));
      return;
    }
    if (isFibTool(shape.drawing.tool)) {
      this.drawFib(ctx, shape);
      return;
    }
    const { drawing, segment } = shape;
    const { style } = drawing;
    const options = TOOL_OPTIONS[drawing.tool];
    const { engine } = this.host;
    // A rectangle's, circle's, ellipse's or line's text laid out by the engine, or the "+ Add
    // text" of one selected alone with none, while the pointer is on it; a Text's box and lines
    // (D5a, typing on lines).
    const field = shape.field ?? engine.addTextShown(shape);
    if (drawing.tool === 'text') {
      if (field) this.drawTextBox(ctx, shape, field);
      return;
    }
    // A channel's or pitchfork's bands under its lines, its levels under its main lines; a
    // shape's background under its outline (D4a).
    for (const fill of shape.fills) fillArea(ctx, fill.points, fill.color, fill.opacity);
    // An Arrow marker's body, an Arrow mark: filled in the drawing's color, with its edge (D4c).
    for (const body of shape.bodies) {
      fillArea(ctx, body.points, style.color, 1);
      if (body.edge > 0) {
        const edge = { color: style.color, width: body.edge, lineStyle: 'solid' as const };
        strokePath(ctx, body.points, true, edge);
      }
    }
    // A measurer's text is the engine's to lay out, in its box's middle (D6a).
    const own = !field && options.text && !shape.range ? this.ownTextField(ctx, shape) : null;
    // Text sitting on a line leaves room in it: a rectangle's middle line (the capture's clip),
    // else the drawing's own line (a line's, round its text or its placeholder).
    const gap = field?.gap ?? own?.gap ?? null;
    const looks =
      gap && options.middleLine
        ? shape.looks.flatMap((look) =>
            cutSegment([look.a, look.b], gap).map(([a, b]) => ({ ...look, a, b })),
          )
        : shape.looks;
    for (const look of looks) strokeSegments(ctx, [[look.a, look.b]], look);
    const lines =
      gap && !options.middleLine
        ? shape.lines.flatMap((line) => cutSegment(line, gap))
        : shape.lines;
    strokeSegments(ctx, lines, style);
    // A path is one stroke, so a highlighter's see-through color is no darker where it crosses
    // itself (D4b).
    for (const path of shape.paths) strokePath(ctx, path.points, path.closed, style, path.square);
    for (const [tip, from] of shape.arrows) {
      drawArrowHead(ctx, tip, from, style.color, style.width);
    }
    if (drawing.tool === 'trend-angle' && segment) {
      const { size, bold, italic } = style.text;
      const font = fontOf(size, this.host.fontFamily, bold, italic);
      drawTrendAngle(ctx, segment[0], segment[1], style.color, font, size);
    }
    if (
      options.middlePoint &&
      style.showMiddlePoint &&
      segment &&
      this.host.engine.isSelected(drawing.id)
    ) {
      const middle = along(segment[0], segment[1], 0.5);
      ctx.save();
      ctx.setLineDash([]);
      ctx.fillStyle = this.host.background;
      ctx.strokeStyle = style.color;
      ctx.lineWidth = MIDDLE_POINT.ring;
      ctx.beginPath();
      ctx.arc(middle.x, middle.y, MIDDLE_POINT.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    if (own) drawField(ctx, own, 1);
    // While it's typed in, the app's field over the chart shows its text.
    if (field && engine.typingId() !== drawing.id) {
      drawField(ctx, field, field.placeholder ? PLACEHOLDER_ALPHA : 1);
    }
    if (shape.label) {
      const { at, text: value, color, size } = shape.label;
      drawLabel(ctx, at, value, color, fontOf(size, this.host.fontFamily));
    }
    if (options.stats && segment) this.drawStats(ctx, shape, segment);
    if (shape.range) this.drawRangeLabel(ctx, shape, shape.range);
  }

  /**
   * A fan's or a Pitchfan's bands, lines and labels in TradingView's own order (D7c), the round Fib
   * tools' curves and the bands between them (D7d), a chart pattern's dotted lines, zigzag and
   * labels (D8a), and an Elliott wave's line and labels, its start's only while its `handles` show
   * (D8b).
   */
  private drawSteps(
    ctx: CanvasRenderingContext2D,
    steps: readonly PaintStep[],
    handles: boolean,
  ): void {
    for (const step of steps) {
      if ('fill' in step) fillArea(ctx, step.fill.points, step.fill.color, step.fill.opacity);
      else if ('text' in step) drawField(ctx, step.text, 1);
      else if ('band' in step) fillBand(ctx, step.band.loops, step.band.color, step.band.opacity);
      else if ('curve' in step) {
        strokeCurve(ctx, step.curve.runs, { ...step.curve, dash: FIB_DASH });
      } else if ('dots' in step) strokeDots(ctx, step.dots);
      else if ('path' in step) {
        strokePath(ctx, step.path.points, step.path.closed, { ...step.path, lineStyle: 'solid' });
      } else if ('label' in step) drawLabelBox(ctx, step.label);
      else if ('mark' in step) {
        if (handles || !step.mark.start) drawMark(ctx, step.mark);
      } else strokeSegments(ctx, [[step.line.a, step.line.b]], { ...step.line, dash: FIB_DASH });
    }
  }

  /**
   * A Fib tool (D7a, D7c's time tools too): its bands, its levels' lines, left out round what's
   * written on them and round an alert's clock mark (D7b), its trend line over them, then each
   * level's label and text (TradingView's images: the trend line crosses over the levels, a label
   * over the trend line).
   * The level typed in leaves its text to the app's field, its label staying; "+ Add text" is in
   * the level's full color, as its GIF of typing on a level shows it, not half see-through as a
   * line's.
   */
  private drawFib(ctx: CanvasRenderingContext2D, shape: PlacedShape): void {
    const { drawing } = shape;
    const { engine } = this.host;
    for (const fill of shape.fills) fillArea(ctx, fill.points, fill.color, fill.opacity);
    const written = new Map(
      (shape.levels ?? []).map((level) => [level.index, engine.levelTexts(shape, level)]),
    );
    for (const look of shape.looks) {
      const texts = look.level === undefined ? [] : (written.get(look.level)?.gaps ?? []);
      const mark = look.level === undefined ? null : engine.levelMark(shape, look.level);
      const gaps = mark ? [...texts, levelMarkGap(mark)] : texts;
      strokeLevel(ctx, [look.a, look.b], { ...look, dash: FIB_DASH }, gaps);
    }
    strokeSegments(ctx, shape.lines, { ...drawing.style, dash: FIB_DASH });
    const typed = engine.typingLevel(drawing.id);
    for (const [index, { label, text }] of written) {
      if (label) drawField(ctx, label, 1);
      if (text && index !== typed) drawField(ctx, text, 1);
    }
  }

  /**
   * A measurer's label (D6a): always shown, as TradingView's is (its images of August 2026 show
   * each with its label, selected or not), its rows the stats it measures.
   */
  private drawRangeLabel(
    ctx: CanvasRenderingContext2D,
    shape: PlacedShape,
    range: NonNullable<PlacedShape['range']>,
  ): void {
    const { drawing } = shape;
    const [from, to] = drawing.points;
    const [a, b] = shape.points;
    if (!from || !to || !a || !b) return;
    const { engine } = this.host;
    const { measures } = range;
    const rows = rangeRows({
      measures,
      from,
      to,
      bars: engine.logicalOf(to.time) - engine.logicalOf(from.time),
      stats: drawing.style.stats,
      formatPrice: (value) => this.host.formatPrice(shape.pane, value),
      tickSize: this.host.tickSize(shape.pane),
      volume: measures === 'price' ? null : engine.volumeBetween(from.time, to.time),
    });
    const { label } = drawing.style;
    const font = fontOf(label.size, this.host.fontFamily, label.bold, label.italic);
    ctx.save();
    ctx.font = font;
    const measure = (text: string) => ctx.measureText(text).width;
    const layout = rangeLabelLayout(rows, range.box, a, b, label.size, measure, shape.size);
    ctx.restore();
    if (!layout) return;
    this.labels.set(drawing.id, layout);
    const background = label.filled ? label.background : null;
    drawRangeLabel(ctx, layout, { font, color: label.color, background, shadow: true });
  }

  /**
   * An emoji's picture, or an icon's outline in its color, its picture's size in its box, turned
   * round its centre (D5d1).
   */
  private drawGlyph(ctx: CanvasRenderingContext2D, shape: PlacedShape, parts: GlyphParts): void {
    const { drawing } = shape;
    const { glyph } = drawing;
    if (!glyph) return;
    if (drawing.tool === 'emoji') {
      this.host.pictures?.draw(ctx, glyph.emoji, parts.centre, parts.picture, parts.turn);
      return;
    }
    drawIcon(ctx, glyph.icon, parts, drawing.style.color);
  }

  /** An Image's picture filling its box, its Transparency taken away (D5d2). */
  private drawImageShape(
    ctx: CanvasRenderingContext2D,
    shape: PlacedShape,
    parts: ImageParts,
  ): void {
    const { drawing } = shape;
    if (!drawing.image) return;
    const opacity = 1 - drawing.style.transparency / 100;
    this.host.images?.draw(ctx, drawing.image.file, parts.box, opacity);
  }

  /**
   * A note (D5b): its line and its dot, its solid parts, its price and its text (but while it's
   * typed in, which the app's field shows), moved so its box lies on whole device pixels
   * (`noteShift`), then a Price label's dot. The whole of it at its place in the paint order, as
   * every drawing (its box behind the candles too, as a Text's and a Price label's are in
   * TradingView's images; no image shows a Note's box crossed by one: provisional, §11).
   */
  private drawNote(ctx: CanvasRenderingContext2D, shape: PlacedShape, note: NoteParts): void {
    const { drawing, field } = shape;
    const { leader } = note;
    if (leader) {
      // A Price note's text on its line leaves room in it, as a line's does.
      const line: [Pt, Pt] = [leader.from, leader.to];
      const gap = field?.gap ?? null;
      const look = { color: leader.color, width: 1, lineStyle: 'solid' as const };
      strokeSegments(ctx, gap ? cutSegment(line, gap) : [line], look);
      drawNoteDot(ctx, leader.dot, this.host.background);
    }
    const typed = this.host.engine.typingId() === drawing.id;
    const text = field && !typed ? field : null;
    const shift = noteShift(ctx, note.bodies);
    ctx.save();
    ctx.translate(shift.x, shift.y);
    for (const body of note.bodies) drawNoteBody(ctx, body);
    if (note.price) drawField(ctx, note.price, 1);
    // A Note's, a Callout's and a Comment's text in its box, moved with it.
    if (text?.box) drawField(ctx, text, text.placeholder ? PLACEHOLDER_ALPHA : 1);
    ctx.restore();
    // A Price note's along its line.
    if (text && !text.box) drawField(ctx, text, text.placeholder ? PLACEHOLDER_ALPHA : 1);
    if (note.dot) drawNoteDot(ctx, note.dot, this.host.background);
  }

  /**
   * A Table (D5c): its background (when it's on) and its lines in its Border's color, its cells'
   * text (but the cell typed in, which the app's field shows), the picked cell's blue edge, and
   * the band of a border under the pointer or dragged; only the cells on its pane are written.
   */
  private drawTableShape(ctx: CanvasRenderingContext2D, shape: PlacedShape, layout: TableLayout) {
    const { drawing, size } = shape;
    const { style } = drawing;
    const { engine } = this.host;
    const picked = engine.pickedCell(drawing.id);
    drawTable(
      ctx,
      layout,
      { fill: style.fill.on ? style.fill.color : null, border: style.color },
      {
        typed: engine.typingId() === drawing.id ? picked : null,
        picked,
        edge: engine.tableEdge(drawing.id),
      },
      { left: 0, top: 0, right: size.width, bottom: size.height },
    );
  }

  /** A Pin's text box (D5b): its shadow, background and border, its text, on whole device pixels. */
  private drawPinTip(ctx: CanvasRenderingContext2D, tip: { body: NoteBody; field: TextField }) {
    const shift = noteShift(ctx, [tip.body]);
    ctx.save();
    ctx.translate(shift.x, shift.y);
    drawNoteBody(ctx, tip.body);
    drawField(ctx, tip.field, tip.field.placeholder ? PLACEHOLDER_ALPHA : 1);
    ctx.restore();
  }

  /**
   * The Text (D5a): its background, its border round its box's outside, its lines (but while
   * they're typed in, which the app's field shows), and while it's selected a frame round it all
   * in the selection's blue, as wide as the border, right outside it (TradingView's image of a
   * selected Text, 2025: both 1.6 px at its size 20; provisional §11).
   */
  private drawTextBox(ctx: CanvasRenderingContext2D, shape: PlacedShape, field: TextField): void {
    const { drawing } = shape;
    const { engine } = this.host;
    const { text } = drawing.style;
    const { box } = field;
    if (!box) return;
    if (text.background.on) fillBox(ctx, box, text.background.color);
    const width = borderWidth(text.size);
    const outer = text.border.on ? frameBox(ctx, box, width, text.border.color) : box;
    if (engine.typingId() !== drawing.id) {
      drawField(ctx, field, field.placeholder ? PLACEHOLDER_ALPHA : 1);
    }
    if (engine.isSelected(drawing.id)) frameBox(ctx, outer, width, SELECTION_BLUE);
  }

  /**
   * A channel's, an Arrow marker's or an Arrow mark's text field (the capture's layouts;
   * provisional, §11), only drawn, as TradingView types on none of them; drawn as every
   * drawing's text is, its lines on a text field's baseline (§11 item 302). A shape's, a line's
   * and a Text's are the engine's to lay out, as fields the app's typing lines up with (D5a,
   * typing on lines).
   */
  private ownTextField(ctx: CanvasRenderingContext2D, shape: PlacedShape): TextField | null {
    const { drawing, frame } = shape;
    const { text } = drawing.style;
    if (!text.value || !shape.own) return null;
    const family = this.host.fontFamily;
    // Its lines' widths as this canvas draws them.
    const measure: Measure = (line, font) => {
      ctx.save();
      ctx.font = font;
      const { width } = ctx.measureText(line);
      ctx.restore();
      return width;
    };
    const [point] = shape.points;
    const place = TOOL_OPTIONS[drawing.tool].textPlace;
    // An Arrow marker's at its tail, away from where it points; an Arrow mark's under it when it
    // points up, over it when down (D4c).
    if (place === 'marker') {
      const [tail, tip] = shape.points;
      if (!tail || !tip) return null;
      const side = markerTextSide(tail, tip);
      const gap =
        side === 'above' || side === 'below'
          ? MARKER_TEXT_GAP.vertical
          : MARKER_TEXT_GAP.horizontal;
      return blockTextField(tail, side, gap, text, family, measure);
    }
    if (place === 'mark') {
      if (!point) return null;
      const side = drawing.tool === 'arrow-mark-up' ? 'below' : 'above';
      return blockTextField(point, side, MARK_TEXT_GAP, text, family, measure);
    }
    if (frame) {
      // A channel's text (TradingView's blog, 21 August 2023: Top, Inside or Bottom; left,
      // centre or right): over its upper line, between its lines, or under its lower one. Its
      // lines stay whole (provisional, §11). A rectangle's, circle's and ellipse's text is the
      // engine's to lay out, as a field the app's typing lines up with (D5a).
      const { upper, lower } = frame;
      const inside: [Pt, Pt] = [along(upper[0], lower[0], 0.5), along(upper[1], lower[1], 0.5)];
      const [line, side]: [[Pt, Pt], TextSide] =
        text.alignV === 'top'
          ? [upper, 'above']
          : text.alignV === 'middle'
            ? [inside, 'on']
            : [lower, 'below'];
      const field = lineTextField(line[0], line[1], text, text.alignH, side, family, measure);
      return field ? { ...field, gap: null } : null;
    }
    return null;
  }

  /** The stats box: always when the drawing asks, else while it's selected or hovered. */
  private drawStats(ctx: CanvasRenderingContext2D, shape: PlacedShape, segment: [Pt, Pt]): void {
    const { engine } = this.host;
    const { drawing } = shape;
    const { style } = drawing;
    const shown =
      style.alwaysShowStats || engine.isSelected(drawing.id) || engine.isHovered(drawing.id);
    const [from, to] = drawing.points;
    if (!shown || !from || !to) return;
    const [a, b] = segment;
    const rows = statsRows({
      from,
      to,
      a,
      b,
      bars: engine.logicalOf(to.time) - engine.logicalOf(from.time),
      stats: style.stats,
      formatPrice: (value) => this.host.formatPrice(shape.pane, value),
      tickSize: this.host.tickSize(shape.pane),
    });
    if (rows.length === 0) return;
    const at =
      style.statsPosition === 'left' ? a : style.statsPosition === 'right' ? b : along(a, b, 0.5);
    // Off the line: above where it runs down to the right (or up to the left), else below.
    const above = (b.x - a.x) * (b.y - a.y) > 0;
    drawStatsBox(ctx, at, rows, above, this.host.fontFamily);
  }

  private drawPriceAxis(target: DrawTarget): void {
    const pane = this.paneIndex();
    if (pane === null) return;
    const { engine } = this.host;
    const shapes = engine.shapes(pane).filter((shape) => shape.own);
    const measured = engine.measured(pane);
    if (shapes.length === 0 && !measured) return;
    const font = fontOf(this.host.fontSize, this.host.fontFamily);
    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const labels: { y: number; price: number; color: string }[] = [];
      const marks: { y: number; color: string }[] = [];
      for (const shape of shapes) {
        const { drawing } = shape;
        const { style } = drawing;
        const selected = engine.isSelected(drawing.id);
        if (drawing.tool === 'vertical-line') continue;
        labels.push(...shape.ownPrices);
        // A selected drawing's span between its lowest and highest marked prices.
        const span = selected ? spanOf(shape.axis, 'y') : null;
        if (span) {
          const [top, bottom] = span;
          ctx.fillStyle = withAlpha(SELECTION_BLUE, AXIS_BAND);
          ctx.fillRect(0, top, mediaSize.width, bottom - top);
        }
        const always =
          drawing.tool === 'horizontal-line' ||
          drawing.tool === 'horizontal-ray' ||
          drawing.tool === 'cross-line'
            ? style.showPrice
            : style.showPriceLabels;
        if ((!always && !selected) || !shape.axisLabels) continue;
        // Its own price labels in its color; those its selection shows in the selection's blue.
        const color = always ? style.color : SELECTION_BLUE;
        for (const point of shape.axis) {
          if (point.y === null) continue;
          labels.push({ y: point.y, price: point.price, color: point.color ?? color });
          if (selected && point.color) marks.push({ y: point.y, color: point.color });
        }
      }
      // A measurement's prices over every drawing's, the span between them in its color (D6a).
      if (measured) {
        const { a, b, from, to } = measured;
        const { color } = measureParts(a, b, to.price < from.price);
        ctx.fillStyle = withAlpha(color, MEASURE_LOOK.band);
        ctx.fillRect(0, Math.min(a.y, b.y), mediaSize.width, Math.abs(b.y - a.y));
        labels.push({ y: a.y, price: from.price, color });
        if (to.price !== from.price) labels.push({ y: b.y, price: to.price, color });
      }
      const mask = {
        tickYs: this.host.tickYs(pane),
        background: this.host.axisBackground,
        axisWidth: mediaSize.width,
      };
      for (const label of labels) {
        drawAxisLabel(
          ctx,
          label.y,
          [this.host.formatPrice(pane, label.price)],
          {
            background: label.color,
            color: textOn(label.color),
            font,
            rowHeight: AXIS_LABEL.priceRowHeight,
          },
          mask,
        );
      }
      for (const { y, color } of marks) drawAxisMark(ctx, y, color, mediaSize.width);
    });
  }

  private drawTimeAxis(target: DrawTarget): void {
    const pane = this.paneIndex();
    if (pane === null) return;
    const { engine } = this.host;
    const shapes = engine.shapes(pane).filter((shape) => shape.own);
    const measured = engine.measured(pane);
    if (shapes.length === 0 && !measured) return;
    const { fontSize } = this.host;
    const font = fontOf(fontSize, this.host.fontFamily);
    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const labels: { x: number; time: number; color: string }[] = [];
      for (const shape of shapes) {
        const { drawing } = shape;
        const { style } = drawing;
        if (drawing.tool === 'horizontal-line') continue;
        const selected = engine.isSelected(drawing.id);
        // A selected drawing's span between its first and last marked times.
        const span = selected ? spanOf(shape.axis, 'x') : null;
        if (span) {
          const [left, right] = span;
          ctx.fillStyle = withAlpha(SELECTION_BLUE, AXIS_BAND);
          ctx.fillRect(left, 0, right - left, mediaSize.height);
        }
        const always =
          (drawing.tool === 'vertical-line' || drawing.tool === 'cross-line') && style.showTime;
        if ((!always && !selected) || !shape.axisLabels) continue;
        const color = always ? style.color : SELECTION_BLUE;
        // A channel's corners share their bars: one label each.
        const seen = new Set<number>();
        for (const point of shape.axis) {
          if (point.x === null || seen.has(point.time)) continue;
          seen.add(point.time);
          labels.push({ x: point.x, time: point.time, color });
        }
      }
      // A measurement's times, the second's over the first's, as its GIF shows them (D6a).
      if (measured) {
        const { a, b, from, to } = measured;
        const { color } = measureParts(a, b, to.price < from.price);
        ctx.fillStyle = withAlpha(color, MEASURE_LOOK.band);
        ctx.fillRect(Math.min(a.x, b.x), 0, Math.abs(b.x - a.x), mediaSize.height);
        labels.push({ x: a.x, time: from.time, color });
        if (to.time !== from.time) labels.push({ x: b.x, time: to.time, color });
      }
      for (const label of labels) {
        drawTimeLabel(
          ctx,
          label.x,
          this.host.formatTime(label.time),
          { background: label.color, color: textOn(label.color), font, fontSize },
          mediaSize.width,
        );
      }
    });
  }
}

/**
 * A selected position's mark at the price axis' far edge beside each of its labels, in its color
 * and as tall (D9a; measured on TradingView's video of 28 August 2026, docs/SPEC.md §4.58): it
 * shows where another label lies over the price's own.
 */
function drawAxisMark(ctx: CanvasRenderingContext2D, y: number, color: string, width: number) {
  const { a: sx, d: sy } = ctx.getTransform();
  const height = AXIS_LABEL.priceRowHeight;
  const left = Math.round((width - AXIS_MARK) * sx) / sx;
  const top = Math.round((y - height / 2) * sy) / sy;
  const bottom = Math.round((y + height / 2) * sy) / sy;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(left, top, width - left, bottom - top, [1, 0, 0, 1]);
  ctx.fill();
}

/**
 * A drawing's alert mark (D6b): an alarm clock in the drawing's color, or grey while its alerts are
 * all stopped, its hands cut out of its disc and its bells outside it, as TradingView's (D7b;
 * alertMark.ts has the measurements). On whole device pixels, so its hands are sharp.
 */
export function drawAlertMark(ctx: CanvasRenderingContext2D, mark: PlacedAlertMark): void {
  const { a: sx, d: sy } = ctx.getTransform();
  ctx.save();
  ctx.translate(Math.round(mark.x * sx) / sx, Math.round(mark.y * sy) / sy);
  ctx.fillStyle = mark.color;
  ctx.strokeStyle = mark.color;
  ctx.beginPath();
  ctx.arc(0, 0, ALERT_MARK_RADIUS, 0, Math.PI * 2);
  for (const [i, { x, y }] of ALERT_MARK_HANDS.entries()) {
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill('evenodd');
  const [foot, top] = ALERT_MARK_BELL;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const side of [1, -1]) {
    ctx.moveTo(side * foot.x, foot.y);
    ctx.lineTo(side * top.x, top.y);
  }
  ctx.stroke();
  ctx.restore();
}
