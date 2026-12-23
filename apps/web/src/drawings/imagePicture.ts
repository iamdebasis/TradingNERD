import type { ChartController } from '@tradingnerd/chart';
import {
  type Drawing,
  type DrawingImage,
  type DrawingStyle,
  defaultDrawingStyle,
  firstImageBox,
  MAX_IMAGE_BYTES,
  MAX_IMAGE_PIXELS,
  newDrawingId,
  newImageDrawing,
  PICTURE_PROBLEMS,
  type PictureInfo,
  readPicture,
  replacedImageBox,
  type StoredPicture,
  styleWithoutText,
} from '@tradingnerd/core';
import { imagesApi } from '../data/api';
import { selectAdded } from './DrawingMenu';
import { drawingStore } from './drawingStore';
import { toolStyles } from './toolStyles';

/**
 * The Image's pictures on their way to the chart (docs/SPEC.md §5.27, D5d2). One chosen in the
 * Image dialog, dropped on the chart or pasted is read here first, as TradingView checks one (a
 * JPG, PNG or WebP of 2 MB and 2000 × 2000 px at most: its Help Center and its dialog of 2025),
 * then kept by the gateway, then placed as an Image drawing, selected.
 */

/** Where a new Image goes on the chart, and the room its first box fits in (imagePlace). */
export type ImagePlace = NonNullable<ReturnType<ChartController['imagePlace']>>;

/**
 * A file the browser can't show as a picture, though its first bytes say it's one (ours:
 * TradingView's wording isn't seen; provisional §11).
 */
export const UNREADABLE_PICTURE = "The image couldn't be read";
/** No bars or prices on the chart yet to place a picture on (ours; provisional §11). */
export const NO_PLACE = 'The chart has no bars to place the image on yet';
/** The symbol holds as many drawings as it can (MAX_DRAWINGS_PER_SYMBOL). */
export const NO_ROOM = 'No more drawings can be added to this symbol';

/** A picture read in the page: its file, what its first bytes say, and its size upright. */
export interface ChosenPicture {
  file: Blob;
  info: PictureInfo;
  /**
   * Its size as it shows, turned upright as its Exif data says (a phone's photo), as the chart
   * draws it: the header's size, or its two sides the other way round.
   */
  width: number;
  height: number;
}

/** A picture's size upright, decoded by the browser; throws when it can't be. */
export type DecodePicture = (file: Blob) => Promise<{ width: number; height: number }>;

/** The browser's: decoded off the page's thread, turned as the chart's bitmaps are. */
export const decodeUpright: DecodePicture = async (file) => {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const size = { width: bitmap.width, height: bitmap.height };
  bitmap.close();
  return size;
};

/**
 * A picture checked and decoded, or why it can't be placed: its kind first, then its bytes, then
 * its pixels, as the gateway checks them. One whose decoded size isn't its header's (either way
 * round) is refused, so no drawing ever names a size its file doesn't have.
 */
export async function readChosen(
  file: Blob,
  decode: DecodePicture = decodeUpright,
): Promise<ChosenPicture | string> {
  // Its first bytes tell its kind and size, and a byte past the limit that it's too big.
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.slice(0, MAX_IMAGE_BYTES + 1).arrayBuffer());
  } catch {
    // Gone from the computer, or not to be read, since it was chosen.
    return UNREADABLE_PICTURE;
  }
  const info = readPicture(bytes);
  if (typeof info === 'string') return PICTURE_PROBLEMS[info];
  let size: { width: number; height: number };
  try {
    size = await decode(file);
  } catch {
    return UNREADABLE_PICTURE;
  }
  const { width, height } = size;
  const asStored = width === info.width && height === info.height;
  const turned = width === info.height && height === info.width;
  if (!(asStored || turned) || width > MAX_IMAGE_PIXELS || height > MAX_IMAGE_PIXELS) {
    return UNREADABLE_PICTURE;
  }
  return { file, info, width, height };
}

/**
 * An Image's picture as first placed: its own pixels upright fix its shape, and its box is its
 * size at its density, shrunk to fit the room with its shape kept (TradingView's pasted pictures
 * are drawn at their own size: the snapshots of its idea of July 2022; firstImageBox).
 */
export function imageOf(
  stored: StoredPicture,
  chosen: Pick<ChosenPicture, 'width' | 'height'>,
  room: { width: number; height: number },
): DrawingImage {
  const { width, height } = chosen;
  const box = firstImageBox({ width, height, density: stored.density }, room);
  return { file: stored.file, fileWidth: width, fileHeight: height, ...box };
}

/** The style a new Image starts in: the tool's last (D3b), else its defaults, with no text. */
export function imageStyle(): DrawingStyle {
  return styleWithoutText(toolStyles.styleOf('image') ?? defaultDrawingStyle('image'));
}

/** Sends a picture to the gateway, which keeps it; whoever waits on it hears how it went. */
export function sendPicture(file: Blob): Promise<StoredPicture> {
  const upload = imagesApi.upload(file);
  // Not waited on at once (the dialog waits for Ok): a failure then is what's shown, not an
  // unhandled rejection now.
  upload.catch(() => {});
  return upload;
}

/**
 * A picture the gateway keeps placed as a new Image in the style given, selected, at the place
 * given: by default the price pane's middle now (the dialog's Ok). Null once placed, else why it
 * couldn't be.
 */
export function placePicture(
  chart: ChartController | null,
  stored: StoredPicture,
  chosen: Pick<ChosenPicture, 'width' | 'height'>,
  style: DrawingStyle,
  place: ImagePlace | null = chart?.imagePlace() ?? null,
): string | null {
  if (!chart || !place) return NO_PLACE;
  const made = newImageDrawing(newDrawingId(), place.centre, imageOf(stored, chosen, place.room));
  const id = drawingStore.addDrawing({ ...made, style: styleWithoutText(style) });
  if (!id) return NO_ROOM;
  selectAdded(chart, [id]);
  return null;
}

/** A picture read and kept by the gateway, ready to be placed. */
export interface KeptPicture {
  chosen: ChosenPicture;
  stored: StoredPicture;
}

/**
 * A picture pasted or dropped on the chart (D5d2), read and then kept by the gateway, ready to
 * be placed; else why it can't be.
 */
export async function keptPicture(file: Blob): Promise<KeptPicture | string> {
  const chosen = await readChosen(file);
  if (typeof chosen === 'string') return chosen;
  try {
    return { chosen, stored: await sendPicture(file) };
  } catch (error) {
    return problemOf(error);
  }
}

/**
 * An Image with its picture replaced (its settings' Style tab): the new picture's file and size,
 * fitted in the old box at the same centre (replacedImageBox); the same drawing when it has none.
 */
export function replacedImage(drawing: Drawing, kept: KeptPicture): Drawing {
  if (!drawing.image) return drawing;
  const { width, height } = kept.chosen;
  return {
    ...drawing,
    image: {
      file: kept.stored.file,
      fileWidth: width,
      fileHeight: height,
      ...replacedImageBox(drawing.image, kept.chosen),
    },
  };
}

/** Whether a drag carries files (a picture from Finder), not text or a link. */
export const dragsFiles = (event: { dataTransfer: DataTransfer | null }): boolean =>
  event.dataTransfer?.types.includes('Files') === true;

/** The first file of a drop or a paste, if it carries any. */
export const firstFile = (data: DataTransfer | null): File | undefined => data?.files[0];

/** A message for a failure, from an error or a reason given as text. */
export const problemOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
