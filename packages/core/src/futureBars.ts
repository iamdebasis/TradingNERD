import type { BarClock } from './clock.ts';
import type { Resolution } from './resolution.ts';

/** How many coming bars are worked out one by one; further ones come at their average pace. */
const EXACT = 10_000;

/**
 * The bars that will follow a chart's last one: when each opens, by its market's clock. A stock's
 * leave weekends, holidays and closed hours out, as TradingView's do.
 */
export class FutureBars {
  private readonly clock: BarClock;
  private readonly resolution: Resolution;
  /** Open times, seconds: [0] the last bar's own, then each coming bar's; filled as asked. */
  private readonly opens: number[];

  constructor(clock: BarClock, resolution: Resolution, last: number) {
    this.clock = clock;
    this.resolution = resolution;
    this.opens = [last];
  }

  /** When the `n`th bar after the last opens (n ≥ 0), seconds; between bars, in between. */
  timeOf(n: number): number {
    if (n >= EXACT) return this.open(EXACT) + (n - EXACT) * this.pace();
    const whole = Math.floor(n);
    const at = this.open(whole);
    return n === whole ? at : at + (n - whole) * (this.open(whole + 1) - at);
  }

  /** How many bars after the last a time falls (≥ 0), between two bars in between. */
  barsTo(time: number): number {
    while (this.opens.length <= EXACT && (this.opens.at(-1) as number) <= time)
      this.open(Math.min(EXACT, this.opens.length + 255));
    const end = this.opens.length - 1;
    if ((this.opens[end] as number) <= time) return EXACT + (time - this.open(EXACT)) / this.pace();
    let lo = 0;
    let hi = end;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if ((this.opens[mid] as number) <= time) lo = mid;
      else hi = mid;
    }
    const at = this.opens[lo] as number;
    return lo + (time - at) / ((this.opens[lo + 1] as number) - at);
  }

  private open(n: number): number {
    while (this.opens.length <= n)
      this.opens.push(
        this.clock.next(this.resolution, (this.opens.at(-1) as number) * 1000) / 1000,
      );
    return this.opens[n] as number;
  }

  private pace(): number {
    return (this.open(EXACT) - (this.opens[0] as number)) / EXACT;
  }
}
