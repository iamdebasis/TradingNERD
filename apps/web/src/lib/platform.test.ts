import { describe, expect, it } from 'vitest';
import { altShiftShortcut, altShortcut, commandShortcut } from './platform';

describe('shortcuts as TradingView’s menus write them', () => {
  it('writes ⌥ and ⌥⇧ on a Mac, Alt and Alt + Shift elsewhere (the Rectangle’s ⌥⇧R, D4a)', () => {
    expect(altShortcut('T', true)).toBe('⌥ T');
    expect(altShortcut('T', false)).toBe('Alt + T');
    expect(altShiftShortcut('R', true)).toBe('⌥ ⇧ R');
    expect(altShiftShortcut('R', false)).toBe('Alt + Shift + R');
    expect(commandShortcut('Z', true, true)).toBe('⇧⌘Z');
  });
});
