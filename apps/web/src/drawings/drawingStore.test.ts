import type { ChartIndicator } from '@tradingnerd/chart';
import {
  BARS,
  CYCLE_TOOLS,
  DEFAULT_EMOJI,
  DEFAULT_ICON,
  type Drawing,
  type DrawingPoint,
  type DrawingsRemoved,
  type DrawingTool,
  defaultDrawingStyle,
  ELLIOTT_TOOLS,
  FIB_TOOLS,
  FORECASTING_TOOLS,
  GANN_TOOLS,
  type GroupItem,
  type LayoutDrawings,
  layoutDrawingOf,
  MAX_DRAWINGS_PER_SYMBOL,
  newDrawing,
  newImageDrawing,
  newPatternDrawing,
  OLDER,
  PATTERN_TOOLS,
  type PatternBar,
  recolorDrawing,
  type StackItem,
  type StackSeries,
  type SymbolDrawings,
  stackOf,
  TOOL_POINTS,
  VOLUME_TOOLS,
} from '@tradingnerd/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chartSettings } from '../chart/chartSettings';
import { IndicatorStore, indicatorStore } from '../indicators/indicatorStore';
import {
  DEFAULT_TOOLBAR,
  DRAWING_TOOLBAR_KEY,
  DRAWINGS_CLIPBOARD_KEY,
  DRAWINGS_RETRY_MS,
  DrawingStore,
  drawingStore,
  drawingsHidden,
  indicatorsHidden,
  RECENT_LIMIT,
  sanitizeToolbar,
  UNDO_LIMIT,
  usedFirst,
} from './drawingStore';
import { ToolStyles } from './toolStyles';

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

const line = (id: string, pane: string | null = null): Drawing =>
  newDrawing(
    id,
    'trend-line',
    [
      { time: 1_700_000_000, price: 1 },
      { time: 1_700_003_600, price: 2 },
    ],
    pane,
  );

/** Drawings but for their places in the paint order, which the store gives them. */
const unplaced = (drawings: readonly Drawing[]) =>
  drawings.map((d) => ({ ...d, z: OLDER.drawing(0, d.pane) }));

/** A gateway in memory: what it holds per symbol, each save, and loads that answer when told. */
class FakeGateway {
  held = new Map<string, Drawing[]>();
  saves: SymbolDrawings[] = [];
  failLoads = false;
  failSaves = false;
  /** Loads wait for `answer()` when set. */
  hold = false;
  private waiting: (() => void)[] = [];
  /** Saves wait for `finishSave()` when set. */
  holdSaves = false;
  private saving: (() => void)[] = [];

  load = async (symbol: string, signal?: AbortSignal): Promise<SymbolDrawings> => {
    if (this.hold) await new Promise<void>((resolve) => this.waiting.push(resolve));
    if (signal?.aborted) throw new Error('aborted');
    if (this.failLoads) throw new Error('The local gateway is not reachable');
    return { symbol, drawings: this.held.get(symbol) ?? [] };
  };

  save = async (value: SymbolDrawings, signal?: AbortSignal): Promise<SymbolDrawings> => {
    const { failSaves } = this;
    if (this.holdSaves) {
      await new Promise<void>((resolve, reject) => {
        this.saving.push(resolve);
        signal?.addEventListener('abort', () => reject(signal.reason));
      });
    }
    if (failSaves) throw new Error('The local gateway is not reachable');
    this.saves.push({ symbol: value.symbol, drawings: value.drawings.slice() });
    this.held.set(value.symbol, value.drawings.slice());
    return value;
  };

  /** Panes dropped from every symbol (D3c), each call's; fails when told. */
  dropped: string[][] = [];
  failDrops = false;
  /** While set, a drop waits for it before it's answered. */
  dropGate: Promise<void> | null = null;
  dropPanes = async (panes: readonly string[]): Promise<void> => {
    if (this.dropGate) await this.dropGate;
    if (this.failDrops) throw new Error('The local gateway is not reachable');
    this.dropped.push([...panes]);
  };

  /** Every symbol's drawings, as "Manage layout drawings" asks for them (D3c3). */
  layout = async (): Promise<LayoutDrawings> => ({
    symbols: [...this.held]
      .filter(([, drawings]) => drawings.length > 0)
      .map(([symbol, drawings]) => ({ symbol, drawings: drawings.map(layoutDrawingOf) })),
  });

  /** Removals asked of the gateway by "Manage layout drawings" (D3c3), each call's. */
  removals: [string, string[] | null][] = [];
  removeOn = async (symbol: string, ids: readonly string[] | null): Promise<DrawingsRemoved> => {
    this.removals.push([symbol, ids ? [...ids] : null]);
    const held = this.held.get(symbol) ?? [];
    const kept = ids ? held.filter((drawing) => !ids.includes(drawing.id)) : [];
    this.held.set(symbol, kept);
    return { symbol, removed: held.length - kept.length };
  };

  answer(): void {
    for (const resolve of this.waiting.splice(0)) resolve();
  }

  finishSave(): void {
    this.saving.shift()?.();
  }
}

/** The store's retries, run when a test says rather than after their delay. */
class FakeLater {
  private tasks: { run: () => void; ms: number }[] = [];

  later = (run: () => void, ms: number): (() => void) => {
    const task = { run, ms };
    this.tasks.push(task);
    return () => {
      this.tasks = this.tasks.filter((item) => item !== task);
    };
  };

  /** The delays of the retries waiting, in the order asked. */
  get waiting(): number[] {
    return this.tasks.map((task) => task.ms);
  }

  /** Runs the retries waiting now. */
  run(): void {
    for (const task of this.tasks.splice(0)) task.run();
  }
}

/** A store on a fake gateway whose retries wait for the test. */
const storeOf = (
  gateway: FakeGateway,
  panes: () => ReadonlySet<string> = () => new Set(),
  later = new FakeLater(),
) => new DrawingStore(gateway, panes, later.later);

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

async function ready(store: DrawingStore, symbol = 'BINANCE:XRPUSDT'): Promise<void> {
  store.setSymbol(symbol);
  await settle();
  expect(store.get().status).toBe('ready');
}

/** Every indicator of the app's own store taken off for good. */
function clearIndicators(): void {
  indicatorStore.take(indicatorStore.get().list.map(({ id }) => id));
  const { removed } = indicatorStore.get();
  indicatorStore.forget(removed);
}

describe('the drawings of the chart’s symbol', () => {
  it('load when the symbol changes, under its key', async () => {
    const gateway = new FakeGateway();
    gateway.held.set('BINANCE:XRPUSDT', [line('a')]);
    const store = storeOf(gateway);
    await ready(store, 'binance:xrpusdt');
    expect(store.get().symbol).toBe('BINANCE:XRPUSDT');
    expect(store.get().drawings.map((d) => d.id)).toEqual(['a']);
  });

  it('leave out a drawing on the pane of an indicator no longer on the chart, and save without it', async () => {
    const gateway = new FakeGateway();
    gateway.held.set('BINANCE:XRPUSDT', [line('a'), line('b', 'rsi-1'), line('c', 'macd-1')]);
    const store = storeOf(gateway, () => new Set(['rsi-1']));
    await ready(store);
    await store.whenSaved();
    expect(store.get().drawings.map((d) => d.id)).toEqual(['a', 'b']);
    expect(gateway.held.get('BINANCE:XRPUSDT')?.map((d) => d.id)).toEqual(['a', 'b']);
  });

  it('save each edit, and undo and redo it', async () => {
    const gateway = new FakeGateway();
    const store = storeOf(gateway);
    await ready(store);
    store.edit([line('a')]);
    store.edit([line('a'), line('b')]);
    expect(store.get()).toMatchObject({ canUndo: true, canRedo: false });
    store.undo();
    expect(store.get().drawings.map((d) => d.id)).toEqual(['a']);
    expect(store.get()).toMatchObject({ canUndo: true, canRedo: true });
    store.redo();
    expect(store.get().drawings.map((d) => d.id)).toEqual(['a', 'b']);
    await store.whenSaved();
    expect(gateway.held.get('BINANCE:XRPUSDT')?.map((d) => d.id)).toEqual(['a', 'b']);
  });

  it('forget what was undone once a new edit comes', async () => {
    const store = storeOf(new FakeGateway());
    await ready(store);
    store.edit([line('a')]);
    store.undo();
    store.edit([line('b')]);
    expect(store.get().canRedo).toBe(false);
  });

  it(`keep at most ${UNDO_LIMIT} undo steps`, async () => {
    const store = storeOf(new FakeGateway());
    await ready(store);
    for (let i = 0; i < UNDO_LIMIT + 5; i++) store.edit([line(`d${i}`)]);
    let undone = 0;
    while (store.get().canUndo) {
      store.undo();
      undone++;
    }
    expect(undone).toBe(UNDO_LIMIT);
  });

  it('save one at a time, the latest list of each symbol, the last symbol’s too', async () => {
    const gateway = new FakeGateway();
    const store = storeOf(gateway);
    await ready(store);
    gateway.holdSaves = true;
    store.edit([line('a')]);
    store.edit([line('a'), line('b')]);
    store.edit([line('a'), line('b'), line('c')]);
    await settle();
    // The first save is under way; the two after it wait, and only the latest is sent.
    gateway.holdSaves = false;
    gateway.finishSave();
    await store.whenSaved();
    expect(gateway.saves.map((save) => save.drawings.length)).toEqual([1, 3]);
  });

  it('keep a save of the symbol left behind when the chart moves on', async () => {
    const gateway = new FakeGateway();
    const store = storeOf(gateway);
    await ready(store, 'BINANCE:XRPUSDT');
    gateway.holdSaves = true;
    store.edit([line('a')]);
    store.edit([line('a'), line('b')]);
    store.setSymbol('BINANCE:BTCUSDT');
    gateway.holdSaves = false;
    gateway.finishSave();
    await store.whenSaved();
    expect(gateway.held.get('BINANCE:XRPUSDT')?.map((d) => d.id)).toEqual(['a', 'b']);
    expect(store.get().drawings).toEqual([]);
    expect(store.get().canUndo).toBe(false);
  });

  it('send a save asked for just as the one before it ends', async () => {
    const gateway = new FakeGateway();
    gateway.held.set('BINANCE:BTCUSDT', [line('kept'), line('orphan', 'gone-1')]);
    const store = storeOf(gateway);
    await ready(store, 'BINANCE:XRPUSDT');
    gateway.holdSaves = true;
    store.edit([line('a')]);
    gateway.hold = true;
    store.setSymbol('BINANCE:BTCUSDT');
    await settle();
    // The save ends and the load answers at the same moment; the load leaves out the drawing on
    // a pane that's gone, and saves what's left.
    gateway.holdSaves = false;
    gateway.finishSave();
    gateway.answer();
    await settle();
    await store.whenSaved();
    expect(gateway.held.get('BINANCE:BTCUSDT')?.map((d) => d.id)).toEqual(['kept']);
  });

  it('save nothing while the symbol’s drawings couldn’t load, and keep edits for when they do', async () => {
    const gateway = new FakeGateway();
    gateway.held.set('BINANCE:XRPUSDT', [line('a')]);
    gateway.failLoads = true;
    const store = storeOf(gateway);
    store.setSymbol('BINANCE:XRPUSDT');
    await settle();
    expect(store.get().status).toBe('failed');
    gateway.failLoads = false;
    // An edit tries the load again; the stored drawing comes first, the new one on top.
    store.edit([line('b')]);
    await settle();
    await store.whenSaved();
    expect(store.get().drawings.map((d) => d.id)).toEqual(['a', 'b']);
    expect(gateway.held.get('BINANCE:XRPUSDT')?.map((d) => d.id)).toEqual(['a', 'b']);
    // Undo can't take the stored drawings away with the steps taken before they came.
    expect(store.get().canUndo).toBe(false);
  });

  it('never write over a symbol’s stored drawings it couldn’t load, whatever changes meanwhile', async () => {
    const gateway = new FakeGateway();
    gateway.held.set('BINANCE:XRPUSDT', [line('stored')]);
    gateway.failLoads = true;
    const store = storeOf(gateway, () => new Set(['rsi-1']));
    store.setSymbol('BINANCE:XRPUSDT');
    await settle();
    store.edit([line('a'), line('b', 'rsi-1')]);
    await settle();
    // Its indicator leaves while the stored drawings are still out of reach.
    store.dropPanes(['rsi-1']);
    await store.whenSaved();
    expect(gateway.saves).toEqual([]);
    expect(gateway.held.get('BINANCE:XRPUSDT')?.map((d) => d.id)).toEqual(['stored']);
  });

  it('keep edits made before the drawings came on top of them', async () => {
    const gateway = new FakeGateway();
    gateway.held.set('BINANCE:XRPUSDT', [line('a')]);
    gateway.hold = true;
    const store = storeOf(gateway);
    store.setSymbol('BINANCE:XRPUSDT');
    store.edit([line('b')]);
    expect(gateway.saves).toEqual([]);
    gateway.answer();
    await settle();
    await store.whenSaved();
    expect(store.get().drawings.map((d) => d.id)).toEqual(['a', 'b']);
    expect(gateway.saves).toHaveLength(1);
  });

  it('show a settings dialog’s changes at once and keep them as one step on Ok, or put them back on Cancel', async () => {
    const gateway = new FakeGateway();
    const store = storeOf(gateway);
    await ready(store);
    store.edit([line('a')]);
    await store.whenSaved();
    const saves = gateway.saves.length;
    const before = store.get().drawings;
    const red = { ...line('a'), style: { ...line('a').style, color: '#F23645' } };
    store.preview(red);
    expect(store.get().drawings[0]?.style.color).toBe('#F23645');
    store.finishPreview(before, false);
    expect(store.get().drawings).toBe(before);
    await store.whenSaved();
    expect(gateway.saves).toHaveLength(saves);
    store.preview(red);
    store.finishPreview(before, true);
    await store.whenSaved();
    expect(gateway.held.get('BINANCE:XRPUSDT')?.[0]?.style.color).toBe('#F23645');
    store.undo();
    expect(store.get().drawings).toBe(before);
  });

  it('drop the drawings on a removed indicator’s pane, from the undo steps too', async () => {
    const gateway = new FakeGateway();
    const store = storeOf(gateway, () => new Set(['rsi-1']));
    await ready(store);
    store.edit([line('a'), line('b', 'rsi-1')]);
    store.edit([line('a'), line('b', 'rsi-1'), line('c', 'rsi-1')]);
    store.dropPanes(['rsi-1']);
    expect(store.get().drawings.map((d) => d.id)).toEqual(['a']);
    store.undo();
    expect(store.get().drawings.map((d) => d.id)).toEqual(['a']);
    await store.whenSaved();
    expect(gateway.held.get('BINANCE:XRPUSDT')?.map((d) => d.id)).toEqual(['a']);
  });
});

describe('several drawings at once (D3a)', () => {
  const ids = (store: DrawingStore) => store.get().drawings.map((d) => d.id);
  const FOUR_HOURS = { unit: 'minute', count: 240 } as const;

  it('changes several in one undo step', async () => {
    const store = storeOf(new FakeGateway());
    await ready(store);
    store.edit([line('a'), line('b'), line('c')]);
    store.updateMany(['a', 'c'], (d) => ({ ...d, locked: true }));
    expect(store.get().drawings.map((d) => d.locked)).toEqual([true, false, true]);
    store.undo();
    expect(store.get().drawings.map((d) => d.locked)).toEqual([false, false, false]);
  });

  it('shows several as a dialog has them, and keeps them as one step on Ok', async () => {
    const store = storeOf(new FakeGateway());
    await ready(store);
    store.edit([line('a'), line('b')]);
    const before = store.get().drawings;
    store.previewMany(before.map((d) => ({ ...d, hidden: true })));
    expect(store.get().drawings.map((d) => d.hidden)).toEqual([true, true]);
    store.finishPreview(before, true);
    store.undo();
    expect(store.get().drawings.map((d) => d.hidden)).toEqual([false, false]);
  });

  it('moves drawings in the visual order as one step, and makes none for a move that changes nothing', async () => {
    const store = storeOf(new FakeGateway());
    await ready(store);
    store.edit([line('a'), line('b'), line('c')]);
    store.reorder(['b'], 'send-to-back');
    expect(ids(store)).toEqual(['b', 'a', 'c']);
    store.undo();
    expect(ids(store)).toEqual(['a', 'b', 'c']);
    store.redo();
    // Behind the candles, as every drawing starts: the front is over them.
    expect(store.get().drawings.every((d) => d.z < 0)).toBe(true);
    store.reorder(['c'], 'bring-to-front');
    expect(store.get().drawings.map((d) => d.z > 0)).toEqual([false, false, true]);
    const steps = store.get();
    store.reorder(['c'], 'bring-to-front');
    expect(store.get()).toBe(steps);
  });

  it('sets the intervals drawings show on from the chart’s, as one step', async () => {
    const store = storeOf(new FakeGateway());
    await ready(store);
    store.edit([line('a'), line('b')]);
    store.setIntervals(['a', 'b'], 'current-only', FOUR_HOURS);
    expect(store.get().drawings.map((d) => d.visibility.hours)).toEqual([
      { on: true, from: 4, to: 4 },
      { on: true, from: 4, to: 4 },
    ]);
    expect(store.get().drawings[0]?.visibility.minutes.on).toBe(false);
    const after = store.get();
    store.setIntervals(['a', 'b'], 'current-only', FOUR_HOURS);
    expect(store.get()).toBe(after);
    store.undo();
    expect(store.get().drawings[0]?.visibility.minutes.on).toBe(true);
  });

  it('removes those not locked, and none while Lock all is on', async () => {
    const store = storeOf(new FakeGateway());
    await ready(store);
    store.edit([line('a'), { ...line('b'), locked: true }, line('c')]);
    store.removeUnlocked(['a', 'b']);
    expect(ids(store)).toEqual(['b', 'c']);
    store.setPrefs({ lockAll: true });
    store.removeUnlocked(['c']);
    expect(ids(store)).toEqual(['b', 'c']);
  });

  it('clones drawings where they are, over every other, unlocked, with ids of their own', async () => {
    const store = storeOf(new FakeGateway());
    await ready(store);
    store.edit([line('a'), { ...line('b'), locked: true }, line('c')]);
    const copies = store.clone(['b', 'a']);
    expect(copies).toHaveLength(2);
    expect(ids(store)).toEqual(['a', 'b', 'c', ...copies]);
    const [copyA, copyB] = store.get().drawings.slice(3);
    expect(copyA).toEqual({ ...line('a'), id: copies[0], z: copyA?.z });
    expect(copyB).toEqual({ ...line('b'), id: copies[1], locked: false, z: copyB?.z });
    // Each at a place of its own, rising, all behind the candles.
    const places = store.get().drawings.map((d) => d.z);
    expect(places).toEqual([...new Set(places)].sort((a, b) => a - b));
    expect(Math.max(...places)).toBeLessThan(0);
    store.undo();
    expect(ids(store)).toEqual(['a', 'b', 'c']);
  });

  it('copies drawings in this browser and pastes them on another symbol, at their times and prices', async () => {
    const gateway = new FakeGateway();
    const store = storeOf(gateway);
    await ready(store);
    store.edit([line('a'), line('b')]);
    expect(store.copy(['b'])).toHaveLength(1);
    expect(stored.has(DRAWINGS_CLIPBOARD_KEY)).toBe(true);
    await ready(store, 'BINANCE:ETHUSDT');
    const pasted = store.paste();
    expect(pasted).toHaveLength(1);
    expect(unplaced(store.get().drawings)).toEqual([{ ...line('b'), id: pasted[0] }]);
    await store.whenSaved();
    expect(gateway.held.get('BINANCE:ETHUSDT')?.map((d) => d.id)).toEqual(pasted);
    // And again: each paste its own drawings.
    const again = store.paste();
    expect(again[0]).not.toBe(pasted[0]);
    expect(store.get().drawings).toHaveLength(2);
  });

  it('pastes a drawing from an indicator’s pane only while that indicator is on the chart', async () => {
    const store = storeOf(new FakeGateway(), () => new Set(['rsi-1']));
    await ready(store);
    store.edit([line('a'), line('r', 'rsi-1')]);
    store.copy(['a', 'r']);
    store.edit([line('m', 'macd-1')]);
    store.copy(['m']);
    expect(store.paste()).toEqual([]);
    store.copy(['m']);
    stored.set(
      DRAWINGS_CLIPBOARD_KEY,
      JSON.stringify({
        version: 1,
        drawings: [line('a'), line('r', 'rsi-1'), line('m', 'macd-1')],
      }),
    );
    const pasted = store.paste();
    expect(
      store
        .get()
        .drawings.filter((d) => pasted.includes(d.id))
        .map((d) => d.pane)
        .toSorted(),
    ).toEqual([null, 'rsi-1'].toSorted());
  });

  it('pastes from this page when this browser can’t keep the copy, and nothing when none was made', async () => {
    const store = storeOf(new FakeGateway());
    await ready(store);
    store.edit([line('a')]);
    expect(store.paste()).toEqual([]);
    stored.set(DRAWINGS_CLIPBOARD_KEY, 'not json');
    expect(store.paste()).toEqual([]);
    vi.stubGlobal('window', {
      localStorage: {
        getItem: () => null,
        setItem: () => {
          throw new Error('storage is off');
        },
        removeItem: () => {},
      },
    });
    expect(store.copy(['a'])).toHaveLength(1);
    expect(store.paste()).toHaveLength(1);
  });

  it('keeps a clone or a paste within a symbol’s limit', async () => {
    const store = storeOf(new FakeGateway());
    await ready(store);
    const many = Array.from({ length: MAX_DRAWINGS_PER_SYMBOL - 1 }, (_, i) => line(`d${i}`));
    store.edit(many);
    expect(store.clone(['d0', 'd1'])).toHaveLength(1);
    expect(store.clone(['d0'])).toEqual([]);
    expect(store.get().drawings).toHaveLength(MAX_DRAWINGS_PER_SYMBOL);
  });

  it('pastes what Copy kept before the computer’s clipboard, until that clipboard changes', async () => {
    const store = storeOf(new FakeGateway());
    await ready(store);
    store.edit([line('a')]);
    expect(store.copiedFirst()).toBe(false);
    // Nothing copied: as it was.
    expect(store.copy(['gone'])).toEqual([]);
    expect(store.copiedFirst()).toBe(false);
    expect(unplaced(store.copy(['a']))).toEqual([line('a')]);
    expect(store.copiedFirst()).toBe(true);
    store.clipboardChanged();
    expect(store.copiedFirst()).toBe(false);
    // What Copy kept is still pasted when nothing else is (D5d2).
    expect(store.paste()).toHaveLength(1);
  });

  it('pastes the drawings given (the computer’s clipboard’s) as Copy’s: new ids, unlocked, on panes here', async () => {
    const store = storeOf(new FakeGateway(), () => new Set(['rsi-1']));
    await ready(store);
    const given = [{ ...line('a'), locked: true }, line('r', 'rsi-1'), line('m', 'macd-1')];
    const pasted = store.paste(given);
    expect(pasted).toHaveLength(2);
    const byId = new Map(unplaced(store.get().drawings).map((d) => [d.id, d]));
    expect(pasted.map((id) => byId.get(id))).toEqual([
      { ...line('a'), id: pasted[0] },
      { ...line('r', 'rsi-1'), id: pasted[1] },
    ]);
    expect(byId.size).toBe(2);
    // What Copy kept is left as it was.
    expect(store.copied()).toEqual([]);
  });
});

describe('a drawing made whole (D5d2)', () => {
  const image = (id: string): Drawing =>
    newImageDrawing(
      id,
      { time: 1_700_000_000, price: 1 },
      { file: `${'a'.repeat(64)}.png`, fileWidth: 4, fileHeight: 3, width: 4, height: 3 },
    );

  it('goes over the others, saved, as one undo step', async () => {
    const gateway = new FakeGateway();
    const store = storeOf(gateway);
    await ready(store);
    store.edit([line('a'), line('u')]);
    expect(store.addDrawing(image('i'))).toBe('i');
    expect(store.get().drawings.map((d) => d.id)).toEqual(['a', 'u', 'i']);
    await store.whenSaved();
    expect(gateway.held.get('BINANCE:XRPUSDT')?.map((d) => d.id)).toEqual(['a', 'u', 'i']);
    store.undo();
    expect(store.get().drawings.map((d) => d.id)).toEqual(['a', 'u']);
  });

  it('joins the group of what’s picked, and brings back the drawings the Hide button hides', async () => {
    const store = storeOf(new FakeGateway());
    await ready(store);
    store.edit([line('a'), line('b')]);
    store.group([{ kind: 'drawing', id: 'a' }]);
    store.setSelection(['a']);
    store.setPrefs({ hideMode: 'drawings', hideOn: true });
    store.addDrawing(image('i'));
    expect(store.get().drawings.find((d) => d.id === 'i')?.groups).toEqual([
      { id: expect.stringMatching(/^g/), name: 'Group 1' },
    ]);
    expect(drawingsHidden(store.get().prefs)).toBe(false);
  });

  it('is left out with no symbol, or with no room on it', async () => {
    const none = storeOf(new FakeGateway());
    expect(none.addDrawing(image('i'))).toBeNull();
    const store = storeOf(new FakeGateway());
    await ready(store);
    store.edit(Array.from({ length: MAX_DRAWINGS_PER_SYMBOL }, (_, i) => line(`d${i}`)));
    expect(store.addDrawing(image('i'))).toBeNull();
    expect(store.get().drawings).toHaveLength(MAX_DRAWINGS_PER_SYMBOL);
  });

  it('opens the Image dialog for the Image tool, holding no tool, and closes it', async () => {
    const store = storeOf(new FakeGateway());
    await ready(store);
    store.setTool('trend-line');
    store.setTool('image');
    expect(store.get()).toMatchObject({ tool: null, imageDialog: true });
    // The Annotation group's button now chooses it again (D5a).
    expect(store.get().prefs.annotationTool).toBe('image');
    store.closeImageDialog();
    expect(store.get().imageDialog).toBe(false);
  });
});

describe('when the gateway can’t be reached', () => {
  it('tries a failed save again every 3 s, saying why meanwhile, until it’s made', async () => {
    const gateway = new FakeGateway();
    const later = new FakeLater();
    const store = storeOf(gateway, undefined, later);
    await ready(store);
    gateway.failSaves = true;
    store.edit([line('a')]);
    await store.whenSaved();
    expect(store.get().saveError).toBe('The local gateway is not reachable');
    expect(later.waiting).toEqual([DRAWINGS_RETRY_MS]);
    later.run();
    await store.whenSaved();
    // Still out of reach: tried again later.
    expect(gateway.held.has('BINANCE:XRPUSDT')).toBe(false);
    expect(later.waiting).toEqual([DRAWINGS_RETRY_MS]);
    gateway.failSaves = false;
    later.run();
    await store.whenSaved();
    expect(gateway.held.get('BINANCE:XRPUSDT')?.map((d) => d.id)).toEqual(['a']);
    expect(store.get().saveError).toBeNull();
    expect(later.waiting).toEqual([]);
  });

  it('tries a failed load again every 3 s, saying why, and saves nothing until the drawings are in', async () => {
    const gateway = new FakeGateway();
    gateway.held.set('BINANCE:XRPUSDT', [line('a')]);
    gateway.failLoads = true;
    const later = new FakeLater();
    const store = storeOf(gateway, undefined, later);
    store.setSymbol('BINANCE:XRPUSDT');
    await settle();
    expect(store.get()).toMatchObject({
      status: 'failed',
      loadError: 'The local gateway is not reachable',
    });
    expect(later.waiting).toEqual([DRAWINGS_RETRY_MS]);
    later.run();
    await settle();
    expect(store.get().status).toBe('failed');
    gateway.failLoads = false;
    later.run();
    await settle();
    expect(store.get()).toMatchObject({ status: 'ready', loadError: null, saveError: null });
    expect(store.get().drawings.map((d) => d.id)).toEqual(['a']);
    expect(gateway.saves).toEqual([]);
    expect(later.waiting).toEqual([]);
  });

  it('shows a symbol’s newest drawings, not the gateway’s older ones, when the chart comes back to it before they could be saved', async () => {
    const gateway = new FakeGateway();
    gateway.held.set('BINANCE:XRPUSDT', [line('a')]);
    const later = new FakeLater();
    const store = storeOf(gateway, undefined, later);
    await ready(store, 'BINANCE:XRPUSDT');
    gateway.failSaves = true;
    store.edit([line('a'), line('b')]);
    await store.whenSaved();
    store.setSymbol('BINANCE:BTCUSDT');
    await settle();
    expect(store.get().saveError).toBeNull();
    store.setSymbol('BINANCE:XRPUSDT');
    await settle();
    expect(store.get().drawings.map((d) => d.id)).toEqual(['a', 'b']);
    expect(store.get().saveError).toBe('The local gateway is not reachable');
    gateway.failSaves = false;
    later.run();
    await store.whenSaved();
    expect(gateway.held.get('BINANCE:XRPUSDT')?.map((d) => d.id)).toEqual(['a', 'b']);
    expect(store.get().saveError).toBeNull();
  });

  it('shows the drawings on their way to the gateway when the chart comes back to their symbol meanwhile', async () => {
    const gateway = new FakeGateway();
    gateway.held.set('BINANCE:XRPUSDT', [line('a')]);
    const store = storeOf(gateway);
    await ready(store, 'BINANCE:XRPUSDT');
    gateway.holdSaves = true;
    store.edit([line('a'), line('b')]);
    store.setSymbol('BINANCE:BTCUSDT');
    await settle();
    store.setSymbol('BINANCE:XRPUSDT');
    await settle();
    expect(store.get().drawings.map((d) => d.id)).toEqual(['a', 'b']);
    gateway.holdSaves = false;
    gateway.finishSave();
    await store.whenSaved();
    expect(gateway.held.get('BINANCE:XRPUSDT')?.map((d) => d.id)).toEqual(['a', 'b']);
  });
});

describe('templates, last styles and favorites (D3b)', () => {
  /** A ready store with a tool's last styles, on three drawings: two trend lines and a ray. */
  async function styled() {
    const gateway = new FakeGateway();
    const styles = new ToolStyles();
    const store = new DrawingStore(gateway, () => new Set(), new FakeLater().later, styles);
    await ready(store);
    const a = line('a');
    a.style.text.value = 'Breakout';
    const ray = newDrawing('r', 'ray', [
      { time: 1_700_000_000, price: 1 },
      { time: 1_700_003_600, price: 2 },
    ]);
    store.edit([a, line('b'), ray]);
    return { store, styles };
  }
  const red = () => ({ ...defaultDrawingStyle('trend-line'), color: '#F23645', width: 4 });

  it('applies a template to the drawings of its tool as one step, each keeping its text', async () => {
    const { store, styles } = await styled();
    const before = store.get().drawings;
    store.applyStyle(['a', 'b', 'r'], 'trend-line', red());
    const [a, b, r] = store.get().drawings;
    expect([a?.style.color, b?.style.color, r?.style.color]).toEqual([
      '#F23645',
      '#F23645',
      '#2962FF',
    ]);
    expect([a?.style.text.value, b?.style.text.value]).toEqual(['Breakout', '']);
    // The tool's next drawing starts in it.
    expect(styles.styleOf('trend-line')).toEqual(red());
    expect(styles.styleOf('ray')).toBeUndefined();
    store.undo();
    expect(store.get().drawings).toBe(before);
  });

  it('moves a Bars pattern’s second point with its Mode, on a logarithmic scale by that (D9b)', async () => {
    const { store } = await styled();
    const bars: PatternBar[] = [
      [100, 120, 90, 110],
      [200, 260, 180, 250],
    ];
    const points: [DrawingPoint, DrawingPoint] = [
      { time: 600, price: 120 },
      { time: 660, price: 180 },
    ];
    store.addDrawing(newPatternDrawing('p', bars, points));
    const opens = defaultDrawingStyle('bars-pattern');
    opens.pattern.mode = 'open';
    const second = () => store.get().drawings.find(({ id }) => id === 'p')?.points[1]?.price;
    store.applyStyle(['p'], 'bars-pattern', opens);
    // Its opens 100 to 200, its first at 120.
    expect(second()).toBe(220);
    store.undo();
    expect(second()).toBe(180);
    chartSettings.set({ logScale: true });
    try {
      store.applyStyle(['p'], 'bars-pattern', opens);
      expect(second()).toBeCloseTo(240, 9);
    } finally {
      chartSettings.set({ logScale: false });
    }
  });

  it('gives the tool its defaults back with Apply default, even on a drawing already in them', async () => {
    const { store, styles } = await styled();
    styles.set('trend-line', red());
    const before = store.get().drawings;
    store.applyStyle(['b'], 'trend-line', defaultDrawingStyle('trend-line'));
    // Nothing to change on the drawing: no undo step, but the next one starts from the defaults.
    expect(store.get().drawings).toBe(before);
    expect(store.get().canUndo).toBe(true);
    store.undo();
    expect(store.get().canUndo).toBe(false);
    expect(styles.styleOf('trend-line')).toEqual(defaultDrawingStyle('trend-line'));
  });

  it('remembers the style the floating toolbar gives, but not a lock or a move', async () => {
    const { store, styles } = await styled();
    store.updateMany(['a'], (drawing) => ({ ...drawing, locked: true }));
    store.edit(
      store
        .get()
        .drawings.map((drawing) =>
          drawing.id === 'b'
            ? { ...drawing, points: drawing.points.map((p) => ({ ...p, price: p.price + 1 })) }
            : drawing,
        ),
    );
    expect(styles.styleOf('trend-line')).toBeUndefined();
    store.updateMany(['b'], (drawing) => recolorDrawing(drawing, '#089981'));
    expect(styles.styleOf('trend-line')?.color).toBe('#089981');
  });

  it('remembers the style a settings dialog keeps on Ok, and not one put back on Cancel', async () => {
    const { store, styles } = await styled();
    const before = store.get().drawings;
    const b = before[1] as Drawing;
    store.preview({ ...b, style: { ...b.style, width: 3 } });
    store.finishPreview(before, false);
    expect(styles.styleOf('trend-line')).toBeUndefined();
    store.preview({ ...b, style: { ...b.style, width: 3 } });
    store.finishPreview(before, true);
    expect(styles.styleOf('trend-line')?.width).toBe(3);
  });

  it('stars tools in the order starred, kept in this browser', () => {
    const store = new DrawingStore(new FakeGateway());
    store.toggleFavorite('ray');
    store.toggleFavorite('pitchfork');
    store.toggleFavorite('trend-line');
    store.toggleFavorite('pitchfork');
    expect(store.get().prefs.favorites).toEqual(['ray', 'trend-line']);
    expect(new DrawingStore(new FakeGateway()).get().prefs.favorites).toEqual([
      'ray',
      'trend-line',
    ]);
    // What isn't a tool, and a tool twice, aren't kept.
    expect(
      sanitizeToolbar({ favorites: ['ray', 'not-a-tool', 'ray', 7, 'pitchfork'] }).favorites,
    ).toEqual(['ray', 'pitchfork']);
    expect(sanitizeToolbar({ favorites: 'ray' }).favorites).toEqual([]);
  });
});

describe('the Object tree (D3c)', () => {
  async function three() {
    const gateway = new FakeGateway();
    const later = new FakeLater();
    const store = storeOf(gateway, () => new Set(['rsi-1']), later);
    await ready(store);
    store.edit([line('a'), line('b'), line('r', 'rsi-1')]);
    return { store, gateway, later };
  }
  const order = (store: DrawingStore) =>
    store.get().drawings.map((d) => `${d.id}${d.z > 0 ? '↑' : ''}${d.hidden ? '·' : ''}`);

  it('hides and shows drawings, each as one undo step', async () => {
    const { store } = await three();
    store.setHidden(['a', 'b'], true);
    // The first drawing of another pane goes to the back of all.
    expect(order(store)).toEqual(['r', 'a·', 'b·']);
    store.setHidden(['a'], false);
    expect(order(store)).toEqual(['r', 'a', 'b·']);
    store.undo();
    expect(order(store)).toEqual(['r', 'a·', 'b·']);
  });

  it('renames a drawing, trimmed, as one undo step, and makes none for the same name', async () => {
    const { store } = await three();
    const name = () => store.get().drawings.find((d) => d.id === 'a')?.name;
    store.rename('a', '  Weekly   low ');
    expect(name()).toBe('Weekly low');
    const before = store.get().drawings;
    store.rename('a', 'Weekly low');
    expect(store.get().drawings).toBe(before);
    store.undo();
    expect(name()).toBe('');
  });

  it('moves drawings dragged in the tree, over the candles too, as one undo step', async () => {
    const { store } = await three();
    const drag = (id: string, behind: StackItem | null) =>
      store.moveItems([{ kind: 'drawing', id }], { pane: null, parent: null, behind });
    const price = () => order(store).filter((id) => id !== 'r');
    drag('b', { kind: 'drawing', id: 'a' });
    expect(price()).toEqual(['b', 'a']);
    drag('b', null);
    expect(price()).toEqual(['a', 'b↑']);
    drag('b', { kind: 'series', id: 'bars' });
    expect(price()).toEqual(['a', 'b']);
    store.undo();
    expect(price()).toEqual(['a', 'b↑']);
  });

  it('removes all but locked drawings, every one with the switch, none with Lock all', async () => {
    const { store } = await three();
    store.updateMany(['a'], (d) => ({ ...d, locked: true }));
    expect(store.removable().map((d) => d.id)).toEqual(['r', 'b']);
    store.setPrefs({ lockAll: true });
    expect(store.removable()).toEqual([]);
    store.setPrefs({ removeLocked: true });
    expect(store.removable().map((d) => d.id)).toEqual(['r', 'a', 'b']);
    store.setPrefs({ removeLocked: false, lockAll: false });
    store.removeAll();
    expect(order(store)).toEqual(['a']);
  });

  it('drops a removed indicator’s drawings from every symbol at the gateway, again after a failure', async () => {
    const { store, gateway, later } = await three();
    gateway.failDrops = true;
    store.dropPanes(['rsi-1']);
    expect(order(store)).toEqual(['a', 'b']);
    await settle();
    expect(gateway.dropped).toEqual([]);
    expect(later.waiting).toContain(DRAWINGS_RETRY_MS);
    gateway.failDrops = false;
    later.run();
    await settle();
    expect(gateway.dropped).toEqual([['rsi-1']]);
  });

  it('sends a pane dropped again while its drop is on its way once more', async () => {
    const { store, gateway } = await three();
    let open: () => void = () => {};
    gateway.dropGate = new Promise((resolve) => {
      open = resolve;
    });
    store.dropPanes(['rsi-1']);
    await settle();
    // The indicator came back and went again meanwhile: what was saved on it since goes too.
    store.dropPanes(['rsi-1']);
    gateway.dropGate = null;
    open();
    await settle();
    expect(gateway.dropped).toEqual([['rsi-1'], ['rsi-1']]);
  });

  it('takes a removed indicator’s drawings out of another symbol’s list not yet saved', async () => {
    const gateway = new FakeGateway();
    const later = new FakeLater();
    const store = storeOf(gateway, () => new Set(['rsi-1']), later);
    await ready(store, 'A:B');
    gateway.failSaves = true;
    store.edit([line('a'), line('r', 'rsi-1')]);
    await store.whenSaved();
    await ready(store, 'C:D');
    store.dropPanes(['rsi-1']);
    gateway.failSaves = false;
    later.run();
    await store.whenSaved();
    expect(gateway.held.get('A:B')?.map((d) => d.id)).toEqual(['a']);
  });
});

describe('the last save as the page closes', () => {
  const sent = (store: DrawingStore) =>
    store.unsent().map(({ method, path, body }) => {
      const change = JSON.parse(body) as { symbol: string; drawings: Drawing[]; removed: string[] };
      return {
        to: `${method} ${path}`,
        ...change,
        drawings: change.drawings?.map((drawing) => drawing.id),
      };
    });
  const patch = (symbol: string, drawings: string[], removed: string[] = []) => ({
    to: 'PATCH /api/drawings',
    symbol,
    drawings,
    removed,
  });

  it('has nothing to send once everything is saved', async () => {
    const gateway = new FakeGateway();
    gateway.held.set('A:B', [line('a')]);
    const store = storeOf(gateway);
    await ready(store, 'A:B');
    expect(store.unsent()).toEqual([]);
    store.edit([...store.get().drawings, line('b')]);
    await store.whenSaved();
    expect(store.unsent()).toEqual([]);
    expect(store.failing()).toBe(false);
  });

  it('carries only what changed since the gateway last had them, while a save is on its way', async () => {
    const gateway = new FakeGateway();
    gateway.held.set('A:B', [line('a'), line('b'), line('c'), line('d')]);
    const store = storeOf(gateway);
    await ready(store, 'A:B');
    gateway.holdSaves = true;
    const [a, b, , d] = store.get().drawings as [Drawing, Drawing, Drawing, Drawing];
    store.edit([a, { ...b, points: line('b').points.map((p) => ({ ...p, price: 9 })) }, d]);
    expect(sent(store)).toEqual([patch('A:B', ['b'], ['c'])]);
    // One waiting behind it: the newest, with what the first may not have brought either.
    store.edit([...store.get().drawings, line('e')]);
    expect(sent(store)).toEqual([patch('A:B', ['b', 'e'], ['c'])]);
    expect(store.unsent()[0]?.body).toContain('"price":9');
    // Answered, the first save's changes are the gateway's: only the newer one's are left.
    gateway.finishSave();
    await settle();
    expect(sent(store)).toEqual([patch('A:B', ['e'])]);
    gateway.finishSave();
    await store.whenSaved();
    expect(store.unsent()).toEqual([]);
  });

  it('carries the changes of a save that failed, on a symbol no longer shown too', async () => {
    const gateway = new FakeGateway();
    const later = new FakeLater();
    const store = storeOf(gateway, undefined, later);
    await ready(store, 'A:B');
    gateway.failSaves = true;
    store.edit([line('a')]);
    await store.whenSaved();
    await ready(store, 'C:D');
    expect(store.failing()).toBe(true);
    expect(sent(store)).toEqual([patch('A:B', ['a'])]);
    gateway.failSaves = false;
    later.run();
    await store.whenSaved();
    expect(store.failing()).toBe(false);
    expect(store.unsent()).toEqual([]);
  });

  it('never sends a failed save again over a newer one that was made', async () => {
    const gateway = new FakeGateway();
    const later = new FakeLater();
    const store = storeOf(gateway, undefined, later);
    await ready(store, 'A:B');
    gateway.failSaves = true;
    store.edit([line('a')]);
    // On its way, that one fails; the next, waiting behind it, is made.
    store.edit([line('a'), line('b')]);
    gateway.failSaves = false;
    await store.whenSaved();
    later.run();
    await store.whenSaved();
    expect(gateway.saves.map((save) => save.drawings.map((d) => d.id))).toEqual([['a', 'b']]);
    expect(store.unsent()).toEqual([]);
  });

  it('takes out a drawing the gateway may have from a save that got no answer', async () => {
    const gateway = new FakeGateway();
    const store = storeOf(gateway);
    await ready(store, 'A:B');
    gateway.failSaves = true;
    store.edit([line('a')]);
    await store.whenSaved();
    // Whether that save was made isn't known, so the last one says that the line went.
    store.edit([]);
    expect(sent(store)).toEqual([patch('A:B', [], ['a'])]);
  });

  it('carries text still being typed, and leaves out an empty Text', async () => {
    const gateway = new FakeGateway();
    const store = storeOf(gateway);
    await ready(store, 'A:B');
    gateway.holdSaves = true;
    const text = (id: string) => newDrawing(id, 'text', [{ time: 1_700_000_000, price: 1 }]);
    store.beginTyping('t', text('t'));
    store.finish();
    expect(store.unsent()).toEqual([]);
    store.beginTyping('u', text('u'));
    store.typed('u', 'A note');
    // Neither saved nor waiting while it's typed.
    expect(store.unsent()).toEqual([]);
    store.finish();
    expect(sent(store)).toEqual([patch('A:B', ['u'])]);
    expect(store.unsent()[0]?.body).toContain('A note');
  });

  it('adds what was drawn before the symbol’s drawings came, and removes nothing', async () => {
    const gateway = new FakeGateway();
    gateway.held.set('A:B', [line('a')]);
    gateway.failLoads = true;
    const store = storeOf(gateway);
    store.setSymbol('A:B');
    await settle();
    expect(store.failing()).toBe(false);
    store.edit([line('b')]);
    expect(sent(store)).toEqual([patch('A:B', ['b'])]);
    // Those drawings can't be reached, and nor may the last save be: the browser asks first.
    await settle();
    expect(store.get().status).toBe('failed');
    expect(store.failing()).toBe(true);
  });

  it('drops a removed indicator’s drawings with it', async () => {
    const gateway = new FakeGateway();
    gateway.dropGate = new Promise(() => {});
    const store = storeOf(gateway, () => new Set(['rsi-1']));
    await ready(store, 'A:B');
    store.dropPanes(['rsi-1']);
    expect(store.unsent()).toEqual([
      { path: '/api/drawings/drop-panes', method: 'POST', body: '{"panes":["rsi-1"]}' },
    ]);
    // Drawings on a pane that's gone never show: nothing to ask about.
    expect(store.failing()).toBe(false);
  });

  it('stops the save on its way, which is made again should the page come back', async () => {
    const gateway = new FakeGateway();
    const later = new FakeLater();
    const store = storeOf(gateway, undefined, later);
    await ready(store, 'A:B');
    gateway.holdSaves = true;
    store.edit([line('a')]);
    store.edit([line('a'), line('b')]);
    gateway.holdSaves = false;
    store.stop();
    await store.whenSaved();
    // The one waiting behind it isn't sent either: the last save has them both.
    expect(gateway.saves).toEqual([]);
    expect(store.unsent()).toHaveLength(1);
    expect(store.failing()).toBe(false);
    expect(store.get().saveError).toBeNull();
    later.run();
    await store.whenSaved();
    expect(gateway.held.get('A:B')?.map((d) => d.id)).toEqual(['a', 'b']);
  });
});

describe('groups of drawings (D3c2)', () => {
  async function four() {
    const gateway = new FakeGateway();
    const store = storeOf(gateway, () => new Set(['rsi-1']));
    await ready(store);
    store.edit([line('a'), line('x'), line('b'), line('c')]);
    return { store, gateway };
  }
  const shape = (store: DrawingStore) =>
    store
      .get()
      .drawings.map((d) =>
        d.groups.length ? `${d.id}(${d.groups.map((g) => g.name).join('/')})` : d.id,
      );
  const drawing = (...ids: string[]) => ids.map((id) => ({ kind: 'drawing' as const, id }));

  it('makes a group named "Group N" where the frontmost drawing is, as one undo step', async () => {
    const { store, gateway } = await four();
    const id = store.group(drawing('a', 'b'));
    expect(id).toMatch(/^g/);
    expect(shape(store)).toEqual(['x', 'a(Group 1)', 'b(Group 1)', 'c']);
    store.group(drawing('c'));
    expect(shape(store)).toEqual(['x', 'a(Group 1)', 'b(Group 1)', 'c(Group 2)']);
    await store.whenSaved();
    expect(gateway.held.get('BINANCE:XRPUSDT')?.[3]?.groups).toEqual([
      { id: expect.stringMatching(/^g/), name: 'Group 2' },
    ]);
    store.undo();
    store.undo();
    expect(shape(store)).toEqual(['a', 'x', 'b', 'c']);
  });

  it('refuses drawings of two panes', async () => {
    const { store } = await four();
    store.edit([...store.get().drawings, line('r', 'rsi-1')]);
    const before = store.get().drawings;
    expect(store.group(drawing('a', 'r'))).toBeNull();
    expect(store.get().drawings).toBe(before);
  });

  it('renames, hides, shows, locks and removes a group as one step each', async () => {
    const { store } = await four();
    const id = store.group(drawing('a', 'b')) ?? '';
    store.renameGroup(id, '  Levels ');
    expect(shape(store)).toEqual(['x', 'a(Levels)', 'b(Levels)', 'c']);
    store.setGroupHidden(id, true);
    expect(
      store
        .get()
        .drawings.filter((d) => d.hidden)
        .map((d) => d.id),
    ).toEqual(['a', 'b']);
    store.setGroupLocked(id, true);
    expect(
      store
        .get()
        .drawings.filter((d) => d.locked)
        .map((d) => d.id),
    ).toEqual(['a', 'b']);
    // Remove leaves the locked ones, as Remove does, unless the switch says otherwise.
    store.removeItems([{ kind: 'group', id }]);
    expect(store.get().drawings.map((d) => d.id)).toEqual(['x', 'a', 'b', 'c']);
    store.setGroupLocked(id, false);
    store.removeItems([{ kind: 'group', id }]);
    expect(shape(store)).toEqual(['x', 'c']);
    store.undo();
    expect(shape(store)).toEqual(['x', 'a(Levels)', 'b(Levels)', 'c']);
  });

  it('keeps groups picked in the tree while the chart’s selection is theirs', async () => {
    const { store } = await four();
    const id = store.group(drawing('a', 'b')) ?? '';
    store.pick([id], ['a', 'b']);
    store.setSelection(['b', 'a']);
    expect(store.get().picked).toEqual([id]);
    expect(store.pickedItems()).toEqual([{ kind: 'group', id }]);
    store.setSelection(['a']);
    expect(store.get().picked).toEqual([]);
    expect(store.pickedItems()).toEqual(drawing('a'));
  });

  it('puts a drawing made with the tool in the group picked when the tool was taken', async () => {
    const { store } = await four();
    const id = store.group(drawing('a', 'b')) ?? '';
    store.pick([id], ['a', 'b']);
    store.setSelection(['a', 'b']);
    store.setTool('trend-line');
    // The chart lets go of the selection as the drawing starts, and adds it at the end.
    store.setSelection([]);
    store.edit([...store.get().drawings, line('n')]);
    expect(shape(store)).toEqual(['x', 'a(Group 1)', 'b(Group 1)', 'n(Group 1)', 'c']);
    store.toolDone();
    store.setTool('trend-line');
    store.edit([...store.get().drawings, line('m')]);
    expect(shape(store).at(-1)).toBe('m');
  });

  it('clones a drawing of a group to that group’s front, and pastes into the group picked', async () => {
    const { store } = await four();
    store.group(drawing('a', 'b'));
    const [copy] = store.clone(['a']);
    expect(shape(store)).toEqual(['x', 'a(Group 1)', 'b(Group 1)', `${copy}(Group 1)`, 'c']);
    // A copy pasted with c selected joins no group, wherever it was copied from.
    store.copy(['b']);
    store.setSelection(['c']);
    const [pasted] = store.paste();
    expect(shape(store).at(-1)).toBe(pasted);
    // With a drawing of the group selected, it joins the group.
    store.setSelection(['a']);
    const [joined] = store.paste();
    expect(shape(store)).toContain(`${joined}(Group 1)`);
  });

  it('moves items dragged into a group, and a group as one in the visual order', async () => {
    const { store } = await four();
    const id = store.group(drawing('a', 'b')) ?? '';
    store.moveItems(drawing('c'), { pane: null, parent: id, behind: null });
    expect(shape(store)).toEqual(['x', 'a(Group 1)', 'b(Group 1)', 'c(Group 1)']);
    store.reorderItems([{ kind: 'group', id }], 'send-to-back');
    expect(store.get().drawings.map((d) => d.id)).toEqual(['a', 'b', 'c', 'x']);
    store.undo();
    store.undo();
    expect(shape(store)).toEqual(['x', 'a(Group 1)', 'b(Group 1)', 'c']);
  });
});

describe('the paint order the drawings share with the indicators (§4.46)', () => {
  /** Two indicators over the price pane, the first over the second, and one on its own. */
  let series: StackSeries[];
  async function chart() {
    series = [
      BARS,
      { id: 'volume-1', pane: null, z: -2e12 },
      { id: 'sma-1', pane: null, z: -3e12 },
      { id: 'rsi-1', pane: 'rsi-1', z: -2.5e12 },
    ];
    const store = new DrawingStore(
      new FakeGateway(),
      () => new Set(['volume-1', 'sma-1', 'rsi-1']),
      new FakeLater().later,
      null,
      () => series,
    );
    await ready(store);
    store.edit([line('a'), line('b')]);
    return store;
  }
  /** The price pane's things, bottom first. */
  const stack = (store: DrawingStore) =>
    stackOf(store.get().drawings, series)
      .filter((thing) => thing.pane === null)
      .map((thing) => thing.id);

  it('steps a drawing past the indicators, one at a time, and drops one between two', async () => {
    const store = await chart();
    // The first drawings on a chart with indicators: behind them all.
    expect(stack(store)).toEqual(['a', 'b', 'sma-1', 'volume-1', 'bars']);
    store.reorder(['b'], 'bring-forward');
    expect(stack(store)).toEqual(['a', 'sma-1', 'b', 'volume-1', 'bars']);
    store.moveItems([{ kind: 'drawing', id: 'a' }], {
      pane: null,
      parent: null,
      behind: { kind: 'series', id: 'bars' },
    });
    expect(stack(store)).toEqual(['sma-1', 'b', 'volume-1', 'a', 'bars']);
    store.reorderItems([{ kind: 'drawing', id: 'a' }], 'send-backward');
    expect(stack(store)).toEqual(['sma-1', 'b', 'a', 'volume-1', 'bars']);
    store.undo();
    expect(stack(store)).toEqual(['sma-1', 'b', 'volume-1', 'a', 'bars']);
  });

  it('puts a new drawing just in front of the frontmost one, whatever way it’s made', async () => {
    const store = await chart();
    store.reorder(['b'], 'bring-forward');
    store.edit([...store.get().drawings, line('drawn')]);
    const [cloned] = store.clone(['a']);
    store.copy(['a']);
    const [pasted] = store.paste();
    store.addDrawing(line('whole'));
    store.beginTyping('typed', line('typed'));
    store.typed('typed', 'Text');
    store.endTyping();
    expect(stack(store)).toEqual([
      'a',
      'sma-1',
      'b',
      'drawn',
      cloned,
      pasted,
      'whole',
      'typed',
      'volume-1',
      'bars',
    ]);
  });

  it('keeps a group’s drawings together, no indicator between them', async () => {
    const store = await chart();
    store.reorder(['b'], 'bring-forward');
    const items: GroupItem[] = [
      { kind: 'drawing', id: 'a' },
      { kind: 'drawing', id: 'b' },
    ];
    store.group(items);
    expect(stack(store)).toEqual(['sma-1', 'a', 'b', 'volume-1', 'bars']);
  });

  it('brings a group an indicator splits back together as it loads', async () => {
    // Another browser's chart, whose own indicators stand elsewhere, kept them apart.
    const gateway = new FakeGateway();
    const groups = [{ id: 'g', name: 'Group 1' }];
    gateway.held.set('BINANCE:XRPUSDT', [
      { ...line('a'), groups, z: -9 },
      { ...line('b'), groups, z: -3 },
    ]);
    series = [BARS, { id: 'volume-1', pane: null, z: -6 }];
    const panes = () => new Set(['volume-1']);
    const store = new DrawingStore(gateway, panes, new FakeLater().later, null, () => series);
    await ready(store);
    expect(stack(store)).toEqual(['volume-1', 'a', 'b', 'bars']);
  });
});

describe('the candles and the indicators moved themselves (§4.47)', () => {
  const VERY = 1e12;
  let series: StackSeries[];
  /** Each call that gave them places, as their ids. */
  let placed: string[][];

  async function chart(gateway = new FakeGateway()) {
    series = [
      BARS,
      { id: 'sma-1', pane: null, z: -3e12 },
      { id: 'rsi-1', pane: 'rsi-1', z: -4e12 },
    ];
    placed = [];
    const store = new DrawingStore(
      gateway,
      () => new Set(['sma-1', 'rsi-1']),
      new FakeLater().later,
      null,
      () => series,
      (places) => {
        placed.push([...places.keys()]);
        series = series.map((item) => ({ ...item, z: places.get(item.id) ?? item.z }));
      },
    );
    await ready(store);
    store.edit([line('a'), line('b')]);
    store.reorder(['a', 'b'], 'bring-forward');
    await store.whenSaved();
    gateway.saves = [];
    return store;
  }
  const stack = (store: DrawingStore, pane: string | null = null) =>
    stackOf(store.get().drawings, series)
      .filter((thing) => thing.pane === pane)
      .map((thing) => thing.id);

  it('steps the candles back past a drawing, and undoes and redoes it, saving no drawing', async () => {
    const gateway = new FakeGateway();
    const store = await chart(gateway);
    expect(stack(store)).toEqual(['sma-1', 'a', 'b', 'bars']);
    store.reorderSeries('bars', 'send-backward');
    expect(stack(store)).toEqual(['sma-1', 'a', 'bars', 'b']);
    expect(store.get().canUndo).toBe(true);
    store.undo();
    expect(stack(store)).toEqual(['sma-1', 'a', 'b', 'bars']);
    expect(series[0]).toEqual(BARS);
    expect(store.get().canRedo).toBe(true);
    store.redo();
    expect(stack(store)).toEqual(['sma-1', 'a', 'bars', 'b']);
    await store.whenSaved();
    expect(gateway.saves).toEqual([]);
  });

  it('brings an indicator to the very front, over everything on any symbol, and back with undo', async () => {
    const store = await chart();
    const was = series[1]?.z;
    store.reorderSeries('sma-1', 'bring-to-front');
    expect(stack(store)).toEqual(['a', 'b', 'bars', 'sma-1']);
    expect(series[1]?.z).toBeGreaterThan(VERY);
    // What can't move makes no step: the undo goes on to the move.
    store.reorderSeries('sma-1', 'bring-to-front');
    store.reorderSeries('gone-1', 'bring-to-front');
    store.undo();
    expect(series[1]?.z).toBe(was);
  });

  it('drops a dragged row behind the thing above it, a drawing or the other, one step each', async () => {
    const store = await chart();
    store.moveSeries('bars', { kind: 'series', id: 'sma-1' });
    expect(stack(store)).toEqual(['bars', 'sma-1', 'a', 'b']);
    store.moveSeries('sma-1', { kind: 'drawing', id: 'b' });
    expect(stack(store)).toEqual(['bars', 'a', 'sma-1', 'b']);
    store.moveSeries('bars', null);
    expect(stack(store)).toEqual(['a', 'sma-1', 'b', 'bars']);
    // Dropped where it is already: nothing moves, and no step is made.
    store.moveSeries('bars', { kind: 'series', id: 'bars' });
    store.undo();
    expect(stack(store)).toEqual(['bars', 'a', 'sma-1', 'b']);
    store.undo();
    store.undo();
    expect(stack(store)).toEqual(['sma-1', 'a', 'b', 'bars']);
  });

  it('undoes drawings’ edits and the candles’ moves in the order they were made', async () => {
    const gateway = new FakeGateway();
    const store = await chart(gateway);
    store.reorderSeries('bars', 'send-to-back');
    store.reorder(['a'], 'bring-to-front');
    expect(stack(store)).toEqual(['bars', 'sma-1', 'b', 'a']);
    store.undo();
    expect(stack(store)).toEqual(['bars', 'sma-1', 'a', 'b']);
    store.undo();
    expect(stack(store)).toEqual(['sma-1', 'a', 'b', 'bars']);
    store.redo();
    store.redo();
    expect(stack(store)).toEqual(['bars', 'sma-1', 'b', 'a']);
    // Only the drawing's own edit, and its undo and redo, were saved.
    await store.whenSaved();
    expect(gateway.saves.length).toBeGreaterThan(0);
    expect(gateway.saves.at(-1)?.drawings).toEqual(store.get().drawings);
  });

  it('saves the drawings that had to make room, and puts them back with undo', async () => {
    const gateway = new FakeGateway();
    const store = await chart(gateway);
    // No number left between b and what's under it: they stand as near as numbers go.
    const [a, b] = store.get().drawings;
    if (!a || !b) throw new Error('not drawn');
    const z = 1;
    const next = 1 + Number.EPSILON;
    store.edit([
      { ...a, z },
      { ...b, z: next },
    ]);
    const before = store.get().drawings;
    expect(stack(store)).toEqual(['sma-1', 'bars', 'a', 'b']);
    store.reorderSeries('bars', 'bring-forward');
    expect(stack(store)).toEqual(['sma-1', 'a', 'bars', 'b']);
    expect(store.get().drawings).not.toEqual(before);
    await store.whenSaved();
    expect(gateway.held.get('BINANCE:XRPUSDT')).toEqual(store.get().drawings);
    store.undo();
    expect(store.get().drawings).toEqual(before);
    expect(stack(store)).toEqual(['sma-1', 'bars', 'a', 'b']);
    await store.whenSaved();
    expect(gateway.held.get('BINANCE:XRPUSDT')).toEqual(before);
  });

  it('moves an indicator among the drawings of its own pane', async () => {
    const store = await chart();
    store.edit([...store.get().drawings, line('r', 'rsi-1')]);
    expect(stack(store, 'rsi-1')).toEqual(['r', 'rsi-1']);
    store.reorderSeries('rsi-1', 'send-backward');
    expect(stack(store, 'rsi-1')).toEqual(['rsi-1', 'r']);
    expect(stack(store)).toEqual(['sma-1', 'a', 'b', 'bars']);
  });

  it('forgets a removed indicator’s moves, so a new one with its id isn’t moved by an undo', async () => {
    const store = await chart();
    store.edit([]);
    store.reorderSeries('sma-1', 'bring-to-front');
    store.reorderSeries('bars', 'bring-to-front');
    store.reorderSeries('sma-1', 'bring-to-front');
    store.undo();
    expect(stack(store)).toEqual(['sma-1', 'bars']);
    expect(store.get().canRedo).toBe(true);
    // It's removed, and another added: "sma-1" again, at the back.
    store.dropPanes(['sma-1']);
    expect(store.get().canRedo).toBe(false);
    series = [...series.filter((item) => item.id !== 'sma-1'), { id: 'sma-1', pane: null, z: -5 }];
    placed = [];
    // The undo left is the candles' move; the one after it, the drawings' removal.
    store.undo();
    expect(placed).toEqual([['bars']]);
    expect(series[0]).toEqual(BARS);
    store.undo();
    expect(store.get().drawings.map((d) => d.id)).toEqual(['a', 'b']);
    expect(series.at(-1)?.z).toBe(-5);
  });

  it('says there’s nothing left to undo once the only move’s indicator is gone', async () => {
    const store = await chart();
    store.setSymbol('BINANCE:BTCUSDT');
    await settle();
    expect(store.get().canUndo).toBe(false);
    store.reorderSeries('sma-1', 'bring-to-front');
    expect(store.get().canUndo).toBe(true);
    store.dropPanes(['sma-1']);
    expect(store.get().canUndo).toBe(false);
  });

  it('keeps a removed indicator’s step when drawings had made room for it, and drops its pane’s', async () => {
    const store = await chart();
    const [a, b] = store.get().drawings;
    if (!a || !b) throw new Error('not drawn');
    // The average between two drawings no number apart: b rises to make room.
    store.edit([{ ...a, z: 1 }, { ...b, z: 1 + Number.EPSILON }, line('r', 'rsi-1')]);
    store.moveSeries('sma-1', { kind: 'drawing', id: 'b' });
    expect(stack(store)).toEqual(['bars', 'a', 'sma-1', 'b']);
    const risen = store.get().drawings.find((d) => d.id === 'b')?.z;
    expect(risen).toBeGreaterThan(1.5);
    store.dropPanes(['sma-1']);
    expect(store.get().canUndo).toBe(true);
    placed = [];
    store.undo();
    // The drawing goes back; the average, gone, is given no place.
    expect(store.get().drawings.find((d) => d.id === 'b')?.z).toBe(1 + Number.EPSILON);
    expect(placed.flat()).toEqual([]);
  });

  it('says there’s nothing left to undo when a removed indicator’s drawings go with its move', async () => {
    const gateway = new FakeGateway();
    gateway.held.set('BINANCE:XRPUSDT', [line('r', 'rsi-1')]);
    series = [BARS, { id: 'rsi-1', pane: 'rsi-1', z: -4e12 }];
    const store = new DrawingStore(
      gateway,
      () => new Set(['rsi-1']),
      new FakeLater().later,
      null,
      () => series,
    );
    await ready(store);
    // Over its pane's one drawing, which goes with it.
    store.reorderSeries('rsi-1', 'bring-to-front');
    expect(store.get().canUndo).toBe(true);
    store.dropPanes(['rsi-1']);
    expect(store.get().drawings).toEqual([]);
    expect(store.get().canUndo).toBe(false);
  });

  it('ends typing before a move, what was typed a step of its own', async () => {
    const store = await chart();
    store.beginTyping('t', line('t'));
    store.typed('t', 'Text');
    store.reorderSeries('bars', 'send-to-back');
    expect(store.get().typing).toBeNull();
    store.undo();
    expect(store.get().drawings.some((d) => d.id === 't')).toBe(true);
    store.undo();
    expect(store.get().drawings.some((d) => d.id === 't')).toBe(false);
  });
});

describe('indicators removed, and undo (§4.52)', () => {
  const series = ({ id, kind, z = 0 }: ChartIndicator): StackSeries => ({
    id,
    pane: kind === 'volume' ? null : id,
    z,
  });
  /** A store on a chart's own indicators: Volume, two RSIs. */
  async function chart(gateway = new FakeGateway()) {
    const indicators = new IndicatorStore();
    for (const kind of ['volume', 'rsi', 'rsi'] as const) indicators.add(kind);
    const later = new FakeLater();
    const on = () => new Set(indicators.get().list.map(({ id }) => id));
    const store = new DrawingStore(
      gateway,
      on,
      later.later,
      null,
      () => [BARS, ...indicators.get().list.map(series)],
      (places) => indicators.setPlaces(places),
      indicators,
    );
    await ready(store);
    // One at a time, each in front of the last on its pane.
    for (const next of [line('a'), line('b', 'rsi-1'), line('c', 'rsi-2'), line('d', 'rsi-1')]) {
      store.edit([...store.get().drawings, next]);
    }
    await store.whenSaved();
    gateway.saves = [];
    return { store, indicators, later, gateway, on };
  }
  const drawn = (store: DrawingStore) =>
    store
      .get()
      .drawings.map((d) => d.id)
      .sort();
  const textOf = (store: DrawingStore, id: string) =>
    store.get().drawings.find((d) => d.id === id)?.style.text.value;
  const list = (indicators: IndicatorStore) => indicators.get().list.map(({ id }) => id);

  it('takes the drawings on its pane with it, and undo brings all of it back, in one step', async () => {
    const { store, indicators, gateway } = await chart();
    const before = { drawings: store.get().drawings, list: indicators.get().list };
    store.removeIndicators(['rsi-1']);
    expect(list(indicators)).toEqual(['volume-1', 'rsi-2']);
    expect(drawn(store)).toEqual(['a', 'c']);
    await store.whenSaved();
    expect(gateway.held.get('BINANCE:XRPUSDT')).toEqual(store.get().drawings);
    store.undo();
    expect(store.get().drawings).toEqual(before.drawings);
    expect(indicators.get().list).toEqual(before.list);
    await store.whenSaved();
    expect(gateway.held.get('BINANCE:XRPUSDT')).toEqual(before.drawings);
    store.redo();
    expect(list(indicators)).toEqual(['volume-1', 'rsi-2']);
    expect(drawn(store)).toEqual(['a', 'c']);
    store.undo();
    expect(indicators.get()).toMatchObject({ list: before.list, removed: [] });
    // The step before it: the last drawing.
    store.undo();
    expect(drawn(store)).toEqual(['a', 'b', 'c']);
    expect(list(indicators)).toHaveLength(3);
    expect(gateway.dropped).toEqual([]);
  });

  it('leaves one undo brought back alone at the next change, and when another is removed', async () => {
    const { store, indicators, gateway } = await chart();
    store.removeIndicators(['rsi-1']);
    store.undo();
    store.edit([...store.get().drawings, line('e')]);
    expect(drawn(store)).toEqual(['a', 'b', 'c', 'd', 'e']);
    store.removeIndicators(['rsi-2']);
    expect(drawn(store)).toEqual(['a', 'b', 'd', 'e']);
    expect(list(indicators)).toEqual(['volume-1', 'rsi-1']);
    await store.whenSaved();
    expect(gateway.dropped).toEqual([]);
  });

  it('removes one with nothing on its pane without saving a drawing, and none that’s not there', async () => {
    const { store, indicators, gateway } = await chart();
    const { drawings } = store.get();
    store.removeIndicators(['volume-1']);
    expect(list(indicators)).toEqual(['rsi-1', 'rsi-2']);
    expect(store.get().drawings).toBe(drawings);
    store.undo();
    expect(list(indicators)).toEqual(['volume-1', 'rsi-1', 'rsi-2']);
    await store.whenSaved();
    expect(gateway.saves).toEqual([]);
    const { canUndo } = store.get();
    store.removeIndicators(['gone-1']);
    store.removeIndicators([]);
    expect(store.get()).toMatchObject({ canUndo, canRedo: true });
  });

  it('brings one back with the settings it had when it was last removed, moves and all', async () => {
    const { store, indicators } = await chart();
    const was = indicators.get().list[0]?.z;
    store.reorderSeries('volume-1', 'bring-to-front');
    const { list: moved } = indicators.get();
    expect(moved[0]?.z).toBeGreaterThan(0);
    store.removeIndicators(['volume-1']);
    store.undo();
    indicators.setHidden('volume-1', true);
    store.redo();
    store.undo();
    expect(indicators.get().list[0]).toEqual({ ...moved[0], hidden: true });
    // The step before: its move, which takes its place back alone.
    store.undo();
    expect(indicators.get().list[0]).toEqual({ ...moved[0], hidden: true, z: was });
  });

  it('removes the drawings and the indicators of Remove objects in one step, the locked ones left', async () => {
    const { store, indicators } = await chart();
    store.updateMany(['a', 'b'], (d) => ({ ...d, locked: true }));
    const before = store.get().drawings;
    store.removeEverything();
    // Locked, but on a pane that went.
    expect(drawn(store)).toEqual(['a']);
    expect(list(indicators)).toEqual([]);
    store.undo();
    expect(store.get().drawings).toEqual(before);
    expect(list(indicators)).toEqual(['volume-1', 'rsi-1', 'rsi-2']);
    // With no indicator, as Remove drawings.
    store.removeIndicators(list(indicators));
    store.setPrefs({ removeLocked: true });
    store.removeEverything();
    expect(drawn(store)).toEqual([]);
    store.undo();
    expect(drawn(store)).toEqual(['a']);
  });

  it('keeps its pane’s drawings on other symbols until undo can’t bring it back', async () => {
    const { store, indicators, gateway } = await chart();
    gateway.held.set('BINANCE:BTCUSDT', [line('x', 'rsi-1'), line('y')]);
    store.removeIndicators(['rsi-1']);
    store.edit([...store.get().drawings, line('e')]);
    store.undo();
    await store.whenSaved();
    await settle();
    expect(gateway.dropped).toEqual([]);
    expect(indicators.add('rsi')).toBe('rsi-3');
    // Another symbol on the chart: undo starts afresh, and they go.
    await ready(store, 'BINANCE:BTCUSDT');
    await settle();
    expect(gateway.dropped).toEqual([['rsi-1']]);
    expect(drawn(store)).toEqual(['y']);
    expect(store.holds('rsi-1')).toBe(false);
    expect(indicators.get().removed).toEqual([]);
    expect(indicators.add('rsi')).toBe('rsi-1');
  });

  it('lets one go once more steps are made than are kept, and no other', async () => {
    const { store, indicators, gateway } = await chart();
    store.removeIndicators(['rsi-1']);
    store.removeIndicators(['rsi-2']);
    // The step that drew them, then rsi-1's, are pushed out by the last two of these.
    for (let i = 0; i < UNDO_LIMIT - 1; i++) {
      expect(gateway.dropped).toEqual([]);
      store.edit([...store.get().drawings, line(`n${i}`)]);
      await settle();
    }
    expect(gateway.dropped).toEqual([['rsi-1']]);
    expect(indicators.get().removed).toEqual(['rsi-2']);
    for (let i = 0; i < UNDO_LIMIT; i++) store.undo();
    expect(store.get().canUndo).toBe(false);
    expect(list(indicators)).toEqual(['volume-1', 'rsi-2']);
  });

  it('lets one removed before the drawings came go once they have', async () => {
    const gateway = new FakeGateway();
    const { store, indicators } = await chart(gateway);
    gateway.held.set('BINANCE:BTCUSDT', [line('x', 'rsi-2'), line('y')]);
    gateway.hold = true;
    store.setSymbol('BINANCE:BTCUSDT');
    store.removeIndicators(['rsi-2']);
    await settle();
    expect(gateway.dropped).toEqual([]);
    gateway.answer();
    await settle();
    expect(gateway.dropped).toEqual([['rsi-2']]);
    expect(drawn(store)).toEqual(['y']);
    expect(store.get().canUndo).toBe(false);
    expect(list(indicators)).toEqual(['volume-1', 'rsi-1']);
  });

  it('sends the drop of one let go as the page closes, not of one undo can bring back', async () => {
    const { store, indicators, gateway, later } = await chart();
    store.removeIndicators(['rsi-1']);
    await store.whenSaved();
    expect(store.unsent()).toEqual([]);
    // Its id is kept from new ones for the next page load, which drops it.
    expect(indicators.get().removed).toEqual(['rsi-1']);
    gateway.failDrops = true;
    store.setSymbol('BINANCE:BTCUSDT');
    await settle();
    expect(store.unsent()).toHaveLength(1);
    expect(indicators.get().removed).toEqual(['rsi-1']);
    gateway.failDrops = false;
    later.run();
    await settle();
    expect(gateway.dropped).toEqual([['rsi-1']]);
    expect(store.unsent()).toEqual([]);
    expect(indicators.get().removed).toEqual([]);
  });

  it('keeps what’s typed on the chart in a step of its own before it', async () => {
    const { store, indicators } = await chart();
    store.beginTyping('b', null);
    store.typed('b', 'high');
    store.removeIndicators(['rsi-1']);
    expect(store.get().typing).toBeNull();
    expect(drawn(store)).toEqual(['a', 'c']);
    store.undo();
    expect(textOf(store, 'b')).toBe('high');
    expect(list(indicators)).toHaveLength(3);
    store.undo();
    expect(textOf(store, 'b')).toBe('');
  });

  it('holds what’s selected on the chart, the candles or one indicator', async () => {
    const { store } = await chart();
    let told = 0;
    store.subscribe(() => told++);
    store.setSelectedSeries('rsi-1');
    store.setSelectedSeries('rsi-1');
    expect(store.get().selectedSeries).toBe('rsi-1');
    expect(told).toBe(1);
    store.setSelectedSeries(null);
    expect(store.get().selectedSeries).toBeNull();
  });
});

describe('the left toolbar’s state', () => {
  it('remembers the last line tool chosen and the modes, in this browser', () => {
    const store = new DrawingStore(new FakeGateway());
    store.setTool('horizontal-ray');
    store.setPrefs({ magnetOn: true, magnet: 'strong', keepDrawing: true });
    const again = new DrawingStore(new FakeGateway());
    expect(again.get().prefs).toMatchObject({
      lineTool: 'horizontal-ray',
      magnetOn: true,
      magnet: 'strong',
      keepDrawing: true,
    });
    expect(again.get().tool).toBeNull();
  });

  it('remembers a channel or a pitchfork as the trend line tools’ last choice too', () => {
    const store = new DrawingStore(new FakeGateway());
    store.setTool('parallel-channel');
    expect(new DrawingStore(new FakeGateway()).get().prefs.lineTool).toBe('parallel-channel');
    store.setTool('inside-pitchfork');
    expect(new DrawingStore(new FakeGateway()).get().prefs.lineTool).toBe('inside-pitchfork');
    expect(sanitizeToolbar({ lineTool: 'regression-trend' }).lineTool).toBe('regression-trend');
  });

  it('remembers the last shape as the geometric shapes’ choice, apart from the lines’ (D4a)', () => {
    const store = new DrawingStore(new FakeGateway());
    expect(store.get().prefs.shapeTool).toBe('rectangle');
    store.setTool('ellipse');
    store.setTool('ray');
    const again = new DrawingStore(new FakeGateway()).get().prefs;
    expect(again.shapeTool).toBe('ellipse');
    expect(again.lineTool).toBe('ray');
    // A line tool kept as a shape's choice, or a shape as a line's, isn't taken.
    expect(sanitizeToolbar({ shapeTool: 'ray' }).shapeTool).toBe('rectangle');
    expect(sanitizeToolbar({ lineTool: 'circle' }).lineTool).toBe('trend-line');
  });

  it('remembers the last Fib tool as the Gann and Fibonacci tools’ choice (D7a)', () => {
    const store = new DrawingStore(new FakeGateway());
    expect(store.get().prefs.fibTool).toBe('fib-retracement');
    store.setTool('fib-channel');
    store.setTool('ray');
    const again = new DrawingStore(new FakeGateway()).get().prefs;
    expect(again.fibTool).toBe('fib-channel');
    expect(again.lineTool).toBe('ray');
    expect(sanitizeToolbar({ fibTool: 'ray' }).fibTool).toBe('fib-retracement');
    // D7c's four, D7d's and the Gann tools (D7e) are in the group too.
    for (const tool of [...FIB_TOOLS, ...GANN_TOOLS]) {
      store.setTool(tool);
      expect(store.get().prefs.fibTool).toBe(tool);
      expect(sanitizeToolbar({ fibTool: tool }).fibTool).toBe(tool);
    }
    expect(sanitizeToolbar({ lineTool: 'fib-channel' }).lineTool).toBe('trend-line');
  });

  it('remembers the last chart pattern as the patterns’ choice (D8a)', () => {
    const store = new DrawingStore(new FakeGateway());
    expect(store.get().prefs.patternTool).toBe('xabcd-pattern');
    for (const tool of PATTERN_TOOLS) {
      store.setTool(tool);
      expect(store.get().prefs.patternTool).toBe(tool);
      expect(sanitizeToolbar({ patternTool: tool }).patternTool).toBe(tool);
    }
    store.setTool('ray');
    const again = new DrawingStore(new FakeGateway()).get().prefs;
    expect([again.patternTool, again.lineTool, again.shapeTool]).toEqual([
      'three-drives-pattern',
      'ray',
      'rectangle',
    ]);
    // Another group's tool isn't taken as a pattern, nor a pattern as another group's.
    expect(sanitizeToolbar({ patternTool: 'triangle' }).patternTool).toBe('xabcd-pattern');
    expect(sanitizeToolbar({ shapeTool: 'triangle-pattern' }).shapeTool).toBe('rectangle');
  });

  it('remembers an Elliott wave as the patterns’ choice too (D8b)', () => {
    const store = new DrawingStore(new FakeGateway());
    for (const tool of ELLIOTT_TOOLS) {
      store.setTool(tool);
      expect(store.get().prefs.patternTool).toBe(tool);
      expect(sanitizeToolbar({ patternTool: tool }).patternTool).toBe(tool);
    }
    expect(new DrawingStore(new FakeGateway()).get().prefs.patternTool).toBe(
      'elliott-triple-combo-wave',
    );
    // A wave isn't another group's.
    expect(sanitizeToolbar({ lineTool: 'elliott-impulse-wave' }).lineTool).toBe('trend-line');
  });

  it('remembers a cycle as the patterns’ choice too (D8c)', () => {
    const store = new DrawingStore(new FakeGateway());
    for (const tool of CYCLE_TOOLS) {
      store.setTool(tool);
      expect(store.get().prefs.patternTool).toBe(tool);
      expect(sanitizeToolbar({ patternTool: tool }).patternTool).toBe(tool);
    }
    expect(new DrawingStore(new FakeGateway()).get().prefs.patternTool).toBe('sine-line');
    // A cycle isn't another group's, Cyclic lines neither.
    expect(sanitizeToolbar({ lineTool: 'cyclic-lines' }).lineTool).toBe('trend-line');
  });

  it('remembers a forecasting or volume tool as the measurers’ group’s choice (D9a to D9c)', () => {
    const store = new DrawingStore(new FakeGateway());
    expect(store.get().prefs.measurerTool).toBe('price-range');
    for (const tool of [...FORECASTING_TOOLS, ...VOLUME_TOOLS]) {
      store.setTool(tool);
      expect(store.get().prefs.measurerTool).toBe(tool);
      expect(sanitizeToolbar({ measurerTool: tool }).measurerTool).toBe(tool);
    }
    expect(new DrawingStore(new FakeGateway()).get().prefs.measurerTool).toBe('anchored-profile');
    // It isn't another group's.
    expect(sanitizeToolbar({ lineTool: 'long-position' }).lineTool).toBe('trend-line');
  });

  it('keeps a brush or a path as the geometric shapes’ choice too (D4b)', () => {
    const store = new DrawingStore(new FakeGateway());
    store.setTool('highlighter');
    expect(new DrawingStore(new FakeGateway()).get().prefs.shapeTool).toBe('highlighter');
    store.setTool('polyline');
    expect(new DrawingStore(new FakeGateway()).get().prefs.shapeTool).toBe('polyline');
    expect(sanitizeToolbar({ shapeTool: 'brush' }).shapeTool).toBe('brush');
    expect(sanitizeToolbar({ shapeTool: 'path' }).shapeTool).toBe('path');
  });

  it('puts the tool down when a cursor is chosen, or when a drawing is done', () => {
    const store = new DrawingStore(new FakeGateway());
    store.setTool('ray');
    store.setPrefs({ cursor: 'dot' });
    expect(store.get().tool).toBeNull();
    store.setTool('ray');
    store.toolDone();
    expect(store.get().tool).toBeNull();
  });

  it('starts from the defaults when what was kept is unreadable', () => {
    stored.set(DRAWING_TOOLBAR_KEY, '{"cursor":"laser","magnet":7,"lineTool":"fib"}');
    expect(new DrawingStore(new FakeGateway()).get().prefs).toEqual(DEFAULT_TOOLBAR);
    expect(sanitizeToolbar(null)).toEqual(DEFAULT_TOOLBAR);
  });
});

describe('the Hide button’s modes (D3c3)', () => {
  it('hides drawings at first, off, and reads D1’s Hide all drawings as Hide drawings, on', () => {
    expect(DEFAULT_TOOLBAR).toMatchObject({ hideMode: 'drawings', hideOn: false });
    expect(sanitizeToolbar({ hideAll: true })).toMatchObject({
      hideMode: 'drawings',
      hideOn: true,
    });
    expect(sanitizeToolbar({ hideAll: false })).toMatchObject({ hideOn: false });
    expect(sanitizeToolbar({ hideMode: 'positions', hideOn: 'yes' })).toMatchObject({
      hideMode: 'drawings',
      hideOn: false,
    });
    expect(sanitizeToolbar({ hideMode: 'all', hideOn: true, hideAll: false })).toMatchObject({
      hideMode: 'all',
      hideOn: true,
    });
  });

  it('hides what each mode names: the drawings, the indicators, or both', () => {
    const cases = [
      ['drawings', true, false],
      ['indicators', false, true],
      ['all', true, true],
    ] as const;
    for (const [hideMode, drawings, indicators] of cases) {
      const on = { hideMode, hideOn: true };
      expect([hideMode, drawingsHidden(on), indicatorsHidden(on)]).toEqual([
        hideMode,
        drawings,
        indicators,
      ]);
      const off = { hideMode, hideOn: false };
      expect([drawingsHidden(off), indicatorsHidden(off)]).toEqual([false, false]);
    }
  });

  it('hides at once from the menu, the button then showing and hiding that, kept in this browser', () => {
    const store = new DrawingStore(new FakeGateway());
    store.hide('indicators');
    expect(store.get().prefs).toMatchObject({ hideMode: 'indicators', hideOn: true });
    store.toggleHide();
    expect(store.get().prefs).toMatchObject({ hideMode: 'indicators', hideOn: false });
    store.toggleHide();
    expect(new DrawingStore(new FakeGateway()).get().prefs).toMatchObject({
      hideMode: 'indicators',
      hideOn: true,
    });
  });

  it('brings the drawings back when one is drawn, cloned or pasted, not when one moves', async () => {
    const store = storeOf(new FakeGateway());
    await ready(store);
    store.edit([line('a')]);
    store.hide('drawings');
    store.edit([
      {
        ...line('a'),
        points: [
          { time: 1_700_000_000, price: 3 },
          { time: 1_700_003_600, price: 2 },
        ],
      },
    ]);
    expect(store.get().prefs.hideOn).toBe(true);
    store.edit([...store.get().drawings, line('b')]);
    expect(store.get().prefs.hideOn).toBe(false);
    store.hide('all');
    store.clone(['a']);
    expect(store.get().prefs.hideOn).toBe(false);
    store.copy(['a']);
    store.hide('drawings');
    store.paste();
    expect(store.get().prefs.hideOn).toBe(false);
  });

  it('leaves the indicators hidden when a drawing is made', async () => {
    const store = storeOf(new FakeGateway());
    await ready(store);
    store.hide('indicators');
    store.edit([line('a')]);
    expect(store.get().prefs).toMatchObject({ hideMode: 'indicators', hideOn: true });
  });

  it('brings the indicators back when one is added (provisional §11), not the drawings', () => {
    try {
      drawingStore.hide('indicators');
      indicatorStore.add('rsi');
      expect(drawingStore.get().prefs.hideOn).toBe(false);
      drawingStore.hide('drawings');
      indicatorStore.add('volume');
      expect(drawingStore.get().prefs.hideOn).toBe(true);
    } finally {
      clearIndicators();
      drawingStore.setPrefs({ hideMode: 'drawings', hideOn: false });
    }
  });

  it('leaves them hidden when undo brings one back (§4.52)', () => {
    try {
      indicatorStore.add('rsi');
      drawingStore.removeIndicators(['rsi-1']);
      expect(indicatorStore.get().list).toEqual([]);
      drawingStore.hide('indicators');
      drawingStore.undo();
      expect(indicatorStore.get().list.map(({ id }) => id)).toEqual(['rsi-1']);
      expect(drawingStore.get().prefs.hideOn).toBe(true);
      // Taken off by redo: still not for good.
      drawingStore.redo();
      expect(drawingStore.holds('rsi-1')).toBe(true);
      expect(indicatorStore.get()).toMatchObject({ list: [], removed: ['rsi-1'] });
      drawingStore.undo();
    } finally {
      clearIndicators();
      drawingStore.setPrefs({ hideMode: 'drawings', hideOn: false });
    }
  });
});

describe('“Manage layout drawings” in the store (D3c3)', () => {
  it('lists every symbol once the saves asked for are made, what was just drawn in it', async () => {
    const gateway = new FakeGateway();
    gateway.held.set('BINANCE:BTCUSDT', [line('x')]);
    const store = storeOf(gateway);
    await ready(store);
    gateway.holdSaves = true;
    store.edit([line('a')]);
    const listing = store.layout();
    await settle();
    gateway.finishSave();
    const { symbols } = await listing;
    expect(symbols.map((item) => [item.symbol, item.drawings.map((d) => d.id)])).toEqual([
      ['BINANCE:BTCUSDT', ['x']],
      ['BINANCE:XRPUSDT', ['a']],
    ]);
  });

  it('removes the chart’s own drawings as an edit that undo brings back', async () => {
    const gateway = new FakeGateway();
    gateway.held.set('BINANCE:XRPUSDT', [line('a'), line('b'), line('c')]);
    const store = storeOf(gateway);
    await ready(store);
    await store.removeOn('binance:xrpusdt', ['b']);
    expect(store.get().drawings.map((d) => d.id)).toEqual(['a', 'c']);
    expect(gateway.held.get('BINANCE:XRPUSDT')?.map((d) => d.id)).toEqual(['a', 'c']);
    expect(gateway.removals).toEqual([]);
    store.undo();
    expect(store.get().drawings.map((d) => d.id)).toEqual(['a', 'b', 'c']);
    await store.removeOn('BINANCE:XRPUSDT', null);
    expect(store.get().drawings).toEqual([]);
    await store.whenSaved();
    expect(gateway.held.get('BINANCE:XRPUSDT')).toEqual([]);
  });

  it('removes another symbol’s at the gateway once its save on the way is made', async () => {
    const gateway = new FakeGateway();
    const store = storeOf(gateway);
    await ready(store);
    gateway.holdSaves = true;
    store.edit([line('a'), line('b')]);
    await ready(store, 'BINANCE:BTCUSDT');
    const removing = store.removeOn('BINANCE:XRPUSDT', ['a']);
    await settle();
    expect(gateway.removals).toEqual([]);
    gateway.finishSave();
    await removing;
    expect(gateway.removals).toEqual([['BINANCE:XRPUSDT', ['a']]]);
    expect(gateway.held.get('BINANCE:XRPUSDT')?.map((d) => d.id)).toEqual(['b']);
  });

  it('takes them out of another symbol’s list whose save failed, so trying again can’t bring them back', async () => {
    const gateway = new FakeGateway();
    const later = new FakeLater();
    const store = storeOf(gateway, () => new Set(), later);
    await ready(store);
    gateway.failSaves = true;
    store.edit([line('a'), line('b')]);
    await store.whenSaved();
    await ready(store, 'BINANCE:BTCUSDT');
    gateway.failSaves = false;
    await store.removeOn('BINANCE:XRPUSDT', null);
    later.run();
    await store.whenSaved();
    expect(gateway.held.get('BINANCE:XRPUSDT')).toEqual([]);
  });
});

describe('typing on the chart (D5a)', () => {
  const SYMBOL = 'BINANCE:XRPUSDT';
  const at = { time: 1_700_000_000, price: 1 };
  const text = (id: string): Drawing => newDrawing(id, 'text', [at]);
  const box = (id: string): Drawing =>
    newDrawing(id, 'rectangle', [at, { time: 1_700_003_600, price: 2 }]);
  const textOf = (store: DrawingStore, id: string) =>
    store.get().drawings.find((drawing) => drawing.id === id)?.style.text.value;

  it('shows a new Text as it’s typed, saved and one undo step once typing ends', async () => {
    const gateway = new FakeGateway();
    const store = storeOf(gateway);
    await ready(store);
    store.edit([line('a')]);
    await store.whenSaved();
    const saves = gateway.saves.length;
    store.beginTyping('t', text('t'));
    expect(store.get().typing).toBe('t');
    store.typed('t', 'H');
    store.typed('t', 'Hi');
    expect(textOf(store, 't')).toBe('Hi');
    await store.whenSaved();
    expect(gateway.saves).toHaveLength(saves);
    store.endTyping();
    expect(store.get().typing).toBeNull();
    await store.whenSaved();
    const held = gateway.held.get(SYMBOL);
    expect(held?.map((drawing) => drawing.id)).toEqual(['a', 't']);
    expect(held?.[1]?.style.text.value).toBe('Hi');
    store.undo();
    expect(store.get().drawings.map((drawing) => drawing.id)).toEqual(['a']);
    store.redo();
    expect(textOf(store, 't')).toBe('Hi');
  });

  it('leaves nothing of a new Text never typed in: no step, nothing saved, gone once not selected', async () => {
    const gateway = new FakeGateway();
    const store = storeOf(gateway);
    await ready(store);
    store.beginTyping('t', text('t'));
    store.setSelection(['t']);
    store.endTyping();
    // Still there while it's selected, for its toolbar, menu and settings.
    expect(store.get().drawings.map((drawing) => drawing.id)).toEqual(['t']);
    store.updateMany(['t'], (drawing) => ({
      ...drawing,
      style: { ...drawing.style, text: { ...drawing.style.text, color: '#F23645' } },
    }));
    expect(store.get().canUndo).toBe(false);
    await store.whenSaved();
    expect(gateway.saves).toEqual([]);
    store.setSelection([]);
    expect(store.get().drawings).toEqual([]);
    expect(store.get().canUndo).toBe(false);
  });

  it('saves a Text left with only spaces as none, and drops it once it’s let go', async () => {
    const gateway = new FakeGateway();
    const store = storeOf(gateway);
    await ready(store);
    store.edit([line('a')]);
    store.beginTyping('t', text('t'));
    store.typed('t', ' \n ');
    store.endTyping();
    expect(store.get().drawings.map((drawing) => drawing.id)).toEqual(['a']);
    await store.whenSaved();
    expect(gateway.held.get(SYMBOL)?.map((drawing) => drawing.id)).toEqual(['a']);
    store.undo();
    expect(store.get().drawings).toEqual([]);
  });

  it('keeps what’s typed in a drawing already there, the floating toolbar’s changes in the same step', async () => {
    const store = storeOf(new FakeGateway());
    await ready(store);
    store.edit([box('r')]);
    const before = store.get().drawings;
    store.beginTyping('r', null);
    store.typed('r', 'Look');
    store.updateMany(['r'], (drawing) => ({
      ...drawing,
      style: { ...drawing.style, color: '#F23645' },
    }));
    store.typed('r', 'Look first');
    store.endTyping();
    const typed = store.get().drawings[0];
    expect([typed?.style.text.value, typed?.style.color]).toEqual(['Look first', '#F23645']);
    store.undo();
    expect(store.get().drawings).toBe(before);
    store.redo();
    expect(textOf(store, 'r')).toBe('Look first');
  });

  it('makes no step when typing changes nothing, and ends it before an undo or another symbol', async () => {
    const gateway = new FakeGateway();
    const store = storeOf(gateway);
    await ready(store);
    store.edit([box('r')]);
    store.beginTyping('r', null);
    store.endTyping();
    store.undo();
    expect(store.get().drawings).toEqual([]);
    store.redo();
    store.beginTyping('r', null);
    store.typed('r', 'x');
    store.undo();
    expect([store.get().typing, textOf(store, 'r')]).toEqual([null, '']);
    store.beginTyping('r', null);
    store.typed('r', 'y');
    await ready(store, 'BINANCE:BTCUSDT');
    expect(store.get().typing).toBeNull();
    await store.whenSaved();
    expect(gateway.held.get(SYMBOL)?.[0]?.style.text.value).toBe('y');
  });

  it('types in a Text placed before the symbol’s drawings came, one step on them once they do', async () => {
    const gateway = new FakeGateway();
    gateway.held.set(SYMBOL, [line('a')]);
    gateway.hold = true;
    const store = storeOf(gateway);
    store.setSymbol(SYMBOL);
    store.beginTyping('t', text('t'));
    store.typed('t', 'Early');
    gateway.answer();
    await settle();
    expect(store.get().drawings.map((drawing) => drawing.id)).toEqual(['a', 't']);
    expect(store.get().typing).toBe('t');
    store.typed('t', 'Early bird');
    store.endTyping();
    await store.whenSaved();
    expect(gateway.held.get(SYMBOL)?.[1]?.style.text.value).toBe('Early bird');
    store.undo();
    expect(store.get().drawings.map((drawing) => drawing.id)).toEqual(['a']);
  });

  it('ignores text for a drawing not typed in, and typing in a drawing that isn’t there', async () => {
    const store = storeOf(new FakeGateway());
    await ready(store);
    store.edit([box('r')]);
    store.typed('r', 'nope');
    expect(textOf(store, 'r')).toBe('');
    store.beginTyping('missing', null);
    expect(store.get().typing).toBeNull();
  });

  it('remembers the Text as the Annotation group’s choice', () => {
    const store = new DrawingStore(new FakeGateway());
    expect(store.get().prefs.annotationTool).toBe('text');
    store.setTool('text');
    expect(new DrawingStore(new FakeGateway()).get().prefs.annotationTool).toBe('text');
    expect(sanitizeToolbar({ annotationTool: 'ray' }).annotationTool).toBe('text');
  });
});

describe('the notes typed on the chart (D5b)', () => {
  const SYMBOL = 'BINANCE:XRPUSDT';
  const make = (id: string, tool: DrawingTool, value: string | null = null): Drawing => {
    const points = Array.from({ length: TOOL_POINTS[tool] }, (_, i) => ({
      time: 1_700_000_000 + i * 3600,
      price: 1 + i,
    }));
    const drawing = newDrawing(id, tool, points);
    if (value === null) return drawing;
    return { ...drawing, style: { ...drawing.style, text: { ...drawing.style.text, value } } };
  };

  it('leaves nothing of a new Note, Callout or Comment left with no text, as of a Text', async () => {
    for (const tool of ['note', 'callout', 'comment'] as const) {
      const gateway = new FakeGateway();
      const store = storeOf(gateway);
      await ready(store);
      store.beginTyping('n', make('n', tool, ''));
      store.typed('n', ' ');
      store.endTyping();
      expect(store.get().drawings, tool).toEqual([]);
      expect(store.get().canUndo, tool).toBe(false);
      await store.whenSaved();
      expect(gateway.saves, tool).toEqual([]);
    }
  });

  it('keeps a new Comment with its “Text”, and a Note typed in', async () => {
    const gateway = new FakeGateway();
    const store = storeOf(gateway);
    await ready(store);
    store.beginTyping('c', make('c', 'comment'));
    store.endTyping();
    store.beginTyping('n', make('n', 'note', ''));
    store.typed('n', 'Hello there!');
    store.endTyping();
    await store.whenSaved();
    const held = gateway.held.get(SYMBOL);
    expect(held?.map((drawing) => [drawing.id, drawing.style.text.value])).toEqual([
      ['c', 'Text'],
      ['n', 'Hello there!'],
    ]);
  });

  it('keeps a Pin, a Price note, a Price label and a Flag mark with no text', async () => {
    const gateway = new FakeGateway();
    const store = storeOf(gateway);
    await ready(store);
    const tools = ['pin', 'price-note', 'price-label', 'flag-mark'] as const;
    store.edit(tools.map((tool) => make(tool, tool)));
    store.setSelection([]);
    expect(store.get().drawings.map((drawing) => drawing.id)).toEqual([...tools]);
    await store.whenSaved();
    expect(gateway.held.get(SYMBOL)?.map((drawing) => drawing.id)).toEqual([...tools]);
  });
});

describe('a Fib tool’s levels typed on (D7a)', () => {
  const SYMBOL = 'BINANCE:XRPUSDT';
  const at = { time: 1_700_000_000, price: 1 };
  const to = { time: 1_700_003_600, price: 2 };
  const fib = (id = 'f'): Drawing => newDrawing(id, 'fib-retracement', [at, to]);
  const texts = (store: DrawingStore) =>
    store.get().drawings[0]?.style.levels.map((level) => level.text);

  it('takes what’s typed on its level alone, one undo step, then saves', async () => {
    const gateway = new FakeGateway();
    const store = storeOf(gateway);
    await ready(store);
    store.edit([fib()]);
    store.beginTyping('f', null, { level: 2 });
    expect(store.get().typingLevel).toBe(2);
    store.typed('f', 'Entry');
    store.typed('f', 'Entry zone');
    expect(texts(store)?.slice(0, 4)).toEqual(['', '', 'Entry zone', '']);
    // The levels' text alone: the drawing's own stays empty.
    expect(store.get().drawings[0]?.style.text.value).toBe('');
    store.endTyping();
    expect(store.get().typingLevel).toBeNull();
    await store.whenSaved();
    expect(gateway.held.get(SYMBOL)?.[0]?.style.levels[2]?.text).toBe('Entry zone');
    store.undo();
    expect(texts(store)?.every((text) => text === '')).toBe(true);
    store.redo();
    expect(texts(store)?.[2]).toBe('Entry zone');
  });

  it('keeps it to one line of 50 characters, as TradingView’s blog says', async () => {
    const store = storeOf(new FakeGateway());
    await ready(store);
    store.edit([fib()]);
    store.beginTyping('f', null, { level: 0 });
    store.typed('f', 'Stop\nhere');
    expect(texts(store)?.[0]).toBe('Stop here');
    store.typed('f', 'x'.repeat(60));
    expect(texts(store)?.[0]).toBe('x'.repeat(50));
  });

  it('types on no level of a channel or of another drawing', async () => {
    const store = storeOf(new FakeGateway());
    await ready(store);
    store.edit([newDrawing('r', 'rectangle', [at, to])]);
    store.beginTyping('r', null, { level: 1 });
    expect(store.get().typingLevel).toBeNull();
    store.typed('r', 'Zone');
    expect(store.get().drawings[0]?.style.text.value).toBe('Zone');
    // A level the drawing doesn't have takes nothing.
    store.edit([fib()]);
    store.beginTyping('f', null, { level: 99 });
    const before = store.get().drawings;
    store.typed('f', 'Nowhere');
    expect(store.get().drawings).toBe(before);
  });
});

describe('a Table typed in, and its rows and columns (D5c)', () => {
  const SYMBOL = 'BINANCE:XRPUSDT';
  const at = { time: 1_700_000_000, price: 1 };
  /** A 3 × 3 Table, A to I row by row. */
  const lettered = (id = 'g'): Drawing => {
    const drawing = newDrawing(id, 'table', [at]);
    const table = drawing.table as NonNullable<Drawing['table']>;
    return {
      ...drawing,
      table: {
        ...table,
        cells: [
          ['A', 'B', 'C'],
          ['D', 'E', 'F'],
          ['G', 'H', 'I'],
        ],
      },
    };
  };
  const cellsOf = (store: DrawingStore, id = 'g') =>
    store.get().drawings.find((drawing) => drawing.id === id)?.table?.cells;

  it('types in the cell picked, Tab going on in another in the same undo step, then saves', async () => {
    const gateway = new FakeGateway();
    const store = storeOf(gateway);
    await ready(store);
    store.edit([newDrawing('g', 'table', [at])]);
    store.beginTyping('g', null, { cell: { row: 0, column: 0 } });
    expect(store.get().typingCell).toEqual({ row: 0, column: 0 });
    store.typed('g', 'Entry');
    store.typeInCell({ row: 0, column: 1 });
    expect(store.get().typingCell).toEqual({ row: 0, column: 1 });
    store.typed('g', 'Exit');
    expect(cellsOf(store)?.[0]).toEqual(['Entry', 'Exit', '']);
    // The cells' text alone: the drawing's own text stays empty.
    expect(store.get().drawings[0]?.style.text.value).toBe('');
    store.endTyping();
    expect(store.get().typingCell).toBeNull();
    await store.whenSaved();
    expect(gateway.held.get(SYMBOL)?.[0]?.table?.cells[0]).toEqual(['Entry', 'Exit', '']);
    store.undo();
    expect(cellsOf(store)?.[0]).toEqual(['', '', '']);
    store.redo();
    expect(cellsOf(store)?.[0]).toEqual(['Entry', 'Exit', '']);
  });

  it('types in another drawing’s own text when given a cell, and moves no cell without a Table', async () => {
    const store = storeOf(new FakeGateway());
    await ready(store);
    store.edit([newDrawing('r', 'rectangle', [at, { time: 1_700_003_600, price: 2 }])]);
    store.beginTyping('r', null, { cell: { row: 0, column: 0 } });
    expect(store.get().typingCell).toBeNull();
    store.typeInCell({ row: 1, column: 1 });
    expect(store.get().typingCell).toBeNull();
    store.typed('r', 'Zone');
    expect(store.get().drawings[0]?.style.text.value).toBe('Zone');
  });

  it('adds a row below the cell and a column right of it, at the end with none, each one step', async () => {
    const store = storeOf(new FakeGateway());
    await ready(store);
    store.edit([lettered()]);
    const before = store.get().drawings;
    store.addTableLine('g', 'row', { row: 0, column: 0 });
    expect(cellsOf(store)).toEqual([
      ['A', 'B', 'C'],
      ['', '', ''],
      ['D', 'E', 'F'],
      ['G', 'H', 'I'],
    ]);
    store.addTableLine('g', 'column', null);
    expect(cellsOf(store)?.[0]).toEqual(['A', 'B', 'C', '']);
    expect(store.get().drawings[0]?.table?.widths).toHaveLength(4);
    store.undo();
    expect(cellsOf(store)?.[0]).toEqual(['A', 'B', 'C']);
    store.undo();
    expect(store.get().drawings).toBe(before);
  });

  it('removes the cell’s row or column, never the last one', async () => {
    const store = storeOf(new FakeGateway());
    await ready(store);
    store.edit([lettered()]);
    store.removeTableLine('g', 'row', { row: 1, column: 1 });
    expect(cellsOf(store)).toEqual([
      ['A', 'B', 'C'],
      ['G', 'H', 'I'],
    ]);
    store.removeTableLine('g', 'column', { row: 0, column: 0 });
    expect(cellsOf(store)).toEqual([
      ['B', 'C'],
      ['H', 'I'],
    ]);
    store.removeTableLine('g', 'row', { row: 0, column: 0 });
    store.removeTableLine('g', 'column', { row: 0, column: 0 });
    expect(cellsOf(store)).toEqual([['I']]);
    const one = store.get().drawings;
    store.removeTableLine('g', 'row', { row: 0, column: 0 });
    store.removeTableLine('g', 'column', { row: 0, column: 0 });
    expect(store.get().drawings).toBe(one);
  });

  it('ends typing before a row goes, what was typed a step of its own', async () => {
    const store = storeOf(new FakeGateway());
    await ready(store);
    store.edit([lettered()]);
    store.beginTyping('g', null, { cell: { row: 1, column: 1 } });
    store.typed('g', 'E2');
    store.removeTableLine('g', 'row', { row: 1, column: 1 });
    expect(store.get().typing).toBeNull();
    expect(cellsOf(store)?.map((row) => row.join(''))).toEqual(['ABC', 'GHI']);
    store.undo();
    expect(cellsOf(store)?.[1]).toEqual(['D', 'E2', 'F']);
    store.undo();
    expect(cellsOf(store)?.[1]).toEqual(['D', 'E', 'F']);
  });

  it('adds and removes nothing while the table is locked', async () => {
    const store = storeOf(new FakeGateway());
    await ready(store);
    store.edit([{ ...lettered(), locked: true }]);
    const locked = store.get().drawings;
    store.addTableLine('g', 'row', null);
    store.addTableLine('g', 'column', { row: 0, column: 0 });
    store.removeTableLine('g', 'row', { row: 0, column: 0 });
    expect(store.get().drawings).toBe(locked);
    expect(store.get().canUndo).toBe(true);
    store.undo();
    expect(store.get().drawings).toEqual([]);
  });

  it('leaves nothing of a new Signpost left with no text, and keeps a Table with none', async () => {
    const gateway = new FakeGateway();
    const store = storeOf(gateway);
    await ready(store);
    store.beginTyping('s', newDrawing('s', 'signpost', [at]));
    store.typed('s', ' ');
    store.endTyping();
    expect(store.get().drawings).toEqual([]);
    expect(store.get().canUndo).toBe(false);
    store.beginTyping('t', newDrawing('t', 'signpost', [at]));
    store.typed('t', 'Buy the dip');
    store.endTyping();
    store.edit([...store.get().drawings, newDrawing('g', 'table', [at])]);
    store.setSelection([]);
    await store.whenSaved();
    expect(gateway.held.get(SYMBOL)?.map((drawing) => drawing.id)).toEqual(['t', 'g']);
  });
});

describe('the Icons panel’s picks (D5d1)', () => {
  it('takes up the Emoji tool with the emoji picked, first in Recently used, kept in this browser', () => {
    const store = new DrawingStore(new FakeGateway());
    expect(store.get().prefs).toMatchObject({
      iconTool: 'emoji',
      emoji: DEFAULT_EMOJI,
      icon: DEFAULT_ICON,
      recentEmojis: [],
      recentIcons: [],
      iconsTab: 'emojis',
    });
    store.pickEmoji('🚀');
    store.pickEmoji('😂');
    store.pickEmoji('🚀');
    expect(store.get().tool).toBe('emoji');
    expect(store.get().prefs).toMatchObject({
      iconTool: 'emoji',
      emoji: '🚀',
      recentEmojis: ['🚀', '😂'],
    });
    const again = new DrawingStore(new FakeGateway()).get();
    expect(again.prefs).toMatchObject({ emoji: '🚀', recentEmojis: ['🚀', '😂'] });
    expect(again.tool).toBeNull();
  });

  it('takes up the Icon tool with the icon picked, the group’s button then placing icons', () => {
    const store = new DrawingStore(new FakeGateway());
    store.pickIcon(0xf062);
    store.pickIcon(0xf061);
    expect(store.get().tool).toBe('icon');
    expect(store.get().prefs).toMatchObject({
      iconTool: 'icon',
      icon: 0xf061,
      recentIcons: [0xf061, 0xf062],
      // The emojis' own are as they were.
      emoji: DEFAULT_EMOJI,
      recentEmojis: [],
    });
    store.toolDone();
    expect(new DrawingStore(new FakeGateway()).get().prefs.iconTool).toBe('icon');
    // The tool taken from elsewhere (a favorite, a shortcut) is the group's choice too.
    store.setTool('emoji');
    expect(store.get().prefs.iconTool).toBe('emoji');
  });

  it('takes nothing that isn’t in the panel', () => {
    const store = new DrawingStore(new FakeGateway());
    const before = store.get();
    store.pickEmoji('a');
    store.pickEmoji('🙂🙂');
    store.pickIcon(0xf000 - 1);
    store.pickIcon(Number.NaN);
    store.rememberEmoji('x');
    expect(store.get()).toBe(before);
  });

  it(`keeps a row of Recently used, ${RECENT_LIMIT}, the latest first`, () => {
    const store = new DrawingStore(new FakeGateway());
    const emojis = ['😀', '😃', '😄', '😁', '😆', '😅', '🤣', '😂', '🙂', '🙃', '😉'];
    for (const emoji of emojis) store.pickEmoji(emoji);
    expect(store.get().prefs.recentEmojis).toEqual(emojis.slice(-RECENT_LIMIT).reverse());
    expect(usedFirst([1, 2, 3], 2)).toEqual([2, 1, 3]);
    expect(usedFirst([1, 2, 3], 4)).toEqual([4, 1, 2, 3]);
    expect(usedFirst([...Array(RECENT_LIMIT).keys()], 99)).toHaveLength(RECENT_LIMIT);
  });

  it('puts a Signpost pin’s emoji first in Recently used, taking up no tool', () => {
    const store = new DrawingStore(new FakeGateway());
    store.pickEmoji('😂');
    store.toolDone();
    store.rememberEmoji('🚀');
    expect(store.get().tool).toBeNull();
    expect(store.get().prefs).toMatchObject({ emoji: '😂', recentEmojis: ['🚀', '😂'] });
  });

  it('reads what was kept for the panel, leaving out what it doesn’t know', () => {
    expect(
      sanitizeToolbar({
        iconTool: 'ray',
        emoji: 'x',
        icon: 7,
        recentEmojis: ['🚀', 'x', '🚀', 3, '😂'],
        recentIcons: [0xf118, 'f118', 0xf118, 1],
        iconsTab: 'stickers',
      }),
    ).toMatchObject({
      iconTool: 'emoji',
      emoji: DEFAULT_EMOJI,
      icon: DEFAULT_ICON,
      recentEmojis: ['🚀', '😂'],
      recentIcons: [0xf118],
      iconsTab: 'emojis',
    });
    expect(
      sanitizeToolbar({ iconTool: 'icon', emoji: '🚀', icon: 0xf062, iconsTab: 'icons' }),
    ).toMatchObject({ iconTool: 'icon', emoji: '🚀', icon: 0xf062, iconsTab: 'icons' });
    expect(sanitizeToolbar({ recentEmojis: 'nope', recentIcons: {} })).toMatchObject({
      recentEmojis: [],
      recentIcons: [],
    });
    const long = sanitizeToolbar({ recentIcons: [0xf053, 0xf054, 0xf060, 0xf061, 0xf062] });
    expect(long.recentIcons).toEqual([0xf053, 0xf054, 0xf060, 0xf061, 0xf062]);
  });
});

describe('Measure and Zoom In on the left toolbar (D6a)', () => {
  it('puts the tool held down for the ruler or the magnifier, and either down for a tool', async () => {
    const store = storeOf(new FakeGateway());
    await ready(store);
    store.setTool('trend-line');
    store.setMode('measure');
    expect(store.get()).toMatchObject({ tool: null, mode: 'measure' });
    store.setMode('zoom');
    expect(store.get().mode).toBe('zoom');
    store.setTool('rectangle');
    expect(store.get()).toMatchObject({ tool: 'rectangle', mode: null });
    store.setMode('measure');
    store.setPrefs({ cursor: 'dot' });
    expect(store.get()).toMatchObject({ tool: null, mode: null });
    // Other choices leave the ruler on.
    store.setMode('measure');
    store.setPrefs({ magnetOn: true });
    expect(store.get().mode).toBe('measure');
    store.setTool('image');
    expect(store.get()).toMatchObject({ mode: null, imageDialog: true });
  });

  it('asks the chart to let a measurement go only while there is one', async () => {
    const store = storeOf(new FakeGateway());
    await ready(store);
    store.endMeasure();
    expect(store.get().endMeasureAsked).toBe(0);
    store.setMeasure('measuring');
    store.endMeasure();
    expect(store.get()).toMatchObject({ measure: 'measuring', endMeasureAsked: 1 });
    store.setMeasure(null);
    expect(store.get().measure).toBeNull();
  });

  it('asks the chart to zoom out only while there is a view to go back to', async () => {
    const store = storeOf(new FakeGateway());
    await ready(store);
    store.zoomOut();
    expect(store.get().zoomOutAsked).toBe(0);
    store.setZoomSteps(2);
    store.zoomOut();
    expect(store.get()).toMatchObject({ zoomSteps: 2, zoomOutAsked: 1 });
  });
});
