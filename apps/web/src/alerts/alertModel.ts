import {
  type AlertMark,
  coeffText,
  fibPrice,
  formatPrice,
  UNKNOWN_NUMBER,
} from '@tradingnerd/chart';
import {
  type Bar,
  type Drawing,
  type DrawingPoint,
  type DrawingTool,
  drawingsKey,
  type ExchangeRates,
  inWholeShares,
  isPositionTool,
  type PositionAccount,
  type PositionInput,
  type PriceSource,
  parseResolution,
  positionAccount,
  positionLevels,
  positionQty,
  positionSums,
  rateBetween,
  resolutionLabel,
  type SessionHours,
  type SymbolInfo,
  symbolName,
  TOOL_NAMES,
  TOOL_POINTS,
} from '@tradingnerd/core';
import type { Inputs } from '@tradingnerd/indicators';
import type { AlertEvent, AlertFreq } from '@tradingnerd/pine';

/**
 * Alerts, as TradingView's Pine docs (Concepts, Alerts) and Help Center describe them. Price
 * alerts watch a symbol's live price against a value ("Crossing", "Greater Than"…). Alerts on
 * scripts take a script's alert() calls, its alertcondition() conditions, or a strategy's order
 * fills, on the symbol and timeframe the alert was made on: TradingView "saves a mirror image of
 * the script and its inputs, along with the chart's main symbol and timeframe", and an alert here
 * keeps a copy too, so changing the chart or the script afterwards leaves it as it was. Ours run
 * while tradingNerd is open (AlertRunner); TradingView's run on its servers around the clock.
 */

/**
 * How often an alert triggers: the Create Alert dialog's Trigger (Help Center, Differences between
 * alert frequencies). An alertcondition() alert has the first four; a price alert has "Once only"
 * and "Every time". alert() calls set their own (`freq`). The first is written "Once only", as
 * TradingView's dialogs of January to August 2026 do (its blog and Help Center images); its page
 * on frequencies still says "Only Once".
 */
export type AlertTrigger = 'once' | 'bar' | 'close' | 'minute' | 'every';

export const TRIGGERS: readonly { value: AlertTrigger; label: string }[] = [
  { value: 'once', label: 'Once only' },
  { value: 'bar', label: 'Once per bar' },
  { value: 'close', label: 'Once per bar close' },
  { value: 'minute', label: 'Once per minute' },
];

/**
 * A price alert's triggers: "Two options are available for regular price-based alerts - Only Once
 * and Every Time. Such alerts are based on the current price, so they are triggered regardless of
 * the interval" (Help Center, Why is the Once Per Bar option missing?).
 */
export const PRICE_TRIGGERS: readonly { value: AlertTrigger; label: string }[] = [
  { value: 'once', label: 'Once only' },
  { value: 'every', label: 'Every time' },
];

/**
 * Every time, at most once a minute: TradingView's frequencies page puts it with Once per minute,
 * "the system checks conditions every minute and triggers an alert whenever conditions are met"
 * (Help Center, Differences between alert frequencies). Provisional (docs/SPEC.md §11).
 */
export const EVERY_TIME_GAP_MS = 60_000;

/**
 * A price alert's operator, the Condition's second drop-down: the five that make an alert a price
 * alert (Help Center, Alerts separation by type). The channel and Moving ones are technical
 * alerts, left for later.
 */
export type PriceOperator =
  | 'crossing'
  | 'crossing_up'
  | 'crossing_down'
  | 'greater_than'
  | 'less_than';

export const PRICE_OPERATORS: readonly { value: PriceOperator; label: string }[] = [
  { value: 'crossing', label: 'Crossing' },
  { value: 'crossing_up', label: 'Crossing Up' },
  { value: 'crossing_down', label: 'Crossing Down' },
  { value: 'greater_than', label: 'Greater Than' },
  { value: 'less_than', label: 'Less Than' },
];

export const isPriceOperator = (value: unknown): value is PriceOperator =>
  PRICE_OPERATORS.some((op) => op.value === value);

const operatorLabel = (operator: PriceOperator): string =>
  PRICE_OPERATORS.find((op) => op.value === operator)?.label ?? operator;

/** A price alert's condition: its operator and value, with the decimals the symbol's prices have. */
export interface PriceCondition {
  kind: 'price';
  operator: PriceOperator;
  value: number;
  precision: number;
}

/**
 * The drawings an alert can be set on (D6b): TradingView's lines, its parallel channel and its
 * rectangle ("Currently, we support alerts for lines, channels, rectangles, and the Anchored
 * VWAP", Help Center, Getting started with technical alerts; each of these tools' own page has
 * an Alert section), and since 27 May 2026 its Fib retracement and Trend-based fib extension
 * (TradingView's blog, Introducing alerts on Fibonacci drawings; D7b). Its Fib channel takes none.
 * Since 28 August 2026 its Long position and Short position too (its blog, Alerts come to long and
 * short position drawings; D9a). An Anchored VWAP's is on its own line, as its blog's GIF of 13
 * October 2021 has it: no source shows one on its bands (provisional, docs/SPEC.md §11; D9c).
 */
export const ALERT_TOOLS = [
  'trend-line',
  'ray',
  'extended-line',
  'horizontal-line',
  'horizontal-ray',
  'vertical-line',
  'parallel-channel',
  'rectangle',
  'fib-retracement',
  'trend-based-fib-extension',
  'long-position',
  'short-position',
  'anchored-vwap',
] as const satisfies readonly DrawingTool[];

export type AlertTool = (typeof ALERT_TOOLS)[number];

export const isAlertTool = (tool: unknown): tool is AlertTool =>
  (ALERT_TOOLS as readonly unknown[]).includes(tool);

/** The two Fib tools an alert can be set on: on one of their levels, or on the zone between two. */
export type FibAlertTool = 'fib-retracement' | 'trend-based-fib-extension';

export const isFibAlertTool = (tool: unknown): tool is FibAlertTool =>
  tool === 'fib-retracement' || tool === 'trend-based-fib-extension';

/**
 * A drawing alert's operator: a line's five, as a price alert's, and a channel's or rectangle's
 * four for the price's place against the shape (Help Center, Learn how to configure alerts), and a
 * position's one, for its three levels.
 */
export type DrawingOperator =
  | PriceOperator
  | 'entering'
  | 'exiting'
  | 'inside'
  | 'outside'
  | 'hits';

/**
 * The parallel channel's operators, in the 2026 dialog's sentence case: "For channels: Entering
 * channel / Exiting channel, Inside channel / Outside channel" (Help Center, Getting started with
 * technical alerts, 2026). Its dialog of October 2025 wrote them in title case ("Entering
 * Channel").
 */
const CHANNEL_OPERATORS: readonly { value: DrawingOperator; label: string }[] = [
  { value: 'entering', label: 'Entering channel' },
  { value: 'exiting', label: 'Exiting channel' },
  { value: 'inside', label: 'Inside channel' },
  { value: 'outside', label: 'Outside channel' },
];

/**
 * The rectangle's, as its dialog of 2026 lists them (Help Center, Rectangle, its image): Greater
 * Than "tracks when price is above the upper boundary of the rectangle", Less Than "below the
 * lower boundary" (TradingView's blog, Rectangle alerts now support Greater than and Less than
 * conditions, 21 August 2026).
 */
const RECTANGLE_OPERATORS: readonly { value: DrawingOperator; label: string }[] = [
  { value: 'entering', label: 'Entering rectangle' },
  { value: 'exiting', label: 'Exiting rectangle' },
  { value: 'inside', label: 'Inside rectangle' },
  { value: 'outside', label: 'Outside rectangle' },
  { value: 'greater_than', label: 'Greater Than' },
  { value: 'less_than', label: 'Less Than' },
];

/**
 * A Fib retracement's and a Trend-based fib extension's nine, in their dialog's order and title
 * case (TradingView's announcement video, 27 May 2026, its list open): the first five are on one
 * level, the last four on the zone between two.
 */
const FIB_OPERATORS: readonly { value: DrawingOperator; label: string }[] = [
  ...PRICE_OPERATORS,
  { value: 'entering', label: 'Entering Channel' },
  { value: 'exiting', label: 'Exiting Channel' },
  { value: 'inside', label: 'Inside Channel' },
  { value: 'outside', label: 'Outside Channel' },
];

/** Whether a Fib tool's operator is on the zone between two levels, not on one level. */
export const isZoneOperator = (operator: DrawingOperator): boolean => !isPriceOperator(operator);

/**
 * A vertical line's one operator, shown fixed: "Symbol crosses Vertical Line … Once the line is
 * crossed, the alert will trigger" (Help Center, How do I set an alert at a preset time?).
 */
const VERTICAL_OPERATORS: readonly { value: DrawingOperator; label: string }[] = [
  { value: 'crossing', label: 'Crossing' },
];

/**
 * A position's one operator, shown fixed: "A single condition covers all three levels (entry,
 * stop-loss, and take-profit) simultaneously, so you don't need to select from multiple conditions"
 * (Help Center, How to use long and short position drawing tools). Its words are the dialog's
 * (TradingView's blog, 28 August 2026, its video).
 */
const POSITION_OPERATORS: readonly { value: DrawingOperator; label: string }[] = [
  { value: 'hits', label: 'Hits entry, stop, or target level' },
];

/** A tool's operators, in its dialog's order. */
export function drawingOperators(
  tool: AlertTool,
): readonly { value: DrawingOperator; label: string }[] {
  if (tool === 'vertical-line') return VERTICAL_OPERATORS;
  if (isPositionTool(tool)) return POSITION_OPERATORS;
  if (tool === 'parallel-channel') return CHANNEL_OPERATORS;
  if (tool === 'rectangle') return RECTANGLE_OPERATORS;
  if (isFibAlertTool(tool)) return FIB_OPERATORS;
  return PRICE_OPERATORS;
}

export const isDrawingOperator = (tool: AlertTool, value: unknown): value is DrawingOperator =>
  drawingOperators(tool).some((op) => op.value === value);

/** One of a Fib tool's levels as an alert keeps it: as last seen, following the drawing's edits. */
export interface AlertLevel {
  /**
   * Its row among the drawing's levels (its style's `levels`): the alert is on the row, so it
   * follows a level whose coefficient changes ("they move with the tool whenever you reposition
   * it or change its settings", TradingView's blog, 27 May 2026).
   */
  row: number;
  coeff: number;
  /** The level's own text, which the alert's message starts with; '' for none. */
  text: string;
}

/** What a Fib tool's alert is on: one level, or the two that bound a zone, Upper bound first. */
export interface FibAlert {
  levels: AlertLevel[];
  /** The drawing's Reverse setting, which turns its levels' prices round. */
  reverse: boolean;
  /**
   * Its levels even on a logarithmic scale, as last drawn: the drawing's "Fib levels based on log
   * scale" on, and the chart's price scale logarithmic (D7f). Absent for levels even in price.
   */
  log?: true;
}

/**
 * Why an Anchored VWAP or a volume profile can't be worked out on a symbol with no volume, in
 * TradingView's words (charts published there with such a study: docs/SPEC.md §4.60; D9c).
 */
export const NO_VOLUME = "The data vendor doesn't provide volume data for this symbol.";

/** What a position's alert keeps of its symbol: what its prices are in, and what its Qty counts. */
export interface PositionSymbol {
  /** The smallest price move. */
  tick: number;
  currency: string;
  /** Whether it counts in whole shares. */
  shares: boolean;
}

export const positionSymbol = (
  info: Pick<SymbolInfo, 'tickSize' | 'quote' | 'type'>,
): PositionSymbol => ({
  tick: info.tickSize,
  currency: info.quote,
  shares: inWholeShares(info.type),
});

/** What a position is worked out with beside the drawing: its symbol, and currencies' worth now. */
export interface PositionOn {
  symbol: PositionSymbol;
  rates: ExchangeRates | null;
}

/** What a Long or Short position's alert keeps of its drawing beside its points (D9a). */
export interface PositionAlert {
  account: PositionAccount;
  symbol: PositionSymbol;
  /**
   * Its Qty as the message has it, worked out when the alert was made or its drawing last edited;
   * UNKNOWN_NUMBER while its account's currency has no rate.
   */
  qty: string;
  /**
   * Its entry's notification has gone out: "when the price crosses the entry level, you are
   * notified once that the position has opened, and the alert remains active" (Help Center, How to
   * use long and short position drawing tools). Absent until then, and after its levels move.
   */
  entered?: true;
}

/** A position's sums on an alert, null for a drawing that isn't one. */
export function positionInput(
  { tool, points }: { tool: DrawingTool; points: readonly DrawingPoint[] },
  account: PositionAccount,
  { symbol, rates }: PositionOn,
): PositionInput | null {
  const levels = positionLevels(points);
  if (!levels || !isPositionTool(tool)) return null;
  return {
    long: tool === 'long-position',
    levels,
    settings: account,
    tick: symbol.tick,
    rate: rateBetween(rates, account.currency ?? symbol.currency, symbol.currency),
  };
}

/** What an alert on a position keeps of it now. */
export function positionAlert(
  on: { tool: DrawingTool; points: readonly DrawingPoint[] },
  account: PositionAccount,
  { symbol, rates }: PositionOn,
): PositionAlert {
  const input = positionInput(on, account, { symbol, rates });
  const qty = input && positionSums(input).qty;
  return {
    account: positionAccount(account),
    symbol,
    qty: qty === null ? UNKNOWN_NUMBER : positionQty(qty, account.qtyPrecision, symbol.shares),
  };
}

/**
 * Whether an alert's sums need the currencies' rates: its account isn't in its symbol's currency.
 */
export function alertNeedsRate({ condition }: Pick<AlertDef, 'condition'>): boolean {
  if (condition.kind !== 'drawing' || !condition.position) return false;
  const { account, symbol } = condition.position;
  return account.currency !== null && account.currency !== symbol.currency;
}

/** What a Fib alert keeps of its drawing beside the levels, on a chart of this scale. */
export function fibBasis(
  drawing: Pick<Drawing, 'style'>,
  logScale: boolean,
): Omit<FibAlert, 'levels'> {
  const { fib } = drawing.style;
  return { reverse: fib.reverse, ...(fib.logScale && logScale ? { log: true } : {}) };
}

/**
 * An alert on a drawing: the price against the drawing's line, its channel or rectangle, or a Fib
 * tool's level or zone. It keeps the drawing's points and levels as last seen, and follows its
 * edits: "Adjust the box, and the alert follows" (TradingView's blog, August 2026); its drawing's
 * removal removes it ("Alerts set on the drawings will be removed too", Help Center, How can I
 * remove all drawings & indicators from the chart?).
 */
export interface DrawingCondition {
  kind: 'drawing';
  /** The drawing's id, among the alert's symbol's drawings. */
  drawing: string;
  tool: AlertTool;
  operator: DrawingOperator;
  /** Its points, as many as its tool has. */
  points: DrawingPoint[];
  /** A Fib tool's level or zone (D7b); absent for every other tool. */
  fib?: FibAlert;
  /** A position's account and symbol (D9a); absent for every other tool. */
  position?: PositionAlert;
  /** The price an Anchored VWAP averages (D9c); absent for every other tool. */
  source?: PriceSource;
}

/**
 * The drawing as the alert dialog names it: its tool's name, whatever the drawing itself is
 * called. TradingView's video of a rectangle renamed "resistance zone" shows "Rectangle" there,
 * "Add alert on rectangle…" in its menu and "rectangle" in the message (its blog, Rectangle alerts
 * now support Greater than and Less than conditions, 21 August 2026).
 */
export const drawingTitle = (drawing: { tool: DrawingTool }): string => TOOL_NAMES[drawing.tool];

/**
 * The drawing as an alert's words name it: its tool's name in lower case, as TradingView's menu
 * item "Add alert on trendline…" does (Help Center, How to create nested groups of drawings?, its
 * image of October 2026). A name that starts with "Fib" keeps its capital: "Add alert on Fib
 * retracement…", and "Add alert on trend-based fib extension…" (Help Center, Fib retracement and
 * Trend-based fib extension, their images of May 2026). An Anchored VWAP keeps both: "Crossing
 * Anchored VWAP" (its blog's GIF of 13 October 2021; D9c).
 */
export const drawingWord = (drawing: { tool: DrawingTool }): string => {
  const name = TOOL_NAMES[drawing.tool];
  return name.startsWith('Fib') || name.endsWith('VWAP') ? name : name.toLowerCase();
};

/** Whether points fit a tool: as many as it has, each finite. */
export const fitsTool = (tool: AlertTool, points: readonly DrawingPoint[]): boolean =>
  points.length === TOOL_POINTS[tool] &&
  points.every((p) => Number.isFinite(p.time) && Number.isFinite(p.price));

/**
 * Whether a drawing can take an alert: one of ALERT_TOOLS, on the price pane (an indicator's pane
 * has no price of the symbol's), its points whole; a Fib tool, with a level showing (its dialog
 * lists only those).
 */
export const takesAlert = (
  drawing: Pick<Drawing, 'tool' | 'pane' | 'points'> & { style: Pick<Drawing['style'], 'levels'> },
): boolean =>
  drawing.pane === null &&
  isAlertTool(drawing.tool) &&
  fitsTool(drawing.tool, drawing.points) &&
  (!isFibAlertTool(drawing.tool) || drawing.style.levels.some((level) => level.visible));

/** A Fib tool's level at a row, as an alert keeps it; null when the drawing has no such row. */
function alertLevel(drawing: Pick<Drawing, 'style'>, row: number): AlertLevel | null {
  const level = drawing.style.levels[row];
  return level ? { row, coeff: level.coeff, text: level.text } : null;
}

/**
 * The levels a Fib alert's dialog offers: the drawing's shown ones, in its settings' order as
 * TradingView's list has them, and those an edited alert is on already, hidden since or not. With
 * the drawing not loaded (another symbol's, edited from the Alerts panel), only the alert's own.
 */
export function offeredLevels(
  drawing: Pick<Drawing, 'style'> | null,
  kept: readonly AlertLevel[] = [],
): AlertLevel[] {
  if (!drawing) return [...kept];
  const rows = new Set([...shownLevels(drawing), ...kept.map((level) => level.row)]);
  return [...rows].sort((a, b) => a - b).flatMap((row) => alertLevel(drawing, row) ?? []);
}

/** The rows of a Fib tool's shown levels, in its settings' order. */
export const shownLevels = (drawing: Pick<Drawing, 'style'>): number[] =>
  drawing.style.levels.flatMap((level, row) => (level.visible ? [row] : []));

/** A level's price on a Fib alert's drawing, as the chart works it out (fibs.ts, fibPrice). */
export const levelPrice = (
  on: {
    tool: FibAlertTool;
    points: readonly DrawingPoint[];
    reverse: boolean;
    log?: boolean | undefined;
  },
  coeff: number,
): number =>
  fibPrice(
    on.tool,
    on.points.map((p) => p.price),
    coeff,
    on.reverse,
    on.log,
  );

/** The shown row whose coefficient is nearest to one, among those allowed; −1 for none. */
function nearestRow(drawing: Pick<Drawing, 'style'>, coeff: number, rows: readonly number[]) {
  let best = -1;
  let gap = Number.POSITIVE_INFINITY;
  for (const row of rows) {
    const away = Math.abs((drawing.style.levels[row]?.coeff ?? Number.NaN) - coeff);
    if (away < gap) {
      best = row;
      gap = away;
    }
  }
  return best;
}

/**
 * The levels a new Fib alert starts on: for one level 0.5, as both of TradingView's images show,
 * or the middle one shown when 0.5 isn't; for a zone 0.618 and 0.382, as its image does, or the
 * shown ones nearest to them, the higher price the Upper bound. Its other cases aren't shown
 * anywhere (provisional, docs/SPEC.md §11). Empty when too few levels show.
 */
export function firstLevels(
  drawing: Pick<Drawing, 'tool' | 'points' | 'style'>,
  operator: DrawingOperator,
): number[] {
  const rows = shownLevels(drawing);
  if (!isZoneOperator(operator)) {
    const half = rows.find((row) => drawing.style.levels[row]?.coeff === 0.5);
    const row = half ?? rows[Math.floor((rows.length - 1) / 2)];
    return row === undefined ? [] : [row];
  }
  if (rows.length < 2) return [];
  const one = nearestRow(drawing, 0.618, rows);
  const other = nearestRow(
    drawing,
    0.382,
    rows.filter((row) => row !== one),
  );
  const { tool, points } = drawing;
  if (!isFibAlertTool(tool)) return [];
  // Which of the two is higher is the same on a logarithmic scale.
  const priceOf = (row: number) =>
    levelPrice(
      { tool, points, reverse: drawing.style.fib.reverse },
      drawing.style.levels[row]?.coeff ?? Number.NaN,
    );
  return priceOf(one) >= priceOf(other) ? [one, other] : [other, one];
}

/** A Fib alert's levels as chosen in its dialog, by row; null where its first one stands. */
export interface ChosenLevels {
  single: number | null;
  upper: number | null;
  lower: number | null;
}

export const NO_LEVELS: ChosenLevels = { single: null, upper: null, lower: null };

/**
 * The rows a Fib alert's dialog is on: those chosen, while they're offered, else its first ones; a
 * zone's two, Upper bound first, are never one level. Empty when too few are offered.
 */
export function levelRows(
  drawing: Pick<Drawing, 'tool' | 'points' | 'style'> | null,
  offered: readonly AlertLevel[],
  operator: DrawingOperator,
  chosen: ChosenLevels,
): number[] {
  const rows = offered.map((level) => level.row);
  const start = [...(drawing ? firstLevels(drawing, operator) : []), ...rows];
  const known = (row: number | null) => (row !== null && rows.includes(row) ? row : undefined);
  if (!isZoneOperator(operator)) {
    const row = known(chosen.single) ?? start[0];
    return row === undefined ? [] : [row];
  }
  const upper = known(chosen.upper);
  const lower = known(chosen.lower === chosen.upper ? null : chosen.lower);
  const first = upper ?? start.find((row) => row !== lower);
  const second = lower ?? [start[1], ...start].find((row) => row !== undefined && row !== first);
  return first === undefined || second === undefined ? [] : [first, second];
}

/**
 * An alert's condition on a drawing that takes one: its shape as it is now, and for a Fib tool the
 * levels at these rows (its first ones without any), as drawn on the chart's price scale,
 * logarithmic or not; for a position, its account on its symbol (`on`). Null for a Fib tool without
 * the levels its operator needs, and for a position whose symbol isn't known yet.
 */
export function drawingConditionOf(
  drawing: Drawing,
  operator: DrawingOperator,
  rows?: readonly number[],
  logScale = false,
  on: PositionOn | null = null,
): DrawingCondition | null {
  const condition: DrawingCondition = {
    kind: 'drawing',
    drawing: drawing.id,
    tool: drawing.tool as AlertTool,
    operator,
    points: drawing.points.map((p) => ({ time: p.time, price: p.price })),
  };
  if (isPositionTool(drawing.tool)) {
    return on && { ...condition, position: positionAlert(drawing, drawing.style.position, on) };
  }
  const { vwap } = drawing.style;
  if (drawing.tool === 'anchored-vwap') return vwap && { ...condition, source: vwap.source };
  if (!isFibAlertTool(drawing.tool)) return condition;
  const levels = (rows ?? firstLevels(drawing, operator)).flatMap(
    (row) => alertLevel(drawing, row) ?? [],
  );
  if (levels.length !== (isZoneOperator(operator) ? 2 : 1)) return null;
  return { ...condition, fib: { levels, ...fibBasis(drawing, logScale) } };
}

/**
 * The level a Fib alert's clock mark sits on, by its row: its one level, or a zone's higher one
 * (TradingView's rectangle and long position have one mark, at the top: its videos of 2026;
 * provisional for a Fib's zone, docs/SPEC.md §11). Null for every other tool.
 */
export function markRow(condition: DrawingCondition): number | null {
  const { tool, points, fib } = condition;
  if (!fib || !isFibAlertTool(tool)) return null;
  const [first, second] = fib.levels;
  if (!first) return null;
  if (!second) return first.row;
  // The higher one is the same on a logarithmic scale.
  const on = { tool, points, reverse: fib.reverse };
  return levelPrice(on, second.coeff) > levelPrice(on, first.coeff) ? second.row : first.row;
}

/** The alerts on one place that takes a mark: a drawing, or a Fib tool's level (`level`). */
const markedAlerts = (
  alerts: readonly AlertDef[],
  symbol: string,
): { alert: AlertDef; drawing: string; level: number | null }[] => {
  const key = drawingsKey(symbol);
  return alerts.flatMap((alert) =>
    alert.condition.kind === 'drawing' && drawingsKey(alert.symbol) === key
      ? [{ alert, drawing: alert.condition.drawing, level: markRow(alert.condition) }]
      : [],
  );
};

/**
 * The clock marks of a chart's symbol (D6b): one for each drawing with alerts, one for each level
 * of a Fib tool with some (D7b), active while one of its alerts is, else stopped (its alerts
 * triggered or stopped). Its tooltip names each of its alerts, one a line ("Hover your cursor over
 * the mark to see a tooltip with a description", Help Center, Manage alerts; what the description
 * says isn't shown: provisional, docs/SPEC.md §11).
 */
export function drawingAlertMarks(alerts: readonly AlertDef[], symbol: string): AlertMark[] {
  const marks = new Map<string, AlertMark>();
  for (const { alert, drawing, level } of markedAlerts(alerts, symbol)) {
    const place = `${drawing}:${level ?? ''}`;
    const mark = marks.get(place);
    const title = alertTitle(alert);
    const active = alert.status === 'active' || mark?.state === 'active';
    marks.set(place, {
      drawing,
      level,
      state: active ? 'active' : 'stopped',
      title: mark ? `${mark.title}\n${title}` : title,
    });
  }
  return [...marks.values()];
}

/** The alert a double click on a clock mark edits: the first active one there, else the first. */
export function markAlert(
  alerts: readonly AlertDef[],
  symbol: string,
  drawing: string,
  level: number | null,
): AlertDef | null {
  const here = markedAlerts(alerts, symbol).filter(
    (on) => on.drawing === drawing && on.level === level,
  );
  return (here.find((on) => on.alert.status === 'active') ?? here[0])?.alert ?? null;
}

/**
 * The first active alert on a drawing, on any of its levels: its toolbar's alert button is lit
 * while there is one, and opens it (D7b).
 */
export const alertOn = (
  alerts: readonly AlertDef[],
  symbol: string,
  drawing: string,
): AlertDef | null =>
  markedAlerts(alerts, symbol).find((on) => on.drawing === drawing && on.alert.status === 'active')
    ?.alert ?? null;

/** The one drawing selected, when it can take an alert (Add alert, ⌥A); null otherwise. */
export function alertDrawing(
  drawings: readonly Drawing[],
  selection: readonly string[],
): Drawing | null {
  if (selection.length !== 1) return null;
  const drawing = drawings.find((d) => d.id === selection[0]);
  return drawing && takesAlert(drawing) ? drawing : null;
}

/** What an alert listens to: the dialog's Condition (Help Center, Alerts on alert() function). */
export type AlertCondition =
  /** The symbol's price against a value. */
  | PriceCondition
  /** An indicator's: "Any alert() function call". */
  | { kind: 'calls' }
  /** A strategy's three: "Order fills and alert() function calls", "Order fills only" and
   * "alert() function calls only". */
  | { kind: 'fills-calls' }
  | { kind: 'fills' }
  | { kind: 'calls-only' }
  /** One of an indicator's alertcondition() calls, by its place and title. */
  | { kind: 'condition'; index: number; title: string }
  /** The price against a drawing (D6b). */
  | DrawingCondition;

/** A price alert's value as its label writes it: with the symbol's decimals, "100,000.00". */
export const priceText = (condition: Pick<PriceCondition, 'value' | 'precision'>): string =>
  formatPrice(condition.value, condition.precision);

export const conditionLabel = (condition: AlertCondition): string => {
  switch (condition.kind) {
    case 'price':
      return `${operatorLabel(condition.operator)} ${priceText(condition)}`;
    case 'calls':
      return 'Any alert() function call';
    case 'fills-calls':
      return 'Order fills and alert() function calls';
    case 'fills':
      return 'Order fills only';
    case 'calls-only':
      return 'alert() function calls only';
    case 'condition':
      return condition.title;
    case 'drawing':
      return drawingConditionLabel(condition);
  }
};

/** The verbs of the operators whose own label names the channel or rectangle. */
const SHAPE_VERBS: Partial<Record<DrawingOperator, string>> = {
  entering: 'Entering',
  exiting: 'Exiting',
  inside: 'Inside',
  outside: 'Outside',
};

/**
 * A drawing alert's condition in words: its operator, then the drawing ("Crossing trendline",
 * "Greater Than rectangle", "Entering rectangle", as TradingView's videos of 2026 write them;
 * "Entering parallel channel" is ours, provisional §11). A Fib tool's operator is written in full,
 * then its level: "Crossing Fib retracement level 0.5", "Entering Channel Fib retracement levels
 * 0.618 and 0.382". TradingView's images cut both off, at "Crossing Fib retracement lev…" and
 * "Entering Channel Fib retraceme…": what follows is ours (provisional, docs/SPEC.md §11). A
 * position's follows its message's words, "long position, price hits …" (provisional, §11).
 */
function drawingConditionLabel(condition: DrawingCondition): string {
  const { tool, operator, fib } = condition;
  if (operator === 'hits') {
    return `${drawingWord(condition)}, price hits entry, stop, or target level`;
  }
  const verb = fib ? undefined : SHAPE_VERBS[operator];
  const label =
    verb ?? drawingOperators(tool).find((op) => op.value === operator)?.label ?? operator;
  const words = `${label} ${drawingWord(condition)}`;
  if (!fib) return words;
  const levels = fib.levels.map((level) => coeffText(level.coeff, false));
  return `${words} ${levels.length > 1 ? 'levels' : 'level'} ${levels.join(' and ')}`;
}

export const takesCalls = (condition: AlertCondition): boolean =>
  condition.kind === 'calls' || condition.kind === 'fills-calls' || condition.kind === 'calls-only';

export const takesFills = (condition: AlertCondition): boolean =>
  condition.kind === 'fills' || condition.kind === 'fills-calls';

/**
 * The message a strategy's order fill alert starts with (TradingView's default, as tutorials of
 * its dialog show it: provisional, docs/SPEC.md §11).
 */
export const ORDER_FILL_MESSAGE =
  '{{strategy.order.action}} @ {{strategy.order.contracts}} filled on {{ticker}}. New strategy position is {{strategy.position_size}}';

/** A script as an alert keeps it: its code, its inputs, and its title. */
export interface AlertScript {
  title: string;
  source: string;
  inputs: Inputs;
}

export type AlertStatus = 'active' | 'triggered' | 'stopped';

export interface AlertDef {
  id: string;
  /** The Alert name field; empty for the condition's own. */
  name: string;
  /**
   * "EXCHANGE:TICKER" and the timeframe (TradingView's notation), the chart's when made. A price
   * alert keeps the timeframe for {{interval}} only: it triggers "regardless of the interval".
   */
  symbol: string;
  interval: string;
  /** The script's copy; null for a price alert and a drawing alert. */
  script: AlertScript | null;
  condition: AlertCondition;
  /** For an alertcondition() alert, a price alert and a drawing alert. */
  trigger: AlertTrigger;
  /**
   * A price alert's hours, the chart's Session setting when made: a stock's pre- and post-market
   * trades count only with extended hours, as TradingView's watchlist alerts' Session setting
   * (provisional, docs/SPEC.md §11). Regular when absent.
   */
  session?: SessionHours;
  /** The Message field: placeholders fill in when it triggers. alert() calls bring their own. */
  message: string;
  /** Notifications: a pop-up in the app, and a sound. */
  popup: boolean;
  sound: boolean;
  /** Active; stopped after triggering ("Once only"); or stopped by hand. */
  status: AlertStatus;
  created: number;
}

/** One time an alert triggered: the Alerts panel's Log. */
export interface AlertLogEntry {
  id: string;
  alert: string;
  name: string;
  symbol: string;
  interval: string;
  message: string;
  time: number;
}

export const isPriceAlert = (alert: Pick<AlertDef, 'condition'>): boolean =>
  alert.condition.kind === 'price';

/**
 * An alert's symbol and timeframe as the list writes them: "BTCUSDT, 1h". A price alert's is the
 * symbol alone (no timeframe given), as it triggers regardless of the interval.
 */
export function alertPlace(symbol: string, interval: string): string {
  if (!interval) return symbolName(symbol);
  const resolution = parseResolution(interval);
  return `${symbolName(symbol)}, ${resolution ? resolutionLabel(resolution) : interval}`;
}

/**
 * A price alert's own name and message, as TradingView's alert list writes one: "ETHUSD Crossing
 * 1,626.00" (its blog, 59369, July 2026; that its message starts with the same is provisional, §11).
 */
export const priceAlertText = (symbol: string, condition: PriceCondition): string =>
  `${symbolName(symbol)} ${conditionLabel(condition)}`;

/**
 * A drawing alert's own name and message: its symbol and timeframe, then its condition, as it works
 * on the timeframe it was made on: "UBER, 1D Entering rectangle" (TradingView's blog, 21 August
 * 2026, its video).
 */
export const drawingAlertText = (
  symbol: string,
  interval: string,
  condition: DrawingCondition,
): string => `${alertPlace(symbol, interval)} ${conditionLabel(condition)}`;

/**
 * A drawing alert's message until one is typed: the level's own text, when it's on one level that
 * has some ("Strong resistance", Help Center, Fib retracement and Trend-based fib extension, their
 * images), else its own text. What a zone's levels' texts do there isn't shown: they do nothing
 * (provisional, docs/SPEC.md §11). A position's says which level, at what price, its Qty and its
 * PnL, on a 1-minute chart "BTCUSD, 1 long position, price hits {{position.level}} at
 * {{order.price}}. Qty: 1.543. PnL: {{PnL}}" (TradingView's blog, 28 August 2026, its video). The
 * last full stop is its Help Center's, which has one sent: "SWRD, 1m long position, price hits En
 * at 54. Qty: 196. PnL: 3.38." (How to use long and short position drawing tools).
 */
export const drawingMessage = (
  symbol: string,
  interval: string,
  condition: DrawingCondition,
): string => {
  if (condition.position) {
    const place = `${alertPlace(symbol, interval)} ${drawingWord(condition)}`;
    const { qty } = condition.position;
    return `${place}, price hits {{position.level}} at {{order.price}}. Qty: ${qty}. PnL: {{PnL}}.`;
  }
  const levels = condition.fib?.levels ?? [];
  const text = levels.length === 1 ? levels[0]?.text.trim() : '';
  return text || drawingAlertText(symbol, interval, condition);
};

/**
 * An alert's title as the panel and the pop-up write it: its name, else the price or drawing
 * alert's own text, or the script and its condition.
 */
export const alertTitle = (alert: AlertDef): string => {
  const name = alert.name.trim();
  if (name) return name;
  if (alert.condition.kind === 'price') return priceAlertText(alert.symbol, alert.condition);
  if (alert.condition.kind === 'drawing') {
    return drawingAlertText(alert.symbol, alert.interval, alert.condition);
  }
  return `${alert.script?.title ?? 'Script'}: ${conditionLabel(alert.condition)}`;
};

/**
 * When an alert's events trigger it, kept between updates of its run (the script's own state is
 * rolled back on each tick; this isn't).
 */
export class TriggerState {
  /** alert() calls that triggered on a bar, by "bar time:call" (once_per_bar). */
  private readonly calls = new Set<string>();
  /** The bar an alertcondition() alert last triggered on (Once per bar). */
  private conditionBar: number | null = null;
  /** When it last triggered, ms (Once per minute). */
  private lastFired = Number.NEGATIVE_INFINITY;

  /**
   * Whether an alert() call triggers: every call (freq_all), a call's first on its bar
   * (freq_once_per_bar: "only the first time each of the alert() calls is executed during the
   * realtime bar"), or a call on the bar's closing run (freq_once_per_bar_close).
   */
  callFires(event: Pick<AlertEvent, 'call' | 'final'> & { freq: AlertFreq }, barTime: number) {
    if (event.freq === 'all') return true;
    if (event.freq === 'once_per_bar_close') return event.final;
    const key = `${barTime}:${event.call}`;
    if (this.calls.has(key)) return false;
    this.calls.add(key);
    // Bars long gone needn't be remembered.
    if (this.calls.size > 512) this.calls.delete(this.calls.values().next().value as string);
    return true;
  }

  /**
   * Whether an alertcondition() alert triggers on one run of a realtime bar where its condition is
   * `value` (Help Center, Differences between alert frequencies): Once only, the first time;
   * Once per bar, the first time on each bar; Once per bar close, on the bar's closing run; Once
   * per minute, at most once a minute. Every time is a price alert's; on a condition it reads as
   * Once per minute, which TradingView's page puts it with.
   */
  conditionFires(
    trigger: AlertTrigger,
    value: boolean,
    final: boolean,
    barTime: number,
    now: number,
  ): boolean {
    if (!value) return false;
    switch (trigger) {
      case 'once':
        return true;
      case 'close':
        return final;
      case 'bar':
        if (this.conditionBar === barTime) return false;
        this.conditionBar = barTime;
        return true;
      case 'minute':
      case 'every':
        if (now - this.lastFired < 60_000) return false;
        this.lastFired = now;
        return true;
    }
  }
}

/**
 * What one update of the live price went through: the price before it (`from`; NaN for the first
 * price seen, which has none), then the lowest and highest it traded at and where it ended. Only
 * `from` coming first and `close` last is known: the low and the high came between, in either
 * order.
 */
export interface PriceMove {
  from: number;
  low: number;
  high: number;
  close: number;
}

/**
 * Crossing Up: the price was below the value, then reached it. "The alert triggers only after the
 * price drops below $100,000 and then rises back to that level" (Help Center, Learn how to
 * configure alerts). A gap over the value counts: the price went from below to above it.
 */
export function crossedUp(move: PriceMove, value: number): boolean {
  if (move.from < value) return move.high >= value;
  // From at or above it: below it and back, which only a close at or above it shows.
  return move.low < value && move.close >= value;
}

/** Crossing Down: the price was above the value, then reached it. */
export function crossedDown(move: PriceMove, value: number): boolean {
  if (move.from > value) return move.low <= value;
  return move.high > value && move.close <= value;
}

/**
 * Whether an update meets a price alert's condition. Crossing, Crossing Up and Crossing Down are
 * moves through the value, so the first price seen meets none of them. Greater Than and Less Than
 * are where the price is: "Greater than / Less than. For example, the current BTC price is
 * $105,000. You set a Less than alert at $100,000. The notification will trigger when the BTC
 * price falls to $99,999.99" (Help Center, How to use price alerts). A price already beyond the
 * value meets them at once; TradingView doesn't say, so that's provisional (§11).
 */
export function priceConditionMet(
  condition: Pick<PriceCondition, 'operator' | 'value'>,
  move: PriceMove,
): boolean {
  const { operator, value } = condition;
  if (Number.isNaN(move.from)) {
    if (operator === 'greater_than') return move.close > value;
    if (operator === 'less_than') return move.close < value;
    return false;
  }
  switch (operator) {
    case 'crossing':
      return crossedUp(move, value) || crossedDown(move, value);
    case 'crossing_up':
      return crossedUp(move, value);
    case 'crossing_down':
      return crossedDown(move, value);
    case 'greater_than':
      return move.high > value;
    case 'less_than':
      return move.low < value;
  }
}

/**
 * Turns a live bar stream into price moves. Each update of a bar brings its close; a new high or
 * low means the price traded there since the update before. A bar's earlier highs and lows hide
 * what came back inside them, which is why price alerts watch 1-minute bars (AlertRunner): their
 * range starts afresh each minute. The first bar seen is the start: its close only, as what it
 * traded before came before the alert.
 */
export class PriceWatch {
  private last: { time: number; low: number; high: number; close: number } | null = null;

  /** The move this bar makes, or null for a bar before the latest (not the live price). */
  move(bar: Bar): PriceMove | null {
    const last = this.last;
    if (last && bar.time < last.time) return null;
    let low = bar.close;
    let high = bar.close;
    if (last && bar.time === last.time) {
      if (bar.low < last.low) low = Math.min(low, bar.low);
      if (bar.high > last.high) high = Math.max(high, bar.high);
    } else if (last) {
      // A new bar: everything it traded is new.
      low = Math.min(low, bar.low);
      high = Math.max(high, bar.high);
    }
    const same = last !== null && bar.time === last.time;
    this.last = {
      time: bar.time,
      low: same ? Math.min(last.low, bar.low) : bar.low,
      high: same ? Math.max(last.high, bar.high) : bar.high,
      close: bar.close,
    };
    return { from: last ? last.close : Number.NaN, low, high, close: bar.close };
  }
}

/**
 * When a price alert triggers, kept between the updates of its live price: Once only, the first
 * time its condition is met (the runner then stops it); Every time, each time it's met, at most
 * once a minute (EVERY_TIME_GAP_MS).
 */
export class PriceTrigger {
  private readonly condition: PriceCondition;
  private readonly every: boolean;
  private readonly watch = new PriceWatch();
  private lastFired = Number.NEGATIVE_INFINITY;

  constructor(condition: PriceCondition, trigger: AlertTrigger) {
    this.condition = condition;
    this.every = trigger === 'every';
  }

  /** Whether the alert triggers on this bar of its live stream, at `now` (ms). */
  update(bar: Bar, now: number): boolean {
    const move = this.watch.move(bar);
    if (!move || !priceConditionMet(this.condition, move)) return false;
    if (this.every && now - this.lastFired < EVERY_TIME_GAP_MS) return false;
    this.lastFired = now;
    return true;
  }
}
