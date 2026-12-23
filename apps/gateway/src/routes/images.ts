import {
  API_PREFIX,
  type ApiErrorBody,
  MAX_IMAGE_BYTES,
  PICTURE_PROBLEMS,
} from '@tradingnerd/core';
import type { FastifyInstance } from 'fastify';
import { MarketError } from '../market/types.ts';
import type { ImageStore } from '../storage/ImageStore.ts';

/**
 * The Image's pictures (D5d2; docs/SPEC.md §5.27, §6.24): POST /api/images keeps one, its bytes
 * as the body (the app sends `application/octet-stream`; any type is taken, its kind read from
 * the bytes), and answers with its name, kind and size; GET /api/images/:file sends one back.
 * In a scope of their own, so taking any body as bytes reaches no other route.
 */
export async function registerImageRoutes(app: FastifyInstance, store: ImageStore): Promise<void> {
  await app.register(async (scope) => {
    // Every body is bytes here, JSON and text too (Fastify's own parsers for those are taken out).
    scope.removeAllContentTypeParsers();
    scope.addContentTypeParser(
      '*',
      { parseAs: 'buffer', bodyLimit: MAX_IMAGE_BYTES },
      (_request, body, done) => done(null, body),
    );

    // Too large is said in the same words as the picture's other problems (PICTURE_PROBLEMS).
    scope.setErrorHandler((error, _request, reply) => {
      if ((error as { code?: unknown }).code === 'FST_ERR_CTP_BODY_TOO_LARGE') {
        const body: ApiErrorBody = { error: 'bad_request', message: PICTURE_PROBLEMS.bytes };
        return reply.code(413).send(body);
      }
      throw error;
    });

    scope.post(`${API_PREFIX}/images`, { bodyLimit: MAX_IMAGE_BYTES }, (request) => {
      if (!Buffer.isBuffer(request.body)) {
        throw new MarketError('bad_request', PICTURE_PROBLEMS.type);
      }
      return store.put(request.body);
    });

    // A picture's name is its SHA-256, so what it shows never changes: kept by the browser for
    // good. `nosniff`: shown only as the picture its kind names.
    scope.get(`${API_PREFIX}/images/:file`, async (request, reply) => {
      const { file } = request.params as { file: string };
      const image = await store.get(file);
      if (!image) throw new MarketError('not_found', 'No such image');
      return reply
        .header('content-type', image.contentType)
        .header('cache-control', 'private, max-age=31536000, immutable')
        .header('x-content-type-options', 'nosniff')
        .send(image.bytes);
    });
  });
}
