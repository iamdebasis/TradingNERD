import { ApiError } from '../data/api';
import type { LastRequest, LastSaver } from './lastSave';
import { type Later, later } from './later';

/** A failed save of a watchlist or the flags is tried again this long after (as the drawings'). */
export const DOCUMENT_RETRY_MS = 3_000;

/** A document the gateway keeps whole: a watchlist, the flags. */
export interface DocumentApi<T> {
  /** Which document it is: opened again, a list is the same one. */
  key: string;
  load(signal?: AbortSignal): Promise<T>;
  save(value: T, signal?: AbortSignal): Promise<T>;
  /** The same save, for as the page closes (lib/lastSave.ts). */
  lastSave(value: T): LastRequest;
}

/** A document's edits still to save, its value's type known to `api` alone. */
interface Edited {
  value: unknown;
  save: (signal: AbortSignal) => Promise<unknown>;
  last: () => LastRequest;
}

/** The gateway won't take these however often they're sent: the list is gone, or not valid. */
const REFUSED = new Set(['bad_request', 'not_found']);

/**
 * The documents' edits on their way to the gateway, for the whole page: each document's latest,
 * one save at a time. One that fails is tried again every DOCUMENT_RETRY_MS, unless a newer edit
 * came or the gateway refused it, whether or not the document still shows; what's left when the
 * page closes goes in the last save (docs/SPEC.md §4.51).
 */
export class DocumentSaves implements LastSaver {
  /** The latest edit not yet sent, by document. */
  private readonly pending = new Map<string, Edited>();
  private sending: { key: string; edited: Edited; abort: AbortController } | null = null;
  /** Edits whose save failed, nothing newer having come for their document. */
  private readonly unsaved = new Map<string, Edited>();
  /** The documents whose last save failed, until one is made. */
  private readonly failed = new Set<string>();
  private saving: Promise<void> | null = null;
  private cancelRetry: (() => void) | null = null;
  private readonly later: Later;

  constructor(schedule: Later = later) {
    this.later = schedule;
  }

  /** An edit: the document as it is now. */
  put<T>(api: DocumentApi<T>, value: T): void {
    this.unsaved.delete(api.key);
    this.pending.set(api.key, {
      value,
      save: (signal) => api.save(value, signal),
      last: () => api.lastSave(value),
    });
    this.drainSoon();
  }

  /** The document as last edited here, while the gateway may not have it. */
  editedOf<T>(api: DocumentApi<T>): T | undefined {
    return this.latest(api.key)?.value as T | undefined;
  }

  /** Every save asked for so far has been made (or has failed, to be tried again later). */
  async whenSaved(): Promise<void> {
    while (this.saving) await this.saving;
  }

  unsent(): LastRequest[] {
    const keys = new Set([...this.pending.keys(), ...this.unsaved.keys()]);
    if (this.sending) keys.add(this.sending.key);
    return [...keys].flatMap((key) => this.latest(key)?.last() ?? []);
  }

  failing(): boolean {
    return this.failed.size > 0;
  }

  stop(): void {
    this.sending?.abort.abort();
  }

  private latest(key: string): Edited | undefined {
    if (this.pending.has(key)) return this.pending.get(key);
    if (this.sending?.key === key) return this.sending.edited;
    return this.unsaved.get(key);
  }

  private drainSoon(): void {
    this.saving ??= this.drain().finally(() => {
      this.saving = null;
      // An edit made as the last save ended goes now.
      if (this.pending.size > 0) this.drainSoon();
    });
  }

  private async drain(): Promise<void> {
    for (let next = this.pending.entries().next(); !next.done; ) {
      const [key, edited] = next.value;
      this.pending.delete(key);
      const abort = new AbortController();
      this.sending = { key, edited, abort };
      try {
        await edited.save(abort.signal);
        this.failed.delete(key);
      } catch (error) {
        if (error instanceof ApiError && REFUSED.has(error.code)) this.failed.delete(key);
        else {
          if (!this.pending.has(key)) this.unsaved.set(key, edited);
          if (abort.signal.aborted) {
            // Stopped as the page closes, nothing failed: the last save has this one and those
            // waiting behind it, which are tried again should the page come back.
            for (const [other, waiting] of this.pending) this.unsaved.set(other, waiting);
            this.pending.clear();
          } else this.failed.add(key);
          this.retry();
        }
      } finally {
        this.sending = null;
      }
      next = this.pending.entries().next();
    }
  }

  private retry(): void {
    this.cancelRetry ??= this.later(() => {
      this.cancelRetry = null;
      for (const [key, edited] of this.unsaved) {
        if (!this.pending.has(key)) this.pending.set(key, edited);
      }
      this.unsaved.clear();
      this.drainSoon();
    }, DOCUMENT_RETRY_MS);
  }
}

/** The page's own. */
export const documentSaves = new DocumentSaves();
