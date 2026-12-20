import { describe, expect, it, vi } from 'vitest';
import {
  BITMAP_MOST,
  BITMAPS_KEPT,
  type BitmapMaker,
  EmojiPictures,
  type PictureLoader,
  scaleOf,
} from './emojiPictures';

/** A canvas that writes down what's drawn on it, at a scale of `scale` device px a CSS px. */
function fakeCanvas(scale = 1) {
  const calls: string[] = [];
  const drawn: { image: unknown; x: number; y: number; width: number; height: number }[] = [];
  const ctx = {
    font: '',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    fillStyle: '',
    imageSmoothingEnabled: false,
    imageSmoothingQuality: 'low',
    getTransform: () => ({ a: scale, b: 0, c: 0, d: scale, e: 0, f: 0 }),
    save: () => calls.push('save'),
    restore: () => calls.push('restore'),
    translate: (x: number, y: number) => calls.push(`translate ${x} ${y}`),
    rotate: (turn: number) => calls.push(`rotate ${turn}`),
    drawImage: (image: unknown, x: number, y: number, width: number, height: number) => {
      drawn.push({ image, x, y, width, height });
    },
    fillText: (text: string, x: number, y: number) => calls.push(`text ${text} ${x} ${y}`),
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls, drawn };
}

/** A loader that keeps each request until the test answers it. */
function heldLoader() {
  const waiting = new Map<string, (image: CanvasImageSource | null) => void>();
  const load: PictureLoader = (url, done) => waiting.set(url, done);
  return { load, waiting };
}

/** Bitmaps that remember their size and what was drawn on them. */
function fakeBitmaps() {
  const made: { size: number; drawn: unknown[] }[] = [];
  const make: BitmapMaker = (size) => {
    const bitmap = { size, drawn: [] as unknown[] };
    made.push(bitmap);
    const ctx = {
      imageSmoothingEnabled: false,
      imageSmoothingQuality: 'low',
      drawImage: (image: unknown) => bitmap.drawn.push(image),
    };
    return {
      bitmap: bitmap as unknown as CanvasImageSource,
      ctx: ctx as unknown as CanvasRenderingContext2D,
    };
  };
  return { make, made };
}

const urlOf = (emoji: string) => `/twemoji/${emoji}.svg`;
const PICTURE = { picture: true } as unknown as CanvasImageSource;

describe('the emojis’ pictures (D5d1)', () => {
  it('loads each picture once, draws nothing while it loads, then asks for a repaint', () => {
    const { load, waiting } = heldLoader();
    const onLoad = vi.fn();
    const pictures = new EmojiPictures(urlOf, onLoad, load, fakeBitmaps().make);
    const canvas = fakeCanvas();
    pictures.draw(canvas.ctx, '😀', { x: 10, y: 20 }, 30, 0);
    pictures.draw(canvas.ctx, '😀', { x: 10, y: 20 }, 30, 0);
    expect([...waiting.keys()]).toEqual(['/twemoji/😀.svg']);
    expect(canvas.drawn).toEqual([]);
    expect(onLoad).not.toHaveBeenCalled();
    expect(pictures.version).toBe(0);
    waiting.get('/twemoji/😀.svg')?.(PICTURE);
    expect(onLoad).toHaveBeenCalledTimes(1);
    expect(pictures.version).toBe(1);
    pictures.draw(canvas.ctx, '😀', { x: 10, y: 20 }, 30, 0);
    expect(canvas.drawn).toHaveLength(1);
    expect(canvas.drawn[0]).toMatchObject({ x: -15, y: -15, width: 30, height: 30 });
    expect(canvas.calls).toEqual(['save', 'translate 10 20', 'restore']);
  });

  it('draws it through a bitmap of its size in device px, made once and kept', () => {
    const bitmaps = fakeBitmaps();
    const pictures = new EmojiPictures(
      urlOf,
      () => {},
      (_, done) => done(PICTURE),
      bitmaps.make,
    );
    const canvas = fakeCanvas(2);
    pictures.draw(canvas.ctx, '😀', { x: 0, y: 0 }, 30, 0);
    pictures.draw(canvas.ctx, '😀', { x: 50, y: 0 }, 30, 0);
    expect(bitmaps.made.map((bitmap) => bitmap.size)).toEqual([60]);
    expect(bitmaps.made[0]?.drawn).toEqual([PICTURE]);
    expect(canvas.drawn.map((draw) => draw.image)).toEqual([bitmaps.made[0], bitmaps.made[0]]);
    // Another size, another bitmap.
    pictures.draw(canvas.ctx, '😀', { x: 0, y: 0 }, 45, 0);
    expect(bitmaps.made.map((bitmap) => bitmap.size)).toEqual([60, 90]);
  });

  it('draws a picture bigger than the biggest bitmap from its vectors each time', () => {
    const bitmaps = fakeBitmaps();
    const pictures = new EmojiPictures(
      urlOf,
      () => {},
      (_, done) => done(PICTURE),
      bitmaps.make,
    );
    const canvas = fakeCanvas(2);
    pictures.draw(canvas.ctx, '😀', { x: 0, y: 0 }, BITMAP_MOST / 2, 0);
    pictures.draw(canvas.ctx, '😀', { x: 0, y: 0 }, BITMAP_MOST / 2 + 1, 0);
    expect(bitmaps.made.map((bitmap) => bitmap.size)).toEqual([BITMAP_MOST]);
    expect(canvas.drawn[1]?.image).toBe(PICTURE);
  });

  it('keeps the bitmaps lately drawn, letting the oldest go', () => {
    const bitmaps = fakeBitmaps();
    const pictures = new EmojiPictures(
      urlOf,
      () => {},
      (_, done) => done(PICTURE),
      bitmaps.make,
    );
    const canvas = fakeCanvas();
    for (let size = 1; size <= BITMAPS_KEPT; size++) {
      pictures.draw(canvas.ctx, '😀', { x: 0, y: 0 }, size, 0);
    }
    expect(pictures.bitmapCount()).toBe(BITMAPS_KEPT);
    // Size 1 drawn again is the newest now, so size 2 goes when one more is made.
    pictures.draw(canvas.ctx, '😀', { x: 0, y: 0 }, 1, 0);
    pictures.draw(canvas.ctx, '😃', { x: 0, y: 0 }, 1, 0);
    expect(pictures.bitmapCount()).toBe(BITMAPS_KEPT);
    const made = bitmaps.made.length;
    pictures.draw(canvas.ctx, '😀', { x: 0, y: 0 }, 1, 0);
    expect(bitmaps.made.length).toBe(made);
    pictures.draw(canvas.ctx, '😀', { x: 0, y: 0 }, 2, 0);
    expect(bitmaps.made.length).toBe(made + 1);
  });

  it('turns it round its centre', () => {
    const pictures = new EmojiPictures(
      urlOf,
      () => {},
      (_, done) => done(PICTURE),
      fakeBitmaps().make,
    );
    const canvas = fakeCanvas();
    pictures.draw(canvas.ctx, '😀', { x: 10, y: 20 }, 30, Math.PI / 2);
    expect(canvas.calls).toEqual(['save', 'translate 10 20', `rotate ${Math.PI / 2}`, 'restore']);
    expect(canvas.drawn[0]).toMatchObject({ x: -15, y: -15, width: 30, height: 30 });
  });

  it('writes the system’s emoji in its place when its picture can’t be had', () => {
    const onLoad = vi.fn();
    const pictures = new EmojiPictures(urlOf, onLoad, (_, done) => done(null), fakeBitmaps().make);
    const canvas = fakeCanvas();
    pictures.draw(canvas.ctx, '😀', { x: 10, y: 20 }, 40, 0);
    expect(onLoad).toHaveBeenCalledTimes(1);
    expect(canvas.drawn).toEqual([]);
    expect(canvas.calls).toEqual(['save', 'translate 10 20', 'text 😀 0 0', 'restore']);
    // With no address for it, at once and without a repaint.
    const none = new EmojiPictures(
      () => null,
      onLoad,
      () => {},
      fakeBitmaps().make,
    );
    none.draw(canvas.ctx, '🙂', { x: 0, y: 0 }, 40, 0);
    expect(onLoad).toHaveBeenCalledTimes(1);
    expect(canvas.calls.at(-2)).toBe('text 🙂 0 0');
  });

  it('draws the picture itself where no bitmap can be made', () => {
    const pictures = new EmojiPictures(
      urlOf,
      () => {},
      (_, done) => done(PICTURE),
      () => null,
    );
    const canvas = fakeCanvas();
    pictures.draw(canvas.ctx, '😀', { x: 0, y: 0 }, 30, 0);
    expect(canvas.drawn[0]?.image).toBe(PICTURE);
  });
});

describe('a canvas’s scale', () => {
  it('is its transform’s, turned or not, and 1 where it can’t tell', () => {
    expect(scaleOf(fakeCanvas(2).ctx)).toBe(2);
    const turned = {
      getTransform: () => ({ a: Math.SQRT2, b: Math.SQRT2 }),
    } as unknown as CanvasRenderingContext2D;
    expect(scaleOf(turned)).toBeCloseTo(2);
    expect(scaleOf({} as CanvasRenderingContext2D)).toBe(1);
  });
});
