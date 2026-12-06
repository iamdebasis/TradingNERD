import type { ChartController } from '@tradingnerd/chart';
import {
  type Displacement,
  type DisplacementAxis,
  type Drawing,
  type DrawingLineStyle,
  type DrawingTool,
  displace,
  isGeometricTool,
  recolorDrawing,
  TOOL_OPTIONS,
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
 * A drawing has a line to style unless it's only text (later milestones): every line tool, and
 * every geometric shape, its outline (TradingView's floating toolbar for a rectangle, a circle
 * and an ellipse, its GIFs of November 2024: the line's color and thickness; the thickness in px
 * on every shape, the arc's too, the user's word of 30 November 2026; D4b). Which have a Line
 * style on the toolbar: TOOL_OPTIONS' toolbarLineStyle.
 */
export function hasLine(tool: DrawingTool): boolean {
  const options = TOOL_OPTIONS[tool];
  return (
    isGeometricTool(tool) ||
    options.extend ||
    options.extendMenu ||
    options.extendLines ||
    options.showPrice ||
    options.showTime ||
    options.stats
  );
}

/**
 * Its line has a thickness and a style to choose: every line's but the Highlighter's, the Arrow
 * marker's and the Arrow marks', a color alone (D4b, D4c).
 */
export const hasWidth = (tool: DrawingTool) => hasLine(tool) && !TOOL_OPTIONS[tool].colorOnly;

/** A drawing with a background: the channels' color, the pitchforks' opacity. */
export const hasFill = (tool: DrawingTool) => TOOL_OPTIONS[tool].fill !== 'none';

/** A drawing with text of its own. */
export const hasText = (tool: DrawingTool) => TOOL_OPTIONS[tool].text;

export interface SeveralStyle {
  /** Their lines' color; their thickness and style, unless they're all highlighters (null). */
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
  const texted = drawings.filter((drawing) => hasText(drawing.tool));
  const color = shared(lined.map((drawing) => drawing.style.color));
  const width = shared(sized.map((drawing) => drawing.style.width));
  const lineStyle = shared(sized.map((drawing) => drawing.style.lineStyle));
  const on = shared(filled.map((drawing) => drawing.style.fill.on));
  const fillColor = shared(filled.map((drawing) => drawing.style.fill.color));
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

/** The line's thickness or style on each drawing whose line has them (not a highlighter's). */
export function withLine(
  drawings: readonly Drawing[],
  change: { width?: number; lineStyle?: DrawingLineStyle },
): Drawing[] {
  return drawings.map((drawing) =>
    hasWidth(drawing.tool) ? { ...drawing, style: { ...drawing.style, ...change } } : drawing,
  );
}

/** The background, on or off or its color, on each drawing with one. */
export function withFill(
  drawings: readonly Drawing[],
  change: { on?: boolean; color?: string },
): Drawing[] {
  return drawings.map((drawing) =>
    hasFill(drawing.tool)
      ? { ...drawing, style: { ...drawing.style, fill: { ...drawing.style.fill, ...change } } }
      : drawing,
  );
}

/** The text's color on each drawing with text. */
export function withTextColor(drawings: readonly Drawing[], color: string): Drawing[] {
  return drawings.map((drawing) =>
    hasText(drawing.tool)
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
