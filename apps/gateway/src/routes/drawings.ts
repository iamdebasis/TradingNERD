import { API_PREFIX } from '@tradingnerd/core';
import type { FastifyInstance } from 'fastify';
import type { DrawingsStore } from '../storage/DrawingsStore.ts';

/**
 * A symbol's drawings can run past Fastify's 1 MiB default. Every one carries every tool's settings,
 * so each new field makes them all bigger: 5,000 trend lines are 17.3 MiB with D9b's (30 December
 * 2026; 14.5 before, when this was 16), and 5,000 Fib retracements 27.4, the most of any tool but
 * those with any number of points or a pattern's bars.
 */
export const DRAWINGS_BODY_LIMIT = 48 * 1024 * 1024;

/** The user's drawings, a symbol's at a time (docs/SPEC.md §5.27). */
export function registerDrawingRoutes(app: FastifyInstance, store: DrawingsStore): void {
  app.get(`${API_PREFIX}/drawings`, (request) =>
    store.get((request.query as { symbol?: unknown }).symbol),
  );
  app.put(`${API_PREFIX}/drawings`, { bodyLimit: DRAWINGS_BODY_LIMIT }, (request) =>
    store.put(request.body),
  );
  // Only what changed: the last save as a page closes (§4.51).
  app.patch(`${API_PREFIX}/drawings`, { bodyLimit: DRAWINGS_BODY_LIMIT }, (request) =>
    store.change(request.body),
  );
  // A removed indicator's drawings, from every symbol (item 159; D3c).
  app.post(`${API_PREFIX}/drawings/drop-panes`, (request) => store.dropPanes(request.body));
  // "Manage layout drawings": every symbol's drawings listed, and removed by symbol or one (D3c3).
  app.get(`${API_PREFIX}/drawings/symbols`, () => store.summary());
  app.post(`${API_PREFIX}/drawings/remove`, (request) => store.remove(request.body));
}
