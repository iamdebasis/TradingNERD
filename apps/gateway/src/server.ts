import websocket from '@fastify/websocket';
import {
  API_PREFIX,
  type ApiErrorBody,
  type HealthResponse,
  PROTOCOL_VERSION,
  WEB_DEV_PORT,
  WS_PATH,
} from '@tradingnerd/core';
import Fastify, { type FastifyInstance, LogController } from 'fastify';
import type { SymbolCatalog } from './catalog/SymbolCatalog.ts';
import type { GatewayConfig } from './config.ts';
import type { OlderCaps } from './cryptocap/older.ts';
import type { OlderCoins } from './cryptocap/olderCoins.ts';
import type { LogoService } from './logos/LogoService.ts';
import type { MarketService } from './market/MarketService.ts';
import { MarketError } from './market/types.ts';
import type { RatesService } from './rates/RatesService.ts';
import { registerDrawingRoutes } from './routes/drawings.ts';
import { registerDrawingTemplateRoutes } from './routes/drawingTemplates.ts';
import { registerFlagRoutes } from './routes/flags.ts';
import { registerImageRoutes } from './routes/images.ts';
import { registerLibraryRoutes } from './routes/libraries.ts';
import { registerLogoRoutes } from './routes/logos.ts';
import { registerMarketRoutes } from './routes/market.ts';
import { registerOlderCapsRoutes } from './routes/olderCaps.ts';
import { registerRatesRoutes } from './routes/rates.ts';
import { registerScriptRoutes } from './routes/scripts.ts';
import { registerStockRoutes } from './routes/stocks.ts';
import { registerSymbolRoutes } from './routes/symbols.ts';
import { registerWatchlistRoutes } from './routes/watchlist.ts';
import { isAllowedOrigin, isLoopbackHost } from './security.ts';
import type { UsStocksMarket } from './stocks/UsStocksMarket.ts';
import type { DrawingsStore } from './storage/DrawingsStore.ts';
import type { DrawingTemplatesStore } from './storage/DrawingTemplatesStore.ts';
import type { FlagStore } from './storage/FlagStore.ts';
import type { ImageStore } from './storage/ImageStore.ts';
import type { LibrariesStore } from './storage/LibrariesStore.ts';
import type { ScriptsStore } from './storage/ScriptsStore.ts';
import type { WatchlistsStore } from './storage/WatchlistsStore.ts';
import { attachSession } from './ws/session.ts';

export interface GatewayDeps {
  market: MarketService;
  catalog: SymbolCatalog;
  watchlist: WatchlistsStore;
  flags: FlagStore;
  logos: LogoService;
  /** The user's Pine scripts (absent in tests that don't need them). */
  scripts?: ScriptsStore;
  /** The user's drawings (absent in tests that don't need them). */
  drawings?: DrawingsStore;
  /** The user's drawing templates (absent in tests that don't need them). */
  drawingTemplates?: DrawingTemplatesStore;
  /** The Image's pictures (absent in tests that don't need them). */
  images?: ImageStore;
  /** The Pine libraries the scripts import (absent in tests that don't need them). */
  libraries?: LibrariesStore;
  /** US stocks' Alpaca key routes (absent in tests that don't need them). */
  stocks?: UsStocksMarket;
  /** Older market caps' Live Coin Watch key routes (absent in tests that don't need them). */
  olderCaps?: { older: OlderCaps; coins: OlderCoins };
  /** Currencies' rates, for a position's account (absent in tests that don't need them). */
  rates?: RatesService;
}

/** The app itself: the web dev server, which forwards its data calls here (apps/web/vite.config.ts). */
const APP_URL = `http://127.0.0.1:${WEB_DEV_PORT}`;

export async function buildServer(
  config: GatewayConfig,
  deps: GatewayDeps,
): Promise<FastifyInstance> {
  const startedAt = Date.now();
  const app = Fastify({
    logger: config.logLevel === 'silent' ? false : { level: config.logLevel },
    logController: new LogController({ disableRequestLogging: true }),
  });

  // Must be registered before the guard below: the plugin's own onRequest hook marks WebSocket
  // handshakes, which is what makes it close the socket after the guard rejects one. In the
  // other order a rejected handshake would leave its connection open.
  await app.register(websocket);

  // Runs before routing, so it covers REST calls and WebSocket handshakes alike.
  app.addHook('onRequest', async (request, reply) => {
    if (!isLoopbackHost(request.headers.host)) {
      return reply.code(403).send({ error: 'forbidden_host' });
    }
    if (!isAllowedOrigin(request.headers.origin, config.allowedOrigins)) {
      return reply.code(403).send({ error: 'forbidden_origin' });
    }
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof MarketError) {
      const body: ApiErrorBody = { error: error.code, message: error.message };
      if (error.suggestion) body.suggestion = error.suggestion;
      return reply.code(error.httpStatus).send(body);
    }
    const status = (error as { statusCode?: unknown }).statusCode;
    if (typeof status === 'number' && status >= 400 && status < 500) {
      const body: ApiErrorBody = { error: 'bad_request', message: (error as Error).message };
      return reply.code(status).send(body);
    }
    request.log.error(error);
    const body: ApiErrorBody = { error: 'internal_error', message: 'Unexpected gateway error' };
    return reply.code(500).send(body);
  });

  app.get(
    `${API_PREFIX}/health`,
    async (): Promise<HealthResponse> => ({
      status: 'ok',
      protocolVersion: PROTOCOL_VERSION,
      uptimeSec: Math.round((Date.now() - startedAt) / 1000),
      serverTime: Date.now(),
    }),
  );

  // The gateway has no page of its own, so a browser opened on its address is sent on to the app,
  // with the query that holds the app's symbol and interval. A redirect rather than a page, so the
  // address bar shows the app's; temporary (302), so no browser keeps it. The guard above has
  // already turned away other hosts and websites.
  app.get('/', (request, reply) => {
    const query = request.url.indexOf('?');
    return reply.redirect(`${APP_URL}/${query < 0 ? '' : request.url.slice(query)}`, 302);
  });

  registerMarketRoutes(app, deps.market);
  registerSymbolRoutes(app, deps.catalog);
  registerWatchlistRoutes(app, deps.watchlist);
  registerFlagRoutes(app, deps.flags);
  if (deps.scripts) registerScriptRoutes(app, deps.scripts);
  if (deps.drawings) registerDrawingRoutes(app, deps.drawings);
  if (deps.drawingTemplates) registerDrawingTemplateRoutes(app, deps.drawingTemplates);
  if (deps.images) await registerImageRoutes(app, deps.images);
  if (deps.libraries) registerLibraryRoutes(app, deps.libraries);
  registerLogoRoutes(app, deps.logos);
  if (deps.stocks) registerStockRoutes(app, deps.stocks);
  if (deps.olderCaps) registerOlderCapsRoutes(app, deps.olderCaps);
  if (deps.rates) registerRatesRoutes(app, deps.rates);

  app.get(WS_PATH, { websocket: true }, (socket) => attachSession(socket, deps.market));

  return app;
}
