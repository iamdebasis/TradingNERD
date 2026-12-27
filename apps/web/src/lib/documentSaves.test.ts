import { describe, expect, it } from 'vitest';
import { ApiError } from '../data/api';
import { DOCUMENT_RETRY_MS, type DocumentApi, DocumentSaves } from './documentSaves';

/** The retries, run when a test says rather than after their delay. */
class FakeLater {
  waiting: { run: () => void; ms: number }[] = [];
  later = (run: () => void, ms: number) => {
    const task = { run, ms };
    this.waiting.push(task);
    return () => {
      this.waiting = this.waiting.filter((item) => item !== task);
    };
  };
  run(): void {
    for (const task of this.waiting.splice(0)) task.run();
  }
}

/** Documents in a gateway's memory, and saves that fail or wait when told. */
function bench() {
  const held = new Map<string, string>();
  const tried: string[] = [];
  const state = { failure: null as Error | null, hold: false };
  const document = (key: string): DocumentApi<string> => ({
    key,
    load: async () => held.get(key) ?? '',
    save: async (value, signal) => {
      tried.push(`${key}=${value}`);
      const { failure } = state;
      if (state.hold) {
        await new Promise((_, reject) =>
          signal?.addEventListener('abort', () => reject(signal.reason)),
        );
      }
      if (failure) throw failure;
      held.set(key, value);
      return value;
    },
    lastSave: (value) => ({ path: `/api/${key}`, method: 'PUT', body: JSON.stringify(value) }),
  });
  const later = new FakeLater();
  const saves = new DocumentSaves(later.later);
  return { held, tried, state, document, later, saves };
}

const unreachable = new ApiError('network', 'The local gateway is not reachable');

describe('the watchlists’ and flags’ edits on their way to the gateway', () => {
  it('are saved one at a time, each document’s latest', async () => {
    const { saves, document, held, tried } = bench();
    const [list, flags] = [document('list'), document('flags')];
    saves.put(list, 'a');
    saves.put(list, 'b');
    saves.put(flags, 'x');
    saves.put(list, 'c');
    await saves.whenSaved();
    expect(tried).toEqual(['list=a', 'list=c', 'flags=x']);
    expect([...held]).toEqual([
      ['list', 'c'],
      ['flags', 'x'],
    ]);
    expect(saves.unsent()).toEqual([]);
    expect(saves.failing()).toBe(false);
  });

  it('are tried again every 3 s when the gateway can’t be reached, until they’re made', async () => {
    const { saves, document, held, state, later } = bench();
    const list = document('list');
    state.failure = unreachable;
    saves.put(list, 'a');
    await saves.whenSaved();
    expect(saves.failing()).toBe(true);
    expect(later.waiting.map((task) => task.ms)).toEqual([DOCUMENT_RETRY_MS]);
    // The list opened again meanwhile shows the edit, not the gateway's older one.
    expect(saves.editedOf(list)).toBe('a');
    later.run();
    await saves.whenSaved();
    expect(held.size).toBe(0);
    expect(later.waiting).toHaveLength(1);
    state.failure = null;
    later.run();
    await saves.whenSaved();
    expect(held.get('list')).toBe('a');
    expect(saves.failing()).toBe(false);
    expect(saves.editedOf(list)).toBeUndefined();
    expect(later.waiting).toEqual([]);
  });

  it('give way to a newer edit, which is saved in their place', async () => {
    const { saves, document, held, tried, state, later } = bench();
    state.failure = unreachable;
    saves.put(document('list'), 'a');
    await saves.whenSaved();
    state.failure = null;
    saves.put(document('list'), 'b');
    await saves.whenSaved();
    expect(saves.failing()).toBe(false);
    later.run();
    await saves.whenSaved();
    expect(tried).toEqual(['list=a', 'list=b']);
    expect(held.get('list')).toBe('b');
  });

  it('never come back over a newer edit made while they were failing', async () => {
    const { saves, document, held, tried, state, later } = bench();
    state.failure = unreachable;
    saves.put(document('list'), 'a');
    // On its way, 'a' fails; 'b', waiting behind it, is saved.
    saves.put(document('list'), 'b');
    state.failure = null;
    await saves.whenSaved();
    later.run();
    await saves.whenSaved();
    expect(tried).toEqual(['list=a', 'list=b']);
    expect(held.get('list')).toBe('b');
    expect(saves.failing()).toBe(false);
  });

  it('aren’t tried again when the gateway refuses them: the list is gone', async () => {
    const { saves, document, state, later } = bench();
    state.failure = new ApiError('not_found', 'no such list');
    saves.put(document('list'), 'a');
    await saves.whenSaved();
    expect(later.waiting).toEqual([]);
    expect(saves.unsent()).toEqual([]);
    expect(saves.failing()).toBe(false);
  });

  it('go in the last save when the page closes first: the latest of each, on its way or not', async () => {
    const { saves, document, state } = bench();
    state.hold = true;
    saves.put(document('list'), 'a');
    saves.put(document('flags'), 'x');
    expect(saves.unsent()).toEqual([
      { path: '/api/flags', method: 'PUT', body: '"x"' },
      { path: '/api/list', method: 'PUT', body: '"a"' },
    ]);
    saves.put(document('list'), 'b');
    expect(saves.unsent().map((request) => request.body)).toEqual(['"x"', '"b"']);
  });

  it('are made again, and not called failed, when the page comes back after closing', async () => {
    const { saves, document, held, tried, state, later } = bench();
    state.hold = true;
    saves.put(document('list'), 'a');
    saves.put(document('flags'), 'x');
    state.hold = false;
    saves.stop();
    await saves.whenSaved();
    // The one waiting behind it isn't sent either: the last save has them both.
    expect(tried).toEqual(['list=a']);
    expect(saves.unsent()).toHaveLength(2);
    expect(saves.failing()).toBe(false);
    later.run();
    await saves.whenSaved();
    expect([...held]).toEqual([
      ['list', 'a'],
      ['flags', 'x'],
    ]);
  });
});
