import { describe, expect, it } from 'vitest';
import {
  firstImageBox,
  imageFilesOf,
  PICTURE_PROBLEMS,
  parseStoredPicture,
  readPicture,
  replacedImageBox,
} from './drawingImages.ts';
import {
  MAX_IMAGE_BYTES,
  MAX_IMAGE_PIXELS,
  MAX_IMAGE_SIDE,
  newDrawing,
  newImageDrawing,
} from './drawings.ts';

/** The Image's pictures (D5d2): what their first bytes say, and the box one first gets. */

const be32 = (value: number) => [
  value >>> 24,
  (value >>> 16) & 255,
  (value >>> 8) & 255,
  value & 255,
];
const be16 = (value: number) => [(value >>> 8) & 255, value & 255];
const le16 = (value: number) => [value & 255, (value >>> 8) & 255];
const le24 = (value: number) => [value & 255, (value >>> 8) & 255, (value >>> 16) & 255];
const le32 = (value: number) => [...le24(value), value >>> 24];
const ascii = (text: string) => [...text].map((char) => char.charCodeAt(0));

type Chunk = [type: string, data: number[]];

/** A PNG's chunks as an encoder lays them out (their CRCs aren't read, so they're zeros). */
function png(width: number, height: number, before: Chunk[] = [], after: Chunk[] = []) {
  const bytes = [137, 80, 78, 71, 13, 10, 26, 10];
  const chunk = ([type, data]: Chunk) =>
    bytes.push(...be32(data.length), ...ascii(type), ...data, 0, 0, 0, 0);
  chunk(['IHDR', [...be32(width), ...be32(height), 8, 6, 0, 0, 0]]);
  for (const item of before) chunk(item);
  chunk(['IDAT', [120, 156, 1, 0, 0, 255, 255]]);
  for (const item of after) chunk(item);
  chunk(['IEND', []]);
  return Uint8Array.from(bytes);
}

/** A pHYs chunk: pixels per unit across and down, and its unit (1, the metre). */
const phys = (perUnit: number, unit = 1, down = perUnit): Chunk => [
  'pHYs',
  [...be32(perUnit), ...be32(down), unit],
];

/** A JPEG's first segments: JFIF's APP0, a Huffman table, then its frame header. */
function jpeg(width: number, height: number, frame = 0xc0) {
  return Uint8Array.from([
    0xff,
    0xd8,
    0xff,
    0xe0,
    ...be16(16),
    ...ascii('JFIF'),
    0,
    1,
    1,
    1,
    0,
    72,
    0,
    72,
    0,
    0,
    0xff,
    0xc4,
    ...be16(5),
    0,
    1,
    0,
    0xff,
    frame,
    ...be16(17),
    8,
    ...be16(height),
    ...be16(width),
    3,
    1,
    0x22,
    0,
    2,
    0x11,
    1,
    3,
    0x11,
    1,
    0xff,
    0xda,
    ...be16(12),
    3,
    1,
    0,
    2,
    0x11,
    3,
    0x11,
    0,
    0x3f,
    0,
    0xff,
    0xd9,
  ]);
}

/** A WebP's RIFF header and its first chunk. */
function webp(chunk: string, data: number[]) {
  const body = [...ascii('WEBP'), ...ascii(chunk), ...le32(data.length), ...data];
  return Uint8Array.from([...ascii('RIFF'), ...le32(body.length), ...body]);
}

/** A lossy WebP's VP8 frame: its tag, start code, then 14-bit width and height. */
const vp8 = (width: number, height: number) =>
  webp('VP8 ', [0x30, 0x01, 0x00, 0x9d, 0x01, 0x2a, ...le16(width), ...le16(height), 0, 0]);

/** A lossless WebP's VP8L header: its signature, then width - 1 and height - 1 in 14 bits each. */
function vp8l(width: number, height: number) {
  const bits = (width - 1) | ((height - 1) << 14);
  return webp('VP8L', [0x2f, ...le32(bits), 0, 0, 0, 0, 0]);
}

/** An extended WebP's VP8X chunk: its flags, then its canvas's width - 1 and height - 1. */
const vp8x = (width: number, height: number) =>
  webp('VP8X', [0x10, 0, 0, 0, ...le24(width - 1), ...le24(height - 1)]);

describe('a picture’s first bytes (D5d2)', () => {
  it('give a PNG’s size, from its IHDR chunk', () => {
    expect(readPicture(png(781, 738))).toEqual({
      type: 'png',
      width: 781,
      height: 738,
      density: 1,
    });
    expect(readPicture(png(1, 2000))).toEqual({ type: 'png', width: 1, height: 2000, density: 1 });
  });

  it('give a high-density PNG’s density, from a pHYs chunk of a whole multiple of 72 or 96 dpi', () => {
    // 144 dpi (a Retina screenshot's) and 192 (Windows' at 200%) twice; 288 (96 × 3) and 216
    // (72 × 3) thrice; 384 (96 × 4) four times. Pixels per metre, as the chunk keeps them.
    const density = (perMetre: number, unit = 1, down = perMetre) =>
      (
        readPicture(png(800, 600, [['sRGB', [0]], phys(perMetre, unit, down)])) as {
          density: number;
        }
      ).density;
    expect([5669, 7559, 11339, 8504, 15118].map((perMetre) => density(perMetre))).toEqual([
      2, 2, 3, 3, 4,
    ]);
    // 72 and 96 dpi are once; 150, 300 and 120 dpi are no whole multiple of either.
    expect([2835, 3780, 5906, 11811, 4724].map((perMetre) => density(perMetre))).toEqual([
      1, 1, 1, 1, 1,
    ]);
    // A unit that isn't the metre, or pixels that aren't square, say nothing of a screen.
    expect([density(5669, 0), density(5669, 1, 2835)]).toEqual([1, 1]);
  });

  it('read no pHYs chunk after the picture’s data, where the PNG specification has none', () => {
    expect(readPicture(png(800, 600, [], [phys(5669)]))).toMatchObject({ density: 1 });
  });

  it('give a JPEG’s size, from its first frame header, baseline or progressive', () => {
    expect(readPicture(jpeg(1920, 1080))).toEqual({
      type: 'jpg',
      width: 1920,
      height: 1080,
      density: 1,
    });
    expect(readPicture(jpeg(640, 480, 0xc2))).toMatchObject({ width: 640, height: 480 });
    // A Huffman table (C4) isn't a frame.
    expect(readPicture(jpeg(640, 480, 0xc4))).toBe('type');
  });

  it('give a WebP’s size, lossy, lossless or extended', () => {
    expect(readPicture(vp8(1024, 768))).toEqual({
      type: 'webp',
      width: 1024,
      height: 768,
      density: 1,
    });
    // The two bits over a VP8 frame's 14 are its scale, not its size.
    expect(readPicture(vp8(1024 | 0x4000, 768 | 0xc000))).toMatchObject({
      width: 1024,
      height: 768,
    });
    expect(readPicture(vp8l(1999, 3))).toEqual({
      type: 'webp',
      width: 1999,
      height: 3,
      density: 1,
    });
    expect(readPicture(vp8x(2000, 1500))).toEqual({
      type: 'webp',
      width: 2000,
      height: 1500,
      density: 1,
    });
  });

  it('turn away anything but a JPG, PNG or WEBP, as TradingView’s Image dialog does', () => {
    const gif = Uint8Array.from([...ascii('GIF89a'), 10, 0, 10, 0, 0, 0, 0]);
    const svg = Uint8Array.from(ascii('<svg xmlns="http://www.w3.org/2000/svg" width="10"/>'));
    const truncated = png(800, 600).subarray(0, 20);
    const nothing = new Uint8Array(0);
    const empty = png(0, 600);
    expect([gif, svg, truncated, nothing, empty].map(readPicture)).toEqual([
      'type',
      'type',
      'type',
      'type',
      'type',
    ]);
    expect(PICTURE_PROBLEMS.type).toBe('The image must be a JPG, PNG or WEBP file');
  });

  it('turn away a picture over 2 MB or 2000 pixels a side, TradingView’s limits', () => {
    const big = new Uint8Array(MAX_IMAGE_BYTES + 1);
    big.set(png(800, 600));
    expect(readPicture(big)).toBe('bytes');
    const most = new Uint8Array(MAX_IMAGE_BYTES);
    most.set(png(800, 600));
    expect(readPicture(most)).toMatchObject({ width: 800 });
    expect(
      [png(MAX_IMAGE_PIXELS + 1, 10), jpeg(10, 2001), vp8x(2001, 2001)].map(readPicture),
    ).toEqual(['pixels', 'pixels', 'pixels']);
    expect(readPicture(png(MAX_IMAGE_PIXELS, MAX_IMAGE_PIXELS))).toMatchObject({ width: 2000 });
  });
});

describe('a picture’s first box (D5d2)', () => {
  const room = { width: 1200, height: 800 };

  it('is its own size in CSS px when it fits, as TradingView draws a pasted picture', () => {
    expect(firstImageBox({ width: 781, height: 738, density: 1 }, room)).toEqual({
      width: 781,
      height: 738,
    });
  });

  it('is a high-density picture’s pixels over its density, rounded up', () => {
    expect(firstImageBox({ width: 1001, height: 600, density: 2 }, room)).toEqual({
      width: 501,
      height: 300,
    });
  });

  it('is made smaller with its shape kept where it doesn’t fit, never larger', () => {
    expect(firstImageBox({ width: 2000, height: 1000, density: 1 }, room)).toEqual({
      width: 1200,
      height: 600,
    });
    expect(firstImageBox({ width: 1000, height: 2000, density: 1 }, room)).toEqual({
      width: 400,
      height: 800,
    });
    expect(firstImageBox({ width: 10, height: 10, density: 1 }, room)).toEqual({
      width: 10,
      height: 10,
    });
  });

  it('keeps each side at least 1 CSS px and at most 10,000, and an empty pane fits nothing', () => {
    expect(
      firstImageBox({ width: 2000, height: 1, density: 1 }, { width: 100, height: 800 }),
    ).toEqual({
      width: 100,
      height: 1,
    });
    expect(firstImageBox({ width: 800, height: 600, density: 1 }, { width: 0, height: 0 })).toEqual(
      {
        width: 800,
        height: 600,
      },
    );
    expect(
      firstImageBox({ width: 2000, height: 2000, density: 1 }, { width: 1e6, height: 1e6 }).width,
    ).toBeLessThanOrEqual(MAX_IMAGE_SIDE);
  });
});

describe('a replacing picture’s box (D5d2)', () => {
  it('is as big as fits in the old box, with the new picture’s shape', () => {
    // Wider than the old box's shape: as wide as it, less tall.
    expect(replacedImageBox({ width: 400, height: 300 }, { width: 800, height: 200 })).toEqual({
      width: 400,
      height: 100,
    });
    // Taller: as tall as it, less wide.
    expect(replacedImageBox({ width: 400, height: 300 }, { width: 100, height: 600 })).toEqual({
      width: 50,
      height: 300,
    });
  });

  it('makes a small picture larger to fill it, as a large one smaller', () => {
    expect(replacedImageBox({ width: 400, height: 300 }, { width: 40, height: 30 })).toEqual({
      width: 400,
      height: 300,
    });
  });

  it('keeps each side at least 1 CSS px', () => {
    expect(replacedImageBox({ width: 100, height: 100 }, { width: 2000, height: 1 })).toEqual({
      width: 100,
      height: 1,
    });
  });
});

describe('the gateway’s answer for a picture it keeps (D5d2)', () => {
  const file = `${'0f'.repeat(32)}.webp`;

  it('names its file, its kind, its size and its density', () => {
    const answer = { file, type: 'webp', width: 640, height: 480, density: 1 };
    expect(parseStoredPicture(answer)).toEqual(answer);
  });

  it('is nothing when any of them is wrong', () => {
    const answer = { file, type: 'webp', width: 640, height: 480, density: 1 };
    expect(
      [
        { ...answer, type: 'png' },
        { ...answer, file: 'x.webp' },
        { ...answer, width: 2001 },
        { ...answer, height: 1.5 },
        { ...answer, density: 0 },
        null,
        'x',
      ].map(parseStoredPicture),
    ).toEqual([null, null, null, null, null, null, null]);
  });
});

describe('the pictures drawings show (D5d2)', () => {
  it('are every image’s file, once', () => {
    const at = { time: 1, price: 1 };
    const box = (file: string) => ({ file, fileWidth: 10, fileHeight: 10, width: 10, height: 10 });
    const a = `${'aa'.repeat(32)}.png`;
    const b = `${'bb'.repeat(32)}.jpg`;
    const files = imageFilesOf([
      newImageDrawing('1', at, box(a)),
      newDrawing('2', 'text', [at]),
      newImageDrawing('3', at, box(b)),
      newImageDrawing('4', at, box(a)),
    ]);
    expect([...files]).toEqual([a, b]);
  });
});
