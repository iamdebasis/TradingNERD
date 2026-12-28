import {
  API_PREFIX,
  type BarsResponse,
  type DrawingsChange,
  type DrawingsRemoved,
  type DrawingTemplates,
  type ErrorCode,
  type ExchangeRates,
  type ExchangeSummary,
  type FlagState,
  type LayoutDrawings,
  type LibrariesIndex,
  type LibraryRef,
  type LogoStatus,
  type NamedWatchlist,
  type NewScript,
  type OlderCapsStatus,
  parseApiError,
  parseBarsResponse,
  parseDrawingTemplates,
  parseExchangeList,
  parseExchangeRates,
  parseFlagState,
  parseLayoutDrawings,
  parseLibrariesIndex,
  parseLogoStatus,
  parseNamedWatchlist,
  parseOlderCapsStatus,
  parseSavedLibrary,
  parseSavedScript,
  parseScriptsIndex,
  parseScriptVersionSource,
  parseStockKeyStatus,
  parseStoredPicture,
  parseSymbolDrawings,
  parseSymbolInfo,
  parseSymbolSearchResponse,
  parseToolTemplates,
  parseWatchlistSummary,
  parseWatchlistsIndex,
  type SavedLibrary,
  type SavedScript,
  type ScriptsIndex,
  type ScriptVersionSource,
  type SearchCategory,
  type SessionHours,
  type StockKeyStatus,
  type StoredPicture,
  type SymbolDrawings,
  type SymbolInfo,
  type SymbolSearchResponse,
  type ToolTemplates,
  type Watchlist,
  type WatchlistSection,
  type WatchlistSummary,
  type WatchlistsIndex,
} from '@tradingnerd/core';
import type { LastRequest } from '../lib/lastSave';
import { type Lane, RequestLanes } from './lanes';

/** A failed gateway call, with the gateway's error code or `network` if it couldn't be reached. */
export class ApiError extends Error {
  readonly code: ErrorCode | 'network';
  /** What the gateway suggests using instead (a formula with a symbol it has). */
  readonly suggestion: string | undefined;

  constructor(code: ErrorCode | 'network', message: string, suggestion?: string) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.suggestion = suggestion;
  }
}

/** The REST half of the gateway, as the chart session needs it. */
export interface MarketApi {
  resolveSymbol(symbol: string, signal?: AbortSignal): Promise<SymbolInfo>;
  /** `session`: intraday bars with pre- and post-market ('extended'), or regular (default). */
  getBars(
    symbol: string,
    resolution: string,
    to: number | null,
    countBack: number,
    signal?: AbortSignal,
    session?: SessionHours,
  ): Promise<BarsResponse>;
}

async function getJson(
  path: string,
  signal?: AbortSignal,
  init: RequestInit = {},
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(path, signal ? { ...init, signal } : init);
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError('network', 'The local gateway is not reachable');
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const failure = parseApiError(body);
    throw new ApiError(
      failure?.error ?? 'internal_error',
      failure?.message ?? `Gateway error (HTTP ${response.status})`,
      failure?.suggestion,
    );
  }
  return body;
}

/** The requests that ask exchanges wait for their lane's turn; every other goes at once. */
const lanes = new RequestLanes();

const exchangeOf = (symbol: string) => symbol.split(':', 1)[0] ?? '';

const marketIn = (lane: Lane): MarketApi => ({
  async resolveSymbol(symbol, signal) {
    const body = await lanes.run(lane, exchangeOf(symbol), signal, () =>
      getJson(`${API_PREFIX}/symbols/resolve?symbol=${encodeURIComponent(symbol)}`, signal),
    );
    const info = parseSymbolInfo(body);
    if (!info)
      throw new ApiError('internal_error', 'The gateway sent malformed symbol information');
    return info;
  },

  async getBars(symbol, resolution, to, countBack, signal, session) {
    const params = new URLSearchParams({ symbol, resolution, countBack: String(countBack) });
    if (to !== null) params.set('to', String(to));
    if (session === 'extended') params.set('session', session);
    const body = await lanes.run(lane, exchangeOf(symbol), signal, () =>
      getJson(`${API_PREFIX}/bars?${params}`, signal),
    );
    const bars = parseBarsResponse(body);
    if (!bars) throw new ApiError('internal_error', 'The gateway sent malformed bars');
    return bars;
  },
});

/** The chart's own symbol and bars. */
export const marketApi = marketIn('chart');
/** What the scripts on the chart request, and the alerts: after the chart's own. */
export const backgroundMarketApi = marketIn('background');
/** The watchlist's rows: last, one at a time per exchange. */
export const rowMarketApi = marketIn('lookup');

export interface SearchRequest {
  query: string;
  /** Only this exchange's pairs. */
  exchange: string | null;
  /** Only this tab's symbols: stocks, funds or crypto. */
  category?: SearchCategory | null;
  offset: number;
}

/** Symbol search across every exchange's pairs, ranked by the gateway (docs/SPEC.md §5.4). */
export const searchApi = {
  async search(request: SearchRequest, signal?: AbortSignal): Promise<SymbolSearchResponse> {
    const params = new URLSearchParams({ query: request.query, offset: String(request.offset) });
    if (request.exchange) params.set('exchange', request.exchange);
    if (request.category) params.set('category', request.category);
    const body = await lanes.run('chart', '', signal, () =>
      getJson(`${API_PREFIX}/symbols/search?${params}`, signal),
    );
    const results = parseSymbolSearchResponse(body);
    if (!results) throw new ApiError('internal_error', 'The gateway sent malformed search results');
    return results;
  },

  async exchanges(signal?: AbortSignal): Promise<ExchangeSummary[]> {
    const list = parseExchangeList(
      await lanes.run('chart', '', signal, () => getJson(`${API_PREFIX}/exchanges`, signal)),
    );
    if (!list) throw new ApiError('internal_error', 'The gateway sent a malformed exchange list');
    return list.exchanges;
  },
};

export type SearchApi = typeof searchApi;

/** What a new list starts with: nothing, another list's symbols (a copy), or a file's. */
export interface NewWatchlist {
  name: string;
  sections?: WatchlistSection[];
  copyOf?: string;
  /** Open it at once (the default). */
  activate?: boolean;
}

/**
 * What currencies are worth now (D9a), which the gateway asks Coinbase for: behind the chart's own
 * requests, as it waits for someone else's answer too.
 */
export const ratesApi = {
  load: async (signal?: AbortSignal): Promise<ExchangeRates> => {
    const rates = parseExchangeRates(
      await lanes.run('background', 'rates', signal, () => getJson(`${API_PREFIX}/rates`, signal)),
    );
    if (!rates) throw new ApiError('internal_error', 'The gateway sent malformed exchange rates');
    return rates;
  },
};

export type RatesApi = typeof ratesApi;

const sendJson = (method: string, body?: unknown): RequestInit => ({
  method,
  ...(body === undefined
    ? {}
    : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
});

function index(body: unknown): WatchlistsIndex {
  const parsed = parseWatchlistsIndex(body);
  if (!parsed) throw new ApiError('internal_error', 'The gateway sent a malformed list of lists');
  return parsed;
}

function oneList(body: unknown): NamedWatchlist {
  const parsed = parseNamedWatchlist(body);
  if (!parsed) throw new ApiError('internal_error', 'The gateway sent a malformed watchlist');
  return parsed;
}

function summary(body: unknown): WatchlistSummary {
  const parsed = parseWatchlistSummary(body);
  if (!parsed) throw new ApiError('internal_error', 'The gateway sent a malformed watchlist');
  return parsed;
}

const listPath = (id: string) => `${API_PREFIX}/watchlists/${encodeURIComponent(id)}`;

/** The user's watchlists, which the gateway keeps in data/watchlists.json. */
export const watchlistsApi = {
  index: async (signal?: AbortSignal) => index(await getJson(`${API_PREFIX}/watchlists`, signal)),
  get: async (id: string, signal?: AbortSignal) => oneList(await getJson(listPath(id), signal)),
  save: async (id: string, list: Watchlist, signal?: AbortSignal) =>
    oneList(await getJson(listPath(id), signal, sendJson('PUT', list))),
  create: async (list: NewWatchlist) =>
    summary(await getJson(`${API_PREFIX}/watchlists`, undefined, sendJson('POST', list))),
  update: async (id: string, change: { name?: string; favorite?: boolean }) =>
    summary(await getJson(listPath(id), undefined, sendJson('PATCH', change))),
  remove: async (id: string) => index(await getJson(listPath(id), undefined, sendJson('DELETE'))),
  activate: async (id: string) =>
    index(await getJson(`${listPath(id)}/activate`, undefined, sendJson('POST'))),
};

export type WatchlistsApi = typeof watchlistsApi;

const scriptPath = (id: string) => `${API_PREFIX}/scripts/${encodeURIComponent(id)}`;

function checked<T>(value: T | null, what: string): T {
  if (value === null) throw new ApiError('internal_error', `The gateway sent a malformed ${what}`);
  return value;
}

const savedScript = (body: unknown): SavedScript => checked(parseSavedScript(body), 'script');
const scriptsIndex = (body: unknown): ScriptsIndex =>
  checked(parseScriptsIndex(body), 'script list');

/** The user's Pine scripts ("My scripts"), which the gateway keeps in data/scripts.json. */
export const scriptsApi = {
  index: async (signal?: AbortSignal) =>
    scriptsIndex(await getJson(`${API_PREFIX}/scripts`, signal)),
  get: async (id: string, signal?: AbortSignal) =>
    savedScript(await getJson(scriptPath(id), signal)),
  version: async (
    id: string,
    version: number,
    signal?: AbortSignal,
  ): Promise<ScriptVersionSource> =>
    checked(
      parseScriptVersionSource(await getJson(`${scriptPath(id)}/versions/${version}`, signal)),
      'script version',
    ),
  create: async (script: NewScript) =>
    savedScript(await getJson(`${API_PREFIX}/scripts`, undefined, sendJson('POST', script))),
  save: async (id: string, source: string) =>
    savedScript(await getJson(scriptPath(id), undefined, sendJson('PUT', { source }))),
  rename: async (id: string, name: string) =>
    savedScript(await getJson(scriptPath(id), undefined, sendJson('PATCH', { name }))),
  remove: async (id: string) =>
    scriptsIndex(await getJson(scriptPath(id), undefined, sendJson('DELETE'))),
};

export type ScriptsApi = typeof scriptsApi;

const libraryUrl = (ref: LibraryRef) =>
  `${API_PREFIX}/libraries/${[ref.publisher, ref.name, String(ref.version)]
    .map(encodeURIComponent)
    .join('/')}`;
const librariesIndex = (body: unknown): LibrariesIndex =>
  checked(parseLibrariesIndex(body), 'library list');

/** The Pine libraries the scripts import, their code pasted by the user (data/libraries.json). */
export const librariesApi = {
  index: async (signal?: AbortSignal) =>
    librariesIndex(await getJson(`${API_PREFIX}/libraries`, signal)),
  put: async (ref: LibraryRef, source: string): Promise<SavedLibrary> =>
    checked(
      parseSavedLibrary(await getJson(libraryUrl(ref), undefined, sendJson('PUT', { source }))),
      'library',
    ),
  remove: async (ref: LibraryRef) =>
    librariesIndex(await getJson(libraryUrl(ref), undefined, sendJson('DELETE'))),
};

export type LibrariesApi = typeof librariesApi;

const symbolDrawings = (body: unknown): SymbolDrawings =>
  checked(parseSymbolDrawings(body), 'drawings');

/**
 * The user's drawings, per symbol (docs/SPEC.md §5.27), which the gateway keeps in
 * data/drawings.json; a save replaces the symbol's whole list.
 */
export const drawingsApi = {
  load: async (symbol: string, signal?: AbortSignal): Promise<SymbolDrawings> =>
    symbolDrawings(
      await getJson(`${API_PREFIX}/drawings?symbol=${encodeURIComponent(symbol)}`, signal),
    ),
  save: async (drawings: SymbolDrawings, signal?: AbortSignal): Promise<SymbolDrawings> =>
    symbolDrawings(await getJson(`${API_PREFIX}/drawings`, signal, sendJson('PUT', drawings))),
  /** A removed indicator's drawings, dropped from every symbol (D3c; SPEC §11, item 159). */
  dropPanes: async (panes: readonly string[]): Promise<void> => {
    await getJson(`${API_PREFIX}/drawings/drop-panes`, undefined, sendJson('POST', { panes }));
  },
  /** Every symbol with drawings, for "Manage layout drawings" (D3c3). */
  layout: async (signal?: AbortSignal): Promise<LayoutDrawings> =>
    checked(
      parseLayoutDrawings(await getJson(`${API_PREFIX}/drawings/symbols`, signal)),
      'drawings',
    ),
  /** A symbol's drawings removed by "Manage layout drawings": those named, or every one (D3c3). */
  removeOn: async (symbol: string, ids: readonly string[] | null): Promise<DrawingsRemoved> => {
    const body = await getJson(
      `${API_PREFIX}/drawings/remove`,
      undefined,
      sendJson('POST', ids ? { symbol, ids } : { symbol }),
    );
    const { removed } = (body ?? {}) as { removed?: unknown };
    return { symbol, removed: typeof removed === 'number' ? removed : 0 };
  },
};

export type DrawingsApi = typeof drawingsApi;

/**
 * The user's drawing templates (docs/SPEC.md §5.27, D3b), which the gateway keeps in
 * data/drawing-templates.json: every tool's loaded at once, a tool's whole list saved at a time.
 */
export const drawingTemplatesApi = {
  load: async (signal?: AbortSignal): Promise<DrawingTemplates> =>
    checked(
      parseDrawingTemplates(await getJson(`${API_PREFIX}/drawing-templates`, signal)),
      'template list',
    ),
  save: async (templates: ToolTemplates, signal?: AbortSignal): Promise<ToolTemplates> =>
    checked(
      parseToolTemplates(
        await getJson(`${API_PREFIX}/drawing-templates`, signal, sendJson('PUT', templates)),
      ),
      'template list',
    ),
};

export type DrawingTemplatesApi = typeof drawingTemplatesApi;

/** Where the gateway serves an Image's picture, by its file's name (D5d2). */
export const imageSrc = (file: string): string =>
  `${API_PREFIX}/images/${encodeURIComponent(file)}`;

/**
 * The Image's pictures (D5d2), which the gateway keeps in data/images/: a picture's bytes sent as
 * they are, its kind read from them there; the name it's kept under and its size answered.
 */
export const imagesApi = {
  upload: async (picture: Blob): Promise<StoredPicture> =>
    checked(
      parseStoredPicture(
        await getJson(`${API_PREFIX}/images`, undefined, {
          method: 'POST',
          headers: { 'content-type': 'application/octet-stream' },
          body: picture,
        }),
      ),
      'picture',
    ),
};

export type ImagesApi = typeof imagesApi;

/** Flagged symbols, kept by the gateway in data/flags.json. */
export const flagsApi = {
  async load(signal?: AbortSignal): Promise<FlagState> {
    const state = parseFlagState(await getJson(`${API_PREFIX}/flags`, signal));
    if (!state) throw new ApiError('internal_error', 'The gateway sent malformed flags');
    return state;
  },

  async save(state: FlagState, signal?: AbortSignal): Promise<FlagState> {
    const saved = parseFlagState(
      await getJson(`${API_PREFIX}/flags`, signal, sendJson('PUT', state)),
    );
    if (!saved) throw new ApiError('internal_error', 'The gateway sent malformed flags');
    return saved;
  },
};

const last = (method: LastRequest['method'], path: string, body: unknown): LastRequest => ({
  path,
  method,
  body: JSON.stringify(body),
});

/** The saves above as they're made while the page closes (lib/lastSave.ts; docs/SPEC.md §4.51). */
export const lastSaves = {
  /** What changed alone: a browser lets it carry 64 KiB, which a whole list can pass. */
  drawings: (change: DrawingsChange) => last('PATCH', `${API_PREFIX}/drawings`, change),
  droppedPanes: (panes: readonly string[]) =>
    last('POST', `${API_PREFIX}/drawings/drop-panes`, { panes }),
  templates: (templates: ToolTemplates) =>
    last('PUT', `${API_PREFIX}/drawing-templates`, templates),
  watchlist: (id: string, list: Watchlist) => last('PUT', listPath(id), list),
  flags: (state: FlagState) => last('PUT', `${API_PREFIX}/flags`, state),
};

async function logoStatus(path: string, init: RequestInit = {}): Promise<LogoStatus> {
  const status = parseLogoStatus(await getJson(`${API_PREFIX}/logos${path}`, undefined, init));
  if (!status) throw new ApiError('internal_error', 'The gateway sent a malformed logo status');
  return status;
}

/** Coin logos: the CoinGecko key lives in the gateway; the browser only ever sees it masked. */
export const logosApi = {
  status: () => logoStatus('/status'),
  saveKey: (key: string) =>
    logoStatus('/key', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key }),
    }),
  removeKey: () => logoStatus('/key', { method: 'DELETE' }),
  dismissPrompt: () => logoStatus('/prompt-dismissed', { method: 'POST' }),
};

export type LogosApi = typeof logosApi;

async function stockKey(init: RequestInit = {}): Promise<StockKeyStatus> {
  const status = parseStockKeyStatus(await getJson(`${API_PREFIX}/stocks/key`, undefined, init));
  if (!status) throw new ApiError('internal_error', 'The gateway sent a malformed key status');
  return status;
}

/** US stocks' Alpaca key: it lives in the gateway; the browser only ever sees the ID masked. */
export const stocksApi = {
  status: () => stockKey(),
  saveKey: (keyId: string, secret: string) =>
    stockKey({
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ keyId, secret }),
    }),
  removeKey: () => stockKey({ method: 'DELETE' }),
};

export type StocksApi = typeof stocksApi;

async function olderCaps(path: string, init: RequestInit = {}): Promise<OlderCapsStatus> {
  const status = parseOlderCapsStatus(
    await getJson(`${API_PREFIX}/older-caps${path}`, undefined, init),
  );
  if (!status) throw new ApiError('internal_error', 'The gateway sent a malformed status');
  return status;
}

/**
 * CRYPTOCAP's older market caps: their download's progress, and the Live Coin Watch key it
 * needs, which lives in the gateway; the browser only ever sees it masked.
 */
export const olderCapsApi = {
  status: () => olderCaps(''),
  saveKey: (key: string) =>
    olderCaps('/key', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key }),
    }),
  removeKey: () => olderCaps('/key', { method: 'DELETE' }),
};

export type OlderCapsApi = typeof olderCapsApi;
