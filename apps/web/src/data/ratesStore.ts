import { type Drawing, type ExchangeRates, isPositionTool } from '@tradingnerd/core';
import { type Later, later } from '../lib/later';
import { type RatesApi, ratesApi } from './api';

/**
 * What currencies are worth now, for a Long or Short position whose account is in another currency
 * than its symbol (D9a; docs/SPEC.md §5.36). Asked for only while something needs it, then every
 * ten minutes; a failed ask is tried again after RATES_RETRY_MS. Rates that couldn't be renewed for
 * an hour are let go: the amounts that need them are then left out, never worked out from old ones.
 */

/** How often they're asked for again while they're needed: how long the gateway keeps them. */
export const RATES_EVERY_MS = 10 * 60_000;
/** A failed ask is tried again this long after. */
export const RATES_RETRY_MS = 30_000;
/** The oldest rates still used while they can't be renewed. */
export const RATES_KEPT_MS = 60 * 60_000;

/**
 * Whether a drawing's sums need a rate: a position's whose account isn't in its symbol's currency.
 */
export function needsRate({ tool, style }: Drawing, currency: string): boolean {
  const { currency: account } = style.position;
  return isPositionTool(tool) && account !== null && account !== currency;
}

export class RatesStore {
  private value: ExchangeRates | null = null;
  private readonly listeners = new Set<() => void>();
  private readonly needs = new Set<string>();
  private readonly api: RatesApi;
  private readonly later: Later;
  private readonly now: () => number;
  private asking = false;
  private cancelNext: (() => void) | null = null;

  constructor(api: RatesApi = ratesApi, schedule = later, now: () => number = Date.now) {
    this.api = api;
    this.later = schedule;
    this.now = now;
  }

  get = (): ExchangeRates | null => this.value;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Whether `who` (the chart, the alerts) needs them now: the first to need them asks. */
  want(who: string, needed: boolean): void {
    if (needed === this.needs.has(who)) return;
    if (!needed) {
      this.needs.delete(who);
      if (this.needs.size > 0) return;
      this.cancelNext?.();
      this.cancelNext = null;
      return;
    }
    this.needs.add(who);
    if (this.asking || this.cancelNext) return;
    const age = this.age();
    if (age < RATES_EVERY_MS) this.askIn(RATES_EVERY_MS - age);
    else void this.ask();
  }

  private async ask(): Promise<void> {
    this.asking = true;
    let next = RATES_EVERY_MS;
    try {
      this.commit(await this.api.load());
    } catch {
      next = RATES_RETRY_MS;
      if (this.value && this.age() >= RATES_KEPT_MS) this.commit(null);
    }
    this.asking = false;
    if (this.needs.size > 0) this.askIn(next);
  }

  private askIn(ms: number): void {
    this.cancelNext = this.later(() => {
      this.cancelNext = null;
      void this.ask();
    }, ms);
  }

  private age(): number {
    return this.value ? this.now() - this.value.time : Number.POSITIVE_INFINITY;
  }

  private commit(value: ExchangeRates | null): void {
    this.value = value;
    for (const listener of this.listeners) listener();
  }
}

export const ratesStore = new RatesStore();
