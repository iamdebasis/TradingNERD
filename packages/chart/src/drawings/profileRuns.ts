import {
  areaHigh,
  areaLow,
  type Bar,
  type DevelopingLines,
  developingLines,
  type Profile,
  type ProfileSettings,
  pocPrice,
  volumeProfile,
} from '@tradingnerd/core';
import type { ProfileBars } from './profileFeed';

/** A profile's stretch as worked out: the chart's bars in it and the shorter ones. */
export interface ProfileStretch {
  /** Its drawing's id. */
  id: string;
  /** The chart's bars in it. */
  own: readonly Bar[];
  feed: ProfileBars;
  /** Counts the changes to the chart's bars but for its last one's trades. */
  chart: number;
  settings: ProfileSettings;
  tick: number;
}

interface Run {
  key: string;
  last: Bar | undefined;
  profile: Profile | null;
}

interface Developing {
  key: string;
  lines: DevelopingLines;
}

/**
 * The profiles on the chart as last worked out (docs/SPEC.md §6.38, D9c), each until its bars or its
 * rows' settings change: a chart scrolled, a color chosen or another drawing dragged works none out
 * again.
 */
export class ProfileRuns {
  private readonly runs = new Map<string, Run>();
  private readonly developed = new Map<string, Developing>();

  /** Those of drawings no longer there go. */
  keep(ids: ReadonlySet<string>): void {
    for (const held of [this.runs, this.developed]) {
      for (const id of held.keys()) if (!ids.has(id)) held.delete(id);
    }
  }

  profile({ id, own, feed, chart, settings, tick }: ProfileStretch): Profile | null {
    const bars = feed.bars ?? own;
    const key = [cutKey(settings, tick), feed.version, chart, own.length].join('|');
    const last = feed.bars ? undefined : own.at(-1);
    const known = this.runs.get(id);
    if (known && known.key === key && known.last === last) return known.profile;
    const profile = volumeProfile(bars, settings, tick);
    this.runs.set(id, { key, last, profile });
    return profile;
  }

  /**
   * The point of control and the value area at each of the chart's bars. The last bar's are the
   * profile's own, so a trade works out nothing else: the bars before it are kept until one opens.
   */
  developing(stretch: ProfileStretch): DevelopingLines | null {
    const profile = this.profile(stretch);
    if (!profile) return null;
    const { id, own, feed, chart, settings, tick } = stretch;
    const key = [cutKey(settings, tick), feed.history, chart, own.length].join('|');
    let known = this.developed.get(id);
    if (!known || known.key !== key) {
      const bars = feed.bars ?? own;
      // How many of the shorter bars there are before each of the chart's bars but the first.
      const ends: number[] = [];
      let at = 0;
      for (let i = 1; i < own.length; i++) {
        const { time } = own[i] as Bar;
        while (at < bars.length && (bars[at] as Bar).time < time) at++;
        ends.push(at);
      }
      known = { key, lines: developingLines(bars, ends, settings, tick) };
      this.developed.set(id, known);
    }
    const { poc, high, low } = known.lines;
    return {
      poc: [...poc, pocPrice(profile)],
      high: [...high, areaHigh(profile)],
      low: [...low, areaLow(profile)],
    };
  }
}

const cutKey = ({ layout, rowSize, valueArea }: ProfileSettings, tick: number): string =>
  `${layout}|${rowSize}|${valueArea}|${tick}`;
