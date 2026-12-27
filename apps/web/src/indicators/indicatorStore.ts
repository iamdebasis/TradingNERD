import {
  type ChartIndicator,
  type ChartScript,
  placeOf,
  scriptDefaultInputs,
} from '@tradingnerd/chart';
import {
  BARS,
  BARS_ID,
  BARS_PLACE,
  isPlace,
  isScriptId,
  MAX_SCRIPT_SOURCE,
  parseScriptOrigin,
  type StackSeries,
  veryBack,
  veryFront,
} from '@tradingnerd/core';
import {
  DEFAULT_DISPLAY,
  defaultSettings,
  type IndicatorKind,
  type IndicatorSettings,
  type InputValue,
  indicatorDefinition,
  isIndicatorKind,
  type StyleValue,
  sanitizeSettings,
} from '@tradingnerd/indicators';
import { useSyncExternalStore } from 'react';
import { readJson, removeKey, writeJson } from '../lib/storage';
import { compiled, definitionOf } from './definitions';

/**
 * Where the chart's indicators are kept in this browser, like Chart settings (§6.16), with the
 * candles' place among them (§4.47).
 */
export const INDICATORS_KEY = 'tn.chart.indicators';
/** The indicators starred in the Indicators dialog. */
export const FAVORITES_KEY = 'tn.indicators.favorites';
/**
 * The stored shape's version: a stored value of another shape is set aside, not misread.
 * 2: Pine scripts on the chart (docs/SPEC.md §6.17); a version 1 list reads as it is.
 */
export const INDICATORS_VERSION = 2;

/**
 * A pane's height kept between a twentieth and twenty times the price pane's: dragging can't go
 * further (the library's 30 px minimum), so anything outside is a damaged entry.
 */
const STRETCH_RANGE = { min: 0.05, max: 20 } as const;

export interface ChartIndicators {
  /** The chart's indicators in the order added: the legend's order, and their panes'. */
  list: readonly ChartIndicator[];
  /** The legend's indicator rows folded away by its arrow. */
  folded: boolean;
  /**
   * The candles' place in the paint order (docs/SPEC.md §4.47), one for every symbol, as an
   * indicator's is: they start in front, and Visual order or the Object tree moves them.
   */
  bars: number;
  /**
   * The ids of indicators removed whose drawings on other symbols the gateway still has: until
   * it has dropped them (once undo can't bring the indicator back: §4.52), no new one gets the
   * id, or it would come with them.
   */
  removed: readonly string[];
}

/** An indicator taken off the chart, and its place in the list, for undo to put it back. */
export interface TakenIndicator {
  indicator: ChartIndicator;
  index: number;
}

const EMPTY: ChartIndicators = { list: [], folded: false, bars: BARS_PLACE, removed: [] };

/** A script instance's code and where it came from; null if malformed. */
function sanitizeScript(value: unknown): ChartScript | null {
  if (typeof value !== 'object' || value === null) return null;
  const { source, scriptId, from } = value as Record<string, unknown>;
  if (typeof source !== 'string' || source.length > MAX_SCRIPT_SOURCE) return null;
  const origin = parseScriptOrigin(from);
  if (origin === undefined) return null;
  return { source, scriptId: isScriptId(scriptId) ? scriptId : null, from: origin };
}

/**
 * Settings kept as they are, as far as they look like settings: for a script that doesn't
 * compile now, so nothing is lost before its code is fixed.
 */
function looseSettings(value: unknown): IndicatorSettings {
  const raw = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  const inputs: Record<string, InputValue> = {};
  for (const [key, item] of Object.entries((raw.inputs as Record<string, unknown>) ?? {})) {
    if (typeof item === 'number' || typeof item === 'string' || typeof item === 'boolean') {
      inputs[key] = item;
    }
  }
  const styles: Record<string, StyleValue> = {};
  for (const [key, item] of Object.entries((raw.styles as Record<string, unknown>) ?? {})) {
    if (typeof item === 'object' && item !== null) styles[key] = item as StyleValue;
  }
  return { inputs, styles, display: { ...DEFAULT_DISPLAY } };
}

/** A script instance's settings, checked against its code as it compiles now. */
function scriptSettings(script: ChartScript, value: unknown): IndicatorSettings {
  if (!compiled(script.source).program) return looseSettings(value);
  const probe: ChartIndicator = {
    id: '',
    kind: 'script',
    script,
    settings: looseSettings(value),
    hidden: false,
  };
  return sanitizeSettings(definitionOf(probe), value);
}

function sanitizeIndicator(value: unknown, taken: Set<string>): ChartIndicator | null {
  if (typeof value !== 'object' || value === null) return null;
  const { id, kind, settings, hidden, paneStretch, script, z } = value as Record<string, unknown>;
  if (typeof id !== 'string' || id === '' || taken.has(id)) return null;
  let indicator: ChartIndicator;
  if (kind === 'script') {
    const code = sanitizeScript(script);
    if (!code) return null;
    indicator = {
      id,
      kind,
      script: code,
      settings: scriptSettings(code, settings),
      hidden: hidden === true,
    };
  } else if (isIndicatorKind(kind)) {
    indicator = {
      id,
      kind,
      settings: sanitizeSettings(indicatorDefinition(kind), settings),
      hidden: hidden === true,
    };
  } else {
    return null;
  }
  taken.add(id);
  if (isPlace(z)) indicator.z = z;
  if (typeof paneStretch === 'number' && Number.isFinite(paneStretch)) {
    indicator.paneStretch = Math.min(STRETCH_RANGE.max, Math.max(STRETCH_RANGE.min, paneStretch));
  }
  return indicator;
}

/**
 * Every indicator with a place of its own in the paint order (docs/SPEC.md §4.46), none at the
 * candles': those stored before it was kept get theirs by their rows, the first on top.
 */
function withPlaces(list: readonly ChartIndicator[], bars: number): ChartIndicator[] {
  const taken = new Set<number>([bars]);
  return list.map((indicator, index) => {
    let z = placeOf(indicator, index);
    if (taken.has(z)) z = veryBack(Math.min(...taken));
    taken.add(z);
    return indicator.z === z ? indicator : { ...indicator, z };
  });
}

/** The stored indicators, or none: unknown kinds, duplicates and damaged entries are left out. */
export function sanitizeIndicators(value: unknown): ChartIndicators {
  if (typeof value !== 'object' || value === null) return EMPTY;
  const raw = value as Record<string, unknown>;
  if ((raw.version !== 1 && raw.version !== INDICATORS_VERSION) || !Array.isArray(raw.list)) {
    return EMPTY;
  }
  const taken = new Set<string>();
  const list: ChartIndicator[] = [];
  for (const item of raw.list) {
    const indicator = sanitizeIndicator(item, taken);
    if (indicator) list.push(indicator);
  }
  const bars = isPlace(raw.bars) ? raw.bars : BARS_PLACE;
  const removed = (Array.isArray(raw.removed) ? raw.removed : []).filter(
    (id, i, ids): id is string =>
      typeof id === 'string' && id !== '' && !taken.has(id) && ids.indexOf(id) === i,
  );
  return { list: withPlaces(list, bars), folded: raw.folded === true, bars, removed };
}

/**
 * A new indicator's place: behind everything on the chart, every drawing and indicator before it
 * and the candles, wherever they were moved (every image of TradingView's charts measured:
 * §4.46), or, for an overlay script declared with `behind_chart = false`, in front of it all; its
 * later updates leave it where it is, as Pine applies that once (Pine docs, Z-index).
 */
function newPlace({ list, bars }: ChartIndicators, script?: ChartScript): number {
  const places = [bars, ...list.map(placeOf)];
  const program = script ? compiled(script.source).program : null;
  const declared = program?.describe(program.defaults());
  return declared?.overlay && !declared.behindChart
    ? veryFront(Math.max(0, ...places))
    : veryBack(Math.min(0, ...places));
}

/**
 * A new instance's id: its kind and the next number free ("rsi-2", "script-1"), none of those
 * removed whose drawings may still be about.
 */
export function nextId(
  kind: IndicatorKind | 'script',
  list: readonly ChartIndicator[],
  removed: readonly string[] = [],
): string {
  let n = 1;
  const ids = new Set([...list.map((indicator) => indicator.id), ...removed]);
  while (ids.has(`${kind}-${n}`)) n++;
  return `${kind}-${n}`;
}

/**
 * The chart's indicators, kept in this browser. The chart, the legend and the dialogs share one
 * copy; a settings edit applies at once, and the settings dialog's Cancel puts the old one back.
 */
export class IndicatorStore {
  private value: ChartIndicators;
  private readonly listeners = new Set<() => void>();

  constructor() {
    this.value = sanitizeIndicators(readJson(INDICATORS_KEY));
  }

  get = (): ChartIndicators => this.value;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Adds an indicator with TradingView's defaults, after the others; returns its id. */
  add(kind: IndicatorKind): string {
    const id = nextId(kind, this.value.list, this.value.removed);
    const indicator: ChartIndicator = {
      id,
      kind,
      settings: defaultSettings(indicatorDefinition(kind)),
      hidden: false,
      z: newPlace(this.value),
    };
    this.commit({ ...this.value, list: [...this.value.list, indicator] });
    return id;
  }

  /**
   * Puts a script on the chart (the Pine Editor's Add to chart, or My scripts), after the
   * others, with its defaults; returns its id.
   */
  addScript(script: ChartScript): string {
    const id = nextId('script', this.value.list, this.value.removed);
    const indicator: ChartIndicator = {
      id,
      kind: 'script',
      script,
      settings: scriptSettings(script, null),
      hidden: false,
      z: newPlace(this.value, script),
    };
    this.commit({ ...this.value, list: [...this.value.list, indicator] });
    return id;
  }

  /**
   * New code for a script on the chart (Update on chart): its inputs and changed looks stay
   * where the new code still has them.
   */
  updateScript(id: string, change: Partial<ChartScript>): void {
    this.update(id, (indicator) => {
      if (indicator.kind !== 'script' || !indicator.script) return indicator;
      const script = { ...indicator.script, ...change };
      const inputs: Record<string, InputValue> = { ...indicator.settings.inputs };
      const before = compiled(indicator.script.source).program;
      if (before && script.source !== indicator.script.source) {
        // Inputs left at the old code's defaults take the new code's, as a script reloads with
        // its defaults; the ones changed in its settings stay.
        for (const [key, value] of Object.entries(scriptDefaultInputs(before))) {
          if (inputs[key] === value) delete inputs[key];
        }
      }
      return {
        ...indicator,
        script,
        settings: scriptSettings(script, { ...indicator.settings, inputs }),
      };
    });
  }

  /**
   * Takes indicators off the chart, and gives them for undo to put back (docs/SPEC.md §4.52).
   * drawingStore.removeIndicators asks, which every Remove goes through: the drawings on their
   * panes go with them, in the same undo step.
   */
  take(ids: readonly string[]): TakenIndicator[] {
    const going = new Set(ids);
    const taken: TakenIndicator[] = [];
    this.value.list.forEach((indicator, index) => {
      if (going.has(indicator.id)) taken.push({ indicator, index });
    });
    if (taken.length === 0) return taken;
    this.commit({
      ...this.value,
      list: this.value.list.filter(({ id }) => !going.has(id)),
      removed: [...this.value.removed, ...taken.map(({ indicator }) => indicator.id)],
    });
    return taken;
  }

  /** Puts back indicators taken off, as they were: their places, settings and panes' heights. */
  putBack(taken: readonly TakenIndicator[]): void {
    const back = new Set(taken.map(({ indicator }) => indicator.id));
    const list = this.value.list.filter(({ id }) => !back.has(id));
    for (const { indicator, index } of [...taken].sort((a, b) => a.index - b.index)) {
      list.splice(index, 0, indicator);
    }
    // On the chart again, so not among those removed any more (sanitizeIndicators).
    this.commit({ ...this.value, list });
  }

  /** The gateway has dropped the drawings on these ones' panes: their ids can be given again. */
  forget(ids: readonly string[]): void {
    const gone = new Set(ids);
    const removed = this.value.removed.filter((id) => !gone.has(id));
    if (removed.length < this.value.removed.length) this.commit({ ...this.value, removed });
  }

  setHidden(id: string, hidden: boolean): void {
    this.update(id, (indicator) => ({ ...indicator, hidden }));
  }

  setSettings(id: string, settings: IndicatorSettings): void {
    this.update(id, (indicator) => ({
      ...indicator,
      settings:
        indicator.kind === 'script' && indicator.script
          ? scriptSettings(indicator.script, settings)
          : sanitizeSettings(definitionOf(indicator), settings),
    }));
  }

  /**
   * New places in the paint order, by id (the candles' core's BARS_ID): Visual order, a drag in
   * the Object tree, or an undo of one (docs/SPEC.md §4.47). Those of indicators gone are passed
   * over.
   */
  setPlaces(places: ReadonlyMap<string, number>): void {
    const bars = places.get(BARS_ID) ?? this.value.bars;
    let changed = bars !== this.value.bars;
    const list = this.value.list.map((indicator) => {
      const z = places.get(indicator.id);
      if (z === undefined || z === indicator.z) return indicator;
      changed = true;
      return { ...indicator, z };
    });
    if (changed) this.commit({ ...this.value, list, bars });
  }

  /** Each pane's height as a share of the price pane's, by indicator id, after a drag. */
  setPaneHeights(heights: Record<string, number>): void {
    let changed = false;
    const list = this.value.list.map((indicator) => {
      const share = heights[indicator.id];
      if (share === undefined || share === indicator.paneStretch) return indicator;
      changed = true;
      return { ...indicator, paneStretch: share };
    });
    if (changed) this.commit({ ...this.value, list });
  }

  setFolded(folded: boolean): void {
    if (folded !== this.value.folded) this.commit({ ...this.value, folded });
  }

  private update(id: string, change: (indicator: ChartIndicator) => ChartIndicator): void {
    let changed = false;
    const list = this.value.list.map((indicator) => {
      if (indicator.id !== id) return indicator;
      changed = true;
      return change(indicator);
    });
    if (changed) this.commit({ ...this.value, list });
  }

  private commit(next: ChartIndicators): void {
    this.value = sanitizeIndicators({ version: INDICATORS_VERSION, ...next });
    const { list, folded, bars, removed } = this.value;
    const plain = list.length === 0 && !folded && bars === BARS_PLACE && removed.length === 0;
    if (plain) removeKey(INDICATORS_KEY);
    else writeJson(INDICATORS_KEY, { version: INDICATORS_VERSION, ...this.value });
    for (const listener of [...this.listeners]) listener();
  }
}

/** The indicators the app uses. */
export const indicatorStore = new IndicatorStore();

/**
 * What the chart's drawings share its paint order with (docs/SPEC.md §4.46): the candles, and the
 * indicators where they're painted, the price pane or one of their own.
 */
export const chartSeries = (): readonly StackSeries[] => [
  { ...BARS, z: indicatorStore.get().bars },
  ...indicatorStore.get().list.map((indicator, index) => ({
    id: indicator.id,
    pane: definitionOf(indicator).placement === 'pane' ? indicator.id : null,
    z: placeOf(indicator, index),
  })),
];

/** The chart's indicators; re-renders when they change. */
export function useIndicators(): ChartIndicators {
  return useSyncExternalStore(indicatorStore.subscribe, indicatorStore.get);
}

/** The starred indicators, in the order starred. */
export function sanitizeFavorites(value: unknown): readonly IndicatorKind[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (kind, i): kind is IndicatorKind => isIndicatorKind(kind) && value.indexOf(kind) === i,
  );
}

/** TradingView's ☆ in the Indicators dialog: the favorites list and the toolbar's ⌄ menu. */
export class FavoriteIndicators {
  private value: readonly IndicatorKind[];
  private readonly listeners = new Set<() => void>();

  constructor() {
    this.value = sanitizeFavorites(readJson(FAVORITES_KEY));
  }

  get = (): readonly IndicatorKind[] => this.value;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  toggle(kind: IndicatorKind): void {
    this.value = this.value.includes(kind)
      ? this.value.filter((item) => item !== kind)
      : [...this.value, kind];
    if (this.value.length === 0) removeKey(FAVORITES_KEY);
    else writeJson(FAVORITES_KEY, this.value);
    for (const listener of [...this.listeners]) listener();
  }
}

export const favoriteIndicators = new FavoriteIndicators();

export function useFavoriteIndicators(): readonly IndicatorKind[] {
  return useSyncExternalStore(favoriteIndicators.subscribe, favoriteIndicators.get);
}
