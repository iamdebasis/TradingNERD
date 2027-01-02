import { UNKNOWN_NUMBER } from '@tradingnerd/chart';
import {
  type Drawing,
  drawingsKey,
  type ExchangeRates,
  isPositionTool,
  positionAccount,
} from '@tradingnerd/core';
import {
  type AlertDef,
  type DrawingCondition,
  drawingMessage,
  type FibAlert,
  fibBasis,
  fitsTool,
  isAlertTool,
  type PositionAlert,
  positionAlert,
} from './alertModel';

/** The alert store, as the alerts on drawings are kept in step with it. */
export interface AlertList {
  get(): { readonly alerts: readonly AlertDef[] };
  setAlerts(alerts: readonly AlertDef[]): void;
}

type OnDrawing = AlertDef & { condition: DrawingCondition };

const onDrawing = (alert: AlertDef): alert is OnDrawing => alert.condition.kind === 'drawing';

/**
 * Keeps the alerts on drawings in step with their drawings (D6b), from the drawing store's kept
 * lists (DrawingStore.onKept):
 *
 * - an edited drawing's alerts follow it: "Adjust the box, and the alert follows" (TradingView's
 *   blog, Rectangle alerts now support Greater than and Less than conditions, 21 August 2026),
 *   and a Fib tool's "move with the tool whenever you reposition it or change its settings" (its
 *   blog of 27 May 2026; D7b), as they do when the price scale turns logarithmic or back under a
 *   tool with "Fib levels based on log scale" (scaleChanged, D7f). The runner starts each afresh
 *   on its new shape. A position's follows its levels and its account ("Move the drawing or edit
 *   its levels — the alert automatically restarts with the updated values", its blog, 28 August
 *   2026; D9a), and goes on as the other tool's when it's reversed (ours: no source says). An
 *   Anchored VWAP's follows its anchor and its Source (D9c);
 * - a removed drawing's go with it: "Alerts set on the drawings will be removed too" (Help
 *   Center, How can I remove all drawings & indicators from the chart?). Removed on the chart,
 *   they're held while it shows the symbol, so undo brings them back with their drawing;
 *   removed from another symbol (Manage layout drawings), they go for good, as its drawings do
 *   ("drawings removed from a symbol that isn't open on the chart can't be restored with undo").
 *
 * A drawing is removed when it was there the last time its symbol's drawings were kept and isn't
 * now: a load never removes alerts (their drawings may be another tab's, or not saved yet).
 * Whether undo brings a removed drawing's alerts back in TradingView isn't documented:
 * provisional (docs/SPEC.md §11).
 */
export class DrawingAlertSync {
  private readonly alerts: AlertList;
  /** Whether the chart's price scale is logarithmic now. */
  private readonly isLog: () => boolean;
  /** What currencies are worth now, for a position's Qty (D9a). */
  private readonly rates: () => ExchangeRates | null;
  /** The symbol whose drawings were last kept, and their ids then. */
  private symbol: string | null = null;
  private ids = new Set<string>();
  /** That symbol and its drawings, as last kept. */
  private last: { symbol: string; drawings: readonly Drawing[] } | null = null;
  /** Alerts whose drawing was removed on the chart, by its id, as they were. */
  private readonly held = new Map<string, OnDrawing[]>();

  constructor(
    alerts: AlertList,
    isLog: () => boolean = () => false,
    rates: () => ExchangeRates | null = () => null,
  ) {
    this.alerts = alerts;
    this.isLog = isLog;
    this.rates = rates;
  }

  /**
   * The currencies' rates came in: a position's alert whose Qty couldn't be worked out before has
   * it now, on any symbol.
   */
  ratesChanged = (): void => {
    const rates = this.rates();
    if (!rates) return;
    let changed = false;
    const list = this.alerts.get().alerts.map((alert) => {
      if (!onDrawing(alert)) return alert;
      const { condition } = alert;
      const { position } = condition;
      if (position?.qty !== UNKNOWN_NUMBER) return alert;
      const { qty } = positionAlert(condition, position.account, {
        symbol: position.symbol,
        rates,
      });
      if (qty === UNKNOWN_NUMBER) return alert;
      changed = true;
      return withCondition(alert, { ...condition, position: { ...position, qty } });
    });
    if (changed) this.alerts.setAlerts(list);
  };

  /**
   * The chart's price scale turned logarithmic, or back: the alerts on the chart's drawings follow
   * their levels as they're drawn now. Another symbol's follow when it's next on the chart.
   */
  scaleChanged = (): void => {
    if (this.last) this.kept(this.last.symbol, this.last.drawings, true);
  };

  /** A symbol's drawings as they're kept: once loaded (`loaded`), then after each change. */
  kept = (symbol: string, drawings: readonly Drawing[], loaded: boolean): void => {
    const key = drawingsKey(symbol);
    if (key !== this.symbol) {
      // Another symbol: its undo starts afresh, so what was held is gone.
      this.symbol = key;
      this.ids = new Set();
      this.held.clear();
    }
    this.last = { symbol, drawings };
    const log = this.isLog();
    const byId = new Map(drawings.map((drawing) => [drawing.id, drawing]));
    let list: AlertDef[] = [];
    let changed = false;
    for (const alert of this.alerts.get().alerts) {
      if (!onDrawing(alert) || drawingsKey(alert.symbol) !== key) {
        list.push(alert);
        continue;
      }
      const id = alert.condition.drawing;
      const drawing = byId.get(id);
      if (drawing) {
        const next = follow(alert, drawing, log, this.rates);
        if (next !== alert) changed = true;
        if (next) list.push(next);
        continue;
      }
      if (loaded || !this.ids.has(id)) {
        list.push(alert);
        continue;
      }
      // Its drawing was removed on the chart: held for undo.
      this.held.set(id, [...(this.held.get(id) ?? []), alert]);
      changed = true;
    }
    // Undo or redo brought a drawing back: its alerts with it, on its shape now, in their place.
    for (const [id, held] of [...this.held]) {
      const drawing = byId.get(id);
      if (!drawing) continue;
      this.held.delete(id);
      for (const alert of held) {
        const next = follow(alert, drawing, log, this.rates);
        if (!next) continue;
        list = placed(list, next);
        changed = true;
      }
    }
    this.ids = new Set(byId.keys());
    if (changed) this.alerts.setAlerts(list);
  };

  /** Drawings removed from a symbol not on the chart (null: every one): their alerts go too. */
  removedOn = (symbol: string, ids: readonly string[] | null): void => {
    const key = drawingsKey(symbol);
    const going = ids ? new Set(ids) : null;
    const gone = (alert: AlertDef) =>
      onDrawing(alert) &&
      drawingsKey(alert.symbol) === key &&
      (going === null || going.has(alert.condition.drawing));
    const before = this.alerts.get().alerts;
    const list = before.filter((alert) => !gone(alert));
    if (list.length !== before.length) this.alerts.setAlerts(list);
    if (key !== this.symbol) return;
    for (const id of [...this.held.keys()])
      if (going === null || going.has(id)) this.held.delete(id);
  };
}

/**
 * A Fib alert's levels as its drawing has them now, each on its own row: hidden ones too, as an
 * alert goes on when its level is hidden or removed (no source shows what TradingView does:
 * provisional, docs/SPEC.md §11). A row the drawing no longer has is kept as it was. The same
 * object when nothing changed.
 */
function followLevels(fib: FibAlert, drawing: Drawing, logScale: boolean): FibAlert {
  const basis = fibBasis(drawing, logScale);
  let changed = basis.reverse !== fib.reverse || basis.log !== fib.log;
  const levels = fib.levels.map((level) => {
    const now = drawing.style.levels[level.row];
    if (!now || (now.coeff === level.coeff && now.text === level.text)) return level;
    changed = true;
    return { row: level.row, coeff: now.coeff, text: now.text };
  });
  return changed ? { levels, ...basis } : fib;
}

/**
 * A position's alert as its drawing has it now: the same object while neither its box (`still`) nor
 * its account changed. Its Qty is worked out again; its entry is looked for again only when the box
 * moved.
 */
function followPosition(
  position: PositionAlert,
  drawing: Drawing,
  still: boolean,
  rates: () => ExchangeRates | null,
): PositionAlert {
  const account = positionAccount(drawing.style.position);
  const known = Object.entries(position.account) as [keyof typeof account, unknown][];
  if (still && known.every(([key, value]) => account[key] === value)) return position;
  const next = positionAlert(drawing, account, { symbol: position.symbol, rates: rates() });
  return still && position.entered ? { ...next, entered: true } : next;
}

/**
 * An alert on its drawing as the drawing is now: the same alert when nothing it runs on changed,
 * null when the drawing can no longer take it (it isn't on the price pane, say).
 */
function follow(
  alert: OnDrawing,
  drawing: Drawing,
  logScale: boolean,
  rates: () => ExchangeRates | null,
): OnDrawing | null {
  const c = alert.condition;
  const { tool } = drawing;
  // Reversed, a long position is a short one, and still the same trade's drawing.
  const reversed = isPositionTool(tool) && isPositionTool(c.tool) && tool !== c.tool;
  if (drawing.pane !== null || !isAlertTool(tool) || (tool !== c.tool && !reversed)) return null;
  const points = drawing.points.map((p) => ({ time: p.time, price: p.price }));
  if (!fitsTool(tool, points)) return null;
  const still =
    !reversed &&
    c.points.length === points.length &&
    c.points.every((p, i) => p.time === points[i]?.time && p.price === points[i]?.price);
  const fib = c.fib && followLevels(c.fib, drawing, logScale);
  const position = c.position && followPosition(c.position, drawing, still, rates);
  const source = c.source && (drawing.style.vwap?.source ?? c.source);
  if (still && fib === c.fib && position === c.position && source === c.source) return alert;
  return withCondition(alert, {
    ...c,
    tool,
    points,
    ...(fib ? { fib } : {}),
    ...(position ? { position } : {}),
    ...(source ? { source } : {}),
  });
}

/**
 * An alert with its condition as it is now. A message that still is the alert's own follows too, so
 * it never names a level the alert is no longer on; one typed stays as typed.
 */
function withCondition(alert: OnDrawing, condition: DrawingCondition): OnDrawing {
  const own = alert.message === drawingMessage(alert.symbol, alert.interval, alert.condition);
  const message = own ? drawingMessage(alert.symbol, alert.interval, condition) : alert.message;
  return { ...alert, condition, message };
}

/** The list with an alert put back where it was: before the first one made after it. */
function placed(list: AlertDef[], alert: AlertDef): AlertDef[] {
  const at = list.findIndex((a) => a.created > alert.created);
  return at < 0 ? [...list, alert] : [...list.slice(0, at), alert, ...list.slice(at)];
}
