import type { Bar } from '@tradingnerd/core';

/**
 * Where the volume profiles get their bars (docs/SPEC.md §6.38, D9c): of a shorter interval than the
 * chart's, for each one's own stretch of it. The engine says which stretches are wanted; the app
 * loads them from the gateway (volumeLoader.ts) and keeps the one with the last bar in it live.
 */

/** A profile's stretch of the chart. */
export interface ProfileRange {
  /** Its drawing's id. */
  id: string;
  /** Its first and last bars' times, as the chart's bars have them. */
  from: number;
  last: number;
  /** Its last bar is the chart's last: it grows with every trade. */
  live: boolean;
  /** The chart's own bars in it, for an exchange that gives no shorter ones that far back. */
  own(): readonly Bar[];
}

/** A stretch's bars as they are now, oldest first. */
export interface ProfileBars {
  /** Null for the chart's own, which the engine has at hand. */
  bars: readonly Bar[] | null;
  /** Counts every change; `history` those to more than its last bar or its next. */
  version: number;
  history: number;
}

export interface ProfileFeed {
  /** The stretches wanted now: those not loaded start loading, those not named are let go. */
  want(ranges: readonly ProfileRange[]): void;
  /** A drawing's bars, or null until they're in. */
  bars(id: string): ProfileBars | null;
}
