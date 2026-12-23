import { createHash } from 'node:crypto';
import {
  chmod,
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  utimes,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import {
  imageContentType,
  isImageFile,
  PICTURE_PROBLEMS,
  readPicture,
  type StoredPicture,
} from '@tradingnerd/core';
import { MarketError } from '../market/types.ts';
import { JsonFile } from './jsonFile.ts';

/**
 * A picture no drawing shows is removed once it has been seen so for this long, and its file
 * is this old (ours, so `data/images/` doesn't grow without end: TradingView keeps its users'
 * pictures on its own servers, "saved in the chart layout" in its Charting Library's words;
 * docs/SPEC.md §11, provisional).
 */
export const IMAGE_KEEP_MS = 30 * 24 * 3_600_000;

/** A picture's temporary file, left by a write cut short, is removed once it's this old. */
const LEFTOVER_MS = 3_600_000;

/** A temporary file of `put`'s: a picture's name, the process, a count, ".tmp". */
function isLeftover(name: string): boolean {
  const parts = name.split('.');
  return parts.length === 5 && parts[4] === 'tmp' && isImageFile(`${parts[0]}.${parts[1]}`);
}

/** When each picture no drawing shows was first seen so, for the clean-up (`sweep`). */
interface UnusedFile {
  version: 1;
  /** File name → epoch ms. */
  since: Record<string, number>;
}

function parseUnused(value: unknown): UnusedFile | null {
  if (typeof value !== 'object' || value === null) return null;
  const { version, since } = value as Record<string, unknown>;
  if (version !== 1 || typeof since !== 'object' || since === null) return null;
  const kept: Record<string, number> = {};
  for (const [file, time] of Object.entries(since)) {
    if (isImageFile(file) && typeof time === 'number' && Number.isFinite(time)) kept[file] = time;
  }
  return { version: 1, since: kept };
}

export interface StoredImage {
  bytes: Buffer;
  contentType: string;
}

/**
 * The Image's pictures (D5d2; docs/SPEC.md §5.27, §6.24), kept by the gateway in `data/images/`
 * (gitignored), each under its SHA-256 and its kind, so a picture added twice is kept once and
 * its name never changes what it shows. Only a JPG, PNG or WEBP of at most 2 MB and 2000 × 2000
 * pixels is kept (TradingView's limits), its kind read from its bytes, never from what the page
 * calls it. Files are written whole or not at all, owner-only. One at a time: a picture being
 * kept and the clean-up never run together.
 */
export class ImageStore {
  private readonly dir: string;
  private readonly unused: JsonFile<UnusedFile>;
  private readonly now: () => number;
  private queue: Promise<unknown> = Promise.resolve();
  private counter = 0;

  constructor(
    dataDir: string,
    onWarning: (message: string) => void = () => {},
    now: () => number = Date.now,
  ) {
    this.dir = join(dataDir, 'images');
    this.now = now;
    this.unused = new JsonFile(join(this.dir, 'unused.json'), parseUnused, {
      mode: 0o600,
      onInvalid: (movedTo) =>
        onWarning(`The pictures' clean-up list was unreadable; kept it as ${movedTo}`),
    });
  }

  /** Keeps a picture, or turns it away (bad_request, saying why); its name, kind and size. */
  put(bytes: Buffer): Promise<StoredPicture> {
    return this.enqueue(async () => {
      const picture = readPicture(bytes);
      if (typeof picture === 'string') {
        throw new MarketError('bad_request', PICTURE_PROBLEMS[picture]);
      }
      const hash = createHash('sha256').update(bytes).digest('hex');
      const file = `${hash}.${picture.type}`;
      const path = join(this.dir, file);
      const now = new Date(this.now());
      try {
        // Kept already: its time is renewed, so the clean-up leaves it for another 30 days.
        await utimes(path, now, now);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
        await mkdir(this.dir, { recursive: true, mode: 0o700 });
        const temp = `${path}.${process.pid}.${this.counter++}.tmp`;
        await writeFile(temp, bytes, { mode: 0o600 });
        await chmod(temp, 0o600); // the mode given to writeFile is reduced by the umask
        await utimes(temp, now, now); // the store's clock, which the clean-up reads
        await rename(temp, path);
      }
      return {
        file,
        type: picture.type,
        width: picture.width,
        height: picture.height,
        density: picture.density,
      };
    });
  }

  /** A picture kept here, by its name; null when there's none of that name. */
  async get(file: string): Promise<StoredImage | null> {
    if (!isImageFile(file)) return null;
    try {
      return { bytes: await readFile(join(this.dir, file)), contentType: imageContentType(file) };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  /**
   * The clean-up, at the gateway's start (main.ts): each picture no drawing shows (`used` holds
   * those that are shown) is noted the first time it's seen so, and removed once it has been
   * for IMAGE_KEEP_MS and its file is that old too, so a picture removed from the chart comes
   * back with Undo for 30 days, and one kept but not yet drawn isn't lost. Nothing goes when
   * `used` is null: the drawings couldn't be read whole. A file this store didn't write is left
   * alone. The pictures removed, by name.
   */
  sweep(used: ReadonlySet<string> | null): Promise<string[]> {
    return this.enqueue(async () => {
      if (!used) return [];
      let names: string[];
      try {
        names = await readdir(this.dir);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
        throw error;
      }
      const now = this.now();
      const before = (await this.unused.read())?.since ?? {};
      const since: Record<string, number> = {};
      const removed: string[] = [];
      for (const name of names) {
        const path = join(this.dir, name);
        const leftover = isLeftover(name);
        if (!leftover && (!isImageFile(name) || used.has(name))) continue;
        let modified: number;
        try {
          modified = (await stat(path)).mtimeMs;
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
          throw error;
        }
        // A write cut short (the gateway stopped mid-way) leaves its temporary file.
        const first = leftover ? modified : (before[name] ?? now);
        const keep = leftover ? LEFTOVER_MS : IMAGE_KEEP_MS;
        if (now - first >= keep && now - modified >= keep) {
          await rm(path, { force: true });
          removed.push(name);
        } else if (!leftover) {
          since[name] = first;
        }
      }
      await this.unused.write({ version: 1, since });
      return removed;
    });
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task);
    this.queue = run.catch(() => {});
    return run;
  }
}
