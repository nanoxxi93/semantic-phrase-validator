import { createApp } from './app.js';
import { InMemoryEmbeddingCache } from './cache/inMemoryEmbeddingCache.js';
import { validateEnv } from './config/env.js';

let isolateCache: InMemoryEmbeddingCache | undefined;
let isolateCacheTtlSeconds: number | undefined;

function getIsolateCache(ttlSeconds: number): InMemoryEmbeddingCache {
  if (!isolateCache || isolateCacheTtlSeconds !== ttlSeconds) {
    isolateCache = new InMemoryEmbeddingCache({
      maxCapacity: 1000,
      defaultTtlSeconds: ttlSeconds,
    });
    isolateCacheTtlSeconds = ttlSeconds;
  }
  return isolateCache;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    // Non-API requests fall back to Workers Static Assets when ASSETS binding is present
    if (!url.pathname.startsWith('/api/') && url.pathname !== '/api') {
      if (env.ASSETS) {
        return env.ASSETS.fetch(request);
      }
      return new Response('Not Found', { status: 404 });
    }

    try {
      const config = validateEnv(env, { hasAiBinding: Boolean(env.AI) });

      const app = createApp({
        env: config,
        aiBinding: env.AI,
        inferenceRateLimitBinding: env.INFERENCE_RATE_LIMITER,
        readRateLimitBinding: env.READ_RATE_LIMITER,
        embeddingCache: getIsolateCache(config.EMBEDDING_CACHE_TTL_SECONDS),
      });

      return await app.fetch(request, env, ctx);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Worker configuration error';
      console.error(
        JSON.stringify({
          level: 'error',
          code: 'WORKER_BOOT_ERROR',
          path: url.pathname,
          error: message,
        })
      );

      return Response.json(
        {
          success: false,
          error: {
            code: 'INTERNAL_SERVER_ERROR',
            message: 'Service configuration error',
            details: null,
          },
        },
        { status: 500 }
      );
    }
  },
} satisfies ExportedHandler<Env>;
