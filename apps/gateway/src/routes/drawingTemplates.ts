import { API_PREFIX } from '@tradingnerd/core';
import type { FastifyInstance } from 'fastify';
import type { DrawingTemplatesStore } from '../storage/DrawingTemplatesStore.ts';

/**
 * A tool's templates in one save, at most: four times Fastify's own limit, which a Fib tool's most
 * came close to (200 of them, the longest names: 799 kB, measured 2026-12-25, before any level's
 * text).
 */
const BODY_LIMIT = 4 * 1024 * 1024;

/**
 * The user's drawing templates (docs/SPEC.md §5.27, D3b): every tool's served at once, a tool's
 * saved at a time.
 */
export function registerDrawingTemplateRoutes(
  app: FastifyInstance,
  store: DrawingTemplatesStore,
): void {
  app.get(`${API_PREFIX}/drawing-templates`, () => store.get());
  app.put(`${API_PREFIX}/drawing-templates`, { bodyLimit: BODY_LIMIT }, (request) =>
    store.put(request.body),
  );
}
