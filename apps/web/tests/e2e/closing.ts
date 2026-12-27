import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Page } from '@playwright/test';

/** What a page sent as it closed (src/lib/lastSave.ts). */
export interface ClosingRequest {
  method: string;
  /** Such as "/api/drawings". */
  path: string;
  /** The JSON sent, or null. */
  body: unknown;
  /** Sent so that it outlives the page (`keepalive`). */
  outlives: boolean;
}

/**
 * Hands the test what its page sends as it closes, reloads or leaves. Playwright's routes don't:
 * such a request goes past them to the real server (measured 2026-12-27 with Playwright 1.64.1),
 * so with `pnpm dev` running, a test's drawings would be saved into the user's own `data/`. Here
 * it goes to a small server of the test's own instead, truly sent as the page closes. Every page
 * a test opens on the app needs it: the fixtures' `market` and the live tests call it.
 *
 * Returns what stops the server.
 */
export async function takeClosing(
  page: Page,
  received: (request: ClosingRequest) => void,
): Promise<() => Promise<void>> {
  const server = createServer((request, response) => {
    const parts: Buffer[] = [];
    request.on('data', (part: Buffer) => parts.push(part));
    request.on('end', () => {
      const query = new URL(request.url ?? '/', 'http://test').searchParams;
      const text = Buffer.concat(parts).toString('utf8');
      received({
        method: query.get('method') ?? '',
        path: query.get('path') ?? '',
        body: text === '' ? null : JSON.parse(text),
        outlives: query.get('outlives') === 'true',
      });
      response.end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  await page.addInitScript(
    ({ port }) => {
      const send = window.fetch.bind(window);
      let closing = false;
      // Before the app's own listeners: this one was added first.
      window.addEventListener('pagehide', () => {
        closing = true;
      });
      window.addEventListener('pageshow', () => {
        closing = false;
      });
      window.fetch = (input, init) => {
        if (!closing && !init?.keepalive) return send(input, init);
        const query = new URLSearchParams({
          method: init?.method ?? 'GET',
          path: input instanceof Request ? input.url : String(input),
          outlives: String(init?.keepalive === true),
        });
        // As a plain form is sent: to another address without asking it first.
        return send(`http://127.0.0.1:${port}/?${query}`, {
          method: 'POST',
          mode: 'no-cors',
          body: init?.body ?? '',
          keepalive: init?.keepalive ?? false,
          signal: init?.signal,
        });
      };
    },
    { port: (server.address() as AddressInfo).port },
  );
  return () =>
    new Promise((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections();
    });
}
