import type { ChartIndicator } from '@tradingnerd/chart';
import { BARS, BARS_ID, BARS_PLACE, OLDER } from '@tradingnerd/core';
import { RSI_PINE } from '@tradingnerd/indicators';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  chartSeries,
  INDICATORS_KEY,
  INDICATORS_VERSION,
  IndicatorStore,
  indicatorStore,
  sanitizeIndicators,
} from './indicatorStore';

/** Every indicator taken off for good, as when nothing can bring them back. */
function clear(store: IndicatorStore): void {
  store.take(store.get().list.map(({ id }) => id));
  const { removed } = store.get();
  store.forget(removed);
}

const SCRIPT =
  '//@version=6\nindicator("Average")\nn = input.int(14, "Length")\nplot(ta.sma(close, n))\n';

describe('Scripts on the chart, in the indicator store', () => {
  it('adds a script with its code, its defaults and no looks of its own', () => {
    const store = new IndicatorStore();
    const id = store.addScript({ source: SCRIPT, scriptId: null, from: null });
    const [indicator] = store.get().list;
    expect(id).toBe('script-1');
    expect(indicator).toMatchObject({
      kind: 'script',
      script: { source: SCRIPT, scriptId: null, from: null },
      settings: { inputs: { in_0: 14 }, styles: {} },
    });
  });

  it('on Update on chart, inputs left at the old defaults take the new ones; changed ones stay', () => {
    const store = new IndicatorStore();
    const id = store.addScript({ source: RSI_PINE, scriptId: null, from: 'rsi' });
    const settings = store.get().list[0]?.settings;
    if (!settings) throw new Error('not added');
    // The smoothing's length changed in its settings; the RSI's own length left as it was.
    store.setSettings(id, { ...settings, inputs: { ...settings.inputs, in_3: 30 } });
    const edited = RSI_PINE.replace(
      'input.int(14, "RSI Length"',
      'input.int(21, "RSI Length"',
    ).replace('input.int(14, "Length"', 'input.int(20, "Length"');
    store.updateScript(id, { source: edited });
    const after = store.get().list[0];
    expect(after?.script?.source).toBe(edited);
    expect(after?.settings.inputs.in_0).toBe(21);
    expect(after?.settings.inputs.in_3).toBe(30);
  });

  it('keeps a script that doesn’t compile, settings and all, so fixing its code brings them back', () => {
    const broken = '//@version=6\nindicator("x")\nplot(nothing)\n';
    const read = sanitizeIndicators({
      version: INDICATORS_VERSION,
      list: [
        {
          id: 'script-1',
          kind: 'script',
          script: { source: broken, scriptId: null, from: null },
          settings: { inputs: { in_0: 5 }, styles: {} },
          hidden: false,
        },
      ],
    });
    expect(read.list[0]?.settings.inputs).toEqual({ in_0: 5 });
  });

  it('reads a version 1 list as it is, and drops a script entry without code', () => {
    const read = sanitizeIndicators({
      version: 1,
      list: [
        { id: 'rsi-1', kind: 'rsi', settings: {}, hidden: false },
        { id: 'script-1', kind: 'script', settings: {}, hidden: false },
      ],
    });
    expect(read.list.map((item) => item.id)).toEqual(['rsi-1']);
  });
});

describe('the indicators’ places in the paint order (docs/SPEC.md §4.46)', () => {
  const script = (declaration: string) => ({
    source: `//@version=6\n${declaration}\nplot(close)\n`,
    scriptId: null,
    from: null,
  });
  const places = (store: IndicatorStore) => store.get().list.map((indicator) => indicator.z ?? 0);

  it('puts each new indicator at the very back, under those before it', () => {
    const store = new IndicatorStore();
    const before = Date.now();
    store.add('volume');
    store.add('rsi');
    store.addScript(script('indicator("A", overlay = true)'));
    const [volume = 0, rsi = 0, added = 0] = places(store);
    // Under what was put at the back before it on any symbol: that has its own moment's place.
    expect(volume).toBeLessThanOrEqual(-before);
    expect(rsi).toBeLessThan(volume);
    expect(added).toBeLessThan(rsi);
  });

  it('puts an overlay script declared behind_chart = false in front of the candles, once', () => {
    const store = new IndicatorStore();
    const front = store.addScript(script('indicator("A", overlay = true, behind_chart = false)'));
    // Only an overlay's: one with a pane of its own has no candles there.
    store.addScript(script('indicator("B", behind_chart = false)'));
    const [a = 0, b = 0] = places(store);
    expect(a).toBeGreaterThan(0);
    expect(b).toBeLessThan(0);
    store.updateScript(front, script('indicator("A", overlay = true)'));
    expect(places(store)).toEqual([a, b]);
  });

  it('gives those stored before it was kept their rows’ places, the first on top, and keeps them', () => {
    const list = ['volume', 'rsi', 'volume'].map((kind, i) => ({
      id: `${kind}-${i}`,
      kind,
      settings: {},
      hidden: false,
    }));
    const read = sanitizeIndicators({ version: INDICATORS_VERSION, list });
    expect(read.list.map((item) => item.z)).toEqual([0, 1, 2].map(OLDER.indicator));
    expect(sanitizeIndicators({ version: INDICATORS_VERSION, list: read.list }).list).toEqual(
      read.list,
    );
    // A damaged place, or two alike: each still gets one of its own.
    const damaged = list.map((item, i) => ({ ...item, z: i === 0 ? 'front' : -5 }));
    const again = sanitizeIndicators({ version: INDICATORS_VERSION, list: damaged });
    const given = again.list.map((item) => item.z);
    expect(given[0]).toBe(OLDER.indicator(0));
    expect(given[1]).toBe(-5);
    expect(new Set(given).size).toBe(3);
    expect(given.every(Number.isFinite)).toBe(true);
  });

  it('gives the drawings the candles and each indicator with the pane it’s painted on', () => {
    clear(indicatorStore);
    indicatorStore.add('volume');
    indicatorStore.add('rsi');
    const [volume, rsi] = indicatorStore.get().list;
    expect(chartSeries()).toEqual([
      BARS,
      { id: 'volume-1', pane: null, z: volume?.z },
      { id: 'rsi-1', pane: 'rsi-1', z: rsi?.z },
    ]);
    clear(indicatorStore);
  });
});

describe('the candles’ place, and new places for them and the indicators (§4.47)', () => {
  let stored: Map<string, string>;

  beforeEach(() => {
    stored = new Map();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => stored.get(key) ?? null,
        setItem: (key: string, value: string) => stored.set(key, value),
        removeItem: (key: string) => stored.delete(key),
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('starts the candles in front, and keeps where they’re moved with nothing else on the chart', () => {
    const store = new IndicatorStore();
    expect(store.get().bars).toBe(BARS_PLACE);
    store.setPlaces(new Map([[BARS_ID, -5]]));
    expect(store.get()).toEqual({ list: [], folded: false, bars: -5, removed: [] });
    // Another page load reads it back; put back at 0, there's nothing left to keep.
    expect(new IndicatorStore().get().bars).toBe(-5);
    store.setPlaces(new Map([[BARS_ID, BARS_PLACE]]));
    expect(stored.has(INDICATORS_KEY)).toBe(false);
    expect(new IndicatorStore().get().bars).toBe(BARS_PLACE);
  });

  it('moves the indicators named and the candles at once, telling its listeners once', () => {
    const store = new IndicatorStore();
    const volume = store.add('volume');
    const rsi = store.add('rsi');
    const [first, second] = store.get().list;
    let told = 0;
    store.subscribe(() => {
      told += 1;
    });
    store.setPlaces(
      new Map([
        [rsi, 7],
        [BARS_ID, -1],
        ['gone-1', 3],
      ]),
    );
    expect(told).toBe(1);
    expect(store.get().bars).toBe(-1);
    expect(store.get().list[0]).toEqual(first);
    expect(store.get().list[1]).toEqual({ ...second, z: 7 });
    expect(new IndicatorStore().get()).toEqual(store.get());
    // The places they have already: nothing to tell.
    store.setPlaces(
      new Map([
        [volume, first?.z ?? 0],
        [rsi, 7],
        [BARS_ID, -1],
      ]),
    );
    store.setPlaces(new Map());
    expect(told).toBe(1);
    // An indicator alone.
    store.setPlaces(new Map([[rsi, 8]]));
    expect(told).toBe(2);
    expect(store.get().list[1]?.z).toBe(8);
  });

  it('puts a new indicator behind the candles wherever they are, or in front of them when it says so', () => {
    const store = new IndicatorStore();
    store.add('volume');
    // The candles sent to the very back, a moment ahead of this one.
    const back = -(Date.now() + 1e6);
    store.setPlaces(new Map([[BARS_ID, back]]));
    store.add('rsi');
    expect(store.get().list[1]?.z).toBeLessThan(back);
    const front = Date.now() + 1e6;
    store.setPlaces(new Map([[BARS_ID, front]]));
    const code = 'indicator("A", overlay = true, behind_chart = false)';
    store.addScript({ source: `//@version=6\n${code}\nplot(close)\n`, scriptId: null, from: null });
    expect(store.get().list[2]?.z).toBeGreaterThan(front);
  });

  it('reads a damaged place for the candles as 0, and gives no indicator theirs', () => {
    const indicator = (id: string, z?: number) => ({
      id,
      kind: 'volume',
      settings: {},
      hidden: false,
      ...(z === undefined ? {} : { z }),
    });
    const read = (bars: unknown, list: unknown[]) =>
      sanitizeIndicators({ version: INDICATORS_VERSION, list, bars });
    for (const bars of [undefined, null, 'front', Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(read(bars, []).bars).toBe(BARS_PLACE);
    }
    const moved = read(-40, [indicator('volume-1', -40), indicator('volume-2')]);
    expect(moved.bars).toBe(-40);
    expect(new Set([moved.bars, ...moved.list.map((item) => item.z)]).size).toBe(3);
  });

  it('gives the drawings the candles where they were moved', () => {
    indicatorStore.setPlaces(new Map([[BARS_ID, -9]]));
    expect(chartSeries()).toEqual([{ ...BARS, z: -9 }]);
    indicatorStore.setPlaces(new Map([[BARS_ID, BARS_PLACE]]));
    expect(chartSeries()).toEqual([BARS]);
  });
});

describe('taking indicators off the chart, and back (§4.52)', () => {
  let stored: Map<string, string>;

  beforeEach(() => {
    stored = new Map();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => stored.get(key) ?? null,
        setItem: (key: string, value: string) => stored.set(key, value),
        removeItem: (key: string) => stored.delete(key),
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const ids = (store: IndicatorStore) => store.get().list.map(({ id }) => id);

  it('takes several at once, telling its listeners once, and nothing when there’s none', () => {
    const store = new IndicatorStore();
    store.add('rsi');
    store.add('volume');
    let told = 0;
    store.subscribe(() => {
      told += 1;
    });
    const taken = store.take(['rsi-1', 'volume-1', 'gone-1']);
    expect(taken.map(({ indicator, index }) => [indicator.id, index])).toEqual([
      ['rsi-1', 0],
      ['volume-1', 1],
    ]);
    expect(store.get().list).toEqual([]);
    expect(told).toBe(1);
    expect(store.take(['rsi-1'])).toEqual([]);
    expect(told).toBe(1);
  });

  it('puts them back as they were, in their rows, with what was added since after them', () => {
    const store = new IndicatorStore();
    for (const kind of ['volume', 'rsi', 'rsi', 'volume'] as const) store.add(kind);
    const { settings } = store.get().list[2] as ChartIndicator;
    store.setSettings('rsi-2', { ...settings, inputs: { ...settings.inputs, length: 50 } });
    store.setPaneHeights({ 'rsi-1': 0.4 });
    store.setHidden('rsi-1', true);
    const before = store.get().list;
    expect(before[2]?.settings.inputs.length).toBe(50);
    const taken = store.take(['rsi-1', 'rsi-2']);
    expect(ids(store)).toEqual(['volume-1', 'volume-2']);
    store.putBack(taken);
    expect(store.get()).toMatchObject({ list: before, removed: [] });
    // With another added meanwhile, which keeps out of their places in the paint order.
    const again = store.take(['volume-1', 'volume-2']);
    store.add('rsi');
    store.putBack(again);
    expect(ids(store)).toEqual(['volume-1', 'rsi-1', 'rsi-2', 'volume-2', 'rsi-3']);
    expect(store.get().list.slice(0, 4)).toEqual(before);
    const back = Math.min(...before.map(({ z }) => z ?? 0));
    expect(store.get().list[4]?.z).toBeLessThan(back);
  });

  it('gives no new one the id of one removed until it’s forgotten, over a reload too', () => {
    const store = new IndicatorStore();
    store.add('rsi');
    store.take(['rsi-1']);
    expect(store.get().removed).toEqual(['rsi-1']);
    expect(store.add('rsi')).toBe('rsi-2');
    const reloaded = new IndicatorStore();
    expect(reloaded.get().removed).toEqual(['rsi-1']);
    expect(reloaded.add('rsi')).toBe('rsi-3');
    reloaded.forget(['rsi-1']);
    expect(reloaded.get().removed).toEqual([]);
    expect(reloaded.add('rsi')).toBe('rsi-1');
    // Nothing left on the chart, none removed: nothing is kept.
    const all = ids(reloaded);
    reloaded.take(all);
    expect(stored.has(INDICATORS_KEY)).toBe(true);
    reloaded.forget(all);
    expect(stored.has(INDICATORS_KEY)).toBe(false);
  });

  it('reads damaged ids of those removed as none, and never one on the chart', () => {
    const rsi = { id: 'rsi-1', kind: 'rsi', settings: {}, hidden: false };
    const read = (removed: unknown) =>
      sanitizeIndicators({ version: INDICATORS_VERSION, list: [rsi], removed }).removed;
    for (const damaged of [undefined, null, 'rsi-2', {}, [3, '', null]]) {
      expect(read(damaged)).toEqual([]);
    }
    expect(read(['rsi-1', 'rsi-2', 'rsi-2', 'volume-1'])).toEqual(['rsi-2', 'volume-1']);
  });
});
