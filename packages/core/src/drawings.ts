import {
  DEFAULT_EMOJI,
  DEFAULT_ICON,
  GLYPH_ANGLE,
  GLYPH_SIZE,
  glyphAngle,
  isEmoji,
  isIcon,
  MAX_GLYPH_SIZE,
  MIN_GLYPH_SIZE,
  PIN_EMOJI,
} from './drawingGlyphs.ts';
import {
  DEFAULT_FORECAST,
  DEFAULT_GHOST,
  DEFAULT_PATTERN,
  DEFAULT_SECTOR,
  FORECAST_COLORS,
  type ForecastSettings,
  type GhostSettings,
  ghostSeed,
  MAX_GHOST_AVERAGE,
  MAX_GHOST_VARIANCE,
  MAX_PATTERN_BARS,
  MIN_GHOST_AVERAGE,
  PATTERN_MODES,
  type PatternBar,
  type PatternSettings,
  placedPattern,
  type SectorColors,
} from './forecasts.ts';
import { BARS_PLACE, isPlace, OLDER, settlePlaces } from './paintOrder.ts';
import {
  ACCOUNT_CURRENCIES,
  DEFAULT_POSITION,
  MAX_POSITION_NUMBER,
  MAX_QTY_PRECISION,
  MIN_POSITION_NUMBER,
  POSITION_STATS,
  type PositionSettings,
  RISK_MODES,
  toTick,
} from './positions.ts';
import type { Resolution } from './resolution.ts';
import {
  copyProfile,
  copyVwap,
  DEFAULT_PROFILE,
  DEFAULT_VWAP,
  MAX_ROW_SIZE,
  MAX_VWAP_MULTIPLIER,
  MIN_ROW_SIZE,
  PROFILE_PLACEMENTS,
  PROFILE_VOLUMES,
  type ProfileSettings,
  ROWS_LAYOUTS,
  VWAP_BAND_MODES,
  type VwapSettings,
} from './volumeTools.ts';

/**
 * The user's drawings on the chart (docs/SPEC.md §5.27, milestone D1): TradingView's drawing
 * tools, each a few anchor points (a bar's time and a price) with its style. The gateway keeps
 * them per symbol in `data/drawings.json`; a drawing shows on every interval unless its
 * Visibility tab says otherwise, as on TradingView (Help Center, How to set drawing visibility on
 * different intervals).
 *
 * Defaults are TradingView's as far as they're known: the line tools' blue #2962FF at 2 px comes
 * from a third-party capture of TradingView's factory defaults (deepentropy/lightweight-charts-
 * drawing, MIT) and agrees with TradingView's own Path tool default (Charting Library docs,
 * PathLineToolOverrides). The channels' and pitchforks' (D2) are TradingView's own, from its
 * Charting Library docs' overrides for each tool (read 2026-11-25), but the parallel channel's
 * extra levels, which the docs don't list yet, from the same third-party capture. Provisional
 * until measured from the user's screenshots (§11).
 */

/** The Lines section of TradingView's trend line tools, in its menu's order (the user's screenshot). */
export const LINE_TOOLS = [
  'trend-line',
  'ray',
  'info-line',
  'extended-line',
  'trend-angle',
  'horizontal-line',
  'horizontal-ray',
  'vertical-line',
  'cross-line',
] as const;

/** The Channels section, under the Lines (the user's screenshot of 25 November; D2). */
export const CHANNEL_TOOLS = [
  'parallel-channel',
  'regression-trend',
  'flat-top-bottom',
  'disjoint-channel',
] as const;

/** The Pitchforks section, under the Channels (D2). */
export const PITCHFORK_TOOLS = [
  'pitchfork',
  'schiff-pitchfork',
  'modified-schiff-pitchfork',
  'inside-pitchfork',
] as const;

/** TradingView's trend line tools: its toolbar's first group, whose menu has these three sections. */
export const TREND_LINE_TOOLS = [...LINE_TOOLS, ...CHANNEL_TOOLS, ...PITCHFORK_TOOLS] as const;

/**
 * The Fibonacci section of TradingView's "Gann and Fibonacci tools", its toolbar's second group
 * (the user's screenshot of its menu, 24 December 2026), in that menu's order: a retracement, a
 * trend-based extension and a channel (D7a); a time zone, a speed resistance fan and a trend-based
 * time (D7c); circles, a spiral, speed resistance arcs and a wedge (D7d); a pitchfan (D7c). Its
 * Gann section is `GANN_TOOLS`.
 */
export const FIB_TOOLS = [
  'fib-retracement',
  'trend-based-fib-extension',
  'fib-channel',
  'fib-time-zone',
  'fib-speed-resistance-fan',
  'trend-based-fib-time',
  'fib-circles',
  'fib-spiral',
  'fib-speed-resistance-arcs',
  'fib-wedge',
  'pitchfan',
] as const;

/** The Fib tools whose levels are prices, along a line of the chart's (D7a). */
export const FIB_PRICE_TOOLS = [
  'fib-retracement',
  'trend-based-fib-extension',
  'fib-channel',
] as const;

/** The Fib tools whose levels are times, each a line down the whole pane (D7c). */
export const FIB_TIME_TOOLS = ['fib-time-zone', 'trend-based-fib-time'] as const;

/** The Fib tools drawn round a point, their levels rings or arcs, and the spiral (D7d). */
export const FIB_ROUND_TOOLS = [
  'fib-circles',
  'fib-spiral',
  'fib-speed-resistance-arcs',
  'fib-wedge',
] as const;

/**
 * The Gann section of the same menu, under the Fibonacci one, in its order (TradingView's Help
 * Center, Gann square, its image of the menu, 2025: "GANN", Gann Box, Gann Square Fixed, Gann
 * Square, Gann Fan; docs/SPEC.md §4.49, D7e): a box of price and time levels; a square of five
 * units a side with its fans and arcs, a unit as long as its two points are apart; the same
 * between two opposite corners; a fan of nine angles.
 */
export const GANN_TOOLS = ['gann-box', 'gann-square-fixed', 'gann-square', 'gann-fan'] as const;

/**
 * The Chart patterns section of TradingView's Patterns, its toolbar's group after the Gann and
 * Fibonacci tools, in its menu's order ("CHART PATTERNS": the user's screenshot of 27 December
 * 2026; docs/SPEC.md §4.54, D8a): each a solid line through its points, dotted lines between some
 * of them, and its labels in boxes, worked out by the chart's `patterns.ts`. The menu's Elliott
 * waves and Cycles are below.
 */
export const PATTERN_TOOLS = [
  'xabcd-pattern',
  'cypher-pattern',
  'head-and-shoulders',
  'abcd-pattern',
  'triangle-pattern',
  'three-drives-pattern',
] as const;

/**
 * The Elliott waves section of the same menu, under its Chart patterns, in its order ("ELLIOTT
 * WAVES": the user's screenshot of 27 December 2026; docs/SPEC.md §4.55, D8b): each a line through
 * its points and a number or a letter at every one but the first, written as its degree writes
 * them, worked out by the chart's `waves.ts`.
 */
export const ELLIOTT_TOOLS = [
  'elliott-impulse-wave',
  'elliott-correction-wave',
  'elliott-triangle-wave',
  'elliott-double-combo-wave',
  'elliott-triple-combo-wave',
] as const;

/**
 * The Cycles section of the same menu, its last, in its order ("CYCLES": the user's screenshot of
 * 27 December 2026; docs/SPEC.md §4.56, D8c): vertical lines from its first point through its
 * second and on, as far apart; half circles as wide as its points are apart, both ways; a sine
 * whose low and next high are its points. None has an end, so each is worked out for what shows
 * alone, by the chart's `cycles.ts`.
 */
export const CYCLE_TOOLS = ['cyclic-lines', 'time-cycles', 'sine-line'] as const;

/**
 * The positions, the first two of the Forecasting section below (docs/SPEC.md §4.58, D9a): a trade
 * planned on the chart, its entry, target and stop, with its size and its result worked out
 * (positions.ts).
 */
export const POSITION_TOOLS = ['long-position', 'short-position'] as const;

/**
 * The Forecasting section of TradingView's "Forecasting and measurement tools", its toolbar's group
 * after the Patterns, in its menu's order ("FORECASTING": the user's screenshot of 28 December
 * 2026): the positions, then D9b's four (docs/SPEC.md §4.59; forecasts.ts): a curve from a price
 * now to one forecast for a date, with whether it came true; the chart's bars copied, to be put
 * and stretched elsewhere; made-up candles along a path clicked; a slice of a circle.
 */
export const FORECASTING_TOOLS = [
  ...POSITION_TOOLS,
  'position-forecast',
  'bars-pattern',
  'ghost-feed',
  'sector',
] as const;

/**
 * The Volume-based section of the same menu, between the two ("VOLUME-BASED": the user's screenshot
 * of 28 December 2026; docs/SPEC.md §4.60, D9c): the average price weighted by volume from a bar
 * on; the volume traded at each price between two bars, and from one bar on (volumeTools.ts,
 * vwap.ts, volumeProfile.ts).
 */
export const VOLUME_TOOLS = ['anchored-vwap', 'fixed-range-profile', 'anchored-profile'] as const;

/**
 * The Measurers section of the same menu, its last ("With measurers, you can gauge time and date":
 * its Help Center, Drawing tools available on TradingView; D6a). The Volume-based one between the
 * two is D9c's (docs/SPEC.md §8).
 */
export const MEASURER_TOOLS = ['price-range', 'date-range', 'date-price-range'] as const;

/**
 * The Brushes section of TradingView's Geometric shapes group, its first (its menu, Help Center
 * images of 2025 and 2026; D4b): strokes drawn freehand, pressed, dragged and let go.
 */
export const BRUSH_TOOLS = ['brush', 'highlighter'] as const;

/**
 * The Arrows section of TradingView's Geometric shapes group, between its Brushes and its Shapes,
 * in its menu's order (its Help Center images of 2025 and 2026; D4c): the Arrow marker, a filled
 * arrow from its tail to its tip with text at its tail; the Arrow, the trend line with an arrow
 * at its end; the Arrow marks, a fixed-size arrow pointing at one point.
 */
export const ARROW_TOOLS = ['arrow-marker', 'arrow', 'arrow-mark-up', 'arrow-mark-down'] as const;

/**
 * The Shapes section of TradingView's Geometric shapes group, in its menu's order (its Help
 * Center images of 2025 and 2026): D4a's shapes with a set number of points, and D4b's Path and
 * Polyline, drawn click by click.
 */
export const SHAPE_TOOLS = [
  'rectangle',
  'rotated-rectangle',
  'path',
  'circle',
  'ellipse',
  'polyline',
  'triangle',
  'arc',
  'curve',
  'double-curve',
] as const;

/** TradingView's Geometric shapes group: its Brushes, its Arrows, then its Shapes (D4a to D4c). */
export const GEOMETRIC_TOOLS = [...BRUSH_TOOLS, ...ARROW_TOOLS, ...SHAPE_TOOLS] as const;

/**
 * The tools drawn click by click with as many points as clicked (TradingView's Help Center,
 * Path: "an unlimited number of pivot points"; Polyline), finished by a double-click, Esc or a
 * right-click, a polyline also by a click on its first point (D4b). A Ghost feed too ("You can do
 * this for as many points as you like. To end the Ghost feed, Double-click on the last point.": a
 * third party's tutorial on TradingView's chart, iorad; the other two ends are the Path's here,
 * provisional §11; D9b).
 */
export const CLICK_TOOLS = ['path', 'polyline', 'ghost-feed'] as const;

/**
 * The notes of TradingView's Text and notes section, after its Text, in its menu's order (its
 * image of spring 2026, which has the Table and the Signpost between them too, D5c's, in
 * ANNOTATION_TOOLS below, and an Anchored text, ours the Text's Anchor; docs/SPEC.md §4.35,
 * D5b): the Note, a box of text with a line to the point
 * it's about; the Price note, a label of its first point's price with a line to it; the Pin, a
 * marker whose text shows in a box over it; the Callout, a box of text with a pointer to a
 * point; the Comment, a balloon of text whose corner is its point; the Price label, its point's
 * price in a label pointing at it; the Flag mark, a small flag.
 */
export const NOTE_TOOLS = [
  'note',
  'price-note',
  'pin',
  'callout',
  'comment',
  'price-label',
  'flag-mark',
] as const;

/**
 * The Text and notes section of TradingView's Annotation group, the toolbar's group after its
 * Geometric shapes ("TEXT AND NOTES", its menu's first section in its image of spring 2026, the
 * last seen; docs/SPEC.md §4.31), in its menu's order: the Text (D5a), the notes (D5b), and
 * among them the Table after the Pin and the Signpost before the Flag mark (D5c; its images of
 * September 2025 and spring 2026, which also have an Anchored text: ours is the Text's Anchor).
 */
export const ANNOTATION_TOOLS = [
  'text',
  'note',
  'price-note',
  'pin',
  'table',
  'callout',
  'comment',
  'price-label',
  'signpost',
  'flag-mark',
] as const;

/**
 * The Content section of TradingView's Annotation group, after its Text and notes ("CONTENT":
 * Image, Post, Idea in its menu's image of spring 2026; Image, Tweet, Idea in its Help Center's
 * of September 2025): the Image, a picture of one's own on the chart, a point at its centre with
 * its box's size on the screen (`DrawingImage`; docs/SPEC.md §5.27, D5d2). Its Post and Idea show
 * an X post or a TradingView idea fetched from their sites, left out (docs/SPEC.md §3).
 */
export const CONTENT_TOOLS = ['image'] as const;

/**
 * TradingView's Icons group, the toolbar's group after its Annotation group (its Help Center,
 * Drawing tools available, its image of August 2026; How to chart with emojis, its images of
 * September 2025): an emoji and an icon, each placed from its panel's Emojis or Icons tab, a
 * point at its centre with a size and an angle (`DrawingGlyph`; docs/SPEC.md §5.27, D5d1). Its
 * Stickers are TradingView's own artwork, left out (docs/SPEC.md §3).
 */
export const ICON_TOOLS = ['emoji', 'icon'] as const;

/** Every tool a drawing can be made with, in the toolbar's order. */
export const DRAWING_TOOLS = [
  ...TREND_LINE_TOOLS,
  ...FIB_TOOLS,
  ...GANN_TOOLS,
  ...PATTERN_TOOLS,
  ...ELLIOTT_TOOLS,
  ...CYCLE_TOOLS,
  ...FORECASTING_TOOLS,
  ...VOLUME_TOOLS,
  ...MEASURER_TOOLS,
  ...GEOMETRIC_TOOLS,
  ...ANNOTATION_TOOLS,
  ...CONTENT_TOOLS,
  ...ICON_TOOLS,
] as const;
export type DrawingTool = (typeof DRAWING_TOOLS)[number];
export type ContentTool = (typeof CONTENT_TOOLS)[number];
/** A tool of the Annotation group: its Text and notes (`ANNOTATION_TOOLS`) or its Content. */
export type AnnotationTool = (typeof ANNOTATION_TOOLS)[number] | ContentTool;
export type IconTool = (typeof ICON_TOOLS)[number];
export type NoteTool = (typeof NOTE_TOOLS)[number];
export type PitchforkTool = (typeof PITCHFORK_TOOLS)[number];
export type ShapeTool = (typeof SHAPE_TOOLS)[number];
export type BrushTool = (typeof BRUSH_TOOLS)[number];
export type ArrowTool = (typeof ARROW_TOOLS)[number];
export type LineTool = (typeof LINE_TOOLS)[number];
export type GeometricTool = (typeof GEOMETRIC_TOOLS)[number];
export type ClickTool = (typeof CLICK_TOOLS)[number];
export type PositionTool = (typeof POSITION_TOOLS)[number];
export type ForecastingTool = (typeof FORECASTING_TOOLS)[number];
export type VolumeTool = (typeof VOLUME_TOOLS)[number];
/** A Fixed range volume profile or an Anchored one (D9c). */
export type ProfileTool = Exclude<VolumeTool, 'anchored-vwap'>;
export type MeasurerTool = (typeof MEASURER_TOOLS)[number];
/** A tool of the "Forecasting and measurement tools" group, whichever its section. */
export type ForecastGroupTool = ForecastingTool | VolumeTool | MeasurerTool;
export type FibTool = (typeof FIB_TOOLS)[number];
export type FibPriceTool = (typeof FIB_PRICE_TOOLS)[number];
export type FibTimeTool = (typeof FIB_TIME_TOOLS)[number];
export type FibRoundTool = (typeof FIB_ROUND_TOOLS)[number];
export type GannTool = (typeof GANN_TOOLS)[number];
export type GannSquareTool = 'gann-square' | 'gann-square-fixed';
export type PatternTool = (typeof PATTERN_TOOLS)[number];
export type ElliottTool = (typeof ELLIOTT_TOOLS)[number];
export type CycleTool = (typeof CYCLE_TOOLS)[number];
/** A tool of the Patterns group: its Chart patterns (D8a), Elliott waves (D8b) or Cycles (D8c). */
export type PatternGroupTool = PatternTool | ElliottTool | CycleTool;

export function isDrawingTool(value: unknown): value is DrawingTool {
  return typeof value === 'string' && (DRAWING_TOOLS as readonly string[]).includes(value);
}

export function isPitchforkTool(value: unknown): value is PitchforkTool {
  return typeof value === 'string' && (PITCHFORK_TOOLS as readonly string[]).includes(value);
}

/** In the "Gann and Fibonacci tools" group's Fibonacci section (D7a, D7c). */
export function isFibTool(value: unknown): value is FibTool {
  return (FIB_TOOLS as readonly unknown[]).includes(value);
}

/** The retracement, the trend-based extension or the channel: levels of price (D7a). */
export function isFibPriceTool(value: unknown): value is FibPriceTool {
  return (FIB_PRICE_TOOLS as readonly unknown[]).includes(value);
}

/** The time zone or the trend-based time: levels of time (D7c). */
export function isFibTimeTool(value: unknown): value is FibTimeTool {
  return (FIB_TIME_TOOLS as readonly unknown[]).includes(value);
}

/** The Fib circles, spiral, speed resistance arcs or wedge (D7d). */
export function isFibRoundTool(value: unknown): value is FibRoundTool {
  return (FIB_ROUND_TOOLS as readonly unknown[]).includes(value);
}

/** In the "Gann and Fibonacci tools" group's Gann section (D7e). */
export function isGannTool(value: unknown): value is GannTool {
  return (GANN_TOOLS as readonly unknown[]).includes(value);
}

/** The Gann square or the Gann square fixed: levels, fans and arcs (D7e). */
export function isGannSquareTool(value: unknown): value is GannSquareTool {
  return value === 'gann-square' || value === 'gann-square-fixed';
}

/** In the "Gann and Fibonacci tools" group, whichever its section. */
export function isFibOrGannTool(value: unknown): value is FibTool | GannTool {
  return isFibTool(value) || isGannTool(value);
}

/** In the Patterns group's Chart patterns section (D8a). */
export function isPatternTool(value: unknown): value is PatternTool {
  return (PATTERN_TOOLS as readonly unknown[]).includes(value);
}

/** In the Patterns group's Elliott waves section (D8b). */
export function isElliottTool(value: unknown): value is ElliottTool {
  return (ELLIOTT_TOOLS as readonly unknown[]).includes(value);
}

/** In the Patterns group's Cycles section (D8c). */
export function isCycleTool(value: unknown): value is CycleTool {
  return (CYCLE_TOOLS as readonly unknown[]).includes(value);
}

/** In the Patterns group, whichever its section. */
export function isPatternGroupTool(value: unknown): value is PatternGroupTool {
  return isPatternTool(value) || isElliottTool(value) || isCycleTool(value);
}

/** A Long position or a Short position (D9a). */
export function isPositionTool(value: unknown): value is PositionTool {
  return (POSITION_TOOLS as readonly unknown[]).includes(value);
}

/** In the "Forecasting and measurement tools" group's Forecasting section (D9a, D9b). */
export function isForecastingTool(value: unknown): value is ForecastingTool {
  return (FORECASTING_TOOLS as readonly unknown[]).includes(value);
}

/** An Anchored VWAP or a volume profile (D9c). */
export function isVolumeTool(value: unknown): value is VolumeTool {
  return (VOLUME_TOOLS as readonly unknown[]).includes(value);
}

/** A Fixed range volume profile or an Anchored one (D9c). */
export function isProfileTool(value: unknown): value is ProfileTool {
  return isVolumeTool(value) && value !== 'anchored-vwap';
}

/** In the "Forecasting and measurement tools" group, whichever its section. */
export function isForecastGroupTool(value: unknown): value is ForecastGroupTool {
  return isForecastingTool(value) || isVolumeTool(value) || isMeasurerTool(value);
}

/** A measurer: the Price range, the Date range, or the Date and price range (D6a). */
export function isMeasurerTool(value: unknown): value is MeasurerTool {
  return (MEASURER_TOOLS as readonly unknown[]).includes(value);
}

/** In the Geometric shapes group's Shapes section. */
export function isShapeTool(value: unknown): value is ShapeTool {
  return typeof value === 'string' && (SHAPE_TOOLS as readonly string[]).includes(value);
}

/** In the Geometric shapes group's Brushes section. */
export function isBrushTool(value: unknown): value is BrushTool {
  return typeof value === 'string' && (BRUSH_TOOLS as readonly string[]).includes(value);
}

/** In the Geometric shapes group's Arrows section (D4c). */
export function isArrowTool(value: unknown): value is ArrowTool {
  return typeof value === 'string' && (ARROW_TOOLS as readonly string[]).includes(value);
}

/**
 * Drawn, edited and set as one of the Lines section's tools: those, and the Arrow, which is the
 * trend line with an arrow at its end in all but its menu (TradingView's Help Center, Arrow: its
 * settings are the trend line's; Charting Library docs, ArrowLineToolOverrides: the trend line's
 * properties, rightEnd 1; D4c).
 */
export function isLineTool(value: unknown): value is LineTool | 'arrow' {
  return (
    value === 'arrow' ||
    (typeof value === 'string' && (LINE_TOOLS as readonly string[]).includes(value))
  );
}

/** An Arrow mark: a fixed-size arrow pointing up or down at one point (D4c). */
export function isArrowMark(value: unknown): value is 'arrow-mark-up' | 'arrow-mark-down' {
  return value === 'arrow-mark-up' || value === 'arrow-mark-down';
}

/**
 * In TradingView's Geometric shapes group: its toolbar button and menu (D4a to D4c), and the
 * shapes' look but for the Arrow, which is drawn and set as a line (`isLineTool`).
 */
export function isGeometricTool(value: unknown): value is GeometricTool {
  return typeof value === 'string' && (GEOMETRIC_TOOLS as readonly string[]).includes(value);
}

/**
 * In TradingView's Annotation group: its toolbar button and menu (D5a), its Text and notes and
 * its Content (D5d2).
 */
export function isAnnotationTool(value: unknown): value is AnnotationTool {
  return (
    typeof value === 'string' &&
    ((ANNOTATION_TOOLS as readonly string[]).includes(value) || isContentTool(value))
  );
}

/** In the Annotation group's Content section: the Image (D5d2). */
export function isContentTool(value: unknown): value is ContentTool {
  return typeof value === 'string' && (CONTENT_TOOLS as readonly string[]).includes(value);
}

/** In TradingView's Icons group: an emoji or an icon (D5d1). */
export function isIconTool(value: unknown): value is IconTool {
  return typeof value === 'string' && (ICON_TOOLS as readonly string[]).includes(value);
}

/** One of the notes: the Note, Price note, Pin, Callout, Comment, Price label, Flag mark (D5b). */
export function isNoteTool(value: unknown): value is NoteTool {
  return typeof value === 'string' && (NOTE_TOOLS as readonly string[]).includes(value);
}

/** Drawn click by click, its points as many as clicked (Path, Polyline, Ghost feed). */
export function isClickTool(value: unknown): value is ClickTool {
  return typeof value === 'string' && (CLICK_TOOLS as readonly string[]).includes(value);
}

/**
 * Kept with any number of points: the Path's, Polyline's and Ghost feed's clicks, a stroke's
 * samples (TradingView's "unlimited number of pivot points"; D4b).
 */
export function hasAnyPoints(tool: DrawingTool): boolean {
  return isClickTool(tool) || isBrushTool(tool);
}

/**
 * The most points such a drawing keeps (ours: TradingView sets no limit; this keeps a symbol's
 * saves well under the gateway's 48 MiB, a stroke thinned to fit as it's drawn; provisional §11).
 */
export const MAX_DRAWING_POINTS = 1_000;

/** TradingView's names, as its menu writes them (the user's screenshot of 25 November). */
export const TOOL_NAMES: Record<DrawingTool, string> = {
  'trend-line': 'Trendline',
  ray: 'Ray',
  'info-line': 'Info line',
  'extended-line': 'Extended line',
  'trend-angle': 'Trend angle',
  'horizontal-line': 'Horizontal line',
  'horizontal-ray': 'Horizontal ray',
  'vertical-line': 'Vertical line',
  'cross-line': 'Crossline',
  'parallel-channel': 'Parallel channel',
  'regression-trend': 'Regression trend',
  'flat-top-bottom': 'Flat top/bottom',
  'disjoint-channel': 'Disjoint channel',
  pitchfork: 'Pitchfork',
  'schiff-pitchfork': 'Schiff pitchfork',
  'modified-schiff-pitchfork': 'Modified Schiff pitchfork',
  'inside-pitchfork': 'Inside pitchfork',
  // Sentence case, as the user's screenshot of the menu of December 2026 writes them (the Help
  // Center's images up to 2025 have "Fib Retracement").
  'fib-retracement': 'Fib retracement',
  'trend-based-fib-extension': 'Trend-based fib extension',
  'fib-channel': 'Fib channel',
  'fib-time-zone': 'Fib time zone',
  'fib-speed-resistance-fan': 'Fib speed resistance fan',
  'trend-based-fib-time': 'Trend-based fib time',
  'fib-circles': 'Fib circles',
  'fib-spiral': 'Fib spiral',
  'fib-speed-resistance-arcs': 'Fib speed resistance arcs',
  'fib-wedge': 'Fib wedge',
  pitchfan: 'Pitchfan',
  // Sentence case as the rows above (the Help Center's dialogs' titles too: "Gann square", "Gann
  // fan"; its menu's image of 2025 has "Gann Box").
  'gann-box': 'Gann box',
  'gann-square-fixed': 'Gann square fixed',
  'gann-square': 'Gann square',
  'gann-fan': 'Gann fan',
  // As the user's screenshot of the menu writes them (27 December 2026; D8a).
  'xabcd-pattern': 'XABCD pattern',
  'cypher-pattern': 'Cypher pattern',
  'head-and-shoulders': 'Head and shoulders',
  'abcd-pattern': 'ABCD pattern',
  'triangle-pattern': 'Triangle pattern',
  'three-drives-pattern': 'Three drives pattern',
  // As the same screenshot writes them (D8b).
  'elliott-impulse-wave': 'Elliott impulse wave (1·2·3·4·5)',
  'elliott-correction-wave': 'Elliott correction wave (A·B·C)',
  'elliott-triangle-wave': 'Elliott triangle wave (A·B·C·D·E)',
  'elliott-double-combo-wave': 'Elliott double combo wave (W·X·Y)',
  'elliott-triple-combo-wave': 'Elliott triple combo wave (W·X·Y·X·Z)',
  // As the same screenshot writes them, and the 2026 dialogs' titles of the last two (D8c).
  'cyclic-lines': 'Cyclic lines',
  'time-cycles': 'Time cycles',
  'sine-line': 'Sine line',
  // As the user's screenshot of their menu writes them (28 December 2026; D9a).
  'long-position': 'Long position',
  'short-position': 'Short position',
  // As the same screenshot writes them (D9b; its dialogs of 2025 say "Forecast", "Bars Pattern"
  // and "Ghost Feed").
  'position-forecast': 'Position forecast',
  'bars-pattern': 'Bars pattern',
  'ghost-feed': 'Ghost feed',
  sector: 'Sector',
  // The same screenshot's (D9c; the profiles' dialogs say "FRVP" and "AVP").
  'anchored-vwap': 'Anchored VWAP',
  'fixed-range-profile': 'Fixed range volume profile',
  'anchored-profile': 'Anchored volume profile',
  'price-range': 'Price range',
  'date-range': 'Date range',
  'date-price-range': 'Date and price range',
  // TradingView's 2026 menu writes them in sentence case, as the Lines (its Help Center image).
  brush: 'Brush',
  highlighter: 'Highlighter',
  'arrow-marker': 'Arrow marker',
  arrow: 'Arrow',
  'arrow-mark-up': 'Arrow mark up',
  'arrow-mark-down': 'Arrow mark down',
  rectangle: 'Rectangle',
  'rotated-rectangle': 'Rotated rectangle',
  path: 'Path',
  circle: 'Circle',
  ellipse: 'Ellipse',
  polyline: 'Polyline',
  triangle: 'Triangle',
  arc: 'Arc',
  curve: 'Curve',
  'double-curve': 'Double curve',
  text: 'Text',
  // Sentence case as its menu of spring 2026 writes them (its image); its dialogs' titles of
  // 2025 wrote "Price Label" and "Flag Mark".
  note: 'Note',
  'price-note': 'Price note',
  pin: 'Pin',
  callout: 'Callout',
  comment: 'Comment',
  'price-label': 'Price label',
  'flag-mark': 'Flag mark',
  table: 'Table',
  signpost: 'Signpost',
  // Its menu's row, its dialog's title and its Object tree row (TradingView's blog, Adding images
  // to the chart, June 2022, and its Help Center's images of September 2025).
  image: 'Image',
  // The Object tree's rows for an emoji, "Emoji" (TradingView's blog image of 2022); an icon's,
  // its Charting Library tool's name (no image shows one; provisional §11).
  emoji: 'Emoji',
  icon: 'Icon',
};

/**
 * A pitchfork's kinds, as TradingView's menu and Style tab name them ("Original", "Schiff",
 * "Modified Schiff", "Inside": its Help Center's GIF 43000484410, November 2024): one switches
 * into another.
 */
export const PITCHFORK_KIND_NAMES: Record<PitchforkTool, string> = {
  pitchfork: 'Original',
  'schiff-pitchfork': 'Schiff',
  'modified-schiff-pitchfork': 'Modified Schiff',
  'inside-pitchfork': 'Inside',
};

/**
 * How many points each tool keeps. A regression trend's two are bars (its prices come from them);
 * the channels' and pitchforks' third sets their width (TradingView's Help Center for each tool;
 * the third-party capture's point counts). A shape's (D4a): a rectangle's two opposite corners; a
 * rotated rectangle's first edge and a point its width reaches; a circle's centre and a point on
 * it; an ellipse's first axis and a point its other one reaches; a triangle's corners; an arc's
 * two ends and a point its bulge reaches; a curve's two ends then the point it bends through, a
 * double curve's two (TradingView's Coordinates tab lists them in that order: its Help Center,
 * Curve and double curve drawing tools). The bend points lie on the curve, where its handles
 * are (the user's screenshots of TradingView, 30 November 2026; D4b, protocol 21: D4a kept
 * Bézier control points). The tools of any number of points (`hasAnyPoints`) keep at least two.
 * An Arrow marker's tail then its tip, the second click setting its direction (TradingView's
 * blog, Arrow marker, 22 May 2020); an Arrow mark's tip, its one handle (its Help Center images,
 * September 2025; D4c). A Text's one point, its box's top left (TradingView's image of a selected
 * Text, 2025: its price mark level with the box's top; D5a). A Note's and a Price note's point
 * then where their box is put, the line between them (their Coordinates tabs, "#1" the price
 * and "#2" the label: TradingView's image of a Price note's, 2026); a Callout's the point it
 * points at, then its box's middle (its GIF of November 2024); a Pin's tip, a Comment's corner,
 * a Price label's tip and a Flag mark's pole's foot, their one point (D5b). A Table's top left
 * (TradingView's image of a selected one, September 2025: its time and price marks at its top
 * left corner); a Signpost's bar, its price only where there's no bar (D5c). An emoji's and an
 * icon's centre, which they're turned and sized round (the Charting Library's Emoji and Icon
 * tools, one point each; D5d1). An image's centre, its box round it (D5d2; TradingView's pictures
 * pasted on its chart, its idea of July 2022's images, centred at the pane's middle height; the
 * Charting Library's linetoolimage keeps its box's cssWidth and cssHeight). A Fib retracement's
 * trend line's two ends, level 1 at the first and level 0 at the second; a trend-based
 * extension's trend, then the point its levels are measured from; a Fib channel's first line,
 * then a point its level 1 goes through (their Coordinates tabs' rows and their images' handles;
 * D7a). A Fib time zone's first interval, level 0 at its first point and level 1 at its second; a
 * trend-based time's trend, then the point its levels are measured from; a speed resistance fan's
 * trend, its rays from its first point and its box's corners at both; a pitchfan's trend, its
 * rays from its first point too, then its correction's end ("its first and second points are to
 * be set at the trend's extreme points, and the third point ... at the extreme point of the
 * first correction wave": TradingView's Help Center, Pitchfan; D7c). Fib circles' trend, its two
 * ends the corners of the box level 1's circle touches; a spiral's centre, then a point it goes
 * through; speed resistance arcs' centre, then a point level 1's arc goes through; a wedge's
 * apex, then the end of its first side, which sets its size, then its second side's (their Help
 * Center's images, measured: docs/SPEC.md §4.48; D7d). A Gann box's and a Gann square's two
 * opposite corners, their levels counted from the first; a Gann square fixed's first corner, then
 * a point one of its five units away, on the side its square opens to; a Gann fan's start, then a
 * point its 1/1 ray goes through (their Help Center's images, measured: docs/SPEC.md §4.49; D7e).
 * A chart pattern's highs and lows, in order: X, A, B, C and D; A to D; a head and shoulders'
 * start, left shoulder, neckline, head, neckline, right shoulder and end; a three drives' start,
 * then its drives and the retracements between them (their Coordinates tabs' rows, and their
 * images' handles: docs/SPEC.md §4.54; D8a). An Elliott wave's start, then where each of its waves
 * ends, one more point than it has labels ("Waves are numbered using the second point and not the
 * first one as it was before": TradingView's blog, New features on TradingView; §4.55; D8b).
 * Cyclic lines' first line and its second; where one of Time cycles' half circles starts and ends,
 * both at one price; a Sine line's crest or trough and the trough or crest next to it (their Help
 * Center's images, measured: §4.56; D8c). A position's entry, at its box's left edge; the entry's
 * price at the right edge; its target and its stop, at the left edge: where its four handles are
 * (their Help Center's images, measured: §4.58; D9a), kept so by `settledPoints`. A Position
 * forecast's source, then its target (its Coordinates tab's two rows); a Bars pattern's first bar
 * and its last, each at its own high, low, open or close as its Mode says; a Ghost feed's every
 * point clicked, two or more; a Sector's origin, then a point that sets its radius and its first
 * side, then one on its arc for the other side (their Help Center's images, measured: §4.59; D9b).
 * An Anchored VWAP's and an Anchored profile's first bar; a Fixed range profile's two end bars, in
 * either order (§4.60; D9c): their prices are only where they were clicked.
 */
export const TOOL_POINTS: Record<DrawingTool, 1 | 2 | 3 | 4 | 5 | 6 | 7> = {
  'trend-line': 2,
  ray: 2,
  'info-line': 2,
  'extended-line': 2,
  'trend-angle': 2,
  'horizontal-line': 1,
  'horizontal-ray': 1,
  'vertical-line': 1,
  'cross-line': 1,
  'parallel-channel': 3,
  'regression-trend': 2,
  'flat-top-bottom': 3,
  'disjoint-channel': 3,
  pitchfork: 3,
  'schiff-pitchfork': 3,
  'modified-schiff-pitchfork': 3,
  'inside-pitchfork': 3,
  'fib-retracement': 2,
  'trend-based-fib-extension': 3,
  'fib-channel': 3,
  'fib-time-zone': 2,
  'fib-speed-resistance-fan': 2,
  'trend-based-fib-time': 3,
  'fib-circles': 2,
  'fib-spiral': 2,
  'fib-speed-resistance-arcs': 2,
  'fib-wedge': 3,
  pitchfan: 3,
  'gann-box': 2,
  'gann-square-fixed': 2,
  'gann-square': 2,
  'gann-fan': 2,
  'xabcd-pattern': 5,
  'cypher-pattern': 5,
  'head-and-shoulders': 7,
  'abcd-pattern': 4,
  'triangle-pattern': 4,
  'three-drives-pattern': 7,
  'elliott-impulse-wave': 6,
  'elliott-correction-wave': 4,
  'elliott-triangle-wave': 6,
  'elliott-double-combo-wave': 4,
  'elliott-triple-combo-wave': 6,
  'cyclic-lines': 2,
  'time-cycles': 2,
  'sine-line': 2,
  'long-position': 4,
  'short-position': 4,
  'position-forecast': 2,
  'bars-pattern': 2,
  'ghost-feed': 2,
  sector: 3,
  'anchored-vwap': 1,
  'fixed-range-profile': 2,
  'anchored-profile': 1,
  'price-range': 2,
  'date-range': 2,
  'date-price-range': 2,
  brush: 2,
  highlighter: 2,
  'arrow-marker': 2,
  arrow: 2,
  'arrow-mark-up': 1,
  'arrow-mark-down': 1,
  rectangle: 2,
  'rotated-rectangle': 3,
  path: 2,
  circle: 2,
  ellipse: 3,
  polyline: 2,
  triangle: 3,
  arc: 3,
  curve: 3,
  'double-curve': 4,
  text: 1,
  note: 2,
  'price-note': 2,
  pin: 1,
  callout: 2,
  comment: 1,
  'price-label': 1,
  'flag-mark': 1,
  table: 1,
  signpost: 1,
  image: 1,
  emoji: 1,
  icon: 1,
};

/**
 * A drawing's points as its tool keeps them together, after the one at `index` was placed, dragged
 * or given a new time or price. Time cycles' two are at one price, that point's (its Help Center's
 * Coordinates tab, the same price in both rows, and one price on its axis; D8c). A position's four
 * are its box's: `positionPoints`. Every other tool's as they are. `tick` is the pane's smallest
 * move, the least a position's target and stop are from its entry.
 */
export function settledPoints(
  tool: DrawingTool,
  points: DrawingPoint[],
  index: number,
  tick = 0,
): DrawingPoint[] {
  if (isPositionTool(tool)) return positionPoints(tool, points, index, tick);
  const price = points[index]?.price;
  if (tool !== 'time-cycles' || price === undefined) return points;
  return points.map((point) => ({ ...point, price }));
}

/**
 * A position's four points (see TOOL_POINTS) as its handles move them ("Entry circle: scalable up
 * and/or down, left and right"; "Entry square: only scalable left and/or right"; the target's and
 * the stop's "scalable up and/or down": tradamaker.com's guide to the tool, 24 March 2024;
 * docs/SPEC.md §4.58): the entry with the left edge, the right edge alone, or one level. Its box
 * has no negative width, and its target and stop stay on their own sides of the entry, a tick from
 * it or more, all three on whole ticks. The entry moved keeps both levels' prices and stays between
 * them (provisional §11).
 */
function positionPoints(
  tool: PositionTool,
  points: DrawingPoint[],
  index: number,
  tick: number,
): DrawingPoint[] {
  const [entry, right, target, stop] = points;
  if (!entry || !right || !target || !stop) return points;
  let time = entry.time;
  let price = toTick(entry.price, tick);
  if (index === 0) {
    time = Math.min(time, right.time);
    const low = toTick(Math.min(target.price, stop.price), tick) + tick;
    const high = toTick(Math.max(target.price, stop.price), tick) - tick;
    price = toTick(low < high ? Math.min(high, Math.max(low, price)) : (low + high) / 2, tick);
  }
  // Above the entry by a tick or more, or below it.
  const beyond = (level: number, above: boolean): number => {
    const least = above ? price + tick : price - tick;
    return toTick(above ? Math.max(level, least) : Math.min(level, least), tick);
  };
  const long = tool === 'long-position';
  return [
    { time, price },
    { time: Math.max(time, right.time), price },
    { time, price: beyond(target.price, long) },
    { time, price: beyond(stop.price, !long) },
  ];
}

/** Whether a drawing of this tool may keep this many points. */
export function pointsFit(tool: DrawingTool, count: number): boolean {
  if (hasAnyPoints(tool)) return count >= TOOL_POINTS[tool] && count <= MAX_DRAWING_POINTS;
  return count === TOOL_POINTS[tool];
}

/**
 * How many clicks place each tool, where that isn't its points: a curve's and a double curve's
 * two ends, their bend points worked out from them ("click on the chart to place the starting
 * point, drag and click to place the ending point. To adjust the angles of the arcs, click and
 * pull the curves": TradingView's Help Center, Curve and double curve drawing tools). A
 * Signpost's bar, then its label's height ("click on the chart to establish the anchor point.
 * Next, drag your cursor to position the text box. Click a second time to lock the label's
 * distance in place": its Help Center, Signpost drawing tool; D5c). A position's entry alone, its
 * box laid out from what the chart shows (TradingView's own video of 28 August 2026; D9a).
 */
export function toolClicks(tool: DrawingTool): number {
  if (isPositionTool(tool)) return 1;
  return tool === 'curve' || tool === 'double-curve' || tool === 'signpost' ? 2 : TOOL_POINTS[tool];
}

/**
 * What each tool's settings offer (TradingView's settings dialog; which rows each tool shows is
 * provisional until measured from screenshots, §11).
 */
export interface ToolOptions {
  /** Extend left and right, two checkboxes. */
  extend: boolean;
  /** Extend as one drop-down: none, left, right or both (Flat top/bottom, Disjoint channel). */
  extendMenu: boolean;
  /** Extend lines, one checkbox: a pitchfork's back from their start, a regression's right. */
  extendLines: boolean;
  /**
   * Extend, one checkbox after its Line: a vertical line's, through every pane or in its own
   * alone (`style.extendPanes`; TradingView's image of its dialog, 2025: Line, "Ext…", then Time
   * label; the word is cut off by the color picker, provisional: docs/SPEC.md §11 item 353).
   */
  extendPanes: boolean;
  /** Left and right end: plain or an arrow. */
  ends: boolean;
  /** A point in the line's middle. */
  middlePoint: boolean;
  /** The anchors' prices on the price scale, always (not only while selected). */
  priceLabels: boolean;
  /** Price range, percent change, bars, time, distance and angle. */
  stats: boolean;
  /** Its price on the price scale (horizontal lines). */
  showPrice: boolean;
  /** Its time on the time scale (vertical lines). */
  showTime: boolean;
  /** The Text tab. */
  text: boolean;
  /**
   * The levels: a parallel channel's extra lines, a pitchfork's lines beside its median, a Fib
   * tool's.
   */
  levels: boolean;
  /**
   * The Background row: a color of its own (the channels), an opacity over its lines' colors
   * (the pitchforks, the Fib tools), or none (a regression's bands are always filled, in its
   * lines' colors).
   */
  fill: 'none' | 'color' | 'opacity';
  /**
   * The main line can be hidden: a pitchfork's and a pitchfan's Median, a regression's Base, a
   * Fib's Trend line. A Fib time zone's line between its points has no row in its dialog (its
   * image's scrollbar leaves no room for one: docs/SPEC.md §4.45): always shown (D7c). An Elliott
   * wave's lines, its "Wave" checkbox, only its labels left (D8b).
   */
  hideLine: boolean;
  /** A regression trend's Inputs tab and its Up and Down lines. */
  regression: boolean;
  /**
   * What the Style tab calls the main line or color: a shape's "Border" (TradingView's dialogs),
   * an Arrow mark's "Arrow" (its image of September 2025), an Arrow marker's "Background" (its
   * Charting Library property, backgroundColor: no image of its dialog is known; provisional §11),
   * Cyclic lines' and a Sine line's "Lines" (its Help Center's images; D8c).
   */
  lineName: 'Line' | 'Lines' | 'Border' | 'Arrow' | 'Background';
  /** A rectangle's Middle line, of a look of its own (TradingView's blog, 20 October 2023). */
  middleLine: boolean;
  /**
   * The Coordinates tab: a rotated rectangle, an ellipse and an arc have none (TradingView's), nor
   * a Fib wedge (its Help Center's images of its dialog, 2025: Style and Visibility; D7d).
   */
  coordinates: boolean;
  /**
   * Where the text goes: along the line, as its alignment says ('line'); round the shape, its one
   * "Text alignment" row's Top above it, Middle inside, Bottom under it ('box', a rectangle); or
   * in its middle, with no alignment to choose ('centre', a circle's and an ellipse's). With no
   * alignment either: at an Arrow marker's tail, on the side away from its tip ('marker'); under
   * an Arrow mark up, over an Arrow mark down ('mark'; their images, 2025 and 2026; D4c). In a
   * box whose top left is its one point ('point', the Text's: TradingView's image of 2025; D5a).
   * In the box its tool lays out round it, with no alignment to choose: a Note's, a Pin's, a
   * Callout's, a Comment's, a Price label's ('note'; D5b).
   */
  textPlace: 'line' | 'box' | 'centre' | 'marker' | 'mark' | 'point' | 'note';
  /**
   * Its line, or its body, is a color alone, with its opacity: no thickness or line style to
   * choose (the Highlighter: "You can change the color and transparency": TradingView's blog, 11
   * December 2020; D4b, provisional §11; the Arrow marks, whose "size ... is fixed": its Help
   * Center, Arrow marks; the Arrow marker, filled; D4c).
   */
  colorOnly: boolean;
  /**
   * The floating toolbar's Background button, for one drawing of the tool: the shapes filled at
   * first (TradingView's toolbar for a rectangle and an ellipse, its GIFs of November 2024), not
   * the curves (the user's screenshots of TradingView's, 30 November 2026), nor a tool whose
   * background starts off (D4b, provisional §11).
   */
  toolbarFill: boolean;
  /**
   * The floating toolbar's Text color button (T), for one drawing of the tool: a Text's always
   * ('always'; TradingView's GIF of typing in one, November 2024); a line's always too, with
   * text or without, between Line color and the thickness (its images of a trend line, a ray, an
   * extended line, a horizontal line, a horizontal ray, a vertical line and an Arrow selected, 8
   * to 19 September 2025; its GIFs of November 2024 had none; no image shows an info line's:
   * docs/SPEC.md §11, item 301); a circle's and an ellipse's once it has text, or while it's
   * typed in ('with-text'); a rectangle's never (its GIF of typing in one, November 2024: none
   * before or after; D5a). TradingView's circle and ellipse
   * show it while their Text tab's "Text" box is ticked: its GIFs of a circle with it ticked, T
   * there with or without text, and of a circle and an ellipse just drawn, no T (November 2024);
   * its blog's GIF of 2022, T once the box is ticked and text typed. We have no box: the text
   * decides (docs/SPEC.md §11, item 290).
   */
  toolbarText: 'none' | 'with-text' | 'always';
  /**
   * Its line has a style (solid, dashed or dotted): the floating toolbar's Line style button, the
   * style under its Line or Border swatch in its settings and in Selected Drawings'. A
   * rectangle's border has one since 5 February 2025 (TradingView's blog, "Dashed borders for
   * rectangles": solid, dashed, dotted), its toolbar's Line style after "— 1px" in its Help
   * Center image of 7 November 2025, and a rotated rectangle's outline "solid, dashed, or
   * dotted" (its Help Center). None for a circle, ellipse, arc or brush, whose Help Center
   * articles give their line a color and a thickness alone (read 6 December 2026), nor for a
   * triangle, which has no article: the Charting Library's properties for the five have no
   * style, and TradingView's GIFs of a circle and an ellipse (November 2024) show none. A style
   * a file gives one of those is read as its default, solid (docs/SPEC.md §11, items 290 and
   * 292). Nor for the notes, the Table and the Signpost, whose lines are one look (D5b, D5c).
   */
  styledLine: boolean;
  /**
   * The floating toolbar's Font size drop-down after the T: a Text's ("24" in TradingView's GIF
   * of one, November 2024; a Pin's "14", 2026; D5a). The shapes' toolbars have none.
   */
  toolbarSize: boolean;
  /**
   * Its text is typed on the chart: a click on its text field while it's selected, or on its
   * "+ Add text" while it has none, opens a field there ("you just need to click on the text
   * field, and you can type": TradingView's Help Center, Text, and Circle and ellipse; its GIFs
   * of a rectangle, a circle and an ellipse, November 2024; D5a). A new Text opens it at once.
   * The lines with text too, their field along the line ("You can edit the text of a trendline
   * directly on the chart": its Help Center, each line's article; its GIFs of a trend line, a
   * ray, a horizontal line and a vertical line, November 2024; the Charting Library's v28.0.0,
   * 14 August 2024, whose list has the Info Line too).
   */
  typing: boolean;
  /**
   * The box round its text, its background and border `style.text`'s: a Text's, its Text tab's
   * Background, Border and Text wrap rows (TradingView's Help Center, Text: "Background",
   * "Border", "Text Wrap"; its image of the Text's dialog, 2025; D5a); a note's, the rows its own
   * dialog has, on its Style tab or its Text tab (D5b). A note whose toolbar has Background
   * (`toolbarFill`) colors this box's background with it.
   */
  textBox: boolean;
  /**
   * It can be anchored to its place on its pane, staying there as the chart scrolls and zooms
   * (the Charting Library's v32.0.0, 1 July 2026: "Use the Text tool with the Anchor option
   * switched on"; the floating toolbar's anchor and the menu's Anchor: TradingView's blog,
   * Anchor tables, 3 February 2025; D5a).
   */
  anchor: boolean;
  /**
   * The Style tab: the Text's dialog has none, its whole look on its Text tab (TradingView's
   * image of it, 2025: "Text" and "Visibility"; D5a); nor do a Callout's and a Comment's (their
   * images, 2024 and 2025: "Text", "Coordinates", "Visibility"; D5b).
   */
  styleTab: boolean;
  /**
   * The floating toolbar's Line color, `style.color`, for a tool that's neither a line nor a
   * shape: a Note's and a Price note's line, a Pin's marker, a Callout's border and a Flag
   * mark's flag (TradingView's images of a Note's and a Pin's toolbars, 2025 and 2026: the
   * pencil after Templates; the others' aren't seen, provisional §11; D5b).
   */
  toolbarLine: boolean;
  /**
   * Its text has a color to choose, on its Text tab: every tool's with text but the Signpost's,
   * whose Text tab has its size, Bold and Italic alone ("Text: Allows you to change the font
   * size and apply Bold and Italic formatting": TradingView's Help Center, Signpost drawing tool;
   * the Charting Library's SignpostLineToolOverrides have no text color; D5c).
   */
  textColor: boolean;
  /**
   * What a measurer measures (D6a): prices ('price', the Price range), time ('time', the Date
   * range) or both ('both', the Date and price range); null for every other tool. Its Style tab
   * then has, after Background, the Extend checkboxes (a Price range's left and right, a Date
   * range's top and bottom; none on the Date and price range), and under INFO the Stats
   * drop-down with that tool's own stats, Label and Label background; a Date and price range has
   * a Border too ("The available options may vary slightly depending on which of the three tools
   * you are using": TradingView's Help Center, Date and price range drawing tools, read
   * 2026-12-23; the Charting Library docs, DateandpricerangeLineToolOverrides: drawBorder).
   */
  measures: 'price' | 'time' | 'both' | null;
  /**
   * Its levels counted from its first point, or from its last ("Reverse: Reverses the direction
   * of the fib retracement (reflects it vertically)": TradingView's Help Center, Fib retracement
   * and Trend-based fib extension; none on the Fib channel's dialog, its image of 2026; D7a); a
   * speed resistance fan's (its Help Center, Fib speed resistance fan: "Reverse"; D7c); a Gann
   * box's and the Gann squares' ("reflects it diagonally": their Help Center's pages; a Gann fan
   * has none; D7e).
   */
  reverse: boolean;
  /**
   * Its levels are set ones, each by its name in its dialog, with no value to change: a Gann
   * square's 0 to 5 and a Gann fan's 1/8 to 8/1 (their Help Center's images; D7e).
   */
  fixedLevels: boolean;
  /**
   * Text on each of its levels, typed on the chart (TradingView's blog, Introducing text for
   * Fibonacci tools, 23 May 2024: "the Fib Retracement and Trend-Based Fib Extension tools";
   * D7a), its place and whether it shows on the Style tab's Text row.
   */
  levelText: boolean;
  /**
   * The floating toolbar's thickness, "— 2px", and its Line style: a Fib retracement's and
   * extension's have the thickness alone, a Fib channel's neither (TradingView's images of all
   * three toolbars, 2024 to 2026; D7a). A Fib time zone's and a speed resistance fan's have both
   * (a video of May 2025; its Help Center's GIF of a fan reversed), a trend-based time's and a
   * pitchfan's the thickness alone (videos of early 2022 and late 2025; the time's provisional:
   * docs/SPEC.md §11; D7c), and a wedge's and a spiral's too (videos of July 2025 and of a spiral
   * in the dark theme; the circles' and arcs' as the wedge's, provisional §11; D7d). Off, neither
   * do Selected Drawings' lines set it.
   */
  toolbarWidth: boolean;
  toolbarLineStyle: boolean;
}

const NO_OPTIONS: ToolOptions = {
  extend: false,
  extendMenu: false,
  extendLines: false,
  extendPanes: false,
  ends: false,
  middlePoint: false,
  priceLabels: false,
  stats: false,
  showPrice: false,
  showTime: false,
  text: false,
  levels: false,
  fill: 'none',
  hideLine: false,
  regression: false,
  lineName: 'Line',
  middleLine: false,
  coordinates: true,
  textPlace: 'line',
  colorOnly: false,
  toolbarFill: false,
  toolbarText: 'none',
  styledLine: true,
  toolbarSize: false,
  typing: false,
  textBox: false,
  anchor: false,
  styleTab: true,
  toolbarLine: false,
  textColor: true,
  measures: null,
  reverse: false,
  fixedLevels: false,
  levelText: false,
  toolbarWidth: true,
  toolbarLineStyle: true,
};
/**
 * A line's text, along the line, typed on the chart, its Text color on the floating toolbar
 * with text or without (see `typing` and `toolbarText`): the trend line, ray, info line,
 * extended line, horizontal line, horizontal ray, vertical line and Arrow.
 */
const LINE_TEXT: Pick<ToolOptions, 'text' | 'typing' | 'toolbarText'> = {
  text: true,
  typing: true,
  toolbarText: 'always',
};
const TREND_OPTIONS: ToolOptions = {
  ...NO_OPTIONS,
  extend: true,
  ends: true,
  middlePoint: true,
  priceLabels: true,
  stats: true,
  ...LINE_TEXT,
};
/** Flat top/bottom and Disjoint channel: Line with its ends, Extend, Prices, Background, Text. */
const ANGLED_CHANNEL_OPTIONS: ToolOptions = {
  ...NO_OPTIONS,
  extendMenu: true,
  ends: true,
  priceLabels: true,
  text: true,
  fill: 'color',
};
/** The pitchforks: Median, Levels, Extend lines, Background (Help Center, each pitchfork). */
const PITCHFORK_OPTIONS: ToolOptions = {
  ...NO_OPTIONS,
  extendLines: true,
  levels: true,
  fill: 'opacity',
  hideLine: true,
};
/**
 * A filled shape's Style tab, Border and Background (TradingView's Help Center for each shape,
 * and its images of their dialogs, 2025 and 2026).
 */
const SHAPE_OPTIONS: ToolOptions = {
  ...NO_OPTIONS,
  lineName: 'Border',
  fill: 'color',
  toolbarFill: true,
  styledLine: false,
};
/** A curve's: Line with its ends, Extend, Background (Help Center, Curve and double curve). */
const CURVE_OPTIONS: ToolOptions = { ...NO_OPTIONS, ends: true, extendMenu: true, fill: 'color' };
/**
 * The measurers (D6a): a Line of a color and a thickness, no style ("Line: Sets the color,
 * thickness, and opacity level": TradingView's Help Center, Date and price range drawing tools);
 * a Background; a Text tab of a color, a size, Bold and Italic and a text box, no alignment, the
 * text in the box's middle (the third-party capture's, provisional §11); the floating toolbar's
 * Templates, Line color, Background, Text color, thickness, Settings, Lock, Remove and More, no
 * Line style (its Help Center's images of August 2026).
 */
const MEASURER_OPTIONS: ToolOptions = {
  ...NO_OPTIONS,
  fill: 'color',
  text: true,
  textPlace: 'centre',
  toolbarFill: true,
  toolbarText: 'always',
  toolbarLine: true,
  styledLine: false,
};

/**
 * A position (D9a): an Inputs tab of its own; Lines, a color and a thickness, no style ("Can change
 * the color and thickness of the line": TradingView's Help Center, Long position), Stop color,
 * Target color, Text, Price labels, Stats, Compact stats mode and Always show stats; Visibility,
 * and no Coordinates (its images of February 2026). Its floating toolbar: Templates, Text color, a
 * bucket for the target's color and one for the stop's, Settings, Add alert, Lock, Remove, More
 * (TradingView's own video, 28 August 2026).
 */
const POSITION_OPTIONS: ToolOptions = {
  ...NO_OPTIONS,
  lineName: 'Lines',
  styledLine: false,
  coordinates: false,
  toolbarText: 'always',
  toolbarWidth: false,
  toolbarLineStyle: false,
};

/**
 * A Position forecast (D9b): Line, a color and a thickness; its labels' ten colors (`forecast`);
 * Coordinates; Visibility (TradingView's Help Center's images of 2025). No line style: its
 * defaults name none. Its floating toolbar once selected isn't seen anywhere, its Help Center's
 * images and nine videos' stills among them: Templates, Line color, the thickness, then every
 * drawing's (provisional §11).
 */
const FORECAST_OPTIONS: ToolOptions = {
  ...NO_OPTIONS,
  styledLine: false,
  toolbarLine: true,
  toolbarLineStyle: false,
};
/**
 * A Bars pattern (D9b): Color, Mode, Mirrored and Flipped; Visibility, and no Coordinates (its
 * Help Center's images of 2025). Its floating toolbar: Templates, a bucket for its color,
 * Settings, Lock, Remove, More (the same images).
 */
const BARS_PATTERN_OPTIONS: ToolOptions = {
  ...NO_OPTIONS,
  coordinates: false,
  colorOnly: true,
  styledLine: false,
  toolbarWidth: false,
  toolbarLineStyle: false,
};
/**
 * A Ghost feed (D9b): Inputs, Avg HL and Variance; its candles' colors, borders, wick and
 * Transparency; Coordinates, one row a point; Visibility (its Help Center's images of 2025). Its
 * floating toolbar has Templates, Settings, Lock, Remove and More, and nothing of its look (a
 * video's still): the line between its points has no color to choose.
 */
const GHOST_OPTIONS: ToolOptions = {
  ...NO_OPTIONS,
  colorOnly: true,
  styledLine: false,
  toolbarWidth: false,
  toolbarLineStyle: false,
};
/**
 * A Sector (D9b): Background, two colors; Border, a color and a thickness; Visibility, and no
 * Coordinates (its Help Center's images of 2025). Its floating toolbar: Templates, a bucket for
 * each of its two colors, the thickness, Settings, Lock, Remove, More, and nothing for its
 * border's color (videos' stills of 2023 and 2025).
 */
const SECTOR_OPTIONS: ToolOptions = {
  ...FORECAST_OPTIONS,
  lineName: 'Border',
  coordinates: false,
  toolbarLine: false,
};

/**
 * An Anchored VWAP (D9c): Inputs, its Source and its bands; Style, its line, each band's two and the
 * first one's background, Price label; Visibility, and no Coordinates (its Help Center's image of
 * 2025). Its floating toolbar: Templates, Line color, the thickness, Settings, Add alert, Lock,
 * Remove, More (its blog's image of January 2022, videos' stills of 2025 and 2026).
 */
const VWAP_OPTIONS: ToolOptions = {
  ...NO_OPTIONS,
  coordinates: false,
  toolbarLine: true,
  toolbarLineStyle: false,
};
/**
 * The volume profiles (D9c): Inputs, Style, Coordinates with each point's bar alone, Visibility
 * (their Help Center's images of 2025). Their floating toolbar has nothing of their look, and no
 * alert (the same images).
 */
const PROFILE_OPTIONS: ToolOptions = {
  ...NO_OPTIONS,
  colorOnly: true,
  styledLine: false,
  toolbarWidth: false,
  toolbarLineStyle: false,
};

/**
 * A Fib retracement and a Trend-based fib extension (D7a): one dialog between them, Trend line,
 * Levels line, Extend, the levels, Use one color, Background, Reverse, Prices, Levels, Labels,
 * Text, Font size, Fib levels based on log scale (TradingView's Help Center: their text, and
 * their images and GIFs of 2024 to 2026).
 */
const FIB_OPTIONS: ToolOptions = {
  ...NO_OPTIONS,
  extendMenu: true,
  levels: true,
  fill: 'opacity',
  hideLine: true,
  reverse: true,
  levelText: true,
  typing: true,
  toolbarLineStyle: false,
};
/** A Fib channel (D7a): as theirs without a Trend line, Reverse, Text or a log scale's levels. */
const FIB_CHANNEL_OPTIONS: ToolOptions = {
  ...NO_OPTIONS,
  extendMenu: true,
  levels: true,
  fill: 'opacity',
  toolbarWidth: false,
  toolbarLineStyle: false,
};
/**
 * A Fib time zone (D7c): its levels, Use one color, Background and Labels, with no Trend line row
 * (TradingView's Help Center, Fib time zone: its text and its image of 2025).
 */
const FIB_TIME_ZONE_OPTIONS: ToolOptions = { ...NO_OPTIONS, levels: true, fill: 'opacity' };
/** A Trend-based fib time (D7c): as the time zone, with a Trend line (its Help Center's page). */
const TREND_FIB_TIME_OPTIONS: ToolOptions = {
  ...FIB_TIME_ZONE_OPTIONS,
  hideLine: true,
  toolbarLineStyle: false,
};
/**
 * A Fib speed resistance fan (D7c): Price levels, Time levels, each side's labels, Use one color,
 * Background, Grid, Reverse (its Help Center's page).
 */
const FIB_FAN_OPTIONS: ToolOptions = { ...FIB_TIME_ZONE_OPTIONS, reverse: true };
/** A pitchfan (D7c): Median, its levels, Use one color, Background (its Help Center's page). */
const PITCHFAN_OPTIONS: ToolOptions = TREND_FIB_TIME_OPTIONS;
/**
 * Fib circles and speed resistance arcs (D7d): Trend line, their levels, Use one color, Background,
 * Levels, and Coeffs as percents or Full circles (their Help Center's pages).
 */
const FIB_RINGS_OPTIONS: ToolOptions = TREND_FIB_TIME_OPTIONS;
/** A Fib wedge (D7d): as theirs, with no Coordinates tab (its Help Center's images, 2025). */
const FIB_WEDGE_OPTIONS: ToolOptions = { ...FIB_RINGS_OPTIONS, coordinates: false };
/** A Fib spiral (D7d): a Line and Counterclockwise, no levels (its Help Center's page). */
const FIB_SPIRAL_OPTIONS: ToolOptions = { ...NO_OPTIONS, toolbarLineStyle: false };
/**
 * A Gann box (D7e): Price levels and Time levels, each with its labels' sides and a Background of
 * its own, Use one color, Angles, Reverse (its Help Center's page). Its floating toolbar has the
 * thickness and the line style (a video's still of August 2025; a guide's picture of 2022).
 */
const GANN_BOX_OPTIONS: ToolOptions = {
  ...NO_OPTIONS,
  levels: true,
  fill: 'opacity',
  reverse: true,
};
/**
 * The Gann squares (D7e): Levels, Fans, Arcs, Use one color, Background, Reverse, and on the Gann
 * square its Price/bar ratio and its Ranges and ratio (their Help Center's pages). Their lines
 * have a color and a thickness alone (the Charting Library docs, GanncomplexLineToolOverrides and
 * GannfixedLineToolOverrides: color, width), so their floating toolbar has no line style (a
 * video's still of the fixed one's, 2022; the Gann square's own isn't seen: provisional §11).
 */
const GANN_SQUARE_OPTIONS: ToolOptions = {
  ...GANN_BOX_OPTIONS,
  fixedLevels: true,
  styledLine: false,
  toolbarLineStyle: false,
};
/**
 * A Gann fan (D7e): its nine angles, each with a line of its own, Use one color, Background and
 * Labels (its Help Center's page). Its floating toolbar has the thickness, no line style (a
 * video's still of January 2023).
 */
const GANN_FAN_OPTIONS: ToolOptions = {
  ...NO_OPTIONS,
  levels: true,
  fill: 'opacity',
  fixedLevels: true,
  toolbarLineStyle: false,
};
/**
 * The ABCD and Three drives patterns (D8a): Label, a color, a size, Bold and Italic; Border, a
 * color and a thickness ("Can change the color of the border as well as its thickness":
 * TradingView's Help Center, their pages of 2025 and their images); Coordinates; Visibility. No
 * line style (one page, the Cypher's, says "as well as their thickness and line style", but its
 * own image shows none, nor do the Charting Library's docs' overrides or any toolbar seen) and no
 * Background. Their floating toolbars aren't seen: the others', without the Background their
 * settings don't have (provisional §11).
 */
const PATTERN_OPTIONS: ToolOptions = {
  ...NO_OPTIONS,
  lineName: 'Border',
  styledLine: false,
  toolbarLine: true,
  toolbarText: 'always',
};
/**
 * The XABCD, Cypher, Head and shoulders and Triangle patterns (D8a): as theirs, with a Background.
 * Their floating toolbar: Templates, Line color, Background, Text color, thickness, Settings, Lock,
 * Remove, More (videos' stills of 2024 to 2026: docs/SPEC.md §4.54). A Cypher's isn't seen: the
 * XABCD's, as their dialogs are the same (provisional §11).
 */
const FILLED_PATTERN_OPTIONS: ToolOptions = {
  ...PATTERN_OPTIONS,
  fill: 'color',
  toolbarFill: true,
};
/**
 * The Elliott waves (D8b): Color, its lines' and labels' together; Wave, its lines on or off with
 * their thickness; Degree; Coordinates; Visibility (TradingView's dialog of an impulse wave in a
 * Japanese guide's picture of 31 July 2020, the same settings as the Charting Library docs'
 * overrides name; docs/SPEC.md §4.55). No line style, no size of text and no Background in either.
 * Their floating toolbar: Templates, Line color and thickness (a video of OANDA Japan's, a wave
 * being placed; "Line thickness setting is now easily accessible from the floating drawing
 * toolbar": TradingView's blog), then Settings, Lock, Remove and More, every drawing's.
 */
const ELLIOTT_OPTIONS: ToolOptions = {
  ...NO_OPTIONS,
  hideLine: true,
  styledLine: false,
  toolbarLine: true,
};
/**
 * A Sine line (D8c): Lines, a color, a thickness and a style; Coordinates; Visibility ("Allows you
 * to change the color, opacity, thickness, and line style (solid, dashed, or dotted)":
 * TradingView's Help Center, Sine line, and its images of August 2026; docs/SPEC.md §4.56). Its
 * floating toolbar: Templates, Line color, the thickness, Line style, then every drawing's
 * (TradingView's own video, August 2026).
 */
const CYCLE_OPTIONS: ToolOptions = { ...NO_OPTIONS, lineName: 'Lines', toolbarLine: true };

export const TOOL_OPTIONS: Record<DrawingTool, ToolOptions> = {
  'trend-line': TREND_OPTIONS,
  ray: TREND_OPTIONS,
  'info-line': TREND_OPTIONS,
  'extended-line': TREND_OPTIONS,
  // Its only text is its angle, in the line's color (the third-party capture; provisional).
  'trend-angle': {
    ...TREND_OPTIONS,
    ends: false,
    middlePoint: false,
    priceLabels: false,
    text: false,
    typing: false,
    toolbarText: 'none',
  },
  'horizontal-line': { ...NO_OPTIONS, showPrice: true, ...LINE_TEXT },
  'horizontal-ray': { ...NO_OPTIONS, showPrice: true, ...LINE_TEXT },
  'vertical-line': { ...NO_OPTIONS, extendPanes: true, showTime: true, ...LINE_TEXT },
  'cross-line': { ...NO_OPTIONS, showPrice: true, showTime: true },
  // Help Center, Parallel channel: its levels, Extend left and right line, Background; Text.
  'parallel-channel': { ...NO_OPTIONS, extend: true, text: true, levels: true, fill: 'color' },
  // Help Center, Regression trend: Inputs (deviations, source); Base, Up, Down, Extend lines,
  // Pearson's R. No Text tab and no Background row.
  'regression-trend': { ...NO_OPTIONS, extendLines: true, hideLine: true, regression: true },
  'flat-top-bottom': ANGLED_CHANNEL_OPTIONS,
  'disjoint-channel': ANGLED_CHANNEL_OPTIONS,
  pitchfork: PITCHFORK_OPTIONS,
  'schiff-pitchfork': PITCHFORK_OPTIONS,
  'modified-schiff-pitchfork': PITCHFORK_OPTIONS,
  'inside-pitchfork': PITCHFORK_OPTIONS,
  'fib-retracement': FIB_OPTIONS,
  'trend-based-fib-extension': FIB_OPTIONS,
  'fib-channel': FIB_CHANNEL_OPTIONS,
  'fib-time-zone': FIB_TIME_ZONE_OPTIONS,
  'fib-speed-resistance-fan': FIB_FAN_OPTIONS,
  'trend-based-fib-time': TREND_FIB_TIME_OPTIONS,
  'fib-circles': FIB_RINGS_OPTIONS,
  'fib-spiral': FIB_SPIRAL_OPTIONS,
  'fib-speed-resistance-arcs': FIB_RINGS_OPTIONS,
  'fib-wedge': FIB_WEDGE_OPTIONS,
  pitchfan: PITCHFAN_OPTIONS,
  'gann-box': GANN_BOX_OPTIONS,
  'gann-square-fixed': GANN_SQUARE_OPTIONS,
  'gann-square': GANN_SQUARE_OPTIONS,
  'gann-fan': GANN_FAN_OPTIONS,
  'xabcd-pattern': FILLED_PATTERN_OPTIONS,
  'cypher-pattern': FILLED_PATTERN_OPTIONS,
  'head-and-shoulders': FILLED_PATTERN_OPTIONS,
  'abcd-pattern': PATTERN_OPTIONS,
  'triangle-pattern': FILLED_PATTERN_OPTIONS,
  'three-drives-pattern': PATTERN_OPTIONS,
  'elliott-impulse-wave': ELLIOTT_OPTIONS,
  'elliott-correction-wave': ELLIOTT_OPTIONS,
  'elliott-triangle-wave': ELLIOTT_OPTIONS,
  'elliott-double-combo-wave': ELLIOTT_OPTIONS,
  'elliott-triple-combo-wave': ELLIOTT_OPTIONS,
  // Its Help Center's page gives its Lines a style too ("the color, opacity, thickness and style"),
  // but its floating toolbar of December 2025 has no Line style (a video's; one of 2023 had it).
  'cyclic-lines': { ...CYCLE_OPTIONS, toolbarLineStyle: false },
  // Its Help Center's page and image: "Line", then a Background; its floating toolbar's Background
  // after Line color (a video's, 2023).
  'time-cycles': { ...CYCLE_OPTIONS, lineName: 'Line', fill: 'color', toolbarFill: true },
  'sine-line': CYCLE_OPTIONS,
  'long-position': POSITION_OPTIONS,
  'short-position': POSITION_OPTIONS,
  'position-forecast': FORECAST_OPTIONS,
  'bars-pattern': BARS_PATTERN_OPTIONS,
  'ghost-feed': GHOST_OPTIONS,
  sector: SECTOR_OPTIONS,
  'anchored-vwap': VWAP_OPTIONS,
  'fixed-range-profile': PROFILE_OPTIONS,
  'anchored-profile': PROFILE_OPTIONS,
  'price-range': { ...MEASURER_OPTIONS, measures: 'price' },
  'date-range': { ...MEASURER_OPTIONS, measures: 'time' },
  'date-price-range': { ...MEASURER_OPTIONS, measures: 'both' },
  // Its dialog's Style tab: Extend (one drop-down), Border, Middle line, Background; then Text,
  // Coordinates and Visibility (TradingView's images of it, September 2025).
  // Its text typed on the chart, as a circle's and an ellipse's (D5a).
  // Its border's style: TradingView's blog of 5 February 2025, its Help Center image of 7
  // November 2025.
  rectangle: {
    ...SHAPE_OPTIONS,
    extendMenu: true,
    middleLine: true,
    text: true,
    textPlace: 'box',
    typing: true,
    styledLine: true,
  },
  // Style and Visibility only (its images of August 2026); its outline "solid, dashed, or
  // dotted" (its Help Center).
  'rotated-rectangle': { ...SHAPE_OPTIONS, coordinates: false, styledLine: true },
  circle: {
    ...SHAPE_OPTIONS,
    text: true,
    textPlace: 'centre',
    typing: true,
    toolbarText: 'with-text',
  },
  // Style, Text and Visibility: no Coordinates (its image of September 2025).
  ellipse: {
    ...SHAPE_OPTIONS,
    text: true,
    textPlace: 'centre',
    coordinates: false,
    typing: true,
    toolbarText: 'with-text',
  },
  triangle: SHAPE_OPTIONS,
  arc: { ...SHAPE_OPTIONS, coordinates: false },
  curve: CURVE_OPTIONS,
  'double-curve': CURVE_OPTIONS,
  // D4b. A Path's Line with its ends ("the arrow can mark the beginning as well as the end":
  // TradingView's blog, 18 September 2020); no Coordinates for any number of points (ours).
  path: { ...NO_OPTIONS, ends: true, coordinates: false },
  // Border and Background; Style and Visibility only (Help Center, Polyline, and its images).
  // Its line has a style (the Charting Library's linestyle), unlike the other filled shapes'.
  polyline: { ...SHAPE_OPTIONS, coordinates: false, styledLine: true },
  // Line with its ends, and Background; Style and Visibility only (its image, September 2025).
  // No line style (the Charting Library's Brush properties have none).
  brush: { ...NO_OPTIONS, ends: true, fill: 'color', coordinates: false, styledLine: false },
  highlighter: { ...NO_OPTIONS, colorOnly: true, coordinates: false },
  // D4c. The Arrow marker: its color, its text (its tabs aren't seen anywhere; provisional §11).
  'arrow-marker': {
    ...NO_OPTIONS,
    text: true,
    textPlace: 'marker',
    lineName: 'Background',
    colorOnly: true,
  },
  // The Arrow's settings are the trend line's (TradingView's Help Center, Arrow, and its images
  // of September 2025).
  arrow: TREND_OPTIONS,
  // Style: "Arrow", a color; Text: its color, size, bold and italic, no alignment; Coordinates;
  // Visibility (its images of September 2025).
  'arrow-mark-up': {
    ...NO_OPTIONS,
    text: true,
    textPlace: 'mark',
    lineName: 'Arrow',
    colorOnly: true,
  },
  'arrow-mark-down': {
    ...NO_OPTIONS,
    text: true,
    textPlace: 'mark',
    lineName: 'Arrow',
    colorOnly: true,
  },
  // D5a. The Text: its Text tab (its color, size, Bold, Italic, the text, Background, Border,
  // Text wrap) and Visibility, no Style or Coordinates (TradingView's image of its dialog, 2025);
  // typed on the chart; anchored or not.
  text: {
    ...NO_OPTIONS,
    text: true,
    textPlace: 'point',
    coordinates: false,
    typing: true,
    textBox: true,
    anchor: true,
    styleTab: false,
    toolbarText: 'always',
    toolbarSize: true,
  },
  // D5b. The notes, each with the tabs TradingView's dialogs show (its images of 2024 to 2026).
  // Their text box's background and border are the Text's (`textBox`). The floating toolbars
  // of the Price note, Callout, Comment, Price label and Flag mark aren't seen, nor the Price
  // note's Text tab: provisional §11.
  // The Note: Style (Label background, Label border, Line color), Text (its color, size, Bold,
  // Italic, the text), Coordinates, Visibility (its images of 2024 and 2025); typed in at once;
  // its toolbar Templates, Line color, Background, Text color (its image of 2025).
  note: {
    ...NO_OPTIONS,
    text: true,
    textPlace: 'note',
    typing: true,
    textBox: true,
    colorOnly: true,
    toolbarLine: true,
    toolbarFill: true,
    toolbarText: 'always',
    styledLine: false,
  },
  // The Price note: Style (Label text, Label background, Label border, Line color: its image of
  // 2026), its text along its line as a trend line's ("you can add text to appear along the
  // line": TradingView's idea of 12 February 2021), Coordinates, Visibility.
  'price-note': {
    ...NO_OPTIONS,
    text: true,
    textPlace: 'line',
    colorOnly: true,
    toolbarLine: true,
    toolbarText: 'always',
    styledLine: false,
  },
  // The Pin: Style (its marker's color), Text (its color, size, Bold, Italic, the text,
  // Background, Border), Coordinates, Visibility; anchored or not; its toolbar Templates, Line
  // color, Text color, Font size, then the anchor (its image of 2026). Its text is set in its
  // settings ("double-click the pin or open its settings": its Help Center).
  pin: {
    ...NO_OPTIONS,
    text: true,
    textPlace: 'note',
    textBox: true,
    anchor: true,
    colorOnly: true,
    toolbarLine: true,
    toolbarText: 'always',
    toolbarSize: true,
    styledLine: false,
  },
  // The Callout: Text (its color, size, Bold, Italic, the text, Background, Border with its
  // thickness, Text wrap), Coordinates, Visibility, no Style (its image of September 2025); typed
  // in at once (its GIF of November 2024).
  callout: {
    ...NO_OPTIONS,
    text: true,
    textPlace: 'note',
    typing: true,
    textBox: true,
    styleTab: false,
    toolbarLine: true,
    toolbarFill: true,
    toolbarText: 'always',
    toolbarSize: true,
    styledLine: false,
  },
  // The Comment: Text (its color and size, the text, Background, Border), Coordinates,
  // Visibility, no Style (its image of 2024); typed on the chart.
  comment: {
    ...NO_OPTIONS,
    text: true,
    textPlace: 'note',
    typing: true,
    textBox: true,
    styleTab: false,
    toolbarFill: true,
    toolbarText: 'always',
    toolbarSize: true,
    styledLine: false,
  },
  // The Price label: Style (Text, its color and size; Background; Border), Coordinates,
  // Visibility (its image of 2025); its text is its price, no Text tab.
  'price-label': {
    ...NO_OPTIONS,
    textPlace: 'note',
    textBox: true,
    toolbarFill: true,
    toolbarText: 'always',
    toolbarSize: true,
    styledLine: false,
  },
  // The Flag mark: Style ("Flag", a color), Coordinates, Visibility (its image of January 2025).
  'flag-mark': { ...NO_OPTIONS, colorOnly: true, toolbarLine: true, styledLine: false },
  // D5c. The Table: Style (Background, a color with its opacity; Border, a color; Text, its color
  // and size; Text alignment) and Visibility (TradingView's Help Center, Table drawing tool, and
  // its images of September 2025: no checkboxes, no Text or Coordinates tab); its cells typed on
  // the chart; anchored or not; its toolbar Templates, Add column, Add row, Border (the pencil),
  // Background (the bucket), Text color, then Settings, Lock, the anchor, Remove, More (its
  // images). Its border a color alone, no thickness (none on its toolbar or in its dialog).
  table: {
    ...NO_OPTIONS,
    lineName: 'Border',
    fill: 'color',
    coordinates: false,
    textPlace: 'note',
    colorOnly: true,
    typing: true,
    anchor: true,
    toolbarLine: true,
    toolbarFill: true,
    toolbarText: 'always',
    styledLine: false,
  },
  // The Signpost: Style (its Emoji pin: on or off, its emoji and its plate's color; D5d1), Text
  // (its size, Bold, Italic, the text: no color), Coordinates ("a vertical position % and
  // bar"), Visibility (its Help Center, Signpost drawing tool, August 2026; its image of its
  // Style tab, 2025; How to chart with emojis: "the emoji pin checkbox"); typed on the chart at
  // once, as a Note is (ours: no source shows it typed; provisional §11). Its label's colors are
  // the theme's. Its floating toolbar isn't seen: Templates and its Font size, as a Pin's
  // (provisional §11).
  signpost: {
    ...NO_OPTIONS,
    text: true,
    textPlace: 'note',
    colorOnly: true,
    typing: true,
    toolbarSize: true,
    styledLine: false,
    textColor: false,
  },
  // D5d2. The Image: Style (its picture, shown in a frame and replaced by a click on it, and its
  // Transparency) and Visibility, its name and a pencil over them (TradingView's blog, Adding
  // images to the chart, June 2022, its image of the dialog; its Help Center, How to insert
  // images on the chart, September 2025: visibility, renaming, transparency, "replace it with
  // another one by clicking on the preview area"): no Text or Coordinates tab, nothing to color.
  // Its floating toolbar Templates, Settings, Lock, Remove and More, as an X post's in
  // TradingView's image of spring 2026 (its own isn't seen: provisional §11).
  image: { ...NO_OPTIONS, coordinates: false, styledLine: false },
  // D5d1. An emoji: Coordinates and Visibility, nothing to color (its picture is Twemoji's); an
  // icon: Style (its color), Coordinates and Visibility, its color on its floating toolbar (the
  // Charting Library's Emoji and Icon tools: an emoji, or an icon and its color, with a size
  // and an angle; their dialogs and toolbars aren't seen anywhere: provisional §11).
  emoji: { ...NO_OPTIONS, colorOnly: true, styleTab: false, styledLine: false },
  icon: { ...NO_OPTIONS, colorOnly: true, toolbarLine: true, styledLine: false },
};

/** A drawing's anchor: a bar's time (UTC seconds) and a price, on its pane's scale. */
export interface DrawingPoint {
  time: number;
  price: number;
}

export const LINE_STYLES = ['solid', 'dashed', 'dotted'] as const;
export type DrawingLineStyle = (typeof LINE_STYLES)[number];

/** The thicknesses TradingView's line picker offers. */
export const LINE_WIDTHS = [1, 2, 3, 4] as const;

export const LINE_ENDS = ['normal', 'arrow'] as const;
export type LineEnd = (typeof LINE_ENDS)[number];

export const H_ALIGNS = ['left', 'center', 'right'] as const;
export const V_ALIGNS = ['top', 'middle', 'bottom'] as const;
export type HAlign = (typeof H_ALIGNS)[number];
export type VAlign = (typeof V_ALIGNS)[number];

/** A vertical line's "Text orientation", in its drop-down's order (see `DrawingText`). */
export const TEXT_ORIENTATIONS = ['horizontal', 'vertical'] as const;
export type TextOrientation = (typeof TEXT_ORIENTATIONS)[number];

/** The stats a line can show beside it (TradingView's Stats: Price range … Angle). */
export interface DrawingStats {
  priceRange: boolean;
  percentChange: boolean;
  pips: boolean;
  barsRange: boolean;
  dateTimeRange: boolean;
  distance: boolean;
  angle: boolean;
  /**
   * A measurer's Volume: "the total accumulated trading volume that occurred strictly within the
   * selected time range" (TradingView's Help Center, Date and price range drawing tools; D6a,
   * protocol 30). Every other tool's is off and unused.
   */
  volume: boolean;
}

export interface DrawingText {
  value: string;
  color: string;
  /** Font size in px. */
  size: number;
  bold: boolean;
  italic: boolean;
  alignH: HAlign;
  alignV: VAlign;
  /**
   * The box round it (`textBox` tools: the Text's, D5a; protocol 23): its background, shown or
   * not, in a color with its opacity ("#RRGGBBAA").
   */
  background: DrawingFill;
  /** Its box's border, shown or not, in a color. */
  border: DrawingFill;
  /** Text wrap: its lines broken at spaces to fit `wrapWidth` CSS px, its box that wide. */
  wrap: boolean;
  wrapWidth: number;
  /**
   * A vertical line's text: along the line, read from its foot upwards ('vertical', TradingView's
   * default), or level, beside the line or on it ('horizontal'). Its Text tab's "Text
   * orientation" under "Text alignment" (TradingView's image of 19 September 2025; the Charting
   * Library's linetoolvertline.textOrientation, "vertical"; its blog's GIF of 16 April 2020;
   * protocol 24). Every other tool's is 'vertical', and unused.
   */
  orientation: TextOrientation;
}

/**
 * A Price note's label of its price (D5b; protocol 25): its text's color, size, Bold and Italic,
 * and its background and border, each always shown ("Label text", "Label background", "Label
 * border": TradingView's image of its dialog, 2026, without checkboxes). Every other tool's is
 * unused.
 */
export interface DrawingLabel {
  color: string;
  /** Font size in px. */
  size: number;
  bold: boolean;
  italic: boolean;
  /** "#RRGGBB" or "#RRGGBBAA". */
  background: string;
  border: string;
  /**
   * Its background shown: a measurer's "Label background" checkbox (D6a; protocol 30), on at
   * first (the Charting Library docs, DaterangeLineToolOverrides: fillLabelBackground true). A
   * Price note's always is, and this is unused.
   */
  filled: boolean;
}

/**
 * A Signpost's Emoji pin (D5d1; protocol 28): a plate of a color with an emoji on it, between
 * its label and its bar ("A circle ... with the selected emoji will be displayed below the
 * tool's text box": TradingView's blog, 2021), shown when its Style tab's "Emoji pin" is ticked
 * (its Help Center, How to chart with emojis). Off, 🙂 on blue at first (the Charting Library's
 * SignpostLineToolOverrides: showImage false, emoji 🙂, plateColor #2962FF). Every other tool's
 * is off and unused.
 */
export interface DrawingPin {
  on: boolean;
  /** One of the Emojis tab's (`isEmoji`). */
  emoji: string;
  /** Its plate's color, "#RRGGBB" or "#RRGGBBAA". */
  plate: string;
}

/**
 * A level of a parallel channel, a pitchfork or a Fib tool (TradingView's levels: on or off, a
 * coefficient, and a line of its own). A channel's level `coeff` sits that share of the way from
 * its first line to its second (0.5 its middle line); a pitchfork's that share of its half-width
 * out from the median on each side (1 the lines through its second and third points), as a
 * pitchfan's rays do (pitchfan.ts); a Fib tool's that share of its move, or of its level 1's
 * radius (packages/chart, fibs.ts, fibTime.ts, fibFan.ts, fibRound.ts). A Fib retracement's,
 * extension's and channel's levels are all of one thickness and style (their dialog's one Levels
 * line row; D7a), and a speed resistance fan's are drawn in the drawing's own (`width` and
 * `lineStyle` of its style, as the Charting Library keeps them; its dialog has colors alone, its
 * floating toolbar the rest; D7c); a time zone's, a trend-based time's, a pitchfan's, circles',
 * arcs' and a wedge's each have their own. A Gann box's, that share of the way across it from its
 * first point, are drawn as a speed resistance fan's are; a Gann square's, that many fifths of
 * its sides from there, each has its color and thickness; a Gann fan's, a ray that many times as
 * steep as the one through its second point, a line of its own (packages/chart, gannBox.ts,
 * gannSquare.ts, gannFan.ts; D7e).
 */
export interface DrawingLevel {
  coeff: number;
  visible: boolean;
  color: string;
  width: number;
  lineStyle: DrawingLineStyle;
  /**
   * Its own text, one line, at most MAX_LEVEL_TEXT characters: a Fib retracement's and a
   * Trend-based fib extension's, typed on the level (D7a; protocol 31). Every other tool's is
   * empty and unused.
   */
  text: string;
}

/** A line of its own look that can be hidden: a regression trend's Up and Down lines. */
export interface DrawingLine {
  visible: boolean;
  color: string;
  width: number;
  lineStyle: DrawingLineStyle;
}

/**
 * The background: shown or not, in a color with its opacity ("#RRGGBBAA"). A pitchfork's and a
 * regression trend's bands take their lines' colors, so only this opacity counts for them.
 */
export interface DrawingFill {
  on: boolean;
  color: string;
}

/**
 * A Fib tool's settings (D7a; protocol 31), as its Style tab lists them: Reverse, Prices, Levels
 * (shown or not, as values or percents), Labels (where the levels' labels sit), Text (shown or
 * not, and where the levels' texts sit), Font size (the labels' and texts' both: "You can change
 * the font size of labels and text"), Fib levels based on log scale (TradingView's Help Center,
 * Fib retracement). An alignment is kept as a line's text's is: vertical 'bottom' is the
 * dialog's Top, over the line. A Fib time zone and a trend-based time use Levels (their Labels
 * switch) and Labels alone, each value the place it names: left, on or right of the line, at the
 * pane's top, middle or bottom (D7c); a speed resistance fan its Reverse; circles, speed
 * resistance arcs and a wedge Levels (their labels shown or not), circles as percents too, arcs
 * their Full circles; a spiral its Counterclockwise (D7d; protocol 34); a Gann box and the Gann
 * squares their Reverse, a Gann fan its Labels, shown or not, as Levels (D7e). Every other tool's
 * is unused.
 */
export interface FibSettings {
  reverse: boolean;
  showPrices: boolean;
  showLevels: boolean;
  /** The levels as percents ("23.60%") rather than values ("0.236"). */
  percents: boolean;
  labelH: HAlign;
  labelV: VAlign;
  showText: boolean;
  textH: HAlign;
  textV: VAlign;
  size: number;
  /**
   * The levels worked out on the logarithms of the prices. TradingView's dialog lets it be set
   * only while the price scale is logarithmic, which ours isn't yet: kept, shown greyed out and
   * without effect until D7f (docs/SPEC.md §8).
   */
  logScale: boolean;
  /**
   * Speed resistance arcs' Full circles: "appends another arc to the existing one, so you can get
   * a full circle instead of an arc" (TradingView's Help Center; off at first: Charting Library
   * docs, FibspeedresistancearcsLineToolOverrides; D7d).
   */
  fullCircles: boolean;
  /**
   * A spiral turns the other way: clockwise at first (TradingView's blog, New setting for the
   * Fibonacci spiral, 7 June 2018; off: Charting Library docs, FibspiralLineToolOverrides; D7d).
   */
  counterclockwise: boolean;
}

/** A line of a Gann square's fans or arcs: shown or not, its color and its thickness (D7e). */
export interface GannLine {
  visible: boolean;
  color: string;
  width: number;
}

/**
 * What the Gann tools' Style tabs have beside their levels (D7e; protocol 35). Their Reverse, and
 * a Gann fan's Labels, are `fib`'s `reverse` and `showLevels`. Every other tool's is unused, its
 * fans and arcs none.
 */
export interface GannSettings {
  /**
   * A Gann box's Background between its time levels, beside the one between its price levels
   * (`fill`): "Two sliders adjust the visibility and opacity levels of the background between
   * time and price levels" (TradingView's Help Center, Gann box). Only its opacity counts.
   */
  timeFill: DrawingFill;
  /**
   * A Gann box's Angles, "all the corner rays in the Gann box" (the same page), in one color; off,
   * grey at first.
   */
  angles: DrawingFill;
  /** A Gann square's fans, as GANN_FANS lists them. */
  fans: GannLine[];
  /** A Gann square's arcs, as GANN_ARCS lists them. */
  arcs: GannLine[];
  /**
   * A Gann square's Ranges and ratio: its price range, its bars and the ratio between them at its
   * corners ("toggles visibility of the Gann square measurement metrics (time and price ranges and
   * ratio) at the Square's corners": its Help Center's page), with their size, Bold and Italic.
   */
  metrics: { on: boolean; size: number; bold: boolean; italic: boolean };
}

/** Which of its box's four sides a speed resistance fan or a Gann box writes its levels on (D7c). */
export interface LabelSides {
  left: boolean;
  right: boolean;
  top: boolean;
  bottom: boolean;
}

/** TradingView's price sources, as the indicators' Source inputs list them. */
export const PRICE_SOURCES = [
  'open',
  'high',
  'low',
  'close',
  'hl2',
  'hlc3',
  'ohlc4',
  'hlcc4',
] as const;
export type PriceSource = (typeof PRICE_SOURCES)[number];

/** A regression trend's inputs and its Up and Down lines (Help Center, Regression trend). */
export interface RegressionSettings {
  /** How many standard deviations its Up line sits above the base line. */
  upperDeviation: number;
  /** And its Down line: negative is below. */
  lowerDeviation: number;
  /** Off: the Up line reaches the highest high instead (provisional, §11). */
  useUpperDeviation: boolean;
  /** Off: the Down line reaches the lowest low instead. */
  useLowerDeviation: boolean;
  source: PriceSource;
  up: DrawingLine;
  down: DrawingLine;
  /** Pearson's correlation coefficient under the drawing. */
  showPearsons: boolean;
}

/**
 * An Elliott wave's degrees, the largest first ("Each Wave has 15 degrees": TradingView's blog; the
 * list in its order and its spelling: its post Assigning Elliott Wave Degrees, 23 June 2021;
 * docs/SPEC.md §4.55, D8b). The chart's `waves.ts` has how each writes its labels.
 */
export const ELLIOTT_DEGREES = [
  'supermillennium',
  'millennium',
  'submillennium',
  'grand-supercycle',
  'supercycle',
  'cycle',
  'primary',
  'intermediate',
  'minor',
  'minute',
  'minuette',
  'subminuette',
  'micro',
  'submicro',
  'miniscule',
] as const;
export type ElliottDegree = (typeof ELLIOTT_DEGREES)[number];

/** The degrees as the Degree drop-down lists them. */
export const ELLIOTT_DEGREE_NAMES: Record<ElliottDegree, string> = {
  supermillennium: 'Supermillennium',
  millennium: 'Millennium',
  submillennium: 'Submillennium',
  'grand-supercycle': 'Grand supercycle',
  supercycle: 'Supercycle',
  cycle: 'Cycle',
  primary: 'Primary',
  intermediate: 'Intermediate',
  minor: 'Minor',
  minute: 'Minute',
  minuette: 'Minuette',
  subminuette: 'Subminuette',
  micro: 'Micro',
  submicro: 'Submicro',
  miniscule: 'Miniscule',
};

export interface DrawingStyle {
  /**
   * The main line's look, "#RRGGBB" or "#RRGGBBAA": a line tool's line, a channel's lines (a
   * parallel channel's first and second), a pitchfork's median, a regression trend's base line,
   * a Fib retracement's, extension's and trend-based time's Trend line, the line between a Fib
   * time zone's points, a pitchfan's median and side, circles' and speed resistance arcs' Trend
   * line, a wedge's two sides, a spiral's line (a Fib channel and a speed resistance fan have
   * levels alone: unused, as the Gann tools'); an Elliott wave's lines and labels.
   */
  color: string;
  width: number;
  lineStyle: DrawingLineStyle;
  /**
   * The main line shows (a pitchfork's and a pitchfan's Median, a regression's Base, a Fib tool's
   * Trend line and an Elliott wave's lines can hide).
   */
  lineVisible: boolean;
  extendLeft: boolean;
  extendRight: boolean;
  /**
   * A Date range's Extend top and bottom (D6a; protocol 30): its box and lines through the pane
   * upwards and downwards ("extend the drawing vertically (for Date range)": TradingView's Help
   * Center, Date and price range drawing tools; the Charting Library docs,
   * DaterangeLineToolOverrides: extendTop, extendBottom, false). A Price range's are its
   * `extendLeft` and `extendRight`. Every other tool's are off and unused.
   */
  extendTop: boolean;
  extendBottom: boolean;
  /** Extend lines: a pitchfork's back from their start, a regression trend's to the right. */
  extendLines: boolean;
  /**
   * A vertical line's Extend (protocol 27): through every pane, as TradingView's is at first
   * (the Charting Library's extendLine, true by default), or in its own pane alone (its Help
   * Center's images of 2025, "Extend on" through the RSI and "Extend off" in its own pane).
   */
  extendPanes: boolean;
  leftEnd: LineEnd;
  rightEnd: LineEnd;
  showMiddlePoint: boolean;
  showPriceLabels: boolean;
  showPrice: boolean;
  showTime: boolean;
  stats: DrawingStats;
  /** Stats shown all the time, not only while the drawing is selected. */
  alwaysShowStats: boolean;
  statsPosition: HAlign;
  text: DrawingText;
  /**
   * A tool's levels, as many as TradingView's (none for the line tools); a speed resistance
   * fan's and a Gann box's Price levels.
   */
  levels: DrawingLevel[];
  /**
   * A speed resistance fan's Time levels (D7c; protocol 32): a second list, along the bars
   * ("Price/Time Levels": TradingView's Help Center, Fib speed resistance fan; the Charting
   * Library's hlevel1 to 7 and vlevel1 to 7); a Gann box's too (D7e). Every other tool has none.
   */
  timeLevels: DrawingLevel[];
  /**
   * A speed resistance fan's and a Gann box's Left, Right, Top and Bottom labels (D7c, D7e;
   * protocol 32), all on at first. Every other tool's are unused.
   */
  labelSides: LabelSides;
  /**
   * A speed resistance fan's Grid (D7c; protocol 32): the lines of its levels inside its box,
   * on or off with a look of their own. Every other tool's is off and unused.
   */
  grid: DrawingLine;
  fill: DrawingFill;
  regression: RegressionSettings;
  /**
   * A rectangle's Middle line, across it halfway between its top and bottom, on or off with a
   * look of its own (TradingView's blog, Middle line in the Rectangle drawing tool, 20 October
   * 2023). Protocol 20; every other tool's is off and unused.
   */
  middleLine: DrawingLine;
  /**
   * A Date and price range's Border round its box (D6a; protocol 30): off, 1 px TradingView's
   * blue at first (the Charting Library docs, DateandpricerangeLineToolOverrides: drawBorder
   * false, borderWidth 1, borderColor #2962FF), with a line style ("color, thickness, and line
   * style": its Help Center). Every other tool's is off and unused.
   */
  border: DrawingLine;
  /** A Price note's label (D5b; protocol 25); a measurer's (D6a; protocol 30). */
  label: DrawingLabel;
  /** A Signpost's Emoji pin (D5d1; protocol 28). */
  pin: DrawingPin;
  /**
   * An image's Transparency, a whole number from 0 (the picture as it is) to 100 (not seen), its
   * Style tab's slider (D5d2; protocol 29): TradingView's Image dialog and its settings' Style
   * tab (its Help Center, How to insert images on the chart, and its blog, June 2022), 0 at
   * first (the Charting Library docs, linetoolimage: transparency 0). A Ghost feed's candles' too,
   * their wicks and borders with them, 50 at first (D9b; its Style tab's slider). Every other
   * tool's is 0 and unused.
   */
  transparency: number;
  /** A Fib tool's settings (D7a; protocol 31), a Gann tool's Reverse and Labels among them. */
  fib: FibSettings;
  /** A Gann tool's own settings (D7e; protocol 35). */
  gann: GannSettings;
  /** An Elliott wave's degree (D8b; protocol 38). Every other tool's is unused. */
  degree: ElliottDegree;
  /** A position's settings (D9a; protocol 40; positions.ts). Every other tool's are unused. */
  position: PositionSettings;
  /**
   * D9b's four, protocol 41, each its own tool's alone (forecasts.ts): a Position forecast's
   * labels' colors, a Bars pattern's Mode and turns, a Ghost feed's Inputs and candles, a
   * Sector's background.
   */
  forecast: ForecastSettings;
  pattern: PatternSettings;
  ghost: GhostSettings;
  sector: SectorColors;
  /**
   * D9c's, protocol 42: an Anchored VWAP's Inputs, bands and labels, and a volume profile's
   * settings (volumeTools.ts). Null for every other tool, so its drawings keep their size.
   */
  vwap: VwapSettings | null;
  profile: ProfileSettings | null;
}

/** TradingView's blue, its line tools' color (provisional, §11). */
export const DRAWING_BLUE = '#2962FF';
/** TradingView's red: a pitchfork's median and a regression trend's base line. */
export const DRAWING_RED = '#F23645';
/** An Arrow marker's blue, its body's and its text's (Charting Library docs; D4c). */
export const ARROW_MARKER_BLUE = '#1E53E5';
/** An Arrow mark up's green and an Arrow mark down's red (Charting Library docs; their images). */
export const ARROW_UP_GREEN = '#089981';
export const ARROW_DOWN_RED = '#CC2F3C';
/** A Note's line and text, and a Pin's text, in the dark theme (the third-party capture; D5b). */
const NOTE_GREY = '#DBDBDB';
/** A Callout's border and background (TradingView's Charting Library; its GIF of 2024; D5b). */
const CALLOUT_TEAL = '#0097A7';
/** A Table's lines in the dark theme (the third-party capture; D5c, provisional §11). */
const TABLE_BORDER = '#575757';

const NO_STATS: DrawingStats = {
  priceRange: false,
  percentChange: false,
  pips: false,
  barsRange: false,
  dateTimeRange: false,
  distance: false,
  angle: false,
  volume: false,
};

/**
 * A parallel channel's levels beside its two lines (coefficients 0 and 1), off but its dashed
 * middle line: TradingView added them in October 2024 (blog, Parallel channel gets more levels);
 * their coefficients and looks are the third-party capture's, the middle line TradingView's own
 * (Charting Library docs: showMidline, 1 px, dashed). Provisional (§11).
 */
export const PARALLEL_CHANNEL_LEVELS: readonly DrawingLevel[] = [
  { coeff: -0.25, visible: false, color: DRAWING_BLUE, width: 1, lineStyle: 'solid', text: '' },
  { coeff: 0.25, visible: false, color: DRAWING_BLUE, width: 1, lineStyle: 'solid', text: '' },
  { coeff: 0.5, visible: true, color: DRAWING_BLUE, width: 1, lineStyle: 'dashed', text: '' },
  { coeff: 0.75, visible: false, color: DRAWING_BLUE, width: 1, lineStyle: 'solid', text: '' },
  { coeff: 1.25, visible: false, color: DRAWING_BLUE, width: 1, lineStyle: 'solid', text: '' },
];

/**
 * A pitchfork's nine levels (Charting Library docs, PitchforkLineToolOverrides): 0.5 and 1 on,
 * TradingView's "two additional sets of lines" (Help Center, Pitchfork), the rest off.
 */
export const PITCHFORK_LEVELS: readonly DrawingLevel[] = [
  { coeff: 0.25, visible: false, color: '#FFB74D', width: 2, lineStyle: 'solid', text: '' },
  { coeff: 0.382, visible: false, color: '#81C784', width: 2, lineStyle: 'solid', text: '' },
  { coeff: 0.5, visible: true, color: '#089981', width: 2, lineStyle: 'solid', text: '' },
  { coeff: 0.618, visible: false, color: '#089981', width: 2, lineStyle: 'solid', text: '' },
  { coeff: 0.75, visible: false, color: '#00BCD4', width: 2, lineStyle: 'solid', text: '' },
  { coeff: 1, visible: true, color: DRAWING_BLUE, width: 2, lineStyle: 'solid', text: '' },
  { coeff: 1.5, visible: false, color: '#9C27B0', width: 2, lineStyle: 'solid', text: '' },
  { coeff: 1.75, visible: false, color: '#E91E63', width: 2, lineStyle: 'solid', text: '' },
  { coeff: 2, visible: false, color: '#F77C80', width: 2, lineStyle: 'solid', text: '' },
];

/** A list of levels, each solid and 2 px, from its coefficients, colors and checkboxes. */
const levelList = (rows: readonly (readonly [number, string, boolean])[]): DrawingLevel[] =>
  rows.map(([coeff, color, visible]) => ({
    coeff,
    visible,
    color,
    width: 2,
    lineStyle: 'solid',
    text: '',
  }));

/**
 * A Fib price tool's 24 levels, in its dialog's order, two to a row (Charting Library docs,
 * FibretracementLineToolOverrides, TrendbasedfibextensionLineToolOverrides and
 * FibchannelLineToolOverrides, one list between them, read 2026-12-24; the same coefficients,
 * colors and checkboxes in its Help Center's images of all three dialogs, 2024 to 2026): eleven
 * on, the rest off, each solid and 2 px. The order counts: the background's bands go from one
 * shown level to the next in it, whatever their coefficients (its Help Center's image of a
 * retracement with 1.272 on after 4.236; packages/chart, fibs.ts).
 */
export const FIB_LEVELS: readonly DrawingLevel[] = levelList([
  [0, '#808080', true],
  [0.236, '#F23645', true],
  [0.382, '#FF9800', true],
  [0.5, '#4CAF50', true],
  [0.618, '#089981', true],
  [0.786, '#00BCD4', true],
  [1, '#808080', true],
  [1.618, '#2962FF', true],
  [2.618, '#F23645', true],
  [3.618, '#9C27B0', true],
  [4.236, '#E91E63', true],
  [1.272, '#FF9800', false],
  // biome-ignore lint/suspicious/noApproximativeNumericConstant: TradingView's level, as it writes it
  [1.414, '#F23645', false],
  [2.272, '#FF9800', false],
  [2.414, '#4CAF50', false],
  [2, '#089981', false],
  [3, '#00BCD4', false],
  [3.272, '#808080', false],
  [3.414, '#2962FF', false],
  [4, '#F23645', false],
  [4.272, '#9C27B0', false],
  [4.414, '#E91E63', false],
  [4.618, '#FF9800', false],
  [4.764, '#089981', false],
]);

/** A Fib tool's Trend line: grey, dashed (Charting Library docs; D7a, D7c). */
export const FIB_GREY = '#808080';

/**
 * A Fib time zone's 11 levels (D7c; Charting Library docs, FibtimezoneLineToolOverrides, read
 * 2026-12-24; its Help Center's image of its dialog, 2025): the Fibonacci numbers from 0 to 89,
 * all on, the first grey, the rest TradingView's blue.
 */
export const FIB_TIME_ZONE_LEVELS: readonly DrawingLevel[] = levelList(
  [0, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89].map(
    (coeff) => [coeff, coeff === 0 ? FIB_GREY : DRAWING_BLUE, true] as const,
  ),
);

/** A Trend-based fib time's 11 levels (D7c; TrendbasedfibtimeLineToolOverrides; its image). */
export const TREND_FIB_TIME_LEVELS: readonly DrawingLevel[] = levelList([
  [0, '#808080', true],
  [0.382, '#F23645', true],
  [0.5, '#81C784', false],
  [0.618, '#4CAF50', true],
  [1, '#089981', true],
  [1.382, '#00BCD4', true],
  [1.618, '#808080', true],
  [2, '#2962FF', true],
  [2.382, '#E91E63', true],
  [2.618, '#9C27B0', true],
  [3, '#673AB7', true],
]);

/**
 * A Fib speed resistance fan's 7 levels, its Price levels and its Time levels alike (D7c;
 * FibspeedresistancefanLineToolOverrides: hlevel1 to 7, vlevel1 to 7; its image): all on.
 */
export const FIB_FAN_LEVELS: readonly DrawingLevel[] = levelList([
  [0, '#808080', true],
  [0.25, '#FF9800', true],
  [0.382, '#00BCD4', true],
  [0.5, '#4CAF50', true],
  [0.618, '#089981', true],
  [0.75, '#2962FF', true],
  [1, '#808080', true],
]);

/**
 * A pitchfan's 9 levels (D7c; PitchfanLineToolOverrides; its image): a pitchfork's but for 0.5's
 * color, 0.5 and 1 on.
 */
export const PITCHFAN_LEVELS: readonly DrawingLevel[] = levelList([
  [0.25, '#FFB74D', false],
  [0.382, '#81C784', false],
  [0.5, '#00BCD4', true],
  [0.618, '#089981', false],
  [0.75, '#00BCD4', false],
  [1, '#2962FF', true],
  [1.5, '#9C27B0', false],
  [1.75, '#E91E63', false],
  [2, '#F77C80', false],
]);

/**
 * Fib circles' and speed resistance arcs' 11 levels, one list between them (D7d; Charting Library
 * docs, FibcirclesLineToolOverrides and FibspeedresistancearcsLineToolOverrides, read 2026-12-24;
 * the same in their Help Center's images, September 2025): all on.
 */
export const FIB_RING_LEVELS: readonly DrawingLevel[] = levelList([
  [0.236, '#F23645', true],
  [0.382, '#FF9800', true],
  [0.5, '#089981', true],
  [0.618, '#4CAF50', true],
  [0.786, '#00BCD4', true],
  [1, '#808080', true],
  [1.618, '#2962FF', true],
  [2.618, '#E91E63', true],
  [3.618, '#2962FF', true],
  [4.236, '#E91E63', true],
  [4.618, '#F23645', true],
]);

/**
 * A Fib wedge's 11 levels (D7d; FibwedgeLineToolOverrides; its image): those up to 1 on, 0.5 green
 * and 0.618 teal, the other way round from the circles'.
 */
export const FIB_WEDGE_LEVELS: readonly DrawingLevel[] = levelList([
  [0.236, '#F23645', true],
  [0.382, '#FF9800', true],
  [0.5, '#4CAF50', true],
  [0.618, '#089981', true],
  [0.786, '#00BCD4', true],
  [1, '#808080', true],
  [1.618, '#2962FF', false],
  [2.618, '#F23645', false],
  [3.618, '#673AB7', false],
  [4.236, '#E91E63', false],
  [4.618, '#E91E63', false],
]);

/**
 * A Gann box's 7 levels, its Price levels and its Time levels alike (D7e; Charting Library docs,
 * GannsquareLineToolOverrides, read 2026-12-26: hlevel1 to 7, vlevel1 to 7, a speed resistance
 * fan's list; its Help Center's image of its dialog, 2025): all on.
 */
export const GANN_BOX_LEVELS: readonly DrawingLevel[] = FIB_FAN_LEVELS;

/**
 * A Gann square's 6 levels, its sides' fifths from its first point (D7e; Charting Library docs,
 * GanncomplexLineToolOverrides and GannfixedLineToolOverrides, one list between them, read
 * 2026-12-26; their Help Center's images): all on.
 */
export const GANN_SQUARE_LEVELS: readonly DrawingLevel[] = levelList([
  [0, '#808080', true],
  [1, '#FF9800', true],
  [2, '#00BCD4', true],
  [3, '#4CAF50', true],
  [4, '#089981', true],
  [5, '#808080', true],
]);

/** A Gann fan's angles: units of time by units of price, as its dialog and its labels say them. */
export const GANN_ANGLES: readonly (readonly [number, number])[] = [
  [1, 8],
  [1, 4],
  [1, 3],
  [1, 2],
  [1, 1],
  [2, 1],
  [3, 1],
  [4, 1],
  [8, 1],
];

const GANN_FAN_COLORS = [
  '#FF9800',
  '#089981',
  '#4CAF50',
  '#089981',
  '#00BCD4',
  '#2962FF',
  '#9C27B0',
  '#E91E63',
  '#F23645',
];

/**
 * A Gann fan's 9 levels (D7e; GannfanLineToolOverrides; its image), each `coeff` how many times
 * as steep as 1/1 its ray is: all on.
 */
export const GANN_FAN_LEVELS: readonly DrawingLevel[] = levelList(
  GANN_ANGLES.map(
    ([time, price], i) => [price / time, GANN_FAN_COLORS[i] as string, true] as const,
  ),
);

/** A level's name where its dialog gives it one in place of a value: a Gann fan's "1/8" (D7e). */
export function levelName(tool: DrawingTool, index: number): string | null {
  if (!TOOL_OPTIONS[tool].fixedLevels) return null;
  return tool === 'gann-fan' ? (GANN_ANGLES[index]?.join('/') ?? null) : String(index);
}

/**
 * A Gann square's lines from its first point, and its arcs round it, each by the units it goes
 * through, time by price ("2x1": the same docs' `fanlines` and `arcs`, x and y; the dialog's
 * names; D7e), with its color and its checkbox.
 */
type GannRow = readonly [time: number, price: number, color: string, visible: boolean];

export const GANN_FANS: readonly GannRow[] = [
  [8, 1, '#B39DDB', false],
  [5, 1, '#F23645', false],
  [4, 1, '#808080', false],
  [3, 1, '#FF9800', false],
  [2, 1, '#00BCD4', true],
  [1, 1, '#4CAF50', true],
  [1, 2, '#089981', true],
  [1, 3, '#089981', false],
  [1, 4, '#2962FF', false],
  [1, 5, '#9575CD', false],
  [1, 8, '#B39DDB', false],
];

export const GANN_ARCS: readonly GannRow[] = [
  [1, 0, '#FF9800', true],
  [1, 1, '#FF9800', true],
  [1.5, 0, '#FF9800', true],
  [2, 0, '#00BCD4', true],
  [2, 1, '#00BCD4', true],
  [3, 0, '#4CAF50', true],
  [3, 1, '#4CAF50', true],
  [4, 0, '#089981', true],
  [4, 1, '#089981', true],
  [5, 0, '#2962FF', true],
  [5, 1, '#2962FF', true],
];

/** A fan's or an arc's name in the dialog: "1.5x0". */
export const gannName = ([time, price]: GannRow): string => `${time}x${price}`;

const gannLines = (rows: readonly GannRow[]): GannLine[] =>
  rows.map(([, , color, visible]) => ({ visible, color, width: 2 }));

/**
 * A level's text, at most: "text is limited to one line with a maximum of 50 characters,
 * including spaces" (TradingView's blog, Introducing text for Fibonacci tools, 23 May 2024).
 */
export const MAX_LEVEL_TEXT = 50;

/** A level's text as kept: one line (a line break a space), at most MAX_LEVEL_TEXT characters. */
export function levelText(value: string): string {
  return value.replace(/[\r\n\u2028\u2029]+/g, ' ').slice(0, MAX_LEVEL_TEXT);
}

/**
 * A level's coefficient stays within this, either way (ours; provisional §11): room for a Fib
 * time zone's next Fibonacci numbers, 144 to 987 (D7c; it was 100).
 */
export const MAX_LEVEL_COEFF = 1000;
/** A regression's deviations stay within this, either way. */
export const MAX_DEVIATION = 100;
/**
 * A text's wrap width stays within these, CSS px (ours: TradingView doesn't say; its handle can't
 * make a box narrower than a word's start, provisional §11).
 */
export const MIN_WRAP_WIDTH = 20;
export const MAX_WRAP_WIDTH = 10_000;

/** Charting Library docs, RegressiontrendLineToolOverrides: ±2 deviations of the closes. */
const DEFAULT_REGRESSION: RegressionSettings = {
  upperDeviation: 2,
  lowerDeviation: -2,
  useUpperDeviation: true,
  useLowerDeviation: true,
  source: 'close',
  up: { visible: true, color: DRAWING_BLUE, width: 2, lineStyle: 'solid' },
  down: { visible: true, color: DRAWING_BLUE, width: 2, lineStyle: 'solid' },
  showPearsons: true,
};

/** Charting Library docs, the three Fib tools' overrides (D7a). */
const DEFAULT_FIB: FibSettings = {
  reverse: false,
  showPrices: true,
  showLevels: true,
  percents: false,
  labelH: 'left',
  labelV: 'middle',
  showText: true,
  textH: 'center',
  textV: 'middle',
  size: 12,
  logScale: false,
  fullCircles: false,
  counterclockwise: false,
};

/**
 * Charting Library docs, the Gann tools' overrides (D7e, read 2026-12-26): each background at 20%
 * (transparency 80), a box's Angles off, a square's label 12 px. Fans and arcs are the squares'.
 */
const DEFAULT_GANN: GannSettings = {
  timeFill: { on: true, color: '#00000033' },
  angles: { on: false, color: '#9C9C9C' },
  fans: [],
  arcs: [],
  metrics: { on: true, size: 12, bold: false, italic: false },
};

const BASE_STYLE: DrawingStyle = {
  color: DRAWING_BLUE,
  width: 2,
  lineStyle: 'solid',
  lineVisible: true,
  extendLeft: false,
  extendRight: false,
  extendTop: false,
  extendBottom: false,
  extendLines: false,
  extendPanes: true,
  leftEnd: 'normal',
  rightEnd: 'normal',
  showMiddlePoint: false,
  showPriceLabels: false,
  showPrice: false,
  showTime: false,
  stats: NO_STATS,
  alwaysShowStats: false,
  statsPosition: 'right',
  text: {
    value: '',
    color: DRAWING_BLUE,
    size: 14,
    bold: false,
    italic: false,
    alignH: 'center',
    alignV: 'bottom',
    // The Text's box (D5a): TradingView's defaults (Charting Library docs, TextLineToolOverrides,
    // read whole 2026-12-05): its background off, rgba(41, 98, 255, 0.25); its border off, #707070;
    // Text wrap off, 200 px. Every other tool's is off and unused.
    background: { on: false, color: '#2962FF40' },
    border: { on: false, color: '#707070' },
    wrap: false,
    wrapWidth: 200,
    orientation: 'vertical',
  },
  levels: [],
  timeLevels: [],
  labelSides: { left: true, right: true, top: true, bottom: true },
  // A speed resistance fan's grid look (Charting Library docs: rgba(21, 56, 153, 0.8), 1 px, solid;
  // D7c), on for that tool.
  grid: { visible: false, color: '#153899CC', width: 1, lineStyle: 'solid' },
  fill: { on: false, color: '#2962FF33' },
  regression: DEFAULT_REGRESSION,
  middleLine: { visible: false, color: DRAWING_BLUE, width: 1, lineStyle: 'dashed' },
  border: { visible: false, color: DRAWING_BLUE, width: 1, lineStyle: 'solid' },
  // A Price note's label: white 12 px on blue, its border blue (TradingView's image of one, 2026:
  // its dialog's swatches and "12"; the third-party capture's priceLabel defaults agree).
  label: {
    color: '#FFFFFF',
    size: 12,
    bold: false,
    italic: false,
    background: DRAWING_BLUE,
    border: DRAWING_BLUE,
    filled: true,
  },
  pin: { on: false, emoji: PIN_EMOJI, plate: DRAWING_BLUE },
  transparency: 0,
  fib: DEFAULT_FIB,
  gann: DEFAULT_GANN,
  // The Charting Library docs' `degree: 7`, counted from 0: every Elliott wave's (D8b).
  degree: 'intermediate',
  position: DEFAULT_POSITION,
  forecast: DEFAULT_FORECAST,
  pattern: DEFAULT_PATTERN,
  ghost: DEFAULT_GHOST,
  sector: DEFAULT_SECTOR,
  vwap: null,
  profile: null,
};

/** A style of one's own, nothing shared with the one it came from. */
export function copyStyle(style: DrawingStyle): DrawingStyle {
  return {
    ...style,
    stats: { ...style.stats },
    text: {
      ...style.text,
      background: { ...style.text.background },
      border: { ...style.text.border },
    },
    levels: style.levels.map((level) => ({ ...level })),
    timeLevels: style.timeLevels.map((level) => ({ ...level })),
    labelSides: { ...style.labelSides },
    grid: { ...style.grid },
    fill: { ...style.fill },
    regression: {
      ...style.regression,
      up: { ...style.regression.up },
      down: { ...style.regression.down },
    },
    middleLine: { ...style.middleLine },
    border: { ...style.border },
    label: { ...style.label },
    pin: { ...style.pin },
    fib: { ...style.fib },
    gann: {
      timeFill: { ...style.gann.timeFill },
      angles: { ...style.gann.angles },
      fans: style.gann.fans.map((line) => ({ ...line })),
      arcs: style.gann.arcs.map((line) => ({ ...line })),
      metrics: { ...style.gann.metrics },
    },
    position: { ...style.position, stats: { ...style.position.stats } },
    forecast: { ...style.forecast },
    pattern: { ...style.pattern },
    ghost: { ...style.ghost },
    sector: { ...style.sector },
    vwap: style.vwap && copyVwap(style.vwap),
    profile: style.profile && copyProfile(style.profile),
  };
}

/**
 * A shape in its color, its background in the same color at 20% (TradingView's defaults for its
 * shapes, Charting Library docs, each tool's overrides: "rgba(…, 0.2)"), its text in that color
 * too where it has text.
 */
function shapeLook(style: DrawingStyle, color: string, filled = true): void {
  style.color = color;
  style.fill = { on: filled, color: `${color}33` };
  style.text.color = color;
}

/**
 * A chart pattern in its color, 2 px, its background that color at 15%, its labels' text white,
 * 12 px, neither bold nor italic (D8a).
 */
function patternLook(style: DrawingStyle, color: string, filled = true): void {
  style.color = color;
  style.fill = { on: filled, color: `${color}26` };
  style.text.color = '#FFFFFF';
  style.text.size = 12;
}

/** Each tool's style as TradingView starts it (provisional, §11). */
export function defaultDrawingStyle(tool: DrawingTool): DrawingStyle {
  const style = copyStyle(BASE_STYLE);
  // The channels' text starts at their left, under them (Charting Library docs: labelHorzAlign
  // left, labelVertAlign bottom), in their color.
  const channelText = (color: string) => {
    style.text.alignH = 'left';
    style.text.alignV = 'bottom';
    style.text.color = color;
  };
  switch (tool) {
    case 'ray':
      style.extendRight = true;
      break;
    case 'extended-line':
      style.extendLeft = true;
      style.extendRight = true;
      break;
    case 'info-line':
      style.stats = {
        priceRange: true,
        percentChange: true,
        pips: true,
        barsRange: true,
        dateTimeRange: true,
        distance: true,
        angle: true,
        volume: false,
      };
      style.alwaysShowStats = true;
      style.statsPosition = 'center';
      break;
    case 'trend-angle':
      // The angle: 12 px bold (TradingView's old Charting Library defaults, linetooltrendangle).
      style.text.size = 12;
      style.text.bold = true;
      break;
    // Their text 12 px. A horizontal line's on the line, centred, the line cut round it
    // (vertLabelsAlign middle: Charting Library docs, HorzlineLineToolOverrides, read 2026-11-30;
    // TradingView's GIF of typing on one, Help Center, Horizontal line, November 2024); a
    // horizontal ray's under it (vertLabelsAlign top: the docs alone; provisional §11).
    case 'horizontal-line':
      style.showPrice = true;
      style.text.size = 12;
      style.text.alignV = 'middle';
      break;
    case 'horizontal-ray':
      style.showPrice = true;
      style.text.size = 12;
      style.text.alignV = 'top';
      break;
    case 'vertical-line':
      style.showTime = true;
      style.text.alignV = 'middle';
      break;
    case 'cross-line':
      style.showPrice = true;
      style.showTime = true;
      style.text.color = '#FFFFFF';
      break;
    // The channels and pitchforks: TradingView's own defaults (Charting Library docs, each
    // tool's overrides, read 2026-11-25).
    case 'parallel-channel':
      style.fill = { on: true, color: '#2962FF33' };
      style.levels = PARALLEL_CHANNEL_LEVELS.map((level) => ({ ...level }));
      channelText(DRAWING_BLUE);
      break;
    case 'regression-trend':
      // The base line red, 1 px, dashed; the bands filled in their lines' colors at 30%
      // (transparency 70).
      style.color = DRAWING_RED;
      style.width = 1;
      style.lineStyle = 'dashed';
      style.fill = { on: true, color: '#0000004D' };
      break;
    case 'flat-top-bottom':
      style.color = '#FF9800';
      style.fill = { on: true, color: '#FF980033' };
      channelText('#FF9800');
      break;
    case 'disjoint-channel':
      style.color = '#089981';
      style.fill = { on: true, color: '#08998133' };
      channelText('#089981');
      break;
    case 'pitchfork':
    case 'schiff-pitchfork':
    case 'modified-schiff-pitchfork':
    case 'inside-pitchfork':
      // The median red at 2 px; each band between levels in its level's color at 20%
      // (transparency 80).
      style.color = DRAWING_RED;
      style.fill = { on: true, color: '#00000033' };
      style.levels = PITCHFORK_LEVELS.map((level) => ({ ...level }));
      break;
    // The Fib tools (D7a; Charting Library docs, each tool's overrides, read 2026-12-24): the
    // trend line grey, dashed, 2 px; each band between two shown levels at 20% (transparency 80).
    case 'fib-retracement':
    case 'trend-based-fib-extension':
    case 'fib-channel':
      style.color = FIB_GREY;
      style.lineStyle = 'dashed';
      style.fill = { on: true, color: '#00000033' };
      style.levels = FIB_LEVELS.map((level) => ({ ...level }));
      break;
    // The Fib time tools, the speed resistance fan and the pitchfan (D7c; Charting Library docs,
    // each tool's overrides, read 2026-12-24): the time zone's line between its points grey,
    // dashed, 1 px, its background off; the trend-based time's trend line grey, dashed, 2 px; both
    // tools' labels right of their lines, at the pane's bottom; the pitchfan's median red, solid,
    // 2 px; each background at 20% (transparency 80).
    case 'fib-time-zone':
    case 'trend-based-fib-time': {
      const zone = tool === 'fib-time-zone';
      style.color = FIB_GREY;
      style.width = zone ? 1 : 2;
      style.lineStyle = 'dashed';
      style.fill = { on: !zone, color: '#00000033' };
      style.levels = (zone ? FIB_TIME_ZONE_LEVELS : TREND_FIB_TIME_LEVELS).map((level) => ({
        ...level,
      }));
      style.fib.labelH = 'right';
      style.fib.labelV = 'bottom';
      break;
    }
    case 'fib-speed-resistance-fan':
      style.fill = { on: true, color: '#00000033' };
      style.levels = FIB_FAN_LEVELS.map((level) => ({ ...level }));
      style.timeLevels = FIB_FAN_LEVELS.map((level) => ({ ...level }));
      style.grid.visible = true;
      break;
    case 'pitchfan':
      style.color = DRAWING_RED;
      style.fill = { on: true, color: '#00000033' };
      style.levels = PITCHFAN_LEVELS.map((level) => ({ ...level }));
      break;
    // The rings and the spiral (D7d; Charting Library docs, each tool's overrides, read
    // 2026-12-24): the circles' and arcs' trend line grey, dashed, 2 px, the wedge's sides grey,
    // solid, 2 px, each background at 20% (transparency 80); the spiral's line #00BCD4, solid,
    // 2 px, as TradingView's site draws it (its Help Center's image of August 2026, and a video's
    // toolbar: "2px"; the library's docs say 1).
    case 'fib-circles':
    case 'fib-speed-resistance-arcs':
      style.color = FIB_GREY;
      style.lineStyle = 'dashed';
      style.fill = { on: true, color: '#00000033' };
      style.levels = FIB_RING_LEVELS.map((level) => ({ ...level }));
      break;
    case 'fib-wedge':
      style.color = FIB_GREY;
      style.fill = { on: true, color: '#00000033' };
      style.levels = FIB_WEDGE_LEVELS.map((level) => ({ ...level }));
      break;
    case 'fib-spiral':
      style.color = '#00BCD4';
      break;
    // The Gann tools (D7e; Charting Library docs, each tool's overrides, read 2026-12-26; the same
    // in their Help Center's images of 2025 and 2026): every line 2 px and solid, each background
    // at 20% (transparency 80).
    case 'gann-box':
      style.fill = { on: true, color: '#00000033' };
      style.levels = GANN_BOX_LEVELS.map((level) => ({ ...level }));
      style.timeLevels = GANN_BOX_LEVELS.map((level) => ({ ...level }));
      break;
    case 'gann-square':
    case 'gann-square-fixed':
      style.fill = { on: true, color: '#00000033' };
      style.levels = GANN_SQUARE_LEVELS.map((level) => ({ ...level }));
      style.gann.fans = gannLines(GANN_FANS);
      style.gann.arcs = gannLines(GANN_ARCS);
      break;
    case 'gann-fan':
      style.fill = { on: true, color: '#00000033' };
      style.levels = GANN_FAN_LEVELS.map((level) => ({ ...level }));
      break;
    // The chart patterns (D8a): TradingView's own defaults (Charting Library docs, each tool's
    // overrides, read 2026-12-27: Fivepointspattern, Cypherpattern, Headandshoulders, Abcd,
    // Trianglepattern, Threedrivers), the same in their Help Center's images: 2 px, transparency
    // 85 where they have a background. Threedrivers' docs name one too, but its dialog has no
    // Background row and its images none under it: none.
    case 'xabcd-pattern':
    case 'cypher-pattern':
      patternLook(style, DRAWING_BLUE);
      break;
    case 'head-and-shoulders':
      patternLook(style, '#089981');
      break;
    case 'abcd-pattern':
      patternLook(style, '#089981', false);
      break;
    case 'triangle-pattern':
      patternLook(style, '#673AB7');
      break;
    case 'three-drives-pattern':
      patternLook(style, '#673AB7', false);
      break;
    // The Elliott waves (D8b): TradingView's own defaults (Charting Library docs, each tool's
    // overrides, read 2026-12-27: color, degree 7, linewidth 2, showWave true).
    case 'elliott-impulse-wave':
    case 'elliott-correction-wave':
      style.color = '#3D85C6';
      break;
    case 'elliott-triangle-wave':
      style.color = '#FF9800';
      break;
    case 'elliott-double-combo-wave':
    case 'elliott-triple-combo-wave':
      style.color = '#6AA84F';
      break;
    // The cycles (D8c). Cyclic lines: the color of its Help Center's image of September 2025; 1 px,
    // as its floating toolbar of December 2025 says ("1px") and TradingView's own video of August
    // 2026 draws it, though that one image has 2 (provisional: docs/SPEC.md §11 item 579).
    case 'cyclic-lines':
      style.color = '#80CCDB';
      style.width = 1;
      break;
    // Time cycles and the Sine line: TradingView's own defaults (Charting Library docs, each tool's
    // overrides, read 2026-12-27: #159980, 2 px, solid; Time cycles' background
    // rgba(106, 168, 79, 0.5), on), the same in their Help Center's images of August 2026.
    case 'time-cycles':
      style.color = '#159980';
      style.fill = { on: true, color: '#6AA84F80' };
      break;
    case 'sine-line':
      style.color = '#159980';
      break;
    // The positions (D9a): TradingView's own defaults (Charting Library docs, both tools'
    // overrides, read 2026-12-28): lines #808080, 1 px; the labels' text white, 12 px; Price
    // labels on, Always show stats off. The zones and the Inputs are BASE_STYLE's.
    case 'long-position':
    case 'short-position':
      style.color = '#808080';
      style.width = 1;
      style.text.color = '#FFFFFF';
      style.text.size = 12;
      style.showPriceLabels = true;
      break;
    // D9b's four: TradingView's own defaults (Charting Library docs, each tool's overrides, read
    // 2026-12-28), the same in their Help Center's images. A Position forecast's line and a Bars
    // pattern's color are BASE_STYLE's blue, the line 2 px.
    case 'ghost-feed':
      // The line between its points grey, 1 px (its images: its settings have no row for it); its
      // candles half see-through.
      style.color = '#808080';
      style.width = 1;
      style.transparency = 50;
      break;
    case 'sector':
      style.color = '#9C9C9C';
      break;
    // D9c's three, as TradingView's published charts save them (volumeTools.ts). The VWAP's own
    // line: the Charting Library docs' #1e88e5, 1 px.
    case 'anchored-vwap':
      style.color = '#1E88E5';
      style.width = 1;
      style.vwap = copyVwap(DEFAULT_VWAP);
      break;
    case 'fixed-range-profile':
      style.profile = copyProfile(DEFAULT_PROFILE);
      break;
    case 'anchored-profile':
      style.profile = { ...copyProfile(DEFAULT_PROFILE), placement: 'right' };
      break;
    // The measurers (D6a), as TradingView's images of August 2026 show them (its Help Center,
    // Date and price range drawing tools; measured 2026-12-23): 2 px lines in its blue, the box
    // that blue at 15%, the label 12 px; its text blue 12 px (the Charting Library docs'
    // customText). The label white with black text in TradingView's light theme; in the dark
    // theme ours copies, #2E2E2E with white text (the third-party capture's; provisional §11).
    // Each shows its own stats, every one at first (the docs: showPriceRange,
    // showPercentPriceRange, showPipsPriceRange, showBarsRange, showDateTimeRange, showVolume).
    case 'price-range':
    case 'date-range':
    case 'date-price-range': {
      const price = tool !== 'date-range';
      const time = tool !== 'price-range';
      style.fill = { on: true, color: `${DRAWING_BLUE}26` };
      style.text.size = 12;
      style.text.alignV = 'middle';
      style.label = { ...style.label, color: '#FFFFFF', background: '#2E2E2E', filled: true };
      style.stats = {
        ...NO_STATS,
        priceRange: price,
        percentChange: price,
        pips: price,
        barsRange: time,
        dateTimeRange: time,
        volume: time,
      };
      style.alwaysShowStats = true;
      break;
    }
    // The shapes (D4a): TradingView's own defaults (Charting Library docs, each tool's overrides,
    // read 2026-11-29), 2 px; measured on its Help Center images too (an arc's fill #E91E63 at
    // 20%, its arrow marks' greens and reds). A rectangle's text in its middle, centred
    // (horzLabelsAlign center, vertLabelsAlign middle), 14 px; its middle line dashed, 1 px.
    case 'rectangle':
      shapeLook(style, '#9C27B0');
      style.text.alignH = 'center';
      style.text.alignV = 'middle';
      style.middleLine = { visible: false, color: '#9C27B0', width: 1, lineStyle: 'dashed' };
      break;
    case 'rotated-rectangle':
      shapeLook(style, '#4CAF50');
      break;
    case 'circle':
      shapeLook(style, '#FF9800');
      style.text.alignH = 'center';
      style.text.alignV = 'middle';
      break;
    case 'ellipse':
      shapeLook(style, '#F23645');
      style.text.alignH = 'center';
      style.text.alignV = 'middle';
      break;
    case 'triangle':
      shapeLook(style, '#089981');
      break;
    case 'arc':
      shapeLook(style, '#E91E63');
      break;
    // A curve's background off (fillBackground false), its color at 20% when turned on.
    case 'curve':
      shapeLook(style, DRAWING_BLUE, false);
      break;
    case 'double-curve':
      shapeLook(style, '#673AB7', false);
      break;
    // D4b: TradingView's own defaults (Charting Library docs, each tool's overrides, read
    // 2026-11-30), measured on its Help Center images where they show them.
    case 'path':
      // Blue at 2 px, an arrow at its end (rightEnd 1).
      style.rightEnd = 'arrow';
      break;
    case 'polyline':
      // #00BCD4, its background on at 20% (rgba(0, 188, 212, 0.2); its image: 17 to 23% over
      // white).
      shapeLook(style, '#00BCD4');
      break;
    case 'brush':
      // #00BCD4 at 2 px, its background off; turned on, its color at 10% (its image of September
      // 2025 measures 9 to 12% over white: the library's 20% at transparency 50).
      shapeLook(style, '#00BCD4', false);
      style.fill.color = '#00BCD41A';
      break;
    case 'highlighter':
      // Red at 20%, 20 px wide (linecolor rgba(242, 54, 69, 0.2), width 20; its image of 2026:
      // 0.199 over white, 40 device px at 2x).
      style.color = '#F2364533';
      style.width = HIGHLIGHTER_WIDTH;
      break;
    // D4c: TradingView's own defaults (Charting Library docs, each tool's overrides, read
    // 2026-11-30), measured on its Help Center images where they show them.
    case 'arrow-marker':
      // #1E53E5, its text the same, bold, 16 px (backgroundColor, textColor, bold, fontsize; its
      // image of 2026: the text #1E53E5, bold).
      style.color = ARROW_MARKER_BLUE;
      style.text.color = ARROW_MARKER_BLUE;
      style.text.size = 16;
      style.text.bold = true;
      break;
    case 'arrow':
      // The trend line's, an arrow at its end (rightEnd 1).
      style.rightEnd = 'arrow';
      break;
    case 'arrow-mark-up':
      // Green, its text the same, 14 px (arrowColor, color, fontsize; its images: #089981).
      style.color = ARROW_UP_GREEN;
      style.text.color = ARROW_UP_GREEN;
      break;
    case 'arrow-mark-down':
      style.color = ARROW_DOWN_RED;
      style.text.color = ARROW_DOWN_RED;
      break;
    // D5a: the Text, #2962FF at 14 px, its box off (BASE_STYLE's, TradingView's own defaults);
    // its lines at its left, from its top (ours: it has no alignment to set; provisional §11).
    case 'text':
      style.text.alignH = 'left';
      style.text.alignV = 'top';
      break;
    // D5b: the notes, in the dark theme our chart has. A Note's colors "depend on the chart
    // theme" (TradingView's Charting Library, v28.0.0): its dark ones, and a Pin's, are the
    // third-party capture's (provisional §11); the rest TradingView's images'. Their lines of
    // text start at their box's left (ours: no alignment to set; provisional §11).
    case 'note':
      // Its line and text #DBDBDB, the line 1 px; its box #2E2E2E, its border off (#4A4A4A).
      style.color = NOTE_GREY;
      style.width = 1;
      darkBox(style);
      break;
    case 'price-note':
      // Its line blue, 1 px; its text the trend line's, blue 14 px centred over the line; its
      // label BASE_STYLE's.
      style.width = 1;
      break;
    case 'pin':
      // Its marker blue; its text #DBDBDB in a #2E2E2E box, its border off (#4A4A4A).
      darkBox(style);
      break;
    case 'callout':
      // Its border #0097A7, 2 px; its background the same at 70% (its GIF of November 2024: over
      // white, #4CB5C2); its text white, 14 px; Text wrap off, 200 px.
      style.color = CALLOUT_TEAL;
      colorBox(style, `${CALLOUT_TEAL}B3`);
      break;
    case 'comment':
      // Blue with a blue border, 2 px; its text white, 16 px (its images of 2024 and 2025).
      colorBox(style, DRAWING_BLUE);
      style.text.size = 16;
      break;
    case 'price-label':
      // Blue with a blue border, 2 px; its price white, 14 px, bold (its image of 2025).
      colorBox(style, DRAWING_BLUE);
      style.text.bold = true;
      break;
    // D5c, in the dark theme our chart has: the third-party capture of TradingView's dark
    // factory (provisional §11), which agrees with its images of the light theme (September 2025:
    // 14 px text, Left) but for the theme's colors.
    case 'table':
      // Its lines #575757, 1 px; its background #0F0F0F, always shown; its text #DBDBDB, 14 px,
      // at its cells' left.
      style.color = TABLE_BORDER;
      style.width = 1;
      style.fill = { on: true, color: '#0F0F0F' };
      style.text.color = NOTE_GREY;
      style.text.alignH = 'left';
      style.text.alignV = 'top';
      break;
    case 'signpost':
      // Its text 12 px, not bold or italic (the Charting Library docs, SignpostLineToolOverrides:
      // fontSize 12, bold false, italic false), centred in its label; the label's and the pole's
      // colors are the theme's (signpost.ts). Its Emoji pin BASE_STYLE's: off, 🙂 on blue.
      style.text.size = 12;
      style.text.color = NOTE_GREY;
      style.text.alignH = 'center';
      style.text.alignV = 'top';
      break;
    default:
      // The Flag mark: blue (its image of January 2025), BASE_STYLE's.
      break;
  }
  return style;
}

/** A Note's and a Pin's box in the dark theme: #DBDBDB on #2E2E2E, its border off (#4A4A4A). */
function darkBox(style: DrawingStyle): void {
  style.text.color = NOTE_GREY;
  style.text.alignH = 'left';
  style.text.alignV = 'top';
  style.text.background = { on: true, color: '#2E2E2E' };
  style.text.border = { on: false, color: '#4A4A4A' };
}

/**
 * A Callout's, a Comment's and a Price label's box: white text on a background always shown, its
 * border the drawing's line (`style.color`), always shown too.
 */
function colorBox(style: DrawingStyle, background: string): void {
  style.text.color = '#FFFFFF';
  style.text.alignH = 'left';
  style.text.alignV = 'top';
  style.text.background = { on: true, color: background };
}

/**
 * The text a new drawing starts with: a Comment's "Text" (TradingView's image of a new one,
 * 2024; D5b); every other's none. A style keeps no text (a template, a tool's last style), so
 * a new drawing is given it.
 */
export function newDrawingText(tool: DrawingTool): string {
  return tool === 'comment' ? 'Text' : '';
}

/** The Highlighter's stroke, in CSS px (TradingView's width 20; its image, measured 2026-11-30). */
export const HIGHLIGHTER_WIDTH = 20;

/** A fill's color with another color's hue, its own opacity kept. */
function hueOf(color: string, fill: string): string {
  return color.slice(0, 7).toUpperCase() + fill.slice(7);
}

/**
 * The drawing with lines this thick, as the floating toolbar's thickness and Selected Drawings
 * set it: a Fib tool's trend line and levels together (TradingView's toolbar on one says "2px"
 * with both at 2 and "1px" with both at 1, and its dialog has one thickness for every level: its
 * Help Center's GIFs of 2024; D7a), a Fib time zone's levels alone (its toolbar says "2px" with
 * the line between its points at 1: a video's still of May 2025; D7c), a Gann tool's every line
 * (D7e), every other tool's main line alone.
 */
export function withLineWidth(style: DrawingStyle, tool: DrawingTool, width: number): DrawingStyle {
  const next = copyStyle(style);
  if (tool !== 'fib-time-zone') next.width = width;
  if (isFibOrGannTool(tool)) {
    for (const line of [...next.levels, ...next.gann.fans, ...next.gann.arcs]) line.width = width;
  }
  return next;
}

/**
 * The drawing with lines in this style, as the floating toolbar's Line style and Selected
 * Drawings set it: a Fib time zone's levels (its toolbar has the button, its line between its
 * points no row of its own; D7c), every other tool's main line.
 */
export function withLineStyle(
  style: DrawingStyle,
  tool: DrawingTool,
  lineStyle: DrawingLineStyle,
): DrawingStyle {
  const next = copyStyle(style);
  if (tool !== 'fib-time-zone') next.lineStyle = lineStyle;
  else for (const level of next.levels) level.lineStyle = lineStyle;
  return next;
}

/**
 * The drawing in one color, as the floating toolbar's Line color sets it: every line of it (its
 * main line, its levels, a regression's Up and Down) and a channel's background, which keeps its
 * opacity (a pitchfork's and a Fib tool's bands are in their levels' colors already; "Use this
 * drop-down to select one color for all the lines and the background of the fib retracement":
 * TradingView's Help Center on Use one color, which does the same; D7a); a Fib time zone's line
 * between its points too (a chart published in 2021 has one all white; D7c), but not a speed
 * resistance fan's grid, which has a color of its own on its own row (provisional §11); a Gann
 * square's fans and arcs, and a Gann box's Angles (a video's still after Use one color has them in
 * it; provisional §11; D7e); its text keeps its own color (ours: TradingView's toolbar for these
 * tools isn't measured yet, provisional §11).
 */
export function recolorDrawing(drawing: Drawing, color: string): Drawing {
  const options = TOOL_OPTIONS[drawing.tool];
  const style = copyStyle(drawing.style);
  style.color = color;
  // A shape's background has a button of its own beside it (TradingView's floating toolbar for a
  // rectangle and an ellipse: a pencil, then a bucket; its GIFs of November 2024): the line
  // color is its border's alone, a brush's its line's (the Highlighter's with the opacity the
  // color editor keeps). A Table's too: the pencil its lines', the bucket its background's (its
  // images of September 2025; D5c).
  // A measurer's too (its toolbar's pencil and bucket: TradingView's images of August 2026; D6a),
  // and a chart pattern's (its toolbar's, in videos' stills of 2024 to 2026; D8a), and Time cycles'
  // (its toolbar's of 2023; D8c), and a Position forecast's and a Sector's (their labels' and
  // their background's colors are their settings' alone; provisional §11; D9b), and an Anchored
  // VWAP's (its toolbar's pencil is its own line's alone; its bands' are their rows'; D9c).
  const { tool } = drawing;
  const apart =
    isMeasurerTool(tool) ||
    isPatternTool(tool) ||
    isCycleTool(tool) ||
    isForecastingTool(tool) ||
    isVolumeTool(tool) ||
    tool === 'table';
  if (isGeometricTool(tool) || apart) return { ...drawing, style };
  if (options.levels) {
    for (const level of [...style.levels, ...style.timeLevels]) level.color = color;
    const { fans, arcs, angles } = style.gann;
    if (isGannTool(drawing.tool)) for (const line of [...fans, ...arcs, angles]) line.color = color;
  }
  if (options.regression) {
    style.regression.up.color = color;
    style.regression.down.color = color;
  }
  if (options.fill === 'color') style.fill.color = hueOf(color, style.fill.color);
  return { ...drawing, style };
}

// ---- visibility on intervals ----

/** The Visibility tab's rows, as TradingView lists them. */
export const VISIBILITY_UNITS = [
  'ticks',
  'seconds',
  'minutes',
  'hours',
  'days',
  'weeks',
  'months',
  'ranges',
] as const;
export type VisibilityUnit = (typeof VISIBILITY_UNITS)[number];

/** Each row's range, or none where TradingView offers only the checkbox (ticks, ranges). */
export const VISIBILITY_LIMITS: Record<VisibilityUnit, readonly [number, number] | null> = {
  ticks: null,
  seconds: [1, 59],
  minutes: [1, 59],
  hours: [1, 24],
  days: [1, 366],
  weeks: [1, 52],
  months: [1, 12],
  ranges: null,
};

export interface VisibilityRow {
  on: boolean;
  from: number;
  to: number;
}
export type DrawingVisibility = Record<VisibilityUnit, VisibilityRow>;

/** Shown on every interval, as a new drawing is. */
export function defaultVisibility(): DrawingVisibility {
  const rows = {} as DrawingVisibility;
  for (const unit of VISIBILITY_UNITS) {
    const limits = VISIBILITY_LIMITS[unit];
    rows[unit] = { on: true, from: limits?.[0] ?? 1, to: limits?.[1] ?? 1 };
  }
  return rows;
}

/** The Visibility tab's row for an interval, and the interval's count in that row's unit. */
export function visibilityRowOf(resolution: Resolution): [VisibilityUnit, number] {
  switch (resolution.unit) {
    case 'tick':
      return ['ticks', resolution.count];
    case 'second':
      return ['seconds', resolution.count];
    case 'minute':
      // An hour or more is the Hours row, 90 minutes as 1.5 hours.
      return resolution.count >= 60
        ? ['hours', resolution.count / 60]
        : ['minutes', resolution.count];
    case 'day':
      return ['days', resolution.count];
    case 'week':
      return ['weeks', resolution.count];
    case 'month':
      return ['months', resolution.count];
  }
}

/** Whether a drawing shows on an interval (its Visibility tab). */
export function visibleOn(visibility: DrawingVisibility, resolution: Resolution): boolean {
  const [unit, count] = visibilityRowOf(resolution);
  const row = visibility[unit];
  if (!row.on) return false;
  const limits = VISIBILITY_LIMITS[unit];
  if (limits === null) return true;
  // An interval past the row's ends counts as its end: a full row shows on 2 years of days too.
  const within = Math.min(limits[1], Math.max(limits[0], count));
  return within >= row.from && within <= row.to;
}

/**
 * The quick choices of a drawing's "Visibility on intervals" menu ("Intervals visibility" before
 * 2024; Help Center, How to quickly adjust visibility of a drawing or indicator; blog, Faster
 * setup of visibility on intervals), each setting its Visibility tab from the chart's interval.
 * TradingView's Charting Library names the four (Chart.Source.IntervalsVisibility:
 * CurrentAndAbove, CurrentAndBelow, Current, All); their words and order are provisional until
 * measured from a screenshot (docs/SPEC.md §11).
 */
export const INTERVAL_PRESETS = [
  'current-and-above',
  'current-and-below',
  'current-only',
  'all',
] as const;
export type IntervalPreset = (typeof INTERVAL_PRESETS)[number];

export const INTERVAL_PRESET_NAMES: Record<IntervalPreset, string> = {
  'current-and-above': 'Current interval and above',
  'current-and-below': 'Current interval and below',
  'current-only': 'Current interval only',
  all: 'All intervals',
};

/** The Visibility tab's time rows, shortest first (Ranges isn't a time: the presets leave it). */
const TIME_UNITS: readonly VisibilityUnit[] = [
  'ticks',
  'seconds',
  'minutes',
  'hours',
  'days',
  'weeks',
  'months',
];

/**
 * A drawing's Visibility tab after one of the quick choices, on the chart's interval: the rows of
 * shorter units off for "and above" (longer ones on, whole), the interval's own row from it to the
 * row's end; "and below" the other way; "only" its own row at the interval alone. An interval
 * that isn't a whole count of its row (90 minutes, 1.5 hours) keeps the counts around it. "All
 * intervals" shows it everywhere. Ranges stays as it was, but for "All intervals".
 */
export function intervalVisibility(
  preset: IntervalPreset,
  resolution: Resolution,
  current: DrawingVisibility,
): DrawingVisibility {
  const rows = defaultVisibility();
  if (preset === 'all') return rows;
  rows.ranges = { ...current.ranges };
  const [unit, count] = visibilityRowOf(resolution);
  const at = TIME_UNITS.indexOf(unit);
  const limits = VISIBILITY_LIMITS[unit];
  for (const [i, other] of TIME_UNITS.entries()) {
    if (i === at) continue;
    const shown =
      preset === 'current-and-above' ? i > at : preset === 'current-and-below' ? i < at : false;
    rows[other] = { ...rows[other], on: shown };
  }
  if (limits) {
    const [min, max] = limits;
    const low = Math.min(max, Math.max(min, Math.floor(count)));
    const high = Math.min(max, Math.max(min, Math.ceil(count)));
    rows[unit] = {
      on: true,
      from: preset === 'current-and-below' ? min : low,
      to: preset === 'current-and-above' ? max : high,
    };
  }
  return rows;
}

// ---- drawings ----

export interface Drawing {
  /** Made by the app; letters, digits, "-" and "_". */
  id: string;
  tool: DrawingTool;
  points: DrawingPoint[];
  /** The pane it's drawn on: null for the price pane, else its indicator's id. */
  pane: string | null;
  style: DrawingStyle;
  visibility: DrawingVisibility;
  /** Can't be moved, edited or deleted with the Delete key until unlocked. */
  locked: boolean;
  hidden: boolean;
  /**
   * Its place in its pane's paint order, which the pane's indicators and the candles share: the
   * higher over the lower, the candles at 0 (paintOrder.ts; docs/SPEC.md §4.46). A symbol's list
   * is kept in this order. Protocol 33: before it a drawing was over every indicator and the
   * candles, or under them all (`below`, protocol 15); those of an older file are put where
   * TradingView's are (`OLDER`).
   */
  z: number;
  /**
   * Its own name, given in the Object tree ("Rename") or its settings' title; empty for its
   * tool's name (TradingView's blog, Name your drawings; docs/SPEC.md §5.27, D3c). Protocol 17.
   */
  name: string;
  /**
   * The groups it's in, the outermost first (TradingView's groups of drawings, nested since
   * October 2026: its Help Center, How to create nested groups of drawings?; docs/SPEC.md §5.27,
   * D3c2). A group is the drawings that name it and has no record of its own, so an empty group
   * can't exist, as TradingView's rule says ("Empty groups are automatically removed"). Protocol
   * 18; none for a new drawing and an older file's.
   */
  groups: DrawingGroup[];
  /**
   * When it last changed, in epoch ms: "Manage layout drawings" shows it under its name and
   * sorts by it ("Date modified", TradingView's blog, Smarter drawing management, May 2025; its
   * Help Center's images, November 2026). The gateway sets it as it saves a drawing that's new
   * or changed (`stampDrawings`); null until then, and for a drawing from an older file until it
   * changes (docs/SPEC.md §5.27, D3c3). Protocol 19.
   */
  modified: number | null;
  /**
   * A polyline closed into a shape, its last point joined to its first ("once the last point is
   * connected with the first point of the figure, the shape will be completed": TradingView's
   * Help Center, Polyline; docs/SPEC.md §5.27, D4b). Protocol 21; false for every other drawing.
   */
  closed: boolean;
  /**
   * Anchored: where it stays on its pane as the chart scrolls and zooms, as shares of the pane's
   * width and height from its top left, 0 to 1 ("The drawing points are measured as percentage
   * from the top-left corner of the chart": the Charting Library docs, createAnchoredShape); its
   * points kept as they were, unused while it is. Null when it isn't; only tools that can be
   * (`anchor`: the Text's, D5a; the Pin's, D5b). Protocol 23.
   */
  anchored: DrawingPlace | null;
  /** A Table's grid (D5c; see `DrawingTable`); null for every other tool. Protocol 26. */
  table: DrawingTable | null;
  /**
   * A Signpost's height (D5c): its label's far edge that share, in %, of the room between its bar
   * and its pane's edge, above the bar when 0 or more, below it when less: -100 to 100
   * (TradingView's Help Center, Signpost drawing tool, Coordinates: "a vertical position % and
   * bar"; how it's counted is the third-party capture's of TradingView's, provisional §11). Null
   * for every other tool. Protocol 26.
   */
  position: number | null;
  /** An emoji's or an icon's look (D5d1; see `DrawingGlyph`); null for every other tool. Protocol 28. */
  glyph: DrawingGlyph | null;
  /** An image's picture and box (D5d2, protocol 29; see `DrawingImage`); null for other tools. */
  image: DrawingImage | null;
  /**
   * A Bars pattern's bars (D9b, protocol 41), as they were on the chart when it was placed, first
   * to last, 2 to MAX_PATTERN_BARS; null for every other tool.
   */
  bars: PatternBar[] | null;
  /** What a Ghost feed's candles are made from (`ghostCandle`; D9b, protocol 41); null for others. */
  seed: number | null;
}

/**
 * An image's picture and its box (D5d2; protocol 29): the picture's file as the gateway keeps it
 * in `data/images/` (`isImageFile`), named by its contents so each picture is kept once; the
 * picture's own size in pixels, whose shape its box keeps as a corner is dragged; and its box on
 * the screen in CSS px, round its one point, whatever the chart's zoom (the Charting Library docs,
 * linetoolimage: cssWidth and cssHeight; TradingView's pictures pasted on its chart keep their
 * size as it zooms: the third-party report of March 2026, provisional §11).
 */
export interface DrawingImage {
  /** `<its SHA-256 in hex>.<png, jpg or webp>`. */
  file: string;
  /** The picture's own width and height in pixels, 1 to MAX_IMAGE_PIXELS each. */
  fileWidth: number;
  fileHeight: number;
  /** Its box's width and height in CSS px, MIN_IMAGE_SIDE to MAX_IMAGE_SIDE each. */
  width: number;
  height: number;
}

/**
 * A picture's own size at most, each way, in pixels: "the maximum resolution is 2000x2000
 * pixels" (TradingView's Help Center, How to insert images on the chart, September 2025).
 */
export const MAX_IMAGE_PIXELS = 2000;
/**
 * A picture's file at most this many bytes: "Max size 2MB" (TradingView's Image dialog, its
 * image of September 2025), read as 2 MiB (provisional §11).
 */
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
/** An image's box, each side, at least and at most this many CSS px (ours: provisional §11). */
export const MIN_IMAGE_SIDE = 1;
export const MAX_IMAGE_SIDE = 10_000;

/** A picture's kinds, by the file name's ending: JPG, PNG or WEBP (TradingView's Image dialog). */
export const IMAGE_TYPES = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
} as const;
export type ImageExtension = keyof typeof IMAGE_TYPES;

const IMAGE_FILE = /^[0-9a-f]{64}\.(png|jpg|webp)$/;

/** A picture's file name as the gateway keeps it: its SHA-256 in hex, then its kind. */
export function isImageFile(value: unknown): value is string {
  return typeof value === 'string' && IMAGE_FILE.test(value);
}

/** A picture's content type, from its file name's ending. */
export function imageContentType(file: string): (typeof IMAGE_TYPES)[ImageExtension] {
  return IMAGE_TYPES[file.slice(file.lastIndexOf('.') + 1) as ImageExtension] ?? 'image/png';
}

/**
 * An emoji's or an icon's look (D5d1; protocol 28), as the Charting Library's Emoji and Icon
 * tools keep it: the emoji, or the icon's code (its color the style's `color`), drawn in a box
 * `size` CSS px across round its point, whatever the chart's zoom, and turned so that `angle`
 * (radians on the screen: 0 rightwards, π/2 upwards) points from its centre to its top, where its
 * one handle is. Each tool keeps the other's field at its default, unused.
 */
export interface DrawingGlyph {
  /** One of the Emojis tab's (`isEmoji`). */
  emoji: string;
  /** One of the Icons tab's codes (`isIcon`). */
  icon: number;
  /** MIN_GLYPH_SIZE to MAX_GLYPH_SIZE. */
  size: number;
  /** In (−π, π] (`glyphAngle`). */
  angle: number;
}

/** A new emoji's or icon's look: 😀 or a smile, 40 px, upright (both tools' defaults). */
export function newGlyph(): DrawingGlyph {
  return { emoji: DEFAULT_EMOJI, icon: DEFAULT_ICON, size: GLYPH_SIZE, angle: GLYPH_ANGLE };
}

/**
 * A Table's grid (D5c; protocol 26): its cells' text, row by row, each row as long as the
 * others; each column's width and each row's height, CSS px, as they're dragged ("You can set
 * the size by dragging one of the corner points ... To change the height of a row or the width of
 * a column, hover over the border you want to change ... drag it to the desired size":
 * TradingView's Help Center, Table drawing tool). A row is at least as tall as its text needs, a
 * height of 0 just that tall (the third-party capture of TradingView's own: CellDefaultHeight 0,
 * auto). Its sizes are the screen's, whatever the chart's zoom (TradingView's images: its
 * columns 120 px at each zoom).
 */
export interface DrawingTable {
  cells: string[][];
  widths: number[];
  heights: number[];
}

/** A new Table's columns, CSS px (TradingView's images of September 2025: 300 device px at 2.5). */
export const TABLE_COLUMN_WIDTH = 120;
/** A new Table's rows and columns: three by three (TradingView's image of September 2025). */
export const TABLE_SIZE = 3;
/** A Table's rows, and its columns, at most this many (ours: TradingView doesn't say; §11). */
export const MAX_TABLE_ROWS = 100;
export const MAX_TABLE_COLUMNS = 100;
/** A column's width or a row's height, at most this many CSS px (ours, as MAX_WRAP_WIDTH). */
export const MAX_TABLE_SIZE = 10_000;
/** A new Signpost's position (the third-party capture of TradingView's factory: 50). */
export const SIGNPOST_POSITION = 50;

/** A Table of empty cells, its columns 120 px, its rows as tall as their text. */
export function newTable(rows = TABLE_SIZE, columns = TABLE_SIZE): DrawingTable {
  return {
    cells: Array.from({ length: rows }, () => Array.from({ length: columns }, () => '')),
    widths: Array.from({ length: columns }, () => TABLE_COLUMN_WIDTH),
    heights: Array.from({ length: rows }, () => 0),
  };
}

/** A place on a pane, as shares of its width and height from its top left (0 to 1). */
export interface DrawingPlace {
  x: number;
  y: number;
}

/** A group of drawings, as each drawing in it names it: the same id and name on each. */
export interface DrawingGroup {
  /** Made by the app, as a drawing's id. */
  id: string;
  /** "Group 1" when made; renamed as a drawing is (empty only in a file written by hand). */
  name: string;
}

/** Groups nest without a limit on TradingView (its Help Center); this only guards the file. */
export const MAX_GROUP_DEPTH = 32;

/**
 * A new drawing with its tool's defaults, behind the candles whatever its tool (§4.46): its own
 * place is given as it joins the symbol's others (`placeNewDrawings`).
 */
export function newDrawing(
  id: string,
  tool: DrawingTool,
  points: DrawingPoint[],
  pane: string | null = null,
): Drawing {
  const style = defaultDrawingStyle(tool);
  style.text.value = newDrawingText(tool);
  return {
    id,
    tool,
    points: points.map((point) => ({ ...point })),
    pane,
    style,
    visibility: defaultVisibility(),
    locked: false,
    hidden: false,
    z: OLDER.drawing(0, pane),
    name: '',
    groups: [],
    modified: null,
    closed: false,
    anchored: null,
    table: tool === 'table' ? newTable() : null,
    position: tool === 'signpost' ? SIGNPOST_POSITION : null,
    glyph: isIconTool(tool) ? newGlyph() : null,
    image: null,
    bars: null,
    seed: tool === 'ghost-feed' ? ghostSeed(id) : null,
  };
}

/**
 * A new image (D5d2): its picture's box round `centre`, in the Image's defaults otherwise. It
 * goes behind the candles as every drawing does (TradingView's blog, Adding images to the chart,
 * June 2022: its image of one behind them).
 */
export function newImageDrawing(
  id: string,
  centre: DrawingPoint,
  image: DrawingImage,
  pane: string | null = null,
): Drawing {
  return { ...newDrawing(id, 'image', [centre], pane), image: { ...image } };
}

/**
 * A new Bars pattern (D9b) of these bars, its first point where it was clicked and its second as
 * its last bar has it (`placedPattern`).
 */
export function newPatternDrawing(
  id: string,
  bars: readonly PatternBar[],
  points: readonly [DrawingPoint, DrawingPoint],
  pane: string | null = null,
): Drawing {
  const drawing = newDrawing(id, 'bars-pattern', [...points], pane);
  drawing.points = placedPattern(bars, drawing.style.pattern, points);
  return { ...drawing, bars: [...bars] };
}

let idCount = 0;

/**
 * A new drawing's id: the time and a count keep it apart from every other made in this page, a
 * random part from those made in another tab at the same moment. Letters and digits only.
 */
export function newDrawingId(): string {
  const random = Math.floor(Math.random() * 36 ** 4)
    .toString(36)
    .padStart(4, '0');
  return `d${Date.now().toString(36)}${(idCount++).toString(36)}${random}`;
}

/** No limit to speak of: TradingView's Basic plan caps at 30 (third-party reports, 2026); this only guards the file. */
export const MAX_DRAWINGS_PER_SYMBOL = 5_000;
export const MAX_DRAWING_TEXT = 5_000;
/** A drawing's name, at most this long (ours: TradingView doesn't say; provisional, §11). */
export const MAX_DRAWING_NAME = 64;

/** A name as kept: each run of spaces one space, trimmed, at most MAX_DRAWING_NAME long. */
export function drawingName(value: string): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, MAX_DRAWING_NAME).trim();
}

/** What the Object tree and the settings' title call a drawing: its name, else its tool's. */
export function displayName(drawing: Pick<Drawing, 'name' | 'tool'>): string {
  return drawing.name || TOOL_NAMES[drawing.tool];
}
export const MAX_DRAWING_SYMBOLS = 10_000;

/** Drawings belong to a symbol as the chart names it, case aside ("BINANCE:XRPUSDT"). */
export function drawingsKey(symbol: string): string {
  return symbol.trim().toUpperCase();
}

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const COLOR = /^#[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const bool = (value: unknown, fallback: boolean): boolean =>
  typeof value === 'boolean' ? value : fallback;

const color = (value: unknown, fallback: string): string =>
  typeof value === 'string' && COLOR.test(value) ? value.toUpperCase() : fallback;

const oneOf = <T extends string>(options: readonly T[], value: unknown, fallback: T): T =>
  typeof value === 'string' && (options as readonly string[]).includes(value)
    ? (value as T)
    : fallback;

const number = (value: unknown, min: number, max: number, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;

const lineWidth = (value: unknown, fallback: number): number =>
  (LINE_WIDTHS as readonly number[]).includes(value as number) ? (value as number) : fallback;

function parseLine(value: unknown, base: DrawingLine): DrawingLine {
  if (!isRecord(value)) return { ...base };
  return {
    visible: bool(value.visible, base.visible),
    color: color(value.color, base.color),
    width: lineWidth(value.width, base.width),
    lineStyle: oneOf(LINE_STYLES, value.lineStyle, base.lineStyle),
  };
}

/**
 * A tool's levels: always its own count of them, each read over its default, its value too unless
 * they're set ones (`fixed`: the Gann squares' and fan's; D7e).
 */
function parseLevels(value: unknown, base: readonly DrawingLevel[], fixed = false): DrawingLevel[] {
  const stored = Array.isArray(value) ? value : [];
  return base.map((level, i) => {
    const item: unknown = stored[i];
    if (!isRecord(item)) return { ...level };
    return {
      coeff: fixed
        ? level.coeff
        : number(item.coeff, -MAX_LEVEL_COEFF, MAX_LEVEL_COEFF, level.coeff),
      visible: bool(item.visible, level.visible),
      color: color(item.color, level.color),
      width: lineWidth(item.width, level.width),
      lineStyle: oneOf(LINE_STYLES, item.lineStyle, level.lineStyle),
      // Protocol 31: an older file's levels have none.
      text: typeof item.text === 'string' ? levelText(item.text) : level.text,
    };
  });
}

/** A speed resistance fan's label sides as stored (protocol 32: an older file's are all on). */
function parseSides(value: unknown, base: LabelSides): LabelSides {
  if (!isRecord(value)) return { ...base };
  return {
    left: bool(value.left, base.left),
    right: bool(value.right, base.right),
    top: bool(value.top, base.top),
    bottom: bool(value.bottom, base.bottom),
  };
}

/** A Fib tool's settings as stored (protocol 31: an older file's take the defaults). */
function parseFib(value: unknown, base: FibSettings): FibSettings {
  if (!isRecord(value)) return { ...base };
  return {
    reverse: bool(value.reverse, base.reverse),
    showPrices: bool(value.showPrices, base.showPrices),
    showLevels: bool(value.showLevels, base.showLevels),
    percents: bool(value.percents, base.percents),
    labelH: oneOf(H_ALIGNS, value.labelH, base.labelH),
    labelV: oneOf(V_ALIGNS, value.labelV, base.labelV),
    showText: bool(value.showText, base.showText),
    textH: oneOf(H_ALIGNS, value.textH, base.textH),
    textV: oneOf(V_ALIGNS, value.textV, base.textV),
    size: Math.round(number(value.size, 6, 100, base.size)),
    logScale: bool(value.logScale, base.logScale),
    // Protocol 34: an older file's are off.
    fullCircles: bool(value.fullCircles, base.fullCircles),
    counterclockwise: bool(value.counterclockwise, base.counterclockwise),
  };
}

/** A Gann square's fans or arcs as stored: always its own count of them (D7e). */
function parseGannLines(value: unknown, base: readonly GannLine[]): GannLine[] {
  const stored = Array.isArray(value) ? value : [];
  return base.map((line, i) => {
    const item: unknown = stored[i];
    if (!isRecord(item)) return { ...line };
    return {
      visible: bool(item.visible, line.visible),
      color: color(item.color, line.color),
      width: lineWidth(item.width, line.width),
    };
  });
}

/** A Gann tool's settings as stored (protocol 35: an older file's take the defaults). */
function parseGann(value: unknown, base: GannSettings): GannSettings {
  const stored = isRecord(value) ? value : {};
  const metrics = isRecord(stored.metrics) ? stored.metrics : {};
  return {
    timeFill: parseSwitch(stored.timeFill, base.timeFill),
    angles: parseSwitch(stored.angles, base.angles),
    fans: parseGannLines(stored.fans, base.fans),
    arcs: parseGannLines(stored.arcs, base.arcs),
    metrics: {
      on: bool(metrics.on, base.metrics.on),
      size: Math.round(number(metrics.size, 6, 100, base.metrics.size)),
      bold: bool(metrics.bold, base.metrics.bold),
      italic: bool(metrics.italic, base.metrics.italic),
    },
  };
}

function parseRegression(value: unknown, base: RegressionSettings): RegressionSettings {
  const stored = isRecord(value) ? value : {};
  return {
    upperDeviation: number(
      stored.upperDeviation,
      -MAX_DEVIATION,
      MAX_DEVIATION,
      base.upperDeviation,
    ),
    lowerDeviation: number(
      stored.lowerDeviation,
      -MAX_DEVIATION,
      MAX_DEVIATION,
      base.lowerDeviation,
    ),
    useUpperDeviation: bool(stored.useUpperDeviation, base.useUpperDeviation),
    useLowerDeviation: bool(stored.useLowerDeviation, base.useLowerDeviation),
    source: oneOf(PRICE_SOURCES, stored.source, base.source),
    up: parseLine(stored.up, base.up),
    down: parseLine(stored.down, base.down),
    showPearsons: bool(stored.showPearsons, base.showPearsons),
  };
}

/**
 * A style as stored, each field checked and filled from the tool's defaults where it's missing
 * or wrong, so an older file reads in a newer app (a D1 drawing takes D2's fields' defaults).
 */
export function parseDrawingStyle(value: unknown, tool: DrawingTool): DrawingStyle {
  const base = defaultDrawingStyle(tool);
  if (!isRecord(value)) return base;
  const stats = isRecord(value.stats) ? value.stats : {};
  const text = isRecord(value.text) ? value.text : {};
  const fill = isRecord(value.fill) ? value.fill : {};
  return {
    color: color(value.color, base.color),
    width: lineWidth(value.width, base.width),
    lineStyle: TOOL_OPTIONS[tool].styledLine
      ? oneOf(LINE_STYLES, value.lineStyle, base.lineStyle)
      : base.lineStyle,
    lineVisible: bool(value.lineVisible, base.lineVisible),
    extendLeft: bool(value.extendLeft, base.extendLeft),
    extendRight: bool(value.extendRight, base.extendRight),
    // Protocol 30: an older file's are off, as they were.
    extendTop: bool(value.extendTop, base.extendTop),
    extendBottom: bool(value.extendBottom, base.extendBottom),
    extendLines: bool(value.extendLines, base.extendLines),
    extendPanes: bool(value.extendPanes, base.extendPanes),
    leftEnd: oneOf(LINE_ENDS, value.leftEnd, base.leftEnd),
    rightEnd: oneOf(LINE_ENDS, value.rightEnd, base.rightEnd),
    showMiddlePoint: bool(value.showMiddlePoint, base.showMiddlePoint),
    showPriceLabels: bool(value.showPriceLabels, base.showPriceLabels),
    showPrice: bool(value.showPrice, base.showPrice),
    showTime: bool(value.showTime, base.showTime),
    stats: {
      priceRange: bool(stats.priceRange, base.stats.priceRange),
      percentChange: bool(stats.percentChange, base.stats.percentChange),
      pips: bool(stats.pips, base.stats.pips),
      barsRange: bool(stats.barsRange, base.stats.barsRange),
      dateTimeRange: bool(stats.dateTimeRange, base.stats.dateTimeRange),
      distance: bool(stats.distance, base.stats.distance),
      angle: bool(stats.angle, base.stats.angle),
      volume: bool(stats.volume, base.stats.volume),
    },
    alwaysShowStats: bool(value.alwaysShowStats, base.alwaysShowStats),
    statsPosition: oneOf(H_ALIGNS, value.statsPosition, base.statsPosition),
    text: {
      value:
        typeof text.value === 'string' ? text.value.slice(0, MAX_DRAWING_TEXT) : base.text.value,
      color: color(text.color, base.text.color),
      size: Math.round(number(text.size, 6, 100, base.text.size)),
      bold: bool(text.bold, base.text.bold),
      italic: bool(text.italic, base.text.italic),
      alignH: oneOf(H_ALIGNS, text.alignH, base.text.alignH),
      alignV: oneOf(V_ALIGNS, text.alignV, base.text.alignV),
      background: parseSwitch(text.background, base.text.background),
      border: parseSwitch(text.border, base.text.border),
      wrap: bool(text.wrap, base.text.wrap),
      wrapWidth: Math.round(
        number(text.wrapWidth, MIN_WRAP_WIDTH, MAX_WRAP_WIDTH, base.text.wrapWidth),
      ),
      orientation: oneOf(TEXT_ORIENTATIONS, text.orientation, base.text.orientation),
    },
    levels: parseLevels(value.levels, base.levels, TOOL_OPTIONS[tool].fixedLevels),
    timeLevels: parseLevels(value.timeLevels, base.timeLevels),
    labelSides: parseSides(value.labelSides, base.labelSides),
    grid: parseLine(value.grid, base.grid),
    fill: parseSwitch(fill, base.fill),
    regression: parseRegression(value.regression, base.regression),
    middleLine: parseLine(value.middleLine, base.middleLine),
    border: parseLine(value.border, base.border),
    label: parseLabel(value.label, base.label),
    pin: parsePin(value.pin, base.pin),
    // Protocol 29: an older file's is 0, the picture as it is.
    transparency: Math.round(number(value.transparency, 0, 100, base.transparency)),
    fib: parseFib(value.fib, base.fib),
    gann: parseGann(value.gann, base.gann),
    // Protocol 38: an older file has no Elliott waves.
    degree: oneOf(ELLIOTT_DEGREES, value.degree, base.degree),
    position: parsePosition(value.position, base.position),
    // Protocol 41: an older file's take the defaults.
    forecast: parseForecast(value.forecast, base.forecast),
    pattern: parsePattern(value.pattern, base.pattern),
    ghost: parseGhost(value.ghost, base.ghost),
    sector: parseSector(value.sector, base.sector),
    // Protocol 42: null but for a volume tool.
    vwap: base.vwap && parseVwap(value.vwap, base.vwap),
    profile: base.profile && parseProfile(value.profile, base.profile),
  };
}

function parseForecast(value: unknown, base: ForecastSettings): ForecastSettings {
  const stored = isRecord(value) ? value : {};
  return Object.fromEntries(
    FORECAST_COLORS.map((name) => [name, color(stored[name], base[name])]),
  ) as ForecastSettings;
}

function parsePattern(value: unknown, base: PatternSettings): PatternSettings {
  const stored = isRecord(value) ? value : {};
  return {
    mode: oneOf(PATTERN_MODES, stored.mode, base.mode),
    mirrored: bool(stored.mirrored, base.mirrored),
    flipped: bool(stored.flipped, base.flipped),
  };
}

function parseGhost(value: unknown, base: GhostSettings): GhostSettings {
  const stored = isRecord(value) ? value : {};
  return {
    averageHL: Math.round(
      number(stored.averageHL, MIN_GHOST_AVERAGE, MAX_GHOST_AVERAGE, base.averageHL),
    ),
    variance: Math.round(number(stored.variance, 0, MAX_GHOST_VARIANCE, base.variance)),
    up: color(stored.up, base.up),
    down: color(stored.down, base.down),
    borders: bool(stored.borders, base.borders),
    borderUp: color(stored.borderUp, base.borderUp),
    borderDown: color(stored.borderDown, base.borderDown),
    wick: bool(stored.wick, base.wick),
    wickColor: color(stored.wickColor, base.wickColor),
  };
}

function parseSector(value: unknown, base: SectorColors): SectorColors {
  const stored = isRecord(value) ? value : {};
  return { from: color(stored.from, base.from), to: color(stored.to, base.to) };
}

function parseVwap(value: unknown, base: VwapSettings): VwapSettings {
  const stored = isRecord(value) ? value : {};
  const bands = Array.isArray(stored.bands) ? stored.bands : [];
  return {
    source: oneOf(PRICE_SOURCES, stored.source, base.source),
    mode: oneOf(VWAP_BAND_MODES, stored.mode, base.mode),
    bands: base.bands.map((item, i) => {
      const band: unknown = bands[i];
      if (!isRecord(band)) return { ...item, lower: { ...item.lower }, upper: { ...item.upper } };
      return {
        on: bool(band.on, item.on),
        multiplier: number(band.multiplier, 0, MAX_VWAP_MULTIPLIER, item.multiplier),
        lower: parseLine(band.lower, item.lower),
        upper: parseLine(band.upper, item.upper),
      };
    }),
    background: parseSwitch(stored.background, base.background),
    priceLabel: bool(stored.priceLabel, base.priceLabel),
  };
}

function parseProfile(value: unknown, base: ProfileSettings): ProfileSettings {
  const stored = isRecord(value) ? value : {};
  return {
    layout: oneOf(ROWS_LAYOUTS, stored.layout, base.layout),
    rowSize: Math.round(number(stored.rowSize, MIN_ROW_SIZE, MAX_ROW_SIZE, base.rowSize)),
    volume: oneOf(PROFILE_VOLUMES, stored.volume, base.volume),
    valueArea: number(stored.valueArea, 0, 100, base.valueArea),
    extendRight: bool(stored.extendRight, base.extendRight),
    histogram: bool(stored.histogram, base.histogram),
    values: bool(stored.values, base.values),
    valuesColor: color(stored.valuesColor, base.valuesColor),
    width: number(stored.width, 0, 100, base.width),
    placement: oneOf(PROFILE_PLACEMENTS, stored.placement, base.placement),
    up: color(stored.up, base.up),
    down: color(stored.down, base.down),
    areaUp: color(stored.areaUp, base.areaUp),
    areaDown: color(stored.areaDown, base.areaDown),
    vah: parseLine(stored.vah, base.vah),
    val: parseLine(stored.val, base.val),
    poc: parseLine(stored.poc, base.poc),
    developingPoc: parseLine(stored.developingPoc, base.developingPoc),
    developingArea: parseLine(stored.developingArea, base.developingArea),
    box: color(stored.box, base.box),
    priceLabels: bool(stored.priceLabels, base.priceLabels),
  };
}

/** A position's settings as stored (protocol 40: an older file's take the defaults). */
export function parsePosition(
  value: unknown,
  base: PositionSettings = DEFAULT_POSITION,
): PositionSettings {
  if (!isRecord(value)) return { ...base, stats: { ...base.stats } };
  const stats = isRecord(value.stats) ? value.stats : {};
  const size = (kept: unknown, fallback: number) =>
    number(kept, MIN_POSITION_NUMBER, MAX_POSITION_NUMBER, fallback);
  const { currency, qtyPrecision } = value;
  return {
    accountSize: size(value.accountSize, base.accountSize),
    currency:
      typeof currency === 'string' && ACCOUNT_CURRENCIES.includes(currency) ? currency : null,
    lotSize: size(value.lotSize, base.lotSize),
    risk: number(value.risk, 0, MAX_POSITION_NUMBER, base.risk),
    riskMode: oneOf(RISK_MODES, value.riskMode, base.riskMode),
    leverage: size(value.leverage, base.leverage),
    qtyPrecision:
      typeof qtyPrecision === 'number' && Number.isFinite(qtyPrecision)
        ? Math.round(number(qtyPrecision, 0, MAX_QTY_PRECISION, 0))
        : null,
    profitColor: color(value.profitColor, base.profitColor),
    stopColor: color(value.stopColor, base.stopColor),
    compact: bool(value.compact, base.compact),
    stats: Object.fromEntries(
      POSITION_STATS.map((stat) => [stat, bool(stats[stat], base.stats[stat])]),
    ) as PositionSettings['stats'],
  };
}

/** A Signpost's Emoji pin as stored (protocol 28: an older file's takes the defaults). */
function parsePin(value: unknown, base: DrawingPin): DrawingPin {
  if (!isRecord(value)) return { ...base };
  return {
    on: bool(value.on, base.on),
    emoji: isEmoji(value.emoji) ? value.emoji : base.emoji,
    plate: color(value.plate, base.plate),
  };
}

/** A Price note's label as stored (protocol 25: an older file's takes the defaults). */
function parseLabel(value: unknown, base: DrawingLabel): DrawingLabel {
  if (!isRecord(value)) return { ...base };
  return {
    color: color(value.color, base.color),
    size: Math.round(number(value.size, 6, 100, base.size)),
    bold: bool(value.bold, base.bold),
    italic: bool(value.italic, base.italic),
    background: color(value.background, base.background),
    border: color(value.border, base.border),
    filled: bool(value.filled, base.filled),
  };
}

/** A part that's shown or not in a color (a background, a border), as stored. */
function parseSwitch(value: unknown, base: DrawingFill): DrawingFill {
  if (!isRecord(value)) return { ...base };
  return { on: bool(value.on, base.on), color: color(value.color, base.color) };
}

/** An anchored drawing's place, as stored: only a tool that can be, each share kept in 0 to 1. */
function parseAnchored(value: unknown, tool: DrawingTool): DrawingPlace | null {
  if (!TOOL_OPTIONS[tool].anchor || !isRecord(value)) return null;
  const { x, y } = value;
  if (typeof x !== 'number' || !Number.isFinite(x)) return null;
  if (typeof y !== 'number' || !Number.isFinite(y)) return null;
  return { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) };
}

function parseVisibility(value: unknown): DrawingVisibility {
  const rows = defaultVisibility();
  if (!isRecord(value)) return rows;
  for (const unit of VISIBILITY_UNITS) {
    const row = value[unit];
    if (!isRecord(row)) continue;
    const limits = VISIBILITY_LIMITS[unit];
    const [min, max] = limits ?? [1, 1];
    const from = Math.round(number(row.from, min, max, rows[unit].from));
    const to = Math.round(number(row.to, min, max, rows[unit].to));
    rows[unit] = { on: bool(row.on, true), from: Math.min(from, to), to: Math.max(from, to) };
  }
  return rows;
}

/** A drawing as stored or sent, or null when it isn't one. */
export function parseDrawing(value: unknown): Drawing | null {
  if (!isRecord(value)) return null;
  const { id, tool, points, pane } = value;
  if (typeof id !== 'string' || !ID.test(id) || !isDrawingTool(tool)) return null;
  if (!Array.isArray(points) || !pointsFit(tool, points.length)) return null;
  const anchors: DrawingPoint[] = [];
  for (const point of points) {
    if (!isRecord(point)) return null;
    const { time, price } = point;
    if (typeof time !== 'number' || !Number.isFinite(time)) return null;
    if (typeof price !== 'number' || !Number.isFinite(price)) return null;
    anchors.push({ time, price });
  }
  if (pane !== null && (typeof pane !== 'string' || pane.length === 0 || pane.length > 64)) {
    return null;
  }
  // An image is its picture: without one it's no drawing.
  const image = tool === 'image' ? parseImage(value.image) : null;
  if (tool === 'image' && !image) return null;
  // Nor a Bars pattern without its bars.
  const bars = tool === 'bars-pattern' ? parseBars(value.bars) : null;
  if (tool === 'bars-pattern' && !bars) return null;
  return {
    id,
    tool,
    // A position's entry as it is, its other points where they go beside it.
    points: settledPoints(tool, anchors, isPositionTool(tool) ? 1 : 0),
    pane,
    style: parseDrawingStyle(value.style, tool),
    visibility: parseVisibility(value.visibility),
    locked: bool(value.locked, false),
    hidden: bool(value.hidden, false),
    z: isPlace(value.z) ? value.z : OLDER.drawing(0, pane),
    name: typeof value.name === 'string' ? drawingName(value.name) : '',
    groups: parseGroups(value.groups),
    modified: parseModified(value.modified),
    // Three corners at least make a closed shape.
    closed: tool === 'polyline' && anchors.length >= 3 && bool(value.closed, false),
    anchored: parseAnchored(value.anchored, tool),
    table: tool === 'table' ? parseTable(value.table) : null,
    position: tool === 'signpost' ? number(value.position, -100, 100, SIGNPOST_POSITION) : null,
    glyph: isIconTool(tool) ? parseGlyph(value.glyph) : null,
    image,
    bars,
    seed: tool === 'ghost-feed' ? parseSeed(value.seed, id) : null,
  };
}

/** A Bars pattern's bars as stored, or null when they aren't: four prices each. */
export function parseBars(value: unknown): PatternBar[] | null {
  if (!Array.isArray(value) || value.length < 2 || value.length > MAX_PATTERN_BARS) return null;
  const bars: PatternBar[] = [];
  for (const item of value) {
    if (!Array.isArray(item) || item.length !== 4) return null;
    if (!item.every((price) => typeof price === 'number' && Number.isFinite(price))) return null;
    bars.push([item[0], item[1], item[2], item[3]]);
  }
  return bars;
}

/** A Ghost feed's seed as stored, 32 bits; a wrong one is made anew from its id. */
function parseSeed(value: unknown, id: string): number {
  return typeof value === 'number' && value >>> 0 === value ? value : ghostSeed(id);
}

/**
 * An image's picture and box as stored, or null when it isn't one: its file named as the gateway
 * names them, its own size whole pixels within MAX_IMAGE_PIXELS, its box within MIN_IMAGE_SIDE
 * and MAX_IMAGE_SIDE (a side outside them is brought to the nearer).
 */
export function parseImage(value: unknown): DrawingImage | null {
  if (!isRecord(value) || !isImageFile(value.file)) return null;
  const pixels = (side: unknown): side is number =>
    typeof side === 'number' && Number.isInteger(side) && side >= 1 && side <= MAX_IMAGE_PIXELS;
  const { fileWidth, fileHeight, width, height } = value;
  if (!pixels(fileWidth) || !pixels(fileHeight)) return null;
  if (typeof width !== 'number' || !Number.isFinite(width)) return null;
  if (typeof height !== 'number' || !Number.isFinite(height)) return null;
  return {
    file: value.file,
    fileWidth,
    fileHeight,
    width: Math.min(MAX_IMAGE_SIDE, Math.max(MIN_IMAGE_SIDE, width)),
    height: Math.min(MAX_IMAGE_SIDE, Math.max(MIN_IMAGE_SIDE, height)),
  };
}

/** An emoji's or an icon's look as stored, each part that's missing or wrong its default. */
function parseGlyph(value: unknown): DrawingGlyph {
  const base = newGlyph();
  if (!isRecord(value)) return base;
  const { angle } = value;
  return {
    emoji: isEmoji(value.emoji) ? value.emoji : base.emoji,
    icon: isIcon(value.icon) ? value.icon : base.icon,
    size: number(value.size, MIN_GLYPH_SIZE, MAX_GLYPH_SIZE, base.size),
    angle: typeof angle === 'number' && Number.isFinite(angle) ? glyphAngle(angle) : base.angle,
  };
}

/**
 * A Table's grid as stored: each row as long as its longest, filled with empty cells, at most
 * MAX_TABLE_ROWS rows and MAX_TABLE_COLUMNS columns, each cell's text at most MAX_DRAWING_TEXT
 * long, a size that's missing or wrong its default; a new table's when there's no grid.
 */
function parseTable(value: unknown): DrawingTable {
  if (!isRecord(value) || !Array.isArray(value.cells)) return newTable();
  const rows: unknown[][] = value.cells
    .slice(0, MAX_TABLE_ROWS)
    .map((row: unknown) => (Array.isArray(row) ? row.slice(0, MAX_TABLE_COLUMNS) : []));
  const columns = rows.reduce((most, row) => Math.max(most, row.length), 0);
  if (rows.length === 0 || columns === 0) return newTable();
  const cells = rows.map((row) =>
    Array.from({ length: columns }, (_, i) => {
      const cell = row[i];
      return typeof cell === 'string' ? cell.slice(0, MAX_DRAWING_TEXT) : '';
    }),
  );
  const widths: unknown[] = Array.isArray(value.widths) ? value.widths : [];
  const heights: unknown[] = Array.isArray(value.heights) ? value.heights : [];
  return {
    cells,
    widths: Array.from({ length: columns }, (_, i) =>
      number(widths[i], 1, MAX_TABLE_SIZE, TABLE_COLUMN_WIDTH),
    ),
    heights: cells.map((_, i) => number(heights[i], 0, MAX_TABLE_SIZE, 0)),
  };
}

/** The latest time a Date can hold, in ms (the year 275760). */
const MAX_TIME = 8.64e15;

/** A last-change time as stored: whole ms after 1970, else null (unknown). */
function parseModified(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const ms = Math.round(value);
  return ms > 0 && ms <= MAX_TIME ? ms : null;
}

/** The same drawing in every way but its last-change time and its place in the paint order. */
export function sameDrawing(a: Drawing, b: Drawing): boolean {
  if (a === b) return true;
  const plain = (drawing: Drawing) => JSON.stringify({ ...drawing, modified: null, z: 0 });
  return plain(a) === plain(b);
}

/**
 * A symbol's drawings as the gateway keeps them (docs/SPEC.md §5.27, D3c3): each one new, or
 * changed from how `before` holds it, last changed `now`; the others keep their own time, null
 * included (a drawing from an older file shows no date until it changes). What the page sends as
 * the time is never taken: only what changed counts. A move in the visual order changes no
 * drawing, so it isn't one (provisional §11).
 */
export function stampDrawings(
  before: readonly Drawing[],
  after: readonly Drawing[],
  now: number,
): Drawing[] {
  const stored = new Map(before.map((drawing) => [drawing.id, drawing]));
  return after.map((drawing) => {
    const old = stored.get(drawing.id);
    const modified = old && sameDrawing(old, drawing) ? old.modified : now;
    return drawing.modified === modified ? drawing : { ...drawing, modified };
  });
}

/**
 * A drawing's groups as stored: none when the list isn't one (a group without a valid id, the
 * same group twice, deeper than MAX_GROUP_DEPTH), so the drawing itself still reads.
 */
function parseGroups(value: unknown): DrawingGroup[] {
  if (!Array.isArray(value) || value.length > MAX_GROUP_DEPTH) return [];
  const groups: DrawingGroup[] = [];
  const ids = new Set<string>();
  for (const item of value) {
    if (!isRecord(item) || typeof item.id !== 'string' || !ID.test(item.id)) return [];
    if (ids.has(item.id)) return [];
    ids.add(item.id);
    groups.push({ id: item.id, name: typeof item.name === 'string' ? drawingName(item.name) : '' });
  }
  return groups;
}

/** One symbol's drawings, as the gateway serves and takes them. */
export interface SymbolDrawings {
  symbol: string;
  drawings: Drawing[];
}

export function parseSymbolDrawings(value: unknown): SymbolDrawings | null {
  if (!isRecord(value) || typeof value.symbol !== 'string') return null;
  const symbol = drawingsKey(value.symbol);
  if (symbol.length === 0 || symbol.length > 300 || !Array.isArray(value.drawings)) return null;
  if (value.drawings.length > MAX_DRAWINGS_PER_SYMBOL) return null;
  const drawings: Drawing[] = [];
  const ids = new Set<string>();
  for (const item of value.drawings) {
    const drawing = parseDrawing(item);
    if (!drawing || ids.has(drawing.id)) return null;
    ids.add(drawing.id);
    drawings.push(drawing);
  }
  return { symbol, drawings: inOrder(drawings, value.drawings) };
}

/**
 * A symbol's drawings in their paint order, bottom first, as `Drawing.z` keeps it. A list with a
 * place missing is an older app's (before protocol 33): each drawing is put where TradingView's
 * are (`OLDER`), those it had under the bars (`below`) behind the others.
 */
function inOrder(drawings: Drawing[], stored: readonly unknown[]): Drawing[] {
  if (stored.some((item) => !isRecord(item) || !isPlace(item.z))) {
    const below = stored.map((item) => isRecord(item) && item.below === true);
    return [...drawings.filter((_, i) => below[i]), ...drawings.filter((_, i) => !below[i])]
      .map((drawing, i) => ({ ...drawing, z: OLDER.drawing(i, drawing.pane) }))
      .sort((a, b) => a.z - b.z);
  }
  // The candles' own place is no drawing's: one there is just behind them.
  const atBars = (drawing: Drawing) => drawing.pane === null && drawing.z === BARS_PLACE;
  if (
    drawings.every(
      (drawing, i) => !atBars(drawing) && (i === 0 || (drawings[i - 1] as Drawing).z < drawing.z),
    )
  ) {
    return drawings;
  }
  // Written by hand: in order, two at one place set apart, each on its side of the candles.
  const sorted = drawings.slice().sort((a, b) => a.z - b.z);
  const behind = sorted.filter((drawing) => drawing.z < BARS_PLACE || atBars(drawing));
  // The candles, as null, between them.
  const items = [...behind, null, ...sorted.filter((drawing) => !behind.includes(drawing))];
  const places = settlePlaces(
    items.map((item, i) => ({
      z: item?.z ?? BARS_PLACE,
      series: !item,
      loose: item !== null && (atBars(item) || item.z === items[i - 1]?.z),
    })),
  );
  return items.flatMap((item, i) => (item ? [{ ...item, z: places[i] as number }] : []));
}

/** `data/drawings.json`: every symbol's drawings, in drawing order (the last on top). */
export interface DrawingsFile {
  version: 1;
  /**
   * Its curves bend through the points they keep, where their handles are (D4b, protocol 21). A
   * file without it is older: its curves keep Bézier control points (D4a), turned into their
   * curve's points once as it's read (`curveThroughPoints`); an older app still reads it.
   */
  curvesThrough: true;
  symbols: Record<string, Drawing[]>;
}

/** The drawings file as the gateway writes it. */
export function drawingsFileOf(symbols: Record<string, Drawing[]>): DrawingsFile {
  return { version: 1, curvesThrough: true, symbols };
}

export function parseDrawingsFile(value: unknown): DrawingsFile | null {
  if (!isRecord(value) || value.version !== 1 || !isRecord(value.symbols)) return null;
  const entries = Object.entries(value.symbols);
  if (entries.length > MAX_DRAWING_SYMBOLS) return null;
  const older = value.curvesThrough !== true;
  const symbols: Record<string, Drawing[]> = {};
  for (const [symbol, drawings] of entries) {
    const parsed = parseSymbolDrawings({ symbol, drawings });
    if (!parsed) return null;
    const kept = older ? parsed.drawings.map(curveThroughPoints) : parsed.drawings;
    if (kept.length > 0) symbols[parsed.symbol] = kept;
  }
  return drawingsFileOf(symbols);
}

/**
 * A curve or double curve from a file of before D4b, whose bend points were a Bézier curve's
 * control points, as it's kept now, bending through its points (`TOOL_POINTS`): a curve through
 * its old curve's middle, (start + 2 × control + end) / 4, the same curve; a double curve through
 * its old cubic's points a third and two thirds of the way, nearly the same. Worked out on times
 * and prices, exact where the bars are evenly spaced on a linear price scale (D4a drew on the
 * pane), close elsewhere. Every other drawing as it is.
 */
export function curveThroughPoints(drawing: Drawing): Drawing {
  const [s, e, c1, c2] = drawing.points;
  if (!s || !e || !c1) return drawing;
  const at = (weights: readonly number[], points: readonly DrawingPoint[]): DrawingPoint => ({
    time: points.reduce((sum, point, i) => sum + (weights[i] as number) * point.time, 0),
    price: points.reduce((sum, point, i) => sum + (weights[i] as number) * point.price, 0),
  });
  if (drawing.tool === 'curve') {
    return { ...drawing, points: [s, e, at([0.25, 0.5, 0.25], [s, c1, e])] };
  }
  if (drawing.tool === 'double-curve' && c2) {
    // The cubic's weights at a third and two thirds: (1-t)³, 3(1-t)²t, 3(1-t)t², t³.
    const third = at([8 / 27, 12 / 27, 6 / 27, 1 / 27], [s, c1, c2, e]);
    const twoThirds = at([1 / 27, 6 / 27, 12 / 27, 8 / 27], [s, c1, c2, e]);
    return { ...drawing, points: [s, e, third, twoThirds] };
  }
  return drawing;
}

/** A drawing as "Manage layout drawings" lists it: its tool, its own name, its last change. */
export interface LayoutDrawing {
  id: string;
  tool: DrawingTool;
  name: string;
  modified: number | null;
}

/** A symbol with drawings, and its drawings in drawing order. */
export interface LayoutSymbol {
  symbol: string;
  drawings: LayoutDrawing[];
}

/**
 * GET /api/drawings/symbols: every symbol with drawings, for "Manage layout drawings"
 * (TradingView's Help Center, How can I remove all drawings & indicators from the chart?;
 * docs/SPEC.md §5.27, D3c3). Protocol 19.
 */
export interface LayoutDrawings {
  symbols: LayoutSymbol[];
}

/** What a stored drawing shows in the list. */
export function layoutDrawingOf(drawing: Drawing): LayoutDrawing {
  return { id: drawing.id, tool: drawing.tool, name: drawing.name, modified: drawing.modified };
}

function parseLayoutDrawing(value: unknown): LayoutDrawing | null {
  if (!isRecord(value) || typeof value.id !== 'string' || !ID.test(value.id)) return null;
  if (!isDrawingTool(value.tool)) return null;
  return {
    id: value.id,
    tool: value.tool,
    name: typeof value.name === 'string' ? drawingName(value.name) : '',
    modified: parseModified(value.modified),
  };
}

export function parseLayoutDrawings(value: unknown): LayoutDrawings | null {
  if (!isRecord(value) || !Array.isArray(value.symbols)) return null;
  if (value.symbols.length > MAX_DRAWING_SYMBOLS) return null;
  const symbols: LayoutSymbol[] = [];
  const seen = new Set<string>();
  for (const item of value.symbols) {
    if (!isRecord(item) || typeof item.symbol !== 'string' || !Array.isArray(item.drawings)) {
      return null;
    }
    const symbol = drawingsKey(item.symbol);
    if (symbol.length === 0 || symbol.length > 300 || seen.has(symbol)) return null;
    if (item.drawings.length > MAX_DRAWINGS_PER_SYMBOL) return null;
    seen.add(symbol);
    const drawings: LayoutDrawing[] = [];
    for (const entry of item.drawings) {
      const drawing = parseLayoutDrawing(entry);
      if (!drawing) return null;
      drawings.push(drawing);
    }
    if (drawings.length > 0) symbols.push({ symbol, drawings });
  }
  return { symbols };
}

/**
 * POST /api/drawings/remove: a symbol's drawings removed by "Manage layout drawings", the ones
 * named, or every one when `ids` is null ("Remove all drawings for this symbol"). Protocol 19.
 */
export interface DrawingsRemoval {
  symbol: string;
  ids: string[] | null;
}

export function parseDrawingsRemoval(value: unknown): DrawingsRemoval | null {
  if (!isRecord(value) || typeof value.symbol !== 'string') return null;
  const symbol = drawingsKey(value.symbol);
  if (symbol.length === 0 || symbol.length > 300) return null;
  if (value.ids === undefined || value.ids === null) return { symbol, ids: null };
  if (!Array.isArray(value.ids) || value.ids.length > MAX_DRAWINGS_PER_SYMBOL) return null;
  if (!value.ids.every((id) => typeof id === 'string' && ID.test(id))) return null;
  return { symbol, ids: [...new Set(value.ids as string[])] };
}

/**
 * PATCH /api/drawings: what changed of a symbol's drawings since the gateway last had them, for
 * the last save as the page closes (docs/SPEC.md §4.51). A browser lets such a save carry 64 KiB,
 * which a whole list can pass. Protocol 36.
 */
export interface DrawingsChange {
  symbol: string;
  /** The new and the changed ones, whole, each with its place in the paint order (`z`). */
  drawings: Drawing[];
  /** The ids of those that went. */
  removed: string[];
}

export function parseDrawingsChange(value: unknown): DrawingsChange | null {
  if (!isRecord(value)) return null;
  const changed = parseSymbolDrawings(value);
  const gone = parseDrawingsRemoval({ symbol: value.symbol, ids: value.removed });
  // No list means every one in a removal: here it isn't a change.
  return changed && gone?.ids ? { ...changed, removed: gone.ids } : null;
}

/** A symbol's drawings with a change laid into them, in their paint order. */
export function withChange(
  drawings: readonly Drawing[],
  change: Pick<DrawingsChange, 'drawings' | 'removed'>,
): Drawing[] {
  const replaced = new Set([...change.removed, ...change.drawings.map((drawing) => drawing.id)]);
  const kept = drawings.filter((drawing) => !replaced.has(drawing.id));
  const all = [...kept, ...change.drawings];
  return inOrder(all, all);
}

/** The answer to a removal: how many drawings went. */
export interface DrawingsRemoved {
  symbol: string;
  removed: number;
}
