import { BARS, OLDER } from '@tradingnerd/core';
import { RSI_PINE } from '@tradingnerd/indicators';
import { describe, expect, it } from 'vitest';
import {
  chartSeries,
  INDICATORS_VERSION,
  IndicatorStore,
  indicatorStore,
  sanitizeIndicators,
} from './indicatorStore';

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
    indicatorStore.removeAll();
    indicatorStore.add('volume');
    indicatorStore.add('rsi');
    const [volume, rsi] = indicatorStore.get().list;
    expect(chartSeries()).toEqual([
      BARS,
      { id: 'volume-1', pane: null, z: volume?.z },
      { id: 'rsi-1', pane: 'rsi-1', z: rsi?.z },
    ]);
    indicatorStore.removeAll();
  });
});

describe('Remove objects → Remove indicators (D3c)', () => {
  it('removes every indicator at once, telling its listeners once', () => {
    const store = new IndicatorStore();
    store.add('rsi');
    store.add('volume');
    let told = 0;
    store.subscribe(() => {
      told += 1;
    });
    store.removeAll();
    expect(store.get().list).toEqual([]);
    expect(told).toBe(1);
    // Nothing left: nothing to tell.
    store.removeAll();
    expect(told).toBe(1);
  });
});
