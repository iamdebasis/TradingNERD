import { type Drawing, newDrawing } from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import { GatewayCopy } from './gatewayCopy';

const line = (id: string, price = 1): Drawing =>
  newDrawing(id, 'horizontal-line', [{ time: 1_700_000_000, price }]);

describe('what the gateway has of a symbol’s drawings', () => {
  it('is what it gave or saved: only what differs from it is a change', () => {
    const copy = new GatewayCopy();
    const [a, b, c] = [line('a'), line('b'), line('c')];
    copy.has('A:B', [a, b, c]);
    expect(copy.change('A:B', [a, b, c])).toBeNull();
    const moved = line('b', 2);
    const added = line('d');
    expect(copy.change('A:B', [a, moved, added])).toEqual({
      symbol: 'A:B',
      drawings: [moved, added],
      removed: ['c'],
    });
    // Another symbol's are its own.
    expect(copy.change('C:D', [a])).toEqual({ symbol: 'C:D', drawings: [a], removed: [] });
  });

  it('isn’t known for what a save on its way changes, until one is answered', () => {
    const copy = new GatewayCopy();
    const [a, b, c] = [line('a'), line('b'), line('c')];
    copy.has('A:B', [a, b, c]);
    const moved = line('b', 2);
    copy.sending('A:B', [a, moved]);
    // Made or not, the change that leaves a and the moved b is the same.
    const change = { symbol: 'A:B', drawings: [moved], removed: ['c'] };
    expect(copy.change('A:B', [a, moved])).toEqual(change);
    // Put back meanwhile, b and c may both have gone: they're sent again.
    expect(copy.change('A:B', [a, b, c])).toEqual({
      symbol: 'A:B',
      drawings: [b, c],
      removed: [],
    });
    copy.has('A:B', [a, moved]);
    expect(copy.change('A:B', [a, moved])).toBeNull();
  });

  it('stays unknown through a second save, though its drawings are the first one’s', () => {
    const copy = new GatewayCopy();
    const [a, b] = [line('a'), line('b')];
    copy.has('A:B', [a]);
    copy.sending('A:B', [a, b]);
    copy.sending('A:B', [a, b]);
    expect(copy.change('A:B', [a, b])?.drawings).toEqual([b]);
    copy.sending('A:B', [a]);
    expect(copy.change('A:B', [a])).toEqual({ symbol: 'A:B', drawings: [], removed: ['b'] });
  });
});
