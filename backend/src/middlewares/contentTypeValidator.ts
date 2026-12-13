import type { MiddlewareHandler } from 'hono';

/**
 * Middleware that strictly verifies Content-Type header on POST requests.
 * Rejects non-JSON media types with HTTP 415 Unsupported Media Type.
 */
export const contentTypeValidator: MiddlewareHandler = async (c, next) => {
  if (c.req.method === 'POST') {
    const contentType = c.req.header('content-type');

    if (!contentType || !contentType.toLowerCase().includes('application/json')) {
      return c.json(
        {
          success: false,
          error: {
            code: 'UNSUPPORTED_MEDIA_TYPE',
            message: 'Content-Type must be application/json',
            details: null,
          },
        },
        415
      );
    }
  }

  await next();
};
