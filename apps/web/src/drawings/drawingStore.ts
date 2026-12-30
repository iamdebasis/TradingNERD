import {
  type CursorMode,
  isBlank,
  type MagnetMode,
  type MeasureState,
  type PointerMode,
} from '@tradingnerd/chart';
import {
  type AnnotationTool,
  addedTo,
  applyDrawingStyle,
  BARS,
  createGroup,
  DEFAULT_EMOJI,
  DEFAULT_ICON,
  DRAWING_TOOLS,
  type Drawing,
  type DrawingGroup,
  type DrawingStyle,
  type DrawingTool,
  drawingName,
  drawingsKey,
  type FibTool,
  type ForecastGroupTool,
  type GannTool,
  type GeometricTool,
  type GroupItem,
  groupMembers,
  type IconTool,
  type IntervalPreset,
  intervalVisibility,
  isAnnotationTool,
  isDrawingTool,
  isEmoji,
  isFibOrGannTool,
  isForecastGroupTool,
  isGeometricTool,
  isIcon,
  isIconTool,
  isPatternGroupTool,
  itemLevels,
  joinPath,
  type LayoutDrawings,
  levelText,
  MAX_DRAWINGS_PER_SYMBOL,
  moveItems,
  moveSeries,
  newDrawingId,
  newGroupId,
  nextGroupName,
  type PatternGroupTool,
  placeNewDrawings,
  type Resolution,
  removedFrom,
  renameGroup,
  reorderDrawings,
  reorderItems,
  reorderSeries,
  type SeriesMove,
  type StackItem,
  type StackSeries,
  type TableCell,
  type TableLine,
  TOOL_OPTIONS,
  TREND_LINE_TOOLS,
  type TreeTarget,
  topItems,
  type VisualOrderMove,
  withCellText,
} from '@tradingnerd/core';
import { useSyncExternalStore } from 'react';
import { chartSettings } from '../chart/chartSettings';
import { type DrawingsApi, drawingsApi, lastSaves } from '../data/api';
import {
  chartSeries,
  type IndicatorStore,
  indicatorStore,
  type TakenIndicator,
} from '../indicators/indicatorStore';
import type { LastRequest, LastSaver } from '../lib/lastSave';
import { type Later, later } from '../lib/later';
import { readJson, writeJson } from '../lib/storage';
import { heldDrawings } from './clipboard';
import { GatewayCopy } from './gatewayCopy';
import { type ToolStyles, toolStyles } from './toolStyles';

/**
 * The user's drawings on the chart (docs/SPEC.md §5.27, §6.24): the chart symbol's, loaded from
 * the gateway when the symbol changes and saved there after each edit; their undo and redo; the
 * selection the chart reports; edits to several at once (visual order, intervals visibility,
 * lock, clone, copy and paste: D3a); templates applied, each tool's last style and the favorite
 * tools (D3b); groups of drawings and the groups picked in the Object tree (D3c2); the text typed
 * on the chart (D5a), a Table's in its cells, and its rows and columns added and removed (D5c);
 * and the left toolbar's tool and modes, which this browser keeps. A load or save
 * that fails is tried again every DRAWINGS_RETRY_MS, the chart saying so
 * meanwhile, and a symbol's list not yet saved is what the chart shows when it comes back to it.
 */

/** Where the left toolbar's modes are remembered. */
export const DRAWING_TOOLBAR_KEY = 'tn.drawings.toolbar';
/** Undo steps kept for the chart's symbol (ours; TradingView doesn't say). */
export const UNDO_LIMIT = 100;
/** A failed load or save is tried again this long after (as the watchlist's and flags' loads). */
export const DRAWINGS_RETRY_MS = 3_000;
/**
 * Where Copy keeps drawings for Paste: this browser, so a reload or another tab can paste them
 * on any symbol (TradingView's copying works "within the same browser only", its blog says).
 */
export const DRAWINGS_CLIPBOARD_KEY = 'tn.drawings.clipboard';

/**
 * A symbol's drawings as they're kept (D6b: the alerts on drawings follow them): once they've
 * loaded (`loaded`), then each time a change is saved, or held to be.
 */
export type KeptListener = (symbol: string, drawings: readonly Drawing[], loaded: boolean) => void;
/** Drawings removed from a symbol not on the chart (null: every one), which no undo brings back. */
export type RemovedListener = (symbol: string, ids: readonly string[] | null) => void;

const CURSORS: readonly CursorMode[] = ['cross', 'dot', 'arrow', 'eraser'];

/**
 * What the left toolbar's Hide button hides: its menu's choices, TradingView's "Hide drawings",
 * "Hide indicators" and "Hide all" (its Help Center GIF, November 2024; "Hide positions & orders"
 * has nothing to hide here, with no trading; docs/SPEC.md §5.27, D3c3).
 */
export const HIDE_MODES = ['drawings', 'indicators', 'all'] as const;
export type HideMode = (typeof HIDE_MODES)[number];

/** The left toolbar's modes, kept in this browser. */
export interface ToolbarPrefs {
  cursor: CursorMode;
  magnetOn: boolean;
  /** The magnet's strength, kept while it's off. */
  magnet: MagnetMode;
  keepDrawing: boolean;
  lockAll: boolean;
  /**
   * What the Hide button hides: the Hide menu's last choice, which its badge shows (TradingView's
   * Help Center GIFs: a brush for drawings, "fx" for indicators). Drawings at first, as the
   * button was before the menu (D1) and as the user's own TradingView shows it (26 October 2026).
   */
  hideMode: HideMode;
  /**
   * The Hide button is on: what its mode names is hidden, the button lit. Nothing's own Hide
   * changes (TradingView's blog: hiding all drawings "does not change their visibility
   * settings"). D1 kept this as `hideAll`, for drawings.
   */
  hideOn: boolean;
  /** The trend line tools' button shows the last of them chosen (Lines, Channels, Pitchforks). */
  lineTool: DrawingTool;
  /** The Gann and Fibonacci tools group's button: its last choice (D7a). */
  fibTool: FibTool | GannTool;
  /**
   * The patterns group's button: its last choice, a chart pattern (D8a), an Elliott wave (D8b) or
   * a cycle (D8c).
   */
  patternTool: PatternGroupTool;
  /**
   * The Forecasting and measurement tools group's button: its last choice, a position (D9a) or a
   * measurer (D6a).
   */
  measurerTool: ForecastGroupTool;
  /** The geometric shapes group's button: its last choice, a brush too (D4a, D4b). */
  shapeTool: GeometricTool;
  /** The Annotation group's button: its last choice (D5a: the Text, the one there yet). */
  annotationTool: AnnotationTool;
  /** The drawings toolbar shows (TradingView's Drawings toolbar switch; shown at first). */
  toolbarShown: boolean;
  /**
   * The drawing tools starred in the toolbar's menus, in the order starred: the favorites
   * toolbar's buttons (D3b; TradingView's Charting Library keeps them in the browser too).
   */
  favorites: readonly DrawingTool[];
  /**
   * Remove objects removes locked drawings too (TradingView's "Always remove locked
   * drawings" switch, off at first: its Help Center; D3c).
   */
  removeLocked: boolean;
  /**
   * The Icons group's button (D5d1): the kind last picked in its panel, an emoji or an icon,
   * which the button takes up again with the one last picked.
   */
  iconTool: IconTool;
  /** The emoji last picked in the Icons panel, which the Emoji tool places (😀 at first). */
  emoji: string;
  /** The icon last picked there, by its code, which the Icon tool places (a smile at first). */
  icon: number;
  /** The panel's Recently used emojis, the latest first: at most RECENT_LIMIT. */
  recentEmojis: readonly string[];
  /** Its Recently used icons, the latest first: at most RECENT_LIMIT. */
  recentIcons: readonly number[];
  /** The panel's tab, Emojis or Icons: the one last open. */
  iconsTab: IconsTab;
}

/** The Icons panel's tabs at its foot (TradingView's: Emojis, Stickers, Icons; no Stickers). */
export const ICONS_TABS = ['emojis', 'icons'] as const;
export type IconsTab = (typeof ICONS_TABS)[number];

/**
 * The Recently used emojis or icons the Icons panel keeps: a row of them (TradingView's images
 * show one row, 8 of 2025 and 6 of 2022; how many it keeps isn't said: provisional, §11).
 */
export const RECENT_LIMIT = 9;

export const DEFAULT_TOOLBAR: Readonly<ToolbarPrefs> = Object.freeze({
  cursor: 'cross',
  magnetOn: false,
  magnet: 'weak',
  keepDrawing: false,
  lockAll: false,
  hideMode: 'drawings',
  hideOn: false,
  lineTool: 'trend-line',
  fibTool: 'fib-retracement',
  patternTool: 'xabcd-pattern',
  measurerTool: 'price-range',
  shapeTool: 'rectangle',
  annotationTool: 'text',
  toolbarShown: true,
  favorites: Object.freeze([]),
  removeLocked: false,
  iconTool: 'emoji',
  emoji: DEFAULT_EMOJI,
  icon: DEFAULT_ICON,
  recentEmojis: Object.freeze([]),
  recentIcons: Object.freeze([]),
  iconsTab: 'emojis',
});

export function sanitizeToolbar(value: unknown): ToolbarPrefs {
  if (typeof value !== 'object' || value === null) return { ...DEFAULT_TOOLBAR };
  const raw = value as Record<string, unknown>;
  const bool = (key: keyof ToolbarPrefs) =>
    typeof raw[key] === 'boolean' ? (raw[key] as boolean) : (DEFAULT_TOOLBAR[key] as boolean);
  return {
    cursor: CURSORS.includes(raw.cursor as CursorMode)
      ? (raw.cursor as CursorMode)
      : DEFAULT_TOOLBAR.cursor,
    magnetOn: bool('magnetOn'),
    magnet: raw.magnet === 'strong' ? 'strong' : 'weak',
    keepDrawing: bool('keepDrawing'),
    lockAll: bool('lockAll'),
    hideMode: HIDE_MODES.includes(raw.hideMode as HideMode)
      ? (raw.hideMode as HideMode)
      : DEFAULT_TOOLBAR.hideMode,
    // This browser's Hide all drawings from before the menu (D1) is Hide drawings, on.
    hideOn: typeof raw.hideOn === 'boolean' ? raw.hideOn : raw.hideAll === true,
    lineTool:
      isDrawingTool(raw.lineTool) && (TREND_LINE_TOOLS as readonly string[]).includes(raw.lineTool)
        ? raw.lineTool
        : DEFAULT_TOOLBAR.lineTool,
    fibTool: isFibOrGannTool(raw.fibTool) ? raw.fibTool : DEFAULT_TOOLBAR.fibTool,
    patternTool: isPatternGroupTool(raw.patternTool)
      ? raw.patternTool
      : DEFAULT_TOOLBAR.patternTool,
    measurerTool: isForecastGroupTool(raw.measurerTool)
      ? raw.measurerTool
      : DEFAULT_TOOLBAR.measurerTool,
    shapeTool: isGeometricTool(raw.shapeTool) ? raw.shapeTool : DEFAULT_TOOLBAR.shapeTool,
    annotationTool: isAnnotationTool(raw.annotationTool)
      ? raw.annotationTool
      : DEFAULT_TOOLBAR.annotationTool,
    toolbarShown: bool('toolbarShown'),
    favorites: favoritesOf(raw.favorites),
    removeLocked: bool('removeLocked'),
    iconTool: isIconTool(raw.iconTool) ? raw.iconTool : DEFAULT_TOOLBAR.iconTool,
    emoji: isEmoji(raw.emoji) ? raw.emoji : DEFAULT_TOOLBAR.emoji,
    icon: isIcon(raw.icon) ? raw.icon : DEFAULT_TOOLBAR.icon,
    recentEmojis: recentOf(raw.recentEmojis, isEmoji),
    recentIcons: recentOf(raw.recentIcons, isIcon),
    iconsTab: ICONS_TABS.includes(raw.iconsTab as IconsTab)
      ? (raw.iconsTab as IconsTab)
      : DEFAULT_TOOLBAR.iconsTab,
  };
}

/** A Recently used list as kept: each known one once, the latest first, at most RECENT_LIMIT. */
function recentOf<T>(value: unknown, known: (item: unknown) => item is T): T[] {
  if (!Array.isArray(value)) return [];
  const items = value.filter(known);
  return items.filter((item, i) => items.indexOf(item) === i).slice(0, RECENT_LIMIT);
}

/** A Recently used list with `item` put first, once. */
export function usedFirst<T>(list: readonly T[], item: T): T[] {
  return [item, ...list.filter((other) => other !== item)].slice(0, RECENT_LIMIT);
}

/** The drawings are hidden by the left toolbar: Hide drawings or Hide all, on. */
export const drawingsHidden = (prefs: Pick<ToolbarPrefs, 'hideMode' | 'hideOn'>): boolean =>
  prefs.hideOn && prefs.hideMode !== 'indicators';

/** The indicators are hidden by the left toolbar: Hide indicators or Hide all, on. */
export const indicatorsHidden = (prefs: Pick<ToolbarPrefs, 'hideMode' | 'hideOn'>): boolean =>
  prefs.hideOn && prefs.hideMode !== 'drawings';

/** The favorite tools as kept: each known tool once, in the order starred. */
function favoritesOf(value: unknown): DrawingTool[] {
  if (!Array.isArray(value)) return [];
  const tools = value.filter(isDrawingTool).slice(0, DRAWING_TOOLS.length);
  return tools.filter((tool, i) => tools.indexOf(tool) === i);
}

export interface DrawingsState {
  /** The chart symbol whose drawings these are (its key, "BINANCE:XRPUSDT"), null before one. */
  symbol: string | null;
  drawings: readonly Drawing[];
  /**
   * Loading until the gateway answers; failed when it couldn't (nothing is saved then, so a
   * symbol's drawings are never written over with a partial list); ready.
   */
  status: 'idle' | 'loading' | 'ready' | 'failed';
  /** Why the symbol's drawings couldn't load, or null; tried again meanwhile. */
  loadError: string | null;
  /** Why the symbol's last save failed, or null once one is made; tried again meanwhile. */
  saveError: string | null;
  /** The tool being drawn with, or null for the cursor. */
  tool: DrawingTool | null;
  /**
   * The left toolbar's Measure (its ruler) or Zoom in (its magnifier), on: the next press on the
   * chart measures, or chooses the area to zoom into (D6a). Never with a tool held: each puts
   * the other down.
   */
  mode: PointerMode | null;
  /**
   * The chart's measurement (D6a): being made (the ruler lit, as TradingView's GIF of January
   * 2025 shows it for a Shift+click too), or left on the chart; null with none. While there's
   * one, the legend is hidden.
   */
  measure: MeasureState | null;
  /** How many views Zoom out can go back to: its button shows while there's one (D6a). */
  zoomSteps: number;
  /**
   * Asked of the chart, which the toolbar can't reach: the measurement let go, a view zoomed out
   * of. Each count goes up once a time; the chart pane answers each rise (D6a).
   */
  endMeasureAsked: number;
  zoomOutAsked: number;
  prefs: ToolbarPrefs;
  /** The drawings selected on the chart. */
  selection: readonly string[];
  /**
   * The candles (core's BARS_ID) or the indicator selected on the chart, or null (§4.52): never
   * with drawings selected. The chart owns it, and tells of each change.
   */
  selectedSeries: string | null;
  /**
   * The groups picked in the Object tree (D3c2), standing for every drawing inside them: their
   * drawings the chart can show are the selection. Gone once the selection changes otherwise.
   */
  picked: readonly string[];
  /**
   * The drawing whose text is typed on the chart now, or null (D5a): the app's field over the
   * chart holds its text, which shows as it's typed and is kept when typing ends.
   */
  typing: string | null;
  /**
   * The cell typed in while it's a Table's (D5c), or null: its text is the field's, and Tab
   * moves it, typing on in one undo step.
   */
  typingCell: TableCell | null;
  /**
   * The level typed in while it's a Fib retracement's or extension's (D7a), or null: one of its
   * style's levels, whose text is the field's.
   */
  typingLevel: number | null;
  /**
   * The Image dialog is open (D5d2). The Image is never a tool held to click the chart with:
   * choosing it opens its dialog at once, as TradingView's does (its Help Center's image of the
   * dialog; docs/SPEC.md §4.39).
   */
  imageDialog: boolean;
  canUndo: boolean;
  canRedo: boolean;
}

/** Which of a drawing's texts is typed: a Table's cell (D5c), or a Fib tool's level (D7a). */
export interface TypedPart {
  cell?: TableCell | null;
  level?: number | null;
}

/**
 * Typing on the chart (D5a): its drawing, whether it's a Text just placed, and the drawings as
 * they were before, its one undo step's (the floating toolbar's changes meanwhile fold into it).
 */
interface TypingSession {
  id: string;
  added: boolean;
  before: readonly Drawing[];
}

/** Places in the paint order by the id of what has them, the candles' core's BARS_ID (§4.47). */
type Places = ReadonlyMap<string, number>;

/**
 * An undo step: the drawings as they were; for a move of the candles or an indicator, the places
 * they had (§4.47); and for indicators removed, those to put back, or, on redo's side, their ids
 * to take off again (§4.52).
 */
interface Step {
  drawings: readonly Drawing[];
  places: Places | null;
  indicators: { back: readonly TakenIndicator[] } | { gone: readonly string[] } | null;
}

/** What undoing the removal of an indicator asks of the indicators' store. */
type IndicatorsOff = Pick<IndicatorStore, 'take' | 'putBack' | 'forget'>;

const NO_INDICATORS: IndicatorsOff = {
  take: () => [],
  putBack: () => {},
  forget: () => {},
};

/** The places now of the series `changed` names. */
const placesOf = (series: readonly StackSeries[], changed: Places): Places =>
  new Map(series.filter(({ id }) => changed.has(id)).map(({ id, z }) => [id, z]));

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * What the store asks of the gateway; tests give fakes (dropping panes, and listing and removing
 * every symbol's drawings, are optional there).
 */
type StoreApi = Pick<DrawingsApi, 'load' | 'save'> &
  Partial<Pick<DrawingsApi, 'dropPanes' | 'layout' | 'removeOn'>>;

export class DrawingStore implements LastSaver {
  private value: DrawingsState;
  private readonly listeners = new Set<() => void>();
  private readonly keptListeners = new Set<KeptListener>();
  private readonly removedListeners = new Set<RemovedListener>();
  private readonly api: StoreApi;
  /** Panes of indicators that left the chart, to drop from every symbol at the gateway. */
  private readonly droppedPanes = new Set<string>();
  private dropping = false;
  /** Panes dropped again while a drop was on its way: kept for the next one. */
  private readonly droppedAgain = new Set<string>();
  private cancelDropRetry: (() => void) | null = null;
  /** The indicators on the chart: drawings on a pane of one that's gone aren't kept. */
  private readonly panes: () => ReadonlySet<string>;
  /** The candles and the indicators, which share the drawings' paint order (§4.46). */
  readonly series: () => readonly StackSeries[];
  /** Gives the candles and the indicators new places, by id (§4.47). */
  private readonly setPlaces: (places: Places) => void;
  /** Takes indicators off the chart, and puts them back (§4.52). */
  private readonly indicators: IndicatorsOff;
  /**
   * The indicators removed that undo can still bring back: the drawings on their panes stay at
   * the gateway, on the other symbols, until it can't.
   */
  private readonly held = new Set<string>();
  private past: Step[] = [];
  private future: Step[] = [];
  private loading: AbortController | null = null;
  /** Edits made before the symbol's drawings came: kept on top of them once they do. */
  private early: Drawing[] | null = null;
  /** The latest list to save for each symbol, saved one at a time. */
  private readonly pending = new Map<string, readonly Drawing[]>();
  private saving: Promise<void> | null = null;
  /** The list on its way to the gateway. */
  private sending: {
    symbol: string;
    drawings: readonly Drawing[];
    abort: AbortController;
  } | null = null;
  /** What the gateway has, for a last save of what changed alone. */
  private readonly gateway = new GatewayCopy();
  /** Lists whose save failed, nothing newer having come for their symbol: tried again later. */
  private readonly unsaved = new Map<string, readonly Drawing[]>();
  /** Why each symbol's last save failed, until one is made. */
  private readonly saveErrors = new Map<string, string>();
  private readonly later: Later;
  private cancelSaveRetry: (() => void) | null = null;
  private cancelLoadRetry: (() => void) | null = null;
  /** Copy's drawings in this page, for when this browser's storage can't keep them. */
  private clipboard: readonly Drawing[] = [];
  /** Whether a paste takes Copy's drawings before the computer's clipboard (D5d2). */
  private copyFirst = false;
  /** Each tool's last style, which a style edit sets (D3b). */
  private readonly styles: Pick<ToolStyles, 'remember' | 'set'> | null;
  /** The selection the groups picked stand for, while they're picked. */
  private pickedFor: ReadonlySet<string> | null = null;
  /** The groups a drawing made with the tool now chosen joins (D3c2). */
  private joining: DrawingGroup[] = [];
  /** The text typed on the chart now (D5a). */
  private session: TypingSession | null = null;

  constructor(
    api: StoreApi = drawingsApi,
    panes: () => ReadonlySet<string> = () => new Set(),
    schedule: Later = later,
    styles: Pick<ToolStyles, 'remember' | 'set'> | null = null,
    series: () => readonly StackSeries[] = () => [BARS],
    setPlaces: (places: Places) => void = () => {},
    indicators: IndicatorsOff = NO_INDICATORS,
  ) {
    this.api = api;
    this.panes = panes;
    this.later = schedule;
    this.styles = styles;
    this.series = series;
    this.setPlaces = setPlaces;
    this.indicators = indicators;
    this.value = {
      symbol: null,
      drawings: [],
      status: 'idle',
      loadError: null,
      saveError: null,
      tool: null,
      mode: null,
      measure: null,
      zoomSteps: 0,
      endMeasureAsked: 0,
      zoomOutAsked: 0,
      prefs: sanitizeToolbar(readJson(DRAWING_TOOLBAR_KEY)),
      selection: [],
      selectedSeries: null,
      picked: [],
      typing: null,
      typingCell: null,
      typingLevel: null,
      imageDialog: false,
      canUndo: false,
      canRedo: false,
    };
  }

  get = (): DrawingsState => this.value;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /**
   * Told each time a symbol's drawings are kept: once loaded, then as each change is saved. A
   * drawing dragged on the chart is told of when it's let go, not as it moves.
   */
  onKept(listener: KeptListener): () => void {
    this.keptListeners.add(listener);
    return () => this.keptListeners.delete(listener);
  }

  /** Told when drawings are removed from a symbol not on the chart (Manage layout drawings). */
  onRemovedOn(listener: RemovedListener): () => void {
    this.removedListeners.add(listener);
    return () => this.removedListeners.delete(listener);
  }

  /** The chart shows another symbol: its drawings load, and undo starts afresh. */
  setSymbol(symbol: string): void {
    const key = drawingsKey(symbol);
    if (key === this.value.symbol) return;
    // What's typed is kept on its own symbol's drawings.
    this.endTyping();
    this.loading?.abort();
    this.past = [];
    this.future = [];
    this.early = null;
    this.pickedFor = null;
    this.commit({
      ...this.value,
      symbol: key,
      drawings: [],
      selection: [],
      picked: [],
      loadError: null,
      saveError: this.saveErrors.get(key) ?? null,
    });
    void this.load(key);
    this.letGoOfRemoved();
  }

  /** Loads the symbol's drawings again, after a failed load (an edit asks for it too). */
  async load(key = this.value.symbol): Promise<void> {
    if (!key) return;
    this.cancelLoadRetry?.();
    this.cancelLoadRetry = null;
    const controller = new AbortController();
    this.loading = controller;
    this.commit({ ...this.value, status: 'loading' });
    try {
      const loaded = await this.api.load(key, controller.signal);
      if (controller.signal.aborted || key !== this.value.symbol) return;
      this.gateway.has(key, loaded.drawings);
      const panes = this.panes();
      // A list of the symbol's not yet saved (waiting, on its way, or failed and to be tried
      // again) is newer than the gateway's: it's the one shown.
      const base = this.unsavedOf(key) ?? loaded.drawings;
      // A drawing on the pane of an indicator no longer on the chart has nowhere to show; the
      // group rules hold in what's kept, as in any list `placed` gives.
      const kept = base.filter((d) => d.pane === null || panes.has(d.pane));
      const early = this.early ?? [];
      this.early = null;
      const known = new Set(kept.map((d) => d.id));
      const drawings = this.placed(kept, [...kept, ...early.filter((d) => !known.has(d.id))]);
      // Undo steps taken before the drawings came would undo them too: they start afresh. Text
      // typed meanwhile is one step on the drawings as they came (D5a).
      this.past = [];
      this.future = [];
      if (this.session) this.session = { ...this.session, before: untyped(this.session, drawings) };
      this.commit({
        ...this.value,
        drawings,
        status: 'ready',
        loadError: null,
        ...this.undoFlags(),
      });
      for (const listener of [...this.keptListeners]) listener(key, drawings, true);
      if (kept.length !== base.length || early.length > 0) this.queueSave();
      this.letGoOfRemoved();
    } catch (error) {
      if (controller.signal.aborted || key !== this.value.symbol) return;
      this.commit({ ...this.value, status: 'failed', loadError: message(error) });
      // Tried again while the chart stays on the symbol (an edit tries at once).
      this.cancelLoadRetry = this.later(() => {
        this.cancelLoadRetry = null;
        if (key === this.value.symbol && this.value.status === 'failed') void this.load(key);
      }, DRAWINGS_RETRY_MS);
    } finally {
      if (this.loading === controller) this.loading = null;
    }
  }

  /**
   * The chart made an edit (drawn, moved, cloned, erased, deleted): one undo step. A drawing made
   * with the tool joins the group it was chosen in (TradingView's toolbar-driven drawings: its
   * Charting Library v32.0.0), and one in a group (a clone) goes to its group's front.
   */
  edit(drawings: readonly Drawing[]): void {
    const before = this.value.drawings;
    const known = new Set(before.map((drawing) => drawing.id));
    const join = this.joining;
    const joined =
      join.length === 0
        ? drawings
        : drawings.map((drawing) =>
            known.has(drawing.id) || drawing.groups.length > 0
              ? drawing
              : { ...drawing, groups: join },
          );
    this.apply(this.placed(before, joined), true);
    if (drawings.some((drawing) => !known.has(drawing.id))) this.showDrawings();
  }

  /** Changes a drawing (the floating toolbar, a lock): one undo step. */
  update(id: string, change: (drawing: Drawing) => Drawing): void {
    this.updateMany([id], change);
  }

  /** Changes each of several drawings (the floating toolbar, the menu): one undo step for all. */
  updateMany(ids: readonly string[], change: (drawing: Drawing) => Drawing): void {
    const chosen = new Set(ids);
    let changed = false;
    const drawings = this.value.drawings.map((drawing) => {
      if (!chosen.has(drawing.id)) return drawing;
      const next = change(drawing);
      changed ||= next !== drawing;
      return next;
    });
    if (!changed) return;
    this.styles?.remember(this.value.drawings, drawings);
    this.apply(drawings, true);
  }

  /**
   * A template, or the tool's defaults ("Apply default drawing template"), on the drawings of
   * that tool among these: one undo step, each keeping its own text (docs/SPEC.md §5.27, D3b).
   * The tool's next drawing starts in it too.
   */
  applyStyle(ids: readonly string[], tool: DrawingTool, style: DrawingStyle): void {
    const chosen = new Set(
      this.value.drawings
        .filter((drawing) => drawing.tool === tool && ids.includes(drawing.id))
        .map((drawing) => drawing.id),
    );
    if (chosen.size === 0) return;
    // A Bars pattern's second point goes with its Mode, on the price scale's own scale (D9b).
    const { logScale } = chartSettings.get();
    this.updateMany([...chosen], (drawing) => applyDrawingStyle(drawing, style, logScale));
    this.styles?.set(tool, style);
  }

  remove(ids: readonly string[]): void {
    const going = new Set(ids);
    const drawings = this.value.drawings.filter((drawing) => !going.has(drawing.id));
    if (drawings.length !== this.value.drawings.length) this.apply(drawings, true);
  }

  /**
   * Remove from the menu or the floating toolbar: those of the drawings that aren't locked, none
   * while Lock all is on, as the Delete key (TradingView's lock).
   */
  removeUnlocked(ids: readonly string[]): void {
    if (this.value.prefs.lockAll) return;
    const chosen = new Set(ids);
    this.remove(
      this.value.drawings
        .filter((drawing) => chosen.has(drawing.id) && !drawing.locked)
        .map((drawing) => drawing.id),
    );
  }

  /** Visual order (docs/SPEC.md §5.27): one undo step when anything moves. */
  reorder(ids: readonly string[], move: VisualOrderMove): void {
    const drawings = reorderDrawings(this.value.drawings, ids, move, this.series());
    if (drawings !== this.value.drawings) this.apply(drawings, true);
  }

  /** Visibility on intervals' quick choices, from the chart's interval: one undo step. */
  setIntervals(ids: readonly string[], preset: IntervalPreset, resolution: Resolution): void {
    this.updateMany(ids, (drawing) => {
      const visibility = intervalVisibility(preset, resolution, drawing.visibility);
      return JSON.stringify(visibility) === JSON.stringify(drawing.visibility)
        ? drawing
        : { ...drawing, visibility };
    });
  }

  /**
   * Clone from the menu: a copy of each drawing where it is, over every other, unlocked (ours:
   * a locked copy on its original couldn't be moved off it; provisional §11); one in a group at
   * its group's front (the Charting Library v33.0.0). The copies' ids, for the chart to select.
   */
  clone(ids: readonly string[]): string[] {
    const chosen = new Set(ids);
    return this.add(
      this.value.drawings.filter((drawing) => chosen.has(drawing.id)),
      null,
    );
  }

  /**
   * Copy (Ctrl/⌘ + C, the menu): the drawings as they are, kept for Paste in this browser (and in
   * this page, should its storage be off); the ones kept, none when none of them is here. What's
   * kept is pasted before the computer's clipboard until `clipboardChanged` (D5d2): the menu's
   * Copy doesn't write that clipboard, as its click fires no copy event, and ⌘C's copy event
   * writes it too.
   */
  copy(ids: readonly string[]): readonly Drawing[] {
    const chosen = new Set(ids);
    const drawings = this.value.drawings.filter((drawing) => chosen.has(drawing.id));
    if (drawings.length === 0) return drawings;
    this.clipboard = drawings;
    writeJson(DRAWINGS_CLIPBOARD_KEY, { version: 1, drawings });
    this.copyFirst = true;
    return drawings;
  }

  /** What Copy kept: this browser's, else this page's; none when nothing was copied. */
  copied(): readonly Drawing[] {
    return heldDrawings(readJson(DRAWINGS_CLIPBOARD_KEY)) ?? this.clipboard;
  }

  /**
   * Whether a paste takes what Copy kept before what's on the computer's clipboard: since the
   * last Copy, until `clipboardChanged` (D5d2).
   */
  copiedFirst(): boolean {
    return this.copyFirst;
  }

  /**
   * The computer's clipboard holds something newer than what Copy kept, or may (⌘C wrote the
   * drawings there, something else was copied, the window lost focus): a paste takes it first.
   */
  clipboardChanged(): void {
    this.copyFirst = false;
  }

  /**
   * Paste (Ctrl/⌘ + V): the copied drawings on the chart's symbol, this one or another, at their
   * times and prices (ours: TradingView doesn't say where a paste lands; provisional §11), over
   * every other, each with an id of its own and unlocked. One drawn on an indicator's pane comes
   * only while that indicator is on the chart. They join the group of what's picked, as
   * TradingView's pastes do (its Charting Library v32.0.0), not the groups they were copied
   * from. The drawings are what Copy kept, or those given (copied on the computer's clipboard,
   * D5d2). The new drawings' ids, for the chart to select.
   */
  paste(drawings: readonly Drawing[] = this.copied()): string[] {
    if (!this.value.symbol) return [];
    const panes = this.panes();
    return this.add(
      drawings.filter((drawing) => drawing.pane === null || panes.has(drawing.pane)),
      joinPath(this.value.drawings, this.pickedItems()),
    );
  }

  /**
   * A drawing the app made whole rather than one drawn on the chart (D5d2): an Image placed by
   * its dialog, a paste or a drop, or a Text made of pasted text. It goes over every other and
   * joins the group of what's picked, as a paste does; one undo step. Its id, or null with no
   * symbol or no room left on it.
   */
  addDrawing(drawing: Drawing): string | null {
    const before = this.value.drawings;
    if (!this.value.symbol || before.length >= MAX_DRAWINGS_PER_SYMBOL) return null;
    const added = { ...drawing, groups: joinPath(before, this.pickedItems()) };
    this.apply(this.placed(before, [...before, added]), true);
    this.showDrawings();
    return added.id;
  }

  /**
   * Copies of drawings added over every other, as far as a symbol's limit allows: their ids.
   * They keep their groups (a clone), or join `groups` when given (a paste).
   */
  private add(drawings: readonly Drawing[], groups: DrawingGroup[] | null): string[] {
    const room = Math.max(0, MAX_DRAWINGS_PER_SYMBOL - this.value.drawings.length);
    const copies = drawings.slice(0, room).map((drawing) => ({
      ...drawing,
      id: newDrawingId(),
      locked: false,
      groups: groups ?? drawing.groups,
    }));
    if (copies.length === 0) return [];
    this.apply(this.placed(this.value.drawings, [...this.value.drawings, ...copies]), true);
    this.showDrawings();
    return copies.map((drawing) => drawing.id);
  }

  /**
   * A new drawing (drawn, cloned, pasted) brings the drawings back while the Hide button hides
   * them, as TradingView's: "All drawings are brought back to the chart when a new object is
   * created" (its blog, New Features on TradingView!; D3c3).
   */
  private showDrawings(): void {
    if (drawingsHidden(this.value.prefs)) this.setPrefs({ hideOn: false });
  }

  /** Remove objects → Remove drawings: every drawing of the chart's symbol, one undo step. */
  removeAll(): void {
    const going = new Set(this.removable().map((drawing) => drawing.id));
    if (going.size === 0) return;
    this.apply(
      this.value.drawings.filter((drawing) => !going.has(drawing.id)),
      true,
    );
  }

  /**
   * The drawings Remove objects would remove: every one with "Always remove locked drawings"
   * on, else those not locked, none while Lock all is on (TradingView's Help Center: locked
   * drawings are skipped unless the switch is on; D3c).
   */
  removable(): readonly Drawing[] {
    const { removeLocked, lockAll } = this.value.prefs;
    if (removeLocked) return this.value.drawings;
    if (lockAll) return [];
    return this.value.drawings.filter((drawing) => !drawing.locked);
  }

  /**
   * Removes indicators from the chart with the drawings on their panes (TradingView's rule), one
   * undo step ("...you can click the "Undo" button to cancel the action and restore the
   * indicator": its Help Center; §4.52): Delete, the trash, a menu's Remove, the mouse wheel's
   * click, Remove objects.
   */
  removeIndicators(ids: readonly string[]): void {
    this.removeWith(ids, this.value.drawings);
  }

  /**
   * Remove objects → Remove drawings & indicators: every indicator, and the drawings Remove
   * drawings would remove, one undo step.
   */
  removeEverything(): void {
    const going = new Set(this.removable().map((drawing) => drawing.id));
    this.removeWith(
      [...this.panes()],
      this.value.drawings.filter((drawing) => !going.has(drawing.id)),
    );
  }

  /** Indicators off the chart, `left` the drawings but those on their panes: one undo step. */
  private removeWith(ids: readonly string[], left: readonly Drawing[]): void {
    this.endTyping();
    const on = this.panes();
    const going = ids.filter((id) => on.has(id));
    if (going.length === 0) {
      if (left.length < this.value.drawings.length) this.apply(left, true);
      return;
    }
    const before = this.value.drawings;
    // Held first: the indicators' store tells of each one that leaves (below).
    for (const id of going) this.held.add(id);
    const back = this.indicators.take(going);
    const drawings = left.filter(({ pane }) => pane === null || !this.held.has(pane));
    this.pushStep({ drawings: before, places: null, indicators: { back } });
    const changed = drawings.length < before.length;
    this.commit({
      ...this.value,
      drawings: changed ? drawings : before,
      ...this.undoFlags(),
    });
    if (changed) this.settle();
  }

  /** Whether an indicator that left the chart can be brought back by undo. */
  holds(id: string): boolean {
    return this.held.has(id);
  }

  /**
   * The indicators removed that no undo step brings back any more, after the steps were let go
   * (another symbol, its drawings loaded, more steps than are kept): the drawings on their panes
   * go from every symbol, as they do at once when nothing can bring an indicator back.
   */
  private letGoOfRemoved(): void {
    const kept = new Set(
      [...this.past, ...this.future].flatMap(({ indicators }) =>
        indicators && 'back' in indicators
          ? indicators.back.map(({ indicator }) => indicator.id)
          : [],
      ),
    );
    const gone = [...this.held].filter((id) => !kept.has(id));
    if (gone.length === 0) return;
    for (const id of gone) this.held.delete(id);
    this.dropPanes(gone);
  }

  /** Hide or Show (the Object tree's eye, the menus): one undo step; hiding deselects them. */
  setHidden(ids: readonly string[], hidden: boolean): void {
    this.updateMany(ids, (drawing) =>
      drawing.hidden === hidden ? drawing : { ...drawing, hidden },
    );
  }

  /** A drawing's name, from the Object tree or its settings' title: one undo step. */
  rename(id: string, name: string): void {
    const kept = drawingName(name);
    this.update(id, (drawing) => (drawing.name === kept ? drawing : { ...drawing, name: kept }));
  }

  // ---- groups (D3c2) ----

  /** What's picked: the groups picked in the tree, and the drawings selected outside them. */
  pickedItems(): GroupItem[] {
    const { drawings, picked, selection } = this.value;
    return topItems(drawings, [
      ...picked.map((id): GroupItem => ({ kind: 'group', id })),
      ...selection.map((id): GroupItem => ({ kind: 'drawing', id })),
    ]);
  }

  /**
   * The tree picked groups (and maybe drawings): they stay picked while the chart's selection is
   * `selection`, the drawings they stand for that it can show.
   */
  pick(groups: readonly string[], selection: readonly string[]): void {
    this.pickedFor = groups.length > 0 ? new Set(selection) : null;
    const same =
      groups.length === this.value.picked.length &&
      groups.every((id, i) => id === this.value.picked[i]);
    if (!same) this.commit({ ...this.value, picked: groups.slice() });
  }

  /**
   * "Create a group of drawings": the items in a new group named "Group N", taking the frontmost
   * one's place, as one undo step. The new group's id, or null when they can't be grouped (on
   * two panes, or none).
   */
  group(items: readonly GroupItem[]): string | null {
    const group = { id: newGroupId(), name: nextGroupName(this.value.drawings) };
    const drawings = createGroup(this.value.drawings, items, group, this.series());
    if (!drawings) return null;
    this.apply(drawings, true);
    return group.id;
  }

  /** A group's name, from the tree or its settings' title: one undo step; an empty one is kept. */
  renameGroup(id: string, name: string): void {
    const drawings = renameGroup(this.value.drawings, id, name);
    if (drawings !== this.value.drawings) this.apply(drawings, true);
  }

  /** A group's eye: hides every drawing in it, or shows them all (TradingView's group eye). */
  setGroupHidden(id: string, hidden: boolean): void {
    this.setHidden(
      groupMembers(this.value.drawings, id).map((drawing) => drawing.id),
      hidden,
    );
  }

  /** A group's padlock: locks every drawing in it, or unlocks them all. */
  setGroupLocked(id: string, locked: boolean): void {
    this.updateMany(
      groupMembers(this.value.drawings, id).map((drawing) => drawing.id),
      (drawing) => (drawing.locked === locked ? drawing : { ...drawing, locked }),
    );
  }

  /** The drawings of some items, groups standing for all inside them, in drawing order. */
  itemDrawings(items: readonly GroupItem[]): Drawing[] {
    const levels = itemLevels(this.value.drawings, items);
    return this.value.drawings.filter((drawing) => levels.has(drawing.id));
  }

  /**
   * Remove for items of the tree: their drawings, a group's every one, but not the locked ones
   * (as Remove leaves them: §11, provisional for a group) unless "Always remove locked drawings"
   * is on; none while Lock all is on.
   */
  removeItems(items: readonly GroupItem[]): void {
    const { removeLocked, lockAll } = this.value.prefs;
    if (lockAll && !removeLocked) return;
    this.remove(
      this.itemDrawings(items)
        .filter((drawing) => removeLocked || !drawing.locked)
        .map((drawing) => drawing.id),
    );
  }

  /** Visual order for items of the tree, groups moving as one: one undo step when anything moves. */
  reorderItems(items: readonly GroupItem[], move: VisualOrderMove): void {
    const drawings = reorderItems(this.value.drawings, items, move, this.series());
    if (drawings !== this.value.drawings) this.apply(drawings, true);
  }

  /** A drag of items in the Object tree, into a group or out of one: one undo step. */
  moveItems(items: readonly GroupItem[], target: TreeTarget): void {
    const drawings = moveItems(this.value.drawings, items, target, this.series());
    if (drawings !== this.value.drawings) this.apply(drawings, true);
  }

  // ---- the candles and the indicators in the paint order (§4.47) ----

  /** Visual order for the candles or an indicator: one undo step when anything moves. */
  reorderSeries(id: string, move: VisualOrderMove): void {
    this.applySeries((drawings, series) => reorderSeries(drawings, id, move, series));
  }

  /**
   * The candles' or an indicator's row dragged in the Object tree, to just behind `behind`, or to
   * its pane's front with null: one undo step.
   */
  moveSeries(id: string, behind: StackItem | null): void {
    this.applySeries((drawings, series) => moveSeries(drawings, id, behind, series));
  }

  /**
   * A move of the candles or an indicator, one undo step with the places it had before (ours: no
   * source says whether TradingView's can be undone; provisional, §11). The drawings are saved
   * only when one had to make room.
   */
  private applySeries(
    move: (drawings: readonly Drawing[], series: readonly StackSeries[]) => SeriesMove | null,
  ): void {
    this.endTyping();
    const before = this.value.drawings;
    const series = this.series();
    const moved = move(before, series);
    if (!moved) return;
    this.pushStep({
      drawings: before,
      places: placesOf(series, moved.places),
      indicators: null,
    });
    this.setPlaces(moved.places);
    this.commit({ ...this.value, drawings: moved.drawings, ...this.undoFlags() });
    if (moved.drawings !== before) this.settle();
  }

  /**
   * Typing starts in a drawing's text on the chart (D5a): a Text just placed (`added`), which
   * joins the group its tool was chosen in as any drawing made with a tool does and brings the
   * drawings back while they're hidden; or a drawing here already, a Table's in its `cell`
   * (D5c), a Fib tool's on its `level` (D7a). What's typed shows at once and is kept when typing
   * ends (endTyping), as one undo step.
   */
  beginTyping(
    id: string,
    added: Drawing | null,
    { cell = null, level = null }: TypedPart = {},
  ): void {
    this.endTyping();
    const before = this.value.drawings;
    let drawings = before;
    if (added) {
      const join = this.joining;
      const joined =
        join.length === 0 || added.groups.length > 0 ? added : { ...added, groups: join };
      drawings = this.placed(before, [...before, joined]);
    } else if (!before.some((drawing) => drawing.id === id)) return;
    this.session = { id, added: added !== null, before };
    const typed = drawings.find((drawing) => drawing.id === id);
    this.commit({
      ...this.value,
      typingCell: typed?.table && cell ? cell : null,
      typingLevel: typed && TOOL_OPTIONS[typed.tool].levelText ? level : null,
    });
    this.show(drawings, id);
    if (added) this.showDrawings();
  }

  /**
   * The text typed on the chart so far (D5a), a Table's in the cell typed in (D5c), a Fib tool's
   * on the level typed in (D7a): shown at once, kept when typing ends.
   */
  typed(id: string, value: string): void {
    if (this.session?.id !== id) return;
    const part: TypedPart = { cell: this.value.typingCell, level: this.value.typingLevel };
    let changed = false;
    const drawings = this.value.drawings.map((drawing) => {
      if (drawing.id !== id) return drawing;
      const next = typedIn(drawing, part, value);
      changed ||= next !== drawing;
      return next;
    });
    if (changed) this.show(drawings, id);
  }

  /**
   * Typing goes on in another cell of the Table typed in (D5c: Tab and Shift+Tab), in the same
   * undo step.
   */
  typeInCell(cell: TableCell): void {
    if (!this.session || this.value.typingCell === null) return;
    this.commit({ ...this.value, typingCell: cell });
  }

  /**
   * A row added to a Table below its cell, or a column right of it, at the end with none (D5c;
   * "By default, new rows and columns are added to the end. If a cell is selected, a new column
   * will appear to its right, and a new row will appear below it": TradingView's Help Center,
   * Table drawing tool): one undo step. Nothing while it's locked, or full.
   */
  addTableLine(id: string, line: TableLine, cell: TableCell | null): void {
    this.update(id, (drawing) =>
      drawing.table && !drawing.locked
        ? withTable(drawing, addedTo(drawing.table, line, cell))
        : drawing,
    );
  }

  /**
   * A Table's row, or column, of a cell removed (D5c; "select the cell in it to delete a row or
   * column and use the context menu", its Help Center): one undo step, after typing in it ends
   * (the cell typed in may go). Never its last one, and nothing while it's locked.
   */
  removeTableLine(id: string, line: TableLine, cell: TableCell): void {
    this.endTyping();
    this.update(id, (drawing) =>
      drawing.table && !drawing.locked
        ? withTable(drawing, removedFrom(drawing.table, line, cell))
        : drawing,
    );
  }

  /**
   * Typing on the chart ends (D5a): what was typed is kept, one undo step with whatever the
   * floating toolbar changed meanwhile, and saved. A Text left with no text stays while it's
   * selected, saved as none (see `kept`), so a new one that's never typed in is no step at all.
   */
  endTyping(): void {
    const session = this.session;
    if (!session) return;
    this.session = null;
    const { before } = session;
    const changed = !sameDrawings(kept(this.value.drawings), kept(before));
    if (changed) this.pushHistory(before);
    this.commit({
      ...this.value,
      typing: null,
      typingCell: null,
      typingLevel: null,
      ...this.undoFlags(),
    });
    if (changed) this.settle();
    this.dropBlanks();
  }

  /**
   * The drawings as they're typed in (D5a): shown, neither saved nor an undo step yet; before the
   * symbol's drawings have come, kept for when they do, as an edit is.
   */
  private show(drawings: readonly Drawing[], typing: string): void {
    this.commit({ ...this.value, drawings, typing });
    if (this.value.status !== 'ready') this.early = drawings.slice();
  }

  /**
   * A drawing as its settings dialog has it now: shown at once, neither saved nor an undo step
   * until the dialog's Ok (finishPreview).
   */
  preview(drawing: Drawing): void {
    this.previewMany([drawing]);
  }

  /** Several drawings as a dialog or the color editor has them now (see preview). */
  previewMany(changed: readonly Drawing[]): void {
    const byId = new Map(changed.map((drawing) => [drawing.id, drawing]));
    const drawings = this.value.drawings.map((item) => byId.get(item.id) ?? item);
    this.commit({ ...this.value, drawings });
  }

  /** The dialog closed: Ok keeps what it shows as one undo step, Cancel puts `before` back. */
  finishPreview(before: readonly Drawing[], keep: boolean): void {
    if (!keep) {
      this.commit({ ...this.value, drawings: before });
      return;
    }
    if (before === this.value.drawings) return;
    this.styles?.remember(before, this.value.drawings);
    // Only Texts with no text changed: no step, nothing to save (see `apply`; D5a).
    if (sameDrawings(kept(before), kept(this.value.drawings))) return;
    this.pushHistory(before);
    this.commit({ ...this.value, ...this.undoFlags() });
    this.queueSave();
  }

  undo(): void {
    this.endTyping();
    this.stepBack(this.past, this.future);
  }

  redo(): void {
    this.endTyping();
    this.stepBack(this.future, this.past);
  }

  /** The latest of one list of steps put back, what it takes the place of kept on the other. */
  private stepBack(from: Step[], to: Step[]): void {
    const step = from.pop();
    if (!step) return;
    const { drawings, places, indicators } = step;
    const now = this.value.drawings;
    to.push({
      drawings: now,
      places: places && placesOf(this.series(), places),
      indicators: indicators && this.swapIndicators(indicators),
    });
    if (places) this.setPlaces(places);
    this.commit({ ...this.value, drawings, ...this.undoFlags() });
    if (drawings !== now) this.queueSave();
    this.dropBlanks();
  }

  /** A step's indicators put back on the chart, or taken off again; what the other way needs. */
  private swapIndicators(step: NonNullable<Step['indicators']>): NonNullable<Step['indicators']> {
    if ('back' in step) {
      const ids = step.back.map(({ indicator }) => indicator.id);
      this.indicators.putBack(step.back);
      for (const id of ids) this.held.delete(id);
      return { gone: ids };
    }
    for (const id of step.gone) this.held.add(id);
    return { back: this.indicators.take(step.gone) };
  }

  /** The candles or the indicator selected on the chart, as it reports it (§4.52). */
  setSelectedSeries(id: string | null): void {
    if (id !== this.value.selectedSeries) this.commit({ ...this.value, selectedSeries: id });
  }

  /**
   * The chart's selection, as it reports it. Groups picked in the tree stay picked while it's
   * the one they stand for.
   */
  setSelection(ids: readonly string[]): void {
    const same =
      ids.length === this.value.selection.length &&
      ids.every((id, i) => id === this.value.selection[i]);
    const pickedFor = this.pickedFor;
    const keep =
      pickedFor !== null && ids.length === pickedFor.size && ids.every((id) => pickedFor.has(id));
    if (!keep) this.pickedFor = null;
    const picked = keep || this.value.picked.length === 0 ? this.value.picked : [];
    if (!same || picked !== this.value.picked) {
      this.commit({ ...this.value, selection: ids.slice(), picked });
    }
    this.dropBlanks();
  }

  /**
   * A Text with no text is kept only while it's selected or typed in (D5a), and so are a Note, a
   * Callout and a Comment with none (`isBlankText`, D5b): once it's neither, it goes, with no
   * undo step and nothing to save (none was ever saved: `kept`). A new Text clicked away from
   * untyped leaves nothing, as TradingView's saves no empty text box (the Charting Library's
   * v29.3.0), while its floating toolbar, menu and settings still work on it.
   */
  private dropBlanks(): void {
    const { drawings, selection, typing } = this.value;
    const going = drawings.filter(
      (drawing) => isBlankText(drawing) && drawing.id !== typing && !selection.includes(drawing.id),
    );
    if (going.length === 0) return;
    const gone = new Set(going.map((drawing) => drawing.id));
    const left = drawings.filter((drawing) => !gone.has(drawing.id));
    this.commit({ ...this.value, drawings: left });
    if (this.value.status !== 'ready' && this.early) this.early = left.slice();
  }

  /**
   * A tool to draw with, or null for the cursor; a line tool becomes its group's button. Taken
   * up, it notes the group its drawings join: the one picked now (D3c2).
   */
  setTool(tool: DrawingTool | null): void {
    const current = this.value.prefs;
    // A trend line tool becomes its group's button, a Fib tool the Gann and Fibonacci tools' (D7a),
    // a chart pattern, an Elliott wave or a cycle the patterns' (D8a to D8c), a position (D9a) or
    // measurer (D6a) the Forecasting and measurement tools', a shape or brush the geometric shapes'
    // (D4a, D4b), the Text the Annotation group's (D5a), an emoji or icon the Icons group's (D5d1).
    const prefs =
      tool && (TREND_LINE_TOOLS as readonly string[]).includes(tool) && tool !== current.lineTool
        ? { ...current, lineTool: tool }
        : isFibOrGannTool(tool) && tool !== current.fibTool
          ? { ...current, fibTool: tool }
          : isPatternGroupTool(tool) && tool !== current.patternTool
            ? { ...current, patternTool: tool }
            : isForecastGroupTool(tool) && tool !== current.measurerTool
              ? { ...current, measurerTool: tool }
              : isGeometricTool(tool) && tool !== current.shapeTool
                ? { ...current, shapeTool: tool }
                : isAnnotationTool(tool) && tool !== current.annotationTool
                  ? { ...current, annotationTool: tool }
                  : isIconTool(tool) && tool !== current.iconTool
                    ? { ...current, iconTool: tool }
                    : current;
    if (prefs !== current) writeJson(DRAWING_TOOLBAR_KEY, prefs);
    // The Image is chosen, never held: its dialog opens, and the tool held is put down (D5d2).
    // A tool, or the cursor, puts the ruler or magnifier down (D6a).
    if (tool === 'image') {
      this.joining = [];
      this.commit({ ...this.value, tool: null, mode: null, prefs, imageDialog: true });
      return;
    }
    if (tool === null) this.joining = [];
    else if (this.value.tool === null) {
      this.joining = joinPath(this.value.drawings, this.pickedItems());
    }
    this.commit({ ...this.value, tool, mode: null, prefs });
  }

  /**
   * The ruler or the magnifier on, or off (D6a): the tool held is put down, as choosing the
   * other is a choice of what the next press does.
   */
  setMode(mode: PointerMode | null): void {
    if (mode === this.value.mode && (mode === null || this.value.tool === null)) return;
    if (mode !== null) this.joining = [];
    this.commit({ ...this.value, mode, tool: mode === null ? this.value.tool : null });
  }

  /** The chart's measurement came, was left on it, or went (D6a). */
  setMeasure(measure: MeasureState | null): void {
    if (measure !== this.value.measure) this.commit({ ...this.value, measure });
  }

  /** The views Zoom out can go back to, as the chart counts them (D6a). */
  setZoomSteps(zoomSteps: number): void {
    if (zoomSteps !== this.value.zoomSteps) this.commit({ ...this.value, zoomSteps });
  }

  /** The lit ruler clicked while measuring: the measurement goes (D6a). */
  endMeasure(): void {
    if (this.value.measure === null) return;
    this.commit({ ...this.value, endMeasureAsked: this.value.endMeasureAsked + 1 });
  }

  /** Zoom out: the chart goes back one view (D6a). */
  zoomOut(): void {
    if (this.value.zoomSteps === 0) return;
    this.commit({ ...this.value, zoomOutAsked: this.value.zoomOutAsked + 1 });
  }

  /**
   * An emoji picked in the Icons panel (D5d1): the Emoji tool taken up to place it with a click
   * on the chart, the emoji first in its Recently used, and the group's button placing it again.
   */
  pickEmoji(emoji: string): void {
    if (!isEmoji(emoji)) return;
    const { recentEmojis } = this.value.prefs;
    this.setPrefs({ emoji, iconTool: 'emoji', recentEmojis: usedFirst(recentEmojis, emoji) });
    this.setTool('emoji');
  }

  /** An icon picked in the Icons panel, by its code: as an emoji is (D5d1). */
  pickIcon(icon: number): void {
    if (!isIcon(icon)) return;
    const { recentIcons } = this.value.prefs;
    this.setPrefs({ icon, iconTool: 'icon', recentIcons: usedFirst(recentIcons, icon) });
    this.setTool('icon');
  }

  /**
   * An emoji picked for a Signpost's Emoji pin (D5d1): first in the Icons panel's Recently used,
   * which its list shares (TradingView's image of a Signpost's Style tab, 2025: its list has
   * Recently used, the pin's emoji first); no tool taken up.
   */
  rememberEmoji(emoji: string): void {
    if (!isEmoji(emoji)) return;
    this.setPrefs({ recentEmojis: usedFirst(this.value.prefs.recentEmojis, emoji) });
  }

  /** The Image dialog closed: by Ok, Cancel, ✕ or Escape (D5d2). */
  closeImageDialog(): void {
    if (this.value.imageDialog) this.commit({ ...this.value, imageDialog: false });
  }

  /** A drawing was finished (Keep drawing off) or let go: the cursor comes back. */
  toolDone(): void {
    this.joining = [];
    if (this.value.tool !== null) this.commit({ ...this.value, tool: null });
  }

  /** A choice in the Hide menu: its objects hidden at once, the button keeping it (D3c3). */
  hide(mode: HideMode): void {
    this.setPrefs({ hideMode: mode, hideOn: true });
  }

  /** The Hide button and ⌘⌥H: what its mode names hidden, or shown again (D3c3). */
  toggleHide(): void {
    this.setPrefs({ hideOn: !this.value.prefs.hideOn });
  }

  setPrefs(change: Partial<ToolbarPrefs>): void {
    const prefs = sanitizeToolbar({ ...this.value.prefs, ...change });
    writeJson(DRAWING_TOOLBAR_KEY, prefs);
    // Choosing a cursor puts the tool down, as on TradingView, and the ruler or magnifier (D6a).
    const chosen = change.cursor !== undefined;
    const tool = chosen ? null : this.value.tool;
    const mode = chosen ? null : this.value.mode;
    if (tool === null) this.joining = [];
    this.commit({ ...this.value, prefs, tool, mode });
  }

  /** A tool's star in the toolbar's menus: on puts it last on the favorites toolbar (D3b). */
  toggleFavorite(tool: DrawingTool): void {
    const { favorites } = this.value.prefs;
    this.setPrefs({
      favorites: favorites.includes(tool)
        ? favorites.filter((item) => item !== tool)
        : [...favorites, tool],
    });
  }

  /**
   * Indicators left the chart for good, undo unable to bring them back (`letGoOfRemoved`): the
   * drawings on their panes go with them (TradingView's rule), from the undo steps too.
   */
  dropPanes(ids: readonly string[]): void {
    if (ids.length === 0) return;
    const gone = new Set(ids);
    const keep = (list: readonly Drawing[]) =>
      list.filter((drawing) => drawing.pane === null || !gone.has(drawing.pane));
    // Its own places go too, so a new indicator given the same id isn't moved by an undo (§4.47);
    // a step that was its move alone goes whole, each list's next step being the drawings now.
    const without = (steps: readonly Step[]): Step[] =>
      steps.flatMap(({ drawings, places, indicators }, i) => {
        const left = places && new Map([...places].filter(([id]) => !gone.has(id)));
        const after = steps[i + 1]?.drawings ?? this.value.drawings;
        if (left?.size === 0 && drawings === after) return [];
        return [{ drawings: keep(drawings), places: left, indicators }];
      });
    this.past = without(this.past);
    this.future = without(this.future);
    // Every other symbol's too, at the gateway, so none comes back on a new indicator given
    // the same id (docs/SPEC.md §11, item 159; D3c); lists not yet saved lose them here.
    for (const lists of [this.pending, this.unsaved]) {
      for (const [symbol, list] of lists) lists.set(symbol, keep(list));
    }
    if (this.early) this.early = keep(this.early);
    for (const id of ids) {
      this.droppedPanes.add(id);
      if (this.dropping) this.droppedAgain.add(id);
    }
    void this.sendDrops();
    const drawings = keep(this.value.drawings);
    if (drawings.length === this.value.drawings.length) {
      const flags = this.undoFlags();
      const { canUndo, canRedo } = this.value;
      if (flags.canUndo !== canUndo || flags.canRedo !== canRedo) {
        this.commit({ ...this.value, ...flags });
      }
      return;
    }
    this.commit({ ...this.value, drawings, ...this.undoFlags() });
    this.queueSave();
  }

  /** Sends the panes to drop; a failure is tried again after DRAWINGS_RETRY_MS. */
  private async sendDrops(): Promise<void> {
    if (!this.api.dropPanes || this.dropping || this.droppedPanes.size === 0) return;
    const panes = [...this.droppedPanes];
    this.dropping = true;
    try {
      await this.api.dropPanes(panes);
      const dropped = panes.filter((pane) => !this.droppedAgain.has(pane));
      for (const pane of dropped) this.droppedPanes.delete(pane);
      this.indicators.forget(dropped);
    } catch {
      this.cancelDropRetry ??= this.later(() => {
        this.cancelDropRetry = null;
        void this.sendDrops();
      }, DRAWINGS_RETRY_MS);
    } finally {
      this.dropping = false;
      this.droppedAgain.clear();
    }
    // Panes that came while this was on its way go now.
    if (this.droppedPanes.size > 0 && !this.cancelDropRetry) void this.sendDrops();
  }

  /** Every save asked for so far has been made (or has failed, to be tried again later). */
  async whenSaved(): Promise<void> {
    while (this.saving) await this.saving;
  }

  /**
   * Every symbol's drawings, for "Manage layout drawings" (D3c3): asked of the gateway once the
   * saves asked for so far are made, so what was just drawn is listed with its time.
   */
  async layout(signal?: AbortSignal): Promise<LayoutDrawings> {
    await this.whenSaved();
    return this.api.layout ? this.api.layout(signal) : { symbols: [] };
  }

  /**
   * "Manage layout drawings" removes a symbol's drawings, those named or every one (D3c3). The
   * chart's own go as an edit, one undo step (TradingView: only those of a symbol not on the
   * chart can't be undone). Another symbol's go at the gateway once the saves asked for are made,
   * its list waiting to be tried again (a save that failed) losing them too, so no save brings
   * them back.
   */
  async removeOn(symbol: string, ids: readonly string[] | null): Promise<void> {
    const key = drawingsKey(symbol);
    const going = ids ? new Set(ids) : null;
    const keep = (drawings: readonly Drawing[]) =>
      going ? drawings.filter((drawing) => !going.has(drawing.id)) : [];
    if (key === this.value.symbol && this.value.status === 'ready') {
      const drawings = keep(this.value.drawings);
      if (drawings.length !== this.value.drawings.length) this.apply(drawings, true);
      await this.whenSaved();
      return;
    }
    const failed = this.unsaved.get(key);
    if (failed) this.unsaved.set(key, keep(failed));
    await this.whenSaved();
    await this.api.removeOn?.(key, ids);
    for (const listener of [...this.removedListeners]) listener(key, ids);
    // The chart's symbol, not loaded yet: loaded again, without them.
    if (key === this.value.symbol) void this.load(key);
  }

  /** The drawings with those new since `before` given their places in the paint order. */
  private placed(before: readonly Drawing[], next: readonly Drawing[]): readonly Drawing[] {
    return placeNewDrawings(before, next, this.series());
  }

  private apply(drawings: readonly Drawing[], history: boolean): void {
    // A change to Texts with no text alone (moved, recolored, removed) is no undo step and
    // nothing to save, as they're never saved (D5a).
    const unsaved = sameDrawings(kept(drawings), kept(this.value.drawings));
    if (history && !unsaved) this.pushHistory(this.value.drawings);
    this.commit({ ...this.value, drawings, ...this.undoFlags() });
    if (!unsaved) this.settle();
  }

  /** The drawings as they are now are kept: saved, or before the symbol's have loaded, held. */
  private settle(): void {
    if (this.value.status === 'ready') {
      this.queueSave();
      return;
    }
    // Not loaded yet (or the load failed): kept until the stored drawings are in, then saved
    // with them; a failed load is tried again.
    this.early = this.value.drawings.slice();
    if (this.value.status === 'failed') void this.load();
  }

  private pushHistory(drawings: readonly Drawing[]): void {
    // While text is typed on the chart, the floating toolbar's changes are part of its one step,
    // which typing's end takes (D5a).
    if (this.session) {
      this.future = [];
      return;
    }
    this.pushStep({ drawings, places: null, indicators: null });
  }

  private pushStep(step: Step): void {
    this.past.push(step);
    if (this.past.length > UNDO_LIMIT) this.past.shift();
    this.future = [];
    this.letGoOfRemoved();
  }

  private undoFlags(): Pick<DrawingsState, 'canUndo' | 'canRedo'> {
    return { canUndo: this.past.length > 0, canRedo: this.future.length > 0 };
  }

  private queueSave(): void {
    const { symbol, drawings, status } = this.value;
    if (!symbol || status !== 'ready') return;
    this.pending.set(symbol, kept(drawings));
    // The newest list takes the place of one whose save failed.
    this.unsaved.delete(symbol);
    this.drainSoon();
    for (const listener of [...this.keptListeners]) listener(symbol, drawings, false);
  }

  private drainSoon(): void {
    this.saving ??= this.drain().finally(() => {
      this.saving = null;
      // A save asked for as the last one ended (a load answering at that moment) goes now.
      if (this.pending.size > 0) this.drainSoon();
    });
  }

  private async drain(): Promise<void> {
    for (let next = this.pending.entries().next(); !next.done; ) {
      const [symbol, drawings] = next.value;
      this.pending.delete(symbol);
      const abort = new AbortController();
      this.sending = { symbol, drawings, abort };
      this.gateway.sending(symbol, drawings);
      try {
        await this.api.save({ symbol, drawings: drawings.slice() }, abort.signal);
        this.gateway.has(symbol, drawings);
        this.saveErrors.delete(symbol);
      } catch (error) {
        // Kept to be tried again, unless a newer list for the symbol came meanwhile.
        if (!this.pending.has(symbol)) this.unsaved.set(symbol, drawings);
        if (abort.signal.aborted) {
          // Stopped as the page closes, nothing failed: the last save has this one and those
          // waiting behind it, which are tried again should the page come back.
          for (const [key, list] of this.pending) this.unsaved.set(key, list);
          this.pending.clear();
        } else this.saveErrors.set(symbol, message(error));
        this.retrySaves();
      } finally {
        this.sending = null;
      }
      const saveError = this.saveErrors.get(symbol) ?? null;
      if (symbol === this.value.symbol && saveError !== this.value.saveError) {
        this.commit({ ...this.value, saveError });
      }
      next = this.pending.entries().next();
    }
  }

  /** The failed saves go again after DRAWINGS_RETRY_MS. */
  private retrySaves(): void {
    if (this.cancelSaveRetry) return;
    this.cancelSaveRetry = this.later(() => {
      this.cancelSaveRetry = null;
      for (const [symbol, drawings] of this.unsaved) {
        if (!this.pending.has(symbol)) this.pending.set(symbol, drawings);
      }
      this.unsaved.clear();
      this.drainSoon();
    }, DRAWINGS_RETRY_MS);
  }

  /**
   * What the gateway may not have yet, for the last save as the page closes (§4.51): each
   * symbol's changes, edits made before its drawings came, and the panes to drop.
   */
  unsent(): LastRequest[] {
    const symbols = new Set([...this.pending.keys(), ...this.unsaved.keys()]);
    if (this.sending) symbols.add(this.sending.symbol);
    const changes = [...symbols].flatMap(
      (symbol) => this.gateway.change(symbol, this.unsavedOf(symbol) ?? []) ?? [],
    );
    const { symbol } = this.value;
    const early = kept(this.early ?? []);
    if (symbol && early.length > 0) changes.push({ symbol, drawings: early.slice(), removed: [] });
    const requests = changes.map(lastSaves.drawings);
    if (this.droppedPanes.size > 0) requests.push(lastSaves.droppedPanes([...this.droppedPanes]));
    return requests;
  }

  failing(): boolean {
    return this.saveErrors.size > 0 || (this.value.status === 'failed' && this.early !== null);
  }

  finish(): void {
    this.endTyping();
  }

  stop(): void {
    this.sending?.abort.abort();
  }

  /** The symbol's newest list the gateway may not have yet, if there's one. */
  private unsavedOf(symbol: string): readonly Drawing[] | undefined {
    if (this.pending.has(symbol)) return this.pending.get(symbol);
    if (this.sending?.symbol === symbol) return this.sending.drawings;
    return this.unsaved.get(symbol);
  }

  private commit(next: DrawingsState): void {
    this.value = next;
    for (const listener of [...this.listeners]) listener();
  }
}

/**
 * Drawings with what was typed on the chart taken back (D5a): a Text just placed left out, a
 * drawing typed in as it was before.
 */
function untyped(session: TypingSession, drawings: readonly Drawing[]): readonly Drawing[] {
  if (session.added) return drawings.filter((drawing) => drawing.id !== session.id);
  const was = session.before.find((drawing) => drawing.id === session.id);
  return was ? drawings.map((drawing) => (drawing.id === session.id ? was : drawing)) : drawings;
}

/**
 * The tools whose text is what they're for, typed in a box on the chart: a Text (D5a), a Note, a
 * Callout and a Comment (D5b), and a Signpost's label (D5c; TradingView saves no empty text box,
 * the Charting Library's v29.3.0; for its notes and Signpost it isn't documented, so they're as
 * the Text: provisional §11). A Table's empty cells are a table still, kept.
 */
const BOXED_TEXT: ReadonlySet<DrawingTool> = new Set<DrawingTool>([
  'text',
  'note',
  'callout',
  'comment',
  'signpost',
]);

/**
 * A Text, a Note, a Callout, a Comment or a Signpost with no text (nothing but spaces and line
 * breaks), which is never saved (D5a, D5b, D5c).
 */
const isBlankText = (drawing: Drawing) =>
  BOXED_TEXT.has(drawing.tool) && isBlank(drawing.style.text.value);

/** The drawings as saved: those of BOXED_TEXT with no text left out (D5a). */
function kept(drawings: readonly Drawing[]): readonly Drawing[] {
  return drawings.some(isBlankText)
    ? drawings.filter((drawing) => !isBlankText(drawing))
    : drawings;
}

/**
 * A drawing with the text typed: a Table's in the cell typed in (D5c), a Fib tool's on the level
 * typed in, on one line (D7a), any other's its own; the same drawing when that's its text already.
 */
function typedIn(drawing: Drawing, { cell, level }: TypedPart, value: string): Drawing {
  if (drawing.table) {
    return cell ? withTable(drawing, withCellText(drawing.table, cell, value)) : drawing;
  }
  if (TOOL_OPTIONS[drawing.tool].levelText) {
    const text = levelText(value);
    const { levels } = drawing.style;
    const was = levels[level ?? -1];
    if (!was || was.text === text) return drawing;
    const next = levels.map((item, i) => (i === level ? { ...item, text } : item));
    return { ...drawing, style: { ...drawing.style, levels: next } };
  }
  if (drawing.style.text.value === value) return drawing;
  return { ...drawing, style: { ...drawing.style, text: { ...drawing.style.text, value } } };
}

/** A Table with this grid: the same drawing when it's its grid already (D5c). */
function withTable(drawing: Drawing, table: Drawing['table']): Drawing {
  return table === drawing.table ? drawing : { ...drawing, table };
}

/** The same drawings, each the very same object, in the same order. */
function sameDrawings(a: readonly Drawing[], b: readonly Drawing[]): boolean {
  return a.length === b.length && a.every((drawing, i) => drawing === b[i]);
}

/** The ids of the indicators on the chart: a drawing on a pane belongs to one of them. */
const indicatorIds = (): ReadonlySet<string> =>
  new Set(indicatorStore.get().list.map((indicator) => indicator.id));

/** The drawings the app uses. */
export const drawingStore = new DrawingStore(
  drawingsApi,
  indicatorIds,
  later,
  toolStyles,
  chartSeries,
  (places) => indicatorStore.setPlaces(places),
  indicatorStore,
);
// Those removed before the page was last left, whose drawings on other symbols waited for undo.
drawingStore.dropPanes(indicatorStore.get().removed);

// An indicator that leaves the chart takes the drawings on its pane with it; one undo can bring
// back does so in its own step (removeIndicators). A new one, not one undo brings back, shows the
// indicators again while the Hide button hides them, as a new drawing shows the drawings (ours,
// by TradingView's rule for drawings; provisional §11, D3c3).
let indicatorsBefore = indicatorIds();
indicatorStore.subscribe(() => {
  const now = indicatorIds();
  const held = (id: string) => drawingStore.holds(id);
  const removed = [...indicatorsBefore].filter((id) => !now.has(id) && !held(id));
  const added = [...now].some((id) => !indicatorsBefore.has(id) && !held(id));
  indicatorsBefore = now;
  drawingStore.dropPanes(removed);
  if (added && indicatorsHidden(drawingStore.get().prefs)) drawingStore.setPrefs({ hideOn: false });
});

/** The drawings and the toolbar's state; re-renders when they change. */
export function useDrawings(): DrawingsState {
  return useSyncExternalStore(drawingStore.subscribe, drawingStore.get);
}
