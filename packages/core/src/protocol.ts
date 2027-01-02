import { MAX_FORMULA_LENGTH } from './formula.ts';
import { type Bar, type BarsResponse, isSymbolKind, type SymbolInfo } from './market.ts';
import { isSessionHours, parseMarketSchedule, type SessionHours } from './schedule.ts';

/**
 * Wire protocol between the UI and the local gateway.
 * Bump PROTOCOL_VERSION on any breaking change so a stale UI can tell it needs a reload.
 */
/**
 * 3: tick bars, whose `time` is a bar number and `start` their first trade's time.
 * 4: the `quotes` channel for watchlist rows.
 * 5: US stocks: symbol kinds, time zones, data delays and trading calendars; `needs_key`.
 * 6: extended hours: bars of a session (`session` on bar requests and subscriptions).
 * 7: several watchlists (/api/watchlists); `not_found`.
 * 8: CRYPTOCAP market caps: the `index` kind and a symbol's price `format`.
 * 9: formulas (spreads): the `spread` kind, symbols up to 256 characters, and an unknown
 *    symbol's `suggestion`.
 * 10: indicators: a history page's `fromListing`.
 * 11: Pine scripts: My scripts and their versions (/api/scripts).
 * 12: Pine libraries the scripts import, their code pasted by the user (/api/libraries).
 * 13: the user's drawings, per symbol (/api/drawings).
 * 14: channels and pitchforks among the drawings: three-point tools, levels, fills and a
 *     regression trend's inputs.
 * 15: a drawing's place under the chart's bars (`below`), as Visual order's Send to back leaves it.
 * 16: drawing templates, a style saved under a name for one tool (/api/drawing-templates).
 * 17: a drawing's name (the Object tree's Rename), and dropping a removed indicator's drawings
 *     for every symbol (/api/drawings/drop-panes).
 * 18: groups of drawings: each drawing's `groups`, the groups it's in, the outermost first.
 * 19: "Manage layout drawings": each drawing's last change (`modified`), every symbol's drawings
 *     listed (/api/drawings/symbols) and removed (/api/drawings/remove).
 * 20: the geometric shapes (D4a): eight tools, up to four points each, and a rectangle's
 *     `middleLine` in a drawing's style.
 * 21: the Path, Polyline, Brush and Highlighter (D4b), with any number of points and a
 *     polyline's `closed`; a curve's and a double curve's bend points on the curve, an older
 *     file's converted once.
 * 22: the Arrows (D4c): the Arrow marker, the Arrow, the Arrow mark up and the Arrow mark down.
 * 23: the Text (D5a): its box round its text (a background, a border, Text wrap and its width,
 *     in every drawing's text) and an anchored drawing's place on its pane.
 * 24: typing on lines: a vertical line's Text orientation (`orientation` in every drawing's
 *     text), its text level or along the line.
 * 25: the notes (D5b): the Note, Price note, Pin, Callout, Comment, Price label and Flag mark,
 *     and a Price note's label (`label` in every drawing's style).
 * 26: the Table and the Signpost (D5c): a Table's grid (`table`: its cells' text, its columns'
 *     widths and its rows' heights) and a Signpost's height (`position`) in every drawing.
 * 27: a vertical line's Extend (`extendPanes` in every drawing's style): through every pane, an
 *     older file's as before, or in its own alone.
 * 28: emojis and icons (D5d1): the Emoji and Icon tools, an emoji's or icon's look (`glyph`: its
 *     emoji or icon, size and angle) in every drawing, and a Signpost's Emoji pin (`pin` in every
 *     drawing's style).
 * 29: the Image (D5d2): a picture of one's own on the chart (`image`: its file, its own size and
 *     its box, in every drawing), its Transparency (`transparency` in every drawing's style), and
 *     the pictures kept by the gateway (POST /api/images, GET /api/images/:file).
 * 30: the measurers (D6a): the Price range, the Date range and the Date and price range; a
 *     Date range's Extend top and bottom (`extendTop`, `extendBottom`), a Date and price range's
 *     `border` and a measurer's label switch (`label.filled`) in every drawing's style, and the
 *     Volume among its stats (`stats.volume`).
 * 31: the first Fib tools (D7a): the Fib retracement, the Trend-based fib extension and the Fib
 *     channel, with their settings (`fib` in every drawing's style) and a text on each level
 *     (`text` in every level).
 * 32: four more Fib tools (D7c): the Fib time zone, the Fib speed resistance fan, the Trend-based
 *     fib time and the Pitchfan; the fan's Time levels (`timeLevels`), its labels' sides
 *     (`labelSides`) and its Grid (`grid`) in every drawing's style; a level's coefficient up to
 *     1,000 either way (it was 100).
 * 33: one paint order for the drawings, the indicators and the candles: a drawing's place in it
 *     (`z`) in place of `below`; an older file's drawings go behind the candles, once.
 * 34: the round Fib tools (D7d): the Fib circles, spiral, speed resistance arcs and wedge; the
 *     arcs' Full circles (`fib.fullCircles`) and the spiral's Counterclockwise
 *     (`fib.counterclockwise`) in every drawing's style.
 * 35: the Gann tools (D7e): the Gann box, square, square fixed and fan, with their own settings
 *     (`gann` in every drawing's style: a box's second background and its Angles, a square's fans,
 *     arcs and corner labels).
 * 36: PATCH /api/drawings: what changed of a symbol's drawings, for the last save as the page
 *     closes.
 * 37: the chart patterns (D8a): the XABCD, Cypher, Head and shoulders, ABCD, Triangle and Three
 *     drives patterns, with four, five or seven points each.
 * 38: the Elliott waves (D8b): the impulse, correction, triangle, double combo and triple combo
 *     waves, with four or six points each, and their degree (`degree`) in every drawing's style.
 * 39: the cycles (D8c): Cyclic lines, Time cycles and the Sine line, with two points each.
 * 40: the positions (D9a): the Long position and the Short position, with four points each, and
 *     their settings (`position` in every drawing's style); currencies' rates for an account in
 *     another currency than the symbol's (GET /api/rates).
 * 41: the other forecasting tools (D9b): the Position forecast, the Bars pattern, the Ghost feed
 *     and the Sector, with their settings (`forecast`, `pattern`, `ghost` and `sector` in every
 *     drawing's style), a pattern's copied bars (`bars`) and what a feed's candles are made from
 *     (`seed`).
 * 42: the volume-based tools (D9c): the Anchored VWAP, the Fixed range volume profile and the
 *     Anchored volume profile, with their settings (`vwap` and `profile` in their own drawings'
 *     styles, null in every other's).
 */
export const PROTOCOL_VERSION = 42;

/** Body of GET /api/health. */
export interface HealthResponse {
  status: 'ok';
  protocolVersion: number;
  uptimeSec: number;
  /** Gateway clock in epoch ms. */
  serverTime: number;
}

export const ERROR_CODES = [
  'bad_request',
  'unknown_symbol',
  'unsupported_resolution',
  'upstream_error',
  'rate_limited',
  'too_many_subscriptions',
  'internal_error',
  /** The data needs a key the user hasn't given yet (US stocks: Alpaca's). */
  'needs_key',
  /** Something asked for by id doesn't exist (a watchlist). */
  'not_found',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

/** Body of every REST error response. */
export interface ApiErrorBody {
  error: ErrorCode;
  message: string;
  /**
   * What to use instead, when the gateway can tell: a formula with its symbol we don't have
   * swapped for one we do (EURONEXT:USDC → CRYPTOCAP:USDC beside market caps).
   */
  suggestion?: string;
}

/** Health of one live subscription: `reconnecting` while the exchange feed is down. */
export type StreamState = 'live' | 'reconnecting';

/** Messages the gateway sends over the WebSocket. */
export type ServerMessage =
  | { type: 'hello'; protocolVersion: number; serverTime: number }
  | { type: 'pong'; t: number }
  /** Live bar update. `historical` marks a late correction to a bar before the current one. */
  | { type: 'bar'; id: string; bar: Bar; historical: boolean }
  /** Best bid and ask. */
  | { type: 'book'; id: string; bid: number; ask: number }
  /**
   * A watchlist quote: the last price and the previous daily bar's close, which TradingView
   * measures the day's change against (null for a symbol listed today).
   */
  | { type: 'quote'; id: string; last: number; prevClose: number | null }
  | { type: 'status'; id: string; state: StreamState }
  | { type: 'error'; id: string | null; code: ErrorCode; message: string };

/** Messages the UI sends over the WebSocket. */
export type ClientMessage =
  | { type: 'ping'; t: number }
  | {
      type: 'subscribe';
      id: string;
      channel: 'bars';
      symbol: string;
      resolution: string;
      /** Intraday bars of the regular session (the default) or with pre- and post-market. */
      session?: SessionHours;
    }
  | { type: 'subscribe'; id: string; channel: 'book'; symbol: string }
  | { type: 'subscribe'; id: string; channel: 'quotes'; symbol: string }
  | { type: 'unsubscribe'; id: string };

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isShortString = (v: unknown, max = 64): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= max;
const isErrorCode = (v: unknown): v is ErrorCode => ERROR_CODES.includes(v as ErrorCode);

function parseObject(raw: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** Validates a bar received from outside; all six fields must be finite numbers. */
export function parseBar(value: unknown): Bar | null {
  if (typeof value !== 'object' || value === null) return null;
  const { time, open, high, low, close, volume, start } = value as Record<string, unknown>;
  if (
    !isNumber(time) ||
    !isNumber(open) ||
    !isNumber(high) ||
    !isNumber(low) ||
    !isNumber(close) ||
    !isNumber(volume) ||
    (start !== undefined && !isNumber(start))
  ) {
    return null;
  }
  const bar: Bar = { time, open, high, low, close, volume };
  if (start !== undefined) bar.start = start;
  return bar;
}

/**
 * Validates GET /api/bars output: bars must be valid and strictly ascending. A page without
 * `fromListing` (a gateway before protocol 10) doesn't vouch for a listing.
 */
export function parseBarsResponse(value: unknown): BarsResponse | null {
  if (typeof value !== 'object' || value === null) return null;
  const { bars, hasMore, fromListing = false } = value as Record<string, unknown>;
  if (!Array.isArray(bars) || typeof hasMore !== 'boolean' || typeof fromListing !== 'boolean') {
    return null;
  }
  const parsed: Bar[] = [];
  for (const item of bars) {
    const bar = parseBar(item);
    const previous = parsed.at(-1);
    if (!bar || (previous && bar.time <= previous.time)) return null;
    parsed.push(bar);
  }
  return { bars: parsed, hasMore, fromListing: fromListing && !hasMore };
}

/** Validates GET /api/symbols/resolve output. */
export function parseSymbolInfo(value: unknown): SymbolInfo | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  const strings = ['id', 'exchange', 'exchangeName', 'ticker', 'base', 'quote', 'description'];
  if (!strings.every((key) => typeof v[key] === 'string')) return null;
  if (!isSymbolKind(v.type) || !isNumber(v.tickSize) || v.tickSize <= 0) return null;
  if (!isNumber(v.pricePrecision) || !Number.isInteger(v.pricePrecision) || v.pricePrecision < 0) {
    return null;
  }
  if (!Array.isArray(v.resolutions) || !v.resolutions.every((r) => typeof r === 'string'))
    return null;
  if (typeof v.timezone !== 'string' || v.timezone === '') return null;
  if (!isNumber(v.delayMs) || v.delayMs < 0 || typeof v.hasBook !== 'boolean') return null;
  if (v.format !== undefined && v.format !== 'price' && v.format !== 'volume') return null;
  const schedule = v.schedule === undefined ? undefined : parseMarketSchedule(v.schedule);
  if (schedule === null) return null;
  const info: SymbolInfo = {
    id: v.id as string,
    exchange: v.exchange as string,
    exchangeName: v.exchangeName as string,
    ticker: v.ticker as string,
    base: v.base as string,
    quote: v.quote as string,
    description: v.description as string,
    type: v.type,
    tickSize: v.tickSize,
    pricePrecision: v.pricePrecision,
    resolutions: [...(v.resolutions as string[])],
    timezone: v.timezone,
    delayMs: v.delayMs,
    hasBook: v.hasBook,
  };
  if (v.format !== undefined) info.format = v.format;
  if (schedule) info.schedule = schedule;
  return info;
}

/** Validates a REST error body. */
export function parseApiError(value: unknown): ApiErrorBody | null {
  if (typeof value !== 'object' || value === null) return null;
  const { error, message, suggestion } = value as Record<string, unknown>;
  if (!isErrorCode(error) || typeof message !== 'string') return null;
  return typeof suggestion === 'string' && suggestion.length <= MAX_FORMULA_LENGTH
    ? { error, message, suggestion }
    : { error, message };
}

/** Parses a gateway → UI message. Returns null for anything malformed or unknown. */
export function parseServerMessage(raw: string): ServerMessage | null {
  const msg = parseObject(raw);
  if (!msg) return null;
  switch (msg.type) {
    case 'hello':
      return isNumber(msg.protocolVersion) && isNumber(msg.serverTime)
        ? { type: 'hello', protocolVersion: msg.protocolVersion, serverTime: msg.serverTime }
        : null;
    case 'pong':
      return isNumber(msg.t) ? { type: 'pong', t: msg.t } : null;
    case 'bar': {
      const bar = parseBar(msg.bar);
      return isShortString(msg.id) && bar && typeof msg.historical === 'boolean'
        ? { type: 'bar', id: msg.id, bar, historical: msg.historical }
        : null;
    }
    case 'book':
      return isShortString(msg.id) && isNumber(msg.bid) && isNumber(msg.ask)
        ? { type: 'book', id: msg.id, bid: msg.bid, ask: msg.ask }
        : null;
    case 'quote':
      return isShortString(msg.id) &&
        isNumber(msg.last) &&
        (msg.prevClose === null || isNumber(msg.prevClose))
        ? { type: 'quote', id: msg.id, last: msg.last, prevClose: msg.prevClose }
        : null;
    case 'status':
      return isShortString(msg.id) && (msg.state === 'live' || msg.state === 'reconnecting')
        ? { type: 'status', id: msg.id, state: msg.state }
        : null;
    case 'error':
      return (msg.id === null || isShortString(msg.id)) &&
        isErrorCode(msg.code) &&
        typeof msg.message === 'string'
        ? { type: 'error', id: msg.id, code: msg.code, message: msg.message }
        : null;
    default:
      return null;
  }
}

/** Parses a UI → gateway message. Returns null for anything malformed or unknown. */
export function parseClientMessage(raw: string): ClientMessage | null {
  const msg = parseObject(raw);
  if (!msg) return null;
  switch (msg.type) {
    case 'ping':
      return isNumber(msg.t) ? { type: 'ping', t: msg.t } : null;
    case 'unsubscribe':
      return isShortString(msg.id) ? { type: 'unsubscribe', id: msg.id } : null;
    case 'subscribe': {
      if (!isShortString(msg.id) || !isShortString(msg.symbol, MAX_FORMULA_LENGTH)) return null;
      if (msg.channel === 'bars') {
        if (!isShortString(msg.resolution, 16)) return null;
        if (msg.session !== undefined && !isSessionHours(msg.session)) return null;
        return {
          type: 'subscribe',
          id: msg.id,
          channel: 'bars',
          symbol: msg.symbol,
          resolution: msg.resolution,
          ...(msg.session ? { session: msg.session } : {}),
        };
      }
      if (msg.channel === 'book' || msg.channel === 'quotes') {
        return { type: 'subscribe', id: msg.id, channel: msg.channel, symbol: msg.symbol };
      }
      return null;
    }
    default:
      return null;
  }
}
