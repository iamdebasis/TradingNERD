import { describe, expect, it, vi } from 'vitest';
import { type ImageLoader, ImagePictures } from './imagePictures';

/**
 * A canvas that writes down what's drawn on it, at `scale` device px a CSS px, its origin `shift`
 * device px in.
 */
function fakeCanvas(scale = 1, shift = 0) {
  const calls: string[] = [];
  const drawn: {
    image: unknown;
    x: number;
    y: number;
    width: number;
    height: number;
    alpha: number;
  }[] = [];
  const state = { globalAlpha: 1 };
  const ctx = {
    get globalAlpha() {
      return state.globalAlpha;
    },
    set globalAlpha(value: number) {
      state.globalAlpha = value;
    },
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineJoin: 'miter',
    imageSmoothingEnabled: false,
    imageSmoothingQuality: 'low',
    getTransform: () => ({ a: scale, b: 0, c: 0, d: scale, e: shift, f: shift }),
    save: () => calls.push('save'),
    restore: () => {
      calls.push('restore');
      state.globalAlpha = 1;
    },
    translate: () => {},
    scale: () => {},
    beginPath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    rect: () => {},
    arc: () => {},
    stroke: () => calls.push('stroke'),
    fill: () => calls.push('fill'),
    fillRect: (x: number, y: number, width: number, height: number) =>
      calls.push(`fillRect ${x} ${y} ${width} ${height}`),
    strokeRect: (x: number, y: number, width: number, height: number) =>
      calls.push(`strokeRect ${x} ${y} ${width} ${height}`),
    drawImage: (image: unknown, x: number, y: number, width: number, height: number) => {
      drawn.push({ image, x, y, width, height, alpha: state.globalAlpha });
    },
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls, drawn, smoothing: ctx };
}

/** A loader that keeps each request until the test answers it. */
function heldLoader() {
  const waiting = new Map<string, (image: CanvasImageSource | null) => void>();
  const asked: string[] = [];
  const load: ImageLoader = (url, done) => {
    asked.push(url);
    waiting.set(url, done);
  };
  return { load, waiting, asked };
}

/** A decoded picture that says when its memory is let go. */
function bitmap() {
  const picture = { closed: false, close: () => (picture.closed = true) };
  return picture;
}

const A = `${'a'.repeat(64)}.png`;
const B = `${'b'.repeat(64)}.jpg`;
const urlOf = (file: string) => `/api/images/${file}`;
const BOX = { left: 10, top: 20, right: 110, bottom: 70 };

describe('the Image’s pictures (D5d2)', () => {
  it('loads each picture once, draws nothing while it loads, then asks for a repaint', () => {
    const { load, waiting, asked } = heldLoader();
    const onLoad = vi.fn();
    const pictures = new ImagePictures(urlOf, onLoad, load);
    const canvas = fakeCanvas();
    pictures.draw(canvas.ctx, A, BOX, 1);
    pictures.draw(canvas.ctx, A, BOX, 1);
    expect(asked).toEqual([`/api/images/${A}`]);
    expect(canvas.drawn).toEqual([]);
    expect(canvas.calls).toEqual([]);
    expect([onLoad.mock.calls.length, pictures.version]).toEqual([0, 0]);
    const picture = bitmap();
    waiting.get(`/api/images/${A}`)?.(picture as unknown as CanvasImageSource);
    expect([onLoad.mock.calls.length, pictures.version]).toEqual([1, 1]);
    pictures.draw(canvas.ctx, A, BOX, 1);
    expect(canvas.drawn).toEqual([
      { image: picture, x: 10, y: 20, width: 100, height: 50, alpha: 1 },
    ]);
    // Smoothly scaled, and the canvas left as it was.
    expect([
      canvas.smoothing.imageSmoothingEnabled,
      canvas.smoothing.imageSmoothingQuality,
    ]).toEqual([true, 'high']);
    expect(canvas.calls).toEqual(['save', 'restore']);
    expect(asked).toHaveLength(1);
  });

  it('tells a picture’s state without loading it: none kept, loading, in, or not to be had', () => {
    const { load, waiting, asked } = heldLoader();
    const pictures = new ImagePictures(urlOf, () => {}, load);
    expect(pictures.stateOf(A)).toBeNull();
    expect(asked).toEqual([]);
    const canvas = fakeCanvas();
    pictures.draw(canvas.ctx, A, BOX, 1);
    pictures.draw(canvas.ctx, B, BOX, 1);
    expect([pictures.stateOf(A), pictures.stateOf(B)]).toEqual(['loading', 'loading']);
    waiting.get(urlOf(A))?.(bitmap() as unknown as CanvasImageSource);
    waiting.get(urlOf(B))?.(null);
    expect([pictures.stateOf(A), pictures.stateOf(B)]).toEqual(['in', 'none']);
    pictures.keepOnly(new Set());
    expect(pictures.stateOf(A)).toBeNull();
  });

  it('draws it with its Transparency taken away, and not at all at 100%', () => {
    const pictures = new ImagePictures(
      urlOf,
      () => {},
      (_url, done) => done(bitmap() as never),
    );
    const canvas = fakeCanvas();
    pictures.draw(canvas.ctx, A, BOX, 0.25);
    pictures.draw(canvas.ctx, A, BOX, 0);
    expect(canvas.drawn.map((item) => item.alpha)).toEqual([0.25]);
  });

  it('puts its edges on whole device pixels, at any scale and offset', () => {
    const pictures = new ImagePictures(
      urlOf,
      () => {},
      (_url, done) => done(bitmap() as never),
    );
    // 2 device px a CSS px: 10.2 → 20.4 → 20 → 10; 110.3 → 220.6 → 221 → 110.5.
    const retina = fakeCanvas(2);
    pictures.draw(retina.ctx, A, { left: 10.2, top: 20.3, right: 110.3, bottom: 70.2 }, 1);
    expect(retina.drawn[0]).toMatchObject({ x: 10, y: 20.5, width: 100.5, height: 49.5 });
    // 1.5 a CSS px, the origin 0.5 device px in: 10 → 15.5 → 16 → 10.333….
    const odd = fakeCanvas(1.5, 0.5);
    pictures.draw(odd.ctx, A, BOX, 1);
    const [item] = odd.drawn;
    for (const edge of [item?.x ?? 0, (item?.x ?? 0) + (item?.width ?? 0)]) {
      expect(Math.abs(edge * 1.5 + 0.5 - Math.round(edge * 1.5 + 0.5))).toBeLessThan(1e-9);
    }
    for (const edge of [item?.y ?? 0, (item?.y ?? 0) + (item?.height ?? 0)]) {
      expect(Math.abs(edge * 1.5 + 0.5 - Math.round(edge * 1.5 + 0.5))).toBeLessThan(1e-9);
    }
  });

  it('draws nothing for a box narrower or shorter than a device pixel', () => {
    const pictures = new ImagePictures(
      urlOf,
      () => {},
      (_url, done) => done(bitmap() as never),
    );
    const canvas = fakeCanvas(1);
    pictures.draw(canvas.ctx, A, { left: 10.1, top: 20, right: 10.3, bottom: 70 }, 1);
    expect(canvas.drawn).toEqual([]);
  });

  it('shows a grey box with the Image’s icon for a picture it can’t have', () => {
    const onLoad = vi.fn();
    const pictures = new ImagePictures(urlOf, onLoad, (_url, done) => done(null));
    const canvas = fakeCanvas(2);
    pictures.draw(canvas.ctx, A, BOX, 0.5);
    expect(onLoad).toHaveBeenCalledTimes(1);
    expect(canvas.drawn).toEqual([]);
    expect(canvas.calls).toContain('fillRect 10 20 100 50');
    // Its edge one device pixel wide, inside the box.
    expect(canvas.calls).toContain('strokeRect 10.25 20.25 99.5 49.5');
    expect(canvas.calls.filter((call) => call === 'stroke')).toHaveLength(2);
    expect(canvas.calls.filter((call) => call === 'fill')).toHaveLength(1);
    // No icon in a box too small for it.
    const small = fakeCanvas(1);
    pictures.draw(small.ctx, A, { left: 0, top: 0, right: 12, bottom: 12 }, 1);
    expect(small.calls.filter((call) => call === 'stroke' || call === 'fill')).toEqual([]);
  });

  it('shows the grey box at once where there’s no address for pictures', () => {
    const pictures = new ImagePictures(null, () => {});
    const canvas = fakeCanvas();
    pictures.draw(canvas.ctx, A, BOX, 1);
    expect(canvas.calls).toContain('fillRect 10 20 100 50');
  });

  it('lets go of the pictures no drawing shows, and loads one again when it comes back', () => {
    const { load, waiting, asked } = heldLoader();
    const pictures = new ImagePictures(urlOf, () => {}, load);
    const canvas = fakeCanvas();
    pictures.draw(canvas.ctx, A, BOX, 1);
    pictures.draw(canvas.ctx, B, BOX, 1);
    const a = bitmap();
    const b = bitmap();
    waiting.get(`/api/images/${A}`)?.(a as never);
    waiting.get(`/api/images/${B}`)?.(b as never);
    expect(pictures.count()).toBe(2);
    pictures.keepOnly(new Set([B]));
    expect([a.closed, b.closed, pictures.count()]).toEqual([true, false, 1]);
    // A removed, then put back (Undo): fetched again.
    pictures.draw(canvas.ctx, A, BOX, 1);
    expect(asked).toEqual([`/api/images/${A}`, `/api/images/${B}`, `/api/images/${A}`]);
    pictures.keepOnly(new Set());
    expect([b.closed, pictures.count()]).toEqual([true, 0]);
  });

  it('lets go of a picture that comes in after no drawing shows it', () => {
    const { load, waiting } = heldLoader();
    const onLoad = vi.fn();
    const pictures = new ImagePictures(urlOf, onLoad, load);
    pictures.draw(fakeCanvas().ctx, A, BOX, 1);
    const done = waiting.get(`/api/images/${A}`);
    pictures.keepOnly(new Set());
    const late = bitmap();
    done?.(late as never);
    expect([late.closed, pictures.count(), onLoad.mock.calls.length]).toEqual([true, 0, 0]);
  });
});
