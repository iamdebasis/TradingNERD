import { coeffText, formatPrice, formatValue } from '@tradingnerd/chart';
import {
  type Drawing,
  drawingsKey,
  isPositionTool,
  parseResolution,
  resolutionLabel,
  type SymbolInfo,
  symbolName,
} from '@tradingnerd/core';
import { compileCached } from '@tradingnerd/pine';
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { chartSettings, useChartSettings } from '../chart/chartSettings';
import { Dropdown } from '../chart/Dropdown';
import { useGateway } from '../data/GatewayContext';
import { ratesStore } from '../data/ratesStore';
import { useDrawings } from '../drawings/drawingStore';
import { librariesStore } from '../pine/librariesStore';
import { CloseIcon } from '../toolbar/icons';
import styles from './AlertDialog.module.css';
import {
  type AlertCondition,
  type AlertDef,
  type AlertLevel,
  type AlertTrigger,
  type ChosenLevels,
  conditionLabel,
  type DrawingCondition,
  type DrawingOperator,
  drawingAlertText,
  drawingConditionOf,
  drawingMessage,
  drawingOperators,
  drawingTitle,
  type FibAlertTool,
  isAlertTool,
  isFibAlertTool,
  isPriceOperator,
  isZoneOperator,
  levelPrice,
  levelRows,
  NO_LEVELS,
  ORDER_FILL_MESSAGE,
  offeredLevels,
  PRICE_OPERATORS,
  PRICE_TRIGGERS,
  type PriceCondition,
  positionSymbol,
  priceAlertText,
  TRIGGERS,
  takesAlert,
  takesFills,
} from './alertModel';
import { type AlertSource, conditionKey, conditionOptions, conditionsOf } from './alertSources';
import { alertStore, type NewAlert } from './alertStore';
import { readValue } from './valueText';

/** The Source drop-down's first choice: the symbol's own price (chart indicator ids are "rsi-2"). */
const PRICE_SOURCE = 'price';

/**
 * The third drop-down's first choice, a price of one's own in Value; its others are the chart's
 * drawings, by id (no drawing's id has a colon: drawingStore's ids, core's ID rule).
 */
const VALUE_TARGET = ':value';

/** The Message field's start for a condition (Pine docs, Alerts; provisional where undocumented). */
function messageFor(
  condition: AlertCondition,
  source: AlertSource | null,
  program?: readonly { message: string }[],
) {
  if (condition.kind === 'condition') {
    const message = program?.[condition.index]?.message ?? '';
    return message || condition.title;
  }
  return takesFills(condition) ? ORDER_FILL_MESSAGE : (source?.title ?? '');
}

/** The decimals a price is written with, when the symbol's own aren't known yet. */
function decimalsOf(price: number): number {
  const text = String(price);
  if (text.includes('e')) return 8;
  const dot = text.indexOf('.');
  return dot < 0 ? 0 : Math.min(8, text.length - dot - 1);
}

const roundTo = (value: number, decimals: number) => Number(value.toFixed(decimals));

/** The decimals of a drawing's points, for its levels' prices when the symbol's aren't known. */
const pointDecimals = (points: readonly { price: number }[]) =>
  Math.max(0, ...points.map((point) => decimalsOf(point.price)));

/**
 * What the "?" beside a position's condition says: how its one alert covers three levels, as
 * TradingView's Help Center has it (How to use long and short position drawing tools). Its own
 * words there aren't shown anywhere: ours (provisional, docs/SPEC.md §11 item 606).
 */
const HITS_HINT =
  'You’re notified once when the price reaches the entry, and the alert stays active. It stops when the price reaches the target or the stop.';

/** A level in a Fib alert's list: its coefficient and its price now, as its label on the chart. */
function levelLabel(
  level: AlertLevel,
  tool: FibAlertTool | null,
  on: DrawingCondition | null,
  info: SymbolInfo | null,
): string {
  const coeff = coeffText(level.coeff, false);
  if (!tool || !on) return coeff;
  const { reverse = false, log } = on.fib ?? {};
  const price = levelPrice({ tool, points: on.points, reverse, log }, level.coeff);
  const decimals = info?.pricePrecision ?? pointDecimals(on.points);
  return `${coeff} (${formatValue(price, decimals, info?.format)})`;
}

/** The levels an edited alert is on, as the dialog's fields start with them. */
function chosenLevels(condition: DrawingCondition | null): ChosenLevels {
  const [first, second] = condition?.fib?.levels ?? [];
  if (!first) return NO_LEVELS;
  if (!second) return { ...NO_LEVELS, single: first.row };
  return { ...NO_LEVELS, upper: first.row, lower: second.row };
}

/** A drawing alert's condition with other levels of its own (its drawing isn't loaded). */
function withLevels(
  condition: DrawingCondition,
  operator: DrawingOperator,
  rows: readonly number[],
): DrawingCondition | null {
  const { fib } = condition;
  if (!fib) return { ...condition, operator };
  const levels = rows.flatMap((row) => fib.levels.find((level) => level.row === row) ?? []);
  if (levels.length !== (isZoneOperator(operator) ? 2 : 1)) return null;
  return { ...condition, operator, fib: { ...fib, levels } };
}

/**
 * TradingView's Create Alert dialog (Help Center: How to set up alerts, Learn how to configure
 * alerts, How to use price alerts, Alerts on alert() function). The Condition starts with what the
 * alert is on: the symbol's price, as TradingView's does, or a script on the chart. A price alert
 * takes an operator and a Value (the current price to start with) and triggers Once only or Every
 * time; an alert on a script takes the script's condition, and an alertcondition() alert its
 * trigger. Then the alert's name, its message, and how it notifies. An alert keeps the chart's
 * symbol and timeframe, and a copy of the script and its inputs; editing an alert changes those
 * settings, never its copy. The layout is provisional until measured (§11).
 *
 * On the price, a third drop-down offers Value or one of the chart's drawings that can take an
 * alert (D6b), as TradingView's dialogs of 2025 do ("Crossing" "Trend Line"): the drawing's own
 * operators then ("Entering channel", "Inside rectangle"), its symbol and interval fixed as a
 * script's, no Value, and the triggers of an alert on a script; a vertical line's "Crossing" only
 * once (Help Center, How do I set an alert at a preset time?).
 *
 * Add alert and ⌥A open it on their drawing, which is a fixed grey box then, as TradingView's
 * dialogs of 2026 show it (its Help Center images of May, its rectangle video of August; D7b), the
 * price above it too, except on a Fib tool. A Fib tool has its level beside it, "0.5 (76,319.67)",
 * or, for a channel's operators, two rows for the zone's bounds: "Upper bound" and "Lower bound",
 * each "Fib level" and a level. An edited alert's drawing is fixed the same way.
 *
 * A Long or Short position has one condition for its three levels, fixed, with a "?" beside it, and
 * no Trigger (TradingView's blog, 28 August 2026, its video; D9a).
 */
export function CreateAlertDialog({
  symbol,
  interval,
  info,
  sources,
  editing,
  drawing,
  onClose,
}: {
  symbol: string;
  interval: string;
  /** The chart's symbol as resolved (its decimals, tick and hours), or null while it loads. */
  info: SymbolInfo | null;
  /** The chart's scripts that make alert events (alertSources). */
  sources: readonly AlertSource[];
  /** The alert edited; null for a new one. */
  editing: AlertDef | null;
  /** The drawing a new alert is on to start with (Add alert, ⌥A; D6b), or null for Value. */
  drawing: string | null;
  onClose(): void;
}) {
  const titleId = useId();
  const valueId = useId();
  const nameId = useId();
  const messageId = useId();
  const dialog = useRef<HTMLDivElement>(null);
  const gateway = useGateway();
  const editedPrice = editing?.condition.kind === 'price' ? editing.condition : null;
  const editedDrawing = editing?.condition.kind === 'drawing' ? editing.condition : null;
  const alertSymbol = editing?.symbol ?? symbol;
  // The chart's symbol details, when it's the alert's own symbol (an edited alert's may not be).
  const own = info?.id.toUpperCase() === alertSymbol.toUpperCase() ? info : null;

  // An edited alert on a script offers its own copy's conditions.
  const copy = useMemo(() => {
    if (!editing?.script) return null;
    const compiled = compileCached(editing.script.source, librariesStore.compileOptions());
    if (!compiled.ok) return null;
    return {
      conditions: conditionsOf(compiled.program),
      messages: compiled.program.alertConditions as readonly { message: string }[],
    };
  }, [editing]);
  const [sourceId, setSourceId] = useState(PRICE_SOURCE);
  // The chart's drawings that can take an alert, for a new one on the chart's symbol (D6b).
  const shown = useDrawings();
  const alertable = useMemo(
    () =>
      !editing && shown.status === 'ready' && shown.symbol === drawingsKey(symbol)
        ? shown.drawings.filter(takesAlert)
        : [],
    [editing, shown, symbol],
  );
  const [targetId, setTargetId] = useState(drawing ?? VALUE_TARGET);
  const target = alertable.find((d) => d.id === targetId) ?? null;
  // Opened on its drawing: a fixed box, not a choice, while the drawing's there.
  const fixedTarget = drawing !== null && target?.id === drawing ? target : null;
  const onDrawing = editing ? editedDrawing !== null : sourceId === PRICE_SOURCE && target !== null;
  const onPrice = editing ? editedPrice !== null : sourceId === PRICE_SOURCE && target === null;
  const onScript = !onPrice && !onDrawing;
  const fixedOn = onScript ? null : (editedDrawing ?? fixedTarget);
  const source = editing || !onScript ? null : (sources.find((s) => s.id === sourceId) ?? null);
  const conditions = editing
    ? (copy?.conditions ?? [editing.condition])
    : (source?.conditions ?? []);
  const messages = useMemo(() => {
    if (editing) return copy?.messages;
    if (!source) return undefined;
    const compiled = compileCached(source.script.source, librariesStore.compileOptions());
    return compiled.ok
      ? (compiled.program.alertConditions as readonly { message: string }[])
      : undefined;
  }, [editing, copy, source]);
  const [key, setKey] = useState(() => (editing?.script ? conditionKey(editing.condition) : ''));
  const condition = onScript
    ? (conditions.find((c) => conditionKey(c) === key) ?? conditions[0] ?? null)
    : null;

  // The operator, a price alert's or a drawing's: kept while the target has it, else the
  // target's first ("Entering channel" for a channel).
  const [operator, setOperator] = useState<DrawingOperator>(
    editedPrice?.operator ?? editedDrawing?.operator ?? 'crossing',
  );
  const tool = editedDrawing?.tool ?? (target && isAlertTool(target.tool) ? target.tool : null);
  // A Fib tool's level, or a zone's two (D7b): those shown on the drawing as it is now; an edited
  // alert's own when its drawing isn't loaded.
  const onFib = !onScript && isFibAlertTool(tool) ? tool : null;
  const live: Drawing | null =
    target ??
    (editedDrawing && shown.status === 'ready' && shown.symbol === drawingsKey(alertSymbol) && onFib
      ? (shown.drawings.find((d) => d.id === editedDrawing.drawing) ?? null)
      : null);
  const offered = onFib ? offeredLevels(live, editedDrawing?.fib?.levels) : [];
  // Its levels' prices are the ones drawn: on a logarithmic scale, based on it if it's so set.
  const { logScale } = useChartSettings();
  const rates = useSyncExternalStore(ratesStore.subscribe, ratesStore.get);
  const [chosen, setChosen] = useState(() => chosenLevels(editedDrawing));
  // A zone needs two levels: its operators are left out with one alone.
  const operators = (tool ? drawingOperators(tool) : PRICE_OPERATORS).filter(
    (op) => onFib === null || offered.length > 1 || !isZoneOperator(op.value),
  );
  const shownOperator = operators.some((op) => op.value === operator)
    ? operator
    : (operators[0]?.value ?? 'crossing');
  const onPosition = isPositionTool(tool);
  /** A tool with one condition, triggered once: its dialog has nothing to choose there. */
  const settled = tool === 'vertical-line' || onPosition;
  const zone = onFib !== null && isZoneOperator(shownOperator);
  const rows = onFib ? levelRows(live, offered, shownOperator, chosen) : [];
  const drawingCondition: DrawingCondition | null = editedDrawing
    ? live && onFib
      ? drawingConditionOf(live, shownOperator, rows, logScale)
      : withLevels(editedDrawing, shownOperator, rows)
    : target
      ? drawingConditionOf(
          target,
          shownOperator,
          onFib ? rows : undefined,
          logScale,
          own && { symbol: positionSymbol(own), rates },
        )
      : null;

  // A price alert's value, which starts at the current price.
  const [price, setPrice] = useState<number | null>(null);
  useEffect(() => {
    if (editing) return;
    return gateway.subscribeQuotes(symbol, {
      onQuote: (last) => setPrice((known) => known ?? last),
      onState: () => {},
      onError: () => {},
    });
  }, [gateway, symbol, editing]);
  const precision =
    editedPrice?.precision ?? own?.pricePrecision ?? (price === null ? 2 : decimalsOf(price));
  /**
   * What was typed in Value; null while it shows the current price. It's left as typed until the
   * field is left, or Enter, which write it as every price: "77000" as "77,000.00" (TradingView's
   * shows "4,219.715": its blog, 54525; when it groups isn't shown: provisional, §11).
   */
  const [valueText, setValueText] = useState<string | null>(
    editedPrice ? formatPrice(editedPrice.value, editedPrice.precision) : null,
  );
  const shownValue = valueText ?? (price === null ? '' : formatPrice(price, precision));
  const value = readValue(shownValue, precision);
  const valueOk = Number.isFinite(value);
  const writeValue = () => {
    if (valueText !== null && valueOk) setValueText(formatPrice(value, precision));
  };
  const priceCondition: PriceCondition | null = valueOk
    ? {
        kind: 'price',
        operator: isPriceOperator(shownOperator) ? shownOperator : 'crossing',
        value: roundTo(value, precision),
        precision,
      }
    : null;

  const [trigger, setTrigger] = useState<AlertTrigger>(editing?.trigger ?? 'once');
  // Each kind has its own triggers: one the other lacks shows as Once only, as does a vertical
  // line's, which is crossed once, and a position's, which ends at its target or its stop.
  const triggers = onPrice ? PRICE_TRIGGERS : TRIGGERS;
  const shownTrigger: AlertTrigger =
    !settled && triggers.some((t) => t.value === trigger) ? trigger : 'once';
  const [name, setName] = useState(editing?.name ?? '');
  /**
   * What was typed in Message; null while it follows the condition, as an edited alert's on the
   * price or a drawing still does when its message is the condition's own.
   */
  const [message, setMessage] = useState<string | null>(() => {
    if (!editing) return null;
    if (editedPrice && editing.message === priceAlertText(editing.symbol, editedPrice)) return null;
    if (
      editedDrawing &&
      editing.message === drawingMessage(editing.symbol, editing.interval, editedDrawing)
    ) {
      return null;
    }
    return editing.message;
  });
  const [popup, setPopup] = useState(editing?.popup ?? true);
  const [sound, setSound] = useState(editing?.sound ?? true);
  const ticker = symbolName(alertSymbol);
  const shownInterval = editing?.interval ?? interval;
  const resolution = parseResolution(shownInterval);
  const ownText = onDrawing
    ? drawingCondition
      ? drawingAlertText(alertSymbol, shownInterval, drawingCondition)
      : ''
    : priceCondition
      ? priceAlertText(alertSymbol, priceCondition)
      : '';
  const shownMessage =
    message ??
    (onScript
      ? condition
        ? messageFor(condition, source, messages)
        : ''
      : onDrawing && drawingCondition
        ? drawingMessage(alertSymbol, shownInterval, drawingCondition)
        : ownText);

  const chooseCondition = (next: string) => {
    setKey(next);
    setMessage(null);
  };
  const chooseTarget = (next: string) => {
    setTargetId(next);
    setChosen(NO_LEVELS);
    setMessage(null);
  };
  // A level's drop-down: its levels as "0.5 (76,319.67)", the zone's other bound left out, as a
  // zone needs two (what TradingView's does with one level for both isn't shown: provisional, §11).
  const levelField = (label: string, field: keyof ChosenLevels) => {
    const row = field === 'lower' ? rows[1] : rows[0];
    const other = zone ? (field === 'lower' ? rows[0] : rows[1]) : undefined;
    const on = drawingCondition ?? editedDrawing;
    return (
      <Dropdown
        label={label}
        value={row === undefined ? '' : String(row)}
        options={offered
          .filter((level) => level.row !== other)
          .map((level) => ({
            value: String(level.row),
            label: levelLabel(level, onFib, on, own),
          }))}
        // The zone keeps the other bound as shown, a first one too.
        onChange={(next) =>
          setChosen({
            ...chosen,
            ...(zone ? { upper: rows[0] ?? null, lower: rows[1] ?? null } : {}),
            [field]: Number(next),
          })
        }
      />
    );
  };
  const chooseSource = (next: string) => {
    setSourceId(next);
    setMessage(null);
    const chosen = sources.find((s) => s.id === next);
    // Each kind has its own triggers; one the other lacks goes back to Once only.
    if (next === PRICE_SOURCE) {
      if (!PRICE_TRIGGERS.some((t) => t.value === trigger)) setTrigger('once');
      return;
    }
    if (!TRIGGERS.some((t) => t.value === trigger)) setTrigger('once');
    const first = chosen?.conditions[0];
    if (first) setKey(conditionKey(first));
  };

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    dialog.current?.querySelector<HTMLElement>('button[aria-haspopup], input')?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      onCloseRef.current();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const callsOnly =
    condition !== null && (condition.kind === 'calls' || condition.kind === 'calls-only');
  const canSave = onPrice
    ? priceCondition !== null
    : onDrawing
      ? drawingCondition !== null
      : condition !== null && (editing !== null || source !== null);

  const save = () => {
    const common = {
      name: name.trim(),
      symbol: alertSymbol,
      interval: shownInterval,
      popup,
      sound,
    };
    // A stock's hours as its chart shows them; crypto trades around the clock.
    const session = editing
      ? editing.session
      : own?.schedule
        ? chartSettings.get().session
        : undefined;
    let alert: NewAlert;
    if (onDrawing) {
      // A new one takes the drawing as it is now, and follows it from there (drawingAlertSync).
      if (!drawingCondition) return;
      alert = {
        ...common,
        script: null,
        condition: drawingCondition,
        trigger: shownTrigger,
        ...(session ? { session } : {}),
        message: shownMessage,
      };
    } else if (onPrice) {
      if (!priceCondition) return;
      alert = {
        ...common,
        script: null,
        condition: priceCondition,
        trigger: shownTrigger === 'every' ? 'every' : 'once',
        ...(session ? { session } : {}),
        message: shownMessage,
      };
    } else {
      const script = editing ? editing.script : source?.script;
      if (!condition || !script) return;
      alert = {
        ...common,
        script,
        condition,
        trigger,
        message: callsOnly ? '' : shownMessage,
      };
    }
    if (editing) alertStore.update(editing.id, alert);
    else alertStore.create(alert);
    onClose();
  };

  const sourceOptions = [
    { value: PRICE_SOURCE, label: symbolName(symbol) },
    ...sources.map((s) => ({ value: s.id, label: s.title })),
  ];
  const targetOptions = [
    { value: VALUE_TARGET, label: 'Value' },
    ...alertable.map((d) => ({ value: d.id, label: drawingTitle(d) })),
  ];
  const conditionText = !onScript
    ? ownText
    : condition
      ? `${editing?.script?.title ?? source?.title ?? ''}: ${conditionLabel(condition)}`
      : '';

  return createPortal(
    <div className={styles.backdrop}>
      <div
        ref={dialog}
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className={styles.header}>
          <h2 id={titleId} className={styles.title}>
            {editing ? `Edit alert on ${ticker}` : `Create alert on ${ticker}`}
          </h2>
          <button type="button" className={styles.close} aria-label="Close" onClick={onClose}>
            <CloseIcon />
          </button>
        </header>
        <div className={styles.body}>
          <div className={styles.field}>
            <span className={styles.label}>Condition</span>
            <div className={styles.controls}>
              {editing ? (
                <div className={editedDrawing ? styles.fixedBox : styles.fixed}>
                  {editing.script?.title ?? ticker}
                </div>
              ) : fixedTarget && !isFibAlertTool(fixedTarget.tool) ? (
                <div className={styles.fixedBox}>{ticker}</div>
              ) : (
                <Dropdown
                  label="Source"
                  value={sourceId}
                  options={sourceOptions}
                  onChange={chooseSource}
                />
              )}
              {onPosition ? (
                <div className={styles.hinted}>
                  <div className={styles.fixedBox}>{operators[0]?.label}</div>
                  <span className={styles.hint} role="img" aria-label={HITS_HINT} title={HITS_HINT}>
                    ?
                  </span>
                </div>
              ) : settled ? (
                <div className={styles.fixedBox}>{operators[0]?.label}</div>
              ) : !onScript ? (
                <Dropdown
                  label="Condition"
                  value={shownOperator}
                  options={operators}
                  onChange={(next) => setOperator(next as DrawingOperator)}
                />
              ) : (
                <Dropdown
                  label="Condition"
                  value={condition ? conditionKey(condition) : ''}
                  options={conditionOptions(conditions)}
                  onChange={chooseCondition}
                />
              )}
              {fixedOn ? (
                zone ? null : (
                  <div className={styles.pair}>
                    <div className={styles.fixedBox}>{drawingTitle(fixedOn)}</div>
                    {onFib && levelField('Level', 'single')}
                  </div>
                )
              ) : !editing && sourceId === PRICE_SOURCE && alertable.length > 0 ? (
                <div className={onFib && !zone ? styles.pair : undefined}>
                  <Dropdown
                    label="Target"
                    value={target ? target.id : VALUE_TARGET}
                    options={targetOptions}
                    onChange={chooseTarget}
                  />
                  {onFib && !zone && levelField('Level', 'single')}
                </div>
              ) : null}
            </div>
          </div>
          {zone &&
            (['Upper bound', 'Lower bound'] as const).map((label) => (
              <div key={label} className={`${styles.field} ${styles.bound}`}>
                <span className={styles.label}>{label}</span>
                <div className={styles.pair}>
                  <div className={styles.fixedBox}>Fib level</div>
                  {levelField(label, label === 'Upper bound' ? 'upper' : 'lower')}
                </div>
              </div>
            ))}
          {onPrice ? (
            <div className={styles.field}>
              <label className={styles.label} htmlFor={valueId}>
                Value
              </label>
              <input
                id={valueId}
                className={styles.text}
                inputMode="decimal"
                autoComplete="off"
                spellCheck={false}
                value={shownValue}
                aria-invalid={!valueOk || undefined}
                onChange={(event) => setValueText(event.target.value)}
                onBlur={writeValue}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') writeValue();
                  // The arrow keys step it by the symbol's tick, as a number field does.
                  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
                  if (!valueOk) return;
                  event.preventDefault();
                  const tick = own?.tickSize ?? 10 ** -precision;
                  const next = value + (event.key === 'ArrowUp' ? tick : -tick);
                  setValueText(formatPrice(next, precision));
                }}
              />
            </div>
          ) : (
            <div className={styles.field}>
              <span className={styles.label}>Symbol</span>
              <div className={styles.fixed}>
                {ticker}
                {resolution ? `, ${resolutionLabel(resolution)}` : ''}
              </div>
            </div>
          )}
          {!settled && (
            <div className={styles.field}>
              <span className={styles.label}>Trigger</span>
              {!onScript || condition?.kind === 'condition' ? (
                <div className={styles.controls}>
                  <Dropdown
                    label="Trigger"
                    value={shownTrigger}
                    options={triggers}
                    onChange={(next) => setTrigger(next as AlertTrigger)}
                  />
                </div>
              ) : (
                <p className={styles.note}>
                  {condition && takesFills(condition)
                    ? 'On each order fill, and as the script’s alert() calls set'
                    : 'As the script’s alert() calls set'}
                </p>
              )}
            </div>
          )}
          <div className={styles.field}>
            <label className={styles.label} htmlFor={nameId}>
              Alert name
            </label>
            <input
              id={nameId}
              className={styles.text}
              value={name}
              placeholder={conditionText}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <div className={styles.field}>
            <label className={styles.label} htmlFor={messageId}>
              Message
            </label>
            {callsOnly ? (
              <p className={styles.note}>Each alert() call sends its own message</p>
            ) : (
              <textarea
                id={messageId}
                className={styles.textArea}
                rows={4}
                value={shownMessage}
                // Hovered, all of it: TradingView's dialog shows a cut message whole so (D7b).
                title={shownMessage}
                onChange={(event) => setMessage(event.target.value)}
              />
            )}
          </div>
          <fieldset className={styles.field}>
            <legend className={styles.label}>Notifications</legend>
            <div className={styles.checks}>
              <label className={styles.check}>
                <input
                  type="checkbox"
                  checked={popup}
                  onChange={(event) => setPopup(event.target.checked)}
                />
                Show pop-up
              </label>
              <label className={styles.check}>
                <input
                  type="checkbox"
                  checked={sound}
                  onChange={(event) => setSound(event.target.checked)}
                />
                Play sound
              </label>
            </div>
          </fieldset>
          <p className={styles.footnote}>
            {onPrice
              ? `Price alerts run in tradingNerd while it’s open, on ${ticker}’s live price whatever the chart shows.`
              : `Alerts run in tradingNerd while it’s open, on ${ticker}${
                  resolution ? ` ${resolutionLabel(resolution)}` : ''
                } whatever the chart shows.`}
          </p>
        </div>
        <footer className={styles.footer}>
          <button type="button" className={styles.secondary} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={styles.primary} disabled={!canSave} onClick={save}>
            {editing ? 'Save' : 'Create'}
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
