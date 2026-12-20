import type { Pt } from './geometry';

/**
 * The emojis' pictures on the chart (docs/SPEC.md §5.27, D5d1): Twemoji 13.0.2's, which the app
 * serves from its own files (apps/web/public/twemoji; NOTICE), as the browser loads nothing from
 * outside (docs/SECURITY.md). Each is loaded once, when it's first drawn, and drawn through a
 * bitmap of its own at the size it shows in device px, kept while it's in use: the vector
 * picture drawn again at every frame of a pan would take longer (ours; §11).
 */

/** Where an emoji's picture is, or null for none. */
export type EmojiUrl = (emoji: string) => string | null;

/** Loads a picture, then calls back once with it, or with null when it can't be had. */
export type PictureLoader = (url: string, done: (image: CanvasImageSource | null) => void) => void;

/** A bitmap `size` device px square to draw a picture into once, or null where there's none. */
export type BitmapMaker = (size: number) => {
  bitmap: CanvasImageSource;
  ctx: CanvasRenderingContext2D;
} | null;

/**
 * The biggest bitmap kept, device px: a picture bigger than that is drawn from its vectors each
 * time, as it's rare, and its bitmap would take a megabyte (ours).
 */
export const BITMAP_MOST = 256;
/** How many bitmaps are kept, the least lately drawn let go first: 50 emojis at 5 sizes (ours). */
export const BITMAPS_KEPT = 256;

/**
 * The emoji font an emoji is written in while its picture can't be had (its file missing), so it
 * still shows: the systems' own, in their own colors, else in the dark theme's text color
 * (TradingView's #D1D4DC; ours, §11).
 */
const EMOJI_FONT = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
const FALLBACK_COLOR = '#D1D4DC';

/** The browser's: an image element, decoded before it's drawn. */
function loadImage(url: string, done: (image: CanvasImageSource | null) => void): void {
  if (typeof Image === 'undefined') {
    done(null);
    return;
  }
  const image = new Image();
  image.decoding = 'async';
  image.onload = () => done(image);
  image.onerror = () => done(null);
  image.src = url;
}

/** The browser's: a canvas of its own. */
function makeBitmap(size: number): ReturnType<BitmapMaker> {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  return ctx ? { bitmap: canvas, ctx } : null;
}

/** How many device px a CSS px is on a canvas now: its transform's scale, 1 where it can't tell. */
export function scaleOf(ctx: CanvasRenderingContext2D): number {
  if (typeof ctx.getTransform !== 'function') return 1;
  const { a, b } = ctx.getTransform();
  const scale = Math.hypot(a, b);
  return Number.isFinite(scale) && scale > 0 ? scale : 1;
}

/** An emoji's picture: still loading, in, or not to be had. */
type Picture = { state: 'loading' } | { state: 'in'; image: CanvasImageSource } | { state: 'none' };

export class EmojiPictures {
  /** Goes up as each picture comes in, so what was drawn without it is drawn again. */
  version = 0;
  private readonly pictures = new Map<string, Picture>();
  /** The bitmaps, by emoji and size, the least lately drawn first. */
  private readonly bitmaps = new Map<string, CanvasImageSource>();
  private readonly url: EmojiUrl | null;
  private readonly onLoad: () => void;
  private readonly load: PictureLoader;
  private readonly make: BitmapMaker;

  constructor(
    url: EmojiUrl | null,
    onLoad: () => void,
    load: PictureLoader = loadImage,
    make: BitmapMaker = makeBitmap,
  ) {
    this.url = url;
    this.onLoad = onLoad;
    this.load = load;
    this.make = make;
  }

  /**
   * Draws an emoji `size` CSS px square round `centre`, turned `turn` radians clockwise: its
   * picture once it's in (nothing while it loads, a moment on the app's own server), else the
   * system's emoji in its place.
   */
  draw(ctx: CanvasRenderingContext2D, emoji: string, centre: Pt, size: number, turn: number): void {
    const picture = this.pictureOf(emoji);
    if (picture.state === 'loading' || size <= 0) return;
    ctx.save();
    ctx.translate(centre.x, centre.y);
    if (turn !== 0) ctx.rotate(turn);
    if (picture.state === 'in') {
      const device = Math.max(1, Math.round(size * scaleOf(ctx)));
      const image = device <= BITMAP_MOST ? this.bitmapOf(emoji, picture.image, device) : null;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(image ?? picture.image, -size / 2, -size / 2, size, size);
    } else {
      ctx.font = `${size * 0.85}px ${EMOJI_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = FALLBACK_COLOR;
      ctx.fillText(emoji, 0, 0);
    }
    ctx.restore();
  }

  /** An emoji's picture, its loading started the first time it's asked for. */
  private pictureOf(emoji: string): Picture {
    const kept = this.pictures.get(emoji);
    if (kept) return kept;
    const url = this.url?.(emoji) ?? null;
    if (url === null) {
      const none: Picture = { state: 'none' };
      this.pictures.set(emoji, none);
      return none;
    }
    const loading: Picture = { state: 'loading' };
    this.pictures.set(emoji, loading);
    this.load(url, (image) => {
      this.pictures.set(emoji, image ? { state: 'in', image } : { state: 'none' });
      this.version++;
      this.onLoad();
    });
    // A loader that answers at once has already set it.
    return this.pictures.get(emoji) ?? loading;
  }

  /** Its bitmap at `size` device px, drawn the first time and kept while it's drawn. */
  private bitmapOf(
    emoji: string,
    image: CanvasImageSource,
    size: number,
  ): CanvasImageSource | null {
    const key = `${size} ${emoji}`;
    const kept = this.bitmaps.get(key);
    if (kept) {
      // Drawn lately now: to the end of the queue.
      this.bitmaps.delete(key);
      this.bitmaps.set(key, kept);
      return kept;
    }
    const made = this.make(size);
    if (!made) return null;
    made.ctx.imageSmoothingEnabled = true;
    made.ctx.imageSmoothingQuality = 'high';
    made.ctx.drawImage(image, 0, 0, size, size);
    this.bitmaps.set(key, made.bitmap);
    if (this.bitmaps.size > BITMAPS_KEPT) {
      const oldest = this.bitmaps.keys().next().value;
      if (oldest !== undefined) this.bitmaps.delete(oldest);
    }
    return made.bitmap;
  }

  /** How many bitmaps are kept now (for tests). */
  bitmapCount(): number {
    return this.bitmaps.size;
  }
}
