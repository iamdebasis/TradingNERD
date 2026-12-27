import { describe, expect, it } from 'vitest';
import {
  installLastSave,
  LAST_SAVE_BYTES,
  type LastRequest,
  type LastSaver,
  onLastSave,
} from './lastSave';

/** A page that closes when told: what it's asked first, and what it sent. */
function page(savers: LastSaver[]) {
  const target = new EventTarget();
  const sent: { path: string; init: RequestInit }[] = [];
  const fetch = async (path: string, init: RequestInit) => {
    sent.push({ path, init });
    throw new TypeError('the page is gone');
  };
  installLastSave(Object.assign(target, { fetch }) as unknown as Window);
  const ends = savers.map(onLastSave);
  return {
    sent,
    /** Whether the browser asks before the page is left. */
    asks: () => !target.dispatchEvent(new Event('beforeunload', { cancelable: true })),
    close: () => {
      target.dispatchEvent(new Event('pagehide'));
      for (const end of ends) end();
    },
  };
}

const put = (path: string, body: string): LastRequest => ({ path, method: 'PUT', body });
const saver = (requests: LastRequest[], failing = false): LastSaver => ({
  unsent: () => requests,
  failing: () => failing,
});

describe('the last save as the page closes', () => {
  it('sends what every saver has left, in requests that outlive the page', () => {
    const it = page([saver([put('/a', '{"a":1}'), put('/b', '{}')]), saver([put('/c', '[]')])]);
    expect(it.asks()).toBe(false);
    it.close();
    expect(it.sent.map(({ path }) => path)).toEqual(['/a', '/b', '/c']);
    expect(it.sent[0]?.init).toEqual({
      method: 'PUT',
      body: '{"a":1}',
      headers: { 'content-type': 'application/json' },
      keepalive: true,
    });
  });

  it('sends and asks nothing when everything is saved, and nothing of a saver that ended', () => {
    const nothing = page([saver([])]);
    expect(nothing.asks()).toBe(false);
    nothing.close();
    expect(nothing.sent).toEqual([]);
    const ended = page([]);
    onLastSave(saver([put('/a', '{}')], true))();
    expect(ended.asks()).toBe(false);
    ended.close();
    expect(ended.sent).toEqual([]);
  });

  it('ends what’s being edited first, and stops a save on its way once it knows what’s left', () => {
    const steps: string[] = [];
    const it = page([
      {
        finish: () => steps.push('finish'),
        unsent: () => {
          steps.push('unsent');
          return [put('/a', '{}')];
        },
        stop: () => steps.push('stop'),
        failing: () => false,
      },
    ]);
    it.close();
    expect(steps).toEqual(['finish', 'unsent', 'stop']);
    expect(it.sent).toHaveLength(1);
  });

  it('asks before the page is left when a save has failed', () => {
    const it = page([saver([]), saver([put('/a', '{}')], true)]);
    expect(it.asks()).toBe(true);
    it.close();
  });

  it('asks when what’s left is more than a browser lets outlive the page, in bytes', () => {
    expect(LAST_SAVE_BYTES).toBe(65_536);
    const half = LAST_SAVE_BYTES / 2;
    const fits = page([saver([put('/a', 'x'.repeat(half))]), saver([put('/b', 'x'.repeat(half))])]);
    expect(fits.asks()).toBe(false);
    fits.close();
    expect(fits.sent.map(({ init }) => init.keepalive)).toEqual([true, true]);
    // An emoji is four bytes: a quarter as many are too many with one more.
    const over = page([saver([put('/a', '😀'.repeat(LAST_SAVE_BYTES / 4)), put('/b', '{}')])]);
    expect(over.asks()).toBe(true);
    // Left all the same: what fits outlives the page, the rest is sent as any other request.
    over.close();
    expect(over.sent.map(({ path, init }) => [path, init.keepalive])).toEqual([
      ['/a', true],
      ['/b', false],
    ]);
  });
});
