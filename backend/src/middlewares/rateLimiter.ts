import type { Context, MiddlewareHandler } from 'hono';

export interface RateLimitBinding {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface CustomRateLimiterOptions {
  scope?: string;
  windowMs?: number;
  max?: number;
  disabled?: boolean;
  binding?: RateLimitBinding;
}

interface CounterEntry {
  count: number;
  resetAt: number;
}

function getClientKey(c: Context, scope: string): string {
  const cfIp = c.req.header('cf-connecting-ip');
  const forwarded = c.req.header('x-forwarded-for')?.split(',')[0]?.trim();
  const clientIp = cfIp || forwarded || 'local-client';
  return `${scope}:${clientIp}`;
}

function rateLimitExceededResponse(c: Context, retryAfterSeconds: number): Response {
  c.header('Retry-After', String(retryAfterSeconds));
  return c.json(
    {
      success: false,
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many requests. Please try again later.',
        details: null,
      },
    },
    429
  );
}

/**
 * Creates a Workers-compatible rate limiter middleware.
 * Uses Cloudflare Rate Limiting binding when available and falls back to an isolate-local window counter.
 */
export function createRateLimiter(options?: CustomRateLimiterOptions): MiddlewareHandler {
  if (options?.disabled) {
    return async (_c, next) => {
      await next();
    };
  }

  const scope = options?.scope ?? 'default';
  const windowMs = options?.windowMs ?? 60000;
  const max = options?.max ?? 100;
  const retryAfterSeconds = Math.max(1, Math.ceil(windowMs / 1000));
  const binding = options?.binding;
  const counters = new Map<string, CounterEntry>();

  return async (c, next) => {
    const key = getClientKey(c, scope);

    if (binding) {
      const { success } = await binding.limit({ key });
      if (!success) {
        return rateLimitExceededResponse(c, retryAfterSeconds);
      }
      await next();
      return;
    }

    const now = Date.now();
    const existing = counters.get(key);

    if (!existing || now >= existing.resetAt) {
      if (counters.size > 1000) {
        counters.clear();
      }
      counters.set(key, { count: 1, resetAt: now + windowMs });
      c.header('RateLimit-Limit', String(max));
      c.header('RateLimit-Remaining', String(Math.max(0, max - 1)));
      await next();
      return;
    }

    existing.count += 1;
    const remaining = Math.max(0, max - existing.count);
    const secondsToReset = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    c.header('RateLimit-Limit', String(max));
    c.header('RateLimit-Remaining', String(remaining));
    c.header('RateLimit-Reset', String(secondsToReset));

    if (existing.count > max) {
      return rateLimitExceededResponse(c, secondsToReset);
    }

    await next();
  };
}

export function createInferenceLimiter(options?: CustomRateLimiterOptions): MiddlewareHandler {
  return createRateLimiter({
    scope: 'inference',
    windowMs: 60000,
    max: 30,
    ...options,
  });
}

export function createReadLimiter(options?: CustomRateLimiterOptions): MiddlewareHandler {
  return createRateLimiter({
    scope: 'read',
    windowMs: 60000,
    max: 100,
    ...options,
  });
}
