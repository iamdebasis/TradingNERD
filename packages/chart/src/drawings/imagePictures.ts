import type { Rect } from './geometry';

/**
 * The Image's pictures on the chart (docs/SPEC.md §5.27, D5d2), which the gateway keeps
 * (`/api/images/<file>`). Each is loaded once, when it's first drawn, and decoded once into a
 * bitmap (turned as its Exif data says), which is drawn at every frame and let go once no
 * drawing shows it.
 */

/** Where a picture is, by its file's name, or null for none. */
export type ImageUrl = (file: string) => string | null;

/** Loads a picture, then calls back once with it, or with null when it can't be had. */
export type ImageLoader = (url: string, done: (image: CanvasImageSource | null) => void) => void;

/**
 * The browser's: the file fetched and decoded off the page's thread, turned as its Exif data
 * says (a phone's photo), as an <img> would show it.
 */
function loadBitmap(url: string, done: (image: CanvasImageSource | null) => void): void {
  if (typeof fetch !== 'function' || typeof createImageBitmap !== 'function') {
    done(null);
    return;
  }
  fetch(url)
    .then((response) => (response.ok ? response.blob() : null))
    .then((blob) => (blob ? createImageBitmap(blob, { imageOrientation: 'from-image' }) : null))
    .then(
      (bitmap) => done(bitmap),
      () => done(null),
    );
}

/** A bitmap's memory let go, where it has any of its own to let go. */
function release(image: CanvasImageSource): void {
  const close = (image as { close?: unknown }).close;
  if (typeof close === 'function') close.call(image);
}

/**
 * The grey of a picture that can't be had, TradingView's #787B86 (its secondary text): a box at
 * 20% with an edge at 60%, and the Image's own icon in the middle (ours: TradingView's isn't
 * seen; provisional §11).
 */
const MISSING = { fill: 'rgba(120, 123, 134, 0.2)', edge: 'rgba(120, 123, 134, 0.6)' } as const;
const MISSING_ICON = '#787B86';

/**
 * Where device pixels fall on a canvas, so a picture's edges land on them: its transform's
 * scale and offset, across and down (1 and 0 where it can't tell).
 */
function gridOf(ctx: CanvasRenderingContext2D): { a: number; d: number; e: number; f: number } {
  if (typeof ctx.getTransform !== 'function') return { a: 1, d: 1, e: 0, f: 0 };
  const { a, d, e, f } = ctx.getTransform();
  const ok = (value: number) => Number.isFinite(value) && value > 0;
  return {
    a: ok(a) ? a : 1,
    d: ok(d) ? d : 1,
    e: Number.isFinite(e) ? e : 0,
    f: Number.isFinite(f) ? f : 0,
  };
}

/** A picture: still loading, in, or not to be had. */
type Picture = { state: 'loading' } | { state: 'in'; image: CanvasImageSource } | { state: 'none' };

export class ImagePictures {
  /**
   * Goes up as each picture comes in (or is found missing), so what was drawn without it is
   * drawn again.
   */
  version = 0;
  private readonly pictures = new Map<string, Picture>();
  private readonly url: ImageUrl | null;
  private readonly onLoad: () => void;
  private readonly load: ImageLoader;

  constructor(url: ImageUrl | null, onLoad: () => void, load: ImageLoader = loadBitmap) {
    this.url = url;
    this.onLoad = onLoad;
    this.load = load;
  }

  /**
   * Draws a picture filling `box` (CSS px), `opacity` opaque (its Transparency taken away): its
   * edges on whole device pixels, so a picture shown at its own size stays sharp; nothing while
   * it loads (a moment, from the gateway on this machine); a grey box with the Image's icon when
   * it can't be had (its file gone, or not a picture the browser can show).
   */
  draw(ctx: CanvasRenderingContext2D, file: string, box: Rect, opacity: number): void {
    const picture = this.pictureOf(file);
    if (picture.state === 'loading' || opacity <= 0) return;
    const { a, d, e, f } = gridOf(ctx);
    const left = (Math.round(box.left * a + e) - e) / a;
    const right = (Math.round(box.right * a + e) - e) / a;
    const top = (Math.round(box.top * d + f) - f) / d;
    const bottom = (Math.round(box.bottom * d + f) - f) / d;
    const width = right - left;
    const height = bottom - top;
    if (width <= 0 || height <= 0) return;
    ctx.save();
    ctx.globalAlpha = Math.min(1, opacity);
    if (picture.state === 'in') {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(picture.image, left, top, width, height);
    } else {
      drawMissing(ctx, { left, top, right, bottom }, 1 / a);
    }
    ctx.restore();
  }

  /**
   * Lets go of every picture but those of `files` (the ones the chart's drawings show), so a
   * picture removed, or another symbol's, gives its memory back; it's loaded again if it comes
   * back (Undo).
   */
  keepOnly(files: ReadonlySet<string>): void {
    for (const [file, picture] of this.pictures) {
      if (files.has(file)) continue;
      if (picture.state === 'in') release(picture.image);
      this.pictures.delete(file);
    }
  }

  /** How many pictures are kept, in or on their way (for tests). */
  count(): number {
    return this.pictures.size;
  }

  /**
   * A picture's state, for tests: loading, in, or none (the grey box); null while it isn't kept.
   * Asking starts no load.
   */
  stateOf(file: string): Picture['state'] | null {
    return this.pictures.get(file)?.state ?? null;
  }

  /** A picture, its loading started the first time it's asked for. */
  private pictureOf(file: string): Picture {
    const kept = this.pictures.get(file);
    if (kept) return kept;
    const url = this.url?.(file) ?? null;
    if (url === null) {
      const none: Picture = { state: 'none' };
      this.pictures.set(file, none);
      return none;
    }
    const loading: Picture = { state: 'loading' };
    this.pictures.set(file, loading);
    this.load(url, (image) => {
      // Let go of while it loaded: it isn't kept.
      if (this.pictures.get(file) !== loading) {
        if (image) release(image);
        return;
      }
      this.pictures.set(file, image ? { state: 'in', image } : { state: 'none' });
      this.version++;
      this.onLoad();
    });
    // A loader that answers at once has already set it.
    return this.pictures.get(file) ?? loading;
  }
}

/**
 * A picture that can't be had: its box in grey with an edge one device pixel wide, and the
 * Image's icon (a frame, two hills and a sun) in the middle, 24 px, or smaller in a small box.
 */
function drawMissing(ctx: CanvasRenderingContext2D, box: Rect, pixel: number): void {
  const width = box.right - box.left;
  const height = box.bottom - box.top;
  ctx.fillStyle = MISSING.fill;
  ctx.fillRect(box.left, box.top, width, height);
  ctx.strokeStyle = MISSING.edge;
  ctx.lineWidth = pixel;
  ctx.strokeRect(box.left + pixel / 2, box.top + pixel / 2, width - pixel, height - pixel);
  const size = Math.min(24, width - 8, height - 8);
  if (size < 8) return;
  // The icon's 28 px drawing (the toolbar's), scaled to `size`, round the box's middle.
  const scale = size / 28;
  ctx.save();
  ctx.translate(box.left + width / 2, box.top + height / 2);
  ctx.scale(scale, scale);
  ctx.translate(-14, -14);
  ctx.strokeStyle = MISSING_ICON;
  ctx.fillStyle = MISSING_ICON;
  ctx.lineWidth = 1.5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.rect(4.75, 6.75, 18.5, 14.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(5.5, 19.5);
  ctx.lineTo(11, 13.5);
  ctx.lineTo(15, 17);
  ctx.lineTo(17.5, 14.5);
  ctx.lineTo(22.5, 19.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(18, 11, 1.75, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
