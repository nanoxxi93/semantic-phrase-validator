import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import type { EnvConfig } from './config/env.js';
import { PhraseRepository } from './repositories/phraseRepository.js';
import type { PhraseRepositoryInterface } from './repositories/phraseRepository.interface.js';
import { createDb } from './db/index.js';
import { HuggingFaceEmbeddingProvider } from './providers/huggingFaceEmbeddingProvider.js';
import {
  CloudflareEmbeddingProvider,
  type WorkersAiBinding,
} from './providers/cloudflareEmbeddingProvider.js';
import type { EmbeddingProvider } from './providers/embeddingProvider.interface.js';
import { InMemoryEmbeddingCache } from './cache/inMemoryEmbeddingCache.js';
import type { EmbeddingCache } from './cache/embeddingCache.interface.js';
import { PhraseService } from './services/phraseService.js';
import { PhraseController } from './controllers/phraseController.js';
import { createPhraseSchemas } from './controllers/phrase.schemas.js';
import { ModelController } from './controllers/modelController.js';
import { healthController } from './controllers/healthController.js';
import { createPhraseRoutes } from './routes/phraseRoutes.js';
import {
  createInferenceLimiter,
  createReadLimiter,
  type RateLimitBinding,
} from './middlewares/rateLimiter.js';
import { errorHandler } from './middlewares/errorHandler.js';

export interface AppOptions {
  env?: EnvConfig;
  aiBinding?: WorkersAiBinding;
  inferenceRateLimitBinding?: RateLimitBinding;
  readRateLimitBinding?: RateLimitBinding;
  embeddingProvider?: EmbeddingProvider;
  providers?: Map<string, EmbeddingProvider>;
  embeddingCache?: EmbeddingCache;
  phraseRepository?: PhraseRepositoryInterface;
  similarityThreshold?: number;
  disableRateLimit?: boolean;
  corsOrigins?: string;
}

const DEFAULT_CF_MODEL = '@cf/baai/bge-m3';
const DEFAULT_HF_MODEL = 'sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2';

/**
 * Application factory creating a Web-Standard Hono instance with central Composition Root.
 * Compatible with Cloudflare Workers `fetch` and deterministic unit/integration testing via `app.request()`.
 */
export function createApp(options: AppOptions = {}): Hono {
  const app = new Hono();
  const config = options.env;

  // 1. Defensive HTTP security headers (equivalent to Helmet defaults)
  app.use(
    '*',
    secureHeaders({
      xContentTypeOptions: 'nosniff',
      xFrameOptions: 'SAMEORIGIN',
    })
  );

  // 2. CORS configuration: allows configured origins + same-origin requests
  const rawCorsOrigins =
    options.corsOrigins ??
    config?.CORS_ORIGINS ??
    'https://semantic-phrase-validator.harima.top,http://localhost:5173,http://localhost:8787';

  const allowedOrigins = rawCorsOrigins
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.use(
    '/api/*',
    cors({
      origin: (origin, c) => {
        if (!origin) {
          return undefined;
        }
        try {
          if (new URL(c.req.url).origin === origin) {
            return origin;
          }
        } catch {
          // Ignore invalid request URL
        }
        return allowedOrigins.includes(origin) ? origin : null;
      },
      allowMethods: ['GET', 'POST', 'OPTIONS'],
      allowHeaders: ['Content-Type'],
    })
  );

  // 3. Ultralightweight health check endpoint (exempt from rate limiting and DB)
  app.get('/api/health', healthController);

  // 4. Rate limiter middleware instances (Cloudflare Rate Limiting binding or isolate fallback)
  const windowMs = config?.RATE_LIMIT_WINDOW_MS ?? 60000;
  const inferenceLimiter = createInferenceLimiter({
    disabled: options.disableRateLimit,
    windowMs,
    max: config?.RATE_LIMIT_INFERENCE_MAX ?? 30,
    binding: options.inferenceRateLimitBinding,
  });
  const readLimiter = createReadLimiter({
    disabled: options.disableRateLimit,
    windowMs,
    max: config?.RATE_LIMIT_READ_MAX ?? 100,
    binding: options.readRateLimitBinding,
  });

  // 5. Domain service and repository wiring with dependency injection
  let repository: PhraseRepositoryInterface;
  if (options.phraseRepository) {
    repository = options.phraseRepository;
  } else if (config?.DATABASE_URL) {
    repository = new PhraseRepository(createDb(config.DATABASE_URL));
  } else {
    throw new Error('Either phraseRepository or env.DATABASE_URL must be provided to createApp()');
  }

  const providers = options.providers ?? new Map<string, EmbeddingProvider>();
  const cfModel = config?.CLOUDFLARE_MODEL ?? DEFAULT_CF_MODEL;
  const hfModel = config?.HF_MODEL ?? DEFAULT_HF_MODEL;

  // Prefer native Workers AI binding when available; fall back to REST credentials when configured
  if (!providers.has(cfModel)) {
    if (options.aiBinding) {
      providers.set(
        cfModel,
        CloudflareEmbeddingProvider.fromBinding(options.aiBinding, {
          model: cfModel,
          gatewayId: config?.CLOUDFLARE_GATEWAY_ID,
        })
      );
    } else if (config?.CLOUDFLARE_ACCOUNT_ID && config?.CLOUDFLARE_API_TOKEN) {
      providers.set(
        cfModel,
        new CloudflareEmbeddingProvider(config.CLOUDFLARE_ACCOUNT_ID, config.CLOUDFLARE_API_TOKEN, {
          model: cfModel,
          gatewayId: config.CLOUDFLARE_GATEWAY_ID,
        })
      );
    }
  }

  // Register Hugging Face provider when HF_TOKEN is configured
  if (config?.HF_TOKEN && !providers.has(hfModel)) {
    providers.set(hfModel, new HuggingFaceEmbeddingProvider(config.HF_TOKEN, hfModel));
  }

  // Register explicit provider override from options (used in tests)
  if (options.embeddingProvider) {
    providers.set(options.embeddingProvider.modelIdentifier, options.embeddingProvider);
  }

  // Determine default active provider
  let defaultProvider: EmbeddingProvider;
  if (options.embeddingProvider) {
    defaultProvider = options.embeddingProvider;
  } else if (config?.EMBEDDING_PROVIDER === 'cloudflare' && providers.has(cfModel)) {
    defaultProvider = providers.get(cfModel)!;
  } else if (providers.has(hfModel)) {
    defaultProvider = providers.get(hfModel)!;
  } else if (providers.size > 0) {
    defaultProvider = providers.values().next().value!;
  } else {
    throw new Error('No embedding provider configured. Provide env credentials, aiBinding, or embeddingProvider.');
  }

  const cache =
    options.embeddingCache ??
    new InMemoryEmbeddingCache({
      maxCapacity: 1000,
      defaultTtlSeconds: config?.EMBEDDING_CACHE_TTL_SECONDS ?? 3600,
    });
  const threshold = options.similarityThreshold ?? config?.SIMILARITY_THRESHOLD ?? 0.80;

  const phraseService = new PhraseService({
    embeddingProvider: defaultProvider,
    providers,
    phraseRepository: repository,
    embeddingCache: cache,
    threshold,
  });

  const schemas = createPhraseSchemas([
    cfModel,
    hfModel,
    defaultProvider.modelIdentifier,
    ...providers.keys(),
  ]);
  const phraseController = new PhraseController(phraseService, schemas);

  // 6. Active model information endpoint
  const activeProvider: 'cloudflare' | 'huggingface' =
    defaultProvider instanceof CloudflareEmbeddingProvider ||
    defaultProvider.modelIdentifier.startsWith('@cf/')
      ? 'cloudflare'
      : 'huggingface';
  const dimension =
    defaultProvider.dimension ??
    (defaultProvider.modelIdentifier.includes('bge-m3') ||
    defaultProvider.modelIdentifier.includes('bge-large')
      ? 1024
      : 384);
  const modelController = new ModelController({
    provider: activeProvider,
    modelIdentifier: defaultProvider.modelIdentifier,
    dimension,
    threshold,
    availableModels: Array.from(providers.keys()),
  });
  app.get('/api/model', readLimiter, modelController.getModelInfo);

  // 7. Mount phrase API routes
  const phraseRoutes = createPhraseRoutes({
    phraseController,
    inferenceLimiter,
    readLimiter,
  });
  app.route('/api/phrases', phraseRoutes);

  // 8. Centralized error handler
  app.onError(errorHandler);

  return app;
}
