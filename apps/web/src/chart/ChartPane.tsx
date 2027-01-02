import { ChartController } from '@tradingnerd/chart';
import {
  BARS_ID,
  isEmoji,
  isImageFile,
  isIntraday,
  isVolumeTool,
  MarketSchedule,
  parseResolution,
  type SymbolInfo,
  sessionClock,
  type TableCell,
  UTC_CLOCK,
  visibleOn,
} from '@tradingnerd/core';
import type { SymbolContext } from '@tradingnerd/indicators';
import {
  type MouseEvent as ReactMouseEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { drawingAlertMarks, markAlert } from '../alerts/alertModel';
import { alertStore } from '../alerts/alertStore';
import { backgroundMarketApi, imageSrc, marketApi, searchApi } from '../data/api';
import type { LiveFeed } from '../data/GatewayConnection';
import { useGateway } from '../data/GatewayContext';
import { needsRate, ratesStore } from '../data/ratesStore';
import { type ChartProblem, installChartClipboard } from '../drawings/chartClipboard';
import { DrawingMenu } from '../drawings/DrawingMenu';
import { DrawingSettingsDialog, SelectedDrawingsDialog } from '../drawings/DrawingSettingsDialog';
import { DrawingTextEditor } from '../drawings/DrawingTextEditor';
import { drawingKeyAction } from '../drawings/drawingKeys';
import {
  DRAWINGS_RETRY_MS,
  drawingStore,
  drawingsHidden,
  indicatorsHidden,
  useDrawings,
} from '../drawings/drawingStore';
import { FavoritesToolbar } from '../drawings/FavoritesToolbar';
import { FloatingToolbar } from '../drawings/FloatingToolbar';
import { ImageDialog } from '../drawings/ImageDialog';
import { emojiSrc } from '../drawings/icons';
import { useObjectTree } from '../drawings/objectTreeStore';
import { PointHint } from '../drawings/PointHint';
import { TemplateDialogsHost } from '../drawings/TemplateMenu';
import { templateStore } from '../drawings/templateStore';
import { toolStyles } from '../drawings/toolStyles';
import { type VolumeRowActions, VolumeToolRows } from '../drawings/VolumeToolRows';
import { gestureSettings } from '../gestures/gestureSettings';
import { definitionOf } from '../indicators/definitions';
import {
  LegendValues,
  type PaneBox,
  PaneLegends,
  PriceLegendRows,
  type RowActions,
} from '../indicators/IndicatorLegend';
import { IndicatorSettingsDialog } from '../indicators/IndicatorSettingsDialog';
import { indicatorStore, useIndicators } from '../indicators/indicatorStore';
import { hasRealVolume, volumeUnit } from '../indicators/symbolVolume';
import { isEditable } from '../lib/dom';
import { librariesStore, useLibraries } from '../pine/librariesStore';
import { logsStore } from '../pine/logsStore';
import { pineStore } from '../pine/pineStore';
import { useStockKeys } from '../stocks/stockKeys';
import { strategyStore } from '../strategy/strategyStore';
import { darkTheme } from '../theme/tokens';
import styles from './ChartPane.module.css';
import { ChartSession, type LegendView } from './ChartSession';
import { chartSettings, useChartSettings } from './chartSettings';
import { toChartTheme } from './chartTheme';
import { Legend } from './Legend';
import { PriceScaleControls, type ScaleMenuPlace, toggleLogScale } from './PriceScaleControls';
import { RequestLoader } from './requestLoader';
import { hideIndicator, SeriesMenu } from './SeriesMenu';
import { workerScripts } from './scriptRunner';
import { VolumeLoader } from './volumeLoader';

const chartTheme = toChartTheme(darkTheme);

declare global {
  interface Window {
    /** Dev-only handle for end-to-end tests and debugging. */
    __tradingNerd?: {
      chart: ChartController | null;
      /** The Pine Editor's code: replaced as one edit, as a paste replaces it. */
      code?: { set(text: string): void };
    };
  }
}

/** How long a paste or a drop that couldn't be placed says why (ours; provisional §11). */
const CHART_PROBLEM_MS = 6_000;

/** Until the symbol resolves, Volume's title names no coin. */
const NO_SYMBOL: SymbolContext = { base: '', hasVolume: true };

/** Live updates of scripts' requested data run their live bar at most this often, ms. */
const REQUEST_LIVE_MS = 250;

/**
 * A ticker a script requests without its exchange ("AAPL"), as TradingView picks one: the
 * search's first listing of that exact ticker; null when there's none.
 */
async function findSymbol(ticker: string, signal: AbortSignal): Promise<string | null> {
  const { matches } = await searchApi.search({ query: ticker, exchange: null, offset: 0 }, signal);
  const exact = matches.find((match) => match.ticker.toUpperCase() === ticker.toUpperCase());
  return exact?.listings[0]?.id ?? null;
}

/** The volume profiles' loader for a symbol on an interval, as the chart's own session has them. */
function volumeLoaderOf(
  chart: ChartController,
  feed: LiveFeed,
  info: SymbolInfo,
  interval: string,
): VolumeLoader | null {
  const resolution = parseResolution(interval);
  if (!resolution) return null;
  const schedule = info.schedule ? new MarketSchedule(info.schedule) : null;
  const extended =
    schedule !== null && isIntraday(resolution) && chartSettings.get().session === 'extended';
  const hours = extended ? 'extended' : 'regular';
  return new VolumeLoader({
    api: backgroundMarketApi,
    feed,
    info,
    resolution,
    clock: schedule ? sessionClock(schedule, hours) : UTC_CLOCK,
    hours,
    onChange: () => chart.profilesChanged(),
  });
}

/**
 * The chart panel. One chart lives as long as the pane; each symbol or interval gets its own
 * session on it, so switching interval swaps the data without rebuilding the chart. Its
 * indicators come from the indicator store and survive both.
 */
export function ChartPane({
  symbol,
  resolution,
  onInfo,
  onSettings,
}: {
  symbol: string;
  resolution: string;
  /** The chart's symbol, once resolved (Chart settings shows its fields). */
  onInfo?: (info: SymbolInfo) => void;
  /** Opens Chart settings: the symbol's menu asks (§4.47). */
  onSettings(): void;
}) {
  const gateway = useGateway();
  const container = useRef<HTMLDivElement>(null);
  const legend = useRef<LegendView>(null);
  const legends = useRef<HTMLDivElement>(null);
  const session = useRef<ChartSession | null>(null);
  const [chart, setChart] = useState<ChartController | null>(null);
  // A saved Alpaca key starts the session over, so a stock waiting for it loads.
  const { version: stockKeyVersion, prompt: promptStockKey } = useStockKeys();
  // A new session or time zone loads the chart again; new background colors don't.
  const settings = useChartSettings();
  const onInfoRef = useRef(onInfo);
  onInfoRef.current = onInfo;
  const onSettingsRef = useRef(onSettings);
  onSettingsRef.current = onSettings;
  const indicators = useIndicators();
  const libraries = useLibraries();
  const [values] = useState(() => new LegendValues());
  const [panes, setPanes] = useState<readonly PaneBox[]>([]);
  /** The currency its prices are in, once the symbol is resolved. */
  const [quote, setQuote] = useState<string | null>(null);
  const [symbolContext, setSymbolContext] = useState<SymbolContext>(NO_SYMBOL);
  /** The indicator whose settings are open. */
  const [editing, setEditing] = useState<string | null>(null);
  /** Why each script on the chart draws nothing, for its legend row. */
  const [errors, setErrors] = useState<ReadonlyMap<string, string>>(new Map());
  /** The scripts waiting for their requests' data, for their legend rows. */
  const [waiting, setWaiting] = useState<ReadonlySet<string>>(new Set());
  /** Brings the scripts' requests, errors and logs up to date (set once the loader is). */
  const sync = useRef<() => void>(() => {});
  const resolutionRef = useRef(resolution);
  resolutionRef.current = resolution;
  /** A Pine Logs entry's bar, brought into view: its time over it for a moment. */
  const [barTip, setBarTip] = useState<{ x: number; label: string } | null>(null);
  /** The user's drawings (docs/SPEC.md §6.24): the symbol's, the toolbar's modes, the selection. */
  const drawings = useDrawings();
  // The left toolbar's Hide indicators (or Hide all): each indicator drawn as its own eye hides
  // it, plots gone, its pane and its legend row kept, greyed; nothing's own setting changes
  // (D3c3; what TradingView does with panes and legends is provisional, §11).
  const hidingIndicators = indicatorsHidden(drawings.prefs);
  const shownIndicators = useMemo(
    () =>
      hidingIndicators
        ? indicators.list.map((indicator) =>
            indicator.hidden ? indicator : { ...indicator, hidden: true },
          )
        : indicators.list,
    [indicators.list, hidingIndicators],
  );
  /** The drawings whose settings are open: one's own dialog, or several's Visibility (D3a). */
  /**
   * The drawings whose settings are open, and the group they are when a group's (D3c2): one
   * drawing's own dialog, else "Selected Drawings" or the group's.
   */
  const [drawingSettings, setDrawingSettings] = useState<{
    ids: readonly string[];
    group: string | null;
  } | null>(null);
  /** The drawings' menu, where it opened (a right-click, or the floating toolbar's ⋯; D3a). */
  const [drawingMenu, setDrawingMenu] = useState<{ x: number; y: number } | null>(null);
  /** The candles' or an indicator's menu: its thing, its place, the "…" it's from (§4.47). */
  const [seriesMenu, setSeriesMenu] = useState<{
    id: string;
    x: number;
    y: number;
    anchor: HTMLElement | null;
  } | null>(null);
  /** The price scale's auto-scale, as the chart tells it, and where its menu is open (D7f). */
  const [autoScale, setAutoScale] = useState(true);
  const [scaleMenu, setScaleMenu] = useState<ScaleMenuPlace | null>(null);
  const interval = useMemo(() => parseResolution(resolution), [resolution]);
  /** The Object tree's requests (D3c): the chart owns the selection and the settings dialogs. */
  const { requests: treeRequests } = useObjectTree();
  const treeAnswered = useRef(0);

  // The drawing templates (D3b), loaded once for the Template menus; tried again until they come.
  useEffect(() => {
    void templateStore.load();
  }, []);

  // The session talks to the legend; the indicators' rows follow the same bar.
  const legendView = useMemo(
    (): LegendView => ({
      setInstrument: (info, res) => legend.current?.setInstrument(info, res),
      showBar: (bar, previous, index) => {
        legend.current?.showBar(bar, previous, index);
        values.show(index);
        // A script can stop on a live bar: its row says so. Its logs may have grown too, and
        // its requests may ask for more.
        const now = values.chart?.indicatorErrors();
        if (now) setErrors((before) => (sameErrors(before, now) ? before : now));
        if (values.chart) {
          logsStore.setScripts(values.chart.scriptLogs());
          strategyStore.setStrategies(values.chart.scriptStrategies());
        }
        sync.current();
      },
      setBook: (bid, ask) => legend.current?.setBook(bid, ask),
      setStatus: (status, message) => legend.current?.setStatus(status, message),
      setMarketStatus: (status) => legend.current?.setMarketStatus(status),
    }),
    [values],
  );

  useEffect(() => {
    if (!container.current) return;
    // A script's worker answered: its legend row, errors, logs, Strategy Tester and requests
    // follow, once per frame however many answered.
    let scriptsFrame = 0;
    const scriptsChanged = () => {
      if (scriptsFrame) return;
      scriptsFrame = requestAnimationFrame(() => {
        scriptsFrame = 0;
        values.refresh();
        const now = created.indicatorErrors();
        setErrors((before) => (sameErrors(before, now) ? before : now));
        logsStore.setScripts(created.scriptLogs());
        strategyStore.setStrategies(created.scriptStrategies());
        sync.current();
      });
    };
    const created = new ChartController(container.current, {
      theme: chartTheme,
      onHover: (info) => session.current?.hover(info),
      onNeedHistory: (short) => void session.current?.loadOlder(short),
      onGesture: (setting) => gestureSettings.gestured(setting),
      onPaneHeights: (heights) => indicatorStore.setPaneHeights(heights),
      onLayout: () => setPanes(created.paneLayout()),
      scriptRunner: workerScripts,
      onScripts: scriptsChanged,
      // The emojis' pictures, which the app serves itself (D5d1).
      emojiUrl: (emoji) => (isEmoji(emoji) ? emojiSrc(emoji) : null),
      // The Image's pictures, which the gateway keeps (D5d2).
      imageUrl: (file) => (isImageFile(file) ? imageSrc(file) : null),
      drawings: {
        onEdit: (list) => drawingStore.edit(list),
        onSelect: (ids) => drawingStore.setSelection(ids),
        onToolDone: () => drawingStore.toolDone(),
        onOpen: (id) => {
          // Its settings hold its text: typing on the chart ends first (D5a).
          drawingStore.endTyping();
          setDrawingSettings({ ids: [id], group: null });
        },
        onMenu: (_id, x, y) => setDrawingMenu({ x, y }),
        // A new drawing starts in its tool's last style (D3b).
        styleOf: toolStyles.styleOf,
        // Its text typed on the chart, in the field over it (D5a); a Table's in its cell picked
        // (D5c), a Fib tool's on the level clicked (D7a).
        onType: (id, added) =>
          drawingStore.beginTyping(id, added, {
            cell: created.drawingPickedCell(id),
            level: created.drawingTypingLevel(id),
          }),
        // A measurement lights the ruler and hides the legend; the ruler and the magnifier go
        // off once they've done their work (D6a).
        onMeasure: (state) => drawingStore.setMeasure(state),
        onModeDone: () => drawingStore.setMode(null),
        // A double-click on a clock mark opens its alert, as the alert manager's Edit does (D7b).
        onAlertMark: (id, level) => {
          const key = drawingStore.get().symbol;
          const alert = key ? markAlert(alertStore.get().alerts, key, id, level) : null;
          if (!alert) return;
          drawingStore.endTyping();
          alertStore.openDialog(alert.id);
        },
      },
      // A right-click on the candles or an indicator's plot selects it and opens its menu (§4.47,
      // §4.52); a double-click opens its settings, and the mouse wheel's click removes it.
      onSeriesMenu: (id, x, y) => setSeriesMenu({ id, x, y, anchor: null }),
      onSeriesSelect: (id) => drawingStore.setSelectedSeries(id),
      onSeriesOpen: (id) => {
        if (id === BARS_ID) onSettingsRef.current();
        else setEditing(id);
      },
      onSeriesRemove: (id) => drawingStore.removeIndicators([id]),
      // The price scale's menu, its A and L, and ⌥L (D7f).
      onAutoScale: setAutoScale,
      onScaleMenu: (x, y) => setScaleMenu({ x, y }),
      onLogKey: toggleLogScale,
      // Zoom out's button shows while there's a view to go back to (D6a).
      onZoomSteps: (steps) => drawingStore.setZoomSteps(steps),
    });
    values.chart = created;
    // The user's gesture settings (the top bar's Gestures popup), now and as they change.
    created.setGestureTuning(gestureSettings.get());
    const stopSettings = gestureSettings.subscribe(() =>
      created.setGestureTuning(gestureSettings.get()),
    );
    setChart(created);
    if (import.meta.env.DEV) window.__tradingNerd = { ...window.__tradingNerd, chart: created };
    return () => {
      stopSettings();
      cancelAnimationFrame(scriptsFrame);
      // Typing on the chart ends with it, what's typed kept (D5a).
      drawingStore.endTyping();
      values.chart = null;
      created.destroy();
      drawingStore.setSelectedSeries(null);
      setChart(null);
      // The next chart starts at its defaults (D7f).
      setAutoScale(true);
      if (import.meta.env.DEV) window.__tradingNerd = { ...window.__tradingNerd, chart: null };
    };
  }, [values]);

  // Scripts' requests (docs/SPEC.md §6.18): the data they ask for loads from the gateway as the
  // chart's own; they run again when it's in, and their live bar when it moves.
  useEffect(() => {
    if (!chart) return;
    let frame = 0;
    let timer = 0;
    let pending: 'history' | 'live' | null = null;
    let lastLive = 0;
    const refresh = () => {
      frame = 0;
      const kind = pending;
      pending = null;
      if (!kind) return;
      if (kind === 'live') lastLive = Date.now();
      chart.requestsChanged(kind);
      values.refresh();
      // A context that doesn't exist stops its script only now: its row says so.
      const now = chart.indicatorErrors();
      setErrors((before) => (sameErrors(before, now) ? before : now));
      logsStore.setScripts(chart.scriptLogs());
      strategyStore.setStrategies(chart.scriptStrategies());
      sync.current();
    };
    const schedule = (kind: 'history' | 'live') => {
      pending = kind === 'history' || pending === 'history' ? 'history' : 'live';
      if (frame || timer) return;
      const wait = pending === 'live' ? REQUEST_LIVE_MS - (Date.now() - lastLive) : 0;
      if (wait > 0) {
        timer = window.setTimeout(() => {
          timer = 0;
          frame = requestAnimationFrame(refresh);
        }, wait);
      } else frame = requestAnimationFrame(refresh);
    };
    const loader = new RequestLoader({
      api: backgroundMarketApi,
      feed: gateway,
      background: chartTheme.background,
      onHistory: () => schedule('history'),
      onLive: () => schedule('live'),
      find: findSymbol,
    });
    chart.setRequestFeed(loader);
    sync.current = () => {
      const { missing, used } = chart.scriptRequests();
      loader.want(missing, used, {
        firstBarTime: chart.firstBarTime(),
        timeframe: resolutionRef.current,
      });
      const now = chart.waitingIndicators();
      setWaiting((before) => (sameSet(before, now) ? before : now));
    };
    sync.current();
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      sync.current = () => {};
      loader.dispose();
    };
  }, [chart, gateway, values]);

  // The symbol's bars hidden or shown by the Object tree's eye (D3c3), whatever the session.
  useEffect(() => {
    chart?.setSeriesHidden(settings.seriesHidden);
  }, [chart, settings.seriesHidden]);

  // The price scale logarithmic or regular (D7f), whatever the session.
  useEffect(() => {
    chart?.setLogScale(settings.logScale);
  }, [chart, settings.logScale]);

  // The legends take the pointer for their buttons and menus; the wheel over them is the chart's.
  useEffect(() => {
    const element = legends.current;
    if (!chart || !element) return;
    const onWheel = (event: WheelEvent) => chart.wheelOver(event);
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [chart]);

  // The candles' place in the paint order, before the indicators' below (§4.47).
  useEffect(() => {
    chart?.setBarsPlace(indicators.bars);
  }, [chart, indicators.bars]);

  // The indicators on the chart follow the store: added, changed, hidden and removed.
  useEffect(() => {
    chart?.setIndicators(shownIndicators);
    values.refresh();
    if (!chart) return;
    setErrors(chart.indicatorErrors());
    logsStore.setScripts(chart.scriptLogs());
    strategyStore.setStrategies(chart.scriptStrategies());
    sync.current();
  }, [chart, shownIndicators, values]);

  // A Pine Logs entry's Scroll to bar: the bar comes into view, then its time shows over it for a
  // moment, written as the crosshair writes it (Pine docs, Debugging; 2 s is provisional, §11).
  useEffect(() => {
    if (!chart) return;
    let timer = 0;
    let frame = 0;
    const stop = logsStore.onScrollToBar(({ bar }) => {
      const label = chart.scrollToBar(bar);
      if (label === null) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const x = chart.barX(bar);
        setBarTip(x === null ? null : { x, label });
        clearTimeout(timer);
        timer = window.setTimeout(() => setBarTip(null), 2000);
      });
    });
    return () => {
      stop();
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [chart]);

  // Scripts that import compile again when a library is added or removed (SPEC §5.17).
  // biome-ignore lint/correctness/useExhaustiveDependencies: the libraries' revision is the change
  useEffect(() => {
    if (!chart) return;
    chart.setLibraries(librariesStore.compileOptions());
    values.refresh();
    setErrors(chart.indicatorErrors());
    logsStore.setScripts(chart.scriptLogs());
    strategyStore.setStrategies(chart.scriptStrategies());
    sync.current();
  }, [chart, libraries.revision, values]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new key, session or time zone restarts the session
  useEffect(() => {
    if (!chart) return;
    let volumes: VolumeLoader | null = null;
    const current = new ChartSession({
      chart,
      api: marketApi,
      feed: gateway,
      legend: legendView,
      symbol,
      resolution,
      settings: chartSettings.get(),
      onInfo: (info) => {
        values.hasVolume = hasRealVolume(info);
        values.priceDecimals = info.pricePrecision;
        setSymbolContext({ base: volumeUnit(info), hasVolume: hasRealVolume(info) });
        setQuote(info.quote);
        logsStore.setZone(info.timezone);
        // The volume profiles' bars, this symbol's by its exchange (D9c).
        volumes?.dispose();
        volumes = volumeLoaderOf(chart, gateway, info, resolution);
        chart.setProfileFeed(volumes);
        onInfoRef.current?.(info);
      },
      onError: (code) => {
        if (code === 'needs_key') promptStockKey();
      },
    });
    session.current = current;
    void current.start();
    return () => {
      current.dispose();
      chart.setProfileFeed(null);
      volumes?.dispose();
      if (session.current === current) session.current = null;
    };
  }, [
    chart,
    gateway,
    symbol,
    resolution,
    stockKeyVersion,
    promptStockKey,
    settings.session,
    settings.timezone,
  ]);

  useEffect(() => {
    session.current?.setBackgrounds(settings.preMarketBackground, settings.postMarketBackground);
  }, [settings.preMarketBackground, settings.postMarketBackground]);

  // The drawings belong to the symbol: another symbol's load from the gateway.
  useEffect(() => {
    drawingStore.setSymbol(symbol);
  }, [symbol]);

  useEffect(() => {
    chart?.setDrawings(drawings.drawings);
  }, [chart, drawings.drawings]);

  // What currencies are worth, asked for only while a position's account is in another than the
  // symbol's (D9a).
  const rates = useSyncExternalStore(ratesStore.subscribe, ratesStore.get);
  useEffect(() => {
    chart?.setExchangeRates(rates);
  }, [chart, rates]);
  const ratesNeeded =
    quote !== null && drawings.drawings.some((drawing) => needsRate(drawing, quote));
  useEffect(() => {
    ratesStore.want('chart', ratesNeeded);
    return () => ratesStore.want('chart', false);
  }, [ratesNeeded]);

  // The drawings, and a Fib tool's levels, with alerts on them show a clock mark (D6b, D7b): read
  // again when the alerts change, not on each of the store's other changes (a pop-up, the log).
  const alertList = useSyncExternalStore(alertStore.subscribe, () => alertStore.get().alerts);
  useEffect(() => {
    chart?.setDrawingAlerts(drawingAlertMarks(alertList, symbol));
  }, [chart, alertList, symbol]);

  // The Object tree asks: select these drawings, the candles or an indicator, open these
  // settings; each answered once, in order, once the chart is there.
  useEffect(() => {
    if (!chart) return;
    for (const request of treeRequests) {
      if (request.seq <= treeAnswered.current) continue;
      treeAnswered.current = request.seq;
      if (request.kind === 'select') {
        chart.setDrawings(drawingStore.get().drawings);
        chart.selectDrawings(request.ids);
        // Drawings the chart can't select, or none: what was selected goes all the same.
        chart.selectSeries(null);
      } else if (request.kind === 'select-series') {
        chart.selectSeries(request.id);
      } else if (request.kind === 'drawing-settings') {
        setDrawingSettings({ ids: request.ids, group: request.group ?? null });
      } else setEditing(request.id);
    }
  }, [chart, treeRequests]);

  const { tool, mode, prefs } = drawings;
  useEffect(() => {
    chart?.setDrawingSettings({
      tool,
      // The ruler or the magnifier, on (D6a).
      mode,
      cursor: prefs.cursor,
      magnetOn: prefs.magnetOn,
      magnet: prefs.magnet,
      keepDrawing: prefs.keepDrawing,
      lockAll: prefs.lockAll,
      hideAll: drawingsHidden(prefs),
      // What the Emoji and Icon tools place: the last picked in the Icons panel (D5d1).
      emoji: prefs.emoji,
      icon: prefs.icon,
    });
  }, [chart, tool, mode, prefs]);

  // The toolbar asks (D6a): the measurement let go (the lit ruler clicked), a view zoomed out of.
  // Each rise of a count answered once, none from before the chart was there.
  const measureAnswered = useRef(drawings.endMeasureAsked);
  const zoomAnswered = useRef(drawings.zoomOutAsked);
  const { endMeasureAsked, zoomOutAsked } = drawings;
  useEffect(() => {
    if (!chart || endMeasureAsked === measureAnswered.current) return;
    measureAnswered.current = endMeasureAsked;
    chart.cancelDrawing();
  }, [chart, endMeasureAsked]);
  useEffect(() => {
    if (!chart || zoomOutAsked === zoomAnswered.current) return;
    zoomAnswered.current = zoomOutAsked;
    chart.zoomOut();
  }, [chart, zoomOutAsked]);

  // The drawing tools' keys (drawingKeys.ts): not while a field or a dialog has them.
  useEffect(() => {
    if (!chart) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isEditable(event.target)) return;
      const action = drawingKeyAction(event);
      if (!action || document.querySelector('[role="dialog"]')) return;
      switch (action.kind) {
        case 'cancel':
          if (chart.cancelDrawing()) event.preventDefault();
          return;
        case 'delete':
          // A group picked in the Object tree goes whole, its hidden drawings too (D3c2).
          if (drawingStore.get().picked.length > 0) {
            event.preventDefault();
            drawingStore.removeItems(drawingStore.pickedItems());
            return;
          }
          if (chart.removeSelectedDrawings()) {
            event.preventDefault();
            return;
          }
          // The indicator selected goes; the candles can't be removed (§4.52).
          {
            const series = chart.selectedSeries();
            if (series === null || series === BARS_ID) return;
            event.preventDefault();
            drawingStore.removeIndicators([series]);
          }
          return;
        case 'tool':
          event.preventDefault();
          drawingStore.setTool(action.tool);
          return;
        case 'undo':
          event.preventDefault();
          drawingStore.undo();
          return;
        case 'redo':
          event.preventDefault();
          drawingStore.redo();
          return;
        case 'hide-all':
          // The Hide button's shortcut: whatever its mode names, as the button (D3c3).
          event.preventDefault();
          drawingStore.toggleHide();
          return;
        case 'copy':
          // ⌘C's copy event puts the drawings on the computer's clipboard (chartClipboard.ts).
          // They're kept here too, for a browser that sends none with nothing selected (old
          // WebKit). Text selected on the page is the browser's to copy.
          if (window.getSelection()?.isCollapsed === false) return;
          drawingStore.copy(chart.selectedDrawings());
          return;
        case 'paste':
          // The paste event's (chartClipboard.ts): ⌘V taken on its key would keep a picture on
          // the clipboard from ever reaching the page (D5d2).
          return;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [chart]);

  // Copy, paste and pictures dropped on the chart, through the browser's events (D5d2). One
  // that can't be placed says why at the chart's foot for a while, a new one restarting it.
  const [chartProblem, setChartProblem] = useState<(ChartProblem & { key: number }) | null>(null);
  useEffect(() => {
    const element = container.current;
    if (!chart || !element) return;
    return installChartClipboard(chart, element, (problem) =>
      setChartProblem((before) => ({ ...problem, key: (before?.key ?? 0) + 1 })),
    );
  }, [chart]);
  useEffect(() => {
    if (!chartProblem) return;
    const timer = setTimeout(() => setChartProblem(null), CHART_PROBLEM_MS);
    return () => clearTimeout(timer);
  }, [chartProblem]);

  const actions = useMemo(
    (): RowActions => ({
      onSelect: (id) => chart?.selectSeries(id),
      onHide: hideIndicator,
      onSettings: (id) => setEditing(id),
      onRemove: (id) => drawingStore.removeIndicators([id]),
      onSource: (id) => {
        const indicator = indicatorStore.get().list.find((item) => item.id === id);
        if (indicator) pineStore.openIndicator(indicator);
      },
      // The legend's menus: where the pointer pressed the "…" or the name, as TradingView's
      // images place them; under the "…" when the keyboard did. A second press closes it.
      onMore: (id, event) => {
        event.preventDefault();
        const element = event.currentTarget;
        const anchor = element instanceof HTMLButtonElement ? element : null;
        const box = element.getBoundingClientRect();
        const byKeys = event.clientX === 0 && event.clientY === 0;
        const x = byKeys ? Math.round(box.left) : event.clientX;
        const y = byKeys ? Math.round(box.bottom) : event.clientY;
        chart?.selectSeries(id);
        setSeriesMenu((open) =>
          open && anchor && open.anchor === anchor ? null : { id, x, y, anchor },
        );
      },
    }),
    [chart],
  );
  const menuFor = seriesMenu?.anchor ? seriesMenu.id : null;
  const onSymbolMenu = (event: ReactMouseEvent<HTMLElement>) => actions.onMore(BARS_ID, event);
  // Volume and overlays sit in the price pane: their rows join the legend's; the others' panes
  // have their own.
  const inPricePane = shownIndicators.filter((item) => definitionOf(item).placement !== 'pane');
  // The Anchored VWAPs and volume profiles a symbol with no volume can't work out (D9c).
  const unworked =
    symbolContext.hasVolume || interval === null || drawingsHidden(prefs)
      ? []
      : drawings.drawings.filter(
          ({ tool, visibility }) => isVolumeTool(tool) && visibleOn(visibility, interval),
        );
  const volumeActions = useMemo(
    (): VolumeRowActions => ({
      onSelect: (id) => chart?.selectDrawings([id]),
      onHide: (id, hidden) => drawingStore.setHidden([id], hidden),
      onSettings: (id) => setDrawingSettings({ ids: [id], group: null }),
      onRemove: (id) => drawingStore.removeUnlocked([id]),
      onMore: (_id, x, y) => setDrawingMenu({ x, y }),
    }),
    [chart],
  );
  // The floating toolbar shows for the drawings selected, one or several.
  const selected = drawingsHidden(prefs)
    ? []
    : drawings.drawings.filter((drawing) => drawings.selection.includes(drawing.id));
  const selectedIds = selected.map((drawing) => drawing.id);
  // Their settings: a group picked in the tree opens its own, every drawing in it (D3c2).
  const openSettings = () => {
    // Its settings hold its text: typing on the chart ends first (D5a).
    drawingStore.endTyping();
    const items = drawingStore.pickedItems();
    const one = items.length === 1 ? items[0] : undefined;
    if (!items.some((item) => item.kind === 'group')) {
      setDrawingSettings({ ids: selectedIds, group: null });
      return;
    }
    setDrawingSettings({
      ids: drawingStore.itemDrawings(items).map((drawing) => drawing.id),
      group: one?.kind === 'group' ? one.id : null,
    });
  };
  // The drawings' menu goes with the selection it was opened for.
  const anySelected = selected.length > 0;
  useEffect(() => {
    if (!anySelected) setDrawingMenu(null);
  }, [anySelected]);

  // Drawings that couldn't load or be saved: said on the chart until they are (provisional).
  const drawingsProblem =
    drawings.loadError !== null
      ? { what: "Drawings couldn't be loaded.", why: drawings.loadError }
      : drawings.saveError !== null
        ? { what: "Drawings couldn't be saved.", why: drawings.saveError }
        : null;

  return (
    <div className={styles.pane}>
      <div ref={container} className={styles.chart} />
      {chart && drawings.typing !== null && (
        // Keyed apart from the floating toolbar beside it, keyed by its drawings' ids: a ":" is in
        // no drawing's id, so the two never share a key (React would then keep the field open).
        // A Table's cell has a field of its own, so Tab's next cell starts with its own text
        // (D5c), as a Fib tool's level has (D7a).
        <DrawingTextEditor
          key={`typing:${drawings.typing}:${cellKey(drawings.typingCell)}:${drawings.typingLevel}`}
          chart={chart}
          id={drawings.typing}
          cell={drawings.typingCell}
          level={drawings.typingLevel}
        />
      )}
      {/* Hidden while a measurement shows, as TradingView's GIF of January 2025 hides its
          legend from the Shift+click until the measurement goes (D6a). */}
      <div ref={legends} className={styles.legends} data-measuring={drawings.measure !== null}>
        <Legend
          ref={legend}
          seriesHidden={settings.seriesHidden}
          onShowSeries={() => chartSettings.set({ seriesHidden: false })}
          onMore={onSymbolMenu}
          onSelect={() => chart?.selectSeries(BARS_ID)}
          selected={drawings.selectedSeries === BARS_ID}
          menuOpen={menuFor === BARS_ID}
          passive={tool !== null || mode !== null}
        >
          <PriceLegendRows
            indicators={inPricePane}
            folded={indicators.folded}
            onFold={(folded) => indicatorStore.setFolded(folded)}
            symbol={symbolContext}
            values={values}
            actions={actions}
            errors={errors}
            waiting={waiting}
            menuFor={menuFor}
            selected={drawings.selectedSeries}
          >
            {unworked.length > 0 && (
              <VolumeToolRows
                drawings={unworked}
                selection={drawings.selection}
                lockAll={prefs.lockAll}
                actions={volumeActions}
              />
            )}
          </PriceLegendRows>
        </Legend>
        <PaneLegends
          panes={panes}
          indicators={shownIndicators}
          symbol={symbolContext}
          values={values}
          actions={actions}
          errors={errors}
          waiting={waiting}
          menuFor={menuFor}
          selected={drawings.selectedSeries}
        />
      </div>
      {chart && isVolumeTool(tool) && <PointHint bottom={chart.priceScaleBox().corner.height} />}
      {chart && (
        <PriceScaleControls
          chart={chart}
          auto={autoScale}
          log={settings.logScale}
          menu={scaleMenu}
          onMenu={setScaleMenu}
        />
      )}
      {seriesMenu && (
        <SeriesMenu
          // One opened over another starts afresh, at its own place.
          key={`${seriesMenu.id}:${seriesMenu.x}:${seriesMenu.y}`}
          {...seriesMenu}
          symbol={symbol}
          onSettings={() => (seriesMenu.id === BARS_ID ? onSettings() : setEditing(seriesMenu.id))}
          onClose={() => setSeriesMenu(null)}
        />
      )}
      {editing !== null && (
        <IndicatorSettingsDialog id={editing} onClose={() => setEditing(null)} />
      )}
      {selected.length > 0 && (
        <FloatingToolbar
          key={selectedIds.join(' ')}
          drawings={selected}
          typing={drawings.typing}
          chart={chart}
          lockAll={prefs.lockAll}
          onSettings={openSettings}
          onMore={(at) => setDrawingMenu(at)}
        />
      )}
      {drawingMenu && selected.length > 0 && (
        <DrawingMenu
          x={drawingMenu.x}
          y={drawingMenu.y}
          chart={chart}
          resolution={interval}
          onSettings={openSettings}
          onClose={() => setDrawingMenu(null)}
        />
      )}
      {drawingSettings !== null &&
        drawingSettings.ids.length === 1 &&
        drawingSettings.group === null && (
          <DrawingSettingsDialog
            id={drawingSettings.ids[0] as string}
            chart={chart}
            onClose={() => setDrawingSettings(null)}
          />
        )}
      {drawingSettings !== null &&
        (drawingSettings.ids.length > 1 || drawingSettings.group !== null) && (
          <SelectedDrawingsDialog
            ids={drawingSettings.ids}
            group={drawingSettings.group}
            chart={chart}
            onClose={() => setDrawingSettings(null)}
          />
        )}
      <TemplateDialogsHost />
      {drawings.imageDialog && <ImageDialog chart={chart} />}
      {prefs.favorites.length > 0 && (
        <FavoritesToolbar
          favorites={prefs.favorites}
          tool={tool}
          rightInset={chart?.priceAxisWidth() ?? 0}
        />
      )}
      {(drawingsProblem || chartProblem) && (
        <div className={styles.notices}>
          {drawingsProblem && (
            <div className={styles.drawingsNotice} role="status">
              <span className={styles.noticeWhat}>{drawingsProblem.what}</span>{' '}
              {drawingsProblem.why.replace(/[.\s]*$/, '.')} Trying again every{' '}
              {DRAWINGS_RETRY_MS / 1000} s.
            </div>
          )}
          {chartProblem && (
            <div key={chartProblem.key} className={styles.drawingsNotice} role="alert">
              <span className={styles.noticeWhat}>{chartProblem.what}</span>{' '}
              {chartProblem.why.replace(/[.\s]*$/, '.')}
            </div>
          )}
        </div>
      )}
      {barTip && (
        <div className={styles.barTip} style={{ left: barTip.x }} role="tooltip">
          {/* The date over the time, as Figure 351 shows them. */}
          {barTip.label.replace(/ (\d{1,2}:\d{2}(?::\d{2})?)$/, '\n$1')}
        </div>
      )}
    </div>
  );
}

/** A Table's cell typed in, as part of the typing field's key; "" for none (D5c). */
const cellKey = (cell: TableCell | null) => (cell ? `${cell.row},${cell.column}` : '');

const sameErrors = (a: ReadonlyMap<string, string>, b: ReadonlyMap<string, string>) =>
  a.size === b.size && [...a].every(([id, message]) => b.get(id) === message);

const sameSet = (a: ReadonlySet<string>, b: ReadonlySet<string>) =>
  a.size === b.size && [...a].every((id) => b.has(id));
