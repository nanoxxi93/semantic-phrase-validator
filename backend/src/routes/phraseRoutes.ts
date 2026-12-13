import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { MiddlewareHandler } from 'hono';
import type { PhraseController } from '../controllers/phraseController.js';
import { contentTypeValidator } from '../middlewares/contentTypeValidator.js';

export interface PhraseRoutesOptions {
  phraseController: PhraseController;
  inferenceLimiter: MiddlewareHandler;
  readLimiter: MiddlewareHandler;
}

const MAX_BODY_SIZE_BYTES = 10 * 1024;

const jsonBodyLimit = bodyLimit({
  maxSize: MAX_BODY_SIZE_BYTES,
  onError: (c) =>
    c.json(
      {
        success: false,
        error: {
          code: 'PAYLOAD_TOO_LARGE',
          message: 'Request payload exceeds maximum allowed size of 10kb',
          details: null,
        },
      },
      413
    ),
});

/**
 * Creates and configures the Hono sub-router for phrase validation and catalog operations.
 * Binds content type validation, 10kb payload safeguard, and rate limiting middlewares.
 * Strictly decoupled from infrastructure, database, and service instantiation.
 */
export function createPhraseRoutes(options: PhraseRoutesOptions): Hono {
  const router = new Hono();
  const { phraseController, inferenceLimiter, readLimiter } = options;

  // POST /api/phrases/validate - Pre-validation endpoint
  router.post(
    '/validate',
    contentTypeValidator,
    jsonBodyLimit,
    inferenceLimiter,
    phraseController.validate
  );

  // POST /api/phrases - Phrase creation endpoint
  router.post(
    '/',
    contentTypeValidator,
    jsonBodyLimit,
    inferenceLimiter,
    phraseController.create
  );

  // GET /api/phrases - Paginated catalog query endpoint
  router.get('/', readLimiter, phraseController.list);

  return router;
}
