import {
  type DrawingPoint,
  isPositionTool,
  isSessionHours,
  levelText,
  PRICE_SOURCES,
  parsePosition,
  positionAccount,
} from '@tradingnerd/core';
import { useSyncExternalStore } from 'react';
import { readJson, writeJson } from '../lib/storage';
import {
  type AlertCondition,
  type AlertDef,
  type AlertLevel,
  type AlertLogEntry,
  type AlertScript,
  type AlertStatus,
  type AlertTrigger,
  alertTitle,
  type DrawingCondition,
  type FibAlert,
  fitsTool,
  isAlertTool,
  isDrawingOperator,
  isFibAlertTool,
  isPriceAlert,
  isPriceOperator,
  isZoneOperator,
  type PositionAlert,
  type PositionSymbol,
  type PriceCondition,
  priceAlertText,
} from './alertModel';

/** Where the alerts and their log are kept: this browser's storage, as the app's own settings. */
export const ALERTS_KEY = 'tn.alerts';
export const ALERTS_LOG_KEY = 'tn.alerts.log';
/** The log keeps the latest of these (provisional: TradingView's own length isn't documented). */
export const LOG_LIMIT = 500;
/** Pop-ups shown at once; older ones close as new ones come. */
export const TOAST_LIMIT = 5;

/** A pop-up for an alert that triggered (the dialog's "Show pop-up"). */
export interface AlertToast {
  id: string;
  alert: string;
  title: string;
  symbol: string;
  message: string;
  time: number;
}

export type AlertsTab = 'alerts' | 'log';

export interface AlertsState {
  alerts: readonly AlertDef[];
  /** Newest first. */
  log: readonly AlertLogEntry[];
  toasts: readonly AlertToast[];
  /** The Alerts panel's tab. */
  tab: AlertsTab;
  /**
   * The Create Alert dialog: open, the alert it edits (null: a new one), and the drawing a new one
   * is set on (null: the chart's price or a script, as the dialog's Condition picks).
   */
  dialog: { editing: string | null; drawing: string | null } | null;
  /** Why an alert can't run, by its id (its script's error, an unknown symbol): not kept. */
  errors: Readonly<Record<string, string>>;
}

/** An alert as made in the dialog, before it has an id. */
export type NewAlert = Omit<AlertDef, 'id' | 'status' | 'created'>;

const TRIGGERS: readonly AlertTrigger[] = ['once', 'bar', 'close', 'minute'];

/** A price alert's condition read back: a known operator and a finite value. */
function readPriceCondition(raw: Partial<PriceCondition>): PriceCondition | null {
  if (!isPriceOperator(raw.operator)) return null;
  if (typeof raw.value !== 'number' || !Number.isFinite(raw.value)) return null;
  const precision =
    typeof raw.precision === 'number' && Number.isInteger(raw.precision)
      ? Math.min(10, Math.max(0, raw.precision))
      : 2;
  return { kind: 'price', operator: raw.operator, value: raw.value, precision };
}

/** A drawing's id as the drawings' file keeps them. */
const DRAWING_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** A Fib alert's levels read back: as many as its operator needs, each on a row of its own. */
function readFib(raw: unknown, count: number): FibAlert | null {
  const { levels, reverse, log } = (raw ?? {}) as Partial<FibAlert>;
  if (!Array.isArray(levels) || levels.length !== count) return null;
  const read: AlertLevel[] = [];
  for (const level of levels as (Partial<AlertLevel> | null)[]) {
    const { row, coeff, text } = level ?? {};
    if (typeof row !== 'number' || !Number.isInteger(row) || row < 0) return null;
    if (typeof coeff !== 'number' || !Number.isFinite(coeff)) return null;
    if (read.some((known) => known.row === row)) return null;
    read.push({ row, coeff, text: typeof text === 'string' ? levelText(text) : '' });
  }
  // Alerts saved before D7f have no `log`: their levels were even in price.
  return { levels: read, reverse: reverse === true, ...(log === true ? { log } : {}) };
}

/** A position alert's account, symbol, Qty and state read back; null without the symbol's. */
function readPosition(raw: unknown): PositionAlert | null {
  const { account, symbol, qty, entered } = (raw ?? {}) as Partial<PositionAlert>;
  const { tick, currency, shares } = (symbol ?? {}) as Partial<PositionSymbol>;
  if (typeof tick !== 'number' || !Number.isFinite(tick) || typeof currency !== 'string') {
    return null;
  }
  return {
    account: positionAccount(parsePosition(account)),
    symbol: { tick, currency, shares: shares === true },
    qty: typeof qty === 'string' ? qty : '',
    ...(entered === true ? { entered } : {}),
  };
}

/** An alert that starts afresh: a position's looks for its entry again. */
function startedAfresh(alert: AlertDef): AlertDef {
  const { condition } = alert;
  if (condition.kind !== 'drawing' || !condition.position?.entered) return alert;
  const { entered: _, ...position } = condition.position;
  return { ...alert, condition: { ...condition, position } };
}

/**
 * A drawing alert's condition read back: a known tool and one of its operators, as many finite
 * points as the tool has, a Fib tool's levels, a position's account and an Anchored VWAP's Source. Alerts saved before D7b
 * kept the drawing's own name too, which their words no longer use.
 */
function readDrawingCondition(raw: Partial<DrawingCondition>): DrawingCondition | null {
  const { tool, operator } = raw;
  if (!isAlertTool(tool) || !isDrawingOperator(tool, operator)) return null;
  if (typeof raw.drawing !== 'string' || !DRAWING_ID.test(raw.drawing)) return null;
  if (!Array.isArray(raw.points)) return null;
  const points: DrawingPoint[] = raw.points.map((p: Partial<DrawingPoint> | null) => ({
    time: typeof p?.time === 'number' ? p.time : Number.NaN,
    price: typeof p?.price === 'number' ? p.price : Number.NaN,
  }));
  if (!fitsTool(tool, points)) return null;
  const condition: DrawingCondition = {
    kind: 'drawing',
    drawing: raw.drawing,
    tool,
    operator,
    points,
  };
  if (isPositionTool(tool)) {
    const position = readPosition(raw.position);
    return position && { ...condition, position };
  }
  if (tool === 'anchored-vwap') {
    const source = PRICE_SOURCES.find((known) => known === raw.source);
    return source ? { ...condition, source } : null;
  }
  if (!isFibAlertTool(tool)) return condition;
  const fib = readFib(raw.fib, isZoneOperator(operator) ? 2 : 1);
  return fib && { ...condition, fib };
}

/** An alert read back from storage: only well-formed ones are kept. */
function readAlert(raw: unknown): AlertDef | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Partial<AlertDef>;
  const script = a.script as Partial<AlertScript> | null | undefined;
  const condition = a.condition as Partial<AlertCondition> | undefined;
  const kinds = ['calls', 'fills-calls', 'fills', 'calls-only', 'condition'];
  if (typeof a.id !== 'string' || typeof a.symbol !== 'string' || typeof a.interval !== 'string') {
    return null;
  }
  const common = {
    id: a.id,
    name: typeof a.name === 'string' ? a.name : '',
    symbol: a.symbol,
    interval: a.interval,
    message: typeof a.message === 'string' ? a.message : '',
    popup: a.popup !== false,
    sound: a.sound !== false,
    status:
      a.status === 'stopped' || a.status === 'triggered' ? a.status : ('active' as AlertStatus),
    created: typeof a.created === 'number' ? a.created : 0,
  };
  if (condition?.kind === 'price') {
    const price = readPriceCondition(condition as Partial<PriceCondition>);
    if (!price) return null;
    const own = priceAlertText(a.symbol, price);
    return {
      ...common,
      // Its own text, kept before prices had commas ("BTCUSDT Crossing 100000.00": to 27 December
      // 2026), still follows the condition.
      message: common.message === own.replaceAll(',', '') ? own : common.message,
      script: null,
      condition: price,
      trigger: a.trigger === 'every' ? 'every' : 'once',
      ...(isSessionHours(a.session) ? { session: a.session } : {}),
    };
  }
  if (condition?.kind === 'drawing') {
    const drawing = readDrawingCondition(condition as Partial<DrawingCondition>);
    if (!drawing) return null;
    const trigger = TRIGGERS.includes(a.trigger as AlertTrigger)
      ? (a.trigger as AlertTrigger)
      : 'once';
    return {
      ...common,
      script: null,
      condition: drawing,
      // A vertical line's alert triggers once, when the line is crossed, and a position's ends at
      // its target or its stop: their dialogs have no Trigger.
      trigger: drawing.tool === 'vertical-line' || drawing.position ? 'once' : trigger,
      ...(isSessionHours(a.session) ? { session: a.session } : {}),
    };
  }
  if (
    !script ||
    typeof script.source !== 'string' ||
    !condition ||
    !kinds.includes(String(condition.kind))
  ) {
    return null;
  }
  return {
    ...common,
    script: {
      title: typeof script.title === 'string' ? script.title : 'Script',
      source: script.source,
      inputs: script.inputs && typeof script.inputs === 'object' ? script.inputs : {},
    },
    condition: condition as AlertCondition,
    trigger: TRIGGERS.includes(a.trigger as AlertTrigger) ? (a.trigger as AlertTrigger) : 'bar',
  };
}

function readLog(raw: unknown): AlertLogEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (e): e is AlertLogEntry =>
        !!e &&
        typeof e === 'object' &&
        typeof (e as AlertLogEntry).id === 'string' &&
        typeof (e as AlertLogEntry).message === 'string' &&
        typeof (e as AlertLogEntry).time === 'number',
    )
    .slice(0, LOG_LIMIT);
}

let counter = 0;
const newId = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${(++counter).toString(36)}`;

/**
 * The alerts (the Alerts panel's list), their log, the pop-ups showing, and the Create Alert
 * dialog's state. The list and the log survive a reload; the runner (AlertRunner) reads the list
 * and reports here what triggered.
 */
export class AlertStore {
  private value: AlertsState;
  private readonly listeners = new Set<() => void>();
  private readonly persist: boolean;

  constructor(persist = true) {
    this.persist = persist;
    const stored = persist ? readJson(ALERTS_KEY) : null;
    this.value = {
      alerts: Array.isArray(stored)
        ? stored.map(readAlert).filter((a): a is AlertDef => a !== null)
        : [],
      log: persist ? readLog(readJson(ALERTS_LOG_KEY)) : [],
      toasts: [],
      tab: 'alerts',
      dialog: null,
      errors: {},
    };
  }

  get = (): AlertsState => this.value;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  find(id: string): AlertDef | undefined {
    return this.value.alerts.find((alert) => alert.id === id);
  }

  openDialog(editing: string | null = null, drawing: string | null = null): void {
    this.commit({ ...this.value, dialog: { editing, drawing } });
  }

  closeDialog(): void {
    if (this.value.dialog) this.commit({ ...this.value, dialog: null });
  }

  setTab(tab: AlertsTab): void {
    if (tab !== this.value.tab) this.commit({ ...this.value, tab });
  }

  create(alert: NewAlert, now = Date.now()): AlertDef {
    const made: AlertDef = { ...alert, id: newId('alert'), status: 'active', created: now };
    this.commitAlerts([...this.value.alerts, made]);
    return made;
  }

  /** An edited alert starts again, active, with its new settings. */
  update(id: string, alert: NewAlert): void {
    this.commitAlerts(
      this.value.alerts.map((a) => {
        if (a.id !== id) return a;
        const next: AlertDef = { ...a, ...alert, status: 'active' };
        return a.status === 'active' ? next : startedAfresh(next);
      }),
    );
  }

  remove(id: string): void {
    this.commitAlerts(this.value.alerts.filter((a) => a.id !== id));
  }

  /**
   * The list as its drawings' edits leave it (drawingAlertSync): alerts following their drawing,
   * or gone with it. Kept as given; the runner restarts those whose condition changed.
   */
  setAlerts(alerts: readonly AlertDef[]): void {
    if (alerts !== this.value.alerts) this.commitAlerts(alerts);
  }

  stop(id: string): void {
    this.setStatus(id, 'stopped');
  }

  restart(id: string): void {
    this.commitAlerts(
      this.value.alerts.map((a) =>
        a.id === id ? startedAfresh({ ...a, status: 'active' as const }) : a,
      ),
    );
  }

  /**
   * An alert triggered: a log entry, a pop-up when it asks for one, and "Once only" stops it
   * ("Stopped — Triggered"). Returns the log entry; a price alert's has no timeframe, as it
   * triggers regardless of the interval. `goesOn`: a position's entry, after which its alert stays
   * active for its target and its stop (D9a); that's kept, so a reload doesn't tell it twice.
   */
  fire(alert: AlertDef, message: string, time: number, goesOn = false): AlertLogEntry {
    const title = alertTitle(alert);
    const price = isPriceAlert(alert);
    const entry: AlertLogEntry = {
      id: newId('log'),
      alert: alert.id,
      name: title,
      symbol: alert.symbol,
      interval: price ? '' : alert.interval,
      message,
      time,
    };
    const log = [entry, ...this.value.log].slice(0, LOG_LIMIT);
    const toasts = alert.popup
      ? [
          ...this.value.toasts,
          { id: entry.id, alert: alert.id, title, symbol: alert.symbol, message, time },
        ].slice(-TOAST_LIMIT)
      : this.value.toasts;
    // alert() calls and order fills set no trigger of their own here.
    const kind = alert.condition.kind;
    const once = (kind === 'condition' || kind === 'drawing' || price) && alert.trigger === 'once';
    const after = (a: AlertDef): AlertDef => {
      if (a.id !== alert.id) return a;
      if (!goesOn) return { ...a, status: 'triggered' };
      const { condition } = a;
      if (condition.kind !== 'drawing' || !condition.position) return a;
      const position: PositionAlert = { ...condition.position, entered: true };
      return { ...a, condition: { ...condition, position } };
    };
    const alerts = once ? this.value.alerts.map(after) : this.value.alerts;
    if (this.persist) {
      writeJson(ALERTS_LOG_KEY, log);
      if (once) writeJson(ALERTS_KEY, alerts);
    }
    this.commit({ ...this.value, log, toasts, alerts });
    return entry;
  }

  /** The runner's word on an alert: why it can't run, or null once it runs. */
  setError(id: string, message: string | null): void {
    const known = this.value.errors[id];
    if ((known ?? null) === message) return;
    const errors = { ...this.value.errors };
    if (message === null) delete errors[id];
    else errors[id] = message;
    this.commit({ ...this.value, errors });
  }

  dismissToast(id: string): void {
    this.commit({ ...this.value, toasts: this.value.toasts.filter((t) => t.id !== id) });
  }

  clearLog(): void {
    if (this.persist) writeJson(ALERTS_LOG_KEY, []);
    this.commit({ ...this.value, log: [] });
  }

  private setStatus(id: string, status: AlertDef['status']): void {
    this.commitAlerts(this.value.alerts.map((a) => (a.id === id ? { ...a, status } : a)));
  }

  private commitAlerts(alerts: readonly AlertDef[]): void {
    if (this.persist) writeJson(ALERTS_KEY, alerts);
    this.commit({ ...this.value, alerts });
  }

  /**
   * The new state, then its listeners. A change is saved before this: the runner hears of it at
   * once (AlertsHost), and an alert it triggers then saves a newer state, which a save after this
   * call would undo (the real check of 2026-12-23, D6b).
   */
  private commit(next: AlertsState): void {
    this.value = next;
    for (const listener of this.listeners) listener();
  }
}

export const alertStore = new AlertStore();

export function useAlerts(): AlertsState {
  return useSyncExternalStore(alertStore.subscribe, alertStore.get, alertStore.get);
}
