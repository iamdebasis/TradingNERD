import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  type Drawing,
  MAX_IMAGE_BYTES,
  newDrawing,
  newImageDrawing,
  PICTURE_PROBLEMS,
} from '@tradingnerd/core';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SymbolCatalog } from '../src/catalog/SymbolCatalog.ts';
import type { GatewayConfig } from '../src/config.ts';
import { CoinGeckoClient } from '../src/logos/coingecko.ts';
import { LogoService } from '../src/logos/LogoService.ts';
import { MarketService } from '../src/market/MarketService.ts';
import { MarketError } from '../src/market/types.ts';
import { buildServer } from '../src/server.ts';
import { DrawingsStore } from '../src/storage/DrawingsStore.ts';
import { FlagStore } from '../src/storage/FlagStore.ts';
import { IMAGE_KEEP_MS, ImageStore } from '../src/storage/ImageStore.ts';
import { SecretStore } from '../src/storage/secrets.ts';
import { WatchlistsStore } from '../src/storage/WatchlistsStore.ts';

/**
 * The Image's pictures (D5d2; docs/SPEC.md §5.27, §6.24), kept by the gateway in data/images/
 * under their SHA-256, served back, and cleared away 30 days after no drawing shows them.
 */

const config: GatewayConfig = {
  host: '127.0.0.1',
  port: 0,
  allowedOrigins: ['http://127.0.0.1:5173'],
  logLevel: 'silent',
  binance: { restUrl: undefined, streamUrl: undefined },
  binanceFutures: { futuresUrl: undefined, coinmUrl: undefined, archiveUrl: undefined },
  bybit: { restUrl: undefined, streamUrl: undefined },
  okx: { restUrl: undefined, streamUrl: undefined, businessStreamUrl: undefined },
  coinbase: { restUrl: undefined, streamUrl: undefined },
  kraken: { restUrl: undefined, streamUrl: undefined },
  bitstamp: { restUrl: undefined, streamUrl: undefined },
  alpaca: { dataUrl: undefined, tradingUrl: undefined, streamUrl: undefined },
  usListingsUrl: undefined,
  livecoinwatchUrl: undefined,
  olderCoinsInCharts: false,
  dataDir: '',
};

const freshDir = () => join(mkdtempSync(join(tmpdir(), 'tradingnerd-images-')), 'data');

/** A PNG's first bytes as readPicture reads them: its signature, a w × h IHDR, an IDAT, IEND. */
function png(width: number, height: number, data = 4): Buffer {
  const chunk = (type: string, body: Buffer) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(body.length, 0);
    head.write(type, 4, 'latin1');
    return Buffer.concat([head, body, Buffer.alloc(4)]); // the CRC isn't read
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8 bits a sample
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', Buffer.alloc(data, 7)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** A baseline JPEG's first bytes: SOI, then a SOF0 of a w × h picture. */
function jpeg(width: number, height: number): Buffer {
  const sof = Buffer.from([0xff, 0xc0, 0, 17, 8, 0, 0, 0, 0, 3]);
  sof.writeUInt16BE(height, 5);
  sof.writeUInt16BE(width, 7);
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    sof,
    Buffer.alloc(15),
    Buffer.from([0xff, 0xd9]),
  ]);
}

const GIF = Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;', 'latin1');

const nameOf = (bytes: Buffer, kind: string) =>
  `${createHash('sha256').update(bytes).digest('hex')}.${kind}`;

/** The clock the store is given; a test moves it on. */
const T0 = Date.UTC(2026, 11, 20, 9, 0);
const DAY = 86_400_000;

function clock(start = T0) {
  let time = start;
  return {
    now: () => time,
    set: (next: number) => {
      time = next;
    },
  };
}

const imagesOf = (dataDir: string) => join(dataDir, 'images');
const filesIn = (dataDir: string) =>
  existsSync(imagesOf(dataDir)) ? readdirSync(imagesOf(dataDir)).sort() : [];
const unusedOf = (dataDir: string) =>
  JSON.parse(readFileSync(join(imagesOf(dataDir), 'unused.json'), 'utf8')) as {
    version: number;
    since: Record<string, number>;
  };
/** A file's last change, as the clean-up reads it. */
const age = (path: string, time: number) => utimesSync(path, time / 1000, time / 1000);

describe('pictures, kept in data/images/', () => {
  it('keeps a picture under its SHA-256 and kind, owner-only, and serves it back', async () => {
    const dataDir = freshDir();
    const store = new ImageStore(dataDir, undefined, clock().now);
    const bytes = png(30, 20);
    const kept = await store.put(bytes);
    expect(kept).toEqual({
      file: nameOf(bytes, 'png'),
      type: 'png',
      width: 30,
      height: 20,
      density: 1,
    });
    expect(filesIn(dataDir)).toEqual([kept.file]);
    const path = join(imagesOf(dataDir), kept.file);
    expect(statSync(path).mode & 0o777).toBe(0o600);
    expect(statSync(imagesOf(dataDir)).mode & 0o777).toBe(0o700);
    expect(statSync(path).mtimeMs).toBe(T0);
    expect(await store.get(kept.file)).toEqual({ bytes, contentType: 'image/png' });

    const photo = jpeg(640, 480);
    const second = await store.put(photo);
    expect([second.file, second.type, second.width, second.height]).toEqual([
      nameOf(photo, 'jpg'),
      'jpg',
      640,
      480,
    ]);
    expect((await store.get(second.file))?.contentType).toBe('image/jpeg');
  });

  it('keeps a picture added twice once, its time renewed', async () => {
    const dataDir = freshDir();
    const time = clock();
    const store = new ImageStore(dataDir, undefined, time.now);
    const first = await store.put(png(8, 8));
    time.set(T0 + 3 * DAY);
    const again = await store.put(png(8, 8));
    expect(again).toEqual(first);
    expect(filesIn(dataDir)).toEqual([first.file]);
    expect(statSync(join(imagesOf(dataDir), first.file)).mtimeMs).toBe(T0 + 3 * DAY);
  });

  it('turns away what isn’t a JPG, PNG or WEBP of at most 2 MB and 2000 × 2000, saying why', async () => {
    const dataDir = freshDir();
    const store = new ImageStore(dataDir);
    const refused = async (bytes: Buffer) => {
      const error = await store.put(bytes).catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(MarketError);
      return [(error as MarketError).code, (error as MarketError).message];
    };
    expect(await refused(GIF)).toEqual(['bad_request', PICTURE_PROBLEMS.type]);
    expect(await refused(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toEqual([
      'bad_request',
      PICTURE_PROBLEMS.type,
    ]);
    expect(await refused(Buffer.alloc(0))).toEqual(['bad_request', PICTURE_PROBLEMS.type]);
    expect(await refused(png(2001, 10))).toEqual(['bad_request', PICTURE_PROBLEMS.pixels]);
    expect(await refused(png(10, 2001))).toEqual(['bad_request', PICTURE_PROBLEMS.pixels]);
    const big = png(10, 10, MAX_IMAGE_BYTES - png(10, 10, 0).length + 1);
    expect(big.length).toBe(MAX_IMAGE_BYTES + 1);
    expect(await refused(big)).toEqual(['bad_request', PICTURE_PROBLEMS.bytes]);
    expect(filesIn(dataDir)).toEqual([]);
    // At the limits: kept.
    const most = png(2000, 2000, MAX_IMAGE_BYTES - png(10, 10, 0).length);
    expect(most.length).toBe(MAX_IMAGE_BYTES);
    expect((await store.put(most)).width).toBe(2000);
  });

  it('serves nothing for a name it didn’t give or doesn’t hold', async () => {
    const dataDir = freshDir();
    const store = new ImageStore(dataDir);
    const kept = await store.put(png(4, 4));
    writeFileSync(join(imagesOf(dataDir), 'notes.txt'), 'not a picture');
    expect(await store.get('notes.txt')).toBeNull();
    expect(await store.get('../drawings.json')).toBeNull();
    expect(await store.get(kept.file.toUpperCase())).toBeNull();
    expect(await store.get(`${kept.file.slice(0, -4)}.gif`)).toBeNull();
    expect(await store.get(`${'0'.repeat(64)}.png`)).toBeNull();
    expect(await store.get(kept.file)).not.toBeNull();
  });
});

describe('the pictures’ clean-up', () => {
  it('removes a picture no drawing shows once it’s been so for 30 days, and its file is that old', async () => {
    const dataDir = freshDir();
    const time = clock();
    const store = new ImageStore(dataDir, undefined, time.now);
    const shown = await store.put(png(5, 5));
    const unshown = await store.put(png(6, 6));
    const used = new Set([shown.file]);

    expect(await store.sweep(used)).toEqual([]);
    expect(unusedOf(dataDir)).toEqual({ version: 1, since: { [unshown.file]: T0 } });

    time.set(T0 + IMAGE_KEEP_MS - 1);
    expect(await store.sweep(used)).toEqual([]);
    expect(filesIn(dataDir)).toEqual([shown.file, unshown.file, 'unused.json'].sort());

    time.set(T0 + IMAGE_KEEP_MS);
    expect(await store.sweep(used)).toEqual([unshown.file]);
    expect(filesIn(dataDir)).toEqual([shown.file, 'unused.json'].sort());
    expect(unusedOf(dataDir)).toEqual({ version: 1, since: {} });
    expect(await store.get(unshown.file)).toBeNull();
    // Shown for longer than that: kept.
    time.set(T0 + 10 * IMAGE_KEEP_MS);
    expect(await store.sweep(used)).toEqual([]);
  });

  it('counts the 30 days from when it was first seen unshown, not from when it was kept', async () => {
    const dataDir = freshDir();
    const time = clock();
    const store = new ImageStore(dataDir, undefined, time.now);
    const picture = await store.put(png(5, 5));
    // Shown for 40 days, then removed from the chart: 30 more days.
    time.set(T0 + 40 * DAY);
    expect(await store.sweep(new Set([picture.file]))).toEqual([]);
    expect(await store.sweep(new Set())).toEqual([]);
    time.set(T0 + 69 * DAY);
    expect(await store.sweep(new Set())).toEqual([]);
    time.set(T0 + 70 * DAY);
    expect(await store.sweep(new Set())).toEqual([picture.file]);
  });

  it('starts the 30 days again for a picture shown again, or added again', async () => {
    const dataDir = freshDir();
    const time = clock();
    const store = new ImageStore(dataDir, undefined, time.now);
    const a = await store.put(png(5, 5));
    const b = await store.put(png(6, 6));
    expect(await store.sweep(new Set())).toEqual([]);
    // a is shown again (Undo, or a drawing pasted), then not.
    time.set(T0 + 10 * DAY);
    expect(await store.sweep(new Set([a.file]))).toEqual([]);
    expect(unusedOf(dataDir).since).toEqual({ [b.file]: T0 });
    time.set(T0 + 20 * DAY);
    expect(await store.sweep(new Set())).toEqual([]);
    // b is added again: its file's time is renewed.
    time.set(T0 + 25 * DAY);
    await store.put(png(6, 6));
    time.set(T0 + 30 * DAY);
    expect(await store.sweep(new Set())).toEqual([]);
    expect(unusedOf(dataDir).since).toEqual({ [a.file]: T0 + 20 * DAY, [b.file]: T0 });
    // a: 30 days unshown since day 20. b: unshown since day 0, but added again on day 25.
    time.set(T0 + 50 * DAY);
    expect(await store.sweep(new Set())).toEqual([a.file]);
    time.set(T0 + 55 * DAY - 1);
    expect(await store.sweep(new Set())).toEqual([]);
    time.set(T0 + 55 * DAY);
    expect(await store.sweep(new Set())).toEqual([b.file]);
    expect(filesIn(dataDir)).toEqual(['unused.json']);
  });

  it('removes nothing when the drawings couldn’t be read whole', async () => {
    const dataDir = freshDir();
    const time = clock();
    const store = new ImageStore(dataDir, undefined, time.now);
    const picture = await store.put(png(5, 5));
    time.set(T0 + 100 * DAY);
    expect(await store.sweep(null)).toEqual([]);
    expect(filesIn(dataDir)).toEqual([picture.file]);
  });

  it('leaves files it didn’t write alone, and removes a half-written one after an hour', async () => {
    const dataDir = freshDir();
    const time = clock(T0 + 100 * DAY);
    const store = new ImageStore(dataDir, undefined, time.now);
    const picture = await store.put(png(5, 5));
    const dir = imagesOf(dataDir);
    const foreign = [
      'notes.txt',
      'unused.json.invalid-2026-12-01T00-00-00-000Z',
      // A picture's name in capitals, which the store never writes. Another picture's: a disk that
      // ignores case, as a Mac's does by default, takes this one's in capitals for its own file
      // (SPEC §11, item 428).
      `${'AB'.repeat(32)}.png`,
      `${picture.file.slice(0, -4)}.gif`,
      `${picture.file}.bak`,
    ];
    for (const name of foreign) {
      writeFileSync(join(dir, name), 'x');
      age(join(dir, name), T0);
    }
    const halfOld = `${picture.file.slice(0, -4)}.jpg.4242.0.tmp`;
    const halfNew = `${picture.file.slice(0, -4)}.webp.4242.1.tmp`;
    writeFileSync(join(dir, halfOld), 'half');
    age(join(dir, halfOld), time.now() - 3_600_000);
    writeFileSync(join(dir, halfNew), 'half');
    age(join(dir, halfNew), time.now() - 3_599_000);

    expect(await store.sweep(new Set([picture.file]))).toEqual([halfOld]);
    expect(filesIn(dataDir)).toEqual([picture.file, 'unused.json', halfNew, ...foreign].sort());
    expect(unusedOf(dataDir).since).toEqual({});
  });

  it('moves an unreadable list aside, says so, and starts it again', async () => {
    const dataDir = freshDir();
    const warnings: string[] = [];
    const time = clock();
    const store = new ImageStore(dataDir, (message) => warnings.push(message), time.now);
    const picture = await store.put(png(5, 5));
    writeFileSync(join(imagesOf(dataDir), 'unused.json'), '{ not json');
    expect(await store.sweep(new Set())).toEqual([]);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(
      /clean-up list was unreadable; kept it as .*unused\.json\.invalid-/,
    );
    expect(unusedOf(dataDir)).toEqual({ version: 1, since: { [picture.file]: T0 } });
    expect(filesIn(dataDir).filter((name) => name.startsWith('unused.json.invalid-'))).toHaveLength(
      1,
    );
  });

  it('keeps entries for files that are still there, and none for files that went', async () => {
    const dataDir = freshDir();
    const time = clock();
    const store = new ImageStore(dataDir, undefined, time.now);
    const a = await store.put(png(5, 5));
    writeFileSync(
      join(imagesOf(dataDir), 'unused.json'),
      JSON.stringify({
        version: 1,
        since: { [a.file]: T0 - 5 * DAY, [`${'1'.repeat(64)}.png`]: T0 - 99 * DAY, junk: 3 },
      }),
    );
    expect(await store.sweep(new Set())).toEqual([]);
    expect(unusedOf(dataDir).since).toEqual({ [a.file]: T0 - 5 * DAY });
  });

  it('does nothing before any picture is kept', async () => {
    const dataDir = freshDir();
    const store = new ImageStore(dataDir);
    expect(await store.sweep(new Set())).toEqual([]);
    expect(existsSync(imagesOf(dataDir))).toBe(false);
  });
});

describe('the pictures the drawings show', () => {
  const picture = (seed: string) => ({
    file: `${createHash('sha256').update(seed).digest('hex')}.png`,
    fileWidth: 40,
    fileHeight: 30,
    width: 40,
    height: 30,
  });
  const image = (id: string, seed: string): Drawing =>
    newImageDrawing(id, { time: 1_700_000_000, price: 2 }, picture(seed));
  const line = (id: string): Drawing =>
    newDrawing(id, 'trend-line', [
      { time: 1_700_000_000, price: 1 },
      { time: 1_700_086_400, price: 2 },
    ]);

  it('lists every symbol’s pictures, and none before any drawing', async () => {
    const dataDir = freshDir();
    const store = new DrawingsStore(dataDir);
    expect(await store.imageFiles()).toEqual(new Set());
    await store.put({ symbol: 'A:B', drawings: [image('a', 'one'), line('b')] });
    await store.put({ symbol: 'C:D', drawings: [image('c', 'two'), image('d', 'one')] });
    expect(await store.imageFiles()).toEqual(new Set([picture('one').file, picture('two').file]));
    // A fresh gateway reads them from the file.
    expect(await new DrawingsStore(dataDir).imageFiles()).toEqual(
      new Set([picture('one').file, picture('two').file]),
    );
  });

  it('can’t say when the drawings file was found unreadable, then or later', async () => {
    const dataDir = freshDir();
    mkdirSync(dataDir, { recursive: true });
    writeFileSync(join(dataDir, 'drawings.json'), '{ broken');
    const warnings: string[] = [];
    const store = new DrawingsStore(dataDir, (message) => warnings.push(message));
    expect(await store.imageFiles()).toBeNull();
    expect(warnings).toHaveLength(1);
    // Later saves start fresh, but the file moved aside may be put back by hand.
    await store.put({ symbol: 'A:B', drawings: [image('a', 'one')] });
    expect(await store.imageFiles()).toBeNull();
    expect(await new DrawingsStore(dataDir).imageFiles()).toBeNull();
  });

  it('can’t say when the file can’t be read', async () => {
    const dataDir = freshDir();
    mkdirSync(join(dataDir, 'drawings.json'), { recursive: true }); // a folder, not a file
    expect(await new DrawingsStore(dataDir).imageFiles()).toBeNull();
  });
});

describe('the picture routes', () => {
  let app: FastifyInstance;
  let dataDir: string;
  beforeAll(async () => {
    dataDir = freshDir();
    const fetch = (async () => new Response('{}', { status: 404 })) as typeof globalThis.fetch;
    const catalog = new SymbolCatalog({ sources: [], live: new Set(), dataDir });
    app = await buildServer(
      { ...config, dataDir },
      {
        market: new MarketService([]),
        catalog,
        watchlist: new WatchlistsStore(dataDir),
        flags: new FlagStore(dataDir),
        logos: new LogoService({
          client: new CoinGeckoClient({ fetch }),
          secrets: new SecretStore(dataDir, {}),
          dataDir,
          fetch,
        }),
        images: new ImageStore(dataDir),
      },
    );
    app.addHook('onClose', async () => catalog.close());
  });
  afterAll(async () => {
    await app.close();
  });

  const post = (payload: Buffer | string, headers: Record<string, string> = {}) =>
    app.inject({
      method: 'POST',
      url: '/api/images',
      headers: {
        host: '127.0.0.1:5180',
        origin: 'http://127.0.0.1:5173',
        'content-type': 'application/octet-stream',
        ...headers,
      },
      payload,
    });
  const get = (file: string) =>
    app.inject({ method: 'GET', url: `/api/images/${file}`, headers: { host: '127.0.0.1:5180' } });

  it('keeps the bytes it’s sent and serves them back as their kind, kept by the browser for good', async () => {
    const bytes = png(120, 80);
    const kept = await post(bytes);
    expect([kept.statusCode, kept.json()]).toEqual([
      200,
      { file: nameOf(bytes, 'png'), type: 'png', width: 120, height: 80, density: 1 },
    ]);
    const served = await get(nameOf(bytes, 'png'));
    expect(served.statusCode).toBe(200);
    expect(served.headers['content-type']).toBe('image/png');
    expect(served.headers['cache-control']).toBe('private, max-age=31536000, immutable');
    expect(served.headers['x-content-type-options']).toBe('nosniff');
    expect(served.rawPayload.equals(bytes)).toBe(true);
  });

  it('reads the kind from the bytes, whatever the request calls them', async () => {
    const photo = jpeg(300, 200);
    for (const type of ['image/png', 'image/jpeg', 'text/plain', 'application/x-anything']) {
      const kept = await post(photo, { 'content-type': type });
      expect([type, kept.statusCode, kept.json().file]).toEqual([type, 200, nameOf(photo, 'jpg')]);
    }
    const untyped = await app.inject({
      method: 'POST',
      url: '/api/images',
      headers: { host: '127.0.0.1:5180', origin: 'http://127.0.0.1:5173' },
      payload: photo,
    });
    expect([untyped.statusCode, untyped.json().file]).toEqual([200, nameOf(photo, 'jpg')]);
    expect((await get(nameOf(photo, 'jpg'))).headers['content-type']).toBe('image/jpeg');
  });

  it('turns away what isn’t a picture, or is too large, saying why', async () => {
    const gif = await post(GIF);
    expect([gif.statusCode, gif.json()]).toEqual([
      400,
      { error: 'bad_request', message: PICTURE_PROBLEMS.type },
    ]);
    const json = await post(JSON.stringify({ file: 'x' }), { 'content-type': 'application/json' });
    expect([json.statusCode, json.json()]).toEqual([
      400,
      { error: 'bad_request', message: PICTURE_PROBLEMS.type },
    ]);
    const wide = await post(png(2500, 10));
    expect([wide.statusCode, wide.json()]).toEqual([
      400,
      { error: 'bad_request', message: PICTURE_PROBLEMS.pixels },
    ]);
    const big = await post(png(10, 10, MAX_IMAGE_BYTES));
    expect([big.statusCode, big.json()]).toEqual([
      413,
      { error: 'bad_request', message: PICTURE_PROBLEMS.bytes },
    ]);
    const empty = await post(Buffer.alloc(0));
    expect(empty.statusCode).toBe(400);
  });

  it('serves 404 for a picture it doesn’t hold, or a name it didn’t give', async () => {
    // Files that are there, in the test's own folder: none may be served by these routes.
    await post(png(3, 3)); // makes data/images/
    writeFileSync(join(dataDir, 'secrets.json'), '{"dummy":true}');
    writeFileSync(join(imagesOf(dataDir), 'notes.txt'), 'not a picture');
    for (const file of [
      `${'0'.repeat(64)}.png`,
      'notes.txt',
      'unused.json',
      '..%2Fsecrets.json',
      '%2E%2E%2Fsecrets.json',
      '..%5Csecrets.json',
    ]) {
      const missing = await get(file);
      expect([file, missing.statusCode, missing.json().error]).toEqual([file, 404, 'not_found']);
    }
  });

  it('is behind the gateway’s guard, and leaves the other routes reading JSON', async () => {
    const elsewhere = await post(png(5, 5), { origin: 'https://example.com' });
    expect([elsewhere.statusCode, elsewhere.json()]).toEqual([403, { error: 'forbidden_origin' }]);
    // Bytes sent to another route aren't taken as bytes there.
    const flags = await app.inject({
      method: 'PUT',
      url: '/api/flags',
      headers: {
        host: '127.0.0.1:5180',
        origin: 'http://127.0.0.1:5173',
        'content-type': 'application/octet-stream',
      },
      payload: png(5, 5),
    });
    expect(flags.statusCode).toBe(415);
  });
});
