import type { ChartController } from '@tradingnerd/chart';
import {
  type Displacement,
  type DisplacementAxis,
  type Drawing,
  type DrawingFill,
  type DrawingLineStyle,
  type DrawingTool,
  displace,
  isFibOrGannTool,
  isGannTool,
  isGeometricTool,
  isNoteTool,
  isPositionTool,
  recolorDrawing,
  type SectorColors,
  TOOL_OPTIONS,
  withLineStyle,
  withLineWidth,
} from '@tradingnerd/core';

/**
 * The style of several drawings at once (docs/SPEC.md §5.27, D3c2): "Selected Drawings" and a
 * group's settings, and the floating toolbar for drawings of different tools, as TradingView's
 * images show them: a Line row, then Background and Text when any of the drawings has one (its
 * Help Center GIF 43000660419-2, November 2024: a path and an ellipse get the ellipse's
 * Background; the toolbar in its blog GIF of December 2021). A value they differ in shows as a
 * rainbow; a change sets each drawing that has it.
 */

/** A value of several drawings: the first's, and whether the others differ from it. */
export interface Shared<T> {
  value: T;
  mixed: boolean;
}

export function shared<T>(values: readonly T[]): Shared<T> | null {
  const [first] = values;
  if (first === undefined) return null;
  return { value: first, mixed: values.some((value) => value !== first) };
}

/**
 * A drawing has a line to style unless it's only text (a Text, a Comment, a Price label): every
 * line tool, and every geometric shape, its outline (TradingView's floating toolbar for a
 * rectangle, a circle and an ellipse, its GIFs of November 2024: the line's color and thickness;
 * the thickness in px on every shape, the arc's too, the user's word of 30 November 2026; D4b);
 * a note whose toolbar has Line color, its line, marker, border or flag (`toolbarLine`; D5b);
 * every Fib tool, its levels (D7a, D7c, D7d), and every Gann tool, all its lines (D7e); a chart
 * pattern, its border (`toolbarLine`; D8a), an Elliott wave, its lines and labels, shown or not
 * (D8b), and a cycle, its lines (D8c); a Position forecast, its curve (`toolbarLine`), a Bars
 * pattern, its bars' color, and a Sector, its border, though a toolbar on it alone has no color for
 * that (D9b); an Anchored VWAP, its own line, not its bands, but no volume profile (D9c). Which have
 * a line style too: `hasLineStyle`.
 */
export function hasLine(tool: DrawingTool): boolean {
  const options = TOOL_OPTIONS[tool];
  return (
    isGeometricTool(tool) ||
    isFibOrGannTool(tool) ||
    options.extend ||
    options.extendMenu ||
    options.extendLines ||
    options.showPrice ||
    options.showTime ||
    options.stats ||
    options.toolbarLine ||
    tool === 'bars-pattern' ||
    tool === 'sector'
  );
}

/**
 * Its line has a thickness and a style to choose: every line's but the Highlighter's, the Arrow
 * marker's and the Arrow marks', a color alone (D4b, D4c), and the notes': a Callout's border has
 * a thickness only in its settings, no toolbar of TradingView's showing one (its GIF of November
 * 2024; D5b, provisional §11), and a Fib channel's levels: TradingView's toolbar on one has the
 * pencil alone (its Help Center's image; D7a).
 */
export const hasWidth = (tool: DrawingTool) =>
  hasLine(tool) &&
  !TOOL_OPTIONS[tool].colorOnly &&
  !isNoteTool(tool) &&
  TOOL_OPTIONS[tool].toolbarWidth;

/**
 * Its line has a style to choose too (TOOL_OPTIONS' styledLine): every line's with a thickness
 * but a circle's, ellipse's, triangle's, arc's and brush's, as TradingView's (docs/SPEC.md §11
 * item 292), a chart pattern's (its dialogs' Border and its toolbars have none; D8a), an Elliott
 * wave's (neither its dialog nor its toolbar has one; D8b), a Position forecast's and a Sector's
 * (the same; D9b), and those whose toolbars have the thickness without the style: Cyclic lines (D8c),
 * an Anchored VWAP (D9c), most Fib tools (D7a, D7c, D7d: a time zone's and a speed resistance fan's
 * have both) and the Gann tools but a box (D7e).
 */
export const hasLineStyle = (tool: DrawingTool) =>
  hasWidth(tool) && TOOL_OPTIONS[tool].styledLine && TOOL_OPTIONS[tool].toolbarLineStyle;

/**
 * The colors a drawing's lines are in: a Fib tool's trend line, a Pitchfan's median or a wedge's
 * sides, where it has them, and its levels, a fan's time levels too, which TradingView's toolbar
 * shows as a rainbow under the pencil while they differ (its Help Center's images; D7a, D7c, D7d);
 * a spiral's, with no levels, and any other's main line alone. A time zone's line between its
 * points has no row of its own and isn't one of them, though Use one color reaches it too (core's
 * recolorDrawing). A Gann square's fans and arcs are, with its levels, and a Gann box's Angles,
 * shown or not, as its levels are (D7e).
 */
export function lineColors({ tool, style }: Drawing): string[] {
  const { fans, arcs, angles } = style.gann;
  const colors = isFibOrGannTool(tool)
    ? [...style.levels, ...style.timeLevels, ...fans, ...arcs].map((line) => line.color)
    : [];
  if (tool === 'gann-box') colors.push(angles.color);
  if (colors.length === 0) return [style.color];
  return TOOL_OPTIONS[tool].hideLine ? [style.color, ...colors] : colors;
}

/**
 * The lines whose thickness and style the toolbar shows and sets: a time zone's levels, each its
 * own (its toolbar says "2px" over levels 2 px thick and a line between its points 1 px thin; its
 * Help Center's video, May 2025; D7c); a Gann square's levels, fans and arcs and a Gann fan's
 * levels, which have no main line (D7e); any other's main line, a Gann box's too, whose lines all
 * have the one thickness and style.
 */
function styledLines({
  tool,
  style,
}: Drawing): readonly { width: number; lineStyle?: DrawingLineStyle }[] {
  if (isGannTool(tool) && tool !== 'gann-box') {
    return [...style.levels, ...style.gann.fans, ...style.gann.arcs];
  }
  return tool === 'fib-time-zone' ? style.levels : [style];
}

/**
 * Its background is its text box's (`style.text.background`): a note's whose toolbar has
 * Background, a Note's, a Callout's, a Comment's and a Price label's (D5b). A Text's and a Pin's
 * text box have none on their toolbars (TradingView's GIF of a Text, 2024, its image of a Pin,
 * 2026).
 */
const boxFilled = (tool: DrawingTool) =>
  TOOL_OPTIONS[tool].textBox && TOOL_OPTIONS[tool].toolbarFill;

/** A drawing with a background: the channels' color, the pitchforks' opacity, the notes' box's. */
export const hasFill = (tool: DrawingTool) => TOOL_OPTIONS[tool].fill !== 'none' || boxFilled(tool);

/**
 * A drawing's backgrounds: its text box's for the notes (see `boxFilled`), a Gann box's two, its
 * price levels' and its time levels' (D7e), else its own.
 */
export function fillsOf({ tool, style }: Drawing): DrawingFill[] {
  if (boxFilled(tool)) return [style.text.background];
  return tool === 'gann-box' ? [style.fill, style.gann.timeFill] : [style.fill];
}

/**
 * A drawing with text of its own, or whose toolbar has Text color: a Price label's price (D5b), a
 * Table's cells (D5c), a chart pattern's labels (D8a). Its text's size can be chosen.
 */
export const hasText = (tool: DrawingTool) =>
  TOOL_OPTIONS[tool].text || TOOL_OPTIONS[tool].toolbarText !== 'none';

/**
 * A drawing with text whose color can be chosen: every one with text but a Signpost, whose text
 * has no color to choose ("Text: Allows you to change the font size and apply Bold and Italic
 * formatting": TradingView's Help Center, Signpost drawing tool; D5c).
 */
export const hasTextColor = (tool: DrawingTool) => hasText(tool) && TOOL_OPTIONS[tool].textColor;

export interface SeveralStyle {
  /**
   * Their lines' color; their thickness, unless they're all highlighters (null); their style, of
   * those whose line has one (null when none has).
   */
  line: {
    color: Shared<string>;
    width: Shared<number> | null;
    lineStyle: Shared<DrawingLineStyle> | null;
  } | null;
  fill: { on: Shared<boolean>; color: Shared<string> } | null;
  text: Shared<string> | null;
}

export function severalStyle(drawings: readonly Drawing[]): SeveralStyle {
  const lined = drawings.filter((drawing) => hasLine(drawing.tool));
  const sized = lined.filter((drawing) => hasWidth(drawing.tool));
  const filled = drawings.filter((drawing) => hasFill(drawing.tool));
  const texted = drawings.filter((drawing) => hasTextColor(drawing.tool));
  const color = shared(lined.flatMap(lineColors));
  const width = shared(sized.flatMap(styledLines).map((line) => line.width));
  const lineStyle = shared(
    sized
      .filter((drawing) => hasLineStyle(drawing.tool))
      .flatMap(styledLines)
      .map((line) => line.lineStyle ?? 'solid'),
  );
  const on = shared(filled.flatMap(fillsOf).map((fill) => fill.on));
  const fillColor = shared(filled.flatMap(fillsOf).map((fill) => fill.color));
  return {
    line: color ? { color, width, lineStyle } : null,
    fill: on && fillColor ? { on, color: fillColor } : null,
    text: shared(texted.map((drawing) => drawing.style.text.color)),
  };
}

/**
 * The line's color on each drawing with a line, the whole drawing taking it as the floating
 * toolbar's does (a channel's levels and background, a pitchfork's levels: core's recolorDrawing).
 */
export function withLineColor(drawings: readonly Drawing[], color: string): Drawing[] {
  return drawings.map((drawing) =>
    hasLine(drawing.tool) ? recolorDrawing(drawing, color) : drawing,
  );
}

/** What the Line buttons change: a thickness or a style. */
export interface LineChange {
  width?: number;
  lineStyle?: DrawingLineStyle;
}

/**
 * The line's thickness on a drawing whose line has one (not a highlighter's; a Fib tool's trend
 * line and levels together: core's withLineWidth), its style on one whose line has a style (not a
 * circle's, for one; a time zone's levels: core's withLineStyle).
 */
export function lined(drawing: Drawing, { width, lineStyle }: LineChange): Drawing {
  let next = drawing;
  if (width !== undefined && hasWidth(drawing.tool)) {
    next = { ...next, style: withLineWidth(next.style, drawing.tool, width) };
  }
  if (lineStyle !== undefined && hasLineStyle(drawing.tool)) {
    next = { ...next, style: withLineStyle(next.style, drawing.tool, lineStyle) };
  }
  return next;
}

/** The line's thickness or style on each drawing whose line has it. */
export function withLine(drawings: readonly Drawing[], change: LineChange): Drawing[] {
  return drawings.map((drawing) => lined(drawing, change));
}

/**
 * The background, on or off or its color, on each drawing with one: a note's its text box's, on
 * or off only a Note's, whose dialog has the checkbox (its Label background); a Callout's, a
 * Comment's and a Price label's is always shown (their dialogs: a swatch alone; D5b). A Gann box's
 * both (D7e).
 */
export function withFill(
  drawings: readonly Drawing[],
  change: { on?: boolean; color?: string },
): Drawing[] {
  return drawings.map((drawing) => {
    if (!hasFill(drawing.tool)) return drawing;
    const { style } = drawing;
    if (!boxFilled(drawing.tool)) {
      const fill = { ...style.fill, ...change };
      if (drawing.tool !== 'gann-box') return { ...drawing, style: { ...style, fill } };
      const timeFill = { ...style.gann.timeFill, ...change };
      return { ...drawing, style: { ...style, fill, gann: { ...style.gann, timeFill } } };
    }
    const kept = change.color === undefined ? {} : { color: change.color };
    const background = { ...style.text.background, ...(drawing.tool === 'note' ? change : kept) };
    return { ...drawing, style: { ...style, text: { ...style.text, background } } };
  });
}

/** The text's color on each drawing whose text has one to choose. */
export function withTextColor(drawings: readonly Drawing[], color: string): Drawing[] {
  return drawings.map((drawing) =>
    hasTextColor(drawing.tool)
      ? { ...drawing, style: { ...drawing.style, text: { ...drawing.style.text, color } } }
      : drawing,
  );
}

/** A position's two zones' colors: the target's and the stop's (D9a). */
export type PositionColor = 'profitColor' | 'stopColor';

/** One of the two on each position. */
export function withPositionColor(
  drawings: readonly Drawing[],
  which: PositionColor,
  color: string,
): Drawing[] {
  return drawings.map((drawing) => {
    if (!isPositionTool(drawing.tool)) return drawing;
    const { style } = drawing;
    return {
      ...drawing,
      style: { ...style, position: { ...style.position, [which]: color } },
    };
  });
}

/** One of a Sector's two background colors, at its centre and at its arc, on each Sector (D9b). */
export function withSectorColor(
  drawings: readonly Drawing[],
  which: keyof SectorColors,
  color: string,
): Drawing[] {
  return drawings.map((drawing) => {
    if (drawing.tool !== 'sector') return drawing;
    const { style } = drawing;
    return { ...drawing, style: { ...style, sector: { ...style.sector, [which]: color } } };
  });
}

/** A drawing with its text in this size, if it has text (a Text's floating toolbar, D5a). */
export function sizedText(drawing: Drawing, size: number): Drawing {
  return hasText(drawing.tool) && drawing.style.text.size !== size
    ? { ...drawing, style: { ...drawing.style, text: { ...drawing.style.text, size } } }
    : drawing;
}

/**
 * A drawing anchored to its place on its pane, or back on the chart's bars and prices, where it
 * shows now (the floating toolbar's anchor and the menu's Anchor, D5a): only a tool that can be,
 * and only when the chart can place it now; else as it was.
 */
export function anchoredAs(
  drawing: Drawing,
  on: boolean,
  chart: Pick<ChartController, 'drawingAnchored'> | null,
): Drawing {
  if (!chart || !TOOL_OPTIONS[drawing.tool].anchor || (drawing.anchored !== null) === on) {
    return drawing;
  }
  return chart.drawingAnchored(drawing, on) ?? drawing;
}

/**
 * The drawings after a Displacement (D3c2): each point's price, or its bar (through the chart's
 * bars, as the Coordinates tab's), changed by the expression. A locked drawing stays where it is,
 * as a lock keeps it from being moved (ours, provisional §11).
 */
export function displaceDrawings(
  drawings: readonly Drawing[],
  axis: DisplacementAxis,
  by: Displacement,
  chart: Pick<ChartController, 'drawingBarOf' | 'drawingTimeOf'> | null,
): Drawing[] {
  return drawings.map((drawing) => {
    if (drawing.locked) return drawing;
    if (axis === 'price') {
      return {
        ...drawing,
        points: drawing.points.map((point) => ({ ...point, price: displace(point.price, by) })),
      };
    }
    if (!chart) return drawing;
    return {
      ...drawing,
      points: drawing.points.map((point) => ({
        ...point,
        time: chart.drawingTimeOf(displace(chart.drawingBarOf(point.time), by)),
      })),
    };
  });
}
