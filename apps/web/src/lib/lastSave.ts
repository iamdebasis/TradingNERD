/**
 * The last save as the page closes (docs/SPEC.md §4.51): what the gateway doesn't have yet goes
 * in requests that outlive the page, as TradingView's desktop app "saves changes made on charts
 * automatically when quitting" (its release notes, v1.0.17). When something can't be saved, the
 * browser's own question asks before the page is left (provisional: no source shows
 * TradingView's in a browser).
 */

/** A change the gateway doesn't have yet, as a request that can outlive the page. */
export interface LastRequest {
  path: string;
  method: 'PUT' | 'PATCH' | 'POST';
  /** JSON. */
  body: string;
}

/** Something that saves as it's edited, and what it has left to save. */
export interface LastSaver {
  /** What the gateway may not have yet. */
  unsent(): LastRequest[];
  /** A save has failed and none has been made since: the last one would most likely fail too. */
  failing(): boolean;
  /** Ends what's being edited, so it's among what's sent. */
  finish?(): void;
  /** Stops a save on its way, so it can't come in after the last one with older edits. */
  stop?(): void;
}

/**
 * At most this many bytes in requests that outlive a page: past 64 KiB together a browser refuses
 * them (the Fetch standard; Chromium sent 65,536 bytes and not 65,537, measured 2026-12-27).
 */
export const LAST_SAVE_BYTES = 64 * 1024;

const savers = new Set<LastSaver>();

/** Has `saver` asked as the page closes; the function it returns ends that. */
export function onLastSave(saver: LastSaver): () => void {
  savers.add(saver);
  return () => {
    savers.delete(saver);
  };
}

const unsent = () => [...savers].flatMap((saver) => saver.unsent());
const bytes = ({ body }: LastRequest) => new TextEncoder().encode(body).length;

/** Makes the last save as `page` closes, and asks first when something can't be saved. */
export function installLastSave(page: Window): void {
  page.addEventListener('beforeunload', (event) => {
    const size = unsent().reduce((sum, request) => sum + bytes(request), 0);
    if (size > LAST_SAVE_BYTES || [...savers].some((saver) => saver.failing())) {
      event.preventDefault();
    }
  });
  page.addEventListener('pagehide', () => {
    for (const saver of savers) saver.finish?.();
    const requests = unsent();
    for (const saver of savers) saver.stop?.();
    let room = LAST_SAVE_BYTES;
    for (const request of requests) {
      const size = bytes(request);
      // One that doesn't fit goes as any other: it's made when a connection is free.
      const keepalive = size <= room;
      if (keepalive) room -= size;
      const { path, method, body } = request;
      const headers = { 'content-type': 'application/json' };
      void page.fetch(path, { method, headers, body, keepalive }).catch(() => {});
    }
  });
}
