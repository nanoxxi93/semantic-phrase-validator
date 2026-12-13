import type { Context } from 'hono';

/**
 * Ultralightweight health probe controller for Cloudflare Workers monitoring.
 * Responds immediately with HTTP 200 without touching database or external APIs.
 */
export function healthController(c: Context): Response {
  return c.json(
    {
      success: true,
      data: {
        status: 'healthy',
        timestamp: new Date().toISOString(),
      },
    },
    200
  );
}
