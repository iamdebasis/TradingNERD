import type { ChartController } from '@tradingnerd/chart';
import {
  ACCOUNT_CURRENCIES,
  type Drawing,
  MAX_QTY_PRECISION,
  positionLevels,
  positionSums,
  type RiskMode,
} from '@tradingnerd/core';
import { type ReactNode, useRef, useState } from 'react';
import { readValue } from '../alerts/valueText';
import { Dropdown, type DropdownOption } from '../chart/Dropdown';
import frame from '../indicators/IndicatorSettingsDialog.module.css';
import styles from './Drawings.module.css';
import {
  inputText,
  type PositionLevel,
  withEntry,
  withLevel,
  withPosition,
  withSetting,
  withTicks,
} from './positionInput';

/** "Default", then the values themselves: what a currency's and QTY precision's lists hold. */
const DEFAULT = 'default';
const withDefault = (values: readonly string[]): DropdownOption[] => [
  { value: DEFAULT, label: 'Default' },
  ...values.map((value) => ({ value, label: value })),
];
const CURRENCIES = withDefault(ACCOUNT_CURRENCIES);
const PRECISIONS = withDefault(Array.from({ length: MAX_QTY_PRECISION + 1 }, (_, i) => String(i)));

/**
 * A Long or Short position's Inputs tab (D9a), as TradingView's Help Center shows it (its image of
 * a Long position's, February 2026): Account size and its currency, "Default" the symbol's own; Lot
 * size; Risk, in percents of the account or in its currency; Entry price; Leverage; the profit and
 * the stop level, each by its ticks from the entry or its price, one following the other; and QTY
 * precision. A number shows on the chart as it's typed, once it can be one.
 */
export function PositionInputs({
  drawing,
  chart,
  onDrawing,
}: {
  drawing: Drawing;
  chart: ChartController | null;
  onDrawing(drawing: Drawing): void;
}) {
  const settings = drawing.style.position;
  const levels = positionLevels(drawing.points);
  const symbol = chart?.symbolPrices() ?? { tick: 0, decimals: 2, currency: '' };
  /** The position as it was when its entry's field was entered: each price typed starts from it. */
  const entryFrom = useRef(drawing);
  if (!levels) return null;
  const { target, stop } = positionSums({
    long: drawing.tool === 'long-position',
    levels,
    settings,
    tick: symbol.tick,
    rate: null,
  });
  const apply = (next: Drawing | null): boolean => {
    if (next) onDrawing(next);
    return next !== null;
  };
  const price = (value: number) => value.toFixed(symbol.decimals);
  const level = (name: string, which: PositionLevel, ticks: number) => (
    <>
      <h3 className={`${frame.section} ${styles.inputSection}`}>{name}</h3>
      <InputRow label="Ticks">
        <InputNumber
          label={`${name} ticks`}
          text={String(ticks)}
          value={ticks}
          decimals={0}
          disabled={symbol.tick === 0}
          onType={(typed) => apply(withTicks(drawing, which, typed, symbol))}
        />
      </InputRow>
      <InputRow label="Price">
        <InputNumber
          label={`${name} price`}
          text={price(levels[which])}
          value={levels[which]}
          step={symbol.tick || 1}
          decimals={symbol.decimals}
          onType={(typed) => apply(withLevel(drawing, which, typed, symbol))}
        />
      </InputRow>
    </>
  );
  return (
    <>
      <InputRow label="Account size">
        <InputNumber
          label="Account size"
          first
          text={inputText(settings.accountSize)}
          value={settings.accountSize}
          onType={(typed) => apply(withSetting(drawing, 'accountSize', typed))}
        />
        <Dropdown
          label="Account currency"
          value={settings.currency ?? DEFAULT}
          options={CURRENCIES}
          onChange={(value) =>
            onDrawing(withPosition(drawing, { currency: value === DEFAULT ? null : value }))
          }
        />
      </InputRow>
      <InputRow label="Lot size">
        <InputNumber
          label="Lot size"
          text={inputText(settings.lotSize)}
          value={settings.lotSize}
          onType={(typed) => apply(withSetting(drawing, 'lotSize', typed))}
        />
      </InputRow>
      <InputRow label="Risk">
        <InputNumber
          label="Risk"
          text={inputText(settings.risk, 2)}
          value={settings.risk}
          onType={(typed) => apply(withSetting(drawing, 'risk', typed))}
        />
        <Dropdown
          label="Risk unit"
          value={settings.riskMode}
          options={[
            { value: 'percent', label: '%' },
            { value: 'amount', label: settings.currency ?? (symbol.currency || 'Amount') },
          ]}
          onChange={(riskMode) =>
            onDrawing(withPosition(drawing, { riskMode: riskMode as RiskMode }))
          }
        />
      </InputRow>
      <InputRow label="Entry price">
        <InputNumber
          label="Entry price"
          text={price(levels.entry)}
          value={levels.entry}
          step={symbol.tick || 1}
          decimals={symbol.decimals}
          onEnter={() => {
            entryFrom.current = drawing;
          }}
          onType={(typed) => {
            const next = withEntry(entryFrom.current, typed, symbol);
            return apply(next && { ...drawing, points: next.points });
          }}
        />
      </InputRow>
      <InputRow label="Leverage">
        <InputNumber
          label="Leverage"
          text={inputText(settings.leverage, 1)}
          value={settings.leverage}
          onType={(typed) => apply(withSetting(drawing, 'leverage', typed))}
        />
      </InputRow>
      {level('Profit level', 'target', target.ticks)}
      {level('Stop level', 'stop', stop.ticks)}
      <InputRow label="QTY precision" last>
        <Dropdown
          label="QTY precision"
          value={settings.qtyPrecision === null ? DEFAULT : String(settings.qtyPrecision)}
          options={PRECISIONS}
          onChange={(value) =>
            onDrawing(
              withPosition(drawing, { qtyPrecision: value === DEFAULT ? null : Number(value) }),
            )
          }
        />
      </InputRow>
    </>
  );
}

function InputRow({
  label,
  last = false,
  children,
}: {
  label: string;
  last?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`${styles.inputRow} ${last ? styles.inputLast : ''}`}>
      <span className={frame.label}>{label}</span>
      {children}
    </div>
  );
}

/**
 * A number typed as it's kept while the field has the focus, taken each time it can be one, and
 * written as the rest are again as it's left. ↑ and ↓ move it by a `step`.
 */
function InputNumber({
  label,
  text,
  value,
  step = 1,
  decimals = 10,
  first = false,
  disabled = false,
  onEnter,
  onType,
}: {
  label: string;
  /** The number kept, as it's written. */
  text: string;
  value: number;
  step?: number;
  /** The most decimals it can have, which say what a comma in it means (`readValue`). */
  decimals?: number;
  /** The field the dialog opens on. */
  first?: boolean;
  disabled?: boolean;
  onEnter?(): void;
  /** Takes a number typed: false when it can't be one. */
  onType(value: number): boolean;
}) {
  const [draft, setDraft] = useState<{ text: string; taken: boolean } | null>(null);
  return (
    <input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      className={frame.number}
      aria-label={label}
      aria-invalid={draft !== null && !draft.taken}
      data-first={first || undefined}
      value={draft?.text ?? text}
      disabled={disabled}
      onFocus={onEnter}
      onChange={(event) => {
        const typed = event.target.value;
        const number = readValue(typed, decimals);
        setDraft({ text: typed, taken: Number.isFinite(number) && onType(number) });
      }}
      onKeyDown={(event) => {
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
        event.preventDefault();
        if (onType(value + (event.key === 'ArrowUp' ? step : -step))) setDraft(null);
      }}
      onBlur={() => setDraft(null)}
    />
  );
}
