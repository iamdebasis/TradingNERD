import {
  type ChartController,
  type ChartIndicator,
  formatIndicatorValue,
  NO_VALUE,
} from '@tradingnerd/chart';
import { displayFormat, type PlotSpec, type SymbolContext, styleOf } from '@tradingnerd/indicators';
import { type MouseEvent as ReactMouseEvent, useLayoutEffect } from 'react';
import { BUILTIN_CODE, definitionOf } from './definitions';
import styles from './IndicatorLegend.module.css';
import {
  CodeIcon,
  ErrorIcon,
  EyeCrossedIcon,
  EyeIcon,
  FoldIcon,
  GearIcon,
  MoreIcon,
  TrashIcon,
} from './icons';

/** No script waiting. */
const NONE: ReadonlySet<string> = new Set();

/** What a row's buttons do. */
export interface RowActions {
  onHide(id: string, hidden: boolean): void;
  onSettings(id: string): void;
  onRemove(id: string): void;
  /** Its code in the Pine Editor: a script's, or a built-in's own (Source code, { }). */
  onSource(id: string): void;
  /** Its menu, by the "…" or a right-click on the row (docs/SPEC.md §4.47). */
  onMore(id: string, event: ReactMouseEvent<HTMLElement>): void;
}

/** Whether an indicator has code to show: a script, or a built-in whose code we have. */
export const hasSource = (indicator: ChartIndicator) =>
  indicator.kind === 'script' || BUILTIN_CODE[indicator.kind] !== undefined;

/** One row's value elements: a span per plot (null for a plot the legend doesn't show). */
interface RowValues {
  indicator: ChartIndicator;
  spans: (HTMLSpanElement | null)[];
}

/**
 * The legend rows' values, updated imperatively like the OHLC legend: on each cursor move and
 * live tick, every row shows its indicator's values on the bar the legend shows.
 */
export class LegendValues {
  chart: ChartController | null = null;
  /** Whether the chart's symbol has real volume: Volume shows "n/a" otherwise. */
  hasVolume = true;
  /** Decimals the chart writes prices with: a script's inherited format. */
  priceDecimals = 2;
  private readonly rows = new Map<string, RowValues>();
  private index: number | null = null;

  /** A row's value spans, as rendered; null when it goes. */
  register(id: string, row: RowValues | null): void {
    if (row) this.rows.set(id, row);
    else this.rows.delete(id);
  }

  /** Each row's values on bar `index`. */
  show(index: number): void {
    this.index = index;
    const { chart } = this;
    if (!chart) return;
    for (const { id, values, growing, colors } of chart.indicatorValues(index)) {
      const row = this.rows.get(id);
      if (!row) continue;
      const { indicator, spans } = row;
      const definition = definitionOf(indicator, this.priceDecimals);
      const format = displayFormat(definition.format, indicator.settings.display.precision);
      definition.plots.forEach((plot, p) => {
        const span = spans[p];
        if (!span) return;
        // A candle's high, low and close are written in their candles' color.
        const style = styleOf(indicator.settings, ownerOf(definition.plots, plot));
        const noVolume = definition.kind === 'volume' && !this.hasVolume;
        const text = noVolume ? 'n/a' : formatIndicatorValue(values[p] ?? Number.NaN, format);
        if (span.textContent !== text) span.textContent = text;
        // A script's plot shows its bar's color; columns colored by direction theirs; lines
        // their own.
        const color =
          colors[p] ??
          (plot.kind === 'columns' && !growing ? (style.fallingColor ?? style.color) : style.color);
        if (color && span.style.color !== color) span.style.color = color;
      });
    }
  }

  /** Shows the last bar shown again, e.g. after rows changed. */
  refresh(): void {
    if (this.index !== null) this.show(this.index);
  }
}

/** The plot a value belongs to: a candle's high, low or close to its candles, else itself. */
function ownerOf(plots: readonly PlotSpec[], plot: PlotSpec): PlotSpec {
  return plot.partOf ? (plots.find((spec) => spec.id === plot.partOf) ?? plot) : plot;
}

/**
 * The plots a row shows values for: the ones these inputs have and the style shows, unless the
 * Style tab's "Values in status line" is off. A plotcandle shows its open, high, low and close,
 * one after another (the Pine manual's figures of it).
 */
function shownPlots(indicator: ChartIndicator): boolean[] {
  const definition = definitionOf(indicator);
  const { inputs, display } = indicator.settings;
  return definition.plots.map((plot) => {
    const owner = ownerOf(definition.plots, plot);
    return (
      display.statusValues &&
      (plot.shownWhen?.(inputs) ?? true) &&
      styleOf(indicator.settings, owner).visible &&
      // A script's plot shows in the status line only with display.status_line.
      (owner.look === undefined || (owner.look.display & 4) !== 0)
    );
  });
}

/**
 * One indicator's legend row, as TradingView's (docs/reference/01-chart-layout.png): its name and
 * the inputs it shows, dimmer ("RSI 14 close", "Vol · XRP"; the user's screenshot of 27 October),
 * its values in their plots' colors, and on hover its Hide, Settings, Source code and Remove
 * buttons and More (…), its menu, which a right-click on the row opens too (its Help Center,
 * 43000482922). The Style tab can leave out its inputs and its values. A hidden indicator keeps
 * its row: the title dimmed, no values, and a crossed-out eye that shows it again. A double-click
 * on the title opens its settings.
 */
export function IndicatorRow({
  indicator,
  symbol,
  values,
  actions,
  error,
  loading = false,
  menuFor = null,
}: {
  indicator: ChartIndicator;
  symbol: SymbolContext;
  values: LegendValues;
  actions: RowActions;
  /** What stopped a script, if something did: it draws nothing and says why. */
  error?: string | undefined;
  /** A script waiting for its requests' data (docs/SPEC.md §6.18): it draws nothing yet. */
  loading?: boolean;
  /** The indicator whose menu is open: its row keeps its buttons. */
  menuFor?: string | null | undefined;
}) {
  const definition = definitionOf(indicator);
  const name = definition.legendName(symbol);
  const inputs = indicator.settings.display.statusInputs
    ? definition.legendInputs(indicator.settings.inputs)
    : '';
  const shown = shownPlots(indicator);
  const spans: (HTMLSpanElement | null)[] = definition.plots.map(() => null);

  useLayoutEffect(() => {
    values.register(indicator.id, indicator.hidden ? null : { indicator, spans });
    values.refresh();
    return () => values.register(indicator.id, null);
  });

  const menuOpen = menuFor === indicator.id;
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: its "…" opens the same menu
    <div
      className={styles.row}
      data-hidden={indicator.hidden || undefined}
      data-indicator={indicator.id}
      data-menu={menuOpen || undefined}
      onContextMenu={(event) => actions.onMore(indicator.id, event)}
    >
      <button
        type="button"
        className={styles.title}
        title={definition.name}
        onDoubleClick={() => actions.onSettings(indicator.id)}
      >
        {name}
        {inputs !== '' && (
          <>
            {' '}
            <span className={styles.inputs}>{inputs}</span>
          </>
        )}
      </button>
      {error !== undefined && !indicator.hidden ? (
        <span className={styles.error} role="img" aria-label={`Error: ${error}`} title={error}>
          <ErrorIcon />
        </span>
      ) : loading && !indicator.hidden ? (
        <span className={styles.loading} role="status" aria-label="Loading" title="Loading" />
      ) : indicator.hidden ? (
        <button
          type="button"
          className={styles.hiddenEye}
          aria-label="Show"
          title="Show"
          onClick={() => actions.onHide(indicator.id, false)}
        >
          <EyeCrossedIcon />
        </button>
      ) : (
        definition.plots.map((plot, p) =>
          shown[p] ? (
            <span
              key={plot.id}
              ref={(element) => {
                spans[p] = element;
              }}
              className={styles.value}
              data-plot={plot.id}
            >
              {NO_VALUE}
            </span>
          ) : null,
        )
      )}
      <span className={styles.buttons}>
        {!indicator.hidden && (
          <button
            type="button"
            className={styles.button}
            aria-label="Hide"
            title="Hide"
            onClick={() => actions.onHide(indicator.id, true)}
          >
            <EyeIcon />
          </button>
        )}
        <button
          type="button"
          className={styles.button}
          aria-label="Settings"
          title="Settings"
          onClick={() => actions.onSettings(indicator.id)}
        >
          <GearIcon />
        </button>
        {hasSource(indicator) && (
          <button
            type="button"
            className={styles.button}
            aria-label="Source code"
            title="Source code"
            onClick={() => actions.onSource(indicator.id)}
          >
            <CodeIcon />
          </button>
        )}
        <button
          type="button"
          className={styles.button}
          aria-label="Remove"
          title="Remove"
          onClick={() => actions.onRemove(indicator.id)}
        >
          <TrashIcon />
        </button>
        <button
          type="button"
          className={styles.button}
          aria-label="More"
          title="More"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={(event) => actions.onMore(indicator.id, event)}
        >
          <MoreIcon />
        </button>
      </span>
    </div>
  );
}

/** The price pane's indicator rows, under Sell and Buy, and the arrow that folds them. */
export function PriceLegendRows({
  indicators,
  folded,
  onFold,
  errors,
  waiting = NONE,
  ...row
}: {
  indicators: readonly ChartIndicator[];
  folded: boolean;
  onFold(folded: boolean): void;
  symbol: SymbolContext;
  values: LegendValues;
  actions: RowActions;
  errors: ReadonlyMap<string, string>;
  /** The scripts waiting for their requests' data. */
  waiting?: ReadonlySet<string>;
  menuFor?: string | null;
}) {
  if (indicators.length === 0) return null;
  return (
    <div className={styles.rows} data-field="indicators">
      {!folded &&
        indicators.map((indicator) => (
          <IndicatorRow
            key={indicator.id}
            indicator={indicator}
            error={errors.get(indicator.id)}
            loading={waiting.has(indicator.id)}
            {...row}
          />
        ))}
      <button
        type="button"
        className={styles.fold}
        aria-label={folded ? 'Show indicators legend' : 'Hide indicators legend'}
        aria-expanded={!folded}
        onClick={() => onFold(!folded)}
      >
        <FoldIcon folded={folded} />
      </button>
    </div>
  );
}

/** An indicator pane's place in the chart (ChartController.paneLayout). */
export interface PaneBox {
  top: number;
  height: number;
  indicator: string | null;
}

/** Each indicator pane's legend, at the pane's top-left. */
export function PaneLegends({
  panes,
  indicators,
  errors,
  waiting = NONE,
  ...row
}: {
  panes: readonly PaneBox[];
  indicators: readonly ChartIndicator[];
  symbol: SymbolContext;
  values: LegendValues;
  actions: RowActions;
  errors: ReadonlyMap<string, string>;
  waiting?: ReadonlySet<string>;
  menuFor?: string | null;
}) {
  return (
    <>
      {panes.map((pane) => {
        const indicator = indicators.find((item) => item.id === pane.indicator);
        if (!indicator) return null;
        return (
          <div
            key={indicator.id}
            className={styles.paneLegend}
            style={{ top: pane.top }}
            data-pane-legend={indicator.id}
          >
            <IndicatorRow
              indicator={indicator}
              error={errors.get(indicator.id)}
              loading={waiting.has(indicator.id)}
              {...row}
            />
          </div>
        );
      })}
    </>
  );
}
