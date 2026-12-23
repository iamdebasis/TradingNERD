import type { ChartController } from '@tradingnerd/chart';
import {
  MAX_IMAGE_BYTES,
  newDrawing,
  newImageDrawing,
  PICTURE_PROBLEMS,
  type StoredPicture,
} from '@tradingnerd/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { imagesApi } from '../data/api';
import {
  type ChosenPicture,
  decodeUpright,
  dragsFiles,
  firstFile,
  imageOf,
  keptPicture,
  NO_PLACE,
  placePicture,
  problemOf,
  readChosen,
  replacedImage,
  UNREADABLE_PICTURE,
} from './imagePicture';

/** The Image's pictures on their way to the chart (D5d2): read, kept, placed and replaced. */

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const be32 = (value: number) => [
  value >>> 24,
  (value >>> 16) & 255,
  (value >>> 8) & 255,
  value & 255,
];
const ascii = (text: string) => [...text].map((char) => char.charCodeAt(0));

/** A PNG's chunks as an encoder lays them out (their CRCs aren't read, so they're zeros). */
function png(width: number, height: number): Uint8Array<ArrayBuffer> {
  const bytes = [137, 80, 78, 71, 13, 10, 26, 10];
  const chunk = (type: string, data: number[]) =>
    bytes.push(...be32(data.length), ...ascii(type), ...data, 0, 0, 0, 0);
  chunk('IHDR', [...be32(width), ...be32(height), 8, 6, 0, 0, 0]);
  chunk('IDAT', [120, 156, 1, 0, 0, 255, 255]);
  chunk('IEND', []);
  return new Uint8Array(bytes);
}

const pngFile = (width: number, height: number) =>
  new File([png(width, height)], 'chart.png', { type: 'image/png' });

/** A browser's decode that gives the size given, and how often it was asked. */
const decodes = (width: number, height: number) =>
  vi.fn(async (_file: Blob) => ({ width, height }));

const stored = (file: string, width: number, height: number, density = 1): StoredPicture => ({
  file,
  type: 'png',
  width,
  height,
  density,
});
const A = `${'a'.repeat(64)}.png`;
const B = `${'b'.repeat(64)}.jpg`;

describe('a picture read in the page', () => {
  it('is taken with its kind and size when the browser decodes it at its header’s size', async () => {
    const file = pngFile(30, 20);
    const decode = decodes(30, 20);
    expect(await readChosen(file, decode)).toEqual({
      file,
      info: { type: 'png', width: 30, height: 20, density: 1 },
      width: 30,
      height: 20,
    });
    expect(decode).toHaveBeenCalledWith(file);
  });

  it('is taken turned upright, its two sides the other way round (a phone’s photo)', async () => {
    const chosen = await readChosen(pngFile(30, 20), decodes(20, 30));
    expect(chosen).toMatchObject({ width: 20, height: 30, info: { width: 30, height: 20 } });
  });

  it('is refused when the browser decodes it at any other size, so no drawing names a wrong one', async () => {
    expect(await readChosen(pngFile(30, 20), decodes(31, 20))).toBe(UNREADABLE_PICTURE);
    expect(await readChosen(pngFile(30, 20), decodes(30, 30))).toBe(UNREADABLE_PICTURE);
  });

  it('is refused when the browser can’t decode it, or it can’t be read any more', async () => {
    const broken = vi.fn(async () => {
      throw new Error('The source image could not be decoded.');
    });
    expect(await readChosen(pngFile(30, 20), broken)).toBe(UNREADABLE_PICTURE);
    // Gone from the computer since it was chosen.
    const gone = {
      slice: () => ({ arrayBuffer: () => Promise.reject(new Error('NotReadableError')) }),
    } as unknown as Blob;
    const decode = decodes(30, 20);
    expect(await readChosen(gone, decode)).toBe(UNREADABLE_PICTURE);
    expect(decode).not.toHaveBeenCalled();
  });

  it('is refused for its kind, its bytes or its pixels before the browser decodes it', async () => {
    const decode = decodes(30, 20);
    const text = new File(['<svg xmlns="http://www.w3.org/2000/svg"/>'], 'a.svg');
    expect(await readChosen(text, decode)).toBe(PICTURE_PROBLEMS.type);
    // One byte past 2 MB: refused by its size, whatever its header says.
    const big = new File([png(30, 20), new Uint8Array(MAX_IMAGE_BYTES)], 'big.png');
    expect(big.size).toBeGreaterThan(MAX_IMAGE_BYTES);
    expect(await readChosen(big, decode)).toBe(PICTURE_PROBLEMS.bytes);
    expect(await readChosen(pngFile(2001, 20), decode)).toBe(PICTURE_PROBLEMS.pixels);
    expect(await readChosen(pngFile(20, 2001), decode)).toBe(PICTURE_PROBLEMS.pixels);
    expect(decode).not.toHaveBeenCalled();
    // 2000 × 2000 is the most: taken.
    expect(await readChosen(pngFile(2000, 2000), decodes(2000, 2000))).toMatchObject({
      width: 2000,
      height: 2000,
    });
  });

  it('is decoded by the browser turned as its Exif data says, the bitmap let go after', async () => {
    const close = vi.fn();
    const create = vi.fn(async () => ({ width: 3, height: 2, close }));
    vi.stubGlobal('createImageBitmap', create);
    const file = pngFile(2, 3);
    expect(await decodeUpright(file)).toEqual({ width: 3, height: 2 });
    expect(create).toHaveBeenCalledWith(file, { imageOrientation: 'from-image' });
    expect(close).toHaveBeenCalledTimes(1);
  });
});

describe('a picture kept by the gateway', () => {
  const bitmapOf = (width: number, height: number) =>
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => ({ width, height, close: () => {} })),
    );

  it('is read, then sent, and both answers kept', async () => {
    bitmapOf(30, 20);
    const answer = stored(A, 30, 20);
    const upload = vi.spyOn(imagesApi, 'upload').mockResolvedValue(answer);
    const file = pngFile(30, 20);
    const kept = await keptPicture(file);
    expect(kept).toEqual({
      chosen: {
        file,
        info: { type: 'png', width: 30, height: 20, density: 1 },
        width: 30,
        height: 20,
      },
      stored: answer,
    });
    expect(upload).toHaveBeenCalledWith(file);
  });

  it('is never sent when it can’t be read, and says why', async () => {
    bitmapOf(30, 20);
    const upload = vi.spyOn(imagesApi, 'upload');
    expect(await keptPicture(new File(['hello'], 'a.txt'))).toBe(PICTURE_PROBLEMS.type);
    bitmapOf(31, 20);
    expect(await keptPicture(pngFile(30, 20))).toBe(UNREADABLE_PICTURE);
    expect(upload).not.toHaveBeenCalled();
  });

  it('says why the gateway didn’t keep it', async () => {
    bitmapOf(30, 20);
    vi.spyOn(imagesApi, 'upload').mockRejectedValueOnce(new Error('Gateway error 507'));
    expect(await keptPicture(pngFile(30, 20))).toBe('Gateway error 507');
    vi.spyOn(imagesApi, 'upload').mockRejectedValueOnce('offline');
    expect(await keptPicture(pngFile(30, 20))).toBe('offline');
  });
});

describe('an Image’s first picture', () => {
  it('names the gateway’s file and the picture’s size upright, its box at its density', () => {
    // Kept as 400 × 800 (its header's), shown turned: 800 × 400, 144 dpi.
    const image = imageOf(
      stored(A, 400, 800, 2),
      { width: 800, height: 400 },
      {
        width: 1000,
        height: 1000,
      },
    );
    expect(image).toEqual({ file: A, fileWidth: 800, fileHeight: 400, width: 400, height: 200 });
  });

  it('is made smaller to fit the pane, its shape kept', () => {
    const image = imageOf(
      stored(A, 800, 400),
      { width: 800, height: 400 },
      {
        width: 100,
        height: 600,
      },
    );
    expect(image).toMatchObject({ fileWidth: 800, fileHeight: 400, width: 100, height: 50 });
  });

  it('isn’t placed with no chart, or no bars to place it on', () => {
    const chosen = { width: 30, height: 20 };
    const style = newDrawing('x', 'image', [{ time: 600, price: 1 }]).style;
    expect(placePicture(null, stored(A, 30, 20), chosen, style)).toBe(NO_PLACE);
    const bare = { imagePlace: () => null } as unknown as ChartController;
    expect(placePicture(bare, stored(A, 30, 20), chosen, style)).toBe(NO_PLACE);
  });
});

describe('an Image’s picture replaced (its settings’ Style tab)', () => {
  const image = newImageDrawing(
    'i',
    { time: 600, price: 10 },
    { file: A, fileWidth: 400, fileHeight: 200, width: 200, height: 100 },
  );
  const kept = (width: number, height: number) =>
    ({
      chosen: { file: new Blob(), info: { type: 'jpg', width, height, density: 1 }, width, height },
      stored: { ...stored(B, width, height), type: 'jpg' },
    }) as { chosen: ChosenPicture; stored: StoredPicture };

  it('takes the new file and size, fitted in the old box at the same place', () => {
    const replaced = replacedImage(image, kept(300, 300));
    expect(replaced.image).toEqual({
      file: B,
      fileWidth: 300,
      fileHeight: 300,
      width: 100,
      height: 100,
    });
    // Its place, style, layer and the rest are kept.
    expect({ ...replaced, image: null }).toEqual({ ...image, image: null });
    // A wider one fits the box's width; a small one is made larger.
    expect(replacedImage(image, kept(800, 100)).image).toMatchObject({ width: 200, height: 25 });
    expect(replacedImage(image, kept(4, 2)).image).toMatchObject({ width: 200, height: 100 });
  });

  it('leaves a drawing with no picture as it is', () => {
    const line = newDrawing('l', 'trend-line', [
      { time: 600, price: 10 },
      { time: 660, price: 11 },
    ]);
    expect(replacedImage(line, kept(30, 20))).toBe(line);
  });
});

describe('the files a drop or a paste carries', () => {
  const transfer = (types: string[], files: File[] = []) =>
    ({ types, files }) as unknown as DataTransfer;

  it('tells a drag of files from one of text or a link', () => {
    expect(dragsFiles({ dataTransfer: transfer(['Files']) })).toBe(true);
    expect(dragsFiles({ dataTransfer: transfer(['text/plain', 'text/uri-list']) })).toBe(false);
    expect(dragsFiles({ dataTransfer: null })).toBe(false);
  });

  it('takes the first of several files, and none from nothing', () => {
    const first = pngFile(1, 1);
    expect(firstFile(transfer(['Files'], [first, pngFile(2, 2)]))).toBe(first);
    expect(firstFile(transfer(['Files'], []))).toBeUndefined();
    expect(firstFile(null)).toBeUndefined();
  });

  it('says a failure as its message, or as the reason given', () => {
    expect(problemOf(new Error('The gateway can’t be reached'))).toBe(
      'The gateway can’t be reached',
    );
    expect(problemOf('offline')).toBe('offline');
    expect(problemOf(429)).toBe('429');
  });
});
