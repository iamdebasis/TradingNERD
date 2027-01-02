import {
  type Bar,
  type BarClock,
  type CycleTool,
  DEFAULT_EMOJI,
  DEFAULT_ICON,
  type Drawing,
  type DrawingGlyph,
  type DrawingPoint,
  type DrawingStyle,
  type DrawingTool,
  defaultDrawingStyle,
  type FibPriceTool,
  type FibRoundTool,
  type FibTimeTool,
  type FibTool,
  type ForecastingTool,
  type GannTool,
  type GhostSettings,
  ghostAverage,
  ghostSeed,
  hasAnyPoints,
  isBrushTool,
  isClickTool,
  isCycleTool,
  isElliottTool,
  isEmoji,
  isFibOrGannTool,
  isFibPriceTool,
  isFibRoundTool,
  isFibTimeTool,
  isFibTool,
  isForecastingTool,
  isGannTool,
  isGeometricTool,
  isIcon,
  isIconTool,
  isLineTool,
  isMeasurerTool,
  isNoteTool,
  isPatternGroupTool,
  isPatternTool,
  isPitchforkTool,
  isPositionTool,
  isProfileTool,
  isVolumeTool,
  MAX_DRAWING_POINTS,
  MAX_PATTERN_BARS,
  MAX_WRAP_WIDTH,
  MIN_WRAP_WIDTH,
  type NoteTool,
  nearestCell,
  newDrawing,
  newDrawingId,
  newGlyph,
  newPatternDrawing,
  newTable,
  type PatternGroupTool,
  type PositionLevels,
  type PositionRun,
  type PositionTool,
  patternBar,
  placedPattern,
  positionLevels,
  positionRun,
  positionSums,
  type Resolution,
  resolutionDurationMs,
  SIGNPOST_POSITION,
  sameCell,
  settledPoints,
  styleWithoutText,
  type TableCell,
  TOOL_OPTIONS,
  TOOL_POINTS,
  toolClicks,
  type VolumeTool,
  type VwapRun,
  visibleOn,
  vwapRun,
} from '@tradingnerd/core';
import { formatPrice } from '../format';
import {
  ALERT_MARK_HIT,
  type AlertMark,
  type AlertMarkState,
  alertMarkPlace,
  levelMarkPlace,
  markColor,
  vwapMarkPlace,
} from './alertMark';
import { patternParts as barsPatternParts, patternGuides } from './barsPattern';
import {
  disjointChannel,
  dragChannelHandle,
  flatTopBottom,
  parallelChannel,
  placedPoints,
} from './channels';
import { type CycleParts, cycleParts, cycleTouches, distanceToCycle } from './cycles';
import { distanceToArc, partsWithin } from './ellipses';
import { fibFan } from './fibFan';
import { fibRound, wedgeEnd } from './fibRound';
import {
  type FibLevel,
  fibParts,
  type LevelText,
  type LevelTexts,
  levelLabel,
  levelTexts,
  type PriceScale,
} from './fibs';
import { fibTimeParts, timeLevelTexts } from './fibTime';
import { forecastParts, forecastWords } from './forecast';
import {
  type ForecastingParts,
  forecastingTouches,
  insideForecasting,
  onForecasting,
} from './forecasting';
import { gannBox } from './gannBox';
import { gannFan } from './gannFan';
import { type GannMetrics, gannRatio, gannSquare } from './gannSquare';
import {
  distanceToSegment,
  HANDLE_HIT,
  insidePolygon,
  insideRect,
  LINE_HIT,
  lineSegment,
  type Pt,
  type Rect,
  rectOf,
  type Size,
  segmentTouchesRect,
  snap45,
} from './geometry';
import { ghostParts } from './ghostFeed';
import { type GlyphParts, glyphHandled, glyphParts, glyphTouches, onGlyph } from './glyph';
import { type ImageParts, imageParts, imageResized, onImage } from './image';
import { type MagnetMode, magnetPrice } from './magnet';
import { type NoteBody, type NoteParts, noteParts, noteTouches, onBody, onNote } from './notes';
import type {
  FillArea,
  LevelList,
  LookArc,
  LookLine,
  PaintStep,
  PartLabel,
  ShapeBody,
  ShapeParts,
  ShapePath,
  TextFrame,
} from './parts';
import { patternParts } from './patterns';
import { pitchfan } from './pitchfan';
import { pitchfork } from './pitchforks';
import {
  opaque,
  type PositionParts,
  type PositionPlace,
  positionMove,
  positionParts,
  positionTexts,
} from './positions';
import type { ProfileFeed, ProfileRange } from './profileFeed';
import { profileParts } from './profileRows';
import { ProfileRuns } from './profileRuns';
import { cutAround, type Measures, rangeParts, volumeBetween } from './ranges';
import { barRange, fitRegression, type RegressionFit, regressionParts } from './regression';
import { sectorParts } from './sector';
import {
  curveBends,
  dragShapeHandle,
  ellipseCircle,
  rotatedCorners,
  type ShapeKind,
  shapeParts,
  squareCorner,
} from './shapes';
import {
  type BarSpan,
  edgeOfPosition,
  onSignpost,
  positionAt,
  type SignpostParts,
  signpostParts,
  signpostTouches,
} from './signpost';
import {
  cellAt,
  edgeAt,
  edgeHandle,
  edgeOf,
  layoutTable,
  onTable,
  resizeEdge,
  resizeTable,
  type TableEdge,
  type TableLayout,
  tableHandles,
} from './table';
import {
  ADD_TEXT,
  fieldRect,
  H_TEXT_INSET,
  isBlank,
  lineTextField,
  type Measure,
  moveField,
  onField,
  PLUS_ADD_TEXT,
  SIDE_OF,
  shapeTextField,
  sizeOfFont,
  type TextField,
  textBoxField,
  verticalLineTextField,
} from './textBox';
import { TimeMap } from './timeMap';
import { onVolume, type VolumeParts, volumeTouches, waitingParts } from './volume';
import { vwapParts } from './vwapLines';
import { waveParts } from './waves';

/**
 * The user's drawings on the chart (docs/SPEC.md §6.24, milestones D1 to D7a): which are drawn on
 * each pane and where, the pointer's work on them (placing a tool's points, a Path's and a
 * Polyline's click by click, a Brush's and a Highlighter's stroke as the pointer goes, selecting
 * one or several, dragging a point or every drawing selected, Shift's 45° and its straight moves,
 * Ctrl/⌘ + click to add to the selection, Ctrl/⌘ + drag to clone or to draw a box that selects,
 * the eraser, typing on the chart, a Table's cell picked and its rows and columns resized, and
 * Measure's span and Zoom in's area, neither of them a drawing), the arrow keys' moves, a
 * right-click's drawing, and the toolbar's modes (magnet, keep drawing, lock and hide all).
 * The app keeps the drawings (per symbol, saved, with undo); the engine tells it of each edit and
 * is given the new list back. A new drawing, and the one being placed, take the style the app
 * gives its tool: the last one given a drawing of it (D3b).
 */

/** TradingView's cursors (the left toolbar's first button). */
export type CursorMode = 'cross' | 'dot' | 'arrow' | 'eraser';

/** The left toolbar's Measure (its ruler) or Zoom in (its magnifier), on (D6a). */
export type PointerMode = 'measure' | 'zoom';

/**
 * A measurement on the chart (D6a): being made (its end following the pointer, or a press down),
 * or left there once its second click came.
 */
export type MeasureState = 'measuring' | 'shown';

/**
 * The area chosen with Zoom in (D6a), for the chart to zoom into: its pane, its bars across, as
 * logical indexes (fractional: it's where the pointer was, between bars too), and its prices.
 */
export interface ZoomArea {
  pane: number;
  from: number;
  to: number;
  /** Its prices, or null when it's too flat to zoom into them: the chart keeps its own. */
  low: number | null;
  high: number | null;
}

/** A measurement on a pane, for painting (D6a). */
export interface Measured {
  from: DrawingPoint;
  to: DrawingPoint;
  /** Where its points show on the pane. */
  a: Pt;
  b: Pt;
  /** Bars from its first point to its second (logical indexes apart). */
  bars: number;
  /** The volume traded from its first point's time to its second's, or null with none (§6.16). */
  volume: number | null;
  /** Left on the chart: its second click came. */
  done: boolean;
}

export interface DrawingSettings {
  /** The tool being drawn with, or none (the cursor). */
  tool: DrawingTool | null;
  cursor: CursorMode;
  magnetOn: boolean;
  /** The magnet's strength, kept while it's off. */
  magnet: MagnetMode;
  /** "Keep drawing": a tool stays chosen after each drawing (TradingView's Stay in drawing mode). */
  keepDrawing: boolean;
  /** Lock all drawings: none moves, changes or goes with Delete. */
  lockAll: boolean;
  /** Hide all drawings. */
  hideAll: boolean;
  /** The emoji the Emoji tool places: the one last picked in the Icons panel (D5d1). */
  emoji: string;
  /** The icon the Icon tool places, by its code: the one last picked there (D5d1). */
  icon: number;
  /**
   * Measure's ruler or Zoom in's magnifier is on (D6a): a press on the chart starts measuring, or
   * the area to zoom into, wherever it is. Never with a tool: choosing one puts it down.
   */
  mode: PointerMode | null;
}

export const DEFAULT_DRAWING_SETTINGS: Readonly<DrawingSettings> = Object.freeze({
  tool: null,
  cursor: 'cross',
  magnetOn: false,
  magnet: 'weak',
  keepDrawing: false,
  lockAll: false,
  hideAll: false,
  emoji: DEFAULT_EMOJI,
  icon: DEFAULT_ICON,
  mode: null,
});

/** What the engine needs of the chart; ChartController gives it, the tests a fake. */
export interface DrawingHost {
  /** Pane x of a logical index, fractional ones too; null without bars. */
  logicalToX(logical: number): number | null;
  /** The logical index at a pane x, unrounded; null without bars. */
  xToLogical(x: number): number | null;
  /** Pane y of a price on pane `pane` (0 is the price pane). */
  priceToY(pane: number, price: number): number | null;
  yToPrice(pane: number, y: number): number | null;
  /** A pane's price scale is logarithmic (D7f); a fake host may leave it out (it isn't, then). */
  isLog?(pane: number): boolean;
  /** A pane's key: null for the price pane, its indicator's id for another; undefined if none. */
  paneKey(pane: number): string | null | undefined;
  /** The pane a key names now, or null when it isn't on the chart. */
  paneIndex(key: string | null): number | null;
  paneSize(pane: number): Size | null;
  bars(): readonly Bar[];
  resolution(): Resolution | null;
  /** The market's bar clock: when the coming bars open. */
  clock?(): BarClock;
  /** Load about this many bars of history older than the chart's first (a regression's). */
  needHistory?(bars: number): void;
  /** The chart has every bar there is: its first is the start of the exchange's history. */
  historyEnded?(): boolean;
  /** Repaint the drawings. */
  requestUpdate(): void;
  /** The chart's own dragging (pan and scale), off while a drawing is being drawn or dragged. */
  setPanning(enabled: boolean): void;
  /** The cursor over the panes: a CSS cursor, or null for the chart's own. */
  setCursor(cursor: string | null): void;
  /** The smallest price move on a pane, which a position's prices keep to (D9a); 0.01 without. */
  tickSize?(pane: number): number;
  /** The symbol counts in whole shares, as a position's Qty then does (D9a). */
  wholeShares?(): boolean;
  /**
   * A time as a Position forecast's labels write it on the chart's interval (D9b): "2024-01-12", or
   * intraday "2026-05-10 21:55", with this many spaces between; a fake host may leave it out (the
   * time in seconds, then).
   */
  dateText?(time: number, spaces: number): string;
  /**
   * What one unit of a position's account currency is worth in the symbol's (null for the
   * symbol's own), or null while that isn't known (D9a).
   */
  accountRate?(currency: string | null): number | null;
  /**
   * The tooltip over the panes, an alert mark's under the pointer (D7b), or null for none; a fake
   * host may leave it out.
   */
  setTooltip?(text: string | null): void;
  /** The chart's font, the drawings' text's (D5a); a fake host may leave it out. */
  fontFamily?: string;
  /**
   * A line of text's width in a CSS font, px, as the canvas measures it (D5a); a fake host may
   * leave it out (about 0.6 of the font's size a character, then).
   */
  measureText?(text: string, font: string): number;
  /**
   * A price on a pane as its scale writes it: a Price note's and a Price label's text (D5b); a
   * fake host may leave it out (the price as JavaScript writes it, then).
   */
  formatPrice?(pane: number, price: number): string;
  /**
   * Whether the chart's symbol trades volume (a measurer's Vol row, D6a); a fake host may leave
   * it out (it does, then).
   */
  hasVolume?(): boolean;
  /** Where the volume profiles' bars come from (D9c); none without an app to load them. */
  profileFeed?(): ProfileFeed | null;
  /** The bars with a ring between two, by index, as the selected candles have them (§4.52). */
  ringBars?(from: number, to: number): readonly number[];
}

export interface DrawingEvents {
  /** The drawings after an edit, in drawing order (the last on top). */
  onEdit?(drawings: Drawing[]): void;
  onSelect?(ids: readonly string[]): void;
  /** A drawing was finished (or cancelled) and Keep drawing is off: the tool goes back to the cursor. */
  onToolDone?(): void;
  /** A drawing was double-clicked: its settings open (TradingView's). */
  onOpen?(id: string): void;
  /** A drawing was right-clicked, at this place in the window: its menu opens (D3a). */
  onMenu?(id: string, clientX: number, clientY: number): void;
  /** A new drawing's id. */
  newId?(): string;
  /**
   * The style a new drawing of a tool starts with: the last one given a drawing of it (D3b), its
   * text left out; its tool's defaults when there's none.
   */
  styleOf?(tool: DrawingTool): DrawingStyle | undefined;
  /**
   * Typing starts in a drawing's text on the chart (D5a): a new Text just placed (`added`: not in
   * the app's list yet, kept only once it has some text), or a selected drawing whose text, or
   * "+ Add text", was clicked (`added` null). The app opens its field over the chart where
   * `textField` says, and calls `stopTyping` when it closes.
   */
  onType?(id: string, added: Drawing | null): void;
  /**
   * A measurement shows on the chart, being made or left there, or none does any more (D6a): the
   * ruler is lit while one is made, and the chart's legend hides while one shows (TradingView's
   * GIF, How to use Measure Tool quickly?, January 2025).
   */
  onMeasure?(state: MeasureState | null): void;
  /** An area was chosen with Zoom in: the chart zooms into it (D6a). */
  onZoom?(area: ZoomArea): void;
  /**
   * Measure's or Zoom in's button goes off (D6a): its measurement was left on the chart, its area
   * zoomed into, or Escape let it go.
   */
  onModeDone?(): void;
  /**
   * A drawing's alert mark was double-clicked: its alert opens, on a Fib tool that of the level
   * (its row) the mark is on ("Double-click the mark to see the Alert Edit menu": TradingView's
   * Help Center, Manage alerts; D7b).
   */
  onAlertMark?(id: string, level: number | null): void;
}

/** A drawing's alert mark where it's painted on its pane (D6b). */
export interface PlacedAlertMark {
  id: string;
  /** The Fib tool's level it's on, by its row; null for every other drawing (D7b). */
  level: number | null;
  x: number;
  y: number;
  /**
   * Its color: the drawing's, or its level's, while an alert on it is active, grey while all are
   * stopped.
   */
  color: string;
  state: AlertMarkState;
  title: string;
}

/** The same mark, wherever it's placed: one drawing's, on one level. */
const sameMark = (a: PlacedAlertMark | null, b: PlacedAlertMark | null): boolean =>
  a === b || (a !== null && b !== null && a.id === b.id && a.level === b.level);

/** A pointer event on a pane, in that pane's CSS px. */
export interface PointerInput {
  pane: number;
  x: number;
  y: number;
  shift: boolean;
  /** Ctrl, or ⌘ on a Mac. */
  mod: boolean;
}

/** A handle of a drawing shown selected or hovered: where it is and which point it moves. */
export interface Handle extends Pt {
  point: number;
  /** A rounded square (a horizontal or vertical line's), else a circle. */
  square: boolean;
}

/** A place a selected drawing marks on the price and time axes, with its price and time. */
export interface AxisPoint {
  x: number | null;
  y: number | null;
  price: number;
  time: number;
  /** Its price label's own color, selected or not: a position's three (D9a). */
  color?: string;
}

/**
 * A shown level of a Fib tool, with its label as written and what it writes laid out (D7a): a
 * price tool's, or a time tool's down its pane (D7c). The fan's and the Pitchfan's rays are none.
 */
export interface PlacedLevel extends FibLevel {
  label: string;
  /** Its text as it stands: the level typed in keeps its place, its text the app's to show. */
  texts: LevelTexts;
}

/** A drawing as shown on one pane. */
export interface PlacedShape {
  drawing: Drawing;
  /** Its points on this pane, in order; null where one can't be placed (no bars). */
  points: (Pt | null)[];
  /** The line between a line tool's two points, for its text and stats; null for the rest. */
  segment: [Pt, Pt] | null;
  /** Its lines as drawn in its own look, carried to the pane's edges where they extend. */
  lines: [Pt, Pt][];
  /** Lines with a look of their own: a channel's or pitchfork's levels, a regression's bands. */
  looks: LookLine[];
  /** Its levels' circles and arcs, each in its own look (D7d's round Fib tools). */
  arcs: LookArc[];
  /** Its filled areas, under its lines. */
  fills: FillArea[];
  /** A press inside its fills takes it (a channel's background). */
  fillsTakeClicks: boolean;
  /** Ends with an arrow: its tip, and the point it points away from. */
  arrows: [Pt, Pt][];
  /**
   * Lines of many points in its own look: a shape's outline, a circle, an arc, a curve (D4a), a
   * path, a polyline, a stroke (D4b).
   */
  paths: ShapePath[];
  /** Its solid parts: an Arrow marker's body, an Arrow mark (D4c). */
  bodies: ShapeBody[];
  handles: Handle[];
  /** Where a channel's text goes. */
  frame: TextFrame | null;
  /**
   * Its text's field (D5a): a Text's box and lines (an empty one's "Add text"), a rectangle's,
   * circle's or ellipse's lines, a line's along it (typing on lines; while an empty one's typed
   * in, the "Add text" its field shows, which the line is left out round); null for none, and for
   * the drawings whose text the layer lays out itself (a channel's, an Arrow marker's or mark's).
   */
  field: TextField | null;
  /** A text it writes beside itself (a regression's Pearson's R). */
  label: PartLabel | null;
  /**
   * A note's parts (D5b): its line and dot, its box, balloon, label, marker or flag, its prices,
   * a Pin's text box; null for any other drawing.
   */
  note: NoteParts | null;
  /**
   * A Table's grid as laid out on its pane (D5c): its lines, its cells' text (the cell typed in
   * with a line to type on while it's empty), its box; null for any other drawing.
   */
  table: TableLayout | null;
  /** A Signpost's pole, label and text (D5c); null for any other drawing. */
  signpost: SignpostParts | null;
  /** An emoji's or an icon's box, turned, and its handle (D5d1); null for any other drawing. */
  glyph: GlyphParts | null;
  /** An Image's box and its corners' handles (D5d2); null for any other drawing. */
  image: ImageParts | null;
  /**
   * A measurer's (D6a): what it measures, and the box its two points make, which its label sits
   * off (a box carried to the pane's edges by its Extend aside); null for any other drawing.
   */
  range: { measures: Measures; box: Rect } | null;
  /** A Fib tool's shown levels, in the dialog's order (D7a, D7c); null for any other drawing. */
  levels: PlacedLevel[] | null;
  /**
   * What to paint, in its order, in place of its lines and fills: a fan's bands and rays by turns
   * (D7c), the round Fib tools' bands, rings and labels (D7d), the Gann tools' (D7e); null for the
   * drawings painted fills first, then lines.
   */
  steps: PaintStep[] | null;
  /** The texts among its steps, which a click takes it by: a fan's labels (D7c), D7d's to D8b's. */
  labels: TextField[];
  /**
   * An Elliott wave's "0", at its start: shown, and taking a click, only while its handles show
   * (D8b); null for any other drawing.
   */
  startLabel: TextField | null;
  /** A cycle's lines, half circles or wave on its pane (D8c); null for any other drawing. */
  cycle: CycleParts | null;
  /** A position's zones, its trade's run and its labels (D9a); null for any other drawing. */
  position: PositionParts | null;
  /**
   * A Position forecast's curve, labels and result, a Bars pattern's bars or line (or its guides
   * while it's placed), a Ghost feed's candles and lines, a Sector's slice (D9b); null for any other
   * drawing.
   */
  forecasting: ForecastingParts | null;
  /**
   * An Anchored VWAP's lines, a volume profile's rows and lines, or the lines of one that can't be
   * worked out yet (D9c); null for any other drawing.
   */
  volume: VolumeParts | null;
  /**
   * Prices it always has on the price scale, each in a color of its own: an Anchored VWAP's now,
   * and an Anchored profile's lines' (D9c).
   */
  ownPrices: { y: number; price: number; color: string }[];
  /** What it marks on the axes while selected, or always with its price labels on. */
  axis: AxisPoint[];
  /**
   * Its marks on the axes have labels: every drawing's but those of any number of points, whose
   * axes show only the band they span (TradingView's images of a selected polyline and brush,
   * September 2025; D4b).
   */
  axisLabels: boolean;
  /** Anchored on this pane (not a vertical line from another). */
  own: boolean;
  /** The pane it's shown on, and its size. */
  pane: number;
  size: Size;
}

/** A new position's width, of the bars in view, and each level's distance, of their prices. */
const POSITION_WIDTH = 0.15;
const POSITION_HEIGHT = 0.2;

/** The pointer must move this far before a press counts as a drag, CSS px. */
const DRAG_START = 3;
/**
 * A Brush's or Highlighter's stroke takes a point each time the pointer has gone this far from the
 * last, CSS px, twice as far each time it's thinned to MAX_DRAWING_POINTS (ours: TradingView
 * doesn't say; provisional §11).
 */
export const STROKE_STEP = 3;
/** Beyond the pane's edges a full-width or full-height line runs this far, so its end never shows. */
const EDGE = 4;
/** Where a horizontal line's handle sits across the pane, and a vertical line's down it. */
const SIDE_HANDLE = 0.9;
const PREVIEW_ID = 'preview';
/**
 * A regression trend asks for older history until the chart holds its first bar, but never past
 * this many bars on the chart: beyond, it isn't worked out on that interval (ours, provisional
 * §11; 35 days of 1-minute bars, 137 years of days).
 */
export const REGRESSION_HISTORY_BARS = 50_000;

interface Placing {
  tool: DrawingTool;
  pane: number;
  key: string | null;
  points: DrawingPoint[];
  /** The point the pointer places now: 1 once the first is down, up to the last. */
  index: number;
  /** The pointer is down. */
  pressed: boolean;
  downAt: Pt;
  dragged: boolean;
  /** A press placed the point before the last: it's set when the press is let go. */
  advancing: boolean;
  /** The last point's press has come: the drawing is done when it's let go. */
  closing: boolean;
  /** Shift held at the last press or move: an ellipse's second click then finishes a circle. */
  shift: boolean;
  /**
   * A Path or Polyline (D4b): where its first point was pressed and where its last placed point
   * was let go, on the pane, as the pointer was (before the magnet), for the clicks that finish it.
   */
  firstAt: Pt;
  lastAt: Pt;
  /** A polyline's last press was on its first point: it's closed into a shape when let go. */
  closed: boolean;
  /**
   * A Brush's or Highlighter's stroke (D4b): its last point on the pane, and how far the pointer
   * goes from it for the next (STROKE_STEP, doubled at each thinning); null for every other tool.
   */
  stroke: { last: Pt; step: number } | null;
  /**
   * What a Ghost feed's candles come from (D9b): its seed and the chart's average range, taken at
   * its first press, so it's kept with the candles it was placed with; null for every other tool.
   */
  ghost: { seed: number; averageHL: number } | null;
}

interface Drag {
  /** The drawing pressed. */
  id: string;
  /** The point being dragged, or null for the whole drawing (and those selected with it). */
  handle: number | null;
  pane: number;
  start: PointerInput;
  startLogical: number | null;
  /** The drawings a drag moves, as they were at the press: none when the one pressed is locked. */
  originals: Drawing[];
  /** The same drawings as the drag has them now; copies with ids of their own while cloning. */
  current: Drawing[];
  /** Ctrl/⌘ at the press on a drawing's body: a drag moves copies, the drawings stay. */
  clone: boolean;
  /** The copies' ids, by their originals', once a cloning drag starts. */
  cloneIds: Map<string, string> | null;
  /**
   * What a click (a press let go without moving) does to the selection: Ctrl/⌘ adds the drawing
   * or takes it out; a plain click on one of several selected selects it alone.
   */
  click: 'toggle' | 'only' | null;
  moved: boolean;
  /** It was pressed on its text, selected alone: let go unmoved, its text is typed in (D5a). */
  type: boolean;
  /** The Table's cell it was pressed on, which that typing picks (D5c); null for the rest. */
  cell: TableCell | null;
  /** The Fib level whose text it was pressed on, which that typing types (D7a). */
  level: number | null;
  /**
   * A Callout pressed on its body, alone: its box moves, its pointer staying on its first point
   * (TradingView's GIF of placing one, November 2024; D5b).
   */
  boxOnly: boolean;
}

/** Ctrl/⌘ + drag over no drawing: a box, on the pane it started on, selecting what it touches. */
interface Box {
  pane: number;
  from: Pt;
  to: Pt;
}

/**
 * A measurement, or the area Zoom in zooms into (D6a): from the point pressed to the one its
 * second click or the end of its drag sets, on one pane. Neither is a drawing: nothing of either
 * is kept or saved. Shift + click starts measuring off the drawings ("Just click on the start
 * point and then on the end point while holding the Shift key": TradingView's Help Center, How to
 * use Measure Tool quickly?), and so does a click with the ruler on; a drag measures as far as it
 * goes ("Hold Shift and click on the chart from where you want to measure. Drag your measurement
 * point": a TradingView idea of January 2020); the press after it takes a measurement left on the
 * chart away ("To remove a measurement, simply click on the chart": TradingView's Masterclass, 13
 * October 2023). Zoom in's area is chosen the same way ("click on the point where you want to
 * start measuring or from where you want to zoom, and end with another click": the same).
 */
interface Span {
  kind: PointerMode;
  pane: number;
  from: DrawingPoint;
  to: DrawingPoint;
  /**
   * 'pressed': its first press is down, and a drag sets its end where it's let go; 'following':
   * let go unmoved, its end follows the pointer; 'closing': its second press is down, its end set
   * where it's let go; 'done': a measurement left on the chart.
   */
  state: 'pressed' | 'following' | 'closing' | 'done';
  downAt: Pt;
  dragged: boolean;
}

export class DrawingEngine {
  private readonly host: DrawingHost;
  private readonly events: DrawingEvents;
  private drawings: Drawing[] = [];
  private settings: DrawingSettings = { ...DEFAULT_DRAWING_SETTINGS };
  private selected: string[] = [];
  private hover: string | null = null;
  /** The handle under the pointer: its drawing and point. */
  private hoverHandle: { id: string; point: number } | null = null;
  private placing: Placing | null = null;
  private drag: Drag | null = null;
  private box: Box | null = null;
  /** A measurement, or Zoom in's area (D6a). */
  private span: Span | null = null;
  /** The measurement's state as the app was last told it (D6a). */
  private measureTold: MeasureState | null = null;
  private map: TimeMap | null = null;
  private panningOff = false;
  private cursor: string | null | undefined = undefined;
  /** Each pane's shapes as last worked out, and what they were worked out from. */
  private shapeCache = new Map<
    number,
    {
      version: number;
      stamp: string;
      bars: readonly Bar[];
      length: number;
      last: Bar | undefined;
      shapes: PlacedShape[];
    }
  >();
  /**
   * Each drawing's shape on each pane, kept while the drawing (the same object) and the pane's
   * view and bars stay as they were: a move while one drawing is placed or dragged works out that
   * one alone, not a hundred others' (a thousand-point stroke's smoothing each, D4b).
   */
  private drawnCache = new Map<
    number,
    {
      stamp: string;
      bars: readonly Bar[];
      length: number;
      last: Bar | undefined;
      shapes: WeakMap<Drawing, PlacedShape | null>;
    }
  >();
  /** Counts the engine's changes: each repaint it asks for. */
  private version = 0;
  /** Regressions worked out on these bars, by their range and inputs. */
  private fits = new Map<string, RegressionFit | null>();
  /** How the positions' trades ran on these bars, by their box and prices (D9a). */
  private runs = new Map<string, PositionRun | null>();
  private fitsOn: { bars: readonly Bar[]; length: number; last: Bar | undefined } | null = null;
  /** Each Anchored VWAP as last worked out, by its drawing's id: a live bar goes on from it (D9c). */
  private readonly vwaps = new Map<string, VwapRun>();
  /** The volume profiles as last worked out (D9c). */
  private readonly profiles = new ProfileRuns();
  /** The stretches the profiles' feed was asked for last, as text. */
  private profilesAsked = '';
  /** Counts the changes to the chart's bars that aren't its last one's trades. */
  private barsVersion = 0;
  /** The drawing whose text is typed on the chart now (D5a): the app's field shows it, not the canvas. */
  private typing: string | null = null;
  /** Which of its levels, typing in a Fib tool (D7a): one of its style's levels; null otherwise. */
  private typedLevel: number | null = null;
  /**
   * The level under the pointer of the Fib tool selected alone, which shows "+ Add text" while it
   * has none (D7a): one of its style's levels.
   */
  private hoverLevel: number | null = null;
  /**
   * The Table selected alone and its cell picked, which its typing goes to and its new rows and
   * columns go after ("Text is added to a cell like in most text tools: select a table, click on
   * the cell, and start typing"; "If a cell is selected, a new column will appear to its right,
   * and a new row will appear below it": TradingView's Help Center, Table drawing tool; D5c).
   */
  private picked: { id: string; cell: TableCell } | null = null;
  /** The pointer is on the text of the drawing selected alone, which a click types in: an I-beam. */
  private hoverText = false;
  /** The clock marks to show: the drawings, and a Fib tool's levels, with alerts on them (D6b). */
  private alertMarks: readonly AlertMark[] = [];
  /** The alert mark under the pointer, which its tooltip describes (D7b). */
  private hoverMark: PlacedAlertMark | null = null;
  /** The tooltip told to the host last. */
  private tooltip: string | null = null;
  /**
   * Each Text's field with its point at the pane's top left, kept while its drawing stays the same
   * object: a scroll moves it, it isn't measured again (D5a).
   */
  private boxes = new WeakMap<Drawing, { exact: boolean; field: TextField }>();
  /** A line of text's width: the host's canvas, or about 0.6 of its size a character without one. */
  private readonly measure: Measure = (text, font) =>
    this.host.measureText?.(text, font) ?? text.length * sizeOfFont(font) * 0.6;

  constructor(host: DrawingHost, events: DrawingEvents = {}) {
    this.host = host;
    this.events = events;
  }

  // ---- the app's side ----

  /**
   * The drawings, and a Fib tool's levels, with alerts on them (D6b, D7b): each one's mark, in
   * its color while one of its alerts is active, grey while they're all stopped. Repainted only
   * when they change.
   */
  setAlertMarks(marks: readonly AlertMark[]): void {
    const same =
      marks.length === this.alertMarks.length &&
      marks.every((mark, i) => {
        const now = this.alertMarks[i] as AlertMark;
        return (
          mark.drawing === now.drawing &&
          mark.level === now.level &&
          mark.state === now.state &&
          mark.title === now.title
        );
      });
    if (same) return;
    this.alertMarks = marks;
    // The one under the pointer: gone with its alert, or its words changed.
    const over = this.hoverMark;
    const now = over && marks.find((mark) => mark.drawing === over.id && mark.level === over.level);
    this.hoverMark = over && now ? { ...over, title: now.title, state: now.state } : null;
    this.update();
  }

  /** The chart symbol's drawings, as the app keeps them (in drawing order). */
  setDrawings(drawings: readonly Drawing[]): void {
    this.drawings = drawings.slice();
    const ids = new Set(this.drawings.map((drawing) => drawing.id));
    if (this.drag && !ids.has(this.drag.id)) this.endDrag();
    if (this.typing !== null && !ids.has(this.typing)) this.setTyping(null);
    // A Table's cell picked stays in its grid, the nearest one when its row or column went (D5c).
    const picked = this.picked;
    if (picked) {
      const table = this.find(picked.id)?.table;
      const cell = table ? nearestCell(table, picked.cell) : null;
      if (!sameCell(cell, picked.cell)) this.setPicked(cell ? picked.id : null, cell);
    }
    // A hidden drawing isn't on the chart: it leaves the selection (D3c).
    const shown = this.selectable();
    const kept = this.selected.filter((id) => shown.has(id));
    if (kept.length !== this.selected.length) this.setSelection(kept);
    if (this.hover && !ids.has(this.hover)) this.setHover(null, null);
    for (const id of this.vwaps.keys()) if (!ids.has(id)) this.vwaps.delete(id);
    this.profiles.keep(ids);
    this.askHistory();
    this.update();
  }

  current(): readonly Drawing[] {
    return this.drawings;
  }

  setSettings(settings: Partial<DrawingSettings>): void {
    const before = this.settings;
    this.settings = { ...before, ...settings };
    // The Image is placed by its dialog, a paste or a drop, never by a click (D5d2): its tool is
    // never armed.
    if (this.settings.tool === 'image') this.settings = { ...this.settings, tool: null };
    if (this.placing && this.settings.tool !== this.placing.tool) this.stopPlacing();
    // A tool taken up, or the ruler or magnifier turned on or off, lets go of a measurement or an
    // area being made; one left on the chart stays until the next press (D6a).
    const span = this.span;
    if (
      span &&
      span.state !== 'done' &&
      (this.settings.tool !== null || this.settings.mode !== before.mode)
    ) {
      this.span = null;
      this.resume();
    }
    if (this.settings.hideAll && !before.hideAll) {
      this.box = null;
      this.setSelection([]);
    }
    if (this.settings.tool) this.setHover(null, null);
    this.update();
  }

  drawingSettings(): Readonly<DrawingSettings> {
    return this.settings;
  }

  /**
   * The bars or their interval changed: anchor times map to new places, and a regression waiting
   * on older history may have it (or know there's none).
   */
  /**
   * A measurement goes, its prices and times another symbol's or interval's (D6a: the chart's
   * new bars); the ruler and the magnifier stay as they were.
   */
  dropMeasurement(): void {
    if (!this.span) return;
    this.span = null;
    this.resume();
    this.update();
  }

  barsChanged(): void {
    this.map = null;
    this.drawnCache.clear();
    this.version++;
    this.barsVersion++;
    this.askHistory();
    this.askProfiles();
    this.host.requestUpdate();
  }

  /**
   * A bar before the last was corrected: what was worked out from it is worked out again, from its
   * first bar on.
   */
  barCorrected(): void {
    this.vwaps.clear();
    this.fitsOn = null;
    this.barsChanged();
  }

  /** The profiles' bars came in, or one changed: they're worked out again (D9c). */
  profilesChanged(): void {
    this.drawnCache.clear();
    this.version++;
    this.host.requestUpdate();
  }

  /** The profiles have another feed, another symbol's or interval's: it's asked afresh (D9c). */
  profileFeedChanged(): void {
    this.profilesAsked = '';
    this.askProfiles();
    this.profilesChanged();
  }

  /** The currencies' rates came or changed: the positions' amounts are worked out again (D9a). */
  ratesChanged(): void {
    this.drawnCache.clear();
    this.update();
  }

  selection(): readonly string[] {
    return this.selected;
  }

  select(ids: readonly string[]): void {
    const known = this.selectable();
    this.setSelection(ids.filter((id) => known.has(id)));
    this.update();
  }

  /** The drawings that can be selected: every one but the hidden (D3c). */
  private selectable(): Set<string> {
    return new Set(this.drawings.filter((drawing) => !drawing.hidden).map((drawing) => drawing.id));
  }

  /**
   * The pane a drawing being placed or dragged, a box, or a measurement or Zoom in's area being
   * made is on: the pointer's moves are read there.
   */
  activePane(): number | null {
    return (
      this.placing?.pane ?? this.drag?.pane ?? this.box?.pane ?? this.makingSpan()?.pane ?? null
    );
  }

  /**
   * Escape: a drawing being placed or dragged is let go, else the selection, else the tool; a
   * Path or Polyline being placed is finished at the points placed ("To complete the drawing,
   * simply double-click on the final point or press the Esc key": TradingView's Help Center,
   * Path; the Polyline's "remain open"). True when it did something.
   */
  cancel(): boolean {
    // A measurement, being made or left on the chart, or Zoom in's area goes, and the ruler or
    // magnifier goes off; with neither made, the button still goes off (D6a).
    if (this.span) {
      this.span = null;
      if (this.settings.mode) this.events.onModeDone?.();
      this.resume();
      this.update();
      return true;
    }
    if (this.settings.mode) {
      this.events.onModeDone?.();
      return true;
    }
    if (this.box) {
      this.box = null;
      this.resume();
      this.update();
      return true;
    }
    if (this.placing) {
      if (isClickTool(this.placing.tool)) {
        this.finishPlacing();
      } else {
        this.stopPlacing();
        this.events.onToolDone?.();
      }
      this.update();
      return true;
    }
    if (this.drag) {
      this.endDrag();
      this.update();
      return true;
    }
    if (this.selected.length > 0) {
      this.setSelection([]);
      this.update();
      return true;
    }
    if (this.settings.tool) {
      this.events.onToolDone?.();
      return true;
    }
    return false;
  }

  /**
   * The arrow keys with drawings selected (Charting Library shortcuts: "Move selected drawing
   * left", "right", "up", "down"): each unlocked one moved by `bars` and `dy` px of its own pane,
   * as a drag moves it (ours: a bar and a pixel a press, provisional §11). True while any drawing
   * is selected, so the keys don't scroll the chart under it.
   */
  nudge(bars: number, dy: number): boolean {
    if (this.selected.length === 0 || this.settings.hideAll) return false;
    if (this.placing || this.drag || this.box || this.settings.lockAll) return true;
    const chosen = new Set(this.selected);
    let changed = false;
    // An anchored drawing (D5a) moves by a bar's width a press across.
    const spacing = this.barSpacing();
    const next = this.drawings.map((drawing) => {
      if (!chosen.has(drawing.id) || drawing.locked) return drawing;
      const moved =
        drawing.tool === 'signpost'
          ? this.signpostNudged(drawing, bars, dy)
          : isPositionTool(drawing.tool)
            ? this.positionNudged(drawing, bars, dy)
            : this.movedBy(drawing, bars, dy, bars * spacing);
      if (!moved || moved === drawing) return drawing;
      changed = true;
      return moved;
    });
    if (changed) this.edit(next);
    return true;
  }

  /**
   * The browser took the press away (pointercancel): a Path or Polyline being placed keeps the
   * points it has and waits for the next click; anything else is let go, as Escape lets it go.
   */
  pointerCancel(): void {
    const placing = this.placing;
    if (placing && isClickTool(placing.tool)) {
      placing.pressed = false;
      placing.dragged = false;
      placing.advancing = false;
      placing.closing = false;
      placing.closed = false;
      this.update();
      return;
    }
    this.cancel();
  }

  /**
   * A right-click while drawing (D4b): a Path or Polyline being placed is finished at the points
   * placed, open ("finish drawing the polyline by double-clicking, right-clicking, or pressing the
   * Esc key — in this case the shape will remain open": TradingView's Help Center, Polyline; a
   * Path is drawn the same way, its blog, 18 September 2020); a Brush or Highlighter is left, a
   * stroke the same press began let go ("To exit the drawing mode, right-click in an empty area of
   * the chart or select Crosshair": its blog, Highlighter, 11 December 2020; a Mac's Ctrl + click
   * presses before it's a right-click). True when it did either: no menu opens, not the
   * browser's either.
   */
  rightClick(): boolean {
    // A measurement or Zoom in's area being made goes, as Escape lets it go (ours, §11; D6a).
    if (this.makingSpan()) return this.cancel();
    const placing = this.placing;
    if (placing && isClickTool(placing.tool)) {
      this.finishPlacing();
      this.update();
      return true;
    }
    const tool = placing?.tool ?? this.settings.tool;
    if (!tool || !isBrushTool(tool)) return false;
    if (placing) this.stopPlacing();
    this.events.onToolDone?.();
    this.update();
    return true;
  }

  /**
   * A right-click: the drawing under it, which it selects unless it's one of those selected, or
   * null where there's none, or while a tool or a drag has the pointer.
   */
  contextAt(input: PointerInput): string | null {
    // A Mac's Ctrl + click is its right-click: the press it began, still unmoved, is let go.
    if (this.drag && !this.drag.moved) this.endDrag();
    const box = this.box;
    if (box && box.from.x === box.to.x && box.from.y === box.to.y) {
      this.box = null;
      this.resume();
    }
    if (this.placing || this.drag || this.box || this.settings.tool || this.makingSpan()) {
      return null;
    }
    if (this.host.paneKey(input.pane) === undefined) return null;
    const hit = this.hitTest(input.pane, input.x, input.y);
    if (!hit) return null;
    if (!this.selected.includes(hit.id)) this.setSelection([hit.id]);
    // A Table's cell right-clicked is picked, its menu's rows and columns added after it or
    // removed ("Select the cell in it to delete a row or column and use the context menu":
    // TradingView's Help Center; picked by the right-click itself is ours, provisional §11; D5c).
    const alone = this.selected.length === 1 && this.selected[0] === hit.id;
    const shape = alone ? this.shapeOn(input.pane, hit.id) : undefined;
    if (shape?.table && hit.handle === null) {
      const cell = cellAt(shape.table, { x: input.x, y: input.y });
      if (cell) this.setPicked(hit.id, cell);
    }
    this.update();
    return hit.id;
  }

  /** The box Ctrl/⌘ + drag is drawing on a pane, or null. */
  selectionBox(pane: number): Rect | null {
    const box = this.box;
    return box && box.pane === pane ? rectOf(box.from, box.to) : null;
  }

  /**
   * The measurement on a pane (D6a), being made or left there, for painting: its points, where
   * they show, the bars between them and the volume traded over them; null when there's none.
   */
  measured(pane: number): Measured | null {
    const span = this.span;
    if (span?.kind !== 'measure' || span.pane !== pane) return null;
    const [a, b] = this.toPixels(pane, [span.from, span.to]) ?? [];
    if (!a || !b) return null;
    return {
      from: span.from,
      to: span.to,
      a,
      b,
      bars: this.logicalOf(span.to.time) - this.logicalOf(span.from.time),
      volume: this.volumeBetween(span.from.time, span.to.time),
      done: span.state === 'done',
    };
  }

  /** The area Zoom in is choosing on a pane, in its px, or null (D6a). */
  zoomBox(pane: number): Rect | null {
    const span = this.span;
    if (span?.kind !== 'zoom' || span.pane !== pane) return null;
    const [a, b] = this.toPixels(pane, [span.from, span.to]) ?? [];
    return a && b ? rectOf(a, b) : null;
  }

  /** Delete: the selected drawings go, but locked ones (TradingView's lock). True when any went. */
  removeSelected(): boolean {
    if (this.settings.lockAll) return false;
    const going = new Set(this.selected.filter((id) => !this.find(id)?.locked));
    if (going.size === 0) return false;
    this.setSelection(this.selected.filter((id) => !going.has(id)));
    this.edit(this.drawings.filter((drawing) => !going.has(drawing.id)));
    return true;
  }

  // ---- typing on the chart (D5a) ----

  /** The drawing whose text is typed on the chart now, or null. */
  typingId(): string | null {
    return this.typing;
  }

  /** The level of a Fib tool typed in now, one of its style's levels, or null (D7a). */
  typingLevel(id: string): number | null {
    return this.typing === id ? this.typedLevel : null;
  }

  /** The app's field closed: the drawing's text is painted again. */
  stopTyping(): void {
    if (this.typing === null) return;
    this.setTyping(null);
    this.update();
  }

  /**
   * Where the field to type a drawing's text in goes: its pane, and the field its text has there
   * as the canvas lays it out, or with none the one "Add text" would have (the field's own
   * placeholder: TradingView's, without the "+", its GIF of a rectangle, November 2024). Null
   * when it isn't on the chart now.
   */
  textField(id: string): { pane: number; field: TextField } | null {
    const drawing = this.find(id);
    const pane = drawing ? this.host.paneIndex(drawing.pane) : null;
    if (!drawing || pane === null) return null;
    const shape = this.shapes(pane).find((item) => item.drawing.id === id);
    if (!shape) return null;
    // A Table's is its cell picked, which has no placeholder (D5c).
    if (shape.table) {
      const cell = this.pickedCell(id);
      const field = cell ? shape.table.fields[cell.row]?.[cell.column] : undefined;
      return field ? { pane, field } : null;
    }
    // A Fib tool's is its level typed in, "Add text" while it's empty (D7a).
    if (shape.levels) {
      const level = shape.levels.find((item) => item.index === this.typingLevel(id));
      return level?.texts.text ? { pane, field: level.texts.text } : null;
    }
    const field = shape.field ?? this.shapeField(shape, ADD_TEXT, true);
    return field ? { pane, field } : null;
  }

  /** A Table's cell picked (D5c), or null: none, or another drawing's. */
  pickedCell(id: string): TableCell | null {
    const picked = this.picked;
    return picked && picked.id === id ? picked.cell : null;
  }

  /**
   * Picks a cell of the Table selected alone, or none (D5c): Tab's next cell while it's typed in,
   * the cell a row or a column was added after. Nothing for another drawing or a cell not in its
   * grid.
   */
  pickCell(id: string, cell: TableCell | null): void {
    const table = this.find(id)?.table;
    const alone = this.selected.length === 1 && this.selected[0] === id;
    if (!table || !alone) return;
    if (cell && !sameCell(nearestCell(table, cell), cell)) return;
    this.setPicked(cell ? id : null, cell);
    this.update();
  }

  /**
   * The border of a Table under the pointer, or being dragged (D5c): a row's bottom, a column's
   * right, or both; its band shows ("hover over the border you want to change: it will be
   * highlighted in blue", TradingView's Help Center). Null for none.
   */
  tableEdge(id: string): TableEdge | null {
    const drag = this.drag;
    if (drag) return drag.id === id && drag.handle !== null ? edgeOf(drag.handle) : null;
    const hover = this.hoverHandle;
    return hover && hover.id === id ? edgeOf(hover.point) : null;
  }

  /**
   * Where a rectangle's, circle's, ellipse's or line's "+ Add text" goes: where its text would be,
   * while it's selected alone with none and isn't typed in (on a ray, halfway between its points,
   * as its text: TradingView's GIF of typing on one, November 2024). The place takes a click, to
   * type, whether it shows or not (it shows once the pointer is there: `addTextShown`). Null for
   * any other.
   */
  addTextField(shape: PlacedShape): TextField | null {
    const { drawing } = shape;
    if (drawing.tool === 'text' || shape.field || !this.typeable(drawing)) return null;
    if (this.typing === drawing.id || !isBlank(drawing.style.text.value)) return null;
    return this.shapeField(shape, PLUS_ADD_TEXT, true);
  }

  /**
   * The "+ Add text" shown, at half its text's color: while the pointer is on the shape or line
   * selected alone ("the +Add text placeholder that appears on hover": the Charting Library's
   * release notes, v28.0.0, 14 August 2024; TradingView's GIFs of November 2024 show it with the
   * pointer on the shape or line, its image of a selected circle of September 2025 none with the
   * pointer away).
   */
  addTextShown(shape: PlacedShape): TextField | null {
    return this.hover === shape.drawing.id ? this.addTextField(shape) : null;
  }

  /**
   * What a Fib tool's level writes as it shows now (D7a): with "+ Add text", in the level's full
   * color, while the pointer is on a level with none and the tool is selected alone ("Hover over
   * the level", "Click on the "+Add text" label": TradingView's blog, Introducing text for
   * Fibonacci tools, 23 May 2024; its Help Center's GIF of typing on an extension's levels).
   */
  levelTexts(shape: PlacedShape, level: PlacedLevel): LevelTexts {
    const { id } = shape.drawing;
    if (this.hoverLevel !== level.index || this.hover !== id) return level.texts;
    return this.addLevelText(shape, level) ?? level.texts;
  }

  /** The level of a Fib tool under the pointer, whose "+ Add text" shows, or null (D7a). */
  hoveredLevel(id: string): number | null {
    return this.hover === id ? this.hoverLevel : null;
  }

  /**
   * A Pin's text box, while it shows: the Pin hovered or selected (the capture's; TradingView's
   * Help Center has it "hidden until the pin is clicked", and shows it while the Pin is selected;
   * on hover too is ours, provisional §11; D5b). Null for any other drawing.
   */
  pinTip(shape: PlacedShape): { body: NoteBody; field: TextField } | null {
    const tip = shape.note?.tip;
    if (!tip) return null;
    const { id } = shape.drawing;
    return this.isSelected(id) || this.hover === id ? tip : null;
  }

  /**
   * A drawing's handles: as shown, with the pointer where it is, or as taken (`hovered`: a press
   * is where the pointer is). A selected circle's lose its centre's while its middle holds its
   * text, its "+ Add text" or the field typed in (TradingView's GIFs of November 2024: selected,
   * only its edge point's, the pointer on it or away once it has text; its image of September
   * 2025: with no text and the pointer away, both; D5a).
   */
  handlesOf(shape: PlacedShape, hovered = this.hover === shape.drawing.id): readonly Handle[] {
    const { drawing } = shape;
    if (drawing.tool !== 'circle' || !this.selected.includes(drawing.id)) return shape.handles;
    const middle =
      shape.field !== null ||
      this.typing === drawing.id ||
      (hovered && this.addTextField(shape) !== null);
    return middle ? shape.handles.filter((handle) => handle.point !== 0) : shape.handles;
  }

  /**
   * A drawing anchored to its place on its pane, or let go back to the chart's bars and prices,
   * where it shows now (D5a): its point's shares of the pane's width and height (the Charting
   * Library's anchored drawings, "measured as percentage from the top-left corner of the chart"),
   * or the time and price there. Itself when it's so already or can't be anchored; null when it
   * can't be placed now (no bars, its pane gone).
   */
  anchorToggled(drawing: Drawing, on: boolean): Drawing | null {
    if (!TOOL_OPTIONS[drawing.tool].anchor || on === (drawing.anchored !== null)) return drawing;
    const pane = this.host.paneIndex(drawing.pane);
    const size = pane === null ? null : this.host.paneSize(pane);
    if (pane === null || !size || size.width <= 0 || size.height <= 0) return null;
    const { anchored } = drawing;
    if (!anchored) {
      const [first] = drawing.points;
      const x = first ? this.timeToX(first.time) : null;
      const y = first ? this.host.priceToY(pane, first.price) : null;
      if (x === null || y === null) return null;
      return { ...drawing, anchored: { x: share(x / size.width), y: share(y / size.height) } };
    }
    // Its time where it shows, between bars too, so it stays exactly where it is.
    const logical = this.host.xToLogical(anchored.x * size.width);
    const price = this.host.yToPrice(pane, anchored.y * size.height);
    const time = logical === null ? Number.NaN : this.timeMap().timeOf(logical);
    if (price === null || !Number.isFinite(time)) return null;
    return { ...drawing, points: [{ time, price }], anchored: null };
  }

  // ---- the pointer ----

  /** A press on a pane. True when the drawings take it, so the chart doesn't pan. */
  pointerDown(input: PointerInput): boolean {
    const key = this.host.paneKey(input.pane);
    if (key === undefined) return false;
    const span = this.span;
    if (span && span.state !== 'done') {
      // A measurement's or Zoom in's second press: its end is set where it's let go (D6a).
      if (span.state === 'following') {
        if (input.pane === span.pane) this.moveSpan(span, input);
        span.state = 'closing';
      }
      this.suspend();
      this.update();
      return true;
    }
    // A measurement left on the chart goes with the next press, which goes on as it would
    // without it (D6a).
    if (span) this.span = null;
    const { tool, cursor, mode } = this.settings;
    if (tool) {
      this.press(tool, input, key);
      this.suspend();
      this.update();
      return true;
    }
    // A press on a drawing's alert mark is one on the drawing, over the others under it: it
    // selects and drags it (ours, provisional §11), and a double-click opens its alert (D7b).
    const mark = this.alertMarkAt(input);
    const hit = mark ? { id: mark.id, handle: null } : this.hitTest(input.pane, input.x, input.y);
    // The ruler or magnifier on, or Shift held off the drawings (on one, Shift keeps its drag
    // along an axis; with Ctrl/⌘, it's the selecting box): a measurement, or the area to zoom
    // into, starts (D6a).
    if (mode !== null || (input.shift && !input.mod && !hit)) {
      this.startSpan(mode ?? 'measure', input);
      return true;
    }
    if (!hit) {
      // Ctrl/⌘ + drag over the chart draws a box that selects what it touches (Help Center,
      // Selecting several objects at once); a plain press lets the selection go.
      if (input.mod && cursor !== 'eraser' && !this.settings.hideAll) {
        const at = { x: input.x, y: input.y };
        this.box = { pane: input.pane, from: at, to: at };
        this.suspend();
        this.update();
        return true;
      }
      if (this.selected.length > 0) this.setSelection([]);
      this.update();
      return false;
    }
    const drawing = this.find(hit.id);
    if (!drawing) return false;
    // A stroke's ends move it whole, as its line does (ours: TradingView doesn't say, §11); an
    // anchored Pin's point moves it as its body does, on its pane (D5b); an anchored Table's
    // corners still size it (D5c).
    const whole =
      isBrushTool(drawing.tool) ||
      (drawing.anchored !== null && hit.handle === 0 && drawing.tool !== 'table');
    const handle = hit.handle !== null && whole ? null : hit.handle;
    const fixed = drawing.locked || this.settings.lockAll;
    if (cursor === 'eraser') {
      // With Ctrl/⌘ on a Fib or a Gann tool, only the level pressed goes, none off its levels
      // (D7b, D7e).
      if (input.mod && isFibOrGannTool(drawing.tool)) {
        this.removeLevel(input);
      } else if (!fixed) {
        this.setSelection(this.selected.filter((id) => id !== drawing.id));
        this.setHover(null, null);
        this.edit(this.drawings.filter((item) => item.id !== drawing.id));
      }
      this.suspend();
      return true;
    }
    const body = handle === null;
    const among = this.selected.includes(drawing.id);
    // A press on the text of the drawing selected alone, or on its "+ Add text", types in it when
    // it's let go unmoved; a drag still moves it (D5a). A Table's, in the cell pressed (D5c).
    const type = body && !input.mod && !mark && this.onTypingField(drawing.id, input);
    const table = type ? this.shapeOn(input.pane, drawing.id)?.table : null;
    const cell = table ? cellAt(table, { x: input.x, y: input.y }) : null;
    const level = type ? this.levelUnder(drawing.id, input) : null;
    // Ctrl/⌘ on a drawing's body: a click adds it to the selection or takes it out, a drag clones
    // it, or every drawing selected with it (Help Center, How to clone drawings: "Multiselected
    // drawings can be copied as well").
    const adding = input.mod && body;
    // A plain press on one of several selected moves them all; let go unmoved, it's selected alone.
    const group = body && among && this.selected.length > 1;
    // A Callout's body moves its box alone, unless it goes with others or as a copy (D5b).
    const boxOnly = body && !adding && !group && drawing.tool === 'callout';
    if (!adding && !group) this.setSelection([drawing.id]);
    this.suspend();
    const movable = (item: Drawing) => !item.locked && !this.settings.lockAll;
    const moving = fixed
      ? []
      : (adding || group) && among
        ? this.selectedDrawings().filter(movable)
        : [drawing];
    this.drag = {
      id: drawing.id,
      handle,
      pane: input.pane,
      start: input,
      startLogical: this.host.xToLogical(input.x),
      originals: moving,
      current: moving,
      clone: adding,
      cloneIds: null,
      click: adding ? 'toggle' : group ? 'only' : null,
      moved: false,
      type,
      cell,
      level: level?.text ? level.index : null,
      boxOnly,
    };
    this.update();
    return true;
  }

  /** The pointer moved: `pressed` while a button is down. Null when it left the panes. */
  pointerMove(input: PointerInput | null, pressed: boolean): void {
    const span = this.makingSpan();
    if (span) {
      if (input && input.pane === span.pane) {
        this.moveSpan(span, input);
        this.update();
      }
      return;
    }
    if (this.placing) {
      if (input && input.pane === this.placing.pane) this.movePlacing(input);
      this.update();
      return;
    }
    if (this.drag) {
      if (pressed && input) this.moveDrag(input);
      return;
    }
    const box = this.box;
    if (box) {
      if (pressed && input && input.pane === box.pane) {
        // Kept on its pane, however far the pointer goes.
        const size = this.host.paneSize(box.pane);
        box.to = size
          ? {
              x: Math.min(size.width, Math.max(0, input.x)),
              y: Math.min(size.height, Math.max(0, input.y)),
            }
          : { x: input.x, y: input.y };
        this.update();
      }
      return;
    }
    if (pressed) return;
    // Over an alert mark, its drawing is the one hovered, not another under it (D6b, D7b).
    const mark = input ? this.alertMarkAt(input) : null;
    const markChanged = !sameMark(mark, this.hoverMark);
    this.hoverMark = mark;
    const hit = mark
      ? { id: mark.id, handle: null }
      : input && !this.settings.tool
        ? this.hitTest(input.pane, input.x, input.y)
        : null;
    const handle = hit && hit.handle !== null ? { id: hit.id, point: hit.handle } : null;
    let changed = this.setHover(hit?.id ?? null, handle) || markChanged;
    // On a Fib tool's level, its "+ Add text" shows (D7a).
    const level =
      input && hit && hit.handle === null && !mark
        ? (this.levelUnder(hit.id, input)?.index ?? null)
        : null;
    if (level !== this.hoverLevel) {
      this.hoverLevel = level;
      changed = true;
    }
    // Over the text a click types in, an I-beam (TradingView's GIFs of November 2024; D5a).
    this.hoverText =
      input !== null &&
      hit !== null &&
      hit.handle === null &&
      !mark &&
      this.onTypingField(hit.id, input);
    if (changed) this.update();
    else this.updateCursor();
  }

  /**
   * The press was let go. True when it finished a Path or Polyline being placed by a click on its
   * last or first point: the double-click that does it then opens no settings (D4b).
   */
  pointerUp(input: PointerInput | null): boolean {
    const span = this.makingSpan();
    if (span) {
      if (input && input.pane === span.pane) this.moveSpan(span, input);
      // Let go unmoved, its end follows the pointer to the next click; a drag, or the second
      // click, sets it (D6a).
      if (span.state === 'pressed' && !span.dragged) span.state = 'following';
      else if (span.state !== 'following') this.finishSpan(span);
      this.resume();
      this.update();
      return false;
    }
    const placing = this.placing;
    if (placing) {
      if (input && input.pane === placing.pane) this.movePlacing(input);
      placing.pressed = false;
      // A stroke ends where the press is let go (D4b).
      if (placing.stroke) {
        this.finishPlacing();
        this.update();
        return false;
      }
      if (isClickTool(placing.tool)) {
        const finished = placing.closing;
        if (finished) this.finishPlacing();
        else if (placing.advancing || placing.dragged) this.placeClick(placing, input);
        this.update();
        return finished;
      }
      const last = placing.points.length - 1;
      if (last === 0 || placing.closing) {
        this.finishPlacing();
      } else if (placing.dragged || placing.advancing) {
        // A drag or a click set the point being placed: the drawing is done, or its next point
        // follows the pointer (a three-point tool's third, after a drag drew its first line).
        if (placing.index >= last) {
          this.finishPlacing();
        } else {
          placing.index += 1;
          placing.points[placing.index] = {
            ...(placing.points[placing.index - 1] as DrawingPoint),
          };
          placing.dragged = false;
          placing.advancing = false;
        }
      }
      this.update();
      return false;
    }
    const box = this.box;
    if (box) {
      this.box = null;
      // What it touched joins the selection, in drawing order.
      const touched = new Set([...this.selected, ...this.boxHits(box)]);
      this.setSelection(
        this.drawings.filter((drawing) => touched.has(drawing.id)).map((drawing) => drawing.id),
      );
      this.resume();
      this.update();
      return false;
    }
    const drag = this.drag;
    if (drag) {
      this.endDrag();
      if (drag.moved && drag.current.length > 0) {
        if (drag.cloneIds) {
          this.edit([...this.drawings, ...drag.current]);
          this.setSelection(drag.current.map((drawing) => drawing.id));
        } else {
          const moved = new Map(drag.current.map((drawing) => [drawing.id, drawing]));
          this.edit(this.drawings.map((item) => moved.get(item.id) ?? item));
        }
      } else if (!drag.moved && drag.click === 'toggle') {
        const toggled = this.selected.includes(drag.id)
          ? this.selected.filter((id) => id !== drag.id)
          : this.drawings
              .filter((item) => item.id === drag.id || this.selected.includes(item.id))
              .map((item) => item.id);
        this.setSelection(toggled);
      } else if (!drag.moved && drag.click === 'only') {
        this.setSelection([drag.id]);
      } else if (!drag.moved && drag.type) {
        // A click on the text of the drawing selected alone: typing in it starts (D5a); a click
        // on a Table's cell picks it and types in it (D5c), one on a Fib level's text types in
        // that level (D7a).
        if (drag.cell) this.setPicked(drag.id, drag.cell);
        this.setTyping(drag.id, drag.level);
        this.hoverText = false;
        this.events.onType?.(drag.id, null);
      }
      // A click that selects a Fib tool on one of its levels shows that level's "+ Add text" at
      // once (TradingView's GIF, D7a).
      if (!drag.moved && input) this.hoverLevel = this.levelUnder(drag.id, input)?.index ?? null;
    }
    this.resume();
    this.update();
    return false;
  }

  // ---- what's drawn ----

  /** The drawings shown on a pane, bottom first, with the one being placed or dragged as it is now. */
  shapes(pane: number): PlacedShape[] {
    const size = this.host.paneSize(pane);
    const key = this.host.paneKey(pane);
    if (!size || key === undefined) return [];
    // A paint asks three times (the pane, the price axis, the time axis): worked out once while
    // nothing they depend on has changed, the chart's view included (two bars' x and two prices'
    // y fix where every point goes, on a log scale too), its interval (the Visibility tab) and its
    // last bar (a live regression).
    const bars = this.host.bars();
    const resolution = this.host.resolution();
    const stamp = [
      key,
      resolution ? `${resolution.count}${resolution.unit}` : '',
      size.width,
      size.height,
      this.host.logicalToX(0),
      this.host.logicalToX(1),
      this.host.priceToY(pane, 1),
      this.host.priceToY(pane, 2),
      this.host.isLog?.(pane) ?? false,
      // No older bars will come: a regression, or a position, from before the first has them all.
      this.host.historyEnded?.() ?? false,
    ].join('|');
    const cached = this.shapeCache.get(pane);
    if (
      cached &&
      cached.version === this.version &&
      cached.stamp === stamp &&
      cached.bars === bars &&
      cached.length === bars.length &&
      cached.last === bars[bars.length - 1]
    ) {
      return cached.shapes;
    }
    const last = bars[bars.length - 1];
    let drawn = this.drawnCache.get(pane);
    if (
      !drawn ||
      drawn.stamp !== stamp ||
      drawn.bars !== bars ||
      drawn.length !== bars.length ||
      drawn.last !== last
    ) {
      drawn = { stamp, bars, length: bars.length, last, shapes: new WeakMap() };
      this.drawnCache.set(pane, drawn);
    }
    const shapes: PlacedShape[] = [];
    for (const drawing of this.shown()) {
      const own = drawing.pane === key;
      // A vertical line crosses every pane while its Extend is on (TradingView's extendLine, on
      // at first), a cross line always; their handles on their own pane.
      const across =
        drawing.tool === 'cross-line' ||
        (drawing.tool === 'vertical-line' && drawing.style.extendPanes);
      if (!own && !(across && this.host.paneIndex(drawing.pane) !== null)) continue;
      let shape = drawn.shapes.get(drawing);
      if (shape === undefined) {
        shape = this.shapeOf(drawing, pane, size, own);
        drawn.shapes.set(drawing, shape);
      }
      if (shape) shapes.push(shape);
    }
    this.shapeCache.set(pane, {
      version: this.version,
      stamp,
      bars,
      length: bars.length,
      last: bars[bars.length - 1],
      shapes,
    });
    return shapes;
  }

  /**
   * The alert marks on a pane, bottom first (D6b): one for each drawing with alerts shown on its
   * own pane, where alertMarkPlace puts it, and one for each level of a Fib tool with some, on the
   * level (levelMark; D7b), following the drawing while it's dragged.
   */
  alertMarksOn(
    pane: number,
    shapes: readonly PlacedShape[] = this.shapes(pane),
  ): PlacedAlertMark[] {
    if (this.alertMarks.length === 0) return [];
    const marks: PlacedAlertMark[] = [];
    for (const shape of shapes) {
      const { drawing } = shape;
      if (!shape.own) continue;
      for (const { drawing: id, level, state, title } of this.alertMarks) {
        if (id !== drawing.id) continue;
        const { volume, size } = shape;
        let place: Pt | null;
        if (level !== null) place = this.levelMark(shape, level);
        else if (volume?.tool === 'anchored-vwap') {
          // Its own line, the last of them (D9c).
          place = vwapMarkPlace(volume.lines.at(-1)?.chains ?? [], size);
        } else {
          const { lines, paths } = shape;
          place = alertMarkPlace({ tool: drawing.tool, lines, paths, size });
        }
        if (!place) continue;
        // A position's is red, as its stop (D9a: TradingView's video of 28 August 2026).
        const own =
          level === null ? shape.position?.stop.color : drawing.style.levels[level]?.color;
        marks.push({
          id,
          level,
          ...place,
          color: markColor(own ?? drawing.style.color, state),
          state,
          title,
        });
      }
    }
    return marks;
  }

  /**
   * Where the alert mark of a Fib tool's level sits on its pane, or null: no alert is on it, or it
   * doesn't show (a hidden level's alert goes on without its mark: provisional, §11; D7b).
   */
  levelMark(shape: PlacedShape, row: number): Pt | null {
    const { id } = shape.drawing;
    if (!shape.own) return null;
    if (!this.alertMarks.some((mark) => mark.drawing === id && mark.level === row)) return null;
    const level = shape.levels?.find((placed) => placed.index === row);
    if (!level) return null;
    const written = [level.texts.label, level.texts.text].flatMap((field) =>
      field
        ? [
            {
              left: field.left,
              top: field.top,
              right: field.left + field.width,
              bottom: field.top + field.height,
            },
          ]
        : [],
    );
    return levelMarkPlace(level, written, shape.size);
  }

  /**
   * The topmost alert mark under a pointer that can take it, or null: none while a tool, Measure,
   * Zoom in or the Eraser is on, or drawings are hidden (D6b), nor where a drawing's handle is.
   */
  alertMarkAt(input: PointerInput): PlacedAlertMark | null {
    const { tool, mode, cursor } = this.settings;
    if (tool || mode !== null || cursor === 'eraser') return null;
    const { pane, x, y } = input;
    const marks = this.alertMarksOn(pane);
    for (let i = marks.length - 1; i >= 0; i--) {
      const mark = marks[i] as PlacedAlertMark;
      if (Math.hypot(mark.x - x, mark.y - y) > ALERT_MARK_HIT) continue;
      const handle = this.hitTest(pane, x, y)?.handle ?? null;
      return handle === null ? mark : null;
    }
    return null;
  }

  /**
   * Ctrl/⌘ and the Eraser, or Ctrl/⌘ and a click of the mouse wheel, on a level of a Fib tool:
   * the level goes, hidden as its box in the settings hides it, the drawing's others staying
   * ("Select the Eraser, hold Ctrl or ⌘, and then press on a Fib level you want to remove. You can
   * also remove levels by holding Ctrl / ⌘ and mouse wheel click": TradingView's Help Center, How
   * to remove specific Fibonacci Retracement levels?; D7b). On D7c's tools too, a Pitchfan's level
   * by either of its rays, a fan's from the list of the side pressed, on D7d's by its circle or
   * arc, and on the Gann tools', a square's fans and arcs too (D7e; ours: that page has the
   * retracement alone, provisional §11). True when one went: a locked drawing's never does.
   */
  removeLevel(input: PointerInput): boolean {
    if (this.settings.tool || this.settings.mode !== null || this.placing) return false;
    const hit = this.hitTest(input.pane, input.x, input.y);
    const drawing = hit ? this.find(hit.id) : undefined;
    const shape = drawing && this.shapeOn(input.pane, drawing.id);
    if (!drawing || !shape || drawing.locked || this.settings.lockAll) return false;
    const at = { x: input.x, y: input.y };
    const level = shape.levels ? this.levelAt(shape, at) : rayAt(shape, at);
    if (!level) return false;
    const list: LevelList = ('list' in level ? level.list : undefined) ?? 'levels';
    const hide = <T extends { visible: boolean }>(levels: readonly T[]): T[] =>
      levels.map((item, row) => (row === level.index ? { ...item, visible: false } : item));
    const { style } = drawing;
    const less =
      list === 'fans' || list === 'arcs'
        ? { gann: { ...style.gann, [list]: hide(style.gann[list]) } }
        : { [list]: hide(style[list]) };
    const next = { ...drawing, style: { ...style, ...less } };
    this.hoverLevel = null;
    this.edit(this.drawings.map((item) => (item.id === drawing.id ? next : item)));
    return true;
  }

  /**
   * A click of the mouse wheel on a drawing removes it, selected or not ("Just hover your cursor
   * over a drawing or indicator, click on the mouse wheel and the object will be deleted":
   * TradingView's blog, 23 September 2020; §4.52), a locked one never, as Delete leaves it. True
   * while the pointer is on a drawing, or the drawings' otherwise.
   */
  wheelClick(input: PointerInput): boolean {
    if (this.settings.tool || this.settings.mode !== null || this.activePane() !== null)
      return true;
    const hit = this.hitTest(input.pane, input.x, input.y);
    const drawing = hit ? this.find(hit.id) : undefined;
    if (!drawing) return false;
    if (drawing.locked || this.settings.lockAll) return true;
    this.setSelection(this.selected.filter((id) => id !== drawing.id));
    this.setHover(null, null);
    this.edit(this.drawings.filter((item) => item.id !== drawing.id));
    return true;
  }

  /** The drawings being moved or placed now, or null: every other one stays still meanwhile. */
  activeIds(): ReadonlySet<string> | null {
    if (this.placing) return new Set([PREVIEW_ID]);
    const drag = this.drag;
    if (drag?.moved && drag.current.length > 0) {
      return new Set(drag.current.map((drawing) => drawing.id));
    }
    return null;
  }

  /** Shown selected: its handles with the thicker ring (the drawing being placed is too). */
  isSelected(id: string): boolean {
    if (this.selected.includes(id) || id === PREVIEW_ID) return true;
    const clones = this.drag?.cloneIds;
    return clones ? this.drag?.current.some((drawing) => drawing.id === id) === true : false;
  }

  /** Shows its handles: selected, or hovered while it can be moved. */
  showsHandles(drawing: Drawing): boolean {
    if (this.isSelected(drawing.id)) return true;
    return drawing.id === this.hover && !drawing.locked && !this.settings.lockAll;
  }

  /**
   * A position shows its labels (D9a): while it's selected or the pointer is on it, or always,
   * with "Always show stats" (TradingView's blog, November 2019).
   */
  showsStats(drawing: Drawing): boolean {
    return (
      drawing.style.alwaysShowStats || this.isSelected(drawing.id) || this.isHovered(drawing.id)
    );
  }

  /** The handle under the pointer, for its halo. */
  hoveredHandle(): { id: string; point: number } | null {
    return this.hoverHandle;
  }

  isHovered(id: string): boolean {
    return id === this.hover;
  }

  /**
   * The pointer is the drawings' now: on one, or drawing, moving or choosing something, a tool
   * in hand. Nothing of the chart's under it is lifted then (docs/SPEC.md §4.46). Where it's on
   * a candle and on a drawing behind it, it's the drawing's (ours: no source shows which
   * TradingView picks; provisional, §11).
   */
  takesPointer(): boolean {
    const { tool, mode } = this.settings;
    return (
      this.hover !== null ||
      tool !== null ||
      mode !== null ||
      this.drag !== null ||
      this.box !== null ||
      this.makingSpan() !== null
    );
  }

  /** The logical index of a time, for the stats' bar counts. */
  logicalOf(time: number): number {
    return this.timeMap().logicalOf(time);
  }

  /** The time at a logical index: past the last bar, by the coming bars. */
  timeOfLogical(logical: number): number {
    return this.timeMap().timeOf(logical);
  }

  /** Pane x of an anchor time, or null without bars. */
  timeToX(time: number): number | null {
    const logical = this.timeMap().logicalOf(time);
    return Number.isFinite(logical) ? this.host.logicalToX(logical) : null;
  }

  /**
   * The topmost drawing at a point on a pane, and which of its points when it's on a handle: a
   * shown handle first (the nearest), then any line.
   */
  hitTest(pane: number, x: number, y: number): { id: string; handle: number | null } | null {
    if (this.settings.hideAll) return null;
    const shapes = this.shapes(pane).filter((shape) => shape.drawing.id !== PREVIEW_ID);
    const at = { x, y };
    let best: { id: string; handle: number; distance: number } | null = null;
    for (let i = shapes.length - 1; i >= 0; i--) {
      const shape = shapes[i] as PlacedShape;
      if (!this.showsHandles(shape.drawing)) continue;
      // As if hovered: the pointer is here, so a circle's middle shows its "+ Add text".
      for (const handle of this.handlesOf(shape, true)) {
        const distance = Math.hypot(handle.x - x, handle.y - y);
        if (distance <= HANDLE_HIT && (!best || distance < best.distance)) {
          best = { id: shape.drawing.id, handle: handle.point, distance };
        }
      }
    }
    if (best) return { id: best.id, handle: best.handle };
    // Then a selected Table's borders, which size its rows and columns ("hover over the border
    // you want to change … and you can drag it to the desired size": TradingView's Help Center,
    // Table drawing tool; while it's selected is ours, provisional §11; D5c).
    for (let i = shapes.length - 1; i >= 0; i--) {
      const shape = shapes[i] as PlacedShape;
      if (!shape.table || !this.resizable(shape.drawing)) continue;
      const edge = edgeAt(shape.table, at);
      if (edge) return { id: shape.drawing.id, handle: edgeHandle(edge) };
    }
    // Then the text of the drawing selected alone, where a click types in it (its "+ Add text"
    // too): it's the selected drawing's, as its handles are, so a drawing over it doesn't take
    // the press, and a selected circle's middle, which shows "+ Add text" and no centre handle
    // once the pointer is on it, takes the press it shows it takes (D5a).
    const only = this.selected.length === 1 ? this.selected[0] : undefined;
    const chosen = only === undefined ? undefined : shapes.find((s) => s.drawing.id === only);
    if (chosen && this.typeable(chosen.drawing) && this.onTextOf(chosen, at)) {
      return { id: chosen.drawing.id, handle: null };
    }
    // Then the topmost drawing with one of its lines under the pointer; only then the topmost
    // inside a background that takes a click (a channel's, a shape's; a pitchfork's and a
    // regression's wide bands don't, so the chart under them can still be dragged). Every line
    // comes before every background, so a line under a filled shape can still be taken
    // (TradingView's background hits rank below every drawing's lines: the capture's
    // MOVEPOINT_BACKGROUND, D4a; provisional, §11). A drawing's text ranks with its lines: a
    // Text's box is its body, a shape's text (or its "+ Add text") is clicked to type (D5a). A
    // note's line, dot and solid parts rank with them too, a Pin's text box while it shows (D5b),
    // a Table's grid, its background shown or not, and a Signpost's pole and label (D5c), and
    // its Emoji pin; an emoji's or an icon's box, the whole of it (D5d1); a Fib tool's levels'
    // labels and texts (D7a; ours, provisional §11), a fan's labels too (D7c) and the round Fib
    // tools' (D7d), their bands never (TradingView's GIF: a click on one goes through to the
    // chart), and the Gann tools' (D7e), a box's and a square's bands taking a click as a
    // rectangle's background does and a fan's none (ours, provisional §11). A chart pattern's
    // labels too, and its background as a shape's (D8a; ours, provisional §11). An Elliott wave's
    // labels, which are all there is to take of one with its lines off, and its "0" while it shows
    // (D8b; ours, provisional §11). A cycle's lines and the one that joins Cyclic lines' points,
    // never Time cycles' background, which goes through as the Fib tools' (D8c; ours, §11). A
    // position's labels while they show, its zones taking a click as a rectangle's do (D9a). A
    // Position forecast's curve and labels, a Bars pattern's bars or line, a Ghost feed's lines and
    // candles, and a Sector's border, its background as a shape's (D9b; ours, provisional §11). An
    // Anchored VWAP's lines and a volume profile's rows and lines (D9c; ours, provisional §11).
    for (let i = shapes.length - 1; i >= 0; i--) {
      const shape = shapes[i] as PlacedShape;
      if (
        onLineOf(shape, at) ||
        this.onTextOf(shape, at) ||
        this.onNoteOf(shape, at) ||
        (shape.table !== null && onTable(shape.table, at)) ||
        (shape.signpost !== null && onSignpost(shape.signpost, at)) ||
        (shape.glyph !== null && onGlyph(shape.glyph, at)) ||
        (shape.levels?.some(({ texts }) => texts.label !== null && onField(texts.label, at)) ??
          false) ||
        shape.labels.some((label) => onField(label, at)) ||
        (shape.startLabel !== null &&
          this.showsHandles(shape.drawing) &&
          onField(shape.startLabel, at)) ||
        (shape.position !== null &&
          this.showsStats(shape.drawing) &&
          shape.position.labels.some(({ box }) => insideRect(at, box))) ||
        (shape.volume !== null && onVolume(shape.volume, at))
      ) {
        return { id: shape.drawing.id, handle: null };
      }
    }
    // An Image's picture, anywhere in its box, ranks with the backgrounds (D5d2): a line over it,
    // or under it, is still taken first (ours, §11).
    for (let i = shapes.length - 1; i >= 0; i--) {
      const shape = shapes[i] as PlacedShape;
      if (
        (shape.forecasting !== null && insideForecasting(shape.forecasting, at)) ||
        (shape.fillsTakeClicks && shape.fills.some((fill) => insidePolygon(at, fill.points))) ||
        (shape.image !== null && onImage(shape.image, at))
      ) {
        return { id: shape.drawing.id, handle: null };
      }
    }
    return null;
  }

  debug(): {
    drawings: Drawing[];
    selection: string[];
    placing: { tool: DrawingTool; points: DrawingPoint[]; index: number; closed: boolean } | null;
    dragging: string | null;
    box: Rect | null;
    hover: string | null;
    cursor: string | null;
    settings: DrawingSettings;
    typing: string | null;
    /** The Fib level typed in, and the one under the pointer (D7a). */
    typingLevel: number | null;
    hoverLevel: number | null;
    picked: { id: string; cell: TableCell } | null;
    /** Measure's span or Zoom In's area being chosen, on its pane (D6a). */
    span: {
      kind: PointerMode;
      pane: number;
      state: string;
      from: DrawingPoint;
      to: DrawingPoint;
      box: Rect | null;
    } | null;
  } {
    const span = this.span;
    const [a, b] = span ? (this.toPixels(span.pane, [span.from, span.to]) ?? []) : [];
    return {
      span: span
        ? {
            kind: span.kind,
            pane: span.pane,
            state: span.state,
            from: { ...span.from },
            to: { ...span.to },
            box: a && b ? rectOf(a, b) : null,
          }
        : null,
      typing: this.typing,
      typingLevel: this.typedLevel,
      hoverLevel: this.hoverLevel,
      picked: this.picked ? { id: this.picked.id, cell: { ...this.picked.cell } } : null,
      drawings: this.drawings.slice(),
      selection: this.selected.slice(),
      placing: this.placing
        ? {
            tool: this.placing.tool,
            points: this.placing.points.map((p) => ({ ...p })),
            index: this.placing.index,
            closed: this.placing.closed,
          }
        : null,
      dragging: this.drag?.id ?? null,
      box: this.box ? rectOf(this.box.from, this.box.to) : null,
      hover: this.hover,
      cursor: this.cursor ?? null,
      settings: { ...this.settings },
    };
  }

  // ---- inside ----

  private find(id: string): Drawing | undefined {
    return this.drawings.find((drawing) => drawing.id === id);
  }

  private timeMap(): TimeMap {
    this.map ??= TimeMap.fromBars(this.host.bars(), this.host.resolution(), this.host.clock?.());
    return this.map;
  }

  private newId(): string {
    return this.events.newId?.() ?? newDrawingId();
  }

  /**
   * A new drawing of a tool, in the style the app gives it (its last, D3b) or its defaults, with
   * the text its tool starts with (a Comment's "Text", D5b): a style keeps none. An emoji or an
   * icon is the one last picked in the Icons panel, at its tool's size, upright (D5d1).
   */
  private newOf(
    id: string,
    tool: DrawingTool,
    points: DrawingPoint[],
    key: string | null,
  ): Drawing {
    const made = newDrawing(id, tool, points, key);
    const drawing = made.glyph ? { ...made, glyph: this.pickedGlyph(tool, made.glyph) } : made;
    const given = this.events.styleOf?.(tool);
    if (!given) return drawing;
    const style = styleWithoutText(given);
    style.text.value = drawing.style.text.value;
    return { ...drawing, style };
  }

  /** A new Ghost feed with the candles it was placed with (D9b); any other drawing as it is. */
  private ghosted(drawing: Drawing, { ghost }: Pick<Placing, 'ghost'>): Drawing {
    if (drawing.tool !== 'ghost-feed' || !ghost) return drawing;
    const { style } = drawing;
    const settings: GhostSettings = { ...style.ghost, averageHL: ghost.averageHL };
    return { ...drawing, seed: ghost.seed, style: { ...style, ghost: settings } };
  }

  /** A new emoji's or icon's glyph: the one last picked, if the lists have it. */
  private pickedGlyph(tool: DrawingTool, glyph: DrawingGlyph): DrawingGlyph {
    const { emoji, icon } = this.settings;
    if (tool === 'emoji' && isEmoji(emoji)) return { ...glyph, emoji };
    if (tool === 'icon' && isIcon(icon)) return { ...glyph, icon };
    return glyph;
  }

  /** The drawings selected, in drawing order. */
  private selectedDrawings(): Drawing[] {
    const chosen = new Set(this.selected);
    return this.drawings.filter((drawing) => chosen.has(drawing.id));
  }

  /** The drawings a box touches on its pane: a line through it, a handle in it, or inside a fill. */
  private boxHits(box: Box): string[] {
    const rect = rectOf(box.from, box.to);
    // A Ctrl/⌘ + click on no drawing selects nothing more.
    if (rect.right - rect.left < DRAG_START && rect.bottom - rect.top < DRAG_START) return [];
    const corners = [
      { x: rect.left, y: rect.top },
      { x: rect.right, y: rect.top },
      { x: rect.right, y: rect.bottom },
      { x: rect.left, y: rect.bottom },
    ];
    // Half a px round it, so a box with no height or width still has an inside for a curve.
    const round = [
      { x: rect.left - 0.5, y: rect.top - 0.5 },
      { x: rect.right + 0.5, y: rect.top - 0.5 },
      { x: rect.right + 0.5, y: rect.bottom + 0.5 },
      { x: rect.left - 0.5, y: rect.bottom + 0.5 },
    ];
    const touches = (shape: PlacedShape) =>
      shape.lines.some(([a, b]) => segmentTouchesRect(a, b, rect)) ||
      shape.looks.some((look) => segmentTouchesRect(look.a, look.b, rect)) ||
      shape.arcs.some((arc) => partsWithin(arc, round).length > 0) ||
      shape.paths.some((path) =>
        segmentsOf(path).some(([a, b]) => segmentTouchesRect(a, b, rect)),
      ) ||
      shape.bodies.some(
        (body) =>
          segmentsOf({ points: body.points, closed: true }).some(([a, b]) =>
            segmentTouchesRect(a, b, rect),
          ) || corners.some((corner) => insidePolygon(corner, body.points)),
      ) ||
      shape.handles.some((handle) => insideRect(handle, rect)) ||
      // A Text's box is its body (D5a).
      (shape.field?.box ? rectsMeet(shape.field.box, rect) : false) ||
      // A note's line, dot and solid parts (D5b).
      (shape.note ? noteTouches(shape.note, rect) : false) ||
      // A Table's grid, a Signpost's pole and label (D5c).
      (shape.table ? rectsMeet(shape.table.box, rect) : false) ||
      (shape.signpost ? signpostTouches(shape.signpost, rect) : false) ||
      // An emoji's or an icon's box (D5d1), an Image's (D5d2).
      (shape.glyph ? glyphTouches(shape.glyph, rect) : false) ||
      (shape.image ? rectsMeet(shape.image.box, rect) : false) ||
      // An Elliott wave's labels, all that shows of one with its lines off (D8b; ours, §11).
      (isElliottTool(shape.drawing.tool) &&
        shape.labels.some((label) => rectsMeet(fieldRect(label), rect))) ||
      // A cycle's lines (D8c).
      (shape.cycle !== null && cycleTouches(shape.cycle, rect)) ||
      // A position's box (D9a).
      (shape.position !== null && rectsMeet(shape.position.box, rect)) ||
      // A forecast's curve or labels, a pattern's bars, a feed's candles or lines, a Sector (D9b).
      (shape.forecasting !== null && forecastingTouches(shape.forecasting, rect)) ||
      // A VWAP's lines, a profile's rows or lines (D9c).
      (shape.volume !== null && volumeTouches(shape.volume, rect)) ||
      (shape.fillsTakeClicks &&
        shape.fills.some((fill) => corners.some((corner) => insidePolygon(corner, fill.points))));
    return this.shapes(box.pane)
      .filter((shape) => shape.drawing.id !== PREVIEW_ID && touches(shape))
      .map((shape) => shape.drawing.id);
  }

  private setSelection(ids: string[]): void {
    const same =
      ids.length === this.selected.length && ids.every((id, i) => id === this.selected[i]);
    if (same) return;
    this.selected = ids;
    this.hoverText = false;
    // A Table's cell stays picked only while it's selected alone (D5c).
    const picked = this.picked;
    if (picked && !(ids.length === 1 && ids[0] === picked.id)) this.setPicked(null, null);
    this.events.onSelect?.(ids.slice());
  }

  /**
   * Typing starts or stops in a drawing (D5a): its field is laid out again, a blank line kept as
   * typed while it's typed in. A Fib tool's level typed in is one of its style's (D7a).
   */
  private setTyping(id: string | null, level: number | null = null): void {
    if (id === this.typing && level === this.typedLevel) return;
    this.typing = id;
    this.typedLevel = level;
    this.drawnCache.clear();
    this.shapeCache.clear();
  }

  /**
   * A Table's cell picked, or none (D5c): its grid is laid out again, the cell typed in having a
   * line to type on while it's empty.
   */
  private setPicked(id: string | null, cell: TableCell | null): void {
    const before = this.picked;
    const next = id !== null && cell !== null ? { id, cell } : null;
    if (before?.id === next?.id && sameCell(before?.cell ?? null, next?.cell ?? null)) return;
    this.picked = next;
    this.drawnCache.clear();
    this.shapeCache.clear();
  }

  /** The shape of a drawing on a pane, as shown now. */
  private shapeOn(pane: number, id: string): PlacedShape | undefined {
    return this.shapes(pane).find((item) => item.drawing.id === id);
  }

  /** A Table selected, free to change: its borders size its rows and columns (D5c). */
  private resizable(drawing: Drawing): boolean {
    const { settings } = this;
    return (
      this.selected.includes(drawing.id) &&
      !drawing.locked &&
      !settings.lockAll &&
      settings.tool === null &&
      settings.cursor !== 'eraser'
    );
  }

  /**
   * Its text can be typed on the chart now (D5a): a tool that types, selected alone, free to
   * change (not locked, nor every drawing), with no tool chosen and not the eraser. A Fib tool's
   * levels only while its Text shows (ours, provisional §11; D7a).
   */
  private typeable(drawing: Drawing): boolean {
    const { settings } = this;
    const options = TOOL_OPTIONS[drawing.tool];
    return (
      options.typing &&
      (!options.levelText || drawing.style.fib.showText) &&
      this.selected.length === 1 &&
      this.selected[0] === drawing.id &&
      !drawing.locked &&
      !settings.lockAll &&
      !settings.hideAll &&
      settings.tool === null &&
      settings.cursor !== 'eraser'
    );
  }

  /** The pointer is on the text a click types in, of this drawing, on the pane it's over (D5a). */
  private onTypingField(id: string, input: PointerInput): boolean {
    const shape = this.shapeOn(input.pane, id);
    if (!shape || !this.typeable(shape.drawing)) return false;
    const at = { x: input.x, y: input.y };
    return shape.levels ? this.levelAt(shape, at)?.text === true : this.onTextOf(shape, at);
  }

  /** The level under the pointer of a Fib tool that can be typed on now, or null (D7a). */
  private levelUnder(id: string, input: PointerInput): { index: number; text: boolean } | null {
    const shape = this.shapeOn(input.pane, id);
    if (!shape?.levels || !this.typeable(shape.drawing)) return null;
    return this.levelAt(shape, { x: input.x, y: input.y });
  }

  /**
   * The level of a Fib tool nearest a point within reach of its line, or in the box of its text or
   * its "+ Add text" (`text`, where a click types): levels a few pixels apart overlap each other's
   * texts, so each is as far as its line or its text's middle is (ours, provisional §11; D7a).
   */
  private levelAt(shape: PlacedShape, at: Pt): { index: number; text: boolean } | null {
    let best: { index: number; text: boolean; distance: number } | null = null;
    const take = (index: number, text: boolean, distance: number) => {
      if (!best || distance < best.distance) best = { index, text, distance };
    };
    for (const level of shape.levels ?? []) {
      const field = (this.addLevelText(shape, level) ?? level.texts).text;
      if (field && onField(field, at)) {
        take(level.index, true, Math.abs(field.top + field.height / 2 - at.y));
      }
      const line = shape.looks.find((look) => look.level === level.index);
      if (!line) continue;
      const distance = distanceToSegment(at, line.a, line.b);
      if (distance <= LINE_HIT + line.width / 2) take(level.index, false, distance);
    }
    return best;
  }

  /**
   * What a level with no text writes with "+ Add text" where its text would be (D7a): null for
   * one with a text, or typed in, or while the tool can't be typed on.
   */
  private addLevelText(shape: PlacedShape, level: PlacedLevel): LevelTexts | null {
    const { drawing } = shape;
    if (!this.typeable(drawing) || this.typingLevel(drawing.id) === level.index) return null;
    if (!isBlank(drawing.style.levels[level.index]?.text ?? '')) return null;
    const text = { value: PLUS_ADD_TEXT, placeholder: true, exact: false };
    return this.layLevel(shape, level, level.label, text);
  }

  /** A level's label and a text laid out on its pane (D7a, fibs.ts). */
  private layLevel(
    shape: PlacedShape,
    level: FibLevel,
    label: string,
    text: LevelText | null,
  ): LevelTexts {
    const { fib } = shape.drawing.style;
    return levelTexts(level, label, text, fib, shape.size.width, this.family(), this.measure);
  }

  /**
   * On a drawing's text (D5a): a Text's box, a shape's text, or a selected shape's "+ Add text";
   * a Table's cells, a Signpost's label, which its text is centred in, narrower than the field
   * typed in (D5c).
   */
  private onTextOf(shape: PlacedShape, at: Pt): boolean {
    if (shape.table) return cellAt(shape.table, at) !== null;
    if (shape.signpost) return onBody(shape.signpost.label, at);
    // A Fib tool's levels' texts, and the "+ Add text" of one that can be typed on (D7a).
    if (shape.levels) {
      return this.typeable(shape.drawing)
        ? this.levelAt(shape, at)?.text === true
        : shape.levels.some(({ texts }) => texts.text !== null && onField(texts.text, at));
    }
    const field = shape.field ?? this.addTextField(shape);
    return field !== null && onField(field, at);
  }

  /** On a note (D5b): its line, its dot or a solid part; a Pin's text box too, while it shows. */
  private onNoteOf(shape: PlacedShape, at: Pt): boolean {
    if (!shape.note) return false;
    if (onNote(shape.note, at)) return true;
    const tip = this.pinTip(shape);
    return tip !== null && onBody(tip.body, at);
  }

  /** The chart's font family, the drawings' text's. */
  private family(): string {
    return this.host.fontFamily ?? 'sans-serif';
  }

  /**
   * A rectangle's, circle's, ellipse's or line's field for a text (D5a, typing on lines): its
   * own, or a placeholder's, laid out as its text would be. Null for a blank text, or for a
   * drawing that has no such text (a channel's is the layer's to lay out).
   */
  private shapeField(shape: PlacedShape, value: string, placeholder: boolean): TextField | null {
    const { drawing, frame } = shape;
    const options = TOOL_OPTIONS[drawing.tool];
    const place = options.textPlace;
    const exact = this.typing === drawing.id;
    let field: TextField | null = null;
    if (place === 'line' && options.typing) field = this.lineField(shape, value, exact);
    else if (frame && (place === 'box' || place === 'centre')) {
      field = shapeTextField(
        frame,
        drawing.style.text,
        place,
        this.family(),
        this.measure,
        value,
        exact,
      );
    }
    return field && placeholder ? { ...field, placeholder: true } : field;
  }

  /**
   * A line's text field on its own pane (typing on lines), as the layer laid its text out before
   * (the capture's layouts): a horizontal line's along the pane, a horizontal ray's from its
   * point, each 3 px in from its ends; a vertical line's along it or level (its Text orientation);
   * a two-point line's between its points, whatever it's extended by.
   */
  private lineField(shape: PlacedShape, value: string, exact: boolean): TextField | null {
    const { drawing, segment, size } = shape;
    if (!shape.own) return null;
    const { text } = drawing.style;
    const [point] = shape.points;
    const family = this.family();
    switch (drawing.tool) {
      case 'horizontal-line':
      case 'horizontal-ray': {
        if (!point) return null;
        const from = drawing.tool === 'horizontal-ray' ? point.x : 0;
        return lineTextField(
          { x: from, y: point.y },
          { x: size.width, y: point.y },
          text,
          text.alignH,
          SIDE_OF[text.alignV],
          family,
          this.measure,
          H_TEXT_INSET,
          value,
          exact,
        );
      }
      case 'vertical-line':
        if (!point) return null;
        return verticalLineTextField(
          point.x,
          size.height,
          text,
          family,
          this.measure,
          value,
          exact,
        );
      default:
        if (!segment) return null;
        return lineTextField(
          segment[0],
          segment[1],
          text,
          text.alignH,
          SIDE_OF[text.alignV],
          family,
          this.measure,
          text.size / 3,
          value,
          exact,
        );
    }
  }

  /**
   * A line's field as it's drawn (typing on lines): its text's, or while an empty one is typed
   * in, the "Add text" the field shows, which the line is left out round as TradingView's is
   * (its GIFs of typing on a horizontal and a vertical line, November 2024).
   */
  private lineTextOf(shape: PlacedShape): TextField | null {
    const { drawing } = shape;
    if (!TOOL_OPTIONS[drawing.tool].text) return null;
    const { value } = drawing.style.text;
    if (this.typing === drawing.id && value === '') return this.shapeField(shape, ADD_TEXT, true);
    return this.shapeField(shape, value, false);
  }

  /** True when the hovered drawing or handle changed. */
  private setHover(id: string | null, handle: { id: string; point: number } | null): boolean {
    const before = this.hoverHandle;
    const same = id === this.hover && before?.id === handle?.id && before?.point === handle?.point;
    this.hover = id;
    this.hoverHandle = handle;
    return !same;
  }

  private edit(next: Drawing[]): void {
    this.drawings = next;
    this.events.onEdit?.(next.slice());
    this.update();
  }

  /** The drawings to show now: hidden ones and those off on this interval left out. */
  private shown(): Drawing[] {
    const resolution = this.host.resolution();
    const visible = (drawing: Drawing) =>
      !drawing.hidden && (!resolution || visibleOn(drawing.visibility, resolution));
    const list = this.settings.hideAll ? [] : this.drawings.filter(visible);
    const drag = this.drag;
    let shown = list;
    if (drag?.moved && drag.current.length > 0) {
      if (drag.cloneIds) {
        shown = [...list, ...drag.current];
      } else {
        const moved = new Map(drag.current.map((drawing) => [drawing.id, drawing]));
        shown = list.map((item) => moved.get(item.id) ?? item);
      }
    }
    if (this.placing) {
      shown = [...shown, this.preview(this.placing)];
    }
    return shown;
  }

  /**
   * The drawing being placed, as it would be: a three-point tool shows only its first line, in
   * its look, until its second point is down (the third would only echo the second; ours); a chart
   * pattern and an Elliott wave show what their points so far make (D8a, D8b). A cycle has two
   * points, so it shows whole from its first click: Cyclic lines a line there (D8c).
   */
  private preview(placing: Placing): Drawing {
    const { tool, points, key, index } = placing;
    // A curve shows whole as its second end follows the pointer, its bend worked out (D4a).
    if (tool === 'curve' || tool === 'double-curve') {
      const whole = this.completedShape(tool, placing.pane, points.slice(0, 2));
      if (whole) return this.newOf(PREVIEW_ID, tool, whole, key);
    }
    // A Signpost shows on its bar, its label where the pointer is (D5c).
    if (tool === 'signpost') {
      return (
        this.signpostPlaced(placing, PREVIEW_ID) ??
        this.newOf(PREVIEW_ID, tool, points.slice(0, 1), key)
      );
    }
    // A position shows whole from its press (D9a).
    if (isPositionTool(tool)) {
      return this.newOf(PREVIEW_ID, tool, this.positionPlaced(placing, tool), key);
    }
    // A Bars pattern shows only where its bars will come from (D9b): it has none until it's placed.
    if (index >= points.length - 1) {
      return this.ghosted(this.newOf(PREVIEW_ID, tool, points, key), placing);
    }
    // A Fib tool's first line in its own look (fibs.ts, fibTime.ts, pitchfan.ts, fibRound.ts). The
    // Gann tools have two points, so they show whole from their first click, as TradingView's do
    // (a video's stills of a square being placed, April 2026; D7e).
    if (isFibTool(tool)) return this.newOf(PREVIEW_ID, tool, points.slice(0, 2), key);
    // A chart pattern shows all its points so far make, the pointer's among them (TradingView's
    // videos of an XABCD pattern, a Triangle pattern and a Head and shoulders being placed; D8a),
    // and so does an Elliott wave (D8b).
    if (isPatternGroupTool(tool)) {
      return this.newOf(PREVIEW_ID, tool, points.slice(0, index + 1), key);
    }
    const first = newDrawing(PREVIEW_ID, 'trend-line', points.slice(0, 2), key);
    const look = this.events.styleOf?.(tool) ?? defaultDrawingStyle(tool);
    first.style.color = look.color;
    first.style.width = look.width;
    first.style.lineStyle = look.lineStyle;
    return first;
  }

  private shapeOf(drawing: Drawing, pane: number, size: Size, own: boolean): PlacedShape | null {
    const { style } = drawing;
    const points: (Pt | null)[] = drawing.points.map((point) => {
      const x = this.timeToX(point.time);
      const y = own ? this.host.priceToY(pane, point.price) : 0;
      return x === null || y === null ? null : { x, y };
    });
    const shape: PlacedShape = {
      drawing,
      points,
      segment: null,
      lines: [],
      looks: [],
      arcs: [],
      fills: [],
      fillsTakeClicks: false,
      arrows: [],
      paths: [],
      bodies: [],
      handles: [],
      frame: null,
      field: null,
      label: null,
      note: null,
      table: null,
      signpost: null,
      glyph: null,
      image: null,
      range: null,
      levels: null,
      steps: null,
      labels: [],
      startLabel: null,
      cycle: null,
      position: null,
      forecasting: null,
      volume: null,
      ownPrices: [],
      axis: drawing.points.map((point, i) => ({
        x: points[i]?.x ?? null,
        y: own ? (points[i]?.y ?? null) : null,
        price: point.price,
        time: point.time,
      })),
      axisLabels: true,
      own,
      pane,
      size,
    };
    // The Arrow is the trend line in all but its menu (D4c): drawn as the line tools are, below.
    const { tool } = drawing;
    if (tool === 'text') return own ? this.textShape(shape) : null;
    if (tool === 'table') return own ? this.tableShape(shape) : null;
    if (tool === 'signpost') return own ? this.signpostShape(shape) : null;
    if (isIconTool(tool)) return own ? this.glyphShape(shape) : null;
    if (tool === 'image') return own ? this.imageShape(shape) : null;
    if (isNoteTool(tool)) return own ? this.noteShape(shape, tool) : null;
    if (isMeasurerTool(tool)) return own ? this.rangeShape(shape) : null;
    if (isFibTool(tool)) return own ? this.fibShape(shape, tool) : null;
    if (isGannTool(tool)) return own ? this.gannShape(shape, tool) : null;
    if (isCycleTool(tool)) return own ? this.cycleShape(shape, tool) : null;
    if (isPositionTool(tool)) return own ? this.positionShape(shape, tool) : null;
    if (isForecastingTool(tool)) return own ? this.forecastingShape(shape, tool) : null;
    if (isVolumeTool(tool)) return own ? this.volumeShape(shape, tool) : null;
    if (isPatternGroupTool(tool)) return own ? this.patternShape(shape, tool) : null;
    if (isGeometricTool(tool) && !isLineTool(tool)) {
      return own ? this.shapeToolShape(shape, tool) : null;
    }
    if (TOOL_POINTS[drawing.tool] === 3 || drawing.tool === 'regression-trend') {
      return own ? this.partsShape(shape) : null;
    }
    const first = drawing.points[0];
    if (!first) return null;
    const x0 = this.timeToX(first.time);
    const y0 = own ? this.host.priceToY(pane, first.price) : null;
    const across = (x: number) =>
      shape.lines.push([
        { x, y: -EDGE },
        { x, y: size.height + EDGE },
      ]);
    const along = (from: number, y: number) =>
      shape.lines.push([
        { x: from, y },
        { x: size.width + EDGE, y },
      ]);
    switch (drawing.tool) {
      case 'horizontal-line': {
        if (y0 === null) return null;
        along(-EDGE, y0);
        shape.handles.push({ x: size.width * SIDE_HANDLE, y: y0, point: 0, square: true });
        shape.field = this.lineTextOf(shape);
        return shape;
      }
      case 'horizontal-ray': {
        if (y0 === null || x0 === null) return null;
        along(x0, y0);
        shape.handles.push({ x: x0, y: y0, point: 0, square: false });
        shape.field = this.lineTextOf(shape);
        return shape;
      }
      case 'vertical-line': {
        if (x0 === null) return null;
        across(x0);
        if (own) {
          shape.handles.push({ x: x0, y: size.height * SIDE_HANDLE, point: 0, square: true });
          shape.field = this.lineTextOf(shape);
        }
        return shape;
      }
      case 'cross-line': {
        if (x0 === null) return null;
        across(x0);
        if (own && y0 !== null) {
          along(-EDGE, y0);
          shape.handles.push({ x: x0, y: y0, point: 0, square: false });
        }
        return shape;
      }
      default: {
        const [a, b] = points;
        if (!own || !a || !b) return null;
        shape.segment = [a, b];
        shape.handles.push({ ...a, point: 0, square: false }, { ...b, point: 1, square: false });
        const segment = lineSegment(a, b, style.extendLeft, style.extendRight, size);
        if (segment) shape.lines.push(segment);
        // An end's arrow stays at its point when the line extends past it, as TradingView's
        // (its image of an extended Arrow, September 2025; D4c).
        const ends = drawing.tool !== 'trend-angle';
        if (ends && style.leftEnd === 'arrow') shape.arrows.push([a, b]);
        if (ends && style.rightEnd === 'arrow') shape.arrows.push([b, a]);
        shape.field = this.lineTextOf(shape);
        return shape;
      }
    }
  }

  /** A channel's, pitchfork's or regression trend's shape on its own pane. */
  private partsShape(shape: PlacedShape): PlacedShape | null {
    const { drawing, size } = shape;
    if (drawing.tool === 'regression-trend') return this.regressionShape(shape);
    if (shape.points.some((point) => point === null)) return null;
    const points = shape.points as Pt[];
    const { style } = drawing;
    let parts: ShapeParts | null = null;
    switch (drawing.tool) {
      case 'parallel-channel':
        parts = parallelChannel(points, style, size);
        break;
      case 'flat-top-bottom':
        parts = flatTopBottom(points, style, size);
        break;
      case 'disjoint-channel':
        parts = disjointChannel(points, style, size);
        break;
      default:
        if (isPitchforkTool(drawing.tool)) parts = pitchfork(drawing.tool, points, style, size);
    }
    if (!parts) return null;
    this.takeParts(shape, parts);
    shape.axis = this.axisOf(shape, parts);
    // A flat top/bottom's and disjoint channel's ends: arrows on both lines where they stop.
    if (drawing.tool === 'flat-top-bottom' || drawing.tool === 'disjoint-channel') {
      const handle = (n: number) => parts.handles.find((item) => item.point === n);
      const flat = drawing.tool === 'flat-top-bottom';
      const start = handle(flat ? 2 : 3);
      const end = handle(flat ? 3 : 2);
      const [a, b] = points;
      for (const [from, to] of [
        [a, b],
        [start, end],
      ]) {
        if (!from || !to) continue;
        // At its points when the lines extend, as a line's (D4c; provisional §11).
        if (style.leftEnd === 'arrow') shape.arrows.push([from, to]);
        if (style.rightEnd === 'arrow') shape.arrows.push([to, from]);
      }
    }
    return shape;
  }

  /**
   * A measurer on its own pane (D6a, ranges.ts): its lines, background and arrows; its text in
   * the middle of its box, which its middle lines leave room for (the capture's: its lines cut
   * round the text, provisional §11); the box its points make, for the layer's label.
   */
  private rangeShape(shape: PlacedShape): PlacedShape | null {
    const { drawing, size } = shape;
    const { measures } = TOOL_OPTIONS[drawing.tool];
    const [a, b] = shape.points;
    if (!measures || !a || !b) return null;
    const parts = rangeParts(measures, a, b, drawing.style, size);
    this.takeParts(shape, parts);
    shape.field = this.shapeField(shape, drawing.style.text.value, false);
    const { field } = shape;
    const around: Rect | null = field
      ? {
          left: field.left - field.size / 3,
          top: field.top - field.size / 3,
          right: field.left + field.width + field.size / 3,
          bottom: field.top + field.height + field.size / 3,
        }
      : null;
    for (const middle of parts.middles) {
      shape.lines.push(...(around ? cutAround(middle, around) : [middle]));
    }
    shape.range = { measures, box: rectOf(a, b) };
    return shape;
  }

  /**
   * A Fib tool on its own pane (D7a, D7c, D7d). It marks its points on the axes while selected.
   * With its points still in one place as it's placed, only its handles.
   */
  private fibShape(shape: PlacedShape, tool: FibTool): PlacedShape | null {
    const { drawing } = shape;
    const points = shape.points.filter((point) => point !== null);
    if (points.length < 2 || points.length < shape.points.length) return null;
    if (drawing.id === PREVIEW_ID && degenerate(tool, drawing.points)) {
      shape.handles = points.map((at, point) => ({ ...at, point, square: false }));
      return shape;
    }
    if (isFibPriceTool(tool)) return this.fibPriceShape(shape, tool, points);
    if (isFibTimeTool(tool)) return this.fibTimeShape(shape, tool, points);
    if (isFibRoundTool(tool)) return this.fibRoundShape(shape, tool, points);
    const { style, points: anchors } = drawing;
    const parts =
      tool === 'pitchfan'
        ? pitchfan(points, style, shape.size)
        : fibFan(
            points,
            anchors.map((point) => point.price),
            anchors.map((point) => this.logicalOf(point.time)),
            style,
            shape.size,
            this.priceScale(shape.pane),
            (bar) => this.host.logicalToX(bar),
            this.family(),
            this.measure,
          );
    if (!parts) return null;
    this.takeParts(shape, parts);
    return shape;
  }

  /**
   * A Gann tool on its own pane (D7e; gannBox.ts, gannSquare.ts, gannFan.ts): it marks its two
   * points on the axes while selected. With both still in one place as it's placed, only its
   * handles.
   */
  private gannShape(shape: PlacedShape, tool: GannTool): PlacedShape | null {
    const { drawing, pane, size } = shape;
    const [a, b] = shape.points;
    if (!a || !b) return null;
    const points = [a, b];
    if (drawing.id === PREVIEW_ID && degenerate(tool, drawing.points)) {
      shape.handles = points.map((at, point) => ({ ...at, point, square: false }));
      return shape;
    }
    const { style } = drawing;
    const family = this.family();
    let parts: ShapeParts | null;
    if (tool === 'gann-fan') parts = gannFan(points, style, size, family, this.measure);
    else if (tool === 'gann-box') {
      parts = gannBox(
        points,
        drawing.points.map((point) => point.price),
        drawing.points.map((point) => this.logicalOf(point.time)),
        style,
        size,
        this.priceScale(pane),
        (bar) => this.host.logicalToX(bar),
        family,
        this.measure,
      );
    } else {
      const metrics = tool === 'gann-square' ? this.gannMetrics(drawing, pane) : null;
      parts = gannSquare(tool, points, metrics, style, size, family, this.measure);
    }
    if (!parts) return null;
    this.takeParts(shape, parts);
    return shape;
  }

  /**
   * A chart pattern (D8a, patterns.ts) or an Elliott wave (D8b, waves.ts) on its own pane: it marks
   * each of its points on the axes while selected. With them all still in one place as it's placed,
   * only its handles.
   */
  private patternShape(
    shape: PlacedShape,
    tool: Exclude<PatternGroupTool, CycleTool>,
  ): PlacedShape | null {
    if (shape.points.some((point) => point === null)) return null;
    const points = shape.points as Pt[];
    const { drawing, size } = shape;
    if (drawing.id === PREVIEW_ID && degenerate(tool, drawing.points)) {
      shape.handles = points.map((at, point) => ({ ...at, point, square: false }));
      return shape;
    }
    const place = {
      points,
      prices: drawing.points.map((point) => point.price),
      style: drawing.style,
      size,
      family: this.family(),
      measure: this.measure,
    };
    const parts = isElliottTool(tool) ? waveParts(tool, place) : patternParts(tool, place);
    if (!parts) return null;
    this.takeParts(shape, parts);
    return shape;
  }

  /**
   * A cycle (D8c, cycles.ts) on its own pane. Each of its points is on a whole bar, as every line
   * of TradingView's is (measured, §4.56): the bar that holds it, on a longer interval, so its
   * steps are whole bars there too (ours, provisional §11). With both points on one bar only its
   * handles show, but for Cyclic lines' one line.
   */
  private cycleShape(shape: PlacedShape, tool: CycleTool): PlacedShape | null {
    const { drawing, size } = shape;
    const points: Pt[] = [];
    drawing.points.forEach((point, i) => {
      const x = this.barToX(point.time);
      const y = shape.points[i]?.y;
      if (x !== null && y !== undefined) points.push({ x, y });
    });
    if (points.length < drawing.points.length) return null;
    shape.points = points;
    shape.handles = points.map((at, point) => ({ ...at, point, square: false }));
    shape.axis = shape.axis.map((mark, i) => ({ ...mark, x: points[i]?.x ?? null }));
    shape.cycle = cycleParts(tool, points, drawing.style, size);
    return shape;
  }

  /**
   * A position (D9a, positions.ts) on the price pane: its two zones, its trade's run over its
   * bars, its labels, its handles where TradingView's are (its entry's a circle, the levels' and
   * the right side's squares), and its three prices on the axis in their own colors.
   */
  private positionShape(shape: PlacedShape, tool: PositionTool): PlacedShape | null {
    const { drawing, pane } = shape;
    const { style } = drawing;
    const levels = positionLevels(drawing.points);
    const [entry, right, target, stop] = shape.points;
    if (!levels || !entry || !right || !target || !stop) return null;
    const long = tool === 'long-position';
    const settings = style.position;
    const run = this.positionRunOf(drawing, levels, long);
    const move = positionMove(run, long, levels.entry);
    const sums = positionSums({
      long,
      levels,
      settings,
      tick: this.tickOf(pane),
      rate: this.host.accountRate ? this.host.accountRate(settings.currency) : 1,
    });
    const texts = positionTexts({
      sums,
      move,
      closed: run?.exit != null,
      settings,
      price: (value) => this.priceText(pane, value),
      shares: this.host.wholeShares?.() ?? false,
    });
    const parts = positionParts(
      {
        long,
        left: entry.x,
        right: right.x,
        y: { entry: entry.y, target: target.y, stop: stop.y },
        run: this.runPlace(run, pane, entry.x),
      },
      { settings, color: style.color, width: style.width, text: style.text, family: this.family() },
      texts,
      move,
      this.measure,
    );
    shape.position = parts;
    const { box } = parts;
    const across = (y: number): [Pt, Pt] => [
      { x: box.left, y },
      { x: box.right, y },
    ];
    // Its lines and its box take the pointer; `drawPosition` paints them.
    shape.lines = [across(entry.y), across(target.y), across(stop.y)];
    if (parts.path) shape.lines.push(parts.path);
    const corners = [
      { x: box.left, y: box.top },
      { x: box.right, y: box.top },
      { x: box.right, y: box.bottom },
      { x: box.left, y: box.bottom },
    ];
    shape.fills = [{ points: corners, color: settings.profitColor, opacity: 1 }];
    shape.fillsTakeClicks = true;
    shape.handles = [
      { ...entry, point: 0, square: false },
      { ...right, point: 1, square: true },
      { ...target, point: 2, square: true },
      { ...stop, point: 3, square: true },
    ];
    const [start, end] = drawing.points as [DrawingPoint, DrawingPoint];
    shape.axis = [
      { x: entry.x, y: entry.y, price: levels.entry, time: start.time, color: opaque(style.color) },
      { x: right.x, y: null, price: levels.entry, time: end.time },
      {
        x: null,
        y: target.y,
        price: levels.target,
        time: start.time,
        color: opaque(settings.profitColor),
      },
      {
        x: null,
        y: stop.y,
        price: levels.stop,
        time: start.time,
        color: opaque(settings.stopColor),
      },
    ];
    return shape;
  }

  /**
   * A Position forecast, a Bars pattern, a Ghost feed or a Sector (D9b) on its own pane, each laid
   * out by its own module. With its points still in one place as it's placed, only its handles.
   */
  private forecastingShape(
    shape: PlacedShape,
    tool: Exclude<ForecastingTool, PositionTool>,
  ): PlacedShape | null {
    if (shape.points.some((point) => point === null)) return null;
    const points = shape.points as Pt[];
    const { drawing, size } = shape;
    shape.handles = points.map((at, point) => ({ ...at, point, square: false }));
    // A Ghost feed's points show on the axes as the band they span (its Help Center's images).
    if (tool === 'ghost-feed') shape.axisLabels = false;
    const pattern = tool === 'bars-pattern';
    if (!pattern && drawing.id === PREVIEW_ID && degenerate(tool, drawing.points)) return shape;
    if (tool === 'position-forecast') return this.forecastShape(shape, points);
    if (tool === 'ghost-feed') return this.ghostShape(shape, points);
    if (pattern) return this.barsPatternShape(shape, points);
    const [p1, p2, p3] = points;
    if (!p1 || !p2 || !p3) return null;
    const parts = sectorParts([p1, p2, p3], drawing.style, size, this.barSpacing());
    shape.forecasting = parts;
    shape.handles = parts.points.map((at, point) => ({ ...at, point, square: false }));
    return shape;
  }

  /** A Position forecast (forecast.ts), with its result once its target date has a bar. */
  private forecastShape(shape: PlacedShape, points: readonly Pt[]): PlacedShape | null {
    const { drawing, pane, size } = shape;
    const [from, to] = points;
    const [source, target] = drawing.points;
    if (!from || !to || !source || !target) return null;
    const price = (value: number) => this.priceText(pane, value);
    // A stock under a dollar has four decimals on TradingView, and a change of less than one too:
    // "0.0694 (0.49%)" between 14.24 and 14.31 (INR, a video's still of January 2026; §4.59).
    const stock = this.host.wholeShares?.() ?? false;
    const changed = (value: number) =>
      stock && Math.abs(value) < 1 ? formatPrice(value, 4) : price(value);
    const date = (time: number, spaces: number) =>
      this.host.dateText?.(time, spaces) ?? String(time);
    shape.forecasting = forecastParts(
      {
        points: [from, to],
        anchors: [source, target],
        close: this.closeOn(target.time),
        size,
        style: drawing.style,
        family: this.family(),
        measure: this.measure,
      },
      forecastWords(source, target, price, changed, date),
    );
    return shape;
  }

  /**
   * The close of the bar that holds a time, as a longer interval's holds a shorter one's; for a time
   * in hours with no bar, as a stock's closed ones, the first bar after it, never one before its
   * date. Null while there's no such bar, ahead of the last or before the first.
   */
  private closeOn(time: number): number | null {
    const { times } = this.timeMap();
    const first = times[0];
    if (first === undefined || time < first) return null;
    const bar = wholeBar(this.logicalOf(time), Math.floor);
    const start = times[bar];
    if (start === undefined) return null;
    const resolution = this.host.resolution();
    const long = resolution && resolutionDurationMs(resolution);
    const past = long !== null && time >= start + long / 1000;
    return this.host.bars()[past ? bar + 1 : bar]?.close ?? null;
  }

  /** A Bars pattern (barsPattern.ts), or the guides it's placed by while it has no bars yet. */
  private barsPatternShape(shape: PlacedShape, points: readonly Pt[]): PlacedShape | null {
    const { drawing, pane, size } = shape;
    const { style, bars } = drawing;
    const [from, to] = points;
    const [first, last] = drawing.points;
    if (!from || !to || !first || !last) return null;
    shape.forecasting = bars
      ? barsPatternParts({
          bars,
          settings: style.pattern,
          x: [from.x, to.x],
          prices: [first.price, last.price],
          yOf: (price) => this.host.priceToY(pane, price),
          log: this.host.isLog?.(pane) ?? false,
          color: style.color,
          size,
        })
      : patternGuides(points, style.color, size);
    return shape;
  }

  /** A Ghost feed (ghostFeed.ts): its candles from its seed, along the lines between its points. */
  private ghostShape(shape: PlacedShape, points: readonly Pt[]): PlacedShape {
    const { drawing, pane, size } = shape;
    const { style } = drawing;
    shape.forecasting = ghostParts({
      points,
      bars: drawing.points.map((point) => this.logicalOf(point.time)),
      seed: drawing.seed ?? 0,
      settings: style.ghost,
      transparency: style.transparency,
      color: style.color,
      width: style.width,
      tick: this.tickOf(pane),
      xOf: (bar) => this.host.logicalToX(bar),
      yOf: (price) => this.host.priceToY(pane, price),
      priceOf: (y) => this.host.yToPrice(pane, y),
      spacing: this.barSpacing(),
      size,
    });
    return shape;
  }

  /**
   * An Anchored VWAP or a volume profile (D9c), worked out from every bar of its stretch, or the
   * lines of one that can't be: while it's placed, while bars of it are still to come, past the
   * last bar, and on a symbol with no volume.
   */
  private volumeShape(shape: PlacedShape, tool: VolumeTool): PlacedShape | null {
    const { drawing, size } = shape;
    if (drawing.id !== PREVIEW_ID && (this.host.hasVolume?.() ?? true)) {
      const made = tool === 'anchored-vwap' ? this.vwapShape(shape) : this.profileShape(shape);
      if (made) return made;
    }
    const points = shape.points.filter((point): point is Pt => point !== null);
    if (points.length === 0) return null;
    shape.volume = waitingParts(points, size);
    shape.points.forEach((at, point) => {
      if (at) shape.handles.push({ ...at, point, square: false });
    });
    return shape;
  }

  /** An Anchored VWAP (vwapLines.ts), from its anchor's bar on. */
  private vwapShape(shape: PlacedShape): PlacedShape | null {
    const { drawing, pane } = shape;
    const { style } = drawing;
    const [point] = drawing.points;
    const from = point ? this.volumeBar(point.time) : null;
    if (from === null || !style.vwap) return null;
    const { source, priceLabel } = style.vwap;
    const bars = this.host.bars();
    const run = vwapRun(bars, from, source, this.vwaps.get(drawing.id) ?? null);
    if (!run) return null;
    this.vwaps.set(drawing.id, run);
    const parts = vwapParts({
      run,
      settings: style.vwap,
      style,
      view: this.barsInView(shape.size),
      xOf: (bar) => this.host.logicalToX(bar),
      yOf: (price) => this.host.priceToY(pane, price),
      ringBars: (first, last) => this.host.ringBars?.(first, last) ?? [],
    });
    if (!parts) return null;
    shape.volume = parts;
    const { anchor, last } = parts;
    shape.handles = [{ ...anchor, point: 0, square: false }];
    const time = this.timeMap().times[from] as number;
    shape.axis = [{ ...anchor, price: run.mean[0] as number, time }];
    if (priceLabel && last) shape.ownPrices = [{ ...last, color: style.color }];
    return shape;
  }

  /** A volume profile (profileRows.ts), once its stretch's bars are in. */
  private profileShape(shape: PlacedShape): PlacedShape | null {
    const { drawing, pane, size } = shape;
    const { id, tool, style } = drawing;
    const settings = style.profile;
    const ends = this.profileEnds(drawing);
    const feed = ends && this.host.profileFeed?.()?.bars(id);
    if (!settings || !ends || !feed) return null;
    const stretch = {
      id,
      own: this.host.bars().slice(ends.from, ends.to + 1),
      feed,
      chart: this.barsVersion,
      settings,
      tick: this.tickOf(pane),
    };
    const profile = this.profiles.profile(stretch);
    const xOf = (bar: number) => this.host.logicalToX(bar);
    const first = xOf(Math.min(...ends.points, ends.from));
    const last = xOf(ends.right);
    if (!profile || first === null || last === null) return null;
    const developed = settings.developingPoc.visible || settings.developingArea.visible;
    const lines = developed ? this.profiles.developing(stretch) : null;
    const anchored = tool === 'anchored-profile';
    const points = ends.points.map(xOf).filter((x) => x !== null);
    const parts = profileParts({
      profile,
      developing: lines && { lines, from: ends.from },
      settings,
      anchored,
      ends: [first, last],
      points,
      spacing: this.barSpacing(),
      size,
      view: this.barsInView(size),
      xOf,
      yOf: (price) => this.host.priceToY(pane, price),
      ringBars: (from, to) => this.host.ringBars?.(from, to) ?? [],
    });
    if (!parts) return null;
    shape.volume = parts;
    shape.handles = parts.handles.map((at, point) => ({ ...at, point, square: false }));
    // An Anchored one marks its bar alone, a Fixed range one its prices too, as it's drawn.
    const map = this.timeMap();
    const { start, size: row, count } = profile;
    shape.axis = parts.handles.map(({ x, y }, i) => ({
      x,
      y: anchored ? null : y,
      price: i === 0 ? start + count * row : start,
      time: map.timeOf(ends.points[i] as number),
    }));
    if (anchored && settings.priceLabels) {
      const { developingArea: area, developingPoc: poc } = settings;
      const prices = [
        ...parts.lines.map(({ price, look }) => ({ price, color: look.color })),
        ...(area.visible ? [lines?.high, lines?.low] : []).map((values) => ({
          price: values?.at(-1) ?? Number.NaN,
          color: area.color,
        })),
        ...(poc.visible ? [{ price: lines?.poc.at(-1) ?? Number.NaN, color: poc.color }] : []),
      ];
      for (const { price, color } of prices) {
        const y = this.host.priceToY(pane, price);
        if (y !== null) shape.ownPrices.push({ y, price, color });
      }
    }
    return shape;
  }

  /**
   * The chart's bar that holds a volume tool's point, by index; past the last, its place ahead.
   * Null while bars as old may still come: nothing is worked out from a part of its bars.
   */
  private volumeBar(time: number): number | null {
    const bar = wholeBar(this.logicalOf(time), Math.floor);
    if (!Number.isFinite(bar)) return null;
    if (bar >= 0) return bar;
    return (this.host.historyEnded?.() ?? false) ? 0 : null;
  }

  /**
   * A profile's first and last bars, where its box ends, and its points' bars. A point past the
   * chart's last bar keeps its place, its bars those there are (charts published on TradingView,
   * §4.60); null with none of them there, or with older ones still to come.
   */
  private profileEnds(
    drawing: Drawing,
  ): { from: number; to: number; right: number; points: number[] } | null {
    const last = this.host.bars().length - 1;
    const points: number[] = [];
    for (const { time } of drawing.points) {
      const bar = this.volumeBar(time);
      if (bar === null) return null;
      points.push(bar);
    }
    const from = Math.min(...points);
    if (points.length === 0 || from > last) return null;
    const on = drawing.tool === 'anchored-profile' || drawing.style.profile?.extendRight === true;
    const end = Math.max(...points);
    const right = on ? Math.max(last, end) : end;
    return { from, to: Math.min(right, last), right, points };
  }

  /**
   * Tells the profiles' feed which stretches are wanted: those of the profiles shown, the one being
   * dragged where it is now, once each time that changes.
   */
  private askProfiles(): void {
    const feed = this.host.profileFeed?.();
    if (!feed) return;
    const ranges: ProfileRange[] = [];
    const some =
      this.drawings.some(({ tool }) => isProfileTool(tool)) ||
      this.drag?.current.some(({ tool }) => isProfileTool(tool));
    if (some && (this.host.hasVolume?.() ?? true)) {
      const bars = this.host.bars();
      for (const drawing of this.shown()) {
        if (!isProfileTool(drawing.tool) || drawing.id === PREVIEW_ID) continue;
        const ends = this.profileEnds(drawing);
        if (!ends) continue;
        const { from, to } = ends;
        ranges.push({
          id: drawing.id,
          from: (bars[from] as Bar).time,
          last: (bars[to] as Bar).time,
          live: to === bars.length - 1,
          own: () => bars.slice(from, to + 1),
        });
      }
    }
    const asked = ranges.map(({ id, from, last, live }) => `${id}:${from}-${last}${live}`).join();
    if (asked === this.profilesAsked) return;
    this.profilesAsked = asked;
    feed.want(ranges);
  }

  /** The bars in view, by index, and one past each edge. */
  private barsInView({ width }: Size): [number, number] {
    const left = this.host.xToLogical(0) ?? 0;
    const right = this.host.xToLogical(width) ?? 0;
    return [Math.max(0, Math.floor(left) - 1), Math.ceil(right) + 1];
  }

  /**
   * Where a trade's run shows: its bars' middles and its last price, once it was entered. Never
   * left of its box, whose edge is inside its bar on a longer interval than it was drawn on.
   */
  private runPlace(run: PositionRun | null, pane: number, left: number): PositionPlace['run'] {
    if (!run || run.entry === null) return null;
    const from = this.host.logicalToX(run.entry);
    const to = this.host.logicalToX(run.last);
    const y = this.host.priceToY(pane, run.close);
    return from === null || to === null || y === null
      ? null
      : { from: Math.max(left, from), to: Math.max(left, to), ended: run.exit !== null, y };
  }

  /**
   * How a position's trade ran on the chart's bars (D9a), kept until they change; null while it
   * can't be known: with no bars, or with some of its box's still to come from the exchange, never
   * worked out from part of them.
   */
  private positionRunOf(
    drawing: Drawing,
    levels: PositionLevels,
    long: boolean,
  ): PositionRun | null {
    const [start, end] = drawing.points;
    const map = this.timeMap();
    const first = map.times[0];
    if (!start || !end || first === undefined) return null;
    if (start.time < first && !(this.host.historyEnded?.() ?? false)) return null;
    const bars = this.host.bars();
    this.freshBars(bars);
    // From the bar that holds its entry's time to the one that holds its end's: on a longer
    // interval than it was drawn on, the entry's own bar counts too. A bar's own time may come a
    // hair off its index past the last bar.
    const from = wholeBar(map.logicalOf(start.time), Math.floor);
    const to = wholeBar(map.logicalOf(end.time), Math.floor);
    const key = [from, to, long, levels.entry, levels.target, levels.stop].join('|');
    let run = this.runs.get(key);
    if (run === undefined) {
      if (this.runs.size >= 256) this.runs.clear();
      run = positionRun(bars, from, to, long, levels);
      this.runs.set(key, run);
    }
    return run;
  }

  /** The smallest price move on a pane. */
  private tickOf(pane: number): number {
    return this.host.tickSize?.(pane) ?? 0.01;
  }

  /**
   * A position from its one click (D9a), its entry there: as wide as 15% of the bars in view, its
   * target and its stop each 20% of their price range away (measured on TradingView's video of 28
   * August 2026, 52 bars of 349 and 162 of 814, and on a third-party still, 5 of about 35 and
   * 156.2 of 781; docs/SPEC.md §4.58). Never past 0 where the bars aren't (ours).
   */
  private positionPlaced(placing: Placing, tool: PositionTool): DrawingPoint[] {
    const [entry] = placing.points;
    if (!entry) return [];
    const { pane } = placing;
    const size = this.host.paneSize(pane);
    const from = this.host.xToLogical(0) ?? 0;
    const to = (size && this.host.xToLogical(size.width)) ?? from;
    const map = this.timeMap();
    const bars = Math.max(1, Math.round((to - from) * POSITION_WIDTH));
    const time = map.timeOf(map.logicalOf(entry.time) + bars);
    const tick = this.tickOf(pane);
    const [low, high] = this.pricesInView(pane, from, to);
    let away = Math.max(tick, (high - low) * POSITION_HEIGHT);
    if (low >= 0 && entry.price > 0) away = Math.min(away, entry.price / 2);
    const up = tool === 'long-position' ? 1 : -1;
    const points = [
      entry,
      { time, price: entry.price },
      { time: entry.time, price: entry.price + up * away },
      { time: entry.time, price: entry.price - up * away },
    ];
    return settledPoints(tool, points, 1, tick);
  }

  /** The lowest and the highest price of the bars in view, or the pane's own with none there. */
  private pricesInView(pane: number, from: number, to: number): [number, number] {
    const bars = this.host.bars();
    let low = Number.POSITIVE_INFINITY;
    let high = Number.NEGATIVE_INFINITY;
    const last = Math.min(bars.length - 1, Math.floor(to));
    for (let i = Math.max(0, Math.ceil(from)); i <= last; i++) {
      const bar = bars[i] as Bar;
      low = Math.min(low, bar.low);
      high = Math.max(high, bar.high);
    }
    if (low <= high) return [low, high];
    const size = this.host.paneSize(pane);
    const top = this.host.yToPrice(pane, 0);
    const bottom = size && this.host.yToPrice(pane, size.height);
    return top === null || bottom === null ? [0, 0] : [bottom, top];
  }

  /**
   * A position's handle dragged (D9a): its entry's moves its left side and its entry's price, a
   * level's its price, the right side's its end. The box stays a bar wide at least, and each level
   * on its own side of the entry (settledPoints; provisional §11).
   */
  private dragPosition(base: Drawing, handle: number, input: PointerInput): DrawingPoint[] | null {
    const point = this.anchorAt(input);
    const points = base.points.map((item) => ({ ...item }));
    const [entry, right] = points;
    const was = points[handle];
    if (!point || !entry || !right || !was) return null;
    const map = this.timeMap();
    let { time } = point;
    if (handle === 0)
      time = Math.min(time, map.timeOf(wholeBar(map.logicalOf(right.time) - 1, Math.floor)));
    else if (handle === 1) {
      time = Math.max(time, map.timeOf(wholeBar(map.logicalOf(entry.time) + 1, Math.ceil)));
    } else time = was.time;
    points[handle] = { time, price: point.price };
    return settledPoints(base.tool, points, handle, this.tickOf(input.pane));
  }

  /** The middle of the bar that holds a time, as a longer interval's holds a shorter one's. */
  private barToX(time: number): number | null {
    // A bar's own time may come a hair under its index past the last bar.
    const bar = Math.floor(this.logicalOf(time) + 1e-6);
    return Number.isFinite(bar) ? this.host.logicalToX(bar) : null;
  }

  /** What a Gann square writes at its corners: its price range, its bars, the ratio of the two. */
  private gannMetrics(drawing: Drawing, pane: number): GannMetrics | null {
    const [p1, p2] = drawing.points;
    if (!p1 || !p2 || !drawing.style.gann.metrics.on) return null;
    const from = this.logicalOf(p1.time);
    const to = this.logicalOf(p2.time);
    return {
      range: this.priceText(pane, p2.price - p1.price),
      bars: to - from,
      ratio: gannRatio([p1.price, p2.price], [from, to]),
    };
  }

  /** How far apart the bars are, CSS px; 0 with no bars. */
  private barSpacing(): number {
    return (this.host.logicalToX(1) ?? 0) - (this.host.logicalToX(0) ?? 0);
  }

  /** The Fib circles, spiral, speed resistance arcs and wedge (D7d, fibRound.ts). */
  private fibRoundShape(shape: PlacedShape, tool: FibRoundTool, points: Pt[]): PlacedShape | null {
    const { drawing, size } = shape;
    const bar = this.barSpacing();
    const parts = fibRound(tool, points, drawing.style, size, bar, this.family(), this.measure);
    if (!parts) return null;
    this.takeParts(shape, parts);
    return shape;
  }

  /** A pane's own scale, as the Fib tools place their prices by it (fibs.ts). */
  private priceScale(pane: number): PriceScale {
    return {
      y: (price) => this.host.priceToY(pane, price),
      price: (y) => this.host.yToPrice(pane, y),
      log: this.host.isLog?.(pane) ?? false,
    };
  }

  /**
   * A Fib time zone or a Trend-based fib time (D7c, fibTime.ts): its levels down the pane, each on
   * a whole bar, their bands, its trend line and each level's label.
   */
  private fibTimeShape(shape: PlacedShape, tool: FibTimeTool, points: Pt[]): PlacedShape | null {
    const { drawing, size } = shape;
    const { style } = drawing;
    const bars = drawing.points.map((point) => this.logicalOf(point.time));
    const xOf = (bar: number) => this.host.logicalToX(bar);
    const parts = fibTimeParts(tool, points, bars, style, size, xOf);
    if (!parts) return null;
    this.takeParts(shape, parts);
    const family = this.family();
    shape.levels = parts.levels.map((level) => {
      const width = style.levels[level.index]?.width ?? 1;
      const texts = timeLevelTexts(level, width, style.fib, size, family, this.measure);
      return { ...level, label: texts.label?.lines[0] ?? '', texts };
    });
    return shape;
  }

  /**
   * A Fib tool with price levels (D7a, fibs.ts): its levels, their bands and the trend line, each
   * level's label with its price as the pane's scale writes it, and its text ("Add text" while an
   * empty one is typed in, TradingView's GIF).
   */
  private fibPriceShape(shape: PlacedShape, tool: FibPriceTool, at: Pt[]): PlacedShape | null {
    const { drawing, pane, size } = shape;
    const { style, points } = drawing;
    const { fib } = style;
    const prices = points.map((point) => point.price);
    const parts = fibParts(tool, at, prices, style, size, this.priceScale(pane));
    if (!parts) return null;
    this.takeParts(shape, parts);
    // A channel's coefficients have 3 decimals (the third-party capture's, provisional §11).
    const decimals = tool === 'fib-channel' ? 3 : 4;
    const written = TOOL_OPTIONS[tool].levelText && fib.showText;
    const typed = this.typingLevel(drawing.id);
    shape.levels = parts.levels.map((level) => {
      const price =
        fib.showPrices && level.price !== null ? this.priceText(pane, level.price) : null;
      const label = levelLabel(level, price, fib, decimals);
      const value = style.levels[level.index]?.text ?? '';
      const exact = typed === level.index;
      const text: LevelText | null = !written
        ? null
        : exact && value === ''
          ? { value: ADD_TEXT, placeholder: true, exact }
          : { value, placeholder: false, exact };
      return { ...level, label, texts: this.layLevel(shape, level, label, text) };
    });
    return shape;
  }

  /**
   * The volume traded from one time's bar to another's, both counted (a measurer's and Measure's
   * Vol row, D6a): the bars they're in, placed as the chart places the points, so a range seen on
   * another interval counts the bar each end is inside. Null where the chart's symbol has none
   * (CRYPTOCAP's and formulas': docs/SPEC.md §6.16).
   */
  volumeBetween(from: number, to: number): number | null {
    if (this.host.hasVolume?.() === false) return null;
    return volumeBetween(this.host.bars(), this.logicalOf(from), this.logicalOf(to));
  }

  private takeParts(shape: PlacedShape, parts: ShapeParts): void {
    shape.lines = parts.lines;
    shape.looks = parts.looks;
    shape.arcs = parts.arcs ?? [];
    shape.fills = parts.fills;
    shape.fillsTakeClicks = parts.fillsTakeClicks;
    shape.handles = parts.handles;
    shape.frame = parts.frame;
    shape.label = parts.label ?? null;
    shape.paths = parts.paths ?? [];
    shape.bodies = parts.bodies ?? [];
    shape.steps = parts.steps ?? null;
    shape.labels = parts.labels ?? [];
    shape.startLabel = parts.startLabel ?? null;
    if (parts.arrows) shape.arrows = parts.arrows;
  }

  /**
   * A geometric shape on its own pane (D4a, D4b), from shapes.ts. A rotated rectangle marks its
   * four corners on the axes (TradingView's image of a selected one, August 2026); a drawing of
   * any number of points only the band its points span; the others their points. A stroke being
   * drawn shows no handles.
   */
  private shapeToolShape(shape: PlacedShape, tool: ShapeKind): PlacedShape | null {
    if (shape.points.some((point) => point === null)) return null;
    const points = shape.points as Pt[];
    const { drawing } = shape;
    this.takeParts(shape, shapeParts(tool, points, drawing.style, shape.size, drawing.closed));
    // A rectangle's, circle's and ellipse's text, laid out here for the painting, the pointer and
    // the field typed in alike (D5a).
    shape.field = this.shapeField(shape, drawing.style.text.value, false);
    if (hasAnyPoints(tool)) shape.axisLabels = false;
    if (isBrushTool(tool) && drawing.id === PREVIEW_ID) shape.handles = [];
    if (tool === 'rotated-rectangle') {
      const corners = rotatedCorners(points);
      if (corners) {
        const axis: AxisPoint[] = [];
        for (const corner of corners) {
          const price = this.host.yToPrice(shape.pane, corner.y);
          const logical = this.host.xToLogical(corner.x);
          if (price === null || logical === null) continue;
          axis.push({ x: corner.x, y: corner.y, price, time: this.timeOfLogical(logical) });
        }
        shape.axis = axis;
      }
    }
    return shape;
  }

  /**
   * The Text (D5a): its box's top left at its point, or where it's anchored on its pane (its
   * shares of the pane's width and height); with Text wrap, a rounded square on its box's right
   * edge, halfway down, that sets the wrap width (TradingView's image of a selected Text, 2025).
   * It marks its point on the axes while selected, as every drawing does, unless it's anchored.
   */
  private textShape(shape: PlacedShape): PlacedShape | null {
    const { drawing, size } = shape;
    const { anchored } = drawing;
    const at = anchored
      ? { x: anchored.x * size.width, y: anchored.y * size.height }
      : shape.points[0];
    if (!at) return null;
    const exact = this.typing === drawing.id;
    let kept = this.boxes.get(drawing);
    if (!kept || kept.exact !== exact) {
      const origin = { x: 0, y: 0 };
      const field = textBoxField(origin, drawing.style.text, this.family(), this.measure, exact);
      kept = { exact, field };
      this.boxes.set(drawing, kept);
    }
    const field = moveField(kept.field, at.x, at.y);
    shape.field = field;
    shape.points = [at];
    if (anchored) shape.axis = [];
    const { box } = field;
    if (box && drawing.style.text.wrap) {
      shape.handles = [{ x: box.right, y: (box.top + box.bottom) / 2, point: 1, square: true }];
    }
    return shape;
  }

  /**
   * A note on its own pane (D5b), from notes.ts: a Pin where it's anchored on its pane (its
   * point's shares of the pane's width and height, as the Text's, D5a), the others at their
   * points; a Price note's and a Price label's price as the pane's scale writes it. Its handles
   * and its text's field are the layout's, for the painting, the pointer and the field typed in
   * alike. An anchored Pin marks nothing on the axes, as an anchored Text doesn't.
   */
  private noteShape(shape: PlacedShape, tool: NoteTool): PlacedShape | null {
    const { drawing, size, pane } = shape;
    const { anchored } = drawing;
    const points = anchored
      ? [{ x: anchored.x * size.width, y: anchored.y * size.height }]
      : shape.points;
    if (points.length === 0 || points.some((point) => point === null)) return null;
    const first = drawing.points[0];
    const parts = noteParts(tool, {
      points: points as Pt[],
      style: drawing.style,
      size,
      family: this.family(),
      measure: this.measure,
      price: first ? this.priceText(pane, first.price) : '',
      exact: this.typing === drawing.id,
    });
    if (!parts) return null;
    shape.note = parts;
    shape.points = points;
    shape.handles = parts.handles;
    shape.field = parts.field;
    if (anchored) shape.axis = [];
    return shape;
  }

  /**
   * A Table on its own pane (D5c), from table.ts: its grid hanging from its point, or where it's
   * anchored on its pane (as the Text's, D5a), its rings at its corners, its cell picked laid out
   * to be typed in while it is. It marks its point, its top left, on the axes while selected
   * (TradingView's image of a selected Table, September 2025), unless it's anchored.
   */
  private tableShape(shape: PlacedShape): PlacedShape | null {
    const { drawing, size } = shape;
    const at = this.tablePoint(drawing, shape.points[0] ?? null, size);
    if (!at) return null;
    const picked = this.picked;
    const typing = this.typing === drawing.id && picked?.id === drawing.id ? picked.cell : null;
    const layout = this.layoutOf(drawing, at, typing);
    shape.table = layout;
    shape.handles = tableHandles(layout);
    shape.points = [at];
    if (drawing.anchored) shape.axis = [];
    return shape;
  }

  /** A Table's top left on its pane: where it's anchored, or its point. */
  private tablePoint(drawing: Drawing, point: Pt | null, size: Size): Pt | null {
    const { anchored } = drawing;
    return anchored ? { x: anchored.x * size.width, y: anchored.y * size.height } : point;
  }

  /** A Table's grid from its top left, the cell typed in given (D5c). */
  private layoutOf(drawing: Drawing, at: Pt, typing: TableCell | null): TableLayout {
    return layoutTable({
      at,
      table: drawing.table ?? newTable(),
      text: drawing.style.text,
      family: this.family(),
      measure: this.measure,
      typing,
    });
  }

  /**
   * A Signpost on its own pane (D5c), from signpost.ts: on its bar, its label at its position
   * from the bar's high or low (from the pane's middle where there's no bar), its square at its
   * label's far edge. It marks its bar's time on the time axis while selected, no price: its
   * price is its position's (TradingView's Help Center: "Price 1: … a vertical position % and
   * bar").
   */
  private signpostShape(shape: PlacedShape): PlacedShape | null {
    const { drawing, pane, size } = shape;
    const [at] = shape.points;
    const [point] = drawing.points;
    if (!at || !point) return null;
    const parts = signpostParts({
      x: at.x,
      bar: this.barSpanAt(pane, point.time),
      position: drawing.position ?? SIGNPOST_POSITION,
      size,
      text: drawing.style.text,
      family: this.family(),
      measure: this.measure,
      exact: this.typing === drawing.id,
      pin: drawing.style.pin.on ? drawing.style.pin : null,
    });
    shape.signpost = parts;
    shape.handles = [parts.handle];
    shape.field = parts.field;
    shape.points = [{ x: at.x, y: parts.handle.y }];
    shape.axis = [{ x: at.x, y: null, price: point.price, time: point.time }];
    return shape;
  }

  /**
   * An emoji or an icon on its own pane (D5d1), from glyph.ts: its box round its point, its size
   * whatever the chart's zoom, turned by its angle, its one handle on its box's top edge. It marks
   * its point's time and price on the axes while selected, as a drawing of one point does
   * (TradingView's sources show none selected: provisional §11).
   */
  private glyphShape(shape: PlacedShape): PlacedShape | null {
    const [at] = shape.points;
    if (!at) return null;
    const parts = glyphParts(at, shape.drawing.glyph ?? newGlyph());
    shape.glyph = parts;
    shape.handles = [parts.handle];
    return shape;
  }

  /**
   * An emoji or an icon with its handle dragged (D5d1): sized and turned round its centre as
   * glyph.ts says, the handle following the pointer from where the press took it, so it doesn't
   * jump. Null when it can't be placed now.
   */
  private glyphDragged(base: Drawing, input: PointerInput, start: PointerInput): Drawing | null {
    const [point] = base.points;
    const glyph = base.glyph;
    const x = point ? this.timeToX(point.time) : null;
    const y = point ? this.host.priceToY(input.pane, point.price) : null;
    if (!glyph || x === null || y === null) return null;
    const centre = { x, y };
    const { handle } = glyphParts(centre, glyph);
    const to = { x: handle.x + input.x - start.x, y: handle.y + input.y - start.y };
    return { ...base, glyph: { ...glyph, ...glyphHandled(glyph, centre, to) } };
  }

  /**
   * An Image on its own pane (D5d2), from image.ts: its box round its point, its size whatever
   * the chart's zoom, a handle at each corner. It marks its point's time and price on the axes
   * while selected, as a drawing of one point does (TradingView's sources show none selected:
   * provisional §11).
   */
  private imageShape(shape: PlacedShape): PlacedShape | null {
    const [at] = shape.points;
    const { image } = shape.drawing;
    if (!at || !image) return null;
    const parts = imageParts(at, image);
    shape.image = parts;
    shape.handles = parts.handles;
    return shape;
  }

  /**
   * An Image with a corner dragged (D5d2): sized as image.ts says, the corner following the
   * pointer from where the press took it, so it doesn't jump, and its point moved to the new
   * box's centre, between bars as it may be (TimeMap places times between bars), so the opposite
   * corner stays where it was. Null when it can't be placed now.
   */
  private imageDragged(
    base: Drawing,
    handle: number,
    input: PointerInput,
    start: PointerInput,
  ): Drawing | null {
    const [point] = base.points;
    const { image } = base;
    const x = point ? this.timeToX(point.time) : null;
    const y = point ? this.host.priceToY(input.pane, point.price) : null;
    if (!image || x === null || y === null) return null;
    const centre = { x, y };
    const corner = imageParts(centre, image).handles[handle];
    if (!corner) return null;
    const to = { x: corner.x + input.x - start.x, y: corner.y + input.y - start.y };
    const next = imageResized(image, centre, handle, to);
    const logical = this.host.xToLogical(next.centre.x);
    const price = this.host.yToPrice(input.pane, next.centre.y);
    const time = logical === null ? Number.NaN : this.timeMap().timeOf(logical);
    if (price === null || !Number.isFinite(time)) return null;
    return {
      ...base,
      points: [{ time, price }],
      image: { ...image, width: next.width, height: next.height },
    };
  }

  /**
   * The bar at a time on the price pane, its high and its low on the pane, the higher first
   * (whichever way the scale runs): the bar at or before the time, as a longer interval's holds
   * it. Null on another pane, off the bars, or where its prices can't be placed now (D5c).
   */
  private barSpanAt(pane: number, time: number): BarSpan | null {
    if (this.host.paneKey(pane) !== null) return null;
    const logical = this.timeMap().logicalOf(time);
    if (!Number.isFinite(logical)) return null;
    const bar = this.host.bars()[Math.floor(logical)];
    if (!bar) return null;
    const high = this.host.priceToY(pane, bar.high);
    const low = this.host.priceToY(pane, bar.low);
    if (high === null || low === null) return null;
    return { high: Math.min(high, low), low: Math.max(high, low) };
  }

  /**
   * A Signpost on a bar with its label's far edge at `y` on its pane: its position for that
   * (`positionAt`), its price where its position puts the edge (D5c). Null when it can't be
   * placed now.
   */
  private signpostAt(base: Drawing, pane: number, time: number, y: number): Drawing | null {
    const size = this.host.paneSize(pane);
    if (!size || size.height <= 0) return null;
    const bar = this.barSpanAt(pane, time);
    const position = positionAt(y, bar, size.height);
    const price = this.host.yToPrice(pane, edgeOfPosition(position, bar, size.height));
    if (price === null) return null;
    return { ...base, points: [{ time, price }], position };
  }

  /** A price on a pane as its scale writes it (D5b). */
  private priceText(pane: number, price: number): string {
    return this.host.formatPrice?.(pane, price) ?? String(price);
  }

  /**
   * What a channel or pitchfork marks on the axes: its corners (a pitchfork its three points),
   * each with its price and its bar's time.
   */
  private axisOf(shape: PlacedShape, parts: ShapeParts): AxisPoint[] {
    const { drawing, pane } = shape;
    const [p0, p1, p2] = drawing.points;
    if (!p0 || !p1 || !p2) return [];
    const entry = (n: number, time: number, price?: number): AxisPoint | null => {
      const handle = parts.handles.find((item) => item.point === n);
      if (!handle) return null;
      const value = price ?? this.host.yToPrice(pane, handle.y);
      return value === null ? null : { x: handle.x, y: handle.y, price: value, time };
    };
    const corners =
      drawing.tool === 'parallel-channel'
        ? [entry(2, p0.time), entry(3, p1.time)]
        : drawing.tool === 'flat-top-bottom'
          ? [entry(2, p0.time, p2.price), entry(3, p1.time, p2.price)]
          : drawing.tool === 'disjoint-channel'
            ? [entry(2, p1.time, p2.price), entry(3, p0.time)]
            : [entry(2, p2.time, p2.price)];
    return [entry(0, p0.time, p0.price), entry(1, p1.time, p1.price), ...corners].filter(
      (item): item is AxisPoint => item !== null,
    );
  }

  /**
   * A regression trend: worked out from the chart's bars between its points, or, until it can be
   * (fewer than two bars there, or older history still on its way), a line between its points in
   * its base line's look, never one worked out from part of its bars.
   */
  private regressionShape(shape: PlacedShape): PlacedShape | null {
    const { drawing, pane, size } = shape;
    const [p0, p1] = drawing.points;
    if (!p0 || !p1) return null;
    const fit = this.regressionFit(drawing);
    const parts = fit
      ? regressionParts(
          fit,
          (index) => this.host.logicalToX(index),
          (price) => this.host.priceToY(pane, price),
          drawing.style,
          size,
          p0.time <= p1.time ? [0, 1] : [1, 0],
        )
      : null;
    if (fit && parts) {
      this.takeParts(shape, parts);
      const { times } = this.timeMap();
      const [first, last] = parts.handles;
      shape.axis =
        first && last
          ? [
              { x: first.x, y: first.y, price: fit.start, time: times[fit.from] as number },
              { x: last.x, y: last.y, price: fit.end, time: times[fit.to] as number },
            ]
          : [];
      return shape;
    }
    const [a, b] = shape.points;
    if (!a || !b) return null;
    const line = lineSegment(a, b, false, false, size);
    if (line) shape.lines.push(line);
    shape.handles.push({ ...a, point: 0, square: false }, { ...b, point: 1, square: false });
    return shape;
  }

  /** A regression trend's fit on the chart's bars, kept until the bars change. */
  private regressionFit(drawing: Drawing): RegressionFit | null {
    const [p0, p1] = drawing.points;
    const map = this.timeMap();
    const first = map.times[0];
    if (!p0 || !p1 || first === undefined) return null;
    // Every bar of its range must be on the chart, unless the exchange has none older.
    if (Math.min(p0.time, p1.time) < first && !(this.host.historyEnded?.() ?? false)) return null;
    const range = barRange(map.times, p0.time, p1.time);
    if (!range) return null;
    const bars = this.host.bars();
    this.freshBars(bars);
    const inputs = drawing.style.regression;
    const key = [
      range[0],
      range[1],
      inputs.source,
      inputs.upperDeviation,
      inputs.lowerDeviation,
      inputs.useUpperDeviation,
      inputs.useLowerDeviation,
    ].join('|');
    if (!this.fits.has(key)) {
      if (this.fits.size >= 256) this.fits.clear();
      this.fits.set(key, fitRegression(bars, range[0], range[1], inputs));
    }
    return this.fits.get(key) ?? null;
  }

  /** What was worked out on other bars than the chart's now goes. */
  private freshBars(bars: readonly Bar[]): void {
    const last = bars[bars.length - 1];
    const on = this.fitsOn;
    if (on && on.bars === bars && on.length === bars.length && on.last === last) return;
    this.fits.clear();
    this.runs.clear();
    this.fitsOn = { bars, length: bars.length, last };
  }

  /**
   * The history a regression trend shown on this interval needs, or a position (D9a: whether its
   * trade was entered, and how it ended), an Anchored VWAP or a volume profile (D9c: every bar from
   * its first on): the chart is asked for the bars between its first point and the chart's first
   * bar, up to REGRESSION_HISTORY_BARS in all.
   */
  private askHistory(): void {
    const need = this.host.needHistory;
    if (!need || this.settings.hideAll || this.host.historyEnded?.()) return;
    const map = this.timeMap();
    const first = map.times[0];
    if (first === undefined) return;
    const resolution = this.host.resolution();
    let earliest = Number.POSITIVE_INFINITY;
    for (const drawing of this.drawings) {
      if (drawing.hidden) continue;
      const { tool } = drawing;
      if (tool !== 'regression-trend' && !isPositionTool(tool) && !isVolumeTool(tool)) continue;
      if (resolution && !visibleOn(drawing.visibility, resolution)) continue;
      for (const point of drawing.points) earliest = Math.min(earliest, point.time);
    }
    if (!(earliest < first)) return;
    const lacking = Math.ceil(-map.logicalOf(earliest));
    if (lacking <= 0 || map.length + lacking > REGRESSION_HISTORY_BARS) return;
    need.call(this.host, lacking);
  }

  /** Points as bars (x, the logical index) and the pane's y, where channels.ts's rules work. */
  private toLogical(pane: number, points: readonly DrawingPoint[]): Pt[] | null {
    const map = this.timeMap();
    const out: Pt[] = [];
    for (const point of points) {
      const x = map.logicalOf(point.time);
      const y = this.host.priceToY(pane, point.price);
      if (!Number.isFinite(x) || y === null) return null;
      out.push({ x, y });
    }
    return out;
  }

  /**
   * Points as bars and pane y back as times and prices. One that sits on a known point's bar, or
   * at its y, keeps that point's time or price, so a point a rule left alone comes back as it was.
   */
  private fromLogical(
    pane: number,
    points: readonly Pt[],
    known: readonly DrawingPoint[],
    knownAt: readonly Pt[],
  ): DrawingPoint[] | null {
    const map = this.timeMap();
    const out: DrawingPoint[] = [];
    for (const point of points) {
      const sameX = knownAt.findIndex((item) => item.x === point.x);
      const sameY = knownAt.findIndex((item) => item.y === point.y);
      const time = sameX >= 0 ? (known[sameX] as DrawingPoint).time : map.timeOf(point.x);
      const price =
        sameY >= 0 ? (known[sameY] as DrawingPoint).price : this.host.yToPrice(pane, point.y);
      if (price === null || !Number.isFinite(time)) return null;
      out.push({ time, price });
    }
    return out;
  }

  /**
   * The point at a pane position as a click there places one, on its bar, the magnet left out:
   * where a new Image goes (D5d2). Null without bars or prices.
   */
  pointOn(pane: number, x: number, y: number): DrawingPoint | null {
    return this.pointAt(pane, x, y, null);
  }

  /** The point at a pane position: its bar's time, and its price, the magnet's if it's on. */
  private pointAt(
    pane: number,
    x: number,
    y: number,
    magnet: MagnetMode | null,
  ): DrawingPoint | null {
    const logical = this.host.xToLogical(x);
    let price = this.host.yToPrice(pane, y);
    if (logical === null || price === null) return null;
    const index = Math.round(logical);
    const map = this.timeMap();
    if (map.length === 0) return null;
    // The magnet takes the bars' prices, which only the price pane has.
    if (magnet && this.host.paneKey(pane) === null) {
      const bar = this.host.bars()[index];
      if (bar) {
        const snapped = magnetPrice(bar, y, (p) => this.host.priceToY(pane, p), magnet);
        if (snapped !== null) price = snapped;
      }
    }
    return { time: map.timeOf(index), price };
  }

  /** A point placed or dragged: Shift keeps it at 45° steps from `other`, else the magnet. */
  private anchorAt(input: PointerInput, other?: DrawingPoint): DrawingPoint | null {
    if (input.shift && other) {
      const ox = this.timeToX(other.time);
      const oy = this.host.priceToY(input.pane, other.price);
      const logical = this.host.xToLogical(input.x);
      if (ox !== null && oy !== null && logical !== null) {
        const bx = this.host.logicalToX(Math.round(logical)) ?? input.x;
        const to = snap45({ x: ox, y: oy }, { x: bx, y: input.y });
        // Shift's line is exact: the magnet stays out of it.
        return this.pointAt(input.pane, to.x, to.y, null);
      }
    }
    const { magnetOn, magnet } = this.settings;
    // Ctrl (⌘) turns the magnet off while it's on, and on while it's off.
    const on = input.mod ? !magnetOn : magnetOn;
    return this.pointAt(input.pane, input.x, input.y, on ? magnet : null);
  }

  private press(tool: DrawingTool, input: PointerInput, key: string | null): void {
    const placing = this.placing;
    if (placing) {
      // The point being placed goes where the press is. The last one's: the drawing is done when
      // it's let go; an earlier one's: the next point follows the pointer then.
      if (input.pane === placing.pane) this.movePlacing(input);
      placing.pressed = true;
      placing.downAt = { x: input.x, y: input.y };
      placing.dragged = false;
      placing.shift = input.shift;
      if (isClickTool(placing.tool)) {
        // A press on its last point finishes a Path or Polyline (a double-click's second), one
        // on a polyline's first closes it; anywhere else places its next point (D4b).
        const end = this.clickEnd(placing, input);
        if (end) {
          placing.closing = true;
          placing.closed = end === 'first';
        } else placing.advancing = true;
        return;
      }
      if (placing.index >= placing.points.length - 1 || this.circleNow(placing)) {
        placing.closing = true;
      } else placing.advancing = true;
      return;
    }
    // A regression trend is worked out from the symbol's prices: only on the price pane (ours;
    // TradingView doesn't say, §11). So are a position's trade and its account (D9a; ours, §11), a
    // forecast's result, a pattern's bars and a feed's candles, but not a Sector (D9b; ours, §11),
    // and a volume tool's bars (D9c; ours, §11).
    const priced = (isForecastingTool(tool) && tool !== 'sector') || isVolumeTool(tool);
    if ((tool === 'regression-trend' || priced) && key !== null) return;
    // A stroke starts where it's pressed, between bars too and with no magnet: it follows the
    // pointer's own path (D4b).
    const stroke = isBrushTool(tool);
    const point = stroke
      ? this.strokeAt(input.pane, input.x, input.y)
      : tool === 'bars-pattern'
        ? this.patternPointAt(input)
        : this.anchorAt(input);
    if (!point) return;
    // A curve is placed by its two ends, its bend points worked out from them (D4a); a Path and a
    // Polyline start with their first point and the next following the pointer (D4b).
    const count = stroke ? 1 : toolClicks(tool);
    const at = { x: input.x, y: input.y };
    this.placing = {
      tool,
      pane: input.pane,
      key,
      points: Array.from({ length: count }, () => ({ ...point })),
      index: Math.min(1, count - 1),
      pressed: true,
      downAt: at,
      dragged: false,
      advancing: false,
      closing: false,
      shift: input.shift,
      firstAt: at,
      lastAt: at,
      closed: false,
      stroke: stroke ? { last: at, step: STROKE_STEP } : null,
      ghost:
        tool === 'ghost-feed'
          ? {
              seed: ghostSeed(this.newId()),
              averageHL: ghostAverage(this.host.bars(), this.tickOf(input.pane)),
            }
          : null,
    };
  }

  private movePlacing(input: PointerInput): void {
    const placing = this.placing;
    if (!placing) return;
    if (placing.stroke) {
      this.moveStroke(placing, placing.stroke, input);
      return;
    }
    const { index, points } = placing;
    placing.shift = input.shift;
    // Shift keeps the second point at 45° steps from the first, where the tool has that rule; a
    // rectangle's makes a square (D4a), and the Fib circles' round ones of theirs (D7d). A
    // Signpost's second click sets its label's height alone, where the pointer is, no magnet
    // (D5c); a Fib wedge's third point stays on its arc (D7d), and a Sector's (D9b); a Bars
    // pattern's points stay on bars there are (D9b).
    const other = index === 1 && shift45(placing.tool) ? points[0] : undefined;
    const square = squares(placing.tool) && index === 1 && input.shift ? points[0] : null;
    const point =
      placing.tool === 'signpost' && index === 1
        ? this.pointAt(input.pane, input.x, input.y, null)
        : sliced(placing.tool) && index === 2
          ? this.wedgeEndAt(input.pane, points, input)
          : placing.tool === 'bars-pattern'
            ? this.patternPointAt(input, points[0])
            : square
              ? this.squareAt(input, square)
              : this.anchorAt(input, other);
    if (point) {
      points[index] = point;
      // Time cycles' second point sets their width alone, at the first one's price (D8c).
      if (index > 0) placing.points = settledPoints(placing.tool, points, 0);
      // The points after it wait on it (a three-point tool's third while its second is placed).
      for (let i = index + 1; i < points.length; i++) points[i] = { ...point };
    }
    if (
      placing.pressed &&
      Math.hypot(input.x - placing.downAt.x, input.y - placing.downAt.y) >= DRAG_START
    ) {
      placing.dragged = true;
    }
  }

  private finishPlacing(): void {
    const placing = this.placing;
    if (!placing) return;
    this.stopPlacing();
    const points = this.placedOf(placing);
    const id = degenerate(placing.tool, points) ? null : this.newId();
    // A Signpost keeps its bar and its label's position (D5c).
    const made =
      id === null
        ? null
        : placing.tool === 'signpost'
          ? this.signpostPlaced(placing, id)
          : placing.tool === 'bars-pattern'
            ? this.patternPlaced(placing, id)
            : this.ghosted(this.newOf(id, placing.tool, points, placing.key), placing);
    if (made) {
      // A polyline closed on its first point, with three corners or more (D4b).
      const drawing = placing.closed && points.length >= 3 ? { ...made, closed: true } : made;
      if (typedAtOnce(drawing.tool)) {
        // A new Text, Note or Callout is typed in at once ("Add text" and a caret: TradingView's
        // GIF of placing a Text, November 2024; its blog's image of a Note, 3 October 2024; its
        // GIF of a Callout, November 2024), and kept only once it has some text (the Charting
        // Library's v29.3.0: an empty text box isn't saved): the app adds it as it's typed (D5a,
        // D5b; a Note's and a Callout's rule is ours, provisional §11). A Signpost's too ("Place
        // the cursor where you want to place the Signpost. Enter the text you want to display on
        // the Signpost": TradingView's blog, Signposts in the Chart Window, 2020; D5c).
        this.drawings = [...this.drawings, drawing];
        this.setSelection([drawing.id]);
        this.setTyping(drawing.id);
        this.events.onType?.(drawing.id, drawing);
      } else {
        this.edit([...this.drawings, drawing]);
        this.setSelection([drawing.id]);
      }
    }
    // A Brush or Highlighter stays chosen after each stroke, until a right-click or the cursor
    // ("To exit the drawing mode, right-click in an empty area of the chart or select
    // Crosshair": TradingView's blog, Highlighter, 11 December 2020; the Brush's the same, ours).
    if (!this.settings.keepDrawing && !isBrushTool(placing.tool)) this.events.onToolDone?.();
  }

  /**
   * Where a press falls on a Path or Polyline being placed (D4b): on its last point placed
   * ('last', which finishes it: "double-click on the final point", TradingView's Help Center,
   * Path), on a polyline's first with three placed or more ('first', which closes it: "once the
   * last point is connected with the first point of the figure, the shape will be completed",
   * its Help Center, Polyline), or neither. A point is pressed within HANDLE_HIT of where it
   * shows, or of where it was clicked, which the magnet may have moved it from (ours, §11).
   */
  private clickEnd(placing: Placing, input: PointerInput): 'last' | 'first' | null {
    const placed = this.toPixels(placing.pane, placing.points.slice(0, placing.index)) ?? [];
    const near = (...points: (Pt | undefined)[]) =>
      points.some(
        (point) =>
          point !== undefined && Math.hypot(point.x - input.x, point.y - input.y) <= HANDLE_HIT,
      );
    if (placing.tool === 'polyline' && placing.index >= 3 && near(placed[0], placing.firstAt)) {
      return 'first';
    }
    return near(placed[placed.length - 1], placing.lastAt) ? 'last' : null;
  }

  /**
   * A click (or a drag) let go placed a Path's or Polyline's point where the pointer is: its next
   * point follows the pointer, until it has MAX_DRAWING_POINTS, when it's done.
   */
  private placeClick(placing: Placing, input: PointerInput | null): void {
    const { points } = placing;
    const placed = points[placing.index] as DrawingPoint;
    placing.index += 1;
    points[placing.index] = { ...placed };
    if (input && input.pane === placing.pane) placing.lastAt = { x: input.x, y: input.y };
    placing.advancing = false;
    placing.dragged = false;
    if (placing.index >= MAX_DRAWING_POINTS) this.finishPlacing();
  }

  /**
   * A stroke's next point, where the pointer is once it's STROKE_STEP from the last; past
   * MAX_DRAWING_POINTS every other point goes (its ends kept) and the step doubles, so a long
   * stroke keeps its whole length (D4b).
   */
  private moveStroke(placing: Placing, stroke: { last: Pt; step: number }, input: PointerInput) {
    if (Math.hypot(input.x - stroke.last.x, input.y - stroke.last.y) < stroke.step) return;
    const point = this.strokeAt(placing.pane, input.x, input.y);
    if (!point) return;
    stroke.last = { x: input.x, y: input.y };
    placing.dragged = true;
    let points = [...placing.points, point];
    if (points.length > MAX_DRAWING_POINTS) {
      points = points.filter((_, i) => i % 2 === 0 || i === points.length - 1);
      stroke.step *= 2;
    }
    placing.points = points;
    placing.index = points.length - 1;
  }

  /** A stroke's point at a pane position: where the pointer is, between bars too, no magnet. */
  private strokeAt(pane: number, x: number, y: number): DrawingPoint | null {
    const logical = this.host.xToLogical(x);
    const price = this.host.yToPrice(pane, y);
    const map = this.timeMap();
    if (logical === null || price === null || map.length === 0) return null;
    const time = map.timeOf(logical);
    return Number.isFinite(time) ? { time, price } : null;
  }

  /**
   * A drawing's points as kept once placed: a channel's third as its first two set it; a curve's
   * bend points from its two ends; an ellipse finished at its second click with Shift, a circle
   * (D4a); a Path's or Polyline's points placed, the one following the pointer left out, and a
   * stroke's, each without a point repeating the one before it (D4b).
   */
  private placedOf(placing: Placing): DrawingPoint[] {
    const { tool, points, pane } = placing;
    // A Signpost's bar: its second click is its label's height, not a point (D5c).
    if (tool === 'signpost') return points.slice(0, 1);
    if (isPositionTool(tool)) return this.positionPlaced(placing, tool);
    if (isClickTool(tool)) return withoutRepeats(points.slice(0, placing.index));
    if (isBrushTool(tool)) return withoutRepeats(points);
    if (tool === 'curve' || tool === 'double-curve' || this.circleNow(placing)) {
      return this.completedShape(tool, pane, points.slice(0, 2)) ?? points;
    }
    if (points.length < 3) return points;
    const at = this.toLogical(pane, points);
    if (!at) return points;
    return this.fromLogical(pane, placedPoints(tool, at), points, at) ?? points;
  }

  /**
   * A Signpost being placed (D5c): on the bar its first click is on, its label's far edge where
   * its second click, or the pointer, is ("click on the chart to establish the anchor point.
   * Next, drag your cursor to position the text box. Click a second time to lock the label's
   * distance in place": TradingView's Help Center, Signpost drawing tool). Null when it can't be
   * placed now.
   */
  private signpostPlaced(placing: Placing, id: string): Drawing | null {
    const [bar, to] = placing.points;
    const y = to ? this.host.priceToY(placing.pane, to.price) : null;
    if (!bar || y === null) return null;
    const made = this.newOf(id, 'signpost', [bar], placing.key);
    return this.signpostAt(made, placing.pane, bar.time, y);
  }

  /**
   * A Bars pattern's point for the pointer (D9b): on a bar there is, the first or the last beyond
   * them (ours: no source shows a click past them; provisional §11), and no further from `from`,
   * its first, than a pattern has bars.
   */
  private patternPointAt(input: PointerInput, from?: DrawingPoint): DrawingPoint | null {
    const point = this.anchorAt(input);
    const map = this.timeMap();
    if (!point || map.length === 0) return null;
    const barOf = ({ time }: DrawingPoint) => wholeBar(map.logicalOf(time), Math.round);
    let least = 0;
    let most = map.length - 1;
    if (from) {
      least = Math.max(least, barOf(from) - (MAX_PATTERN_BARS - 1));
      most = Math.min(most, barOf(from) + (MAX_PATTERN_BARS - 1));
    }
    const bar = Math.min(most, Math.max(least, barOf(point)));
    return { time: map.timeOf(bar), price: point.price };
  }

  /**
   * A Bars pattern placed (D9b): the bars from the one clicked first to the other, copied, in the
   * last one's look and Mode, the first click's bar where it was clicked. Null when both are one
   * bar, or can't be placed now.
   */
  private patternPlaced(placing: Placing, id: string): Drawing | null {
    const [clicked, other] = placing.points;
    if (!clicked || !other || clicked.time === other.time) return null;
    const { pane, key } = placing;
    const forward = clicked.time < other.time;
    const [from, to] = forward ? [clicked, other] : [other, clicked];
    const map = this.timeMap();
    const barOf = ({ time }: DrawingPoint) => wholeBar(map.logicalOf(time), Math.round);
    const bars = this.host
      .bars()
      .slice(barOf(from), barOf(to) + 1)
      .map(patternBar);
    if (bars.length < 2) return null;
    const { style } = this.newOf(id, 'bars-pattern', [from, to], key);
    const log = this.host.isLog?.(pane) ?? false;
    const at = forward ? 'first' : 'last';
    const points = placedPattern(bars, style.pattern, [from, to], log, at);
    return { ...newPatternDrawing(id, bars, points, key), style, points };
  }

  /**
   * An ellipse's second click with Shift held finishes it, a circle (the capture's account of
   * TradingView).
   */
  private circleNow(placing: Placing): boolean {
    return placing.tool === 'ellipse' && placing.index === 1 && placing.shift;
  }

  /**
   * A shape's points from its two clicks: a curve's two ends and its bend points (curveBends), an
   * ellipse's first axis and its third point a circle's (ellipseCircle); null when they can't be
   * placed now.
   */
  private completedShape(
    tool: DrawingTool,
    pane: number,
    ends: readonly DrawingPoint[],
  ): DrawingPoint[] | null {
    const px = this.toPixels(pane, ends);
    const [a, b] = px ?? [];
    if (!px || !a || !b) return null;
    const extra =
      tool === 'ellipse'
        ? [ellipseCircle(a, b)]
        : curveBends(a, b, tool === 'double-curve' ? 2 : 1);
    return this.fromPixels(pane, [a, b, ...extra], ends, px);
  }

  /** Points as pane pixels (x across, y down), or null when one can't be placed now. */
  private toPixels(pane: number, points: readonly DrawingPoint[]): Pt[] | null {
    const out: Pt[] = [];
    for (const point of points) {
      const x = this.timeToX(point.time);
      const y = this.host.priceToY(pane, point.price);
      if (x === null || y === null) return null;
      out.push({ x, y });
    }
    return out;
  }

  /**
   * Pane pixels back as times and prices: one at a known point's x, or y, keeps that point's time
   * or price, so a point a rule left alone comes back exactly as it was. Null when one can't.
   */
  private fromPixels(
    pane: number,
    points: readonly Pt[],
    known: readonly DrawingPoint[],
    knownAt: readonly Pt[],
  ): DrawingPoint[] | null {
    const map = this.timeMap();
    const out: DrawingPoint[] = [];
    for (const point of points) {
      const sameX = knownAt.findIndex((item) => item.x === point.x);
      const sameY = knownAt.findIndex((item) => item.y === point.y);
      const logical = sameX >= 0 ? null : this.host.xToLogical(point.x);
      const time =
        sameX >= 0
          ? (known[sameX] as DrawingPoint).time
          : logical === null
            ? NaN
            : map.timeOf(logical);
      const price =
        sameY >= 0 ? (known[sameY] as DrawingPoint).price : this.host.yToPrice(pane, point.y);
      if (price === null || !Number.isFinite(time)) return null;
      out.push({ time, price });
    }
    return out;
  }

  /**
   * A Fib wedge's third point for the pointer: as far from its first as its second is, on the bar
   * nearest there, at that arc's own height, no magnet (D7d: in TradingView's image the third
   * point is on a bar's middle, 1 px off the arc). A Sector's too (D9b: 0.2 px off in its image).
   */
  private wedgeEndAt(
    pane: number,
    points: readonly DrawingPoint[],
    towards: Pt,
  ): DrawingPoint | null {
    const [p1, p2] = this.toPixels(pane, points.slice(0, 2)) ?? [];
    if (!p1 || !p2) return null;
    const end = wedgeEnd(p1, p2, towards);
    return this.pointAt(pane, end.x, end.y, null);
  }

  /**
   * A Fib wedge's handle dragged (D7d), or a Sector's (D9b): its third point round its arc; its
   * first or second as any point goes, the third kept towards where it was, as far out as the second
   * now is.
   */
  private dragWedge(base: Drawing, handle: number, input: PointerInput): DrawingPoint[] | null {
    const points = base.points.map((point) => ({ ...point }));
    if (handle < 2) {
      const point = this.anchorAt(input);
      if (!point) return null;
      points[handle] = point;
    }
    const towards = handle < 2 ? this.toPixels(input.pane, base.points)?.[2] : input;
    const end = towards && this.wedgeEndAt(input.pane, points, towards);
    return end ? [...points.slice(0, 2), end] : null;
  }

  /**
   * A Gann box's or a Gann square's handle dragged, where it isn't its point alone that goes there
   * (D7e); undefined where it is. A box's two other corners each have one point's bar and the
   * other's price. With Shift a square keeps its ratio ("When moving the anchors of the Gann square
   * you can save its ratio": TradingView's Help Center, Gann square): the pointer's bar gives its
   * bars, and its price is as many times the ratio away, on the pointer's side, no magnet; with the
   * pointer on the other point's bar there's no ratio to keep, so the point goes with the pointer.
   */
  private dragGann(
    base: Drawing,
    handle: number,
    input: PointerInput,
  ): DrawingPoint[] | null | undefined {
    const [p1, p2] = base.points;
    if (!p1 || !p2) return undefined;
    if (base.tool === 'gann-box' && handle >= 2) {
      const to = this.anchorAt(input);
      if (!to) return null;
      return handle === 2
        ? [
            { time: p1.time, price: to.price },
            { time: to.time, price: p2.price },
          ]
        : [
            { time: to.time, price: p1.price },
            { time: p2.time, price: to.price },
          ];
    }
    if (base.tool !== 'gann-square' || !input.shift) return undefined;
    const bars = [p1, p2].map((point) => this.logicalOf(point.time));
    const ratio = gannRatio([p1.price, p2.price], bars);
    const still = handle === 0 ? p2 : p1;
    const to = this.pointAt(input.pane, input.x, input.y, null);
    if (!to) return null;
    const away = Math.abs(this.logicalOf(to.time) - this.logicalOf(still.time));
    if (ratio === null || away === 0) return undefined;
    const price = still.price + (to.price < still.price ? -1 : 1) * ratio * away;
    const moved = { time: to.time, price };
    return handle === 0 ? [moved, still] : [still, moved];
  }

  /**
   * A rectangle's second corner with Shift held: a square on screen, as wide as the pointer is
   * across, on its bar ("square rounded to a bar", the capture's account of TradingView). The Fib
   * circles' two points too, whose circles are round then (D7d).
   */
  private squareAt(input: PointerInput, from: DrawingPoint): DrawingPoint | null {
    const fx = this.timeToX(from.time);
    const fy = this.host.priceToY(input.pane, from.price);
    const logical = this.host.xToLogical(input.x);
    if (fx === null || fy === null || logical === null) return null;
    const bx = this.host.logicalToX(Math.round(logical)) ?? input.x;
    const corner = squareCorner({ x: fx, y: fy }, { x: bx, y: input.y });
    return this.pointAt(input.pane, corner.x, corner.y, null);
  }

  private stopPlacing(): void {
    this.placing = null;
    this.resume();
  }

  private moveDrag(input: PointerInput): void {
    const drag = this.drag;
    if (!drag || drag.originals.length === 0) return;
    if (!drag.moved && Math.hypot(input.x - drag.start.x, input.y - drag.start.y) < DRAG_START) {
      return;
    }
    if (!drag.moved) {
      drag.moved = true;
      // Cloning: the copies get their ids as the drag starts, the originals stay where they are.
      if (drag.clone) {
        drag.cloneIds = new Map(drag.originals.map((drawing) => [drawing.id, this.newId()]));
      }
    }
    if (drag.handle !== null) {
      const base = drag.originals[0] as Drawing;
      // A horizontal line has only a price; a vertical line moves only in time.
      const priceOnly = base.tool === 'horizontal-line';
      const timeOnly = base.tool === 'vertical-line';
      if (input.pane !== drag.pane) return;
      // The Text's handle sets its wrap width, by as far as the pointer has gone across (D5a); a
      // Callout's too, its box centred on its point, so twice as far (D5b).
      if (base.tool === 'text' || (base.tool === 'callout' && drag.handle === 2)) {
        const { text } = base.style;
        const grow = base.tool === 'callout' ? 2 : 1;
        const width = text.wrapWidth + grow * (input.x - drag.start.x);
        const wrapWidth = Math.round(Math.min(MAX_WRAP_WIDTH, Math.max(MIN_WRAP_WIDTH, width)));
        drag.current = [{ ...base, style: { ...base.style, text: { ...text, wrapWidth } } }];
        this.update();
        return;
      }
      // A Table's corner sizes it, its border a row or a column; a Signpost's square sets its
      // label's height on its bar (D5c); an emoji's or an icon's handle sizes and turns it (D5d1);
      // an Image's corner sizes it (D5d2).
      if (
        base.tool === 'table' ||
        base.tool === 'signpost' ||
        isIconTool(base.tool) ||
        base.tool === 'image'
      ) {
        const [point] = base.points;
        const next =
          base.tool === 'table'
            ? this.dragTable(base, drag.handle, input, drag.start)
            : isIconTool(base.tool)
              ? this.glyphDragged(base, input, drag.start)
              : base.tool === 'image'
                ? this.imageDragged(base, drag.handle, input, drag.start)
                : point
                  ? this.signpostAt(base, input.pane, point.time, input.y)
                  : null;
        if (!next) return;
        drag.current = [next];
        this.update();
        return;
      }
      const channel = this.dragChannel(base, drag.handle, input);
      if (channel === null) return;
      if (channel) {
        drag.current = [{ ...base, points: channel }];
        this.update();
        return;
      }
      const shaped = this.dragShape(base, drag.handle, input);
      if (shaped === null) return;
      if (shaped) {
        drag.current = [{ ...base, points: shaped }];
        this.update();
        return;
      }
      if (sliced(base.tool)) {
        const wedge = this.dragWedge(base, drag.handle, input);
        if (!wedge) return;
        drag.current = [{ ...base, points: wedge }];
        this.update();
        return;
      }
      const gann = isGannTool(base.tool) ? this.dragGann(base, drag.handle, input) : undefined;
      if (gann === null) return;
      if (gann) {
        drag.current = [{ ...base, points: gann }];
        this.update();
        return;
      }
      if (isPositionTool(base.tool)) {
        const position = this.dragPosition(base, drag.handle, input);
        if (!position) return;
        drag.current = [{ ...base, points: position }];
        this.update();
        return;
      }
      const points = base.points.map((point) => ({ ...point }));
      const across = points[1 - drag.handle];
      const other = points.length === 2 && shift45(base.tool) ? across : undefined;
      const point =
        base.tool === 'fib-circles' && input.shift && across
          ? this.squareAt(input, across)
          : this.anchorAt(input, other);
      const was = points[drag.handle];
      if (!point || !was) return;
      points[drag.handle] = {
        time: priceOnly ? was.time : point.time,
        price: timeOnly ? was.price : point.price,
      };
      // Either of Time cycles' points moves both up or down (D8c).
      drag.current = [{ ...base, points: settledPoints(base.tool, points, drag.handle) }];
    } else {
      const logical = this.host.xToLogical(input.x);
      if (logical === null || drag.startLogical === null) return;
      let bars = Math.round(logical - drag.startLogical);
      // Up and down by the pointer's own pixels, so a log scale moves them as the eye expects;
      // an anchored drawing across by them too (D5a).
      let dy = input.y - drag.start.y;
      let dx = input.x - drag.start.x;
      // Shift holds the move to the way the pointer went further: across or up and down
      // (Charting Library shortcuts: "Move a drawing horizontally or vertically | Drag + Shift").
      if (input.shift) {
        if (Math.abs(dx) >= Math.abs(dy)) dy = 0;
        else {
          bars = 0;
          dx = 0;
        }
      }
      const next: Drawing[] = [];
      for (const base of drag.originals) {
        // The one pressed from another pane than its own (a vertical line crossing it) moves
        // only in time; the others selected with it by the same pixels on their own panes.
        const own = base.id !== drag.id || this.host.paneIndex(base.pane) === drag.pane;
        let moved = this.movedBy(base, bars, own ? dy : 0, dx);
        if (!moved) return;
        const [target] = base.points;
        if (drag.boxOnly && target && moved !== base) {
          moved = { ...moved, points: [target, ...moved.points.slice(1)] };
        }
        const id = drag.cloneIds?.get(base.id) ?? base.id;
        next.push(id === moved.id ? moved : { ...moved, id });
      }
      drag.current = next;
    }
    this.update();
  }

  /**
   * A drawing moved by whole bars and by `dy` px of its own pane, as far as its tool moves: a
   * horizontal line only in price, a vertical line only in time; an anchored one by `dx` and `dy`
   * px, kept on its pane (D5a). Itself when it doesn't move; null when a price can't be placed
   * now.
   */
  private movedBy(base: Drawing, bars: number, dy: number, dx = 0): Drawing | null {
    const { anchored } = base;
    if (base.tool === 'signpost') return this.signpostMoved(base, bars, dy);
    if (anchored) {
      if (dx === 0 && dy === 0) return base;
      const pane = this.host.paneIndex(base.pane);
      const size = pane === null ? null : this.host.paneSize(pane);
      if (!size || size.width <= 0 || size.height <= 0) return null;
      const x = share(anchored.x + dx / size.width);
      const y = share(anchored.y + dy / size.height);
      return { ...base, anchored: { x, y } };
    }
    const across = base.tool === 'horizontal-line' ? 0 : bars;
    const pane = this.host.paneIndex(base.pane);
    const down = base.tool === 'vertical-line' || pane === null ? 0 : dy;
    if (across === 0 && down === 0) return base;
    const map = this.timeMap();
    const points: DrawingPoint[] = [];
    for (const point of base.points) {
      const y = down !== 0 && pane !== null ? this.host.priceToY(pane, point.price) : null;
      const price = y !== null && pane !== null ? this.host.yToPrice(pane, y + down) : point.price;
      if (price === null) return null;
      const time = across === 0 ? point.time : map.timeOf(map.logicalOf(point.time) + across);
      points.push({ time, price });
    }
    // A position's prices stay on the symbol's ticks (D9a).
    if (isPositionTool(base.tool) && down !== 0) {
      return { ...base, points: settledPoints(base.tool, points, 0, this.tickOf(pane ?? 0)) };
    }
    return { ...base, points };
  }

  /**
   * A position moved by the arrow keys (D9a): as any drawing is, but a tick at least up or down,
   * where a px is less than the half that would round to one.
   */
  private positionNudged(base: Drawing, bars: number, dy: number): Drawing | null {
    const moved = this.movedBy(base, bars, dy);
    if (!moved || dy === 0 || moved.points[0]?.price !== base.points[0]?.price) return moved;
    const tick = this.tickOf(this.host.paneIndex(base.pane) ?? 0);
    const shift = dy < 0 ? tick : -tick;
    const points = moved.points.map(({ time, price }) => ({ time, price: price + shift }));
    return { ...moved, points: settledPoints(base.tool, points, 0, tick) };
  }

  /**
   * A Signpost moved by whole bars and `dy` px (D5c): to the bar as many along, its label's far
   * edge as far up or down from where it shows, its position worked out again against the bar
   * it's on then, so the label follows the pointer. Itself when it doesn't move; null when it
   * can't be placed now.
   */
  private signpostMoved(base: Drawing, bars: number, dy: number): Drawing | null {
    if (bars === 0 && dy === 0) return base;
    const pane = this.host.paneIndex(base.pane);
    const [point] = base.points;
    if (pane === null || !point) return null;
    // Where the drawing given shows its label, not the one a drag shows now.
    const far = this.drawnSignpost(base, pane)?.handle.y;
    if (far === undefined) return null;
    const map = this.timeMap();
    const time = bars === 0 ? point.time : map.timeOf(map.logicalOf(point.time) + bars);
    return this.signpostAt(base, pane, time, far + dy);
  }

  /**
   * A Signpost moved by the arrow keys (D5c): along by whole bars, its position kept; up or down
   * by a per cent of its position a px, so its label goes on past its bar, from over it to under
   * it (a px from where it shows would stop at its bar, which the label keeps clear of: ours,
   * provisional §11). Itself when it doesn't move; null when it can't be placed now.
   */
  private signpostNudged(base: Drawing, bars: number, dy: number): Drawing | null {
    if (bars === 0 && dy === 0) return base;
    const pane = this.host.paneIndex(base.pane);
    const size = pane === null ? null : this.host.paneSize(pane);
    const [point] = base.points;
    if (pane === null || !size || size.height <= 0 || !point) return null;
    const map = this.timeMap();
    const time = bars === 0 ? point.time : map.timeOf(map.logicalOf(point.time) + bars);
    const was = base.position ?? SIGNPOST_POSITION;
    const position = Math.min(100, Math.max(-100, was - dy));
    // At 100 or -100, a press further leaves it as it is: no save and no undo step.
    if (bars === 0 && position === was) return base;
    const bar = this.barSpanAt(pane, time);
    const price = this.host.yToPrice(pane, edgeOfPosition(position, bar, size.height));
    if (price === null || !Number.isFinite(time)) return null;
    return { ...base, points: [{ time, price }], position };
  }

  /** A Signpost's parts on its pane as the drawing given has them, worked out afresh. */
  private drawnSignpost(drawing: Drawing, pane: number): SignpostParts | null {
    const size = this.host.paneSize(pane);
    return size ? (this.shapeOf(drawing, pane, size, true)?.signpost ?? null) : null;
  }

  /**
   * A Table's corner or border dragged (D5c): a corner where the pointer is, the corner across
   * from it staying, its columns and rows scaled to fit, none under its least (its top left
   * moving with a top or left corner, as a share of the pane where it's anchored); a border by
   * as far as the pointer has gone, its column or row alone. Null when it can't be placed now.
   */
  private dragTable(
    base: Drawing,
    handle: number,
    input: PointerInput,
    start: PointerInput,
  ): Drawing | null {
    const table = base.table;
    const size = this.host.paneSize(input.pane);
    const [point] = base.points;
    if (!table || !size || size.width <= 0 || size.height <= 0 || !point) return null;
    const x = this.timeToX(point.time);
    const y = this.host.priceToY(input.pane, point.price);
    const at = this.tablePoint(base, x === null || y === null ? null : { x, y }, size);
    if (!at) return null;
    const layout = this.layoutOf(base, at, null);
    const edge = edgeOf(handle);
    if (edge) {
      const dx = Math.round(input.x - start.x);
      const dy = Math.round(input.y - start.y);
      const next = resizeEdge(table, layout, edge, dx, dy);
      return next === table ? base : { ...base, table: next };
    }
    const sized = resizeTable(layout, handle, { x: input.x, y: input.y });
    const resized = { ...base, table: { ...table, widths: sized.widths, heights: sized.heights } };
    // Its top left moves with a left corner across and a top one down; the others keep it as
    // it was, to the last digit.
    const left = handle === 0 || handle === 1;
    const top = handle === 0 || handle === 2;
    if (!left && !top) return resized;
    const { anchored } = base;
    if (anchored) {
      return {
        ...resized,
        anchored: {
          x: left ? share(sized.left / size.width) : anchored.x,
          y: top ? share(sized.top / size.height) : anchored.y,
        },
      };
    }
    const logical = left ? this.host.xToLogical(sized.left) : null;
    const time = logical === null ? point.time : this.timeMap().timeOf(logical);
    const price = top ? this.host.yToPrice(input.pane, sized.top) : point.price;
    if (price === null || !Number.isFinite(time)) return null;
    return { ...resized, points: [{ time, price }] };
  }

  /**
   * A channel's handle dragged by channels.ts's rules; undefined for a handle that moves its own
   * point (every other tool's), null when it can't be placed now.
   */
  private dragChannel(
    base: Drawing,
    handle: number,
    input: PointerInput,
  ): DrawingPoint[] | null | undefined {
    const { tool } = base;
    if (tool !== 'parallel-channel' && tool !== 'flat-top-bottom' && tool !== 'disjoint-channel') {
      return undefined;
    }
    const anchor = this.anchorAt(input);
    const at = this.toLogical(input.pane, base.points);
    const to = anchor ? this.toLogical(input.pane, [anchor])?.[0] : undefined;
    if (!anchor || !at || !to) return null;
    const next = dragChannelHandle(tool, at, handle, to);
    if (!next) return undefined;
    return this.fromLogical(input.pane, next, [...base.points, anchor], [...at, to]);
  }

  /**
   * A shape's handle dragged by its tool's rule (shapes.ts, D4a), the pointer on its bar at the
   * magnet's price: a rectangle's corner a square with Shift, a circle's edge point at 45° steps.
   * Undefined for a handle that moves its own point (a triangle's, a curve's, a path's, a
   * polyline's), null when it can't be placed now.
   */
  private dragShape(
    base: Drawing,
    handle: number,
    input: PointerInput,
  ): DrawingPoint[] | null | undefined {
    const { tool } = base;
    // A line's (the Arrow's) and a one-point drawing's (an Arrow mark's) move their own point.
    if (!isGeometricTool(tool) || isLineTool(tool) || TOOL_POINTS[tool] < 2) return undefined;
    const [p0, p1] = base.points;
    if (!p0 || !p1) return null;
    let anchor: DrawingPoint | null;
    if (tool === 'rectangle' && input.shift && handle <= 3) {
      // The corner across from the one dragged stays: corners 0 and 2, 1 and 3 face each other.
      const opposite = [
        p1,
        { time: p0.time, price: p1.price },
        p0,
        { time: p1.time, price: p0.price },
      ][handle] as DrawingPoint;
      anchor = this.squareAt(input, opposite);
    } else if (tool === 'circle' && handle === 1) {
      anchor = this.anchorAt(input, p0);
    } else {
      anchor = this.anchorAt(input);
    }
    const px = this.toPixels(input.pane, base.points);
    const to = anchor ? this.toPixels(input.pane, [anchor])?.[0] : undefined;
    if (!anchor || !px || !to) return null;
    const next = dragShapeHandle(tool, px, handle, to);
    if (next === undefined) return undefined;
    if (next === null) return null;
    return this.fromPixels(input.pane, next, [...base.points, anchor], [...px, to]);
  }

  private endDrag(): void {
    this.drag = null;
    this.resume();
  }

  /** A measurement or Zoom in's area being made, not one left on the chart (D6a). */
  private makingSpan(): Span | null {
    const span = this.span;
    return span && span.state !== 'done' ? span : null;
  }

  /** A measurement, or Zoom in's area, starts where it's pressed (D6a). */
  private startSpan(kind: PointerMode, input: PointerInput): void {
    this.suspend();
    const point = this.spanPoint(kind, input);
    if (point) {
      this.span = {
        kind,
        pane: input.pane,
        from: point,
        to: { ...point },
        state: 'pressed',
        downAt: { x: input.x, y: input.y },
        dragged: false,
      };
      this.setHover(null, null);
    }
    this.update();
  }

  /** Its end goes where the pointer is; a press moved DRAG_START px is a drag (D6a). */
  private moveSpan(span: Span, input: PointerInput): void {
    const point = this.spanPoint(span.kind, input);
    if (point) span.to = point;
    if (
      span.state === 'pressed' &&
      Math.hypot(input.x - span.downAt.x, input.y - span.downAt.y) >= DRAG_START
    ) {
      span.dragged = true;
    }
  }

  /**
   * A point of a measurement where the pointer is, kept on its pane: on the bar under it, at its
   * price, the magnet taking the bar's as it does a drawing's point (Ctrl/⌘ turning it on or off);
   * TradingView's measurements count whole bars ("169 bars": its GIF, January 2025). Zoom in's,
   * between bars too and with no magnet: its area is where the pointer goes (ours, §11).
   */
  private spanPoint(kind: PointerMode, input: PointerInput): DrawingPoint | null {
    // On its pixels, the last ones the pane's width and height less one.
    const size = this.host.paneSize(input.pane);
    const x = size ? Math.min(size.width - 1, Math.max(0, input.x)) : input.x;
    const y = size ? Math.min(size.height - 1, Math.max(0, input.y)) : input.y;
    if (kind === 'zoom') return this.strokeAt(input.pane, x, y);
    const { magnetOn, magnet } = this.settings;
    const on = input.mod ? !magnetOn : magnetOn;
    return this.pointAt(input.pane, x, y, on ? magnet : null);
  }

  /**
   * Its end set (D6a): a measurement stays on the chart, the ruler going off (TradingView's GIF,
   * January 2025: lit while measuring, dark once it's left); Zoom in's area is zoomed into, and the
   * magnifier goes off.
   */
  private finishSpan(span: Span): void {
    if (span.kind === 'measure') {
      span.state = 'done';
    } else {
      this.span = null;
      const area = this.zoomAreaOf(span);
      if (area) this.events.onZoom?.(area);
    }
    if (this.settings.mode) this.events.onModeDone?.();
  }

  /**
   * The area to zoom into: its bars and prices, or null when it's under DRAG_START px across (a
   * click, not an area: ours, §11). Under DRAG_START px tall, its prices are the chart's to keep.
   */
  private zoomAreaOf(span: Span): ZoomArea | null {
    const [a, b] = this.toPixels(span.pane, [span.from, span.to]) ?? [];
    if (!a || !b || Math.abs(b.x - a.x) < DRAG_START) return null;
    const from = this.logicalOf(span.from.time);
    const to = this.logicalOf(span.to.time);
    if (!Number.isFinite(from) || !Number.isFinite(to)) return null;
    const tall = Math.abs(b.y - a.y) >= DRAG_START;
    return {
      pane: span.pane,
      from: Math.min(from, to),
      to: Math.max(from, to),
      low: tall ? Math.min(span.from.price, span.to.price) : null,
      high: tall ? Math.max(span.from.price, span.to.price) : null,
    };
  }

  private suspend(): void {
    if (this.panningOff) return;
    this.panningOff = true;
    this.host.setPanning(false);
  }

  private resume(): void {
    if (!this.panningOff || this.placing || this.drag || this.box || this.makingSpan()) return;
    this.panningOff = false;
    this.host.setPanning(true);
  }

  private update(): void {
    this.askProfiles();
    this.version++;
    this.updateCursor();
    this.tellMeasure();
    this.host.requestUpdate();
  }

  /** The app is told when a measurement starts, is left on the chart, or goes (D6a). */
  private tellMeasure(): void {
    const span = this.span;
    const state = span?.kind !== 'measure' ? null : span.state === 'done' ? 'shown' : 'measuring';
    if (state === this.measureTold) return;
    this.measureTold = state;
    this.events.onMeasure?.(state);
  }

  /**
   * The cursor: a crosshair while drawing, a pointer over a drawing or its alert mark (D6b), an
   * I-beam over the text a click types in (D5a), a resize cursor over a selected Table's border
   * and while it's dragged (D5c), and otherwise the cursor mode's (provisional, §11).
   */
  private updateCursor(): void {
    const { tool, cursor, mode } = this.settings;
    let next: string | null;
    if (tool || this.placing || mode || this.makingSpan()) next = 'crosshair';
    else if (this.drag || this.hover) {
      next =
        cursor === 'eraser'
          ? 'eraser'
          : (this.edgeCursor() ?? (!this.drag && this.hoverText ? 'text' : 'pointer'));
    } else next = cursor === 'cross' ? 'crosshair' : cursor === 'arrow' ? 'default' : cursor;
    // "Hover your cursor over the mark to see a tooltip with a description" (TradingView's Help
    // Center, Manage alerts; D7b): not while the drawing is dragged.
    const tooltip = this.drag ? null : (this.hoverMark?.title ?? null);
    if (tooltip !== this.tooltip) {
      this.tooltip = tooltip;
      this.host.setTooltip?.(tooltip);
    }
    if (next === this.cursor) return;
    this.cursor = next;
    this.host.setCursor(next);
  }

  /**
   * Over a Table's border, or dragging it: a column's ⇔, a row's ⇕, both where they cross (ours:
   * TradingView's cursors there aren't seen, provisional §11; D5c). Null elsewhere.
   */
  private edgeCursor(): string | null {
    const drag = this.drag;
    const at = drag
      ? drag.handle === null
        ? null
        : { id: drag.id, point: drag.handle }
      : this.hoverHandle;
    if (!at || this.find(at.id)?.tool !== 'table') return null;
    const edge = edgeOf(at.point);
    if (!edge) return null;
    if (edge.row !== null && edge.column !== null) return 'move';
    return edge.row !== null ? 'row-resize' : 'col-resize';
  }
}

/** A share of a pane, kept on it: 0 to 1. */
function share(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/** Two boxes that overlap or touch. */
function rectsMeet(a: Rect, b: Rect): boolean {
  return a.left <= b.right && b.left <= a.right && a.top <= b.bottom && b.top <= a.bottom;
}

/** A bar's index rounded by `round`, one a hair off a whole bar staying on it. */
function wholeBar(logical: number, round: (value: number) => number): number {
  const near = Math.round(logical);
  return Math.abs(logical - near) < 1e-6 ? near : round(logical);
}

/** Two points in one place: the same time and price. */
function samePoint(p?: DrawingPoint, q?: DrawingPoint): boolean {
  return p !== undefined && q !== undefined && p.time === q.time && p.price === q.price;
}

/** Points without one that repeats the point before it. */
function withoutRepeats(points: readonly DrawingPoint[]): DrawingPoint[] {
  return points.filter((point, i) => i === 0 || !samePoint(point, points[i - 1]));
}

/**
 * Points that make nothing to see or take, so nothing is drawn: a line's two, or a channel's
 * first line's, in one place; a regression trend's on one bar; a pitchfork's three in one place;
 * fewer than two of a drawing of any number of points, or all of them in one place (D4b), as a
 * chart pattern's (D8a) and an Elliott wave's (D8b); Time cycles' or a Sine line's on one bar, as
 * wide as nothing (D8c), and a Bars pattern's, of one bar alone (D9b). Never a note's, nor a Fixed
 * range profile's, which one bar has too (D9c).
 */
function degenerate(tool: DrawingTool, points: readonly DrawingPoint[]): boolean {
  const [a, b, c] = points;
  // A note shows its box, label or balloon wherever its points are, in one place too (D5b).
  if (isNoteTool(tool) || isVolumeTool(tool)) return false;
  if (hasAnyPoints(tool)) return points.length < 2 || points.every((point) => samePoint(point, a));
  if (isPatternTool(tool) || isElliottTool(tool)) {
    return points.every((point) => samePoint(point, a));
  }
  if (points.length < 2) return false;
  if (
    tool === 'regression-trend' ||
    tool === 'time-cycles' ||
    tool === 'sine-line' ||
    tool === 'bars-pattern'
  ) {
    return a?.time === b?.time;
  }
  if (isPitchforkTool(tool) || tool === 'pitchfan' || tool === 'triangle') {
    return samePoint(a, b) && samePoint(b, c);
  }
  return samePoint(a, b);
}

/**
 * The tools typed in at once when placed: the Text (D5a), the Note and the Callout (D5b), the
 * Signpost (D5c). A Table isn't: its cells are typed in once one is clicked.
 */
function typedAtOnce(tool: DrawingTool): boolean {
  return tool === 'text' || tool === 'note' || tool === 'callout' || tool === 'signpost';
}

/**
 * The tools whose second point Shift holds at 45° steps from the first: the lines and channels
 * (D1, D2), a circle's radius, a rotated rectangle's first edge and an ellipse's first axis
 * (TradingView's blog, Alignment of drawings at 45 degrees on mobile devices, 8 August 2024, lists
 * Circle, Rectangle, Rotated Rectangle and Ellipse), and an Arrow marker's tip (the same list's
 * Arrow Marker, D4c), and a Fib speed resistance fan's second point (the list's too, D7c). A
 * rectangle's Shift makes a square instead; a triangle, an arc and the
 * curves have none ("Removed Shift rules TV does not have: … triangle", the capture's changelog),
 * nor the Path, Polyline, Brush and Highlighter, which that list leaves out too (D4b), nor the
 * notes, which TradingView's sources give none (ours, provisional §11; D5b), nor a Table or a
 * Signpost, which have one point (D5c).
 */
function shift45(tool: DrawingTool): boolean {
  // Nor the measurers, whose box takes each point's price and time as they are (D6a; ours,
  // provisional §11: TradingView's sources give them no Shift rule), nor the other Fib tools
  // (D7a: its shortcuts page has "Trendline or Channel + Shift", provisional §11; D7c: the blog's
  // list has the fan, but not the time tools or the Pitchfan; D7d: it has the Fib circles, whose
  // Shift makes them round, `squares`, but not the spiral, the arcs or the wedge), nor the Gann
  // tools (D7e: that list has none; its shortcuts page's "Enable Gann box fixed increments | Hold
  // Shift" doesn't say what those are, so it's left out: §11), nor the chart patterns, the Elliott
  // waves and the cycles (D8a to D8c: that list has none either), nor the forecasting tools (D9a,
  // D9b: nor them) and the volume-based ones (D9c: nor them).
  if (
    isForecastingTool(tool) ||
    isVolumeTool(tool) ||
    isNoteTool(tool) ||
    isMeasurerTool(tool) ||
    isPatternGroupTool(tool) ||
    (isFibOrGannTool(tool) && tool !== 'fib-speed-resistance-fan') ||
    tool === 'table' ||
    tool === 'signpost'
  ) {
    return false;
  }
  if (!isGeometricTool(tool) || isLineTool(tool)) return true;
  return (
    tool === 'circle' ||
    tool === 'rotated-rectangle' ||
    tool === 'ellipse' ||
    tool === 'arrow-marker'
  );
}

/** The tools whose third point is on the arc their first two make: a Fib wedge, a Sector. */
function sliced(tool: DrawingTool): boolean {
  return tool === 'fib-wedge' || tool === 'sector';
}

/**
 * The tools whose two points Shift makes a square's corners, on screen: a rectangle (D4a), and the
 * Fib circles, "perfectly round" with it (TradingView's Help Center, Fib circles; D7d).
 */
function squares(tool: DrawingTool): boolean {
  return tool === 'rectangle' || tool === 'fib-circles';
}

/**
 * The level whose ray is nearest a point within reach of it, on a fan or a Pitchfan (D7c), and
 * the list it's one of; or whose circle or arc is (D7d), or whose line on a Gann tool (D7e); null
 * on none.
 */
function rayAt(shape: PlacedShape, at: Pt): { index: number; list?: LevelList } | null {
  let best: { index: number; list?: LevelList; distance: number } | null = null;
  const consider = (
    index: number,
    list: LevelList | undefined,
    width: number,
    distance: number,
  ) => {
    if (distance > LINE_HIT + width / 2 || (best && distance >= best.distance)) return;
    best = { index, list, distance };
  };
  for (const { level, list, width, a, b } of shape.looks) {
    if (level !== undefined) consider(level, list, width, distanceToSegment(at, a, b));
  }
  for (const arc of shape.arcs) consider(arc.level, arc.list, arc.width, distanceToArc(at, arc));
  return best;
}

/** A path's segments, its last back to its first when it's closed. */
function segmentsOf(path: ShapePath): [Pt, Pt][] {
  const { points, closed } = path;
  const out: [Pt, Pt][] = [];
  for (let i = 1; i < points.length; i++) out.push([points[i - 1] as Pt, points[i] as Pt]);
  const first = points[0];
  const last = points[points.length - 1];
  if (closed && first && last && points.length > 2) out.push([last, first]);
  return out;
}

/**
 * A point on one of a shape's lines: its lines, its own-look lines, arcs or paths, a cycle's (D8c)
 * or one of D9b's, within reach; or on one of its solid parts, inside it or within reach of its
 * edge (D4c).
 */
function onLineOf(shape: PlacedShape, at: Pt): boolean {
  const reach = LINE_HIT + shape.drawing.style.width / 2;
  return (
    shape.lines.some(([a, b]) => distanceToSegment(at, a, b) <= reach) ||
    shape.looks.some(
      (look) => distanceToSegment(at, look.a, look.b) <= LINE_HIT + look.width / 2,
    ) ||
    shape.arcs.some((arc) => distanceToArc(at, arc) <= LINE_HIT + arc.width / 2) ||
    shape.paths.some((path) =>
      segmentsOf(path).some(([a, b]) => distanceToSegment(at, a, b) <= reach),
    ) ||
    shape.bodies.some(
      (body) =>
        insidePolygon(at, body.points) ||
        segmentsOf({ points: body.points, closed: true }).some(
          ([a, b]) => distanceToSegment(at, a, b) <= LINE_HIT + body.edge / 2,
        ),
    ) ||
    (shape.cycle !== null && distanceToCycle(shape.cycle, at) <= reach) ||
    (shape.forecasting !== null && onForecasting(shape.forecasting, at, reach))
  );
}
