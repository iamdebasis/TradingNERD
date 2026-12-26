import type { ChartController } from '@tradingnerd/chart';
import {
  type Displacement,
  type DisplacementAxis,
  type Drawing,
  type DrawingFill,
  type DrawingLevel,
  type DrawingLineStyle,
  type DrawingTool,
  displace,
  isFibTool,
  isGeometricTool,
  isNoteTool,
  recolorDrawing,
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
 * every Fib tool, its levels (D7a, D7c, D7d). Which have a line style too: `hasLineStyle`.
 */
export function hasLine(tool: DrawingTool): boolean {
  const options = TOOL_OPTIONS[tool];
  return (
    isGeometricTool(tool) ||
    isFibTool(tool) ||
    options.extend ||
    options.extendMenu ||
    options.extendLines ||
    options.showPrice ||
    options.showTime ||
    options.stats ||
    options.toolbarLine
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
 * item 292), and most Fib tools', whose toolbars have the thickness without the style (D7a, D7c,
 * D7d: a time zone's and a speed resistance fan's have both).
 */
export const hasLineStyle = (tool: DrawingTool) =>
  hasWidth(tool) && TOOL_OPTIONS[tool].styledLine && TOOL_OPTIONS[tool].toolbarLineStyle;

/**
 * The colors a drawing's lines are in: a Fib tool's trend line, a Pitchfan's median or a wedge's
 * sides, where it has them, and its levels, a fan's time levels too, which TradingView's toolbar
 * shows as a rainbow under the pencil while they differ (its Help Center's images; D7a, D7c, D7d);
 * a spiral's, with no levels, and any other's main line alone. A time zone's line between its
 * points has no row of its own and isn't one of them, though Use one color reaches it too (core's
 * recolorDrawing).
 */
export function lineColors({ tool, style }: Drawing): string[] {
  const levels = isFibTool(tool) ? [...style.levels, ...style.timeLevels] : [];
  if (levels.length === 0) return [style.color];
  const colors = levels.map((level) => level.color);
  return TOOL_OPTIONS[tool].hideLine ? [style.color, ...colors] : colors;
}

/**
 * The lines whose thickness and style the toolbar shows and sets: a time zone's levels, each its
 * own (its toolbar says "2px" over levels 2 px thick and a line between its points 1 px thin; its
 * Help Center's video, May 2025; D7c); any other's main line.
 */
const styledLines = ({
  tool,
  style,
}: Drawing): readonly Pick<DrawingLevel, 'width' | 'lineStyle'>[] =>
  tool === 'fib-time-zone' ? style.levels : [style];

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

/** A drawing's background: its text box's for the notes (see `boxFilled`), else its own. */
export const fillOf = (drawing: Drawing): DrawingFill =>
  boxFilled(drawing.tool) ? drawing.style.text.background : drawing.style.fill;

/**
 * A drawing with text of its own, or whose toolbar has Text color: a Price label's price (D5b), a
 * Table's cells (D5c). Its text's size can be chosen.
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
      .map((line) => line.lineStyle),
  );
  const on = shared(filled.map((drawing) => fillOf(drawing).on));
  const fillColor = shared(filled.map((drawing) => fillOf(drawing).color));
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
 * Comment's and a Price label's is always shown (their dialogs: a swatch alone; D5b).
 */
export function withFill(
  drawings: readonly Drawing[],
  change: { on?: boolean; color?: string },
): Drawing[] {
  return drawings.map((drawing) => {
    if (!hasFill(drawing.tool)) return drawing;
    const { style } = drawing;
    if (!boxFilled(drawing.tool)) {
      return { ...drawing, style: { ...style, fill: { ...style.fill, ...change } } };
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
