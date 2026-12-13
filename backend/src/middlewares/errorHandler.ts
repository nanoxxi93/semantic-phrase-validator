import type { ErrorHandler } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { ZodError } from 'zod';
import { DuplicatePhraseError } from '../errors/DuplicatePhraseError.js';
import { ExternalAIProviderError } from '../errors/ExternalAIProviderError.js';
import { EmptyTextError } from '../errors/EmptyTextError.js';

export class MalformedJsonError extends Error {
  constructor(message = 'Malformed JSON payload') {
    super(message);
    this.name = 'MalformedJsonError';
  }
}

/**
 * Global Hono error handler conforming to constitutional standard JSON format.
 * Maps domain and transport errors to canonical JSON HTTP responses while obfuscating internal traces.
 */
export const errorHandler: ErrorHandler = (err, c) => {
  // 1. Zod input validation failure
  if (err instanceof ZodError) {
    return c.json(
      {
        success: false,
        error: {
          code: 'BAD_REQUEST',
          message: 'Validation error',
          details: err.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        },
      },
      400
    );
  }

  // 2. Malformed JSON request payload
  if (err instanceof MalformedJsonError || err instanceof SyntaxError) {
    return c.json(
      {
        success: false,
        error: {
          code: 'BAD_REQUEST',
          message: 'Malformed JSON payload',
          details: null,
        },
      },
      400
    );
  }

  // 3. Empty or whitespace-only text domain error
  if (err instanceof EmptyTextError) {
    return c.json(
      {
        success: false,
        error: {
          code: 'BAD_REQUEST',
          message: err.message,
          details: null,
        },
      },
      400
    );
  }

  // 4. Unconfirmed semantic duplicate phrase
  if (err instanceof DuplicatePhraseError) {
    return c.json(
      {
        success: false,
        error: {
          code: 'DUPLICATE_PHRASE_DETECTED',
          message: 'Potential semantic duplicate detected',
          details: {
            similarityScore: err.similarityScore,
            threshold: err.threshold,
            similarPhrase: err.similarPhrase,
          },
        },
      },
      409
    );
  }

  // 5. External AI provider failure (timeout, network, or service unavailable)
  if (err instanceof ExternalAIProviderError) {
    return c.json(
      {
        success: false,
        error: {
          code: 'AI_SERVICE_UNAVAILABLE',
          message: 'The AI embedding service is temporarily unavailable. Please try again later.',
          details: null,
        },
      },
      503
    );
  }

  // 6. Payload too large (Hono HTTPException or bodyLimit)
  if (err instanceof HTTPException && err.status === 413) {
    return c.json(
      {
        success: false,
        error: {
          code: 'PAYLOAD_TOO_LARGE',
          message: 'Request payload exceeds maximum allowed size of 10kb',
          details: null,
        },
      },
      413
    );
  }

  // 7. Database connection or query errors
  const isDatabaseError =
    err.name === 'PostgresError' ||
    err.name === 'DrizzleError' ||
    err.name === 'NeonDbError' ||
    (typeof err.message === 'string' &&
      (err.message.includes('postgres') ||
        err.message.includes('neon') ||
        err.message.includes('ECONNREFUSED') ||
        err.message.includes('relation')));

  if (isDatabaseError) {
    console.error(
      JSON.stringify({
        level: 'error',
        code: 'DATABASE_ERROR',
        path: c.req.path,
        error: err.message,
      })
    );
    return c.json(
      {
        success: false,
        error: {
          code: 'DATABASE_ERROR',
          message: 'Database operation failed',
          details: null,
        },
      },
      500
    );
  }

  // 8. Generic internal server error fallback
  console.error(
    JSON.stringify({
      level: 'error',
      code: 'INTERNAL_SERVER_ERROR',
      path: c.req.path,
      error: err.message,
    })
  );
  return c.json(
    {
      success: false,
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected internal error occurred',
        details: null,
      },
    },
    500
  );
};
