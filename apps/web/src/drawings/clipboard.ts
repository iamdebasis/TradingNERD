import {
  type Drawing,
  MAX_DRAWING_TEXT,
  MAX_DRAWINGS_PER_SYMBOL,
  parseDrawing,
} from '@tradingnerd/core';

/**
 * Copy and paste through the computer's clipboard (docs/SPEC.md §5.27, D5d2). ⌘C and ⌘V are the
 * browser's copy and paste events, as tldraw's are (5.7.0, useClipboardEvents.ts): a ⌘V taken
 * on its key would keep a picture on the clipboard from ever reaching the page (measured in
 * Chromium, 20 December 2026). Copy puts the selected drawings on the clipboard in a type of
 * tradingNerd's own; a paste takes a picture as an Image, tradingNerd's drawings as they were
 * copied, and text as a Text (TradingView's blog, 2022).
 */

/**
 * tradingNerd's drawings on the computer's clipboard: a type of its own, which no other app
 * reads.
 */
export const DRAWINGS_TYPE = 'application/x-tradingnerd-drawings';

/** A clipboard's content, as the browser's paste event gives it (its DataTransfer). */
export interface ClipboardContent {
  readonly files: ArrayLike<File>;
  readonly types: readonly string[];
  getData(format: string): string;
}

/** What a paste brings to the chart. */
export type Pasted =
  /** What Copy kept in this browser: the drawings' menu's, or when nothing else is there. */
  | { kind: 'copied' }
  /** A picture, which becomes an Image. */
  | { kind: 'picture'; file: File }
  /** Drawings copied in tradingNerd, this tab or another. */
  | { kind: 'drawings'; drawings: Drawing[] }
  /** Text, which becomes a Text, as it's to be shown. */
  | { kind: 'text'; text: string }
  | { kind: 'none' };

/** Copied drawings as they're kept, on the clipboard and in this browser. */
export const heldText = (drawings: readonly Drawing[]): string =>
  JSON.stringify({ version: 1, drawings });

/**
 * The drawings kept copied (`{ version: 1, drawings }`), each checked as a saved one is, as many
 * as a symbol holds; null when the value isn't such a copy.
 */
export function heldDrawings(value: unknown): Drawing[] | null {
  const held = value as { version?: unknown; drawings?: unknown } | null;
  if (!held || typeof held !== 'object' || held.version !== 1 || !Array.isArray(held.drawings)) {
    return null;
  }
  return held.drawings
    .slice(0, MAX_DRAWINGS_PER_SYMBOL)
    .map(parseDrawing)
    .filter((drawing): drawing is Drawing => drawing !== null);
}

/** A clipboard text's copied drawings, or null when it holds none. */
function drawingsIn(text: string): Drawing[] | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  const drawings = heldDrawings(value);
  return drawings && drawings.length > 0 ? drawings : null;
}

/**
 * Pasted text as a Text shows it: its lines ended as a field ends them, blank lines and spaces
 * around it gone (ours: TradingView doesn't say; provisional §11), as long as a drawing's text may
 * be. Empty when there's nothing to show.
 */
export const pastedText = (text: string): string =>
  text.replace(/\r\n?/g, '\n').trim().slice(0, MAX_DRAWING_TEXT);

/**
 * What a paste takes: what Copy kept when the drawings' menu copied it, as that Copy doesn't write
 * the computer's clipboard, a menu's click firing no copy event (`copiedFirst`, until something
 * else is copied or the window loses focus); else the clipboard's first file, as a picture; else
 * tradingNerd's drawings on it; else its text; else what Copy kept, if any (`hasCopied`, asked
 * only then).
 */
export function whatToPaste(
  data: ClipboardContent | null,
  copiedFirst: boolean,
  hasCopied: () => boolean,
): Pasted {
  if (copiedFirst && hasCopied()) return { kind: 'copied' };
  const file = data?.files[0];
  if (file) return { kind: 'picture', file };
  if (data?.types.includes(DRAWINGS_TYPE)) {
    const drawings = drawingsIn(data.getData(DRAWINGS_TYPE));
    if (drawings) return { kind: 'drawings', drawings };
  }
  const text = pastedText(data?.getData('text/plain') ?? '');
  if (text) return { kind: 'text', text };
  return hasCopied() ? { kind: 'copied' } : { kind: 'none' };
}
