import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import {
  type Drawing,
  type DrawingsFile,
  type DrawingsRemoved,
  drawingsFileOf,
  drawingsKey,
  imageFilesOf,
  type LayoutDrawings,
  layoutDrawingOf,
  MAX_DRAWING_SYMBOLS,
  MAX_DRAWINGS_PER_SYMBOL,
  normalizeGroups,
  parseDrawingsChange,
  parseDrawingsFile,
  parseDrawingsRemoval,
  parseSymbolDrawings,
  type SymbolDrawings,
  stampDrawings,
  withChange,
} from '@tradingnerd/core';
import { MarketError } from '../market/types.ts';
import { JsonFile } from './jsonFile.ts';

/**
 * The user's drawings (docs/SPEC.md §5.27), kept by the gateway in `data/drawings.json`
 * (gitignored), every symbol's in one file. A drawing belongs to its symbol, as on TradingView,
 * and shows on every interval. The file is read once; each save changes one symbol's drawings
 * and writes the whole file, whole or not at all (JsonFile). Each drawing keeps when it last
 * changed, set here as it's saved ("Manage layout drawings", D3c3).
 */
export class DrawingsStore {
  private readonly dataDir: string;
  private readonly file: JsonFile<DrawingsFile>;
  private state: Promise<DrawingsFile> | null = null;
  private saves: Promise<unknown> = Promise.resolve();
  private readonly now: () => number;

  constructor(
    dataDir: string,
    onWarning: (message: string) => void = () => {},
    now: () => number = Date.now,
  ) {
    this.dataDir = dataDir;
    this.now = now;
    // One compact line: brushes (D4) hold hundreds of points each.
    this.file = new JsonFile(join(dataDir, 'drawings.json'), parseDrawingsFile, {
      indent: 0,
      onInvalid: (movedTo) =>
        onWarning(`The drawings file was unreadable; kept it as ${movedTo} and started fresh`),
    });
  }

  /** A symbol's drawings, none when it has none. */
  async get(symbol: unknown): Promise<SymbolDrawings> {
    const key = symbolKey(symbol);
    const state = await this.load();
    return { symbol: key, drawings: state.symbols[key] ?? [] };
  }

  /**
   * Replaces a symbol's drawings; returns them as stored (normalized, the group rules holding:
   * D3c2; each new or changed one stamped with the time: D3c3). Saves run one after another,
   * each building on the last, so two symbols saved together both stay.
   */
  put(value: unknown): Promise<SymbolDrawings> {
    const parsed = parseSymbolDrawings(value);
    if (!parsed)
      return Promise.reject(new MarketError('bad_request', 'Those are not valid drawings'));
    const grouped = { ...parsed, drawings: normalizeGroups(parsed.drawings).slice() };
    const run = this.saves.then(() => this.save(grouped));
    this.saves = run.catch(() => {});
    return run;
  }

  /**
   * Lays what changed of a symbol's drawings into those kept, the rest as they are: the last save
   * as a page closes (docs/SPEC.md §4.51). It waits for the saves before it, as they do for each
   * other; a change that came twice leaves the same drawings.
   */
  change(value: unknown): Promise<SymbolDrawings> {
    const change = parseDrawingsChange(value);
    if (!change) {
      return Promise.reject(new MarketError('bad_request', 'That is not a change to drawings'));
    }
    const run = this.saves.then(async (): Promise<SymbolDrawings> => {
      const state = await this.load();
      const drawings = withChange(state.symbols[change.symbol] ?? [], change);
      if (drawings.length > MAX_DRAWINGS_PER_SYMBOL) {
        throw new MarketError('bad_request', 'Too many drawings on one symbol');
      }
      return this.save({ symbol: change.symbol, drawings: normalizeGroups(drawings).slice() });
    });
    this.saves = run.catch(() => {});
    return run;
  }

  /**
   * Indicators that left the chart take their drawings with them from every symbol, not only
   * the chart's (docs/SPEC.md §11, item 159; D3c): an indicator given a removed one's id again
   * (`rsi-1`) must never show another symbol's old drawings. It waits for the saves before it,
   * as they wait for each other, and writes nothing when there's nothing to drop.
   */
  dropPanes(value: unknown): Promise<{ removed: number }> {
    const panes = panesOf(value);
    if (!panes) return Promise.reject(new MarketError('bad_request', 'Those are not panes'));
    const run = this.saves.then(() => this.drop(panes));
    this.saves = run.catch(() => {});
    return run;
  }

  /**
   * Every symbol with drawings, each drawing's tool, name and last change, for "Manage layout
   * drawings" (D3c3): after the saves before it, so a drawing saved just before is listed.
   */
  summary(): Promise<LayoutDrawings> {
    const run = this.saves.then(async (): Promise<LayoutDrawings> => {
      const state = await this.load();
      return {
        symbols: Object.entries(state.symbols).map(([symbol, drawings]) => ({
          symbol,
          drawings: drawings.map(layoutDrawingOf),
        })),
      };
    });
    this.saves = run.catch(() => {});
    return run;
  }

  /**
   * Removes a symbol's drawings from "Manage layout drawings" (D3c3): those named, or every one
   * ("Remove all drawings for this symbol"). It waits for the saves before it, as they wait for
   * each other, so a save on its way can't bring them back; nothing is written when none goes.
   */
  remove(value: unknown): Promise<DrawingsRemoved> {
    const removal = parseDrawingsRemoval(value);
    if (!removal) {
      return Promise.reject(new MarketError('bad_request', 'Those are not drawings to remove'));
    }
    const run = this.saves.then(async (): Promise<DrawingsRemoved> => {
      const state = await this.load();
      const drawings = state.symbols[removal.symbol] ?? [];
      const going = removal.ids ? new Set(removal.ids) : null;
      const kept = going ? drawings.filter((drawing) => !going.has(drawing.id)) : [];
      const removed = drawings.length - kept.length;
      if (removed === 0) return { symbol: removal.symbol, removed };
      const symbols = { ...state.symbols };
      if (kept.length > 0) symbols[removal.symbol] = kept;
      else delete symbols[removal.symbol];
      const next = drawingsFileOf(symbols);
      await this.file.write(next);
      this.state = Promise.resolve(next);
      return { symbol: removal.symbol, removed };
    });
    this.saves = run.catch(() => {});
    return run;
  }

  /**
   * The pictures every symbol's drawings show (the Image, D5d2), for the pictures' clean-up
   * (ImageStore.sweep), after the saves before it. Null when the drawings can't be read whole:
   * the file can't be read, or one was ever found unreadable and moved aside
   * (`drawings.json.invalid-…`, which may be put back by hand). No picture is removed then.
   */
  imageFiles(): Promise<Set<string> | null> {
    const run = this.saves.then(async (): Promise<Set<string> | null> => {
      let state: DrawingsFile;
      try {
        state = await this.load();
      } catch {
        return null;
      }
      if (await this.anyMovedAside()) return null;
      return imageFilesOf(Object.values(state.symbols).flat());
    });
    this.saves = run.catch(() => {});
    return run;
  }

  /** A drawings file moved aside as unreadable is in the data folder (or it can't be read). */
  private async anyMovedAside(): Promise<boolean> {
    try {
      const names = await readdir(this.dataDir);
      return names.some((name) => name.startsWith('drawings.json.invalid-'));
    } catch (error) {
      return (error as NodeJS.ErrnoException).code !== 'ENOENT'; // no folder yet: none
    }
  }

  private async drop(panes: ReadonlySet<string>): Promise<{ removed: number }> {
    const state = await this.load();
    let removed = 0;
    const symbols: Record<string, Drawing[]> = {};
    for (const [symbol, drawings] of Object.entries(state.symbols)) {
      const kept = drawings.filter((drawing) => drawing.pane === null || !panes.has(drawing.pane));
      removed += drawings.length - kept.length;
      if (kept.length > 0) symbols[symbol] = kept;
    }
    if (removed === 0) return { removed };
    const next = drawingsFileOf(symbols);
    await this.file.write(next);
    this.state = Promise.resolve(next);
    return { removed };
  }

  private async save(parsed: SymbolDrawings): Promise<SymbolDrawings> {
    const state = await this.load();
    const drawings = stampDrawings(state.symbols[parsed.symbol] ?? [], parsed.drawings, this.now());
    const symbols = { ...state.symbols };
    if (drawings.length > 0) symbols[parsed.symbol] = drawings;
    else delete symbols[parsed.symbol];
    if (Object.keys(symbols).length > MAX_DRAWING_SYMBOLS) {
      throw new MarketError('bad_request', 'Too many symbols with drawings');
    }
    const next = drawingsFileOf(symbols);
    await this.file.write(next);
    // Kept once written, as the watchlists are: a save that couldn't be written leaves the
    // drawings as stored. The next save waits for this one (`saves`), so it builds on it.
    this.state = Promise.resolve(next);
    return { symbol: parsed.symbol, drawings };
  }

  private load(): Promise<DrawingsFile> {
    if (this.state) return this.state;
    const loading = this.file
      .read()
      .then((stored): DrawingsFile => stored ?? drawingsFileOf({}))
      .catch((error: unknown) => {
        // Not kept: the next call reads the file again.
        this.state = null;
        throw error;
      });
    this.state = loading;
    return loading;
  }
}

/** At most this many panes in one drop: far more indicators than a chart holds. */
const MAX_DROPPED_PANES = 100;

/** `{ panes: ["rsi-1", …] }`, each an indicator's id; null when it isn't that. */
function panesOf(value: unknown): Set<string> | null {
  const panes = (value as { panes?: unknown } | null)?.panes;
  if (!Array.isArray(panes) || panes.length === 0 || panes.length > MAX_DROPPED_PANES) return null;
  const ok = panes.every(
    (pane) => typeof pane === 'string' && pane.length > 0 && pane.length <= 64,
  );
  return ok ? new Set(panes as string[]) : null;
}

function symbolKey(value: unknown): string {
  const key = typeof value === 'string' ? drawingsKey(value) : '';
  if (key.length === 0 || key.length > 300) {
    throw new MarketError('bad_request', 'A symbol is needed');
  }
  return key;
}
