import { describe, expect, it } from 'vitest';
import { FIB_SIZES, textSizeChoices } from './textSizes';

describe('the sizes a text can be', () => {
  it('has a Fib tool’s from 8, as TradingView’s list for its labels shows them (D7a)', () => {
    // Up to 24 as the list shows them; 28, 32 and 40 ours (provisional, docs/SPEC.md §11).
    expect(FIB_SIZES).toEqual([8, 10, 11, 12, 14, 16, 18, 20, 22, 24, 28, 32, 40]);
    expect(textSizeChoices(12, FIB_SIZES)).toEqual([...FIB_SIZES]);
  });

  it('has the drawing’s own too when it isn’t one of them, in its place', () => {
    expect(textSizeChoices(13, FIB_SIZES).slice(0, 6)).toEqual([8, 10, 11, 12, 13, 14]);
    expect(textSizeChoices(9)[0]).toBe(9);
  });
});
