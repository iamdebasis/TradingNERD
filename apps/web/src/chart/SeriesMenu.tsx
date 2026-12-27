import type { ChartIndicator } from '@tradingnerd/chart';
import {
  availableSeriesMoves,
  BARS_ID,
  type SymbolId,
  symbolName,
  VISUAL_ORDER_MOVES,
  VISUAL_ORDER_NAMES,
} from '@tradingnerd/core';
import { alertStore } from '../alerts/alertStore';
import { removeShortcut } from '../drawings/DrawingMenu';
import { drawingStore, indicatorsHidden, useDrawings } from '../drawings/drawingStore';
import {
  AddAlertIcon,
  HideIcon,
  SettingsIcon,
  ShowIcon,
  TrashIcon,
  VisualOrderIcon,
} from '../drawings/icons';
import { objectTreeStore } from '../drawings/objectTreeStore';
import { hasSource } from '../indicators/IndicatorLegend';
import { indicatorStore, useIndicators } from '../indicators/indicatorStore';
import { altShortcut } from '../lib/platform';
import { pineStore } from '../pine/pineStore';
import { PopupMenu, type PopupMenuEntry } from '../watchlist/PopupMenu';
import { chartSettings, useChartSettings } from './chartSettings';

/**
 * The candles' and the indicators' menu (docs/SPEC.md §4.47), as TradingView's own images show
 * it (its Help Center, 43000667881 for the symbol's, 43000474299 and 43000762829 for an
 * indicator's): opened by the legend's "…", by a right-click on them in the chart or in the
 * legend, and on their rows in the Object tree. Of TradingView's items, those for what we have:
 * the symbol's Add alert, Visual order, Hide and Settings…; an indicator's Visual order, Source
 * code…, Hide, Remove, Object Tree… and Settings….
 */
export function seriesEntries({
  id,
  symbol,
  indicators,
  onSettings,
  onObjectTree,
}: {
  /** The candles' core's BARS_ID, or an indicator's id. */
  id: string;
  /** The chart's symbol, which its alert is on. */
  symbol: SymbolId;
  indicators: readonly ChartIndicator[];
  /** Opens Chart settings for the symbol, the indicator's own for an indicator. */
  onSettings(): void;
  /** An indicator's "Object Tree…" opens the panel: left out in the panel itself. */
  onObjectTree?: (() => void) | undefined;
}): PopupMenuEntry[] {
  const { drawings, prefs } = drawingStore.get();
  const moves = availableSeriesMoves(drawings, id, drawingStore.series());
  const visualOrder: PopupMenuEntry = {
    label: 'Visual order',
    icon: <VisualOrderIcon />,
    items: VISUAL_ORDER_MOVES.map((move) => ({
      label: VISUAL_ORDER_NAMES[move],
      disabled: !moves[move],
      onSelect: () => drawingStore.reorderSeries(id, move),
    })),
  };
  const hide = (hidden: boolean, onHide: (hidden: boolean) => void): PopupMenuEntry => ({
    label: hidden ? 'Show' : 'Hide',
    icon: hidden ? <ShowIcon /> : <HideIcon />,
    onSelect: () => onHide(!hidden),
  });
  const settings: PopupMenuEntry = {
    label: 'Settings…',
    icon: <SettingsIcon />,
    onSelect: onSettings,
  };
  if (id === BARS_ID) {
    return [
      {
        // TradingView's names a price too ("at 271.34"), in its image neither the close its legend
        // shows nor explained: ours starts from the price now, in the dialog (provisional, §11).
        label: `Add alert on ${symbolName(symbol)}…`,
        icon: <AddAlertIcon />,
        shortcut: altShortcut('A'),
        onSelect: () => alertStore.openDialog(),
      },
      'separator',
      visualOrder,
      hide(chartSettings.get().seriesHidden, (seriesHidden) => chartSettings.set({ seriesHidden })),
      'separator',
      settings,
    ];
  }
  const indicator = indicators.find((item) => item.id === id);
  if (!indicator) return [];
  return [
    visualOrder,
    'separator',
    ...(hasSource(indicator)
      ? [
          { label: 'Source code…', onSelect: () => pineStore.openIndicator(indicator) },
          'separator' as const,
        ]
      : []),
    hide(indicator.hidden || indicatorsHidden(prefs), (hidden) => hideIndicator(id, hidden)),
    {
      label: 'Remove',
      icon: <TrashIcon />,
      // As TradingView's (its Help Center's GIF of October 2025, 43000474299: ⌫ on a Mac; §4.52).
      shortcut: removeShortcut(),
      onSelect: () => drawingStore.removeIndicators([id]),
    },
    'separator',
    ...(onObjectTree
      ? [{ label: 'Object Tree…', onSelect: onObjectTree }, 'separator' as const]
      : []),
    settings,
  ];
}

/**
 * An indicator hidden or shown by its row or its menu. One hidden by the left toolbar's Hide
 * button instead shows with them all: its row's crossed eye shows the indicators again (D3c3).
 */
export function hideIndicator(id: string, hidden: boolean): void {
  if (!hidden && indicatorsHidden(drawingStore.get().prefs)) {
    drawingStore.setPrefs({ hideOn: false });
    return;
  }
  indicatorStore.setHidden(id, hidden);
}

/** The menu on the chart: from the legend's "…", or a right-click on what it's for. */
export function SeriesMenu({
  id,
  symbol,
  x,
  y,
  anchor,
  onSettings,
  onClose,
}: {
  id: string;
  symbol: SymbolId;
  x: number;
  y: number;
  /** The "…" it opened from, or null. */
  anchor: HTMLElement | null;
  onSettings(): void;
  onClose(): void;
}) {
  // Read for their changes: the moves there are, and what's hidden, follow them.
  useDrawings();
  useChartSettings();
  const { list } = useIndicators();
  const items = seriesEntries({
    id,
    symbol,
    indicators: list,
    onSettings,
    onObjectTree: () => objectTreeStore.show(),
  });
  if (items.length === 0) return null;
  return (
    <PopupMenu
      x={x}
      y={y}
      label={id === BARS_ID ? 'Symbol' : 'Indicator'}
      items={items}
      anchor={anchor}
      onClose={onClose}
    />
  );
}
