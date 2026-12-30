import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  BARS_PLACE,
  type Drawing,
  type DrawingTool,
  MAX_DRAWINGS_PER_SYMBOL,
  newDrawing,
  newDrawingId,
  OLDER,
  parseLayoutDrawings,
  parseSymbolDrawings,
  TOOL_NAMES,
  TOOL_POINTS,
} from '@tradingnerd/core';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MarketError } from '../src/market/types.ts';
import { DRAWINGS_BODY_LIMIT, registerDrawingRoutes } from '../src/routes/drawings.ts';
import { DrawingsStore } from '../src/storage/DrawingsStore.ts';
import { JsonFile } from '../src/storage/jsonFile.ts';

/**
 * The user's drawings, kept by the gateway per symbol in data/drawings.json (docs/SPEC.md §5.27).
 */

const freshDir = () => join(mkdtempSync(join(tmpdir(), 'tradingnerd-drawings-')), 'data');

const line = (id: string, price = 1.5): Drawing =>
  newDrawing(id, 'trend-line', [
    { time: 1_700_000_000, price },
    { time: 1_700_086_400, price: price + 0.2 },
  ]);

/** The clock the stores are given: each drawing saved new or changed is stamped with it (D3c3). */
const NOW = Date.UTC(2026, 10, 29, 9, 0);
const at = (dataDir: string, onWarning?: (message: string) => void, now = () => NOW) =>
  new DrawingsStore(dataDir, onWarning, now);
/** A drawing as a save keeps it: last changed at NOW. */
const saved = (drawing: Drawing, modified = NOW): Drawing => ({ ...drawing, modified });

const fileOf = (dataDir: string) =>
  JSON.parse(readFileSync(join(dataDir, 'drawings.json'), 'utf8')) as {
    version: number;
    symbols: Record<string, Drawing[]>;
  };

describe('drawings, kept in data/drawings.json', () => {
  it('serves none for a symbol that has none, before any file exists', async () => {
    const store = at(freshDir());
    expect(await store.get('BINANCE:XRPUSDT')).toEqual({ symbol: 'BINANCE:XRPUSDT', drawings: [] });
  });

  it('keeps a symbol’s drawings by its name, case aside, and serves them back', async () => {
    const dataDir = freshDir();
    const store = at(dataDir);
    const stored = await store.put({ symbol: 'binance:xrpusdt', drawings: [line('a')] });
    expect(stored.symbol).toBe('BINANCE:XRPUSDT');
    expect(fileOf(dataDir)).toEqual({
      version: 1,
      curvesThrough: true,
      symbols: { 'BINANCE:XRPUSDT': [saved(line('a'))] },
    });
    // A fresh gateway reads the file.
    expect((await at(dataDir).get('Binance:XRPUSDT')).drawings).toEqual([saved(line('a'))]);
  });

  it('keeps each drawing’s groups, a group’s drawings together where its frontmost is (D3c2)', async () => {
    const dataDir = freshDir();
    const store = at(dataDir);
    const group = { id: 'g1', name: 'Levels' };
    const stored = await store.put({
      symbol: 'A:B',
      drawings: [{ ...line('a'), groups: [group] }, line('x'), { ...line('b'), groups: [group] }],
    });
    expect(stored.drawings.map((d) => [d.id, d.groups])).toEqual([
      ['x', []],
      ['a', [group]],
      ['b', [group]],
    ]);
    expect(fileOf(dataDir).symbols['A:B']?.map((d) => d.id)).toEqual(['x', 'a', 'b']);
    expect((await at(dataDir).get('A:B')).drawings[2]?.groups).toEqual([group]);
  });

  it('turns an older file’s curves’ control points into points on them, once (D4b)', async () => {
    const dataDir = freshDir();
    await at(dataDir).put({ symbol: 'A:B', drawings: [line('x')] });
    // Written by protocol 20: a curve's third point and a double curve's last two were Bézier
    // control points, and the file says nothing of it.
    const t = (day: number) => 1_700_000_000 + day * 86_400;
    const curve = newDrawing('c', 'curve', [
      { time: t(0), price: 1 },
      { time: t(4), price: 1 },
      { time: t(2), price: 3 },
    ]);
    const double = newDrawing('d', 'double-curve', [
      { time: t(0), price: 1 },
      { time: t(3), price: 1 },
      { time: t(1), price: 4 },
      { time: t(2), price: -2 },
    ]);
    writeFileSync(
      join(dataDir, 'drawings.json'),
      JSON.stringify({ version: 1, symbols: { 'A:B': [curve, double, line('a')] } }),
    );
    const store = at(dataDir);
    const [c, d, a] = (await store.get('A:B')).drawings as [Drawing, Drawing, Drawing];
    // The curve's middle: (start + 2 × control + end) / 4.
    expect(c.points[2]).toEqual({ time: t(2), price: 2 });
    // The double curve's a third and two thirds of the way along its cubic.
    expect(d.points[2]?.time).toBeCloseTo(t(1), 6);
    expect(d.points[2]?.price).toBeCloseTo((8 + 12 * 4 + 6 * -2 + 1) / 27, 9);
    expect(d.points[3]?.price).toBeCloseTo((1 + 6 * 4 + 12 * -2 + 8) / 27, 9);
    expect(a).toEqual({ ...line('a'), z: a.z });
    // Not a change of the user's: no time set. Saved, the file says its curves bend through
    // their points, and a fresh gateway reads them as they are.
    expect(c.modified).toBeNull();
    await store.put({ symbol: 'A:B', drawings: [c, d, a] });
    const file = fileOf(dataDir) as { curvesThrough?: boolean; symbols: Record<string, Drawing[]> };
    expect(file.curvesThrough).toBe(true);
    expect(file.symbols['A:B']?.[0]?.points[2]).toEqual({ time: t(2), price: 2 });
    expect(file.symbols['A:B']?.[0]?.modified).toBeNull();
    const again = (await at(dataDir).get('A:B')).drawings;
    expect(again[0]?.points[2]).toEqual({ time: t(2), price: 2 });
    expect(again[1]?.points).toEqual(d.points);
  });

  it('moves an older file’s drawings behind the candles, once, and saves their places (§4.46)', async () => {
    const dataDir = freshDir();
    await at(dataDir).put({ symbol: 'A:B', drawings: [line('x')] });
    // Written by protocol 32: no places, a flag for those under the bars.
    const older = (id: string, below: boolean, pane: string | null = null) => {
      const { z: _, ...rest } = line(id);
      return { ...rest, pane, below };
    };
    const symbols = {
      'A:B': [older('a', false), older('u', true), older('b', false), older('r', false, 'rsi-1')],
    };
    const file = { version: 1, curvesThrough: true, symbols };
    writeFileSync(join(dataDir, 'drawings.json'), JSON.stringify(file));
    const store = at(dataDir);
    const { drawings } = await store.get('A:B');
    const price = drawings.filter((d) => d.pane === null);
    expect(price.map((d) => d.id)).toEqual(['u', 'a', 'b']);
    expect(price.every((d) => d.z < BARS_PLACE && d.z > OLDER.indicator(0))).toBe(true);
    // An indicator pane's go behind its lines.
    expect(drawings.find((d) => d.id === 'r')?.z).toBeLessThan(OLDER.indicator(1_000));
    // Not a change of the user's: no time set. The next save keeps the places, one of them
    // brought over the candles since, and a fresh gateway reads them as they are.
    expect(drawings.every((d) => d.modified === null)).toBe(true);
    const raised = drawings.map((d) => (d.id === 'u' ? { ...d, z: 1 } : d));
    await store.put({ symbol: 'A:B', drawings: raised });
    const again = (await at(dataDir).get('A:B')).drawings;
    expect(again.filter((d) => d.pane === null).map((d) => d.id)).toEqual(['a', 'b', 'u']);
    expect(again.at(-1)?.z).toBe(1);
    expect(fileOf(dataDir).symbols['A:B']?.every((d) => !('below' in d))).toBe(true);
  });

  it('drops a symbol from the file when its last drawing goes', async () => {
    const dataDir = freshDir();
    const store = at(dataDir);
    await store.put({ symbol: 'A:B', drawings: [line('a')] });
    await store.put({ symbol: 'C:D', drawings: [line('b')] });
    await store.put({ symbol: 'A:B', drawings: [] });
    expect(Object.keys(fileOf(dataDir).symbols)).toEqual(['C:D']);
  });

  it('keeps both of two symbols saved at the same moment', async () => {
    const dataDir = freshDir();
    const store = at(dataDir);
    await Promise.all([
      store.put({ symbol: 'A:B', drawings: [line('a')] }),
      store.put({ symbol: 'C:D', drawings: [line('b')] }),
      store.put({ symbol: 'E:F', drawings: [line('c')] }),
    ]);
    expect(Object.keys(fileOf(dataDir).symbols).sort()).toEqual(['A:B', 'C:D', 'E:F']);
    expect(Object.keys((await at(dataDir).get('E:F')).drawings)).toHaveLength(1);
  });

  it('refuses drawings that aren’t valid, and leaves the file as it was', async () => {
    const dataDir = freshDir();
    const store = at(dataDir);
    await store.put({ symbol: 'A:B', drawings: [line('a')] });
    const bad = { ...line('b'), points: [] };
    await expect(store.put({ symbol: 'A:B', drawings: [bad] })).rejects.toBeInstanceOf(MarketError);
    await expect(store.get('')).rejects.toBeInstanceOf(MarketError);
    expect(fileOf(dataDir).symbols['A:B']).toEqual([saved(line('a'))]);
  });

  it('serves the drawings as stored when a save can’t be written', async () => {
    const dataDir = freshDir();
    const store = at(dataDir);
    await store.put({ symbol: 'A:B', drawings: [line('a')] });
    const write = vi
      .spyOn(JsonFile.prototype, 'write')
      .mockRejectedValueOnce(new Error('ENOSPC: no space left on device'));
    try {
      await expect(store.put({ symbol: 'A:B', drawings: [line('a'), line('b')] })).rejects.toThrow(
        'ENOSPC',
      );
    } finally {
      write.mockRestore();
    }
    expect((await store.get('A:B')).drawings).toEqual([saved(line('a'))]);
    // The next save builds on what's stored, not on the save that failed.
    await store.put({ symbol: 'C:D', drawings: [line('c')] });
    expect(fileOf(dataDir).symbols).toEqual({
      'A:B': [saved(line('a'))],
      'C:D': [saved(line('c'))],
    });
  });

  it('moves an unreadable file aside, says so, and starts with none', async () => {
    const dataDir = freshDir();
    await at(dataDir).put({ symbol: 'A:B', drawings: [line('a')] });
    writeFileSync(join(dataDir, 'drawings.json'), '{ broken');
    const warnings: string[] = [];
    const store = at(dataDir, (message) => warnings.push(message));
    expect((await store.get('A:B')).drawings).toEqual([]);
    expect(warnings).toHaveLength(1);
    expect(readdirSync(dataDir).some((name) => name.startsWith('drawings.json.invalid-'))).toBe(
      true,
    );
  });
});

describe('the drawings routes', () => {
  let app: FastifyInstance;
  let dataDir: string;
  beforeEach(async () => {
    dataDir = freshDir();
    app = Fastify();
    app.setErrorHandler((error, _request, reply) => {
      const code = error instanceof MarketError ? error.code : 'internal_error';
      reply.code(code === 'bad_request' ? 400 : 500).send({ error: code });
    });
    registerDrawingRoutes(app, at(dataDir));
    await app.ready();
  });
  afterEach(async () => {
    await app.close();
  });

  it('saves a symbol’s drawings and serves them back by its name', async () => {
    const put = await app.inject({
      method: 'PUT',
      url: '/api/drawings',
      payload: { symbol: 'BINANCE:XRPUSDT', drawings: [line('a')] },
    });
    expect(put.statusCode).toBe(200);
    expect(parseSymbolDrawings(put.json())).toEqual(put.json());
    const get = await app.inject({
      method: 'GET',
      url: `/api/drawings?symbol=${encodeURIComponent('BINANCE:XRPUSDT')}`,
    });
    expect(get.json()).toEqual({ symbol: 'BINANCE:XRPUSDT', drawings: [saved(line('a'))] });
  });

  it('answers 400 without a symbol or with drawings that aren’t valid', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/drawings' })).statusCode).toBe(400);
    const bad = await app.inject({
      method: 'PUT',
      url: '/api/drawings',
      payload: { symbol: 'A:B', drawings: [{ id: 'x' }] },
    });
    expect(bad.statusCode).toBe(400);
  });

  it('takes a symbol’s drawings, and a change to them, past the usual 1 MiB body limit', async () => {
    const drawings = Array.from({ length: 2_500 }, (_, i) => {
      const drawing = line(`d${i}`, 1 + i / 1000);
      drawing.style.text.value = 'x'.repeat(400);
      return drawing;
    });
    const payload = JSON.stringify({ symbol: 'A:B', drawings });
    expect(payload.length).toBeGreaterThan(1024 * 1024);
    const put = await app.inject({
      method: 'PUT',
      url: '/api/drawings',
      headers: { 'content-type': 'application/json' },
      payload,
    });
    expect(put.statusCode).toBe(200);
    expect(fileOf(dataDir).symbols['A:B']).toHaveLength(2_500);
    const patch = await app.inject({
      method: 'PATCH',
      url: '/api/drawings',
      payload: { symbol: 'C:D', drawings, removed: [] },
    });
    expect(patch.statusCode).toBe(200);
    expect(fileOf(dataDir).symbols['C:D']).toHaveLength(2_500);
  });
});

describe('a symbol with as many drawings as it can have', () => {
  /** What 5,000 new drawings of a tool come to, as they're saved. */
  const full = (tool: DrawingTool) => {
    const points = Array.from({ length: TOOL_POINTS[tool] }, (_, i) => ({
      time: 1_700_000_000 + i * 86_400,
      price: 79_658.12 + i,
    }));
    const drawing = saved(newDrawing(newDrawingId(), tool, points));
    return Buffer.byteLength(JSON.stringify(drawing)) * MAX_DRAWINGS_PER_SYMBOL;
  };
  const most = Math.max(...(Object.keys(TOOL_NAMES) as DrawingTool[]).map(full));

  it('fits the body limit whatever its tool, with room for later settings', () => {
    // D9b's four objects took 5,000 trend lines past the 16 MiB there was (30 December 2026).
    expect(full('trend-line')).toBeGreaterThan(16 * 1024 * 1024);
    expect(most).toBeLessThan(DRAWINGS_BODY_LIMIT * 0.75);
  });

  it('is saved: a body that large is taken', async () => {
    const dataDir = freshDir();
    const app = Fastify();
    registerDrawingRoutes(app, at(dataDir));
    // Padded with spaces to the size, so only the limit is tried.
    const payload = JSON.stringify({ symbol: 'A:B', drawings: [line('a')] }).padEnd(most, ' ');
    const headers = { 'content-type': 'application/json' };
    const put = await app.inject({ method: 'PUT', url: '/api/drawings', headers, payload });
    await app.close();
    expect(put.statusCode).toBe(200);
    expect(fileOf(dataDir).symbols['A:B']).toHaveLength(1);
  });
});

describe('dropping a removed indicator’s drawings from every symbol (item 159, D3c)', () => {
  const onPane = (id: string, pane: string): Drawing => ({ ...line(id), pane });

  it('drops them from every symbol, keeps the rest, and counts what went', async () => {
    const dataDir = freshDir();
    const store = at(dataDir);
    await store.put({ symbol: 'A:B', drawings: [line('a'), onPane('r1', 'rsi-1')] });
    await store.put({ symbol: 'C:D', drawings: [onPane('r2', 'rsi-1'), onPane('m', 'macd-1')] });
    await store.put({ symbol: 'E:F', drawings: [onPane('r3', 'rsi-1')] });
    expect(await store.dropPanes({ panes: ['rsi-1'] })).toEqual({ removed: 3 });
    const kept = fileOf(dataDir).symbols;
    expect(kept).toEqual({
      'A:B': [{ ...saved(line('a')), z: kept['A:B']?.[0]?.z }],
      'C:D': [{ ...saved(onPane('m', 'macd-1')), z: kept['C:D']?.[0]?.z }],
    });
  });

  it('writes nothing when there’s nothing to drop', async () => {
    const dataDir = freshDir();
    const store = at(dataDir);
    await store.put({ symbol: 'A:B', drawings: [line('a')] });
    const write = vi.spyOn(JsonFile.prototype, 'write');
    try {
      expect(await store.dropPanes({ panes: ['rsi-1'] })).toEqual({ removed: 0 });
      expect(write).not.toHaveBeenCalled();
    } finally {
      write.mockRestore();
    }
  });

  it('runs after the save before it, so a drawing saved just before is dropped too', async () => {
    const dataDir = freshDir();
    const store = at(dataDir);
    const saving = store.put({ symbol: 'A:B', drawings: [onPane('r1', 'rsi-1')] });
    const dropping = store.dropPanes({ panes: ['rsi-1'] });
    await Promise.all([saving, dropping]);
    expect(fileOf(dataDir).symbols).toEqual({});
  });

  it('refuses what isn’t a list of panes', async () => {
    const store = at(freshDir());
    for (const bad of [
      null,
      {},
      { panes: [] },
      { panes: [''] },
      { panes: 'rsi-1' },
      { panes: [7] },
    ]) {
      await expect(store.dropPanes(bad)).rejects.toBeInstanceOf(MarketError);
    }
  });

  it('is offered as POST /api/drawings/drop-panes', async () => {
    const dataDir = freshDir();
    const app = Fastify();
    app.setErrorHandler((error, _request, reply) => {
      reply.code(error instanceof MarketError ? 400 : 500).send({ error: 'x' });
    });
    const store = at(dataDir);
    registerDrawingRoutes(app, store);
    await app.ready();
    try {
      await store.put({ symbol: 'A:B', drawings: [onPane('r1', 'rsi-1'), line('a')] });
      const ok = await app.inject({
        method: 'POST',
        url: '/api/drawings/drop-panes',
        payload: { panes: ['rsi-1'] },
      });
      expect([ok.statusCode, ok.json()]).toEqual([200, { removed: 1 }]);
      const bad = await app.inject({
        method: 'POST',
        url: '/api/drawings/drop-panes',
        payload: {},
      });
      expect(bad.statusCode).toBe(400);
    } finally {
      await app.close();
    }
  });
});

describe('a drawing’s last change, set as it’s saved (D3c3)', () => {
  const T1 = Date.UTC(2026, 10, 20, 8, 0);
  const T2 = Date.UTC(2026, 10, 21, 8, 0);
  const T3 = Date.UTC(2026, 10, 22, 8, 0);

  it('stamps a new drawing with its save’s time, and keeps it while the drawing doesn’t change', async () => {
    let now = T1;
    const store = at(freshDir(), undefined, () => now);
    const first = await store.put({ symbol: 'A:B', drawings: [line('a')] });
    expect(first.drawings.map((d) => d.modified)).toEqual([T1]);
    now = T2;
    const second = await store.put({ symbol: 'A:B', drawings: [...first.drawings, line('b')] });
    expect(second.drawings.map((d) => d.modified)).toEqual([T1, T2]);
    now = T3;
    const [a, b] = second.drawings as [Drawing, Drawing];
    const third = await store.put({ symbol: 'A:B', drawings: [{ ...a, hidden: true }, b] });
    expect(third.drawings.map((d) => d.modified)).toEqual([T3, T2]);
    expect((await store.get('A:B')).drawings.map((d) => d.modified)).toEqual([T3, T2]);
  });

  it('never takes the time the page sends', async () => {
    let now = T1;
    const store = at(freshDir(), undefined, () => now);
    const first = await store.put({ symbol: 'A:B', drawings: [{ ...line('a'), modified: T3 }] });
    expect(first.drawings[0]?.modified).toBe(T1);
    now = T2;
    const again = await store.put({ symbol: 'A:B', drawings: [{ ...line('a'), modified: T3 }] });
    expect(again.drawings[0]?.modified).toBe(T1);
  });

  it('keeps an older file’s drawings without a time until they change', async () => {
    const dataDir = freshDir();
    await at(dataDir).put({ symbol: 'A:B', drawings: [line('x')] });
    // Written by protocol 18: no times.
    const { modified: _a, ...a } = line('a');
    const { modified: _b, ...b } = line('b');
    writeFileSync(
      join(dataDir, 'drawings.json'),
      JSON.stringify({ version: 1, symbols: { 'A:B': [a, b] } }),
    );
    const store = at(dataDir, undefined, () => T2);
    const loaded = (await store.get('A:B')).drawings;
    expect(loaded.map((d) => d.modified)).toEqual([null, null]);
    const [one, two] = loaded as [Drawing, Drawing];
    const stored = await store.put({ symbol: 'A:B', drawings: [one, { ...two, locked: true }] });
    expect(stored.drawings.map((d) => d.modified)).toEqual([null, T2]);
  });
});

describe('“Manage layout drawings”: every symbol listed, removed by symbol or one (D3c3)', () => {
  it('lists every symbol with drawings: each drawing’s id, tool, own name and last change', async () => {
    const store = at(freshDir());
    await store.put({ symbol: 'A:B', drawings: [line('a'), { ...line('b'), name: 'Support' }] });
    await store.put({ symbol: 'C:D', drawings: [line('c')] });
    await store.put({ symbol: 'E:F', drawings: [] });
    expect(await store.summary()).toEqual({
      symbols: [
        {
          symbol: 'A:B',
          drawings: [
            { id: 'a', tool: 'trend-line', name: '', modified: NOW },
            { id: 'b', tool: 'trend-line', name: 'Support', modified: NOW },
          ],
        },
        { symbol: 'C:D', drawings: [{ id: 'c', tool: 'trend-line', name: '', modified: NOW }] },
      ],
    });
  });

  it('lists a drawing saved just before it', async () => {
    const store = at(freshDir());
    const saving = store.put({ symbol: 'A:B', drawings: [line('a')] });
    const listed = store.summary();
    await saving;
    expect((await listed).symbols.map((s) => s.symbol)).toEqual(['A:B']);
  });

  it('removes the drawings named, counts them, and keeps the symbol’s others', async () => {
    const dataDir = freshDir();
    const store = at(dataDir);
    await store.put({ symbol: 'A:B', drawings: [line('a'), line('b'), line('c')] });
    expect(await store.remove({ symbol: 'a:b', ids: ['b', 'zz'] })).toEqual({
      symbol: 'A:B',
      removed: 1,
    });
    expect(fileOf(dataDir).symbols['A:B']?.map((d) => d.id)).toEqual(['a', 'c']);
  });

  it('removes every drawing of a symbol without ids, the symbol leaving the file', async () => {
    const dataDir = freshDir();
    const store = at(dataDir);
    await store.put({ symbol: 'A:B', drawings: [line('a'), { ...line('b'), locked: true }] });
    await store.put({ symbol: 'C:D', drawings: [line('c')] });
    expect(await store.remove({ symbol: 'A:B' })).toEqual({ symbol: 'A:B', removed: 2 });
    expect(Object.keys(fileOf(dataDir).symbols)).toEqual(['C:D']);
    expect((await store.get('A:B')).drawings).toEqual([]);
  });

  it('writes nothing when nothing goes', async () => {
    const store = at(freshDir());
    await store.put({ symbol: 'A:B', drawings: [line('a')] });
    const write = vi.spyOn(JsonFile.prototype, 'write');
    try {
      expect(await store.remove({ symbol: 'A:B', ids: ['zz'] })).toEqual({
        symbol: 'A:B',
        removed: 0,
      });
      expect(await store.remove({ symbol: 'X:Y' })).toEqual({ symbol: 'X:Y', removed: 0 });
      expect(write).not.toHaveBeenCalled();
    } finally {
      write.mockRestore();
    }
  });

  it('runs after the save before it, so a save on its way can’t bring them back', async () => {
    const dataDir = freshDir();
    const store = at(dataDir);
    const saving = store.put({ symbol: 'A:B', drawings: [line('a'), line('b')] });
    const removing = store.remove({ symbol: 'A:B', ids: ['a'] });
    await Promise.all([saving, removing]);
    expect(fileOf(dataDir).symbols['A:B']?.map((d) => d.id)).toEqual(['b']);
  });

  it('refuses a removal without a symbol or with ids that aren’t ids', async () => {
    const store = at(freshDir());
    for (const bad of [null, {}, { symbol: '' }, { symbol: 'A:B', ids: 'a' }, { ids: ['a'] }]) {
      await expect(store.remove(bad)).rejects.toBeInstanceOf(MarketError);
    }
  });

  it('is offered as GET /api/drawings/symbols and POST /api/drawings/remove', async () => {
    const app = Fastify();
    app.setErrorHandler((error, _request, reply) => {
      reply.code(error instanceof MarketError ? 400 : 500).send({ error: 'x' });
    });
    const store = at(freshDir());
    registerDrawingRoutes(app, store);
    await app.ready();
    try {
      await store.put({ symbol: 'A:B', drawings: [line('a'), line('b')] });
      const listed = await app.inject({ method: 'GET', url: '/api/drawings/symbols' });
      expect([listed.statusCode, parseLayoutDrawings(listed.json())]).toEqual([
        200,
        {
          symbols: [
            {
              symbol: 'A:B',
              drawings: [
                { id: 'a', tool: 'trend-line', name: '', modified: NOW },
                { id: 'b', tool: 'trend-line', name: '', modified: NOW },
              ],
            },
          ],
        },
      ]);
      const removed = await app.inject({
        method: 'POST',
        url: '/api/drawings/remove',
        payload: { symbol: 'A:B', ids: ['a'] },
      });
      expect([removed.statusCode, removed.json()]).toEqual([200, { symbol: 'A:B', removed: 1 }]);
      const all = await app.inject({
        method: 'POST',
        url: '/api/drawings/remove',
        payload: { symbol: 'A:B' },
      });
      expect(all.json()).toEqual({ symbol: 'A:B', removed: 1 });
      const bad = await app.inject({
        method: 'POST',
        url: '/api/drawings/remove',
        payload: { ids: ['a'] },
      });
      expect(bad.statusCode).toBe(400);
    } finally {
      await app.close();
    }
  });
});

describe('only what changed of a symbol’s drawings: the last save as a page closes', () => {
  const placed = (id: string, z: number, price?: number): Drawing => ({ ...line(id, price), z });

  it('lays new and changed drawings in, takes out those that went, and leaves the rest', async () => {
    const dataDir = freshDir();
    let now = NOW;
    const store = at(dataDir, undefined, () => now);
    await store.put({ symbol: 'A:B', drawings: [placed('a', 3), placed('b', 5), placed('c', 7)] });
    await store.put({ symbol: 'C:D', drawings: [placed('x', 3)] });
    now += 60_000;
    const change = {
      symbol: 'a:b',
      drawings: [placed('b', 5, 9), placed('d', 9)],
      removed: ['c'],
    };
    const kept = [saved(placed('a', 3)), saved(placed('b', 5, 9), now), saved(placed('d', 9), now)];
    expect(await store.change(change)).toEqual({ symbol: 'A:B', drawings: kept });
    expect(fileOf(dataDir).symbols).toEqual({ 'A:B': kept, 'C:D': [saved(placed('x', 3))] });
    // Come twice (a browser may send it again), it leaves the same drawings and times.
    now += 60_000;
    expect((await store.change(change)).drawings).toEqual(kept);
  });

  it('keeps the first drawing of a symbol that had none, and drops a symbol left with none', async () => {
    const dataDir = freshDir();
    const store = at(dataDir);
    await store.change({ symbol: 'A:B', drawings: [placed('a', 3)], removed: [] });
    expect(Object.keys(fileOf(dataDir).symbols)).toEqual(['A:B']);
    await store.change({ symbol: 'A:B', drawings: [], removed: ['a'] });
    expect(fileOf(dataDir).symbols).toEqual({});
  });

  it('runs after the save before it, building on what that saved', async () => {
    const dataDir = freshDir();
    const store = at(dataDir);
    const saving = store.put({ symbol: 'A:B', drawings: [placed('a', 3)] });
    const changing = store.change({ symbol: 'A:B', drawings: [placed('b', 5)], removed: [] });
    await Promise.all([saving, changing]);
    expect(fileOf(dataDir).symbols['A:B']?.map((d) => d.id)).toEqual(['a', 'b']);
  });

  it('refuses what isn’t a change, and more drawings than a symbol holds', async () => {
    const dataDir = freshDir();
    const store = at(dataDir);
    for (const bad of [null, { symbol: 'A:B', drawings: [] }, { symbol: 'A:B', removed: ['a'] }]) {
      await expect(store.change(bad)).rejects.toBeInstanceOf(MarketError);
    }
    const full = Array.from({ length: MAX_DRAWINGS_PER_SYMBOL }, (_, i) => placed(`d${i}`, i + 2));
    await store.put({ symbol: 'A:B', drawings: full });
    await expect(
      store.change({ symbol: 'A:B', drawings: [placed('one-more', 9_999)], removed: [] }),
    ).rejects.toThrow('Too many drawings on one symbol');
    expect(fileOf(dataDir).symbols['A:B']).toHaveLength(MAX_DRAWINGS_PER_SYMBOL);
  });

  it('is offered as PATCH /api/drawings', async () => {
    const app = Fastify();
    app.setErrorHandler((error, _request, reply) => {
      reply.code(error instanceof MarketError ? 400 : 500).send({ error: 'x' });
    });
    const store = at(freshDir());
    registerDrawingRoutes(app, store);
    await app.ready();
    try {
      const send = (payload: object) =>
        app.inject({ method: 'PATCH', url: '/api/drawings', payload });
      const answer = await send({ symbol: 'A:B', drawings: [placed('a', 3)], removed: [] });
      expect([answer.statusCode, answer.json()]).toEqual([
        200,
        { symbol: 'A:B', drawings: [saved(placed('a', 3))] },
      ]);
      expect((await send({ symbol: 'A:B', drawings: [] })).statusCode).toBe(400);
      expect((await store.get('A:B')).drawings.map((d) => d.id)).toEqual(['a']);
    } finally {
      await app.close();
    }
  });
});
