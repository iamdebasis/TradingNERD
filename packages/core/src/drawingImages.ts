import {
  type Drawing,
  type ImageExtension,
  isImageFile,
  MAX_IMAGE_BYTES,
  MAX_IMAGE_PIXELS,
  MAX_IMAGE_SIDE,
  MIN_IMAGE_SIDE,
} from './drawings.ts';

/**
 * The Image's pictures (D5d2; docs/SPEC.md §5.27, §6.24): what a picture's first bytes say, read
 * by the app before it sends one and by the gateway before it keeps one, and the box a picture
 * first gets on the chart.
 */

/** A picture as its first bytes describe it. */
export interface PictureInfo {
  type: ImageExtension;
  /** Its own size in pixels, as stored (a JPEG's turn in its Exif data aside). */
  width: number;
  height: number;
  /**
   * How many of its pixels make a CSS px: 2 or more for a PNG saved for a high-density screen (a
   * Retina screenshot's 144 dpi, Windows' 192), whose pHYs chunk gives a whole multiple of 72 or
   * 96 dpi; else 1. tldraw's rule for the pictures put on its canvas (its @tldraw/utils 5.7.0,
   * MediaHelpers.getImageSize, read 20 December 2026; a third-party source, as TradingView
   * doesn't say: provisional §11).
   */
  density: number;
}

/**
 * Why a file can't be an Image's picture: not a JPG, PNG or WEBP one can read ('type'; an SVG or
 * a GIF neither: "JPG, PNG or WEBP", TradingView's Image dialog), more than MAX_IMAGE_BYTES
 * ('bytes'), or more than MAX_IMAGE_PIXELS a side ('pixels').
 */
export type PictureProblem = 'type' | 'bytes' | 'pixels';

/**
 * What's said of each (ours: TradingView's own wording isn't seen; provisional §11), after its
 * dialog's "JPG, PNG or WEBP" and "Max size 2MB" and its Help Center's "2000x2000 pixels".
 */
export const PICTURE_PROBLEMS: Readonly<Record<PictureProblem, string>> = {
  type: 'The image must be a JPG, PNG or WEBP file',
  bytes: 'The image must be 2 MB or smaller',
  pixels: 'The image must be 2000 × 2000 pixels or smaller',
};

/** A picture's kind, size and density, or why it can't be one. */
export function readPicture(bytes: Uint8Array): PictureInfo | PictureProblem {
  const info = pngInfo(bytes) ?? jpegInfo(bytes) ?? webpInfo(bytes);
  if (!info || info.width < 1 || info.height < 1) return 'type';
  if (bytes.length > MAX_IMAGE_BYTES) return 'bytes';
  if (info.width > MAX_IMAGE_PIXELS || info.height > MAX_IMAGE_PIXELS) return 'pixels';
  return info;
}

const u16 = (bytes: Uint8Array, at: number) => ((bytes[at] ?? 0) << 8) | (bytes[at + 1] ?? 0);
const u32 = (bytes: Uint8Array, at: number) => u16(bytes, at) * 65536 + u16(bytes, at + 2);
const u16le = (bytes: Uint8Array, at: number) => (bytes[at] ?? 0) | ((bytes[at + 1] ?? 0) << 8);
const u24le = (bytes: Uint8Array, at: number) => u16le(bytes, at) | ((bytes[at + 2] ?? 0) << 16);
const ascii = (bytes: Uint8Array, at: number, length: number) =>
  String.fromCharCode(...bytes.subarray(at, at + length));

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

/**
 * A PNG's size from its IHDR chunk, which comes first, and its density from its pHYs chunk,
 * which comes before its first IDAT (the PNG specification, third edition, 2025, §11.2.1 and
 * §11.3.5.3).
 */
function pngInfo(bytes: Uint8Array): PictureInfo | null {
  if (bytes.length < 33 || PNG_SIGNATURE.some((byte, i) => bytes[i] !== byte)) return null;
  if (u32(bytes, 8) !== 13 || ascii(bytes, 12, 4) !== 'IHDR') return null;
  const width = u32(bytes, 16);
  const height = u32(bytes, 20);
  let density = 1;
  for (let at = 33; at + 8 <= bytes.length; ) {
    const length = u32(bytes, at);
    const type = ascii(bytes, at + 4, 4);
    if (type === 'IDAT' || type === 'IEND') break;
    if (type === 'pHYs' && length === 9 && at + 17 <= bytes.length) {
      density = densityOf(u32(bytes, at + 8), u32(bytes, at + 12), bytes[at + 16] ?? 0);
      break;
    }
    at += 12 + length;
  }
  return { type: 'png', width, height, density };
}

/** A pHYs chunk's pixels per metre as a density: see `PictureInfo.density`. */
function densityOf(perMetreX: number, perMetreY: number, unit: number): number {
  if (unit !== 1 || perMetreX !== perMetreY) return 1;
  const dpi = Math.round(perMetreX * 0.0254);
  for (const base of [96, 72]) {
    const ratio = dpi / base;
    if (Number.isInteger(ratio) && ratio > 1) return ratio;
  }
  return 1;
}

/**
 * A JPEG's size from its first frame header (SOF0 to SOF15 but DHT, JPG and DAC), its segments
 * walked from the start of the file (ITU T.81, Annex B). Its density is taken as 1: its JFIF
 * resolution is no screen's (ours, as tldraw's; provisional §11).
 */
function jpegInfo(bytes: Uint8Array): PictureInfo | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return null;
  let at = 2;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1] ?? 0;
    if (marker === 0xff) {
      at += 1; // a fill byte
      continue;
    }
    if (marker === 0x01 || marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7)) {
      at += 2; // a marker with no segment
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) return null; // its end, or its data, before a frame
    const length = u16(bytes, at + 2);
    if (length < 2) return null;
    const frame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (frame) {
      if (at + 9 > bytes.length) return null;
      return { type: 'jpg', width: u16(bytes, at + 7), height: u16(bytes, at + 5), density: 1 };
    }
    at += 2 + length;
  }
  return null;
}

/**
 * A WebP's size from its first chunk: a lossy one's VP8 frame header, a lossless one's VP8L
 * header, or an extended one's VP8X canvas (Google's WebP Container Specification and RFC 9649).
 */
function webpInfo(bytes: Uint8Array): PictureInfo | null {
  if (bytes.length < 30 || ascii(bytes, 0, 4) !== 'RIFF' || ascii(bytes, 8, 4) !== 'WEBP') {
    return null;
  }
  const chunk = ascii(bytes, 12, 4);
  if (chunk === 'VP8 ') {
    if (bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) return null;
    const width = u16le(bytes, 26) & 0x3fff;
    const height = u16le(bytes, 28) & 0x3fff;
    return { type: 'webp', width, height, density: 1 };
  }
  if (chunk === 'VP8L') {
    if (bytes[20] !== 0x2f) return null;
    const b1 = bytes[21] ?? 0;
    const b2 = bytes[22] ?? 0;
    const b3 = bytes[23] ?? 0;
    const b4 = bytes[24] ?? 0;
    const width = 1 + (((b2 & 0x3f) << 8) | b1);
    const height = 1 + (((b4 & 0x0f) << 10) | (b3 << 2) | ((b2 & 0xc0) >> 6));
    return { type: 'webp', width, height, density: 1 };
  }
  if (chunk === 'VP8X') {
    return { type: 'webp', width: 1 + u24le(bytes, 24), height: 1 + u24le(bytes, 27), density: 1 };
  }
  return null;
}

/**
 * The box a picture first gets, CSS px: its own pixels over its density (rounded up, as tldraw
 * does), made smaller with its shape kept where that's bigger than `room` (the pane it goes on),
 * never larger. TradingView draws a pasted picture at its own size (its idea of July 2022: three
 * pictures of 781 × 738 px on a pane 816 px tall, none scaled); a bigger one's isn't seen, and
 * neither is a high-density one's (provisional §11).
 */
export function firstImageBox(
  picture: { width: number; height: number; density: number },
  room: { width: number; height: number },
): { width: number; height: number } {
  const width = Math.ceil(picture.width / picture.density);
  const height = Math.ceil(picture.height / picture.density);
  const fit = Math.min(1, room.width / width, room.height / height);
  const scale = Number.isFinite(fit) && fit > 0 ? fit : 1;
  const side = (value: number) => Math.min(MAX_IMAGE_SIDE, Math.max(MIN_IMAGE_SIDE, value));
  return { width: side(width * scale), height: side(height * scale) };
}

/**
 * The box a picture replacing an Image's gets (its settings' Style tab, D5d2): the old box's
 * place and room, the new picture's shape, as big as fits in it ("contain", made larger or
 * smaller), each side within MIN_IMAGE_SIDE and MAX_IMAGE_SIDE. TradingView doesn't say how a
 * replacement is sized (provisional §11).
 */
export function replacedImageBox(
  box: { width: number; height: number },
  picture: { width: number; height: number },
): { width: number; height: number } {
  const scale = Math.min(box.width / picture.width, box.height / picture.height);
  const side = (value: number) => Math.min(MAX_IMAGE_SIDE, Math.max(MIN_IMAGE_SIDE, value));
  return { width: side(picture.width * scale), height: side(picture.height * scale) };
}

/** What the gateway answers when it has kept a picture (POST /api/images; protocol 29). */
export interface StoredPicture {
  /** The name it's kept under (`isImageFile`). */
  file: string;
  type: ImageExtension;
  /** Its own size in pixels and its density, as `readPicture` read them. */
  width: number;
  height: number;
  density: number;
}

/** The gateway's answer as received, or null when it isn't one. */
export function parseStoredPicture(value: unknown): StoredPicture | null {
  if (typeof value !== 'object' || value === null) return null;
  const { file, type, width, height, density } = value as Record<string, unknown>;
  const whole = (side: unknown, most: number): side is number =>
    typeof side === 'number' && Number.isInteger(side) && side >= 1 && side <= most;
  if (!isImageFile(file) || file.slice(file.lastIndexOf('.') + 1) !== type) return null;
  if (!whole(width, MAX_IMAGE_PIXELS) || !whole(height, MAX_IMAGE_PIXELS)) return null;
  if (!whole(density, 100)) return null;
  return { file, type: type as ImageExtension, width, height, density };
}

/** The pictures some drawings show: every image's file, once. */
export function imageFilesOf(drawings: Iterable<Drawing>): Set<string> {
  const files = new Set<string>();
  for (const drawing of drawings) if (drawing.image) files.add(drawing.image.file);
  return files;
}
