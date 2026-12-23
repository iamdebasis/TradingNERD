import {
  type Drawing,
  MAX_DRAWING_TEXT,
  MAX_DRAWINGS_PER_SYMBOL,
  newDrawing,
} from '@tradingnerd/core';
import { describe, expect, it, vi } from 'vitest';
import {
  type ClipboardContent,
  DRAWINGS_TYPE,
  heldDrawings,
  heldText,
  pastedText,
  whatToPaste,
} from './clipboard';

const line = (id: string): Drawing =>
  newDrawing(id, 'trend-line', [
    { time: 1_700_000_000, price: 1 },
    { time: 1_700_003_600, price: 2 },
  ]);

/** A clipboard holding these types' texts and these files, as a paste event's DataTransfer. */
const clipboardOf = (texts: Record<string, string>, files: File[] = []): ClipboardContent => ({
  files,
  types: [...(files.length > 0 ? ['Files'] : []), ...Object.keys(texts)],
  getData: (format) => texts[format] ?? '',
});

const picture = () =>
  new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'image.png', { type: 'image/png' });

describe('what a paste takes', () => {
  it('takes a picture first, then tradingNerd’s drawings, then text, then what Copy kept', () => {
    const file = picture();
    const drawings = heldText([line('a')]);
    const everything = clipboardOf({ [DRAWINGS_TYPE]: drawings, 'text/plain': 'hello' }, [file]);
    const pasted = whatToPaste(everything, false, () => true);
    expect(pasted.kind === 'picture' && pasted.file).toBe(file);
    const noPicture = clipboardOf({ [DRAWINGS_TYPE]: drawings, 'text/plain': 'hello' });
    expect(whatToPaste(noPicture, false, () => true)).toEqual({
      kind: 'drawings',
      drawings: [line('a')],
    });
    expect(whatToPaste(clipboardOf({ 'text/plain': 'hello' }), false, () => true)).toEqual({
      kind: 'text',
      text: 'hello',
    });
    expect(whatToPaste(clipboardOf({}), false, () => true)).toEqual({ kind: 'copied' });
    expect(whatToPaste(clipboardOf({}), false, () => false)).toEqual({ kind: 'none' });
    expect(whatToPaste(null, false, () => false)).toEqual({ kind: 'none' });
  });

  it('takes what the drawings’ menu copied before anything on the clipboard, while there is some', () => {
    const file = picture();
    const clipboard = clipboardOf({ 'text/plain': 'hello' }, [file]);
    expect(whatToPaste(clipboard, true, () => true)).toEqual({ kind: 'copied' });
    // Nothing kept after all (this browser's storage cleared): the clipboard's.
    const pasted = whatToPaste(clipboard, true, () => false);
    expect(pasted.kind === 'picture' && pasted.file).toBe(file);
  });

  it('asks whether Copy kept anything only when it comes to that', () => {
    const hasCopied = vi.fn(() => true);
    whatToPaste(clipboardOf({ 'text/plain': 'hello' }), false, hasCopied);
    expect(hasCopied).not.toHaveBeenCalled();
    whatToPaste(clipboardOf({ 'text/plain': ' \n ' }), false, hasCopied);
    expect(hasCopied).toHaveBeenCalledOnce();
  });

  it('takes the first of several files', () => {
    const [first, second] = [picture(), picture()] as [File, File];
    const pasted = whatToPaste(clipboardOf({}, [first, second]), false, () => false);
    expect(pasted.kind === 'picture' && pasted.file).toBe(first);
  });

  it('passes over tradingNerd’s type when it holds no drawing to paste', () => {
    for (const held of ['not json', '{"version":2,"drawings":[]}', heldText([]), '[]', 'null']) {
      const clipboard = clipboardOf({ [DRAWINGS_TYPE]: held, 'text/plain': 'kept' });
      expect(whatToPaste(clipboard, false, () => false)).toEqual({ kind: 'text', text: 'kept' });
    }
    const broken = heldText([{ ...line('a'), points: [] }]);
    expect(whatToPaste(clipboardOf({ [DRAWINGS_TYPE]: broken }), false, () => false)).toEqual({
      kind: 'none',
    });
  });

  it('pastes the drawings it can read of those copied, leaving out the rest', () => {
    const held = heldText([
      line('a'),
      { ...line('b'), tool: 'no-such-tool' } as unknown as Drawing,
    ]);
    expect(whatToPaste(clipboardOf({ [DRAWINGS_TYPE]: held }), false, () => false)).toEqual({
      kind: 'drawings',
      drawings: [line('a')],
    });
  });
});

describe('pasted text', () => {
  it('ends its lines as a field does, with the blank lines and spaces around it gone', () => {
    expect(pastedText('  \r\n one\r\ntwo\rthree \n\n')).toBe('one\ntwo\nthree');
    expect(pastedText(' \t\n ')).toBe('');
  });

  it('is as long as a drawing’s text may be', () => {
    expect(pastedText('x'.repeat(MAX_DRAWING_TEXT + 10))).toHaveLength(MAX_DRAWING_TEXT);
  });
});

describe('drawings kept copied', () => {
  it('read back as they were kept, as many as a symbol holds', () => {
    expect(heldDrawings(JSON.parse(heldText([line('a'), line('b')])))).toEqual([
      line('a'),
      line('b'),
    ]);
    const many = Array.from({ length: MAX_DRAWINGS_PER_SYMBOL + 1 }, (_, i) => line(`d${i}`));
    expect(heldDrawings({ version: 1, drawings: many })).toHaveLength(MAX_DRAWINGS_PER_SYMBOL);
  });

  it('are none in anything that isn’t such a copy', () => {
    for (const value of [null, 'text', 3, [], { version: 2, drawings: [] }, { version: 1 }]) {
      expect(heldDrawings(value)).toBeNull();
    }
  });
});
