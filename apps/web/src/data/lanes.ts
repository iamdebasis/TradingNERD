/**
 * Which requests may wait for an exchange, and how many at once (docs/SPEC.md §4.51). A browser
 * opens six connections to one address, and the page's every request goes to one: an exchange
 * that doesn't answer holds a connection for 10 to 20 seconds. So the requests that ask exchanges
 * share five, and one is always free for the user's own files: a drawing's save waited 17.5 s
 * behind the watchlist's look-ups with Binance out of reach (measured 2026-12-26).
 *
 * - `chart`: the chart's own symbol and bars, and Symbol Search. They go first.
 * - `background`: what the scripts on the chart request, the alerts, and exchange rates.
 * - `lookup`: the watchlist's rows, one at a time per exchange, so one that doesn't answer never
 *   holds back another's.
 */
export type Lane = 'chart' | 'background' | 'lookup';

/** At most this many under way: every lane together, the two behind the chart, the look-ups. */
export const LANE_LIMITS = { all: 5, background: 4, lookup: 3 } as const;

/** In the order they go when several wait. */
const ORDER: readonly Lane[] = ['chart', 'background', 'lookup'];

interface Request {
  lane: Lane;
  exchange: string;
  start: () => void;
}

export class RequestLanes {
  private waiting: Request[] = [];
  private readonly under = new Set<Request>();

  /** Runs `send` once its lane has room; `signal` takes it out of the line, never sent. */
  async run<T>(
    lane: Lane,
    exchange: string,
    signal: AbortSignal | undefined,
    send: () => Promise<T>,
  ): Promise<T> {
    signal?.throwIfAborted();
    const request = await this.turn(lane, exchange, signal);
    try {
      return await send();
    } finally {
      this.under.delete(request);
      this.next();
    }
  }

  private turn(lane: Lane, exchange: string, signal: AbortSignal | undefined): Promise<Request> {
    return new Promise((resolve, reject) => {
      const leave = () => {
        this.waiting = this.waiting.filter((item) => item !== request);
        reject(signal?.reason);
      };
      const start = () => {
        signal?.removeEventListener('abort', leave);
        resolve(request);
      };
      const request: Request = { lane, exchange, start };
      signal?.addEventListener('abort', leave, { once: true });
      this.waiting.push(request);
      // Chosen once everything asked for at this moment is in line: a list's rows ask together.
      queueMicrotask(() => this.next());
    });
  }

  private next(): void {
    for (let request = this.pick(); request; request = this.pick()) {
      const going = request;
      this.waiting = this.waiting.filter((item) => item !== going);
      this.under.add(going);
      going.start();
    }
  }

  /** The next one to go: the first in line of the first lane with room. */
  private pick(): Request | undefined {
    const under = [...this.under];
    if (under.length >= LANE_LIMITS.all) return undefined;
    const lookups = under.filter((item) => item.lane === 'lookup');
    const behind = under.filter((item) => item.lane !== 'chart');
    for (const lane of ORDER) {
      if (lane !== 'chart' && behind.length >= LANE_LIMITS.background) return undefined;
      if (lane === 'lookup' && lookups.length >= LANE_LIMITS.lookup) return undefined;
      const request = this.waiting.find(
        (item) =>
          item.lane === lane &&
          (lane !== 'lookup' || !lookups.some((other) => other.exchange === item.exchange)),
      );
      if (request) return request;
    }
    return undefined;
  }
}
