import { createHash } from 'node:crypto';
import { test as base, expect, type Page, type Route, type WebSocketRoute } from '@playwright/test';
import {
  type Bar,
  barOpenTime,
  type CatalogEntry,
  CRYPTOCAP,
  DEFAULT_FLAG_STATE,
  DEFAULT_WATCHLIST,
  type Drawing,
  type DrawingsRemoval,
  type DrawingTemplates,
  drawingsKey,
  type ExchangeRates,
  type ExchangeSummary,
  evaluateFormula,
  type FlagState,
  imageContentType,
  isComplete,
  isImageFile,
  type LogoStatus,
  layoutDrawingOf,
  MAX_IMAGE_BYTES,
  MarketSchedule,
  type OlderCapsStatus,
  PICTURE_PROBLEMS,
  PROTOCOL_VERSION,
  parseDrawingsChange,
  parseDrawingsRemoval,
  parseFlagState,
  parseFormula,
  parseResolution,
  parseSymbolDrawings,
  parseSymbolId,
  parseToolTemplates,
  parseWatchlist,
  parseWatchlistName,
  readPicture,
  replaceSymbols,
  SEARCH_PAGE_SIZE,
  type SearchCategory,
  type SessionHours,
  type StockKeyStatus,
  type SymbolDrawings,
  type SymbolInfo,
  type SymbolKind,
  searchCatalog,
  sessionClock,
  stampDrawings,
  type ToolTemplates,
  uniqueListName,
  type Watchlist,
  type WatchlistSection,
  withChange,
} from '@tradingnerd/core';
import { NYSE_2026 } from '@tradingnerd/core/testing';
import { type ClosingRequest, takeClosing } from './closing';

export { expect };

/**
 * Browser tests run against a mock gateway (REST routes plus a routed WebSocket), so they're
 * deterministic and never touch the network. What a page sends as it closes goes past Playwright's
 * routes, so it's taken apart (closing.ts). The clock is pinned to 16:09:54 UTC, 7 h 50 min
 * 06 s before the daily close, which is the countdown in docs/reference/01-chart-layout.png.
 */
export const NOW = Date.parse('2026-10-18T16:09:54Z');
export const DAY = 86_400;
/** Open time (UTC seconds) of today's daily bar. */
export const LAST_DAY = Date.UTC(2026, 9, 18) / 1000;

/**
 * Shortcuts are the platform's own: the browser runs on the tests' machine, the user's Mac or a
 * Linux cloud session. ⌘ and Ctrl alone are Playwright's `ControlOrMeta`; the code editor's
 * first and last line are Ctrl+Home and Ctrl+End, but ⌘↑ and ⌘↓ on a Mac (Monaco's CursorTop
 * and CursorBottom), where ⌘Home does nothing (the Mac's verify of 2026-11-10).
 */
export const MAC = process.platform === 'darwin';
export const CODE_TOP = MAC ? 'Meta+ArrowUp' : 'Control+Home';
export const CODE_END = MAC ? 'Meta+ArrowDown' : 'Control+End';

/** The CoinGecko key the mock gateway accepts. */
export const MOCK_KEY = 'CG-demo-key-3f9a';
/** The Live Coin Watch key the mock gateway accepts. */
export const MOCK_LCW_KEY = 'a1b2c3d4-e5f6-7890-abcd-ef0123456789';
/** A 1×1 PNG, standing in for a coin logo. */
const LOGO_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

export const XRP_INFO: SymbolInfo = {
  id: 'BINANCE:XRPUSDT',
  exchange: 'BINANCE',
  exchangeName: 'Binance',
  ticker: 'XRPUSDT',
  base: 'XRP',
  quote: 'USDT',
  description: 'XRP / TetherUS',
  type: 'spot',
  tickSize: 0.0001,
  pricePrecision: 4,
  resolutions: ['1', '60', '1D'],
  timezone: 'Etc/UTC',
  delayMs: 0,
  hasBook: true,
};

const round4 = (n: number) => Math.round(n * 10_000) / 10_000;

/** Price decimals of the default watchlist's coins on Binance (others: 4). */
const PRECISION: Record<string, number> = {
  LINK: 3,
  ZAMA: 5,
  DASH: 2,
  POL: 5,
  STRK: 5,
  VET: 6,
  SHIB: 8,
  RUNE: 3,
  PEPE: 8,
  KSM: 2,
};

/** Coins Binance doesn't list: XCH is the reference's unavailable row. */
const UNLISTED = new Set(['XCH']);

/** The exchanges the mock's symbol catalog covers, all with live data as in the gateway. */
export const MOCK_EXCHANGES: ExchangeSummary[] = [
  { id: 'BINANCE', name: 'Binance', live: true },
  { id: 'BYBIT', name: 'Bybit', live: true },
  { id: 'OKX', name: 'OKX', live: true },
  { id: 'COINBASE', name: 'Coinbase', live: true },
  { id: 'KRAKEN', name: 'Kraken', live: true },
  { id: 'BITSTAMP', name: 'Bitstamp', live: true },
];
const EXCHANGE_NAMES = new Map(MOCK_EXCHANGES.map((exchange) => [exchange.id, exchange.name]));

const listing = (
  exchange: string,
  ticker: string,
  base: string,
  quote: string,
  description: string,
  volumeUsd: number,
): CatalogEntry => ({
  exchange,
  ticker,
  base,
  quote,
  description,
  volumeUsd,
  live: true,
  kind: 'spot',
});

/**
 * What the mock's symbol search searches (with the gateway's own ranking): XRP across the five
 * exchanges as on 2026-10-19, the default watchlist's coins on Binance, and 60 quiet pairs so
 * an empty search has a second page.
 */
export const MOCK_CATALOG: CatalogEntry[] = [
  listing('BINANCE', 'XRPUSDT', 'XRP', 'USDT', 'XRP / TetherUS', 150e6),
  listing('OKX', 'XRPUSDT', 'XRP', 'USDT', 'XRP / TetherUS', 22e6),
  listing('BYBIT', 'XRPUSDT', 'XRP', 'USDT', 'XRP / TetherUS', 20e6),
  listing('KRAKEN', 'XRPUSDT', 'XRP', 'USDT', 'XRP / TetherUS', 1e6),
  listing('COINBASE', 'XRPUSDT', 'XRP', 'USDT', 'XRP / TetherUS', 0.2e6),
  listing('COINBASE', 'XRPUSD', 'XRP', 'USD', 'XRP / US Dollar', 66e6),
  listing('KRAKEN', 'XRPUSD', 'XRP', 'USD', 'XRP / US Dollar', 22e6),
  listing('BINANCE', 'XRPUSDC', 'XRP', 'USDC', 'XRP / USDC', 30e6),
  listing('BYBIT', 'XRPUSDC', 'XRP', 'USDC', 'XRP / USDC', 2e6),
  listing('BINANCE', 'XRPEUR', 'XRP', 'EUR', 'XRP / Euro', 5e6),
  listing('COINBASE', 'XRPEUR', 'XRP', 'EUR', 'XRP / Euro', 0.8e6),
  listing('BINANCE', 'XRPTRY', 'XRP', 'TRY', 'XRP / Turkish Lira', 3.2e6),
  listing('BINANCE', 'XRPBTC', 'XRP', 'BTC', 'XRP / Bitcoin', 3e6),
  listing('BINANCE', 'XRPU', 'XRP', 'U', 'XRP / United Stables', 0.5e6),
  listing('BINANCE', 'BTCUSDT', 'BTC', 'USDT', 'Bitcoin / TetherUS', 900e6),
  listing('KRAKEN', 'XBTUSD', 'BTC', 'USD', 'Bitcoin / US Dollar', 117e6),
  // Bitstamp, with its volumes of 2026-10-25: its XRPBTC trades only about $30,000 a day.
  listing('BITSTAMP', 'XRPUSD', 'XRP', 'USD', 'XRP / US Dollar', 12e6),
  listing('BITSTAMP', 'XRPBTC', 'XRP', 'BTC', 'XRP / Bitcoin', 0.03e6),
  listing('BITSTAMP', 'BTCUSD', 'BTC', 'USD', 'Bitcoin / US Dollar', 110e6),
  listing('OKX', 'XCHUSDT', 'XCH', 'USDT', 'Chia / TetherUS', 1e6),
  ...(DEFAULT_WATCHLIST.sections[0]?.symbols ?? [])
    .filter((symbol) => symbol !== XRP_INFO.id)
    .map((symbol, i) => {
      const base = symbol.slice('BINANCE:'.length, -'USDT'.length);
      return listing('BINANCE', `${base}USDT`, base, 'USDT', `${base} / TetherUS`, 50e6 - i * 1e6);
    }),
  ...Array.from({ length: 60 }, (_, i) =>
    listing('BINANCE', `QQ${i}USDT`, `QQ${i}`, 'USDT', `Quiet ${i} / TetherUS`, 1_000 - i),
  ),
];

/**
 * CRYPTOCAP's symbols in the mock, with the values of the user's screenshots 20–22: TOTAL
 * 2.65T (−36.71B), TOTAL2 1,041,724,313,303 (−18.03B, −1.70%), BTC.D 60.73 (0.13, 0.21%).
 */
export const CAP_QUOTES: Record<string, { last: number; prevClose: number }> = {
  'CRYPTOCAP:TOTAL': { last: 2.6529e12, prevClose: 2.6529e12 + 36.71e9 },
  'CRYPTOCAP:TOTAL2': { last: 1_041_724_313_303, prevClose: 1_041_724_313_303 + 18.03e9 },
  'CRYPTOCAP:BTC.D': { last: 60.734, prevClose: 60.604 },
};

const capEntry = (ticker: string, base: string, description: string): CatalogEntry => ({
  exchange: 'CRYPTOCAP',
  ticker,
  base,
  quote: ticker.endsWith('.D') ? '%' : 'USD',
  description,
  volumeUsd: 0,
  live: true,
  kind: 'index',
});

/** CRYPTOCAP in the mock's symbol search. */
export const MOCK_CRYPTOCAP: CatalogEntry[] = [
  capEntry('TOTAL', 'CRYPTOCAP', 'Crypto Total Market Cap, $'),
  capEntry('TOTAL2', 'CRYPTOCAP', 'Crypto Total Market Cap Excluding BTC, $'),
  capEntry('TOTAL3', 'CRYPTOCAP', 'Crypto Total Market Cap Excluding BTC and ETH, $'),
  capEntry('OTHERS', 'CRYPTOCAP', 'Crypto Total Market Cap Excluding Top 10, $'),
  capEntry('BTC.D', 'BTC', 'Market Cap BTC Dominance, %'),
  capEntry('USDT', 'USDT', 'Market Cap USDT, $'),
  capEntry('USDC', 'USDC', 'Market Cap USDC, $'),
];

/** SymbolInfo for a CRYPTOCAP symbol the mock knows. */
export function capInfoFor(symbol: string): SymbolInfo | null {
  const listed = MOCK_CRYPTOCAP.find((entry) => `CRYPTOCAP:${entry.ticker}` === symbol);
  if (!listed) return null;
  const cap = listed.quote === 'USD';
  return {
    id: symbol,
    exchange: 'CRYPTOCAP',
    exchangeName: 'CRYPTOCAP',
    ticker: listed.ticker,
    base: listed.base,
    quote: listed.quote,
    description: listed.description,
    type: 'index',
    tickSize: cap ? 1 : 0.01,
    pricePrecision: cap ? 0 : 2,
    format: cap ? 'volume' : 'price',
    resolutions: ['1', '5', '15', '30', '60', '240', '1D'],
    timezone: 'Etc/UTC',
    delayMs: 0,
    hasBook: true,
  };
}

/**
 * How much a CRYPTOCAP symbol's bars are the mock's usual ones scaled up: so the latest daily
 * close is its value (1.2955 becomes TOTAL2's 1.04T). 1 for everything else.
 */
export function capScale(symbol: string): number {
  const quote = CAP_QUOTES[symbol];
  return quote ? quote.last / 1.2955 : 1;
}

const scaled = (bar: Bar, factor: number): Bar =>
  factor === 1
    ? bar
    : {
        ...bar,
        open: bar.open * factor,
        high: bar.high * factor,
        low: bar.low * factor,
        close: bar.close * factor,
      };

/**
 * A formula of the mock's symbols, described as the gateway's FormulaExchange describes one: its
 * tickers for a name, its first symbol's exchange and decimals. Null if it isn't a formula or
 * the mock lacks one of its symbols.
 */
export function formulaInfoFor(symbol: string): SymbolInfo | null {
  const formula = parseFormula(symbol);
  if (!formula || !isComplete(formula)) return null;
  const parts = formula.symbols.map((part) => infoFor(part));
  const first = parts[0];
  if (!first || parts.some((part) => part === null)) return null;
  return {
    ...first,
    id: formula.text,
    ticker: formula.name,
    base: '',
    description: formula.name,
    type: 'spread',
    hasBook: true,
  };
}

/**
 * Why the mock can't show a formula, as the gateway words it: the symbol it lacks and, next to
 * market caps, CRYPTOCAP's coin in its place. Null for a formula it can show, or none.
 */
export function formulaFailure(symbol: string): { message: string; suggestion?: string } | null {
  const formula = parseFormula(symbol);
  const missing = formula?.symbols.find((part) => infoFor(part) === null);
  if (!formula || !isComplete(formula) || !missing) return null;
  const ticker = parseSymbolId(missing)?.ticker ?? missing;
  const instead = `${CRYPTOCAP}:${ticker}`;
  const caps = formula.symbols.some((part) => part !== missing && part.startsWith(`${CRYPTOCAP}:`));
  if (!caps || missing.startsWith(`${CRYPTOCAP}:`) || !capInfoFor(instead)) {
    return { message: `${missing} isn't available here` };
  }
  return {
    message: `${missing} isn't available here; for ${ticker}'s market cap, use ${instead}`,
    suggestion: replaceSymbols(formula, (part) => (part === missing ? instead : part)).text,
  };
}

/**
 * A formula's bars from its symbols': in the mock they all move as the one series, each scaled
 * as its own is (capScale), so the formula's bar is worked out bar by bar. Null for no formula.
 */
export function formulaBars(symbol: string, bars: readonly Bar[]): Bar[] | null {
  const formula = parseFormula(symbol);
  if (!formula) return null;
  return bars.map((bar) => {
    const at = (field: 'open' | 'high' | 'low' | 'close') =>
      evaluateFormula(formula.root, (part) => bar[field] * capScale(part));
    const values = [at('open'), at('high'), at('low'), at('close')];
    return {
      ...bar,
      open: values[0] as number,
      high: Math.max(...values),
      low: Math.min(...values),
      close: values[3] as number,
    };
  });
}

/**
 * Bitstamp's pairs as its symbol lookups describe them, with its own decimals; its search rows
 * use the names every exchange shares.
 */
const BITSTAMP_INFO: Record<string, { description: string; pricePrecision: number }> = {
  'BITSTAMP:XRPUSD': { description: 'XRP / U.S. dollar', pricePrecision: 5 },
  'BITSTAMP:XRPBTC': { description: 'XRP / Bitcoin', pricePrecision: 8 },
  'BITSTAMP:BTCUSD': { description: 'Bitcoin / U.S. dollar', pricePrecision: 2 },
};

/** SymbolInfo for any pair in the mock catalog, or any BINANCE:…USDT but the unlisted. */
export function infoFor(symbol: string): SymbolInfo | null {
  if (symbol === XRP_INFO.id) return XRP_INFO;
  const cap = capInfoFor(symbol);
  if (cap) return cap;
  if (parseFormula(symbol)) return formulaInfoFor(symbol);
  const listed = MOCK_CATALOG.find((entry) => `${entry.exchange}:${entry.ticker}` === symbol);
  const match = /^BINANCE:([A-Z0-9]+)USDT$/.exec(symbol);
  const base = listed?.base ?? match?.[1];
  const quote = listed?.quote ?? 'USDT';
  if (!base || UNLISTED.has(base)) return null;
  const exchange = listed?.exchange ?? 'BINANCE';
  const own = BITSTAMP_INFO[symbol];
  const pricePrecision = own?.pricePrecision ?? PRECISION[base] ?? 4;
  return {
    ...XRP_INFO,
    id: symbol,
    exchange,
    exchangeName: EXCHANGE_NAMES.get(exchange) ?? exchange,
    ticker: listed?.ticker ?? `${base}${quote}`,
    base,
    quote,
    description: own?.description ?? listed?.description ?? `${base} / TetherUS`,
    tickSize: 10 ** -pricePrecision,
    pricePrecision,
  };
}

/**
 * A watchlist quote for any symbol: LINK matches the reference's row (11.947, −0.403, −3.26%);
 * the rest are made up from the symbol's name.
 */
export function quoteFor(symbol: string): { last: number; prevClose: number } {
  const cap = CAP_QUOTES[symbol];
  if (cap) return cap;
  // A formula's, from its symbols' quotes.
  const formula = parseFormula(symbol);
  if (formula) {
    return {
      last: evaluateFormula(formula.root, (part) => quoteFor(part).last),
      prevClose: evaluateFormula(formula.root, (part) => quoteFor(part).prevClose),
    };
  }
  if (symbol === 'BINANCE:LINKUSDT') return { last: 11.947, prevClose: 12.35 };
  if (symbol === 'BINANCE:VETUSDT') return { last: 0.006731, prevClose: 0.006979 };
  // Bitstamp's, as its quotes read on 2026-10-25.
  if (symbol === 'BITSTAMP:XRPUSD') return { last: 1.29475, prevClose: 1.29786 };
  if (symbol === 'BITSTAMP:BTCUSD') return { last: 80344.53, prevClose: 80771.95 };
  if (symbol === XRP_INFO.id) return { last: 1.2955, prevClose: 1.3115 };
  const seed = [...symbol].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  const last = 0.5 + (seed % 97) / 10;
  return { last, prevClose: last * (1 + ((seed % 7) - 3) / 100) };
}

/** Seeded PRNG, so every run draws the same chart. */
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/**
 * `count` daily bars ending today: a random walk around 1.0–1.6 whose final bar matches the
 * reference screenshot's last candle (O 1.3115 H 1.3126 L 1.2902 C 1.2955, a red bar).
 */
export function makeBars(count = 2_500): Bar[] {
  const random = mulberry32(42);
  const bars: Bar[] = [];
  let close = 1.25;
  for (let i = 0; i < count - 1; i++) {
    const open = close;
    close = Math.min(1.6, Math.max(0.95, open * (1 + (random() - 0.5) * 0.06)));
    const high = Math.max(open, close) * (1 + random() * 0.02);
    const low = Math.min(open, close) * (1 - random() * 0.02);
    bars.push({
      time: LAST_DAY - (count - 1 - i) * DAY,
      open: round4(open),
      high: round4(high),
      low: round4(low),
      close: round4(close),
      volume: Math.round(1e7 + random() * 1e7),
    });
  }
  const previous = bars.at(-1);
  if (previous) previous.close = 1.3115;
  bars.push({
    time: LAST_DAY,
    open: 1.3115,
    high: 1.3126,
    low: 1.2902,
    close: 1.2955,
    volume: 2e7,
  });
  return bars;
}

/**
 * `count` bars of any time-based interval ending with the bar that is live at NOW, on the
 * interval's real boundaries: a random walk around 1.3.
 */
export function makeIntervalBars(resolution: string, count = 1_500): Bar[] {
  const parsed = parseResolution(resolution);
  if (!parsed || parsed.unit === 'tick') throw new Error(`No mock bars for ${resolution}`);
  const times: number[] = [];
  for (let t = barOpenTime(parsed, NOW); times.length < count; t = barOpenTime(parsed, t - 1)) {
    times.unshift(t / 1000);
  }
  const random = mulberry32(7);
  let close = 1.3;
  return times.map((time) => {
    const open = close;
    close = round4(Math.min(1.6, Math.max(1, open * (1 + (random() - 0.5) * 0.01))));
    return {
      time,
      open,
      high: round4(Math.max(open, close) * (1 + random() * 0.003)),
      low: round4(Math.min(open, close) * (1 - random() * 0.003)),
      close,
      volume: 1_000,
    };
  });
}

// ---- US stocks (M7): a few real listings, bars on the NYSE's sessions, Alpaca's key ----

/** A weekday in the session for stock tests: Monday 2026-10-19, 11:00:05 New York. */
export const STOCK_NOW = Date.parse('2026-10-19T15:00:05Z');
/** The free plan's delay. */
export const STOCK_DELAY_MS = 15 * 60_000;
export const NYSE = new MarketSchedule(NYSE_2026);
export const STOCK_CLOCK = sessionClock(NYSE);
export const STOCK_EXTENDED_CLOCK = sessionClock(NYSE, 'extended');
/** 08:30:05 New York on Monday 2026-10-19: pre-market. */
export const PRE_MARKET_NOW = Date.parse('2026-10-19T12:30:05Z');

export const MOCK_STOCK_EXCHANGES: ExchangeSummary[] = [
  { id: 'NASDAQ', name: 'NASDAQ', live: true, market: 'stocks' },
  { id: 'NYSE', name: 'NYSE', live: true, market: 'stocks' },
  { id: 'AMEX', name: 'NYSE Arca & NYSE American', live: true, market: 'stocks' },
  { id: 'CBOE', name: 'Cboe BZX', live: true, market: 'stocks' },
];

const stock = (
  exchange: string,
  ticker: string,
  description: string,
  kind: SymbolKind,
  volumeUsd: number,
  exchangeName: string,
  live = true,
): CatalogEntry => ({
  exchange,
  ticker,
  base: ticker.split(/[./]/)[0] ?? ticker,
  quote: 'USD',
  description,
  volumeUsd,
  live,
  kind,
  exchangeName,
});

/** US listings as the gateway's directory would give them (19 October 2026). */
export const MOCK_STOCKS: CatalogEntry[] = [
  stock('NASDAQ', 'AAPL', 'Apple Inc.', 'stock', 12e9, 'NASDAQ'),
  stock('AMEX', 'SPY', 'State Street SPDR S&P 500 ETF Trust', 'etf', 30e9, 'NYSE Arca'),
  stock('AMEX', 'GBTC', 'Grayscale Bitcoin Trust (BTC)', 'etf', 400e6, 'NYSE Arca'),
  stock('AMEX', 'XXRP', 'Teucrium 2x Long Daily XRP ETF', 'etf', 30e6, 'NYSE Arca'),
  stock('CBOE', 'FBTC', 'Fidelity Wise Origin Bitcoin Fund', 'etf', 900e6, 'Cboe BZX'),
  stock('NYSE', 'BRK.B', 'Berkshire Hathaway Inc.', 'stock', 1.5e9, 'NYSE'),
  stock(
    'NYSE',
    'JPM/PD',
    'J P Morgan Chase & Co Depositary Shares, Series DD',
    'preferred',
    5e6,
    'NYSE',
    false,
  ),
];

/** SymbolInfo for a mock US listing with data, or null. */
export function stockInfoFor(symbol: string): SymbolInfo | null {
  const entry = MOCK_STOCKS.find((item) => `${item.exchange}:${item.ticker}` === symbol);
  if (!entry?.live) return null;
  return {
    id: symbol,
    exchange: entry.exchange,
    exchangeName: entry.exchangeName ?? entry.exchange,
    ticker: entry.ticker,
    base: entry.base,
    quote: 'USD',
    description: entry.description,
    type: entry.kind,
    tickSize: 0.01,
    pricePrecision: 2,
    resolutions: ['1', '5', '15', '30', '1D'],
    timezone: 'America/New_York',
    delayMs: STOCK_DELAY_MS,
    hasBook: true,
    schedule: NYSE_2026,
  };
}

/**
 * `count` bars of a stock on the NYSE's sessions (intraday ones with pre- and post-market for
 * the extended session), ending with the bar 15 minutes before `now`: a walk around 230.
 */
export function makeStockBars(
  resolution: string,
  count = 1_500,
  session: SessionHours = 'regular',
  now = STOCK_NOW,
): Bar[] {
  const parsed = parseResolution(resolution);
  if (!parsed || parsed.unit === 'tick' || parsed.unit === 'second') {
    throw new Error(`No mock stock bars for ${resolution}`);
  }
  const clock = session === 'extended' ? STOCK_EXTENDED_CLOCK : STOCK_CLOCK;
  const times: number[] = [];
  let open = clock.open(parsed, now - STOCK_DELAY_MS);
  while (times.length < count && open > Date.UTC(2026, 0, 2)) {
    times.unshift(open / 1000);
    open = clock.open(parsed, open - 1);
  }
  const random = mulberry32(11);
  // Extended hours a little higher, so a pre/post-market price differs from the close.
  let close = session === 'extended' ? 230.5 : 230;
  return times.map((time) => {
    const start = close;
    close = Math.round(start * (1 + (random() - 0.5) * 0.004) * 100) / 100;
    return {
      time,
      open: start,
      high: Math.round(Math.max(start, close) * (1 + random() * 0.002) * 100) / 100,
      low: Math.round(Math.min(start, close) * (1 - random() * 0.002) * 100) / 100,
      close,
      volume: 100_000,
    };
  });
}

/** The number of the first mock tick bar (tick bars are numbered by trade, see Bar.time). */
export const FIRST_TICK_BAR = 17_369_000;

/** `count` tick bars, numbered from FIRST_TICK_BAR, their first trades 0.6 s apart up to NOW. */
export function makeTickBars(count = 1_500): Bar[] {
  const random = mulberry32(11);
  let close = 1.3;
  return Array.from({ length: count }, (_, i) => {
    const open = close;
    close = round4(Math.min(1.6, Math.max(1, open * (1 + (random() - 0.5) * 0.002))));
    return {
      time: FIRST_TICK_BAR + i,
      open,
      high: round4(Math.max(open, close) * 1.0005),
      low: round4(Math.min(open, close) * 0.9995),
      close,
      volume: 100,
      start: NOW - (count - 1 - i) * 600,
    };
  });
}

export interface MockMarket {
  /** Daily history served by GET /api/bars (other intervals get makeIntervalBars). */
  bars: Bar[];
  /** Serves these bars for an interval other than 1D, in place of makeIntervalBars' 1,500. */
  setIntervalBars(resolution: string, bars: Bar[]): void;
  /** The open list's sections (the one list, unless a test adds more). */
  watchlist: Watchlist;
  /** Every list the page saved, in order. */
  readonly watchlistSaves: Watchlist[];
  /** Every list, the first "Watchlist"; `activeId` is the open one. */
  lists: MockList[];
  activeId: string;
  /** The flags GET /api/flags serves; PUTs replace them. */
  flags: FlagState;
  /** The user's drawings by symbol key, as /api/drawings serves them; PUTs replace a symbol's. */
  drawings: Map<string, Drawing[]>;
  /** Every drawings save the page made, in order. */
  readonly drawingSaves: SymbolDrawings[];
  /** The panes of every drop the page sent (an indicator removed, D3c), in order. */
  readonly droppedPanes: string[][];
  /** Every removal "Manage layout drawings" sent (D3c3), in order. */
  readonly drawingRemovals: DrawingsRemoval[];
  /** While true, drawings loads and saves fail as if the gateway were unreachable. */
  failDrawings(failing: boolean): void;
  /** The drawing templates GET /api/drawing-templates serves; PUTs replace a tool's (D3b). */
  templates: DrawingTemplates;
  /** Every templates save the page made, in order. */
  readonly templateSaves: ToolTemplates[];
  /**
   * The Image's pictures kept, by file name, as POST /api/images keeps them and GET
   * /api/images/:file sends them (D5d2): never the real data/images/.
   */
  readonly images: Map<string, Buffer>;
  /** The bytes of every picture the page sent to POST /api/images, in order. */
  readonly imageUploads: Buffer[];
  /**
   * While set, POST /api/images fails: unreachable, or answered with this status and message
   * (the gateway's).
   */
  failImages(failure: 'unreachable' | { status: number; message: string } | null): void;
  /** Every flag state the page saved, in order. */
  readonly flagSaves: FlagState[];
  /** What the page sent as it closed, reloaded or left, in order: kept as the gateway keeps it. */
  readonly closingSaves: ClosingRequest[];
  /** While true, watchlist loads fail as if the gateway were unreachable. */
  failWatchlistLoads(failing: boolean): void;
  /** How many watchlist loads were refused. */
  refusedWatchlistLoads(): number;
  /** Sends a quote for a symbol the page has subscribed to. */
  sendQuote(symbol: string, last: number, prevClose: number | null): Promise<void>;
  /** Quote subscription ids by symbol, for streaming quotes in bulk. */
  quoteIds(): Map<string, string>;
  /** Sends a quote on a known subscription id, without waiting. */
  sendQuoteNow(id: string, last: number, prevClose: number | null): void;
  /** What GET /api/logos/status answers; by default the first-launch prompt was skipped. */
  logoStatus: LogoStatus;
  /** Every body the page sent to PUT /api/logos/key. */
  readonly savedKeys: string[];
  /** Query of every symbol search, in order. */
  readonly searchRequests: URLSearchParams[];
  /** What GET /api/rates answers, or null while the gateway can't get them (D9a). */
  rates: ExchangeRates | null;
  /** How many times it was asked. */
  ratesAsked: number;
  /** Exchanges the mock says have live data (all five, unless a test takes one away). */
  readonly liveExchanges: Set<string>;
  /** What GET /api/stocks/key answers; by default a free-plan key is set. */
  stockKey: StockKeyStatus;
  /** When the stocks' history ends, 15 minutes before it (STOCK_NOW unless a test moves it). */
  stockNow: number;
  /** Every key the page sent to PUT /api/stocks/key. */
  readonly savedStockKeys: { keyId: string; secret: string }[];
  /** What GET /api/older-caps answers; by default no key and nothing downloaded. */
  olderCaps: OlderCapsStatus;
  /** Every key the page sent to PUT /api/older-caps/key. */
  readonly savedLcwKeys: string[];
  /** Every bars subscription the page has made: [id, resolution], in order. */
  readonly barSubscriptions: [string, string][];
  /** The symbol and resolution of every bars subscription the page has made, in order. */
  readonly barSymbols: [string, string][];
  /** Ids of subscriptions the page still holds. */
  activeSubscriptions(): string[];
  /** Query of every /api/bars request, in order. */
  readonly barRequests: URLSearchParams[];
  /** How many WebSocket connections the page has opened. */
  connections(): number;
  /** Resolves with the id once the page has subscribed to a channel. */
  subscribed(channel: 'bars' | 'book'): Promise<string>;
  /** How many streams of a channel are open (the chart's, a request's, an alert's). */
  streams(channel: 'bars' | 'book' | 'quotes'): number;
  /** A bar on the chart's stream and every other stream of its symbol and timeframe. */
  sendBar(bar: Bar, historical?: boolean): Promise<void>;
  /**
   * A bar on every stream of one symbol and timeframe, once the page has one (a price alert's
   * 1-minute stream).
   */
  sendBarOn(symbol: string, resolution: string, bar: Bar): Promise<void>;
  sendBook(bid: number, ask: number): Promise<void>;
  /** Reports the chart's bars subscription as reconnecting or live, as during an exchange outage. */
  sendBarsState(state: 'live' | 'reconnecting'): Promise<void>;
  /** Drops the page's WebSocket, like a gateway restart. */
  drop(): Promise<void>;
  /** My scripts, as /api/scripts serves them (apps/gateway/src/routes/scripts.ts). */
  scripts: MockScript[];
  /** Every script save the page made: POST for a new one, PUT for a new version. */
  readonly scriptSaves: { method: 'POST' | 'PUT'; body: Record<string, unknown> }[];
  /** Every rename the page made (PATCH), the new name as sent. */
  readonly scriptRenames: string[];
  /** The libraries scripts import, as /api/libraries serves them (routes/libraries.ts). */
  libraries: MockLibrary[];
  /** Every library change the page made: each PUT's path and code, each DELETE's path. */
  readonly libraryChanges: { method: 'PUT' | 'DELETE'; path: string; source?: string }[];
}

/** A library in the mock: its import path's parts, its code and when it was added. */
export interface MockLibrary {
  publisher: string;
  name: string;
  version: number;
  source: string;
  addedAt: number;
}

/** One of My scripts in the mock, every version kept. */
export interface MockScript {
  id: string;
  name: string;
  from: 'rsi' | 'volume' | null;
  versions: { version: number; savedAt: number; source: string }[];
}

const scriptSummary = (script: MockScript) => {
  const last = script.versions.at(-1) as MockScript['versions'][number];
  return {
    id: script.id,
    name: script.name,
    from: script.from,
    version: last.version,
    savedAt: last.savedAt,
  };
};

const savedScript = (script: MockScript) => ({
  ...scriptSummary(script),
  source: (script.versions.at(-1) as MockScript['versions'][number]).source,
  versions: script.versions.map(({ version, savedAt }) => ({ version, savedAt })),
});

export interface MockList {
  id: string;
  name: string;
  favorite: boolean;
  sections: WatchlistSection[];
}

const summaryOf = (list: MockList) => ({
  id: list.id,
  name: list.name,
  favorite: list.favorite,
  count: list.sections.reduce((sum, section) => sum + section.symbols.length, 0),
});

class MockGateway implements MockMarket {
  bars: Bar[] = makeBars();
  lists: MockList[] = [
    {
      id: 'watchlist',
      name: 'Watchlist',
      favorite: false,
      sections: structuredClone(DEFAULT_WATCHLIST.sections),
    },
  ];
  activeId = 'watchlist';
  private nextList = 1;

  get watchlist(): Watchlist {
    return { sections: this.openList().sections };
  }

  set watchlist(value: Watchlist) {
    this.openList().sections = structuredClone(value.sections);
  }

  private openList(): MockList {
    const list = this.lists.find((item) => item.id === this.activeId) ?? this.lists[0];
    if (!list) throw new Error('The mock has no lists');
    return list;
  }

  private index() {
    return { activeId: this.activeId, lists: this.lists.map(summaryOf) };
  }
  logoStatus: LogoStatus = {
    key: null,
    promptDismissed: true,
    syncedAt: null,
    syncing: false,
    syncError: null,
  };
  readonly savedKeys: string[] = [];
  stockKey: StockKeyStatus = {
    configured: true,
    source: 'file',
    keyId: '••••6789',
    sip: 'delayed',
  };
  readonly savedStockKeys: { keyId: string; secret: string }[] = [];
  olderCaps: OlderCapsStatus = {
    key: null,
    state: 'none',
    progress: 0,
    from: null,
    until: null,
    message: null,
    coins: { state: 'none', progress: 0, message: null },
  };
  readonly savedLcwKeys: string[] = [];
  stockNow = STOCK_NOW;
  readonly searchRequests: URLSearchParams[] = [];
  rates: ExchangeRates | null = { time: NOW, perDollar: { USD: 1, USDT: 1, EUR: 0.8, JPY: 150 } };
  ratesAsked = 0;
  readonly liveExchanges = new Set(MOCK_EXCHANGES.map((exchange) => exchange.id));
  readonly watchlistSaves: Watchlist[] = [];
  flags: FlagState = structuredClone(DEFAULT_FLAG_STATE);
  readonly flagSaves: FlagState[] = [];
  readonly closingSaves: ClosingRequest[] = [];
  drawings = new Map<string, Drawing[]>();
  readonly drawingSaves: SymbolDrawings[] = [];
  readonly droppedPanes: string[][] = [];
  readonly drawingRemovals: DrawingsRemoval[] = [];
  templates: DrawingTemplates = { tools: {} };
  readonly templateSaves: ToolTemplates[] = [];
  readonly images = new Map<string, Buffer>();
  readonly imageUploads: Buffer[] = [];
  private failingImages: 'unreachable' | { status: number; message: string } | null = null;
  readonly barRequests: URLSearchParams[] = [];
  readonly barSubscriptions: [string, string][] = [];
  readonly barSymbols: [string, string][] = [];
  scripts: MockScript[] = [];
  readonly scriptSaves: { method: 'POST' | 'PUT'; body: Record<string, unknown> }[] = [];
  readonly scriptRenames: string[] = [];
  libraries: MockLibrary[] = [];
  readonly libraryChanges: { method: 'PUT' | 'DELETE'; path: string; source?: string }[] = [];
  private nextScript = 1;
  private readonly page: Page;
  private socket: WebSocketRoute | null = null;
  private openCount = 0;
  private failingLoads = false;
  private refusedLoads = 0;
  private failingDrawings = false;
  private readonly subscriptions = new Map<
    string,
    { channel: string; symbol: string; resolution: string }
  >();
  private readonly series = new Map<string, Bar[]>();
  private readonly stockSeries = new Map<string, Bar[]>();

  constructor(page: Page) {
    this.page = page;
  }

  private saveFlags(body: unknown): FlagState | null {
    const saved = parseFlagState(body);
    if (!saved) return null;
    this.flags = saved;
    this.flagSaves.push(saved);
    return saved;
  }

  private saveDrawings(body: unknown): SymbolDrawings | null {
    const sent = parseSymbolDrawings(body);
    if (!sent) return null;
    // Each new or changed drawing stamped with the time, as the gateway does (D3c3).
    const before = this.drawings.get(sent.symbol) ?? [];
    const saved = { ...sent, drawings: stampDrawings(before, sent.drawings, Date.now()) };
    this.drawings.set(saved.symbol, saved.drawings);
    this.drawingSaves.push(saved);
    return saved;
  }

  /** How many drawings went, or null when it isn't a list of panes. */
  private dropPanes(body: unknown): number | null {
    const sent = (body as { panes?: unknown } | null)?.panes;
    const panes = Array.isArray(sent) ? sent.filter((pane) => typeof pane === 'string') : [];
    if (panes.length === 0) return null;
    this.droppedPanes.push(panes);
    let removed = 0;
    for (const [symbol, list] of this.drawings) {
      const kept = list.filter((drawing) => drawing.pane === null || !panes.includes(drawing.pane));
      removed += list.length - kept.length;
      if (kept.length !== list.length) this.drawings.set(symbol, kept);
    }
    return removed;
  }

  private saveTemplates(body: unknown): ToolTemplates | null {
    const saved = parseToolTemplates(body);
    if (!saved) return null;
    const tools = { ...this.templates.tools };
    if (saved.templates.length > 0) tools[saved.tool] = saved.templates;
    else delete tools[saved.tool];
    this.templates = { tools };
    this.templateSaves.push(saved);
    return saved;
  }

  private saveList(list: MockList, body: unknown): boolean {
    const saved = parseWatchlist(body);
    if (!saved) return false;
    list.sections = saved.sections;
    this.watchlistSaves.push(saved);
    return true;
  }

  /** What the page sent as it closed, kept as the gateway's routes keep it. */
  closing(request: ClosingRequest): void {
    this.closingSaves.push(request);
    const { method, path, body } = request;
    const list = this.lists.find((item) => path === `/api/watchlists/${item.id}`);
    const change =
      method === 'PATCH' && path === '/api/drawings' ? parseDrawingsChange(body) : null;
    if (change) {
      const { symbol } = change;
      this.saveDrawings({ symbol, drawings: withChange(this.drawings.get(symbol) ?? [], change) });
    } else if (method === 'PUT' && path === '/api/drawings') this.saveDrawings(body);
    else if (method === 'POST' && path === '/api/drawings/drop-panes') this.dropPanes(body);
    else if (method === 'PUT' && path === '/api/drawing-templates') this.saveTemplates(body);
    else if (method === 'PUT' && path === '/api/flags') this.saveFlags(body);
    else if (method === 'PUT' && list) this.saveList(list, body);
  }

  async install(pinClock: boolean): Promise<void> {
    if (pinClock) await this.page.clock.setFixedTime(NOW);
    await this.page.route(/\/api\/symbols\/resolve\?/, (route) => {
      const symbol = new URL(route.request().url()).searchParams.get('symbol') ?? '';
      if (stockInfoFor(symbol) && !this.stockKey.configured) {
        return route.fulfill({
          status: 424,
          json: { error: 'needs_key', message: 'US stock data needs your Alpaca key' },
        });
      }
      const info = infoFor(symbol) ?? stockInfoFor(symbol);
      const failure = formulaFailure(symbol);
      if (failure) {
        return route.fulfill({ status: 404, json: { error: 'unknown_symbol', ...failure } });
      }
      return info
        ? route.fulfill({ json: info })
        : route.fulfill({
            status: 404,
            json: { error: 'unknown_symbol', message: 'Binance does not list this symbol' },
          });
    });
    await this.page.route(/\/api\/logos\//, (route) => this.logos(route));
    await this.page.route(/\/api\/symbols\/search\?/, (route) => {
      const params = new URL(route.request().url()).searchParams;
      this.searchRequests.push(params);
      return route.fulfill({
        json: searchCatalog(
          [
            ...MOCK_CATALOG.map((entry) => ({
              ...entry,
              live: this.liveExchanges.has(entry.exchange),
            })),
            ...MOCK_STOCKS,
            ...MOCK_CRYPTOCAP,
          ],
          {
            query: params.get('query') ?? '',
            exchange: params.get('exchange'),
            category: params.get('category') as SearchCategory | null,
            offset: Number(params.get('offset') ?? 0),
            limit: Number(params.get('limit') ?? SEARCH_PAGE_SIZE),
          },
        ),
      });
    });
    await this.page.route(/\/api\/exchanges$/, (route) =>
      route.fulfill({
        json: {
          exchanges: [
            ...MOCK_EXCHANGES.map((exchange) => ({
              ...exchange,
              live: this.liveExchanges.has(exchange.id),
              market: 'crypto' as const,
            })),
            ...MOCK_STOCK_EXCHANGES,
            { id: 'CRYPTOCAP', name: 'CRYPTOCAP', live: true, market: 'crypto' as const },
          ],
        },
      }),
    );
    await this.page.route(/\/api\/rates$/, (route) => {
      this.ratesAsked++;
      return this.rates
        ? route.fulfill({ json: this.rates })
        : route.fulfill({ status: 502, json: { error: 'upstream_error', message: 'x' } });
    });
    await this.page.route(/\/api\/flags$/, (route) => {
      if (route.request().method() !== 'PUT') return route.fulfill({ json: this.flags });
      const saved = this.saveFlags(route.request().postDataJSON());
      return saved
        ? route.fulfill({ json: saved })
        : route.fulfill({ status: 400, json: { error: 'bad_request', message: 'x' } });
    });
    // The user's drawings, per symbol (apps/gateway/src/routes/drawings.ts): never the real file.
    await this.page.route(/\/api\/drawings(\?.*)?$/, (route) => {
      const request = route.request();
      if (this.failingDrawings) return route.abort('connectionrefused');
      if (request.method() === 'PUT') {
        const saved = this.saveDrawings(request.postDataJSON());
        return saved
          ? route.fulfill({ json: saved })
          : route.fulfill({ status: 400, json: { error: 'bad_request', message: 'x' } });
      }
      const symbol = drawingsKey(new URL(request.url()).searchParams.get('symbol') ?? '');
      return route.fulfill({ json: { symbol, drawings: this.drawings.get(symbol) ?? [] } });
    });
    // A removed indicator's drawings dropped for every symbol (D3c; the gateway's
    // POST /api/drawings/drop-panes): never the real file.
    await this.page.route(/\/api\/drawings\/drop-panes$/, (route) => {
      if (this.failingDrawings) return route.abort('connectionrefused');
      const removed = this.dropPanes(route.request().postDataJSON());
      return removed === null
        ? route.fulfill({ status: 400, json: { error: 'bad_request', message: 'x' } })
        : route.fulfill({ json: { removed } });
    });
    // "Manage layout drawings" (D3c3; the gateway's GET /api/drawings/symbols and POST
    // /api/drawings/remove): every symbol's drawings listed, and removed; never the real file.
    await this.page.route(/\/api\/drawings\/symbols$/, (route) => {
      if (this.failingDrawings) return route.abort('connectionrefused');
      const symbols = [...this.drawings]
        .filter(([, list]) => list.length > 0)
        .map(([symbol, list]) => ({ symbol, drawings: list.map(layoutDrawingOf) }));
      return route.fulfill({ json: { symbols } });
    });
    await this.page.route(/\/api\/drawings\/remove$/, (route) => {
      if (this.failingDrawings) return route.abort('connectionrefused');
      const removal = parseDrawingsRemoval(route.request().postDataJSON());
      if (!removal)
        return route.fulfill({ status: 400, json: { error: 'bad_request', message: 'x' } });
      this.drawingRemovals.push(removal);
      const list = this.drawings.get(removal.symbol) ?? [];
      const kept = removal.ids ? list.filter((drawing) => !removal.ids?.includes(drawing.id)) : [];
      this.drawings.set(removal.symbol, kept);
      return route.fulfill({
        json: { symbol: removal.symbol, removed: list.length - kept.length },
      });
    });
    // The user's drawing templates (apps/gateway/src/routes/drawingTemplates.ts): never the
    // real file.
    await this.page.route(/\/api\/drawing-templates$/, (route) => {
      const request = route.request();
      if (this.failingDrawings) return route.abort('connectionrefused');
      if (request.method() === 'PUT') {
        const saved = this.saveTemplates(request.postDataJSON());
        return saved
          ? route.fulfill({ json: saved })
          : route.fulfill({ status: 400, json: { error: 'bad_request', message: 'x' } });
      }
      return route.fulfill({ json: this.templates });
    });
    // The Image's pictures (D5d2; apps/gateway/src/routes/images.ts), kept here as the gateway
    // keeps them, by their SHA-256: never the real data/images/.
    await this.page.route(/\/api\/images(\/[^/?]*)?$/, (route) => {
      const request = route.request();
      const bad = (status: number, message: string) =>
        route.fulfill({ status, json: { error: 'bad_request', message } });
      if (request.method() === 'POST') {
        const bytes = request.postDataBuffer() ?? Buffer.alloc(0);
        this.imageUploads.push(bytes);
        const failure = this.failingImages;
        if (failure === 'unreachable') return route.abort('connectionrefused');
        if (failure) return bad(failure.status, failure.message);
        if (bytes.length > MAX_IMAGE_BYTES) return bad(413, PICTURE_PROBLEMS.bytes);
        const picture = readPicture(bytes);
        if (typeof picture === 'string') return bad(400, PICTURE_PROBLEMS[picture]);
        const file = `${createHash('sha256').update(bytes).digest('hex')}.${picture.type}`;
        this.images.set(file, bytes);
        return route.fulfill({ json: { file, ...picture } });
      }
      const file = decodeURIComponent(new URL(request.url()).pathname.split('/')[3] ?? '');
      const bytes = isImageFile(file) ? this.images.get(file) : undefined;
      if (!bytes) {
        return route.fulfill({
          status: 404,
          json: { error: 'not_found', message: 'No such image' },
        });
      }
      return route.fulfill({
        body: bytes,
        contentType: imageContentType(file),
        headers: { 'x-content-type-options': 'nosniff' },
      });
    });
    // The user's lists, as the gateway keeps them (apps/gateway/src/routes/watchlist.ts).
    await this.page.route(/\/api\/watchlists(\/[^?]*)?$/, (route) => {
      const request = route.request();
      const method = request.method();
      const [, id, action] = new URL(request.url()).pathname.split('/').slice(2);
      const bad = (message = 'x') =>
        route.fulfill({ status: 400, json: { error: 'bad_request', message } });
      const missing = () =>
        route.fulfill({ status: 404, json: { error: 'not_found', message: 'no such list' } });
      if (method === 'GET' && this.failingLoads) {
        this.refusedLoads++;
        return route.abort('connectionrefused');
      }
      if (!id) {
        if (method === 'GET') return route.fulfill({ json: this.index() });
        // POST: a new list, a copy, or an upload's
        const body = request.postDataJSON() as Record<string, unknown>;
        const name = parseWatchlistName(body.name);
        if (!name) return bad('A watchlist needs a name');
        const source =
          typeof body.copyOf === 'string' ? this.lists.find((l) => l.id === body.copyOf) : null;
        if (body.copyOf !== undefined && !source) return missing();
        const sections =
          body.sections === undefined ? [] : parseWatchlist({ sections: body.sections })?.sections;
        if (!sections) return bad();
        const list: MockList = {
          id: `l-${this.nextList++}`,
          name: uniqueListName(
            name,
            this.lists.map((l) => l.name),
          ),
          favorite: false,
          sections: source ? structuredClone(source.sections) : sections,
        };
        this.lists.push(list);
        if (body.activate !== false) this.activeId = list.id;
        return route.fulfill({ json: summaryOf(list) });
      }
      const list = this.lists.find((item) => item.id === id);
      if (!list) return missing();
      if (action === 'activate') {
        this.activeId = list.id;
        return route.fulfill({ json: this.index() });
      }
      if (method === 'GET') return route.fulfill({ json: list });
      if (method === 'PUT') {
        return this.saveList(list, request.postDataJSON()) ? route.fulfill({ json: list }) : bad();
      }
      if (method === 'PATCH') {
        const body = request.postDataJSON() as { name?: unknown; favorite?: unknown };
        if (body.name !== undefined) {
          const name = parseWatchlistName(body.name);
          if (!name) return bad();
          list.name = name;
        }
        if (typeof body.favorite === 'boolean') list.favorite = body.favorite;
        return route.fulfill({ json: summaryOf(list) });
      }
      if (method === 'DELETE') {
        if (this.lists.length === 1) return bad("The last watchlist can't be deleted");
        this.lists = this.lists.filter((item) => item !== list);
        // As the gateway: the open list hands over to the first one left.
        if (this.activeId === list.id) this.activeId = this.lists[0]?.id ?? '';
        return route.fulfill({ json: this.index() });
      }
      return bad();
    });
    // My scripts, as the gateway keeps them (apps/gateway/src/routes/scripts.ts).
    await this.page.route(/\/api\/scripts(\/[^?]*)?$/, (route) => {
      const request = route.request();
      const method = request.method();
      const [, id, versions, number] = new URL(request.url()).pathname.split('/').slice(2);
      const missing = () =>
        route.fulfill({
          status: 404,
          json: { error: 'not_found', message: 'There is no such script' },
        });
      // Saved a minute apart from the tests' fixed clock.
      const now = NOW + this.scriptSaves.length * 60_000;
      if (!id) {
        if (method === 'GET') {
          const scripts = [...this.scripts].sort(
            (a, b) => scriptSummary(b).savedAt - scriptSummary(a).savedAt,
          );
          return route.fulfill({ json: { scripts: scripts.map(scriptSummary) } });
        }
        const body = request.postDataJSON() as Record<string, unknown>;
        this.scriptSaves.push({ method: 'POST', body });
        const script: MockScript = {
          id: `s-${this.nextScript++}`,
          name: String(body.name).trim(),
          from: body.from === 'rsi' || body.from === 'volume' ? body.from : null,
          versions: [{ version: 1, savedAt: now, source: String(body.source) }],
        };
        this.scripts.push(script);
        return route.fulfill({ json: savedScript(script) });
      }
      const script = this.scripts.find((item) => item.id === id);
      if (!script) return missing();
      if (versions === 'versions') {
        const found = script.versions.find((item) => item.version === Number(number));
        return found ? route.fulfill({ json: found }) : missing();
      }
      if (method === 'PATCH') {
        const body = request.postDataJSON() as Record<string, unknown>;
        this.scriptRenames.push(String(body.name));
        script.name = String(body.name).trim();
      }
      if (method === 'PUT') {
        const body = request.postDataJSON() as Record<string, unknown>;
        this.scriptSaves.push({ method: 'PUT', body });
        const last = script.versions.at(-1) as MockScript['versions'][number];
        if (last.source !== body.source) {
          script.versions.push({
            version: last.version + 1,
            savedAt: now,
            source: String(body.source),
          });
        }
      }
      return route.fulfill({ json: savedScript(script) });
    });
    // The libraries scripts import, as the gateway keeps them (apps/gateway/src/routes/libraries.ts).
    await this.page.route(/\/api\/libraries(\/[^?]*)?$/, (route) => {
      const request = route.request();
      const method = request.method();
      const parts = new URL(request.url()).pathname.split('/').slice(3).map(decodeURIComponent);
      const byPath = (item: MockLibrary) => `${item.publisher}/${item.name}/${item.version}`;
      if (parts.length === 0 && method === 'GET') {
        const libraries = [...this.libraries].sort((a, b) => byPath(a).localeCompare(byPath(b)));
        return route.fulfill({ json: { libraries } });
      }
      const [publisher = '', name = '', version = ''] = parts;
      const path = `${publisher}/${name}/${version}`;
      const others = this.libraries.filter(
        (item) => byPath(item).toLowerCase() !== path.toLowerCase(),
      );
      if (method === 'PUT') {
        const source = String((request.postDataJSON() as { source?: unknown }).source);
        this.libraryChanges.push({ method: 'PUT', path, source });
        const library = { publisher, name, version: Number(version), source, addedAt: NOW };
        this.libraries = [...others, library];
        return route.fulfill({ json: library });
      }
      if (method === 'DELETE') {
        this.libraryChanges.push({ method: 'DELETE', path });
        if (others.length === this.libraries.length) {
          return route.fulfill({
            status: 404,
            json: { error: 'not_found', message: `There's no library ${path}` },
          });
        }
        this.libraries = others;
        return route.fulfill({ json: { libraries: others } });
      }
      return route.fulfill({ status: 400, json: { error: 'bad_request', message: 'Bad request' } });
    });
    await this.page.route(/\/api\/bars\?/, (route) => {
      const params = new URL(route.request().url()).searchParams;
      this.barRequests.push(params);
      const to = params.get('to');
      const countBack = Number(params.get('countBack') ?? 300);
      const symbol = params.get('symbol') ?? '';
      const resolution = params.get('resolution') ?? '1D';
      const session = params.get('session') === 'extended' ? 'extended' : 'regular';
      const factor = capScale(symbol);
      const bars = stockInfoFor(symbol)
        ? this.stockBarsFor(resolution, session)
        : (formulaBars(symbol, this.barsFor(resolution)) ??
          this.barsFor(resolution).map((bar) => scaled(bar, factor)));
      const eligible = bars.filter((bar) => to === null || bar.time < Number(to));
      const hasMore = eligible.length > countBack;
      // The fake's bars are each pair's whole history, as Binance's are: it vouches for them.
      return route.fulfill({
        json: { bars: eligible.slice(-countBack), hasMore, fromListing: !hasMore },
      });
    });
    await this.page.route(/\/api\/stocks\/key$/, (route) => {
      const request = route.request();
      if (request.method() === 'PUT') {
        const body = request.postDataJSON() as { keyId?: unknown; secret?: unknown };
        const key = { keyId: String(body.keyId ?? ''), secret: String(body.secret ?? '') };
        this.savedStockKeys.push(key);
        if (!key.keyId.startsWith('PK') || key.secret.length < 8) {
          return route.fulfill({
            status: 424,
            json: {
              error: 'needs_key',
              message: "Alpaca didn't accept the key; check it and enter it again",
            },
          });
        }
        this.stockKey = {
          configured: true,
          source: 'file',
          keyId: `••••${key.keyId.slice(-4)}`,
          sip: 'delayed',
        };
      } else if (request.method() === 'DELETE') {
        this.stockKey = { configured: false, source: null, keyId: null, sip: null };
      }
      return route.fulfill({ json: this.stockKey });
    });
    await this.page.route(/\/api\/older-caps(\/key)?$/, (route) => {
      const request = route.request();
      const isKey = new URL(request.url()).pathname.endsWith('/key');
      if (isKey && request.method() === 'PUT') {
        const key = String((request.postDataJSON() as { key?: unknown }).key ?? '');
        this.savedLcwKeys.push(key);
        if (key.trim() !== MOCK_LCW_KEY) {
          return route.fulfill({
            status: 400,
            json: { error: 'bad_request', message: 'Live Coin Watch rejected this key' },
          });
        }
        this.olderCaps = {
          ...this.olderCaps,
          key: { masked: `••••${MOCK_LCW_KEY.slice(-4)}`, source: 'file' },
          state: this.olderCaps.state === 'done' ? 'done' : 'loading',
          message: null,
        };
      } else if (isKey && request.method() === 'DELETE') {
        this.olderCaps = {
          ...this.olderCaps,
          key: null,
          state: this.olderCaps.state === 'done' ? 'done' : 'none',
        };
      }
      return route.fulfill({ json: this.olderCaps });
    });
    await this.page.routeWebSocket(/\/ws$/, (socket) => this.accept(socket));
  }

  /** The history this mock serves a stock for an interval and session. */
  stockBarsFor(resolution: string, session: SessionHours = 'regular'): Bar[] {
    const key = `${resolution}|${session}|${this.stockNow}`;
    let bars = this.stockSeries.get(key);
    if (!bars) {
      bars = makeStockBars(resolution, 1_500, session, this.stockNow);
      this.stockSeries.set(key, bars);
    }
    return bars;
  }

  /** The history this mock serves for an interval. */
  setIntervalBars(resolution: string, bars: Bar[]): void {
    this.series.set(resolution, bars);
  }

  barsFor(resolution: string): Bar[] {
    if (resolution === '1D') return this.bars;
    let bars = this.series.get(resolution);
    if (!bars) {
      bars = resolution.endsWith('T') ? makeTickBars() : makeIntervalBars(resolution);
      this.series.set(resolution, bars);
    }
    return bars;
  }

  activeSubscriptions(): string[] {
    return [...this.subscriptions.keys()];
  }

  /** The gateway's logo routes: MOCK_KEY works; XRP and LINK have logos once synced. */
  private logos(route: Route) {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/api/logos/exchange/')) {
      return this.logoStatus.syncedAt
        ? route.fulfill({ body: LOGO_PNG, contentType: 'image/png' })
        : route.fulfill({ status: 204 });
    }
    if (path.startsWith('/api/logos/coin/')) {
      const base = path.split('/').at(-1);
      return this.logoStatus.syncedAt && (base === 'XRP' || base === 'LINK')
        ? route.fulfill({ body: LOGO_PNG, contentType: 'image/png' })
        : route.fulfill({ status: 204 });
    }
    if (path === '/api/logos/key' && request.method() === 'PUT') {
      const key = String((request.postDataJSON() as { key?: unknown }).key ?? '');
      this.savedKeys.push(key);
      if (key.trim() !== MOCK_KEY) {
        return route.fulfill({
          status: 400,
          json: { error: 'bad_request', message: 'CoinGecko rejected this key' },
        });
      }
      this.logoStatus = {
        ...this.logoStatus,
        key: { masked: '••••3f9a', plan: 'demo', source: 'file' },
        syncedAt: NOW,
      };
    } else if (path === '/api/logos/key' && request.method() === 'DELETE') {
      this.logoStatus = { ...this.logoStatus, key: null };
    } else if (path === '/api/logos/prompt-dismissed') {
      this.logoStatus = { ...this.logoStatus, promptDismissed: true };
    }
    return route.fulfill({ json: this.logoStatus });
  }

  quoteIds(): Map<string, string> {
    const ids = new Map<string, string>();
    for (const [id, sub] of this.subscriptions)
      if (sub.channel === 'quotes') ids.set(sub.symbol, id);
    return ids;
  }

  sendQuoteNow(id: string, last: number, prevClose: number | null): void {
    this.socket?.send(JSON.stringify({ type: 'quote', id, last, prevClose }));
  }

  failWatchlistLoads(failing: boolean): void {
    this.failingLoads = failing;
  }

  failDrawings(failing: boolean): void {
    this.failingDrawings = failing;
  }

  failImages(failure: 'unreachable' | { status: number; message: string } | null): void {
    this.failingImages = failure;
  }

  refusedWatchlistLoads(): number {
    return this.refusedLoads;
  }

  async sendQuote(symbol: string, last: number, prevClose: number | null): Promise<void> {
    let id: string | undefined;
    await expect
      .poll(() => {
        id = [...this.subscriptions].find(
          ([, sub]) => sub.channel === 'quotes' && sub.symbol === symbol,
        )?.[0];
        return id;
      })
      .toBeTruthy();
    this.socket?.send(JSON.stringify({ type: 'quote', id, last, prevClose }));
  }

  connections(): number {
    return this.openCount;
  }

  async subscribed(channel: 'bars' | 'book'): Promise<string> {
    let id: string | undefined;
    await expect
      .poll(() => {
        id = [...this.subscriptions].find(([, sub]) => sub.channel === channel)?.[0];
        return id;
      })
      .toBeTruthy();
    return id as string;
  }

  /** How many streams of a channel are open (the chart's, a request's, an alert's). */
  streams(channel: 'bars' | 'book' | 'quotes'): number {
    return [...this.subscriptions.values()].filter((sub) => sub.channel === channel).length;
  }

  /**
   * A bar on the chart's stream, and on every other stream of the same symbol and timeframe (an
   * alert's runs its own), as the gateway sends each of its subscribers.
   */
  async sendBar(bar: Bar, historical = false): Promise<void> {
    const id = await this.subscribed('bars');
    const first = this.subscriptions.get(id);
    for (const [other, sub] of this.subscriptions) {
      if (sub.channel !== 'bars' || sub.symbol !== first?.symbol) continue;
      if (sub.resolution !== first.resolution) continue;
      this.socket?.send(JSON.stringify({ type: 'bar', id: other, bar, historical }));
    }
  }

  async sendBarOn(symbol: string, resolution: string, bar: Bar): Promise<void> {
    const streams = () =>
      [...this.subscriptions].filter(
        ([, sub]) =>
          sub.channel === 'bars' && sub.symbol === symbol && sub.resolution === resolution,
      );
    await expect.poll(() => streams().length).toBeGreaterThan(0);
    for (const [id] of streams()) {
      this.socket?.send(JSON.stringify({ type: 'bar', id, bar, historical: false }));
    }
  }

  async sendBook(bid: number, ask: number): Promise<void> {
    const id = await this.subscribed('book');
    this.socket?.send(JSON.stringify({ type: 'book', id, bid, ask }));
  }

  async sendBarsState(state: 'live' | 'reconnecting'): Promise<void> {
    const id = await this.subscribed('bars');
    this.socket?.send(JSON.stringify({ type: 'status', id, state }));
  }

  async drop(): Promise<void> {
    this.subscriptions.clear();
    await this.socket?.close();
  }

  private accept(socket: WebSocketRoute): void {
    // A page loaded again starts with none, as on the gateway: its last socket's went with it.
    this.subscriptions.clear();
    this.socket = socket;
    this.openCount++;
    socket.send(
      JSON.stringify({ type: 'hello', protocolVersion: PROTOCOL_VERSION, serverTime: NOW }),
    );
    socket.onMessage((raw) => {
      const message = JSON.parse(String(raw)) as {
        type: string;
        id: string;
        channel: string;
        symbol: string;
        resolution?: string;
        session?: SessionHours;
      };
      if (message.type === 'subscribe') {
        this.subscriptions.set(message.id, {
          channel: message.channel,
          symbol: message.symbol,
          resolution: message.resolution ?? '1D',
        });
        const isStock = stockInfoFor(message.symbol) !== null;
        if (isStock && !this.stockKey.configured) {
          socket.send(
            JSON.stringify({
              type: 'error',
              id: message.id,
              code: 'needs_key',
              message: 'US stock data needs your Alpaca key',
            }),
          );
          return;
        }
        if (message.channel === 'quotes' && !infoFor(message.symbol) && !isStock) {
          socket.send(
            JSON.stringify({
              type: 'error',
              id: message.id,
              code: 'unknown_symbol',
              message: 'Binance does not list this symbol',
            }),
          );
          return;
        }
        socket.send(JSON.stringify({ type: 'status', id: message.id, state: 'live' }));
        if (message.channel === 'quotes') {
          const { last, prevClose } = quoteFor(message.symbol);
          socket.send(JSON.stringify({ type: 'quote', id: message.id, last, prevClose }));
          return;
        }
        const resolution = message.resolution ?? '1D';
        if (message.channel === 'bars') {
          this.barSubscriptions.push([message.id, resolution]);
          this.barSymbols.push([message.symbol, resolution]);
        }
        const last = (
          isStock ? this.stockBarsFor(resolution, message.session) : this.barsFor(resolution)
        ).at(-1);
        if (message.channel === 'bars' && last) {
          const bar =
            formulaBars(message.symbol, [last])?.[0] ?? scaled(last, capScale(message.symbol));
          socket.send(JSON.stringify({ type: 'bar', id: message.id, bar, historical: false }));
        }
      } else if (message.type === 'unsubscribe') {
        this.subscriptions.delete(message.id);
      }
    });
  }
}

export interface ConsoleGuard {
  /** Console errors and warnings seen so far. */
  readonly problems: string[];
  /** Lets this test log messages matching `pattern` (e.g. an expected 404). */
  allow(pattern: RegExp): void;
}

export const test = base.extend<{
  market: MockMarket;
  consoleGuard: ConsoleGuard;
  /**
   * Leaves the page's clock alone. The pinned clock stands in for requestAnimationFrame and
   * performance.now with timer-driven, whole-millisecond versions, so frame timing needs this.
   */
  realClock: boolean;
}>({
  realClock: [false, { option: true }],
  consoleGuard: [
    async ({ page }, use) => {
      const problems: string[] = [];
      const allowed: RegExp[] = [];
      page.on('console', (message) => {
        if (message.type() === 'error' || message.type() === 'warning')
          problems.push(message.text());
      });
      page.on('pageerror', (error) => problems.push(error.message));
      await use({ problems, allow: (pattern) => allowed.push(pattern) });
      // Every test fails on an unexpected console error or warning.
      expect(problems.filter((text) => !allowed.some((pattern) => pattern.test(text)))).toEqual([]);
    },
    { auto: true },
  ],
  market: [
    async ({ page, realClock }, use) => {
      const gateway = new MockGateway(page);
      const stop = await takeClosing(page, (request) => gateway.closing(request));
      await gateway.install(!realClock);
      await use(gateway);
      // The page is still open here and closes next: what it sends then goes nowhere.
      await stop();
    },
    { auto: true },
  ],
});

// ---- reading the chart (window.__tradingNerd is installed in dev builds) ----

export interface ChartState {
  logicalRange: { from: number; to: number } | null;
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
  lastPriceLabel: { text: string; countdown: string | null; color: string } | null;
  extendedPriceLabel: { text: string; tag: string; color: string } | null;
  sessionBands: { left: number; right: number; color: string }[];
  priceAxisWidth: number;
  indicators: {
    id: string;
    kind: string;
    hidden: boolean;
    pane: number;
    /** Each drawn plot; for marks, how many it drew last. */
    plots: {
      id: string;
      start: number;
      points: number;
      ghost: boolean;
      type: string;
      marks: number;
    }[];
    levels: number;
    fills: { id: string; gradient: boolean }[];
    /** A script's backgrounds, by id. */
    backgrounds: string[];
    valueLabels: string[];
    /** How many of each drawing a script has on the chart, and its labels' and cells' text. */
    drawings: {
      labels: number;
      lines: number;
      boxes: number;
      tables: number;
      polylines: number;
      linefills: number;
      texts: string[];
      /** How many the last frame painted: those in view, at prices on the scale. */
      painted: { labels: number; lines: number; boxes: number; tables: number };
    };
    /** A strategy's fills, and how many the last frame marked; null for an indicator. */
    trades: { fills: number; painted: number; closed: number; open: number } | null;
    /** What stopped a script, if anything did. */
    error: string | null;
    /** A script in a worker without results for the chart's bars yet, or messages unanswered. */
    calculating: boolean;
  }[];
  /** The chart's bars a script's barcolor() colors: each one's index and body color. */
  barColors: { index: number; color: string }[];
  panes: { height: number; stretch: number; autoScale: boolean; logScale: boolean }[];
}

/** The chart's gesture constants (packages/chart/src/tuning.ts). */
export interface GestureTuning {
  zoomStep: number;
  pinchStep: number;
  panFactor: number;
  priceStep: number;
  priceAnchor: 'center' | 'pointer' | 'lastPrice';
  priceReversed: boolean;
}

interface DebugChart {
  debugState(): ChartState;
  debugBars(): Bar[];
  barX(index: number): number | null;
  timeAtBar(index: number): number | null;
  priceToY(price: number): number | null;
  yToPrice(y: number): number | null;
  scrollBars(bars: number): void;
  gestureTuning(): GestureTuning;
  timeLabel(time: number): string;
  priceLabel(price: number): string;
}

type DebugWindow = { __tradingNerd?: { chart: DebugChart | null } };

export async function chartState(page: Page): Promise<ChartState> {
  const state = await page.evaluate(
    () => (window as unknown as DebugWindow).__tradingNerd?.chart?.debugState() ?? null,
  );
  if (!state) throw new Error('The chart is not mounted');
  return state;
}

/** The bars the chart holds, oldest first. */
export async function chartBars(page: Page): Promise<Bar[]> {
  const bars = await page.evaluate(
    () => (window as unknown as DebugWindow).__tradingNerd?.chart?.debugBars() ?? null,
  );
  if (!bars) throw new Error('The chart is not mounted');
  return bars;
}

/** The gesture constants the chart is using right now. */
export async function chartTuning(page: Page): Promise<GestureTuning> {
  const tuning = await page.evaluate(
    () => (window as unknown as DebugWindow).__tradingNerd?.chart?.gestureTuning() ?? null,
  );
  if (!tuning) throw new Error('The chart is not mounted');
  return tuning;
}

/** The crosshair's time label for a bar time, as the chart draws it. */
export async function chartTimeLabel(page: Page, time: number): Promise<string> {
  return page.evaluate((value) => {
    const chart = (window as unknown as DebugWindow).__tradingNerd?.chart;
    if (!chart) throw new Error('The chart is not mounted');
    return chart.timeLabel(value);
  }, time);
}

/** A price as the chart's price scale labels it. */
export async function chartPriceLabel(page: Page, price: number): Promise<string> {
  return page.evaluate((value) => {
    const chart = (window as unknown as DebugWindow).__tradingNerd?.chart;
    if (!chart) throw new Error('The chart is not mounted');
    return chart.priceLabel(value);
  }, price);
}

/**
 * Hides the drawings toolbar before the page loads, as it was in the user's October reference
 * screenshots (docs/reference/01-07), so their layout and pixels compare like with like.
 */
export async function hideDrawingToolbar(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.localStorage.setItem('tn.drawings.toolbar', JSON.stringify({ toolbarShown: false }));
  });
}

/** Waits until the chart shows data, then returns its state. */
export async function openChart(page: Page, url = '/'): Promise<ChartState> {
  await page.goto(url);
  await expect
    .poll(async () => {
      const state = await page.evaluate(
        () => (window as unknown as DebugWindow).__tradingNerd?.chart?.debugState() ?? null,
      );
      return state?.barCount ?? 0;
    })
    .toBeGreaterThan(0);
  return chartState(page);
}

export async function chartCall<T>(
  page: Page,
  method: 'barX' | 'timeAtBar' | 'priceToY' | 'yToPrice' | 'scrollBars',
  arg: number,
): Promise<T> {
  return page.evaluate(
    ([name, value]) => {
      const chart = (window as unknown as DebugWindow).__tradingNerd?.chart;
      if (!chart) throw new Error('The chart is not mounted');
      return (chart[name as 'barX'] as (v: number) => unknown)(value as number);
    },
    [method, arg] as const,
  ) as Promise<T>;
}

/** Bar spacing of a visible logical range, as Lightweight Charts defines it. */
export const spacingOf = (range: { from: number; to: number }, width: number) =>
  width / (range.to - range.from + 1);

/** Fractional bar index under pane x, as Lightweight Charts maps it. */
export const indexAtX = (range: { from: number; to: number }, width: number, x: number) =>
  range.to + 0.5 - (width - 1 - x) / spacingOf(range, width);

/** Page coordinates of the chart pane's top-left corner. */
export async function paneOrigin(page: Page): Promise<{ x: number; y: number }> {
  const box = await page.getByRole('main', { name: 'Chart' }).boundingBox();
  if (!box) throw new Error('Chart panel not visible');
  return { x: box.x, y: box.y };
}

/**
 * Waits for the chart to apply pending view changes. Lightweight Charts applies range and
 * scroll changes on its next animation frame; two frames make sure that has happened.
 */
export async function settle(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}

export interface WheelInit {
  deltaX?: number;
  deltaY?: number;
  ctrlKey?: boolean;
  shiftKey?: boolean;
}

/**
 * Fires wheel events at a chart position (pane px; past the pane's right edge is the price
 * axis), all within one frame, with exact deltas, at whatever element is there, as real input
 * would be. (Playwright's mouse.wheel goes through Chromium, which halves synthetic deltas at
 * 2× device scale.)
 */
export async function dispatchWheel(
  page: Page,
  x: number,
  y: number,
  events: readonly WheelInit[],
): Promise<void> {
  await page.evaluate(
    ([px, py, list]) => {
      const main = document.querySelector('main');
      if (!main) throw new Error('Chart panel not found');
      const box = main.getBoundingClientRect();
      const clientX = box.left + (px as number);
      const clientY = box.top + (py as number);
      const target = document.elementFromPoint(clientX, clientY);
      if (!(target instanceof HTMLCanvasElement)) throw new Error(`No chart canvas at ${px},${py}`);
      for (const init of list as WheelInit[]) {
        target.dispatchEvent(
          new WheelEvent('wheel', {
            ...init,
            clientX,
            clientY,
            deltaMode: 0,
            bubbles: true,
            cancelable: true,
          }),
        );
      }
    },
    [x, y, events] as const,
  );
}
