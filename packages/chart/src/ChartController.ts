import {
  BARS_ID,
  BARS_PLACE,
  type Bar,
  type BarClock,
  type Drawing,
  type DrawingPoint,
  type ExchangeRates,
  FutureBars,
  formatResolution,
  imageFilesOf,
  isIntraday,
  type MarketSchedule,
  type PriceFormat,
  type Resolution,
  rateBetween,
  type SessionHours,
  type TableCell,
  timeZone,
  UTC_CLOCK,
  UTC_ZONE,
} from '@tradingnerd/core';
import type { BarChange } from '@tradingnerd/indicators';
import {
  DEFAULT_SYMBOL,
  hexColor,
  type RequestFeed,
  type RequestKey,
  type ScriptSymbol,
} from '@tradingnerd/pine';
import {
  type CandlestickData,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  createChart,
  type IChartApi,
  type ISeriesApi,
  LineSeries,
  LineStyle,
  type Logical,
  type LogicalRange,
  type MouseEventParams,
  type PriceFormatCustom,
  type SeriesType,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import type { AlertMark, AlertMarkState } from './drawings/alertMark';
import { crosshairLinesShow, cursorCss } from './drawings/cursors';
import {
  DrawingEngine,
  type DrawingEvents,
  type DrawingHost,
  type DrawingSettings,
  type PointerInput,
  type ZoomArea,
} from './drawings/DrawingEngine';
import { DrawingLayer, type DrawingLayerHost } from './drawings/DrawingLayer';
import { EmojiPictures, type EmojiUrl } from './drawings/emojiPictures';
import { type ForecastingView, forecastingView } from './drawings/forecasting';
import type { Pt } from './drawings/geometry';
import { ImagePictures, type ImageUrl } from './drawings/imagePictures';
import type { ProfileFeed } from './drawings/profileFeed';
import { moveField, type TextField } from './drawings/textBox';
import { type VolumeView, volumeView } from './drawings/volume';
import {
  formatCountdown,
  formatCrosshairTime,
  formatIsoTime,
  formatTickMark,
  formatValue,
} from './format';
import {
  type IndicatorDebugState,
  IndicatorLayer,
  type IndicatorValues,
  type ScriptLibraries,
  type ScriptLogs,
  type ScriptStrategy,
} from './indicators/IndicatorLayer';
import { type ChartIndicator, paneAt } from './indicators/model';
import type { ScriptRunner } from './indicators/script';
import { installKeyboard } from './interaction/keyboard';
import { installVerticalDrag } from './interaction/verticalDrag';
import { TimeViewport } from './interaction/viewport';
import { installWheel, isOverPriceAxis, spacingLimits } from './interaction/wheel';
import { PaneStack } from './PaneStack';
import { candleWidth, onCandle } from './pick';
import {
  AXIS_LABEL,
  axisLabelBox,
  axisLabelWidth,
  PRICE_AXIS_MIN_WIDTH,
} from './plugins/axisLabel';
import { CrosshairPrimitive } from './plugins/CrosshairPrimitive';
import { ExtendedPricePrimitive, type ExtendedPriceState } from './plugins/ExtendedPricePrimitive';
import { LastPricePrimitive } from './plugins/LastPricePrimitive';
import { SessionShadePrimitive, type SessionShading } from './plugins/SessionShadePrimitive';
import { isLogScale, readPriceAxis, setLogScale } from './priceAxis';
import { type PriceRange, priceRangeShowing } from './priceZoom';
import { LAST_BAR_NUMBER, ringBars } from './rings';
import type { ChartTheme } from './theme';
import {
  DEFAULT_GESTURE_TUNING,
  type GestureTuning,
  sanitizeTuning,
  type TuningNumber,
} from './tuning';
import { rangeShowing, zoomRange } from './zoom';

/** TradingView defaults: 6 px bars and a right margin of 10 bars. */
export const DEFAULT_BAR_SPACING = 6;
/**
 * Bars asked for at least, per page of older history, with a Pine script on the chart: each page
 * runs the scripts again over every bar, so fewer, bigger pages (zooming out on 4h with the
 * user's VuManChu B, measured 2026-11-15: 39 s of the tab blocked with 1,000-bar pages, 23 s
 * with these).
 */
export const SCRIPT_PAGE_BARS = 5_000;
export const DEFAULT_RIGHT_OFFSET = 10;
/** The coming bars' dates are put on the chart this many bars at a time (docs/SPEC.md §6.35). */
const FUTURE_BARS = 250;
/** TradingView's default price margins: 10% above the highest bar, 8% below the lowest. */
const SCALE_MARGINS = { top: 0.1, bottom: 0.08 };
/** A pane separator under the mouse: the library's own highlight (provisional, §11). */
const PANE_SEPARATOR_HOVER = 'rgba(178, 181, 189, 0.2)';
/** The library's separator between panes, in CSS px. */
const PANE_SEPARATOR = 1;
/**
 * A double-click this soon after a click finished a Path or Polyline was the one that finished it
 * (its second click on its last point, or a click there and a double-click on it): it opens no
 * settings. Ours: a second, longer than a double-click's two clicks usually take (provisional,
 * docs/SPEC.md §11, item 246).
 */
const DOUBLE_CLICK_MS = 1_000;

export interface ChartInstrument {
  pricePrecision: number;
  tickSize: number;
  /** What a Pine script knows of the symbol (syminfo.*; docs/SPEC.md §6.17). */
  ticker?: string;
  /** "BINANCE:XRPUSDT" */
  tickerid?: string;
  description?: string;
  /** Pine's syminfo.type: "crypto", "stock", "fund", "index", "spread". */
  symbolType?: string;
  /** The currency its prices are in. */
  currency?: string;
  /** How prices are written: market caps in thousands to trillions ("price" when absent). */
  format?: PriceFormat;
  resolution: Resolution;
  /** The time zone the time axis shows (UTC when absent): the exchange's, or the user's choice. */
  timezone?: string;
  /** The exchange's own time zone, which a Pine script's calendar values follow (UTC when absent). */
  exchangeTimezone?: string;
  /** The market's trading calendar, for a Pine script's sessions; absent around the clock. */
  schedule?: MarketSchedule;
  /** The hours an intraday chart shows ("regular" when absent). */
  hours?: SessionHours;
  /** Where its bars begin and end, for the countdown (UTC bars when absent). */
  clock?: BarClock;
  /** How far behind real time its data runs, ms. */
  delayMs?: number;
  /** Its base asset, for Volume's legend ("Vol · XRP"). */
  base?: string;
  /** Whether it counts in whole shares, as a position's Qty then does (D9a). */
  wholeShares?: boolean;
  /** Whether its bars carry real traded volume: CRYPTOCAP's and formulas' don't (§6.16). */
  hasVolume?: boolean;
}

/** The chart's background as a Pine color (chart.bg_color); the default for other CSS. */
const scriptColor = (css: string): number =>
  /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(css) ? hexColor(css) : DEFAULT_SYMBOL.background;

/**
 * What a Pine script knows of an instrument (syminfo.* and timeframe.*; docs/SPEC.md §6.17): the
 * chart's, and each symbol a script's requests ask for (§6.18), the same way.
 */
export function instrumentSymbol(instrument: ChartInstrument, background: string): ScriptSymbol {
  return {
    ticker: instrument.ticker ?? '',
    tickerid: instrument.tickerid ?? '',
    description: instrument.description ?? '',
    type: instrument.symbolType ?? 'crypto',
    basecurrency: instrument.base ?? '',
    currency: instrument.currency ?? '',
    mintick: instrument.tickSize,
    timeframe: formatResolution(instrument.resolution),
    hasVolume: instrument.hasVolume ?? true,
    timezone: instrument.exchangeTimezone ?? UTC_ZONE,
    session: instrument.hours ?? 'regular',
    clock: instrument.clock ?? UTC_CLOCK,
    schedule: instrument.schedule ?? null,
    background: scriptColor(background),
  };
}

/** The pre/post-market price line: the price, its "Pre"/"Post" tag and color. */
export type ExtendedPrice = Omit<ExtendedPriceState, 'text'>;

export interface HoverInfo {
  bar: Bar;
  /** The bar before it, for the change figures; null for the very first bar. */
  previous: Bar | null;
  /** Its place in the chart's bars, for the indicators' values (indicatorValues). */
  index: number;
}

export interface ChartControllerOptions {
  theme: ChartTheme;
  /** The bar under the cursor, or null once the cursor leaves the pane. */
  onHover?: (info: HoverInfo | null) => void;
  /**
   * Called when less than two screens of history remain to the left of the view, with how many
   * bars short it is (indicators' warm-up included), so they can come in one page.
   */
  onNeedHistory?: (bars: number) => void;
  /** Each gesture setting a wheel or trackpad gesture used (see WheelOptions.onGesture). */
  onGesture?: (setting: TuningNumber) => void;
  /**
   * After a pane separator is dragged: each indicator pane's height as a share of the price
   * pane's, by its indicator's id, to keep.
   */
  onPaneHeights?: (heights: Record<string, number>) => void;
  /** The panes moved or resized (see paneLayout), e.g. so their legends follow. */
  onLayout?: () => void;
  /**
   * Runs each Pine script in a worker of its own (docs/SPEC.md §6.23), so the page never waits
   * on one; without it, scripts run in the page.
   */
  scriptRunner?: ScriptRunner;
  /**
   * A script's results came from its worker and were drawn: its errors, logs, strategy, requests
   * and legend values may have changed.
   */
  onScripts?: () => void;
  /**
   * The user's drawings (docs/SPEC.md §6.24): each edit made on the chart (the app keeps and
   * saves them, and gives them back with setDrawings), the selection, and a tool's end.
   */
  drawings?: DrawingEvents;
  /**
   * How many views Zoom out can go back to, each time it changes: one more for each Zoom in, one
   * fewer for each Zoom out, none after another symbol or interval, or a reset (D6a).
   */
  onZoomSteps?: (steps: number) => void;
  /**
   * A right-click on the candles (core's BARS_ID) or on an indicator (its id), where no drawing
   * is under the pointer: its menu opens there, in window px (docs/SPEC.md §4.47).
   */
  onSeriesMenu?: (id: string, x: number, y: number) => void;
  /**
   * The candles (core's BARS_ID) or an indicator selected on the chart (§4.52), or none any more:
   * let go, or drawings selected in their place.
   */
  onSeriesSelect?: (id: string | null) => void;
  /** A double-click on the candles or an indicator's line: its settings open. */
  onSeriesOpen?: (id: string) => void;
  /** A click of the mouse wheel on an indicator: it goes, as TradingView's do. */
  onSeriesRemove?: (id: string) => void;
  /** The candles' price scale turned its auto-scale on or off, by whatever gesture (D7f). */
  onAutoScale?: (on: boolean) => void;
  /** A right-click on the candles' price scale: its menu opens there, in window px (D7f). */
  onScaleMenu?: (x: number, y: number) => void;
  /** ⌥L (Alt + L): the app turns its logarithmic scale on or off (setLogScale; D7f). */
  onLogKey?: () => void;
  /**
   * Where an emoji's picture is, for the Emoji tool and the Signpost's Emoji pin (D5d1): the
   * app's own files; without it, emojis are written in the system's emoji font.
   */
  emojiUrl?: EmojiUrl;
  /**
   * Where an Image's picture is, by its file's name (D5d2): the gateway's; without it, an Image
   * shows as a grey box.
   */
  imageUrl?: ImageUrl;
}

/** A snapshot of the chart's state for tests and diagnostics. */
export interface ChartDebugState {
  logicalRange: LogicalRange | null;
  scrollPosition: number;
  width: number;
  priceRange: { from: number; to: number } | null;
  autoScale: boolean;
  /** The candles' price scale is logarithmic (D7f). */
  logScale: boolean;
  barCount: number;
  firstBarTime: number | null;
  lastBar: Bar | null;
  paneWidth: number;
  paneHeight: number;
  /** The symbol's bars drawn: false while the Object tree's eye hides them (D3c3). */
  seriesVisible: boolean;
  /** The Image's pictures kept, in or on their way (D5d2): one for each picture shown. */
  imagePictures: number;
  /** The last-price label as drawn on the price axis. */
  lastPriceLabel: { text: string; countdown: string | null; color: string } | null;
  /** The pre/post-market price line's label, when one shows. */
  extendedPriceLabel: { text: string; tag: string; color: string } | null;
  /** The pre/post market background bands drawn last (pane x, CSS px). */
  sessionBands: readonly { left: number; right: number; color: string }[];
  priceAxisWidth: number;
  /** The indicators drawn, in the legend's order. */
  indicators: IndicatorDebugState[];
  /** The chart's bars a script's barcolor() colors: each one's index and body color. */
  barColors: { index: number; color: string }[];
  /**
   * Every pane, the price pane first: its height in CSS px, stretch factor, auto-scale and
   * whether its scale is logarithmic.
   */
  panes: { height: number; stretch: number; autoScale: boolean; logScale: boolean }[];
}

/**
 * A bar as the candles draw it. `body`: a script's barcolor() color, which takes only the body's
 * place: the wick and the border keep the chart's up and down colors (the Pine manual's figure of
 * Bar coloring).
 */
const toCandle = (bar: Bar, time: number, body?: string | null): CandlestickData<Time> => ({
  time: time as UTCTimestamp,
  open: bar.open,
  high: bar.high,
  low: bar.low,
  close: bar.close,
  ...(body ? { color: body } : {}),
});

const UTC_ZONES = new Set(['Etc/UTC', 'UTC']);

const extendedLabel = (state: ExtendedPriceState | null) =>
  state ? { text: state.text, tag: state.tag, color: state.color } : null;

/** Index of the bar opening at `time` in an ascending array, or -1. */
function indexOfTime(bars: readonly Bar[], time: number): number {
  let low = 0;
  let high = bars.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    const t = bars[mid]?.time ?? 0;
    if (t === time) return mid;
    if (t < time) low = mid + 1;
    else high = mid - 1;
  }
  return -1;
}

/** A Fib tool's label or level's text as painted (the debug state's; D7a). */
interface LevelTextShown {
  value: string;
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * A view Zoom in left, for Zoom out to go back to (D6a): the bars shown, and the prices and
 * auto-scale of the pane it zoomed into, on that pane's scale series.
 */
interface ZoomView {
  range: { from: number; to: number };
  series: ISeriesApi<SeriesType> | null;
  prices: PriceRange | null;
  autoScale: boolean;
}

/**
 * The candlestick chart: Lightweight Charts configured like TradingView, plus our own price-axis
 * labels and gesture handling. Purely imperative, so live updates never involve React.
 */
export class ChartController {
  private readonly chart: IChartApi;
  private readonly series: ISeriesApi<'Candlestick'>;
  /**
   * An invisible series holding one empty point at the first bar's time, so the candles are never
   * the only series with data. Setting a lone series' data again over the same times, Lightweight
   * Charts 5.2.1 rebuilds its map of time points but keeps its sorted list of the old ones; a script's
   * series given its data after that, then the candles set again (barcolor()'s colors), dropped the
   * last bar's place to 0 and every frame threw "Value is null" (reproduced on the library alone,
   * 2026-11-16; 5.3.0 fixes it in replaceTimeScalePoints). Scripts in workers made it likely: their
   * series wait empty while the candles are set (docs/SPEC.md §11, item 139).
   *
   * On the candles' scale and the lowest of its pane, it also gives that scale its format, the
   * candles' own: a scale takes the format of its lowest series, which would else be an overlay
   * behind the candles (Lightweight Charts 5.2.1, updateFormatter; §6.26).
   */
  private readonly anchor: ISeriesApi<'Line'>;
  private readonly theme: ChartTheme;
  private readonly options: ChartControllerOptions;
  private readonly font: string;
  private readonly lastPrice: LastPricePrimitive;
  private readonly extendedPrice: ExtendedPricePrimitive;
  /** The pre/post-market price asked for, shown while the bars are (setSeriesHidden). */
  private extendedWanted: ExtendedPrice | null = null;
  /** The symbol's bars hidden (D3c3). */
  private seriesHidden = false;
  /** The price scale's auto-scale as last told, and whether a check of it is on its way (D7f). */
  private autoTold = true;
  private autoCheck = false;
  /** The candles' place in the paint order (setBarsPlace). */
  private barsPlace: number = BARS_PLACE;
  /** Where the volume profiles' bars come from (D9c). */
  private profileFeed: ProfileFeed | null = null;
  private readonly sessionShade: SessionShadePrimitive;
  private readonly crosshair: CrosshairPrimitive;
  private readonly cleanups: (() => void)[] = [];
  private readonly viewport: TimeViewport;
  private readonly indicators: IndicatorLayer;
  /** The user's drawings, and the layer that paints them on each pane's scale series. */
  private readonly drawings: DrawingEngine;
  private readonly drawingLayers = new Map<ISeriesApi<SeriesType>, DrawingLayer>();
  /** The candles, the indicators and the drawings in one paint order on each pane. */
  private readonly stack: PaneStack;
  /** The candles (BARS_ID) or the indicator selected (§4.52), never with drawings selected. */
  private selected: string | null = null;
  /** The pointer that pressed on an indicator, while it's down: a closed hand. */
  private seriesPointer: number | null = null;
  /** The number of the chart's first bar, which the selection's rings are counted by. */
  private firstBarNumber = 0;
  private indicatorIds: ReadonlySet<string> = new Set();
  private readonly drawingLayerHost: DrawingLayerHost;
  private readonly images: ImagePictures;
  /** The views Zoom in left, the latest last (D6a). */
  private zoomViews: ZoomView[] = [];
  /** Presses the drawings took: the chart's own drags leave them alone. */
  private readonly takenPresses = new WeakSet<PointerEvent>();
  /** The pointer whose press the drawings took, while it's down. */
  private drawingPointer: number | null = null;
  /** When a release last finished a Path or Polyline by a click on its point (event time, ms). */
  private placedByClickAt = Number.NEGATIVE_INFINITY;
  private drawingCursor: string | null = null;
  /** A canvas of its own that measures the drawings' text (D5a), made when first asked. */
  private textContext: CanvasRenderingContext2D | null = null;
  /** The font last given it, as given (the canvas writes it back its own way). */
  private textFont = '';
  private bars: Bar[] = [];
  /** Some bar's body has a script's barcolor() color. */
  private recolored = false;
  /** The first bar is the pair's listing, where TradingView's history starts too. */
  private fromListing = false;
  /** The exchange has no bars older than the chart's first (drawings: a regression trend). */
  private historyEnded = false;
  /** The indicator panes' heights last applied or told, to tell only a change. */
  private paneHeights: Record<string, number> = {};
  private layoutFrame = 0;
  /** The chart's time for each bar: its UTC time shifted to the exchange's local clock. */
  private displayTimes: number[] = [];
  /** The coming bars' times on the chart, after the last bar's: its dates ahead. */
  private futureTimes: number[] = [];
  private instrument: ChartInstrument | null = null;
  /** What each currency is worth, for the positions in another one than the symbol's (D9a). */
  private exchangeRates: ExchangeRates | null = null;
  /** Seconds to add to a UTC time for the exchange's local time, or null for UTC. */
  private shift: ((seconds: number) => number) | null = null;
  private tuning: GestureTuning = DEFAULT_GESTURE_TUNING;
  private countdownTimer: ReturnType<typeof setTimeout> | undefined;
  private axisWidth = 0;
  private measureContext: CanvasRenderingContext2D | null = null;
  /** Prices of the tick labels currently on the price axis. */
  private tickPrices: readonly number[] = [];

  constructor(container: HTMLElement, options: ChartControllerOptions) {
    const { theme } = options;
    this.theme = theme;
    this.options = options;
    this.font = `${theme.fontSize}px ${theme.fontFamily}`;

    this.chart = createChart(container, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: theme.background },
        textColor: theme.axisText,
        fontFamily: theme.fontFamily,
        fontSize: theme.fontSize,
        attributionLogo: true,
        panes: {
          separatorColor: theme.paneSeparator,
          separatorHoverColor: PANE_SEPARATOR_HOVER,
          enableResize: true,
        },
      },
      grid: { vertLines: { color: theme.grid }, horzLines: { color: theme.grid } },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: theme.crosshair,
          width: 1,
          style: LineStyle.LargeDashed,
          labelBackgroundColor: theme.crosshairLabel,
        },
        // The price label is drawn by CrosshairPrimitive in TradingView's style.
        horzLine: {
          color: theme.crosshair,
          width: 1,
          style: LineStyle.LargeDashed,
          labelVisible: false,
        },
      },
      rightPriceScale: { borderVisible: false, scaleMargins: SCALE_MARGINS },
      timeScale: {
        borderVisible: false,
        barSpacing: DEFAULT_BAR_SPACING,
        rightOffset: DEFAULT_RIGHT_OFFSET,
        // A new bar takes the first of the dates ahead: the view still follows it.
        allowShiftVisibleRangeOnWhitespaceReplacement: true,
        minBarSpacing: 0.5,
        // Tick bars are numbered, not timed: label them with their first trade's time. Other
        // intervals keep the library's own labels (null).
        tickMarkFormatter: (time: Time) => {
          const start = this.isTicks() ? this.tickStart(time as number) : undefined;
          return start === undefined ? null : formatTickMark(start);
        },
      },
      // The wheel is ours (see installWheel); dragging, pinching and the axes stay with the library.
      handleScroll: {
        mouseWheel: false,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: true,
      },
      handleScale: {
        mouseWheel: false,
        pinch: true,
        axisPressedMouseMove: { time: true, price: true },
        axisDoubleClickReset: { time: true, price: true },
      },
      kineticScroll: { mouse: true, touch: true },
      localization: { locale: 'en-US' },
    });

    this.viewport = new TimeViewport(this.chart);
    this.series = this.chart.addSeries(CandlestickSeries, {
      upColor: theme.up,
      downColor: theme.down,
      borderUpColor: theme.up,
      borderDownColor: theme.down,
      wickUpColor: theme.up,
      wickDownColor: theme.down,
      // Replaced by LastPricePrimitive.
      priceLineVisible: false,
      lastValueVisible: false,
    });
    this.anchor = this.chart.addSeries(LineSeries, {
      visible: false,
      lastValueVisible: false,
      priceLineVisible: false,
      crosshairMarkerVisible: false,
    });
    this.stack = new PaneStack(this.chart, {
      lines: (pane, x, y) => this.indicators.linesAt(pane.paneIndex(), { x, y }),
      candle: (pane, x, y) => (pane.paneIndex() === 0 && this.candleAt({ x, y }) ? BARS_ID : null),
    });

    const axis = { tickYs: () => this.tickYs(), background: theme.background };
    this.sessionShade = new SessionShadePrimitive(() => this.bars);
    this.extendedPrice = new ExtendedPricePrimitive(this.font, theme.labelText, axis, () =>
      this.lastPriceBox(),
    );
    this.lastPrice = new LastPricePrimitive(this.font, theme.labelText, axis);
    this.crosshair = new CrosshairPrimitive(theme.crosshairLabel, theme.labelText, this.font, axis);
    // Drawn in this order: the last price over a pre/post-market price at the same level.
    this.series.attachPrimitive(this.sessionShade);
    this.series.attachPrimitive(this.extendedPrice);
    this.series.attachPrimitive(this.lastPrice);
    this.series.attachPrimitive(this.crosshair);
    // Every way the scale changes (the library's own drags and double-click too) asks the series
    // for its views again: a change of its auto-scale is seen here.
    this.series.attachPrimitive({ updateAllViews: () => this.watchAutoScale() });
    this.indicators = new IndicatorLayer(this.chart, theme, this.font, this.series, {
      ...(options.scriptRunner ? { runner: options.scriptRunner } : {}),
      onScripts: () => this.scriptsChanged(),
      logicalOf: (time) => this.drawings.logicalOf(time),
    });
    // Zoom in's area is the chart's to zoom into (D6a).
    const events = options.drawings ?? {};
    this.drawings = new DrawingEngine(this.drawingHost(), {
      ...events,
      // Drawings or a series, never both: TradingView's selection is one or the other (§4.52).
      onSelect: (ids) => {
        if (ids.length > 0) this.setSelected(null);
        events.onSelect?.(ids);
      },
      onZoom: (area) => {
        this.zoomInto(area);
        events.onZoom?.(area);
      },
    });
    // Each emoji's picture comes in once: the drawings are painted again with it.
    const pictures = new EmojiPictures(options.emojiUrl ?? null, () => this.paintDrawings());
    // Each Image's picture too (D5d2).
    this.images = new ImagePictures(options.imageUrl ?? null, () => this.paintDrawings());
    this.drawingLayerHost = {
      engine: this.drawings,
      pictures,
      images: this.images,
      background: theme.background,
      fontFamily: theme.fontFamily,
      fontSize: theme.fontSize,
      formatPrice: (pane, price) => this.drawingPrice(pane, price),
      formatTime: (time) => this.timeLabel(time),
      tickSize: (pane) => (pane === 0 ? (this.instrument?.tickSize ?? 0.01) : 0.01),
      tickYs: (pane) => (pane === 0 ? this.tickYs() : this.indicators.paneTickYs(pane)),
      axisBackground: theme.background,
      barsPlace: () => this.barsPlace,
      rings: {
        at: (pane) => this.selectionRings(pane),
        pointed: () => this.selected !== null && this.stack.hovered() === this.selected,
      },
    };
    this.syncDrawingLayers();

    const onCrosshairMove = (param: MouseEventParams<Time>) => this.onCrosshairMove(param);
    this.chart.subscribeCrosshairMove(onCrosshairMove);
    const onRangeChange = (range: LogicalRange | null) => {
      this.checkHistory(range);
      this.reachAhead(range);
    };
    this.chart.timeScale().subscribeVisibleLogicalRangeChange(onRangeChange);
    // The price scale grows and shrinks with its labels: what's laid beside it, and its gear and
    // buttons, follow (D7f).
    const onTimeScaleSize = () => this.options.onLayout?.();
    this.chart.timeScale().subscribeSizeChange(onTimeScaleSize);
    // The library resizes panes itself: while a separator is dragged, the panes' legends
    // follow it, and its new heights are told when the pointer is let go.
    let resizing = false;
    let frame = 0;
    const element = this.chart.chartElement();
    const onPointerDown = (event: PointerEvent) => {
      resizing = event.target instanceof HTMLElement && event.target.style.cursor === 'row-resize';
    };
    const onPointerMove = () => {
      if (!resizing || frame !== 0) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        this.options.onLayout?.();
      });
    };
    const onPointerUp = () => {
      if (!resizing) return;
      resizing = false;
      this.tellPaneHeights();
      this.options.onLayout?.();
    };
    element.addEventListener('pointerdown', onPointerDown, { capture: true });
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    // The drawings take a press on one of them, or any while a tool is chosen; the chart's own
    // drags (panning, the price scale's) then leave it alone. Added before the vertical drag's
    // listener, which runs after this one and asks.
    const onDrawingDown = (event: PointerEvent) => this.drawingDown(event);
    const onDrawingMove = (event: PointerEvent) => this.drawingMove(event);
    const onDrawingUp = (event: PointerEvent) => this.drawingUp(event, false);
    const onDrawingCancel = (event: PointerEvent) => this.drawingUp(event, true);
    const onDrawingOpen = (event: MouseEvent) => this.drawingOpen(event);
    const onDrawingMenu = (event: MouseEvent) => this.drawingMenu(event);
    element.addEventListener('pointerdown', onDrawingDown, { capture: true });
    element.addEventListener('dblclick', onDrawingOpen);
    element.addEventListener('contextmenu', onDrawingMenu);
    window.addEventListener('pointermove', onDrawingMove);
    window.addEventListener('pointerup', onDrawingUp);
    window.addEventListener('pointercancel', onDrawingCancel);
    const sizes = new ResizeObserver(() => this.options.onLayout?.());
    sizes.observe(element);

    this.cleanups.push(
      () => this.chart.unsubscribeCrosshairMove(onCrosshairMove),
      () => this.chart.timeScale().unsubscribeVisibleLogicalRangeChange(onRangeChange),
      () => this.chart.timeScale().unsubscribeSizeChange(onTimeScaleSize),
      () => element.removeEventListener('pointerdown', onPointerDown, { capture: true }),
      () => window.removeEventListener('pointermove', onPointerMove),
      () => window.removeEventListener('pointerup', onPointerUp),
      () => cancelAnimationFrame(frame),
      () => element.removeEventListener('pointerdown', onDrawingDown, { capture: true }),
      () => window.removeEventListener('pointermove', onDrawingMove),
      () => window.removeEventListener('pointerup', onDrawingUp),
      () => window.removeEventListener('pointercancel', onDrawingCancel),
      () => element.removeEventListener('dblclick', onDrawingOpen),
      () => element.removeEventListener('contextmenu', onDrawingMenu),
      () => sizes.disconnect(),
      installWheel(this.chart, this.viewport, {
        tuning: () => this.tuning,
        lastPrice: () => this.bars.at(-1)?.close ?? null,
        priceAxisAt: (x, y) => {
          const pane = this.paneAtPoint(y);
          const size = { width: this.chart.paneSize(0).width, height: pane?.height ?? 0 };
          return pane && isOverPriceAxis(x, pane.y, size) ? pane : null;
        },
        ...(options.onGesture ? { onGesture: options.onGesture } : {}),
      }),
      () => this.viewport.clear(),
      installVerticalDrag(
        this.chart,
        (y) => this.paneAtPoint(y),
        (event) => this.takenPresses.has(event),
      ),
      installKeyboard({
        reset: () => this.resetView(),
        ...(options.onLogKey ? { toggleLog: options.onLogKey } : {}),
        zoom: (notches) => this.zoom(notches),
        scrollBars: (bars) => this.scrollBars(bars),
        // Not while a dialog or a menu has the keys (a menu's arrows move through its items).
        nudge: (bars, dy) =>
          document.querySelector('[role="dialog"], [role="menu"]') === null &&
          this.drawings.nudge(bars, dy),
      }),
    );
    this.scheduleCountdown();
  }

  setInstrument(instrument: ChartInstrument): void {
    this.instrument = instrument;
    const { pricePrecision: precision, tickSize, resolution, format } = instrument;
    // Lightweight Charts has no time zones; it shows UTC, so local times go in as if they were
    // (its docs' own advice). Bars keep their real times everywhere else.
    const zone =
      instrument.timezone && !UTC_ZONES.has(instrument.timezone)
        ? timeZone(instrument.timezone)
        : null;
    this.shift = zone ? (seconds) => seconds + zone.offset(seconds * 1000) / 1000 : null;
    // The candles' own format, not the chart's: each indicator pane's scale writes its own. The
    // anchor has it too, which is the scale's lowest series and so writes its labels.
    const priceFormat: PriceFormatCustom = {
      type: 'custom',
      minMove: tickSize,
      formatter: (price: number) => formatValue(price, precision, format),
      // Also records where the tick labels are, so our labels can hide the ones they hit.
      tickmarksFormatter: (prices: readonly number[]) => {
        this.tickPrices = [...prices];
        return prices.map((price) => formatValue(price, precision, format));
      },
    };
    this.anchor.applyOptions({ priceFormat });
    this.series.applyOptions({ priceFormat });
    this.indicators.setSymbol(
      { base: instrument.base ?? '', hasVolume: instrument.hasVolume ?? true },
      { symbol: instrumentSymbol(instrument, this.theme.background), priceDecimals: precision },
    );
    this.chart.applyOptions({
      localization: {
        locale: 'en-US',
        timeFormatter: (time: Time) => {
          // A tick bar's `time` is its number; show when its first trade happened.
          const start = resolution.unit === 'tick' ? this.tickStart(time as number) : undefined;
          const seconds = start === undefined ? (time as number) : start / 1000;
          return formatCrosshairTime(seconds, resolution);
        },
      },
      timeScale: {
        timeVisible: isIntraday(resolution),
        secondsVisible: resolution.unit === 'second' || resolution.unit === 'tick',
      },
    });
    this.refreshLastPrice();
    // Another interval spaces future bars differently, and shows other drawings (Visibility).
    this.drawings.barsChanged();
  }

  /**
   * Replaces all data. `fromListing`: the first bar is the pair's listing, where TradingView's
   * history starts too, so indicators start where TradingView's do (BarsResponse.fromListing).
   */
  setBars(bars: readonly Bar[], fromListing = false, hasMore = true): void {
    this.bars = [...bars];
    this.fromListing = fromListing;
    this.historyEnded = !hasMore;
    this.firstBarNumber = LAST_BAR_NUMBER - (bars.length - 1);
    this.setSeriesData();
    this.refreshLastPrice();
  }

  /**
   * Adds older history on the left; the view stays where it is. `fromListing` as for setBars;
   * `hasMore` false once the exchange has none older (BarsResponse.hasMore).
   */
  prependBars(older: readonly Bar[], fromListing = false, hasMore = true): void {
    const first = this.bars[0]?.time ?? Number.POSITIVE_INFINITY;
    const fresh = older.filter((bar) => bar.time < first);
    if (fresh.length === 0 && fromListing === this.fromListing) {
      // Only the history's end learned: a regression trend waiting for older bars stops waiting.
      if (this.historyEnded !== !hasMore) {
        this.historyEnded = !hasMore;
        this.drawings.barsChanged();
      }
      return;
    }
    this.bars = [...fresh, ...this.bars];
    this.firstBarNumber -= fresh.length;
    this.fromListing = fromListing;
    this.historyEnded = !hasMore;
    this.setSeriesData(fresh.length);
    // A scroll asked for in this frame counted the bars before the page came.
    this.viewport.shift(fresh.length);
  }

  /** Replaces everything from the first of `recent` onward, e.g. to refill a gap after a reconnect. */
  mergeRecent(recent: readonly Bar[]): void {
    const first = recent[0];
    if (!first) return;
    this.bars = [...this.bars.filter((bar) => bar.time < first.time), ...recent];
    this.setSeriesData();
    this.refreshLastPrice();
  }

  /**
   * The indicators to draw, in the legend's order (docs/SPEC.md §6.16): added, changed and
   * removed ones are brought in line, each computed over the chart's bars.
   */
  setIndicators(indicators: readonly ChartIndicator[]): void {
    this.indicatorIds = new Set(indicators.map(({ id }) => id));
    // One removed isn't selected any more.
    if (this.selected !== null && !this.selectable(this.selected)) this.setSelected(null);
    this.indicators.set(indicators);
    this.afterIndicators();
  }

  /**
   * The Pine libraries scripts import (docs/SPEC.md §5.17): the scripts that import compile again
   * with them when they change.
   */
  setLibraries(libraries: ScriptLibraries): void {
    this.indicators.setLibraries(libraries);
    this.afterIndicators();
  }

  /** After the indicators changed: bar colors, pane heights, history and the panes' layout. */
  private afterIndicators(): void {
    this.recolorBars();
    // An indicator's pane came, went or was built again: its drawings' layer follows its scale.
    this.syncDrawingLayers();
    this.paneHeights = this.indicators.paneHeights();
    // A new indicator may wait on older bars than the chart has.
    this.checkHistory(this.chart.timeScale().getVisibleLogicalRange());
    // The library lays a new pane out on its next frame: tell of the layout then, too.
    this.options.onLayout?.();
    cancelAnimationFrame(this.layoutFrame);
    this.layoutFrame = requestAnimationFrame(() => this.options.onLayout?.());
  }

  /** The price scale's width in px: what an overlay at the chart's right keeps clear of (D3b). */
  priceAxisWidth(): number {
    return this.chart.priceScale('right').width();
  }

  /**
   * The candles' price scale, from the chart's top, and the corner under every pane's scale, in
   * the time scale's row (CSS px), for its gear and its A and L (D7f). From the chart's left: the
   * library draws on an even number of px, 1 short of an odd space's right and bottom edges.
   */
  priceScaleBox(): {
    left: number;
    width: number;
    height: number;
    corner: { top: number; height: number };
  } {
    const { width, height } = this.chart.paneSize(0);
    const below = this.paneTops().at(-1) ?? 0;
    return {
      left: width,
      width: this.priceAxisWidth(),
      height,
      corner: {
        top: below + (this.chart.panes().at(-1)?.getHeight() ?? 0),
        height: this.chart.timeScale().height(),
      },
    };
  }

  /**
   * Each pane's place in the chart (CSS px from its top), the price pane first, and the
   * indicator in it (none for the price pane), for the panes' legends.
   */
  paneLayout(): { top: number; height: number; indicator: string | null }[] {
    const owners = this.indicators.paneOwners();
    let top = 0;
    return this.chart.panes().map((pane, index) => {
      const height = pane.getHeight();
      const box = { top, height, indicator: owners.get(index) ?? null };
      top += height + PANE_SEPARATOR;
      return box;
    });
  }

  /** Each indicator's values on bar `index` (HoverInfo.index), NaN where none shows. */
  indicatorValues(index: number): IndicatorValues[] {
    return this.indicators.valuesAt(index);
  }

  /** Why each script on the chart draws nothing, by its id: its compile or runtime error. */
  indicatorErrors(): Map<string, string> {
    return this.indicators.errors();
  }

  /** Each logging script's Pine Logs, in the legend's order (IndicatorLayer.logs). */
  scriptLogs(): ScriptLogs[] {
    return this.indicators.logs();
  }

  /** Each strategy's trades and figures, in the legend's order (the Strategy Tester). */
  scriptStrategies(): ScriptStrategy[] {
    return this.indicators.strategies();
  }

  /**
   * Where scripts' requests get their data from (docs/SPEC.md §6.18): the app's loader. The
   * scripts run again with it.
   */
  setRequestFeed(feed: RequestFeed | undefined): void {
    this.indicators.setFeed(feed);
    this.recolorBars();
  }

  /** The contexts the scripts on the chart ask for: all they use, and those not loaded yet. */
  scriptRequests(): { used: RequestKey[]; missing: RequestKey[] } {
    return this.indicators.requests();
  }

  /** The scripts waiting for their requests' data, by id (their legend rows say so). */
  waitingIndicators(): Set<string> {
    return this.indicators.waiting();
  }

  /**
   * A requested context's data changed: the scripts that request run again, afresh after a page
   * of its history arrived, or their live bar after a live update.
   */
  requestsChanged(kind: 'history' | 'live'): void {
    this.indicators.refreshRequests(kind);
    this.recolorBars();
  }

  /**
   * Applies a live update to the current bar or opens a new one. A `historical` update corrects
   * an earlier bar (the exchange's final word on it); other stale updates are ignored.
   */
  updateBar(bar: Bar, historical = false): void {
    const last = this.bars.at(-1);
    let change: BarChange;
    let index = this.bars.length - 1;
    if (!last || bar.time > last.time) {
      const time = this.displayTime(bar.time, this.displayTimes.at(-1));
      const reached = this.futureTimes.length;
      const next = this.futureTimes[0] === time;
      // The next bar dated ahead takes its date's place. Any other (after minutes without a
      // trade): the dates go first, or those before it would stay as empty bars.
      if (next) this.futureTimes.shift();
      else if (reached > 0) this.anchor.setData(this.anchorData([]));
      this.bars.push(bar);
      this.displayTimes.push(time);
      this.series.update(toCandle(bar, time));
      // As many dates ahead as the view had reached.
      if (!next && this.datesBars()) this.setDatesAhead(Math.max(FUTURE_BARS, reached));
      change = 'new';
      index = this.bars.length - 1;
      this.drawings.barsChanged();
    } else if (bar.time === last.time) {
      this.bars[this.bars.length - 1] = bar;
      this.series.update(toCandle(bar, this.displayTimes.at(-1) ?? bar.time));
      change = 'tick';
    } else {
      index = historical ? indexOfTime(this.bars, bar.time) : -1;
      if (index < 0) return;
      this.bars[index] = bar;
      this.series.update(toCandle(bar, this.displayTimes[index] ?? bar.time), true);
      this.drawings.barCorrected();
      change = 'correction';
    }
    this.indicators.update(this.bars, this.displayTimes, change, index);
    // The update drew the bar in the chart's own colors: its barcolor() color goes back on.
    this.recolorBars(index);
    this.refreshLastPrice();
  }

  firstBarTime(): number | null {
    return this.bars[0]?.time ?? null;
  }

  /**
   * TradingView's pre/post market hours background, for a chart showing extended hours:
   * which bars are pre- or post-market and their colors. Null hides it.
   */
  setSessionShading(shading: SessionShading | null): void {
    this.sessionShade.update(shading);
  }

  /** TradingView's pre/post-market price line, for a chart showing regular hours; null hides it. */
  setExtendedPrice(price: ExtendedPrice | null): void {
    this.extendedWanted = price;
    this.extendedPrice.update(
      price && !this.seriesHidden ? { ...price, text: this.format(price.price) } : null,
    );
  }

  /**
   * The symbol's bars hidden or shown (the Object tree's eye on its row, D3c3): hidden, no candles
   * and none of their price labels, the scales as they were (Lightweight Charts leaves a hidden
   * series out of the autoscale and keeps the range when nothing else is on it), as TradingView's
   * GIF of October 2025 shows. Drawings, indicators and the crosshair stay.
   */
  setSeriesHidden(hidden: boolean): void {
    if (hidden === this.seriesHidden) return;
    this.seriesHidden = hidden;
    this.series.applyOptions({ visible: !hidden });
    this.refreshLastPrice();
    this.setExtendedPrice(this.extendedWanted);
  }

  /**
   * The candles' price scale logarithmic, or regular (the scale's menu and its L, D7f): auto-scale
   * as it was, and with it off the prices at the scale's ends too. The indicators' own panes stay
   * regular.
   */
  setLogScale(log: boolean): void {
    setLogScale(this.series, this.chart.paneSize(0).height, log);
  }

  /** The price scale fits the bars shown, or stays at the prices it shows (its menu and its A). */
  setAutoScale(on: boolean): void {
    this.series.priceScale().setAutoScale(on);
  }

  /** Tells the app once the price scale's auto-scale changed, after the library's work is done. */
  private watchAutoScale(): void {
    const auto = () => this.series.priceScale().options().autoScale;
    if (this.autoCheck || auto() === this.autoTold) return;
    this.autoCheck = true;
    queueMicrotask(() => {
      this.autoCheck = false;
      const on = auto();
      // A gesture reading the scale turns it off for a moment (priceAxis.ts): no change.
      if (on === this.autoTold) return;
      this.autoTold = on;
      this.options.onAutoScale?.(on);
    });
  }

  /**
   * The candles' place in the paint order, among the indicators and the drawings (core's
   * paintOrder.ts): Visual order and the Object tree move them (docs/SPEC.md §4.47).
   */
  setBarsPlace(z: number): void {
    if (z === this.barsPlace) return;
    this.barsPlace = z;
    this.syncDrawingLayers();
    // Another pane's line crossing the indicators' panes goes over or under them by it.
    this.paintDrawings();
  }

  /** The latest bar and the one before it, for the legend when nothing is hovered. */
  latest(): { bar: Bar; previous: Bar | null; index: number } | null {
    const bar = this.bars.at(-1);
    return bar ? { bar, previous: this.bars.at(-2) ?? null, index: this.bars.length - 1 } : null;
  }

  /** Auto-scale on, default zoom, scrolled to the latest bar (TradingView's Alt + R). */
  resetView(): void {
    this.viewport.clear();
    this.series.priceScale().setAutoScale(true);
    this.indicators.autoScale();
    this.chart.timeScale().resetTimeScale();
    this.forgetZooms();
  }

  /**
   * After new data (another interval or symbol): the latest bar at the default right margin,
   * auto-scale on, and the zoom (bar spacing) kept. A measurement goes with the old bars, and
   * Zoom out has nothing to go back to (D6a).
   */
  showLatest(): void {
    this.viewport.clear();
    this.series.priceScale().setAutoScale(true);
    this.indicators.autoScale();
    this.chart.timeScale().scrollToPosition(DEFAULT_RIGHT_OFFSET, false);
    this.drawings.dropMeasurement();
    this.forgetZooms();
  }

  /**
   * Zoom out (D6a): back to the view before the last Zoom in, its bars and the zoomed pane's
   * prices or auto-scale ("a zoom-out icon appears … and returns to the earlier view": NinjaTrader
   * Web's help, which runs TradingView's library; one step a click is ours, §11). False when
   * there's none to go back to.
   */
  zoomOut(): boolean {
    const view = this.zoomViews.pop();
    if (!view) return false;
    this.viewport.set(view.range);
    // The pane's prices, while it's still there (an indicator's pane goes with its indicator).
    const series = view.series;
    const pane = series === this.series ? 0 : this.paneOfSeries(series);
    if (series && pane !== null) {
      const scale = series.priceScale();
      if (view.autoScale) scale.setAutoScale(true);
      else if (view.prices) {
        const axis = readPriceAxis(series, this.chart.panes()[pane]?.getHeight() ?? 0);
        const { from, to } = view.prices;
        axis?.setRange({ from: axis.toUnits(from), to: axis.toUnits(to) });
      }
    }
    this.options.onZoomSteps?.(this.zoomViews.length);
    return true;
  }

  /** Zooms by notches with the right edge fixed (TradingView's Ctrl/⌘ + ↑/↓). */
  zoom(notches: number): void {
    const range = this.viewport.range();
    if (!range) return;
    this.viewport.set(
      zoomRange(range, this.viewport.width(), notches, null, spacingLimits(this.chart)),
    );
  }

  /**
   * Brings bar `index` to the middle of the view, the zoom kept: a Pine Logs entry's Scroll to
   * bar (Pine docs, Debugging). Its time label, as the crosshair writes it, for the tooltip the
   * pane shows over it; null for a bar the chart doesn't have.
   */
  scrollToBar(index: number): string | null {
    const bar = this.bars[index];
    const range = this.viewport.range();
    if (!bar || !range) return null;
    const half = (range.to - range.from) / 2;
    this.viewport.set({ from: index - half, to: index + half });
    return this.timeLabel(bar.time);
  }

  /** Scrolls by whole bars; negative goes back in time. */
  scrollBars(bars: number): void {
    const range = this.viewport.range();
    if (!range) return;
    this.viewport.set({ from: range.from + bars, to: range.to + bars });
  }

  /**
   * Overrides gesture constants that are still being calibrated against TradingView (used by
   * the dev-only tuning panel). Out-of-range values are clamped; omitted ones are kept.
   */
  setGestureTuning(tuning: Partial<GestureTuning>): void {
    this.tuning = sanitizeTuning(tuning, this.tuning);
  }

  gestureTuning(): GestureTuning {
    return this.tuning;
  }

  debugState(): ChartDebugState {
    const timeScale = this.chart.timeScale();
    const priceScale = this.series.priceScale();
    const pane = this.chart.paneSize();
    return {
      logicalRange: timeScale.getVisibleLogicalRange(),
      scrollPosition: timeScale.scrollPosition(),
      width: timeScale.width(),
      priceRange: priceScale.getVisibleRange(),
      autoScale: priceScale.options().autoScale,
      logScale: isLogScale(this.series),
      barCount: this.bars.length,
      firstBarTime: this.firstBarTime(),
      lastBar: this.bars.at(-1) ?? null,
      paneWidth: pane.width,
      paneHeight: pane.height,
      seriesVisible: this.series.options().visible,
      imagePictures: this.images.count(),
      lastPriceLabel: this.lastPrice.current(),
      extendedPriceLabel: extendedLabel(this.extendedPrice.current()),
      sessionBands: this.sessionShade.drawnBands(),
      priceAxisWidth: this.chart.priceScale('right').width(),
      indicators: this.indicators.debug(),
      // As the candles hold them, not as the scripts would give them.
      barColors: this.series.data().flatMap((point, index) => {
        const color = 'color' in point ? point.color : undefined;
        return color ? [{ index, color }] : [];
      }),
      panes: this.chart.panes().map((pane, index) => {
        const series = index === 0 ? this.series : this.indicators.scaleSeries(index);
        return {
          height: pane.getHeight(),
          stretch: pane.getStretchFactor(),
          autoScale: series ? series.priceScale().options().autoScale : true,
          logScale: series !== null && isLogScale(series),
        };
      }),
    };
  }

  /** The bars the chart holds, oldest first: what the browser tests compute indicators over. */
  debugBars(): Bar[] {
    return [...this.bars];
  }

  /** Chart y (CSS px from its top) of a price in an indicator's own pane, or null. */
  indicatorPriceToY(id: string, price: number): number | null {
    const y = this.indicators.priceToY(id, price);
    if (y === null) return null;
    const pane = this.paneLayout().find((item) => item.indicator === id);
    return pane ? pane.top + y : null;
  }

  /** Pane x of the bar at a logical index (whole bars only). */
  barX(index: number): number | null {
    return this.chart.timeScale().logicalToCoordinate(index as Logical);
  }

  /** The time scale's own time at a bar, the coming ones too; null where it has none (tests). */
  timeAtBar(index: number): number | null {
    const x = this.barX(index);
    return x === null ? null : (this.chart.timeScale().coordinateToTime(x) as number | null);
  }

  /** Pane y of a price, or null when it's off-screen. */
  priceToY(price: number): number | null {
    return this.series.priceToCoordinate(price);
  }

  /** Price at a pane y. */
  yToPrice(y: number): number | null {
    return this.series.coordinateToPrice(y);
  }

  /** A price as the price scale labels it ("1.8T" for a market cap). */
  priceLabel(price: number): string {
    return this.format(price);
  }

  /** The crosshair's time label for a bar time, as the chart draws it. */
  timeLabel(time: number): string {
    const formatter = this.chart.options().localization.timeFormatter;
    const shown = this.shift ? this.shift(time) : time;
    return formatter ? formatter(shown as Time) : String(time);
  }

  // ---- the user's drawings (docs/SPEC.md §6.24) ----

  /** The chart symbol's drawings, as the app keeps them (in drawing order, the last on top). */
  setDrawings(drawings: readonly Drawing[]): void {
    this.drawings.setDrawings(drawings);
    // A picture no drawing shows any more gives its memory back (D5d2).
    this.images.keepOnly(imageFilesOf(drawings));
  }

  /**
   * What each currency is worth, for the positions whose account is in another one than the
   * symbol's (D9a); null while it isn't known, and their amounts then stay out.
   */
  setExchangeRates(rates: ExchangeRates | null): void {
    if (rates === this.exchangeRates) return;
    this.exchangeRates = rates;
    this.drawings.ratesChanged();
  }

  /**
   * Where the volume profiles get their bars, for this symbol and interval (docs/SPEC.md §6.38,
   * D9c), or null for none: until they're in, a profile is two lines where it was placed.
   */
  setProfileFeed(feed: ProfileFeed | null): void {
    this.profileFeed = feed;
    this.drawings.profileFeedChanged();
  }

  /** Some of the profiles' bars came in, or the live one of them changed. */
  profilesChanged(): void {
    this.drawings.profilesChanged();
  }

  /**
   * The chart symbol's drawings that have alerts on them (D6b), and a Fib tool's levels (D7b):
   * each one's clock mark, in its color while one of its alerts is active, grey while they're all
   * stopped. A double-click on a mark tells the app (DrawingEvents' onAlertMark).
   */
  setDrawingAlerts(marks: readonly AlertMark[]): void {
    this.drawings.setAlertMarks(marks);
  }

  /**
   * Where a new Image goes (D5d2): its centre on the bar and price under a page point over the
   * price pane (a picture dropped there), else at the price pane's middle (the Image dialog's Ok,
   * a pasted picture: TradingView's pasted pictures sit at its pane's middle height, measured
   * from the snapshots of its idea of July 2022; provisional §11); with the price pane's size,
   * which its first box fits in. A Text made of pasted text goes at that middle too. Null while
   * the pane has no bars or prices.
   */
  imagePlace(client?: {
    x: number;
    y: number;
  }): { centre: DrawingPoint; room: { width: number; height: number } } | null {
    const { width, height } = this.chart.paneSize(0);
    let x = width / 2;
    let y = height / 2;
    if (client) {
      const box = this.chart.chartElement().getBoundingClientRect();
      const across = client.x - box.left;
      const down = client.y - box.top;
      if (across >= 0 && across < width && down >= 0 && down < height) {
        x = across;
        y = down;
      }
    }
    const centre = this.drawings.pointOn(0, x, y);
    return centre ? { centre, room: { width, height } } : null;
  }

  /**
   * The left toolbar's tool, cursor and modes. The arrow and the eraser hide the crosshair's
   * lines; its labels stay (provisional, §11).
   */
  setDrawingSettings(settings: Partial<DrawingSettings>): void {
    this.drawings.setSettings(settings);
    if (settings.cursor !== undefined) {
      const visible = crosshairLinesShow(settings.cursor);
      this.chart.applyOptions({ crosshair: { vertLine: { visible }, horzLine: { visible } } });
    }
  }

  selectedDrawings(): readonly string[] {
    return this.drawings.selection();
  }

  selectDrawings(ids: readonly string[]): void {
    this.drawings.select(ids);
  }

  /** The wheel over what lies on the chart, a legend: it zooms and pans as over the chart. */
  wheelOver(event: WheelEvent): void {
    event.preventDefault();
    this.chart.chartElement().dispatchEvent(new WheelEvent('wheel', event));
  }

  /** The candles (core's BARS_ID) or the indicator selected, or null (docs/SPEC.md §4.52). */
  selectedSeries(): string | null {
    return this.selected;
  }

  /** Selects the candles or an indicator, letting the drawings go, or neither with null. */
  selectSeries(id: string | null): void {
    if (id !== null && !this.selectable(id)) return;
    if (id !== null && this.drawings.selection().length > 0) this.drawings.select([]);
    this.setSelected(id);
  }

  /** The selection, its rings where they are now and the pointer's look, for the browser tests. */
  debugSelection(): {
    series: string | null;
    rings: { pane: number; x: number; y: number }[];
    cursor: string;
  } {
    const panes = this.chart.panes();
    return {
      series: this.selected,
      rings: panes.flatMap((_, pane) => this.selectionRings(pane).map((at) => ({ pane, ...at }))),
      cursor: panes[0]?.getHTMLElement()?.style.cursor ?? '',
    };
  }

  private selectable(id: string): boolean {
    return id === BARS_ID || this.indicatorIds.has(id);
  }

  private setSelected(id: string | null): void {
    if (id === this.selected) return;
    this.selected = id;
    this.stack.select(id);
    this.paintDrawings();
    this.options.onSeriesSelect?.(id);
  }

  /** The rings of what's selected on a pane, in its px (rings.ts says which bars have them). */
  private selectionRings(pane: number): Pt[] {
    const { selected } = this;
    const range = this.chart.timeScale().getVisibleLogicalRange();
    if (selected === null || !range) return [];
    const { barSpacing } = this.chart.timeScale().options();
    const last = Math.min(this.bars.length - 1, range.to);
    const bars = ringBars(Math.max(0, range.from), last, barSpacing, this.firstBarNumber);
    if (selected !== BARS_ID) {
      const rings = this.indicators.ringPoints(selected, bars);
      return rings?.pane === pane ? rings.points : [];
    }
    if (pane !== 0 || this.seriesHidden) return [];
    return bars.flatMap((bar) => {
      const x = this.barX(bar);
      const y = this.series.priceToCoordinate(this.bars[bar]?.close ?? Number.NaN);
      return x === null || y === null ? [] : [{ x, y }];
    });
  }

  /**
   * Escape: a drawing being drawn or dragged, else the drawings selected, else the tool, else the
   * candles or the indicator selected (ours: TradingView's shortcuts have it for drawings alone,
   * provisional §11).
   */
  cancelDrawing(): boolean {
    if (this.drawings.cancel()) return true;
    if (this.selected === null) return false;
    this.setSelected(null);
    return true;
  }

  /** Delete: the selected drawings go, but locked ones. True when any went. */
  removeSelectedDrawings(): boolean {
    return this.drawings.removeSelected();
  }

  /**
   * The arrow keys: the selected drawings moved by `bars` and `dy` px (D3a). True while any is
   * selected, so the keys don't scroll the chart meanwhile.
   */
  nudgeDrawings(bars: number, dy: number): boolean {
    return this.drawings.nudge(bars, dy);
  }

  /**
   * The chart's symbol as a position's settings write its prices (D9a): its smallest move, their
   * decimals, and the currency they're in; null before it's in.
   */
  symbolPrices(): { tick: number; decimals: number; currency: string } | null {
    if (!this.instrument) return null;
    const { tickSize, pricePrecision, currency = '' } = this.instrument;
    return { tick: tickSize, decimals: pricePrecision, currency };
  }

  /** The bar a drawing's time is on, as its Coordinates tab numbers bars: from the first loaded. */
  drawingBarOf(time: number): number {
    return Math.round(this.drawings.logicalOf(time));
  }

  /** The time of bar `bar` (from the first loaded), past the last at the interval's length. */
  drawingTimeOf(bar: number): number {
    return this.drawings.timeOfLogical(bar);
  }

  /**
   * Where the field to type a drawing's text in goes (D5a), in px from the chart's top left: its
   * text's field as the canvas lays it out, or the one "Add text" would have. Null when it isn't
   * on the chart now.
   */
  drawingTextField(id: string): TextField | null {
    const placed = this.drawings.textField(id);
    const top = placed ? this.paneTops()[placed.pane] : undefined;
    return placed && top !== undefined ? moveField(placed.field, 0, top) : null;
  }

  /** The drawing whose text is typed on the chart now, or null (D5a). */
  drawingTypingId(): string | null {
    return this.drawings.typingId();
  }

  /** The app's field for typing closed: the drawing's text is painted again (D5a). */
  stopDrawingTyping(): void {
    this.drawings.stopTyping();
  }

  /** A Table's cell picked (D5c): the one typed in, or a row or a column is added after. */
  drawingPickedCell(id: string): TableCell | null {
    return this.drawings.pickedCell(id);
  }

  /** The level typed in now on a Fib retracement or extension (D7a), one of its style's levels. */
  drawingTypingLevel(id: string): number | null {
    return this.drawings.typingLevel(id);
  }

  /**
   * Picks a cell of the Table selected alone, or none (D5c): Tab's next cell while it's typed in.
   */
  pickDrawingCell(id: string, cell: TableCell | null): void {
    this.drawings.pickCell(id, cell);
  }

  /**
   * A drawing anchored to its place on its pane, or back to the chart's bars and prices, where it
   * shows now (D5a): null when it can't be placed now.
   */
  drawingAnchored(drawing: Drawing, on: boolean): Drawing | null {
    return this.drawings.anchorToggled(drawing, on);
  }

  /**
   * The drawings' state for the browser tests: the engine's, and each pane's drawings as shown
   * (their points, handles and lines in chart px from the chart's top left).
   */
  debugDrawings(): ReturnType<DrawingEngine['debug']> & {
    /**
     * The drawings' alert marks as painted now (D6b): each one's middle from the chart's top
     * left, its pane, the Fib level it's on (D7b), its color, its alerts' state and its tooltip.
     */
    alertMarks: {
      id: string;
      level: number | null;
      title: string;
      pane: number;
      x: number;
      y: number;
      color: string;
      state: AlertMarkState;
    }[];
    /**
     * The ranges' and Measure's labels as last painted (D6a), by drawing id ('measure' for
     * Measure's): their rows and boxes, from the chart's top left.
     */
    labels: Record<
      string,
      { rows: string[]; left: number; top: number; width: number; height: number }
    >;
    shapes: {
      id: string;
      pane: number;
      points: (Pt | null)[];
      handles: Pt[];
      lines: Pt[][];
      looks: { line: Pt[]; color: string }[];
      /** A round Fib tool's levels' circles and arcs (D7d): the angles clockwise, in radians. */
      arcs: {
        level: number;
        centre: Pt;
        rx: number;
        ry: number;
        from: number;
        to: number;
        color: string;
      }[];
      fills: { points: Pt[]; color: string }[];
      label: string | null;
      /** A shape's outlines and curves (D4a), and whether each closes. */
      paths: { points: Pt[]; closed: boolean }[];
      /** Its ends' arrows: each tip, and the point it points away from (a path's, D4b). */
      arrows: Pt[][];
      /** Its axis marks have labels: a drawing of any number of points' have none (D4b). */
      axisLabels: boolean;
      /** Its solid parts and their edges: an Arrow marker's body, an Arrow mark (D4c). */
      bodies: { points: Pt[]; edge: number }[];
      /**
       * Its handles as painted now: a selected or hovered drawing's, a selected circle's without
       * its centre's while its middle holds its text (D5a); none for any other.
       */
      shownHandles: Pt[];
      /**
       * Its text's field as painted now: its lines' block, its lines, and a Text's box; or the
       * "+ Add text" shown while the pointer is on a shape or line selected alone (D5a). A
       * line's block is turned by `angle` round `pivot`, and its line left out over `gap`
       * (typing on lines).
       */
      field: {
        left: number;
        top: number;
        width: number;
        height: number;
        lines: string[];
        placeholder: boolean;
        box: { left: number; top: number; right: number; bottom: number } | null;
        angle: number;
        pivot: Pt;
        gap: Pt[] | null;
      } | null;
      /**
       * A note's parts as painted now (D5b): its line's ends, its bodies' frames (none for a
       * Pin's marker), the price it writes, and a Pin's text box with its lines while it shows;
       * null for any other drawing.
       */
      note: {
        leader: { from: Pt; to: Pt } | null;
        frames: ({ left: number; top: number; right: number; bottom: number } | null)[];
        price: string | null;
        tip: { left: number; top: number; right: number; bottom: number; lines: string[] } | null;
      } | null;
      /**
       * A Table's grid as painted now (D5c): its columns' and rows' edges, its box, each cell's
       * lines, the cell picked and a border under the pointer or dragged; null for any other.
       */
      table: {
        xs: number[];
        ys: number[];
        box: { left: number; top: number; right: number; bottom: number };
        lines: string[][][];
        picked: TableCell | null;
        edge: { row: number | null; column: number | null } | null;
      } | null;
      /**
       * A Signpost as painted now (D5c): its pole's ends, its label's frame (its border's
       * middle), its lines and its handle; null for any other drawing.
       */
      signpost: {
        pole: Pt[];
        frame: { left: number; top: number; right: number; bottom: number } | null;
        lines: string[];
        placeholder: boolean;
        handle: Pt;
        above: boolean;
        /** Its Emoji pin's plate: its centre, radius and ring (D5d1); null while it's off. */
        pin: { centre: Pt; radius: number; ring: number } | null;
      } | null;
      /**
       * An emoji or an icon as painted now (D5d1): its centre, its box's corners (turned with it,
       * from its top left round) and its picture's size across; null for any other drawing.
       */
      glyph: { centre: Pt; corners: Pt[]; picture: number } | null;
      /**
       * An Image as painted now (D5d2): its centre, its box, and its picture's state (loading,
       * in, or none: the grey box; null before it's first painted); null for any other drawing.
       */
      image: {
        centre: Pt;
        box: { left: number; top: number; right: number; bottom: number };
        picture: 'loading' | 'in' | 'none' | null;
      } | null;
      /**
       * A Fib tool's shown levels as painted now (D7a), in the order of its dialog: each one's
       * ends, its label and its text ("+ Add text" while it shows; the field over the chart shows
       * the one typed in), and where its line is left out round them; null for any other drawing.
       */
      levels:
        | {
            index: number;
            price: number | null;
            ends: Pt[];
            label: LevelTextShown | null;
            text: (LevelTextShown & { placeholder: boolean }) | null;
            gaps: { left: number; top: number; right: number; bottom: number }[];
          }[]
        | null;
      /**
       * A fan's or a Pitchfan's bands, lines and texts in the order they're painted (D7c): a
       * line's own width and style, a text's place; the round Fib tools' curves, by the ends of
       * each part that shows, and the bands between them (D7d); a chart pattern's dotted lines,
       * zigzag and labels, each label's box and what it says (D8a); an Elliott wave's line and
       * labels, each label's circle, if it has one, and its middle (D8b); null for any other
       * drawing.
       */
      steps:
        | (
            | { line: Pt[]; color: string; width: number; lineStyle: string }
            | { curve: Pt[][]; color: string; width: number; lineStyle: string }
            | { fill: Pt[]; color: string }
            | { band: true; color: string }
            | { text: LevelTextShown; color: string }
            | { dots: Pt[]; color: string; width: number; start: number }
            | { path: Pt[]; color: string; width: number }
            | {
                labelBox: { left: number; top: number; right: number; bottom: number } | null;
                value: string;
                color: string;
                textColor: string;
                font: string;
              }
            | {
                mark: string;
                middle: Pt;
                circle: { left: number; top: number; right: number; bottom: number } | null;
                shown: boolean;
                color: string;
                font: string;
              }
          )[]
        | null;
      /**
       * A cycle's own shape (D8c): Cyclic lines' places across; Time cycles' first half circle that
       * shows, how wide each is, how many show and the line they stand on; a Sine line's first
       * point across, its half wave, its middle and how far it goes from that; null for any other
       * drawing.
       */
      cycle:
        | { xs: number[]; join: Pt[] | null }
        | { left: number; width: number; count: number; base: number; fill: string | null }
        | { from: number; half: number; middle: number; reach: number; runs: number }
        | null;
      /**
       * A position (D9a): its box, its levels' heights, its trade's run (from the entry's bar to
       * its end), the dashed line's ends, its labels with their words, and whether they show; null
       * for any other drawing.
       */
      position: {
        box: { left: number; top: number; right: number; bottom: number };
        entry: number;
        target: { y: number; color: string };
        stop: { y: number; color: string };
        ran: { left: number; top: number; right: number; bottom: number; color: string } | null;
        path: Pt[] | null;
        labels: {
          kind: 'target' | 'stop' | 'entry';
          lines: string[];
          box: { left: number; top: number; right: number; bottom: number };
          color: string;
        }[];
        shown: boolean;
      } | null;
      /**
       * A Position forecast, a Bars pattern, a Ghost feed or a Sector as painted now (D9b); null
       * for any other drawing.
       */
      forecasting: ForecastingView | null;
      /** An Anchored VWAP or a volume profile as painted now (D9c); null for any other drawing. */
      volume: VolumeView | null;
      /** The prices it has on the price scale of its own accord (D9c). */
      ownPrices: { price: number; color: string }[];
    }[];
  } {
    const tops = this.paneTops();
    const shapes = this.chart.panes().flatMap((_, pane) =>
      this.drawings.shapes(pane).map((shape) => {
        const top = tops[pane] ?? 0;
        const move = (point: Pt) => ({ x: point.x, y: point.y + top });
        const field = shape.field ?? this.drawings.addTextShown(shape);
        const frame = (rect: { left: number; top: number; right: number; bottom: number }) => ({
          ...rect,
          top: rect.top + top,
          bottom: rect.bottom + top,
        });
        const shown = ({ lines, left, top: y, width, height }: TextField) => ({
          value: lines[0] ?? '',
          left,
          top: y + top,
          width,
          height,
        });
        const { note, table, signpost, cycle, position } = shape;
        const tip = this.drawings.pinTip(shape);
        return {
          id: shape.drawing.id,
          pane,
          points: shape.points.map((point) => (point ? move(point) : null)),
          handles: shape.handles.map(move),
          lines: shape.lines.map((line) => line.map(move)),
          looks: shape.looks.map((look) => ({
            line: [move(look.a), move(look.b)],
            color: look.color,
          })),
          arcs: shape.arcs.map(({ level, centre, rx, ry, from, to, color }) => {
            return { level, centre: move(centre), rx, ry, from, to, color };
          }),
          fills: shape.fills.map((fill) => ({ points: fill.points.map(move), color: fill.color })),
          label: shape.label?.text ?? null,
          paths: shape.paths.map((path) => ({
            points: path.points.map(move),
            closed: path.closed,
          })),
          arrows: shape.arrows.map((arrow) => arrow.map(move)),
          axisLabels: shape.axisLabels,
          bodies: shape.bodies.map((body) => ({ points: body.points.map(move), edge: body.edge })),
          shownHandles: this.drawings.showsHandles(shape.drawing)
            ? this.drawings.handlesOf(shape).map(move)
            : [],
          field: field
            ? {
                left: field.left,
                top: field.top + top,
                width: field.width,
                height: field.height,
                lines: field.lines,
                placeholder: field.placeholder,
                box: field.box && {
                  ...field.box,
                  top: field.box.top + top,
                  bottom: field.box.bottom + top,
                },
                angle: field.angle,
                pivot: move(field.pivot),
                gap: field.gap ? field.gap.map(move) : null,
              }
            : null,
          note: note && {
            leader: note.leader && { from: move(note.leader.from), to: move(note.leader.to) },
            frames: note.bodies.map((body) => body.frame && frame(body.frame)),
            price: note.price?.lines.join('\n') ?? null,
            tip: tip?.body.frame ? { ...frame(tip.body.frame), lines: tip.field.lines } : null,
          },
          table: table && {
            xs: table.xs.slice(),
            ys: table.ys.map((y) => y + top),
            box: frame(table.box),
            lines: table.fields.map((row) => row.map((field) => field.lines.slice())),
            picked: this.drawings.pickedCell(shape.drawing.id),
            edge: this.drawings.tableEdge(shape.drawing.id),
          },
          signpost: signpost && {
            pole: signpost.pole.map(move),
            frame: signpost.label.frame && frame(signpost.label.frame),
            lines: signpost.field.lines.slice(),
            placeholder: signpost.field.placeholder,
            handle: move(signpost.handle),
            above: signpost.above,
            pin: signpost.pin && {
              centre: move(signpost.pin.centre),
              radius: signpost.pin.radius,
              ring: signpost.pin.ring,
            },
          },
          glyph: shape.glyph && {
            centre: move(shape.glyph.centre),
            corners: shape.glyph.corners.map(move),
            picture: shape.glyph.picture,
          },
          image: shape.image && {
            centre: move(shape.image.centre),
            box: frame(shape.image.box),
            picture: shape.drawing.image ? this.images.stateOf(shape.drawing.image.file) : null,
          },
          levels:
            shape.levels?.map((level) => {
              const texts = this.drawings.levelTexts(shape, level);
              return {
                index: level.index,
                price: level.price,
                ends: level.ends.map(move),
                label: texts.label && shown(texts.label),
                text: texts.text && {
                  ...shown(texts.text),
                  placeholder: texts.text.placeholder,
                },
                gaps: texts.gaps.map(frame),
              };
            }) ?? null,
          cycle:
            cycle === null
              ? null
              : cycle.tool === 'cyclic-lines'
                ? { xs: cycle.xs, join: cycle.join?.map(move) ?? null }
                : cycle.tool === 'time-cycles'
                  ? {
                      left: cycle.left,
                      width: cycle.width,
                      count: cycle.count,
                      base: cycle.base + top,
                      fill: cycle.fill,
                    }
                  : {
                      from: cycle.from,
                      half: cycle.half,
                      middle: cycle.middle + top,
                      reach: cycle.reach,
                      runs: cycle.runs.length,
                    },
          position: position && {
            box: frame(position.box),
            entry: position.entry + top,
            target: { y: position.target.y + top, color: position.target.color },
            stop: { y: position.stop.y + top, color: position.stop.color },
            ran: position.ran && { ...frame(position.ran.rect), color: position.ran.color },
            path: position.path?.map(move) ?? null,
            labels: position.labels.map(({ kind, lines, box, color }) => ({
              kind,
              lines: [...lines],
              box: frame(box),
              color,
            })),
            shown: this.drawings.showsStats(shape.drawing),
          },
          forecasting: shape.forecasting && forecastingView(shape.forecasting, top),
          volume: shape.volume && volumeView(shape.volume, top),
          ownPrices: shape.ownPrices.map(({ price, color }) => ({ price, color })),
          steps:
            shape.steps?.map((step) => {
              if ('fill' in step) {
                return { fill: step.fill.points.map(move), color: step.fill.color };
              }
              if ('text' in step) return { text: shown(step.text), color: step.text.color };
              if ('band' in step) return { band: true as const, color: step.band.color };
              if ('curve' in step) {
                const { runs, color, width, lineStyle } = step.curve;
                const ends = runs.map(({ from, pieces }) =>
                  [from, pieces[pieces.length - 1]?.to ?? from].map(move),
                );
                return { curve: ends, color, width, lineStyle };
              }
              if ('dots' in step) {
                const { a, b, color, width } = step.dots.line;
                return { dots: [move(a), move(b)], color, width, start: step.dots.start };
              }
              if ('path' in step) {
                const { points, color, width } = step.path;
                return { path: points.map(move), color, width };
              }
              if ('label' in step) {
                const { field, color } = step.label;
                return {
                  labelBox: field.box && frame(field.box),
                  value: field.lines[0] ?? '',
                  color,
                  textColor: field.color,
                  font: field.font,
                };
              }
              if ('mark' in step) {
                const { field, start } = step.mark;
                const { left, top, width, height } = field;
                return {
                  mark: field.lines[0] ?? '',
                  middle: move({ x: left + width / 2, y: top + height / 2 }),
                  circle: field.box && frame(field.box),
                  shown: !start || this.drawings.showsHandles(shape.drawing),
                  color: field.color,
                  font: field.font,
                };
              }
              const { a, b, color, width, lineStyle } = step.line;
              return { line: [move(a), move(b)], color, width, lineStyle };
            }) ?? null,
        };
      }),
    );
    const labels: Record<
      string,
      { rows: string[]; left: number; top: number; width: number; height: number }
    > = {};
    for (const [series, layer] of this.drawingLayers) {
      const pane = series.getPane().paneIndex();
      const top = tops[pane] ?? 0;
      for (const [id, layout] of layer.labels) {
        // A drawing's label from before it went isn't on the chart.
        if (id !== 'measure' && !shapes.some((shape) => shape.id === id)) continue;
        const { left, width, height } = layout;
        labels[id] = {
          rows: layout.rows.map((row) => row.text),
          left,
          top: layout.top + top,
          width,
          height,
        };
      }
    }
    const alertMarks = this.chart
      .panes()
      .flatMap((_, pane) =>
        this.drawings
          .alertMarksOn(pane)
          .map((mark) => ({ ...mark, pane, y: mark.y + (tops[pane] ?? 0) })),
      );
    return { ...this.drawings.debug(), alertMarks, labels, shapes };
  }

  destroy(): void {
    clearTimeout(this.countdownTimer);
    cancelAnimationFrame(this.layoutFrame);
    for (const cleanup of this.cleanups.splice(0)) cleanup();
    this.indicators.destroy();
    this.chart.remove();
  }

  /**
   * Zoom in's area fills the chart (D6a): its bars from the pane's left edge to its right, and,
   * when it was dragged tall enough, its prices from the pane's top to its bottom, auto-scale off
   * ("Zoom In: zoom into a specific area of the chart": TradingView's Help Center; its edges at
   * the pane's are ours, §11). The view it leaves is kept for Zoom out.
   */
  private zoomInto(area: ZoomArea): void {
    const range = this.viewport.range();
    if (!range) return;
    const series = area.pane === 0 ? this.series : this.indicators.scaleSeries(area.pane);
    const height = this.chart.panes()[area.pane]?.getHeight() ?? 0;
    const axis = series ? readPriceAxis(series, height) : null;
    // Its prices, not its units: the scale may be switched to a logarithmic one meanwhile.
    const prices = axis && {
      from: axis.toPrice(axis.range.from),
      to: axis.toPrice(axis.range.to),
    };
    const autoScale = series?.priceScale().options().autoScale ?? true;
    this.zoomViews.push({ range, series, prices, autoScale });
    const width = this.viewport.width();
    this.viewport.set(rangeShowing(area.from, area.to, width, spacingLimits(this.chart)));
    if (series && axis && prices && area.low !== null && area.high !== null && height > 1) {
      // Where the scale's highest and lowest prices show now: inside its margins.
      const top = series.priceToCoordinate(prices.to);
      const bottom = series.priceToCoordinate(prices.from);
      if (top !== null && bottom !== null && bottom > top) {
        const [low, high] = [axis.toUnits(area.low), axis.toUnits(area.high)];
        axis.setRange(priceRangeShowing(low, high, height, top, bottom));
      }
    }
    this.options.onZoomSteps?.(this.zoomViews.length);
  }

  /** The pane a scale series is on now, or null once it's gone. */
  private paneOfSeries(series: ISeriesApi<SeriesType> | null): number | null {
    if (!series) return null;
    const panes = this.chart.panes().length;
    for (let pane = 1; pane < panes; pane++) {
      if (this.indicators.scaleSeries(pane) === series) return pane;
    }
    return null;
  }

  /** Zoom out has nothing to go back to (D6a). */
  private forgetZooms(): void {
    if (this.zoomViews.length === 0) return;
    this.zoomViews = [];
    this.options.onZoomSteps?.(0);
  }

  private onCrosshairMove(param: MouseEventParams<Time>): void {
    const { point, logical } = param;
    const before = this.stack.hovered();
    this.stack.hover(param.hoveredSeries ?? null, param.hoveredObjectId);
    // The library repaints the pane itself then, the rings under what the pointer is on now, or
    // over it when that's what is selected (DrawingLayer).
    if (this.stack.hovered() !== before) this.applyCursor();
    if (!point || logical === undefined || this.bars.length === 0) {
      this.crosshair.update(null);
      this.indicators.crosshairAt(null, null);
      this.options.onHover?.(null);
      return;
    }
    // The price label shows in the pane the pointer is in, with that pane's value.
    const pane = param.paneIndex ?? 0;
    if (pane === 0) {
      const price = this.series.coordinateToPrice(point.y);
      this.crosshair.update(price === null ? null : { y: point.y, text: this.format(price) });
    } else {
      this.crosshair.update(null);
    }
    this.indicators.crosshairAt(pane, point.y);
    // Past either end of the data, the legend shows the nearest bar, as TradingView does.
    const index = Math.min(Math.max(Math.round(logical), 0), this.bars.length - 1);
    const bar = this.bars[index];
    if (bar) this.options.onHover?.({ bar, previous: this.bars[index - 1] ?? null, index });
  }

  private checkHistory(range: LogicalRange | null): void {
    if (!range || this.bars.length === 0) return;
    // Bars an indicator still waits on count as history not loaded yet (the warm-up rule).
    const loaded = range.from - this.indicators.waitingBars();
    const wanted = (range.to - range.from) * 2;
    if (loaded < wanted) {
      const short = Math.ceil(wanted - loaded);
      const scripts = this.indicators.hasScripts();
      this.options.onNeedHistory?.(scripts ? Math.max(short, SCRIPT_PAGE_BARS) : short);
    }
  }

  /** The pane at a chart y (CSS px from the chart's top): its scale's series and the y in it. */
  private paneAtPoint(
    y: number,
  ): { series: ISeriesApi<SeriesType>; y: number; height: number; main: boolean } | null {
    const heights = this.chart.panes().map((pane) => pane.getHeight());
    const hit = paneAt(y, heights);
    if (!hit) return null;
    const series = hit.index === 0 ? this.series : this.indicators.scaleSeries(hit.index);
    if (!series) return null;
    return { series, y: hit.y, height: heights[hit.index] ?? 0, main: hit.index === 0 };
  }

  /** Each pane's top, CSS px from the chart's top, the price pane first. */
  private paneTops(): number[] {
    let top = 0;
    return this.chart.panes().map((pane) => {
      const at = top;
      top += pane.getHeight() + PANE_SEPARATOR;
      return at;
    });
  }

  /** What the drawing engine needs of the chart (DrawingHost). */
  private drawingHost(): DrawingHost {
    const timeScale = () => this.chart.timeScale();
    // The library places whole bars only (5.2.1 gives 0 for a fraction), and x is linear in the
    // index: fractions are worked out from bars 0 and 1.
    const origin = () => {
      const x0 = timeScale().logicalToCoordinate(0 as Logical);
      const x1 = timeScale().logicalToCoordinate(1 as Logical);
      return x0 === null || x1 === null || x1 === x0 ? null : { x0, spacing: x1 - x0 };
    };
    return {
      logicalToX: (logical) => {
        const at = origin();
        return at ? at.x0 + logical * at.spacing : null;
      },
      xToLogical: (x) => {
        const at = origin();
        return at ? (x - at.x0) / at.spacing : null;
      },
      priceToY: (pane, price) =>
        pane === 0 ? this.series.priceToCoordinate(price) : this.indicators.paneY(pane, price),
      yToPrice: (pane, y) =>
        pane === 0 ? this.series.coordinateToPrice(y) : this.indicators.paneValue(pane, y),
      isLog: (pane) => pane === 0 && isLogScale(this.series),
      paneKey: (pane) => (pane === 0 ? null : this.indicators.paneOwners().get(pane)),
      paneIndex: (key) => {
        if (key === null) return 0;
        for (const [index, id] of this.indicators.paneOwners()) if (id === key) return index;
        return null;
      },
      paneSize: (pane) => {
        // A pane just added has none until the library builds it, on the next frame: it throws
        // when asked before (an indicator undo brings back, its pane's drawings with it, §4.52).
        if (!this.chart.panes()[pane]?.getHTMLElement()) return null;
        const { width, height } = this.chart.paneSize(pane);
        return { width, height };
      },
      bars: () => this.bars,
      resolution: () => this.instrument?.resolution ?? null,
      clock: () => this.instrument?.clock ?? UTC_CLOCK,
      // A regression trend's older bars: the same pages back as scrolling loads. Asked once the
      // code that gave the chart its bars has finished, as the engine asks from inside setBars
      // and prependBars, before the app's session counts its load as done (a request then would
      // be dropped).
      needHistory: (bars) => queueMicrotask(() => this.options.onNeedHistory?.(bars)),
      historyEnded: () => this.historyEnded,
      requestUpdate: () => this.paintDrawings(),
      // A drawing being drawn or dragged mustn't move the chart too.
      setPanning: (enabled) =>
        this.chart.applyOptions({
          handleScroll: {
            pressedMouseMove: enabled,
            horzTouchDrag: enabled,
            vertTouchDrag: enabled,
          },
        }),
      setCursor: (cursor) => {
        this.drawingCursor = cursor;
        this.applyCursor();
      },
      setTooltip: (text) => {
        const element = this.chart.chartElement();
        if (text === null) element.removeAttribute('title');
        else element.title = text;
      },
      fontFamily: this.theme.fontFamily,
      measureText: (text, font) => this.measureText(text, font),
      formatPrice: (pane, price) => this.drawingPrice(pane, price),
      // A measurer's Vol row only where the bars carry real volume (D6a; §6.16).
      hasVolume: () => this.instrument?.hasVolume ?? true,
      profileFeed: () => this.profileFeed,
      ringBars: (from, to) => {
        const { barSpacing } = this.chart.timeScale().options();
        return ringBars(from, to, barSpacing, this.firstBarNumber);
      },
      // A position's prices keep to the symbol's ticks; its Qty and its amounts (D9a).
      tickSize: (pane) => (pane === 0 ? (this.instrument?.tickSize ?? 0.01) : 0.01),
      wholeShares: () => this.instrument?.wholeShares ?? false,
      // A Position forecast's dates (D9b), on the chart's own clock.
      dateText: (time, spaces) => {
        const resolution = this.instrument?.resolution;
        const shown = this.shift ? this.shift(time) : time;
        return resolution ? formatIsoTime(shown, resolution, spaces) : String(time);
      },
      accountRate: (currency) =>
        currency === null || currency === this.instrument?.currency
          ? 1
          : rateBetween(this.exchangeRates, currency, this.instrument?.currency ?? ''),
    };
  }

  /**
   * A price on a pane as its scale writes it: the drawings' price labels on the axis, a Price
   * note's and a Price label's text (D5b).
   */
  private drawingPrice(pane: number, price: number): string {
    return pane === 0
      ? this.format(price)
      : (this.indicators.paneFormat(pane, price) ?? `${price}`);
  }

  /** A line of text's width in a CSS font, as the drawings' canvas measures it (D5a). */
  private measureText(text: string, font: string): number {
    this.textContext ??= document.createElement('canvas').getContext('2d');
    const ctx = this.textContext;
    if (!ctx) return text.length * this.theme.fontSize * 0.6;
    if (this.textFont !== font) {
      ctx.font = font;
      this.textFont = font;
    }
    return ctx.measureText(text).width;
  }

  /** Paints every pane's drawings, and the rings of what's selected, again. */
  private paintDrawings(): void {
    for (const layer of this.drawingLayers.values()) layer.requestUpdate();
  }

  /**
   * One drawing layer on each pane's scale series: the candles', and each indicator pane's
   * first plot's. A series rebuilt or removed takes its layer with it; a new one gets one. Then
   * every pane's series in their paint order, with the drawings between them (PaneStack).
   */
  private syncDrawingLayers(): void {
    const wanted = new Set<ISeriesApi<SeriesType>>();
    this.chart.panes().forEach((_, index) => {
      const series = index === 0 ? this.series : this.indicators.scaleSeries(index);
      if (series) wanted.add(series);
    });
    for (const [series, layer] of this.drawingLayers) {
      if (wanted.has(series)) continue;
      if (layer.isAttached()) series.detachPrimitive(layer);
      this.drawingLayers.delete(series);
    }
    for (const series of wanted) {
      if (this.drawingLayers.has(series)) continue;
      const layer = new DrawingLayer(this.drawingLayerHost);
      series.attachPrimitive(layer);
      this.drawingLayers.set(series, layer);
    }
    const { overlays, panes } = this.indicators.units();
    const candles = { id: BARS_ID, z: this.barsPlace, series: [this.series] };
    this.stack.sync([
      {
        key: null,
        pane: this.series.getPane(),
        units: [...overlays, candles].sort((a, b) => a.z - b.z),
        painter: this.drawingLayers.get(this.series) ?? null,
      },
      ...panes.map(({ unit, host }) => ({
        key: unit.id,
        pane: host.getPane(),
        units: [unit],
        painter: this.drawingLayers.get(host) ?? null,
      })),
    ]);
    this.applyCursor();
  }

  /** Whether a candle is painted at a point of the price pane (pick.ts). */
  private candleAt(at: Pt): boolean {
    const scale = this.chart.timeScale();
    // The bar whose slot the point is in.
    const index = scale.coordinateToLogical(at.x);
    if (index === null || this.seriesHidden) return false;
    const bar = this.bars[index];
    const x = this.barX(index);
    if (!bar || x === null) return false;
    const y = (price: number) => this.series.priceToCoordinate(price) ?? Number.NaN;
    return onCandle(at, {
      x,
      open: y(bar.open),
      high: y(bar.high),
      low: y(bar.low),
      close: y(bar.close),
      width: candleWidth(scale.options().barSpacing),
    });
  }

  /** The candles or the indicator under the pointer, while it's theirs to press. */
  private seriesUnderPointer(): string | null {
    const { cursor } = this.drawings.drawingSettings();
    return this.drawings.takesPointer() || cursor === 'eraser' ? null : this.stack.hovered();
  }

  /**
   * The cursor on every pane's row: set on the row, it wins over the one the library sets on the
   * chart as the crosshair moves, and the axes keep their own. It's the drawings', but a hand over
   * an indicator's line, closed while it's pressed, as TradingView's GIF of moving an indicator to
   * another pane shows them (§4.52); over the candles, the cursor stays as it is (ours: no source
   * shows it, provisional §11).
   */
  private applyCursor(): void {
    const under = this.seriesUnderPointer();
    const cursor =
      this.seriesPointer !== null
        ? 'grabbing'
        : under !== null && under !== BARS_ID
          ? 'pointer'
          : this.drawingCursor;
    const css = cursor === null ? null : cursorCss(cursor);
    for (const pane of this.chart.panes()) {
      const row = pane.getHTMLElement();
      if (!row) continue;
      if (css) row.style.setProperty('cursor', css);
      else row.style.removeProperty('cursor');
    }
  }

  /** Where a pointer is: the pane under it, or pane `pane` however far off it, in pane px. */
  private pointerInput(event: MouseEvent, pane?: number): PointerInput | null {
    const box = this.chart.chartElement().getBoundingClientRect();
    const x = event.clientX - box.left;
    const y = event.clientY - box.top;
    const mods = { shift: event.shiftKey, mod: event.ctrlKey || event.metaKey };
    if (pane !== undefined) {
      const top = this.paneTops()[pane];
      return top === undefined ? null : { pane, x, y: y - top, ...mods };
    }
    if (x < 0 || x >= this.chart.paneSize(0).width) return null;
    const hit = paneAt(
      y,
      this.chart.panes().map((item) => item.getHeight()),
    );
    return hit ? { pane: hit.index, x, y: hit.y, ...mods } : null;
  }

  private drawingDown(event: PointerEvent): void {
    if (event.button === 1) {
      const at = this.pointerInput(event);
      if (!at) return;
      // Ctrl/⌘ and a click of the wheel removes the Fib level under it (D7b); a plain one the
      // drawing or the indicator (§4.52). The candles can't be removed.
      if (at.mod) this.drawings.removeLevel(at);
      else if (!this.drawings.wheelClick(at)) {
        const id = this.seriesUnderPointer();
        if (id !== null && id !== BARS_ID) this.options.onSeriesRemove?.(id);
      }
      return;
    }
    if (event.button !== 0 || !event.isPrimary) return;
    // A pane separator's handle resizes panes.
    if (event.target instanceof HTMLElement && event.target.style.cursor === 'row-resize') return;
    const input = this.pointerInput(event);
    if (!input) return;
    if (this.drawings.pointerDown(input)) {
      this.takenPresses.add(event);
      this.drawingPointer = event.pointerId;
      return;
    }
    // The chart's own press, which it pans with: on the candles or an indicator it selects them,
    // as it's pressed (TradingView's GIFs), and anywhere else lets them go (§4.52).
    const id = this.seriesUnderPointer();
    this.selectSeries(id);
    if (id !== null && id !== BARS_ID) {
      this.seriesPointer = event.pointerId;
      this.applyCursor();
    }
  }

  private drawingMove(event: PointerEvent): void {
    const pressed = this.drawingPointer === event.pointerId;
    const active = this.drawings.activePane();
    if (pressed || active !== null) {
      this.drawings.pointerMove(this.pointerInput(event, active ?? undefined), pressed);
      return;
    }
    // While the chart's own drag runs, nothing is hovered.
    if ((event.buttons & 1) !== 0) return;
    const element = this.chart.chartElement();
    const inside = event.target instanceof Node && element.contains(event.target);
    this.drawings.pointerMove(inside ? this.pointerInput(event) : null, false);
  }

  /**
   * A right-click on a drawing opens its menu (D3a), and on the candles or an indicator theirs
   * (§4.47), in place of the browser's; elsewhere the browser's own stays. While drawing, it
   * finishes a Path or Polyline being placed, or leaves a Brush or Highlighter, and opens no menu
   * (D4b). One on the candles' price scale opens the scale's menu (D7f).
   */
  private drawingMenu(event: MouseEvent): void {
    if (this.drawings.rightClick()) {
      event.preventDefault();
      this.drawingPointer = null;
      return;
    }
    const input = this.pointerInput(event);
    const id = input ? this.drawings.contextAt(input) : null;
    if (id !== null) {
      event.preventDefault();
      this.drawingPointer = null;
      this.options.drawings?.onMenu?.(id, event.clientX, event.clientY);
      return;
    }
    if (this.options.onScaleMenu && this.isOnPriceScale(event)) {
      event.preventDefault();
      this.options.onScaleMenu(event.clientX, event.clientY);
      return;
    }
    const series = input ? this.stack.hovered() : null;
    if (series === null || !this.options.onSeriesMenu) return;
    event.preventDefault();
    this.selectSeries(series);
    this.options.onSeriesMenu(series, event.clientX, event.clientY);
  }

  /** Whether a pointer is on the candles' price scale, beside the price pane. */
  isOnPriceScale(event: MouseEvent): boolean {
    const box = this.chart.chartElement().getBoundingClientRect();
    return isOverPriceAxis(
      event.clientX - box.left,
      event.clientY - box.top,
      this.chart.paneSize(0),
    );
  }

  /**
   * A double-click on a drawing opens its settings, but not the one that finished a Path or
   * Polyline: its clicks on the last point (D4b). On its alert mark, it opens its alert (D7b); on
   * the candles or an indicator's line, their settings ("You can also double-click on the price
   * line or bars to access the setting window": TradingView's Help Center; §4.52).
   */
  private drawingOpen(event: MouseEvent): void {
    if (event.timeStamp - this.placedByClickAt < DOUBLE_CLICK_MS) return;
    const input = this.pointerInput(event);
    if (!input) return;
    const mark = this.drawings.alertMarkAt(input);
    if (mark) {
      this.options.drawings?.onAlertMark?.(mark.id, mark.level);
      return;
    }
    const hit = this.drawings.hitTest(input.pane, input.x, input.y);
    if (hit) {
      this.options.drawings?.onOpen?.(hit.id);
      return;
    }
    const series = this.seriesUnderPointer();
    if (series !== null) this.options.onSeriesOpen?.(series);
  }

  private drawingUp(event: PointerEvent, cancelled: boolean): void {
    if (this.seriesPointer === event.pointerId) {
      this.seriesPointer = null;
      this.applyCursor();
    }
    if (this.drawingPointer !== event.pointerId) return;
    this.drawingPointer = null;
    if (cancelled) {
      this.drawings.pointerCancel();
      return;
    }
    const active = this.drawings.activePane();
    if (this.drawings.pointerUp(this.pointerInput(event, active ?? undefined))) {
      this.placedByClickAt = event.timeStamp;
    }
  }

  /** Tells the app of indicator panes resized by dragging a separator. */
  private tellPaneHeights(): void {
    if (!this.options.onPaneHeights) return;
    const heights = this.indicators.paneHeights();
    const ids = Object.keys(heights);
    const changed =
      ids.length !== Object.keys(this.paneHeights).length ||
      ids.some((id) => Math.abs((heights[id] ?? 0) - (this.paneHeights[id] ?? 0)) > 1e-6);
    if (!changed) return;
    this.paneHeights = heights;
    this.options.onPaneHeights(heights);
  }

  private tickYs(): number[] {
    const ys: number[] = [];
    for (const price of this.tickPrices) {
      const y = this.series.priceToCoordinate(price);
      if (y !== null) ys.push(y);
    }
    return ys;
  }

  private isTicks(): boolean {
    return this.instrument?.resolution.unit === 'tick';
  }

  /** When tick bar number `time` began (its first trade, ms), if it is loaded. */
  private tickStart(time: number): number | undefined {
    return this.bars[indexOfTime(this.bars, time)]?.start;
  }

  private format(price: number): string {
    return formatValue(price, this.instrument?.pricePrecision ?? 2, this.instrument?.format);
  }

  /**
   * The time left in the current bar, TradingView's way: none while the market is closed, and
   * with delayed data none until the bar it shows closes after now (with a 15-minute delay,
   * only intervals over 15 minutes have one).
   */
  private countdownText(lastBar: Bar): string | null {
    const resolution = this.instrument?.resolution;
    if (!resolution || resolution.unit === 'tick') return null;
    const clock = this.instrument?.clock ?? UTC_CLOCK;
    const now = Date.now();
    const shown = now - (this.instrument?.delayMs ?? 0);
    if (!clock.isOpen(shown)) return null;
    const currentOpen = clock.open(resolution, shown);
    // No countdown for stale data (e.g. a delisted market): only for the current or previous bar.
    if (clock.close(resolution, lastBar.time * 1000) < currentOpen) return null;
    const left = clock.close(resolution, currentOpen) - now;
    return left > 0 ? formatCountdown(left) : null;
  }

  /**
   * Hands every bar to the series at its local time, each after the one before. `prepended`: how
   * many older bars went before the bars it had (a page of history), else none (a refill).
   */
  private setSeriesData(prepended = 0): void {
    const times: number[] = [];
    const candles: CandlestickData<Time>[] = [];
    for (const bar of this.bars) {
      const time = this.displayTime(bar.time, times.at(-1));
      times.push(time);
      candles.push(toCandle(bar, time));
    }
    this.displayTimes = times;
    // As many dates ahead as the view had reached.
    this.futureTimes = this.datesAhead(Math.max(FUTURE_BARS, this.futureTimes.length));
    const anchor = this.anchorData(this.futureTimes);
    if (prepended > 0) {
      // A page of older history: the candles first, while the anchor still holds the old first
      // time (so they aren't alone either). The library sees the first time move back and keeps
      // the view on its bars. With the anchor first, the page's first bar came alone and the
      // rest looked like bars added on the right, which the library made up for by moving the
      // view back as many: 1,000 bars landed it on bars 804 to 1,000 (docs/SPEC.md §11, item 291).
      this.series.setData(candles);
      this.anchor.setData(anchor);
    } else {
      // At the candles' first time, before them: they never take the lone series' shortcut.
      this.anchor.setData(anchor);
      this.series.setData(candles);
    }
    this.recolored = false;
    this.indicators.setBars(this.bars, this.displayTimes, this.fromListing, prepended);
    // A script whose offsets moved with the bars was built again.
    this.syncDrawingLayers();
    this.recolorBars();
    this.drawings.barsChanged();
  }

  /**
   * A script's results came from its worker and were drawn: its barcolor() colors go on the
   * bars, its warm-up may want older history, and the app reads the scripts again.
   */
  private scriptsChanged(): void {
    this.recolorBars();
    this.syncDrawingLayers();
    this.checkHistory(this.chart.timeScale().getVisibleLogicalRange());
    this.options.onScripts?.();
  }

  /**
   * Scripts' barcolor() colors on the chart's candles (Pine docs, Bar coloring): every bar when
   * a run started over, else the bars a live update changed (`updated`, which the update drew
   * plain, among them). Without barcolor() nothing is set.
   */
  private recolorBars(updated?: number): void {
    const taken = this.indicators.takeBarColorChanges();
    const changed =
      taken === 'all' || updated === undefined || taken.includes(updated)
        ? taken
        : [...taken, updated];
    const colored = this.indicators.hasBarColors();
    if (!colored && !this.recolored) return;
    const last = this.bars.length - 1;
    if (changed === 'all') {
      this.series.setData(
        this.bars.map((bar, i) =>
          toCandle(bar, this.displayTimes[i] ?? bar.time, this.indicators.barColorAt(i)),
        ),
      );
      this.recolored = colored;
      return;
    }
    for (const i of changed) {
      const bar = this.bars[i];
      const time = this.displayTimes[i];
      if (!bar || time === undefined) continue;
      this.series.update(toCandle(bar, time, this.indicators.barColorAt(i)), i < last);
    }
  }

  /**
   * A bar's time on the chart: its exchange's local clock time. Where clocks turn back, local
   * times can repeat, so a time is never allowed before the previous one.
   */
  private displayTime(time: number, previous: number | undefined): number {
    const local = this.shift ? this.shift(time) : time;
    return previous !== undefined && local <= previous ? previous + 1 : local;
  }

  /** Whether the coming bars have dates: not a tick chart's, which open with the trades. */
  private datesBars(): boolean {
    const unit = this.instrument?.resolution.unit;
    return this.bars.length > 0 && unit !== undefined && unit !== 'tick';
  }

  /** The next `count` bars' times on the chart, by the market's clock. */
  private datesAhead(count: number): number[] {
    const times: number[] = [];
    const last = this.bars.at(-1);
    if (!last || !this.instrument || !this.datesBars()) return times;
    const { clock = UTC_CLOCK, resolution } = this.instrument;
    const coming = new FutureBars(clock, resolution, last.time);
    let previous = this.displayTimes.at(-1);
    for (let n = 1; n <= count; n++) {
      previous = this.displayTime(coming.timeOf(n), previous);
      times.push(previous);
    }
    return times;
  }

  /** The anchor's points, none with a value: the first bar's time, then the dates ahead. */
  private anchorData(ahead: readonly number[]): { time: Time }[] {
    const first = this.displayTimes[0];
    if (first === undefined) return [];
    return [first, ...ahead].map((time) => ({ time: time as Time }));
  }

  private setDatesAhead(count: number): void {
    this.futureTimes = this.datesAhead(count);
    this.anchor.setData(this.anchorData(this.futureTimes));
  }

  /** More dates ahead as the view goes further past the last bar. */
  private reachAhead(range: LogicalRange | null): void {
    if (!range || !this.datesBars()) return;
    const need = Math.ceil(range.to) - (this.bars.length - 1);
    if (need <= this.futureTimes.length) return;
    this.setDatesAhead(Math.ceil(need / FUTURE_BARS + 1) * FUTURE_BARS);
  }

  private refreshLastPrice(): void {
    const last = this.bars.at(-1);
    if (!last || !this.instrument || this.seriesHidden) {
      this.lastPrice.update(null);
      return;
    }
    const text = this.format(last.close);
    const countdown = this.countdownText(last);
    this.lastPrice.update({
      price: last.close,
      text,
      countdown,
      color: last.close >= last.open ? this.theme.up : this.theme.down,
    });
    this.fitPriceAxis(text, countdown);
  }

  /** The last price's label on the axis (pane y), as LastPricePrimitive draws it. */
  private lastPriceBox(): { top: number; bottom: number; price: number } | null {
    const last = this.lastPrice.current();
    const y = last ? this.series.priceToCoordinate(last.price) : null;
    if (!last || y === null) return null;
    const { top, heights } = axisLabelBox(y, last.countdown ? 2 : 1, AXIS_LABEL.priceRowHeight);
    return { top, bottom: top + heights.reduce((sum, h) => sum + h, 0), price: last.price };
  }

  /** Widens the price axis so our labels fit, like TradingView's axis does. */
  private fitPriceAxis(price: string, countdown: string | null): void {
    this.measureContext ??= document.createElement('canvas').getContext('2d');
    if (!this.measureContext) return;
    // Measure with every digit as 0 so the axis doesn't twitch as the numbers change.
    const rows = [price, countdown ?? ''].map((text) => text.replace(/\d/g, '0'));
    const label = axisLabelWidth(this.measureContext, rows, this.font);
    const width = Math.max(
      PRICE_AXIS_MIN_WIDTH,
      AXIS_LABEL.left + label + AXIS_LABEL.minRightMargin,
    );
    if (width !== this.axisWidth) {
      this.axisWidth = width;
      this.chart.priceScale('right').applyOptions({ minimumWidth: width });
    }
  }

  private scheduleCountdown(): void {
    // Tick just after each whole second so the label changes in step with the clock.
    const wait = () => 1_000 - (Date.now() % 1_000) + 5;
    const tick = () => {
      this.refreshLastPrice();
      this.countdownTimer = setTimeout(tick, wait());
    };
    this.countdownTimer = setTimeout(tick, wait());
  }
}
