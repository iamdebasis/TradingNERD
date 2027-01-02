import { isBlank } from '@tradingnerd/chart';
import {
  canAdd,
  type Drawing,
  type DrawingLineStyle,
  isPositionTool,
  TOOL_OPTIONS,
} from '@tradingnerd/core';
import { takesAlert } from '../alerts/alertModel';
import { type SeveralStyle, type Shared, severalStyle, shared } from './severalStyle';

/**
 * The floating toolbar's buttons for the drawings selected (docs/SPEC.md §5.27, §7.8), in
 * TradingView's order after the grip: Templates, a Table's Add column and Add row, Line color,
 * Background color, Text color, a Text's Font size, Line thickness ("— 2px"), Line style; each
 * null (or false) where it isn't shown. Settings, Add alert (D6b), Lock, a Text's anchor, Remove
 * and More (⋯) follow.
 *
 * TradingView's own toolbars: a circle's and an ellipse's just drawn, Templates, Line color,
 * Background, the thickness, no Line style; a circle's with its text, Text color between
 * Background and the thickness (its Help Center GIFs of November 2024); a rectangle's, Templates,
 * Line color, Background, Text color, the thickness, Line style, then Settings, Add alert, Lock,
 * Remove, More (its Help Center image of 7 November 2025; its border has had a style since its
 * blog of 5 February 2025, and its GIFs of November 2024 had neither the T nor the style); a
 * curve's and a double curve's, Templates, Line color, the thickness, Line style, no Background
 * (the user's screenshots of TradingView's, 30 November 2026); a trend line's and a horizontal
 * line's, Templates, Line color, the thickness, Line style, in its GIFs of November 2024, and
 * since its images of 8 to 19 September 2025 Text color between Line color and the thickness,
 * with text or without (the trend line, ray, extended line, horizontal line, horizontal ray,
 * vertical line and Arrow; the info line's isn't seen, §11 item 301; typing on lines); a Text's,
 * Templates, Text color, its size (GIFs of November 2024); a Table's, Templates, Add column, Add
 * row, its border's color (the pencil), Background, Text color, then Settings, Lock, the anchor,
 * Remove, More (its Help Center image of September 2025; D5c). Add alert is a line's, a channel's
 * and a rectangle's, one selected alone (D6b; §11, item 294). A rectangle's T isn't ours yet
 * (§11, item 296). An XABCD's, a Cypher's, a Triangle's and a Head and shoulders pattern's,
 * Templates, Line color, Background, Text color (its labels'), the thickness, no Line style (its
 * Help Center images, 2025 and 2026; D8a); an ABCD's and a Three drives', which have no background,
 * the same without it (their toolbars aren't seen: provisional §11). An Elliott wave's, Templates,
 * Line color and the thickness (a video's still, SPEC §4.55; D8b). Cyclic lines' the same; Time
 * cycles' and a Sine line's with the Line style too, and Time cycles' with Background (videos'
 * stills, SPEC §4.56; D8c). A Long or Short position's, Templates, Text color, then a bucket for
 * its target's color and one for its stop's (its blog's GIF of 29 November 2024 and its video of 28
 * August 2026, SPEC §4.58; D9a). A Bars pattern's, Templates, then a bucket for its color (its Help
 * Center's images of 2025); a Ghost feed's, Templates and nothing of its look (a video's still); a
 * Sector's, Templates, a bucket for each of its two colors, the thickness (videos' stills of 2023 and
 * 2025); a Position forecast's, Templates, Line color and the thickness (its own isn't seen:
 * provisional §11; SPEC §4.59, D9b). An Anchored VWAP's, Templates, Line color and the thickness,
 * then Add alert after Settings (its blog's image of 2022, videos' stills of 2025 and 2026); a
 * volume profile's, Templates and nothing of its look, and no alert (its Help Center's images, 2025;
 * SPEC §4.60, D9c).
 */
export interface ToolbarButtons {
  /** Templates: while they're all of one tool (D3b). */
  templates: boolean;
  /**
   * A Table's Add column and Add row, for one selected alone (D5c), each false while the table
   * can't take one (locked, or full: MAX_TABLE_COLUMNS, MAX_TABLE_ROWS); null for any other.
   */
  table: { column: boolean; row: boolean } | null;
  /** The line's color: when any of them has a line. */
  lineColor: Shared<string> | null;
  /**
   * Background: one tool's when its toolbar has it (the filled shapes, D4a and D4b); drawings of
   * different tools, when any has a background (D3c2).
   */
  fill: SeveralStyle['fill'];
  /**
   * Text color (T): one tool's as its toolbarText says (a Text's and a line's always; a circle's
   * and an ellipse's once one has text or is typed in); drawings of different tools, when any has
   * text.
   */
  text: Shared<string> | null;
  /** Positions' two zones' colors, while there's nothing else among them (D9a). */
  position: { profit: Shared<string>; stop: Shared<string> } | null;
  /** Bars patterns' color, its bucket, while there's nothing else among them (D9b). */
  pattern: Shared<string> | null;
  /** Sectors' two background colors, while there's nothing else among them (D9b). */
  sector: { from: Shared<string>; to: Shared<string> } | null;
  /** A Text's size, the first's (D5a). */
  size: number | null;
  /** The thickness, of those whose line has one (not a highlighter's or an arrow mark's). */
  width: Shared<number> | null;
  /**
   * The line style, of those whose line has one (a rectangle's, not a circle's, ellipse's,
   * triangle's, arc's or brush's: severalStyle's hasLineStyle).
   */
  lineStyle: Shared<DrawingLineStyle> | null;
  /** A Text's anchor (D5a), pressed while they're all anchored; null for any other tool. */
  anchor: { pressed: boolean } | null;
  /**
   * Add alert, between Settings and Lock (D6b): one drawing selected alone that can take an alert,
   * a line, a parallel channel, a rectangle, a Fib retracement, a Trend-based fib extension, a
   * position or an Anchored VWAP on the price pane (alertModel's takesAlert; D7b, D9a, D9c).
   */
  alert: boolean;
}

/**
 * The buttons for `drawings`, one at least, in drawing order; `typing`, the drawing whose text
 * is being typed on the chart, if any (D5a).
 */
export function toolbarButtons(
  drawings: readonly Drawing[],
  typing: string | null,
): ToolbarButtons {
  const look = severalStyle(drawings);
  const first = drawings[0];
  const oneTool = first !== undefined && drawings.every((drawing) => drawing.tool === first.tool);
  const options = first ? TOOL_OPTIONS[first.tool] : null;
  const table = drawings.length === 1 && first?.table ? first.table : null;
  const editable = first ? !first.locked : false;
  const positions = drawings.every((drawing) => isPositionTool(drawing.tool));
  const profit = positions ? shared(drawings.map((d) => d.style.position.profitColor)) : null;
  const stop = positions ? shared(drawings.map((d) => d.style.position.stopColor)) : null;
  const patterns = oneTool && first.tool === 'bars-pattern';
  const sectors = oneTool && first.tool === 'sector';
  const from = sectors ? shared(drawings.map((d) => d.style.sector.from)) : null;
  const to = sectors ? shared(drawings.map((d) => d.style.sector.to)) : null;
  return {
    templates: oneTool,
    table: table
      ? {
          column: editable && canAdd(table, 'column'),
          row: editable && canAdd(table, 'row'),
        }
      : null,
    lineColor: patterns || sectors ? null : (look.line?.color ?? null),
    fill: oneTool && !options?.toolbarFill ? null : look.fill,
    text: oneTool && !showsText(drawings, typing) ? null : look.text,
    position: profit && stop ? { profit, stop } : null,
    pattern: patterns ? (look.line?.color ?? null) : null,
    sector: from && to ? { from, to } : null,
    size: oneTool && options?.toolbarSize && first ? first.style.text.size : null,
    width: look.line?.width ?? null,
    lineStyle: look.line?.lineStyle ?? null,
    anchor:
      oneTool && options?.anchor
        ? { pressed: drawings.every((drawing) => drawing.anchored !== null) }
        : null,
    alert: drawings.length === 1 && first !== undefined && takesAlert(first),
  };
}

/** Whether drawings of one tool show the T: see TOOL_OPTIONS' toolbarText. */
function showsText(drawings: readonly Drawing[], typing: string | null): boolean {
  const rule = drawings[0] ? TOOL_OPTIONS[drawings[0].tool].toolbarText : 'none';
  if (rule !== 'with-text') return rule === 'always';
  return drawings.some((drawing) => drawing.id === typing || !isBlank(drawing.style.text.value));
}
