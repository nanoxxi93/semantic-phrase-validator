import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import worker from '../../src/worker.js';
import { MockEmbeddingProvider } from '../../src/providers/mockEmbeddingProvider.js';
import { InMemoryEmbeddingCache } from '../../src/cache/inMemoryEmbeddingCache.js';
import { ExternalAIProviderError } from '../../src/errors/ExternalAIProviderError.js';
import type {
  PhraseRepositoryInterface,
  CreatePhraseData,
  FindAllOptions,
  PhraseListItem,
  PhraseWithEmbedding,
  ValidationStatus,
} from '../../src/repositories/phraseRepository.interface.js';

interface StoredRecord extends PhraseListItem {
  embedding: number[];
}

class InMemoryPhraseRepository implements PhraseRepositoryInterface {
  private items: StoredRecord[] = [];
  private seq = 1;

  async create(data: CreatePhraseData): Promise<PhraseListItem> {
    const similar = data.similarToId
      ? this.items.find((item) => item.id === data.similarToId) ?? null
      : null;

    const record: StoredRecord = {
      id: `id-${this.seq++}`,
      text: data.text,
      embedding: data.embedding,
      embeddingModel: data.embeddingModel,
      validationStatus: data.validationStatus,
      similarityScore: data.similarityScore,
      similarToId: data.similarToId,
      similarPhrase: similar ? { id: similar.id, text: similar.text } : null,
      createdAt: new Date(),
    };

    this.items.unshift(record);

    const { embedding: _ignored, ...listItem } = record;
    return listItem;
  }

  async findAll(options: FindAllOptions): Promise<PhraseListItem[]> {
    const filtered = this.items.filter((item) => {
      if (options.status && item.validationStatus !== options.status) return false;
      if (options.embeddingModel && item.embeddingModel !== options.embeddingModel) return false;
      return true;
    });
    const offset = (options.page - 1) * options.limit;
    return filtered.slice(offset, offset + options.limit).map(({ embedding: _ignored, ...rest }) => rest);
  }

  async countAll(status?: ValidationStatus, embeddingModel?: string): Promise<number> {
    return this.items.filter((item) => {
      if (status && item.validationStatus !== status) return false;
      if (embeddingModel && item.embeddingModel !== embeddingModel) return false;
      return true;
    }).length;
  }

  async getAllEmbeddings(embeddingModel?: string): Promise<PhraseWithEmbedding[]> {
    return this.items
      .filter((item) => !embeddingModel || item.embeddingModel === embeddingModel)
      .map((item) => ({
        id: item.id,
        text: item.text,
        embedding: item.embedding,
        embeddingModel: item.embeddingModel,
      }));
  }

  async findByExactText(
    normalizedText: string,
    embeddingModel?: string
  ): Promise<PhraseWithEmbedding | null> {
    const clean = normalizedText.trim().replace(/\s+/g, ' ').toLowerCase();
    const found = this.items.find(
      (item) =>
        item.text.toLowerCase() === clean &&
        (!embeddingModel || item.embeddingModel === embeddingModel)
    );
    if (!found) return null;
    return {
      id: found.id,
      text: found.text,
      embedding: found.embedding,
      embeddingModel: found.embeddingModel,
    };
  }
}

function jsonRequest(path: string, body: unknown, headers: Record<string, string> = {}) {
  return new Request(`https://semantic-phrase-validator.harima.top${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('Hono HTTP App & Worker Entrypoint (Unit Tests)', () => {
  let repository: InMemoryPhraseRepository;
  let mockProvider: MockEmbeddingProvider;
  let cache: InMemoryEmbeddingCache;

  beforeEach(() => {
    repository = new InMemoryPhraseRepository();
    mockProvider = new MockEmbeddingProvider({
      dimension: 1024,
      modelIdentifier: '@cf/baai/bge-m3',
    });
    cache = new InMemoryEmbeddingCache();
  });

  it('GET /api/health returns 200 with security headers', async () => {
    const app = createApp({
      phraseRepository: repository,
      embeddingProvider: mockProvider,
      embeddingCache: cache,
      disableRateLimit: true,
    });

    const res = await app.request('/api/health');
    const body = (await res.json()) as { success: boolean; data: { status: string; timestamp: string } };

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.status).toBe('healthy');
    expect(typeof body.data.timestamp).toBe('string');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-frame-options')).toBe('SAMEORIGIN');
  });

  it('GET /api/model returns active model metadata', async () => {
    const app = createApp({
      phraseRepository: repository,
      embeddingProvider: mockProvider,
      embeddingCache: cache,
      similarityThreshold: 0.8,
      disableRateLimit: true,
    });

    const res = await app.request('/api/model');
    const body = (await res.json()) as {
      success: boolean;
      data: {
        provider: string;
        modelIdentifier: string;
        dimension: number;
        threshold: number;
        availableModels: string[];
      };
    };

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data).toMatchObject({
      provider: 'cloudflare',
      modelIdentifier: '@cf/baai/bge-m3',
      dimension: 1024,
      threshold: 0.8,
      availableModels: ['@cf/baai/bge-m3'],
    });
  });

  it('handles validate, create, conflict 409, confirmed duplicate 201, and list GET /api/phrases', async () => {
    const app = createApp({
      phraseRepository: repository,
      embeddingProvider: mockProvider,
      embeddingCache: cache,
      similarityThreshold: 0.8,
      disableRateLimit: true,
    });

    const val1 = await app.request(jsonRequest('/api/phrases/validate', { text: 'Primera frase' }));
    expect(val1.status).toBe(200);
    expect(await val1.json()).toEqual({
      success: true,
      data: {
        isDuplicate: false,
        similarityScore: null,
        threshold: 0.8,
        similarPhrase: null,
      },
    });

    const create1 = await app.request(jsonRequest('/api/phrases', { text: 'Primera frase' }));
    expect(create1.status).toBe(201);

    const conflict = await app.request(jsonRequest('/api/phrases', { text: '  primera frase  ' }));
    expect(conflict.status).toBe(409);
    const conflictBody = (await conflict.json()) as { success: boolean; error: { code: string } };
    expect(conflictBody.error.code).toBe('DUPLICATE_PHRASE_DETECTED');

    const confirmed = await app.request(
      jsonRequest('/api/phrases', { text: 'primera frase', confirmDuplicate: true })
    );
    expect(confirmed.status).toBe(201);

    const listRes = await app.request('/api/phrases?page=1&limit=10&status=CONFIRMED_DUPLICATE');
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      success: boolean;
      data: { items: Array<{ validationStatus: string }>; pagination: { total: number } };
    };
    expect(listBody.data.items).toHaveLength(1);
    expect(listBody.data.items[0].validationStatus).toBe('CONFIRMED_DUPLICATE');
    expect(listBody.data.pagination.total).toBe(1);
  });

  it('enforces 415 Unsupported Media Type, 413 Payload Too Large, 400 Malformed JSON, 503 AI Error, and 500 Database Error', async () => {
    const app = createApp({
      phraseRepository: repository,
      embeddingProvider: mockProvider,
      embeddingCache: cache,
      disableRateLimit: true,
    });

    const badMedia = await app.request(
      jsonRequest('/api/phrases/validate', 'plain text', { 'Content-Type': 'text/plain' })
    );
    expect(badMedia.status).toBe(415);

    const malformed = await app.request(jsonRequest('/api/phrases/validate', '{bad json'));
    expect(malformed.status).toBe(400);
    expect(((await malformed.json()) as { error: { code: string } }).error.code).toBe('BAD_REQUEST');

    const tooLarge = await app.request(
      jsonRequest('/api/phrases/validate', { text: 'a'.repeat(12 * 1024) })
    );
    expect(tooLarge.status).toBe(413);
    expect(((await tooLarge.json()) as { error: { code: string } }).error.code).toBe(
      'PAYLOAD_TOO_LARGE'
    );

    vi.spyOn(mockProvider, 'generateEmbedding').mockRejectedValueOnce(
      new ExternalAIProviderError('Workers AI timeout')
    );
    const aiDown = await app.request(jsonRequest('/api/phrases/validate', { text: 'Test error' }));
    expect(aiDown.status).toBe(503);
    expect(((await aiDown.json()) as { error: { code: string } }).error.code).toBe(
      'AI_SERVICE_UNAVAILABLE'
    );

    const dbErr = new Error('neon connection failed');
    dbErr.name = 'NeonDbError';
    vi.spyOn(repository, 'findAll').mockRejectedValueOnce(dbErr);
    const dbFail = await app.request('/api/phrases');
    expect(dbFail.status).toBe(500);
    expect(((await dbFail.json()) as { error: { code: string } }).error.code).toBe('DATABASE_ERROR');
  });

  it('enforces CORS for same-origin and CORS_ORIGINS while blocking unknown origins', async () => {
    const app = createApp({
      phraseRepository: repository,
      embeddingProvider: mockProvider,
      embeddingCache: cache,
      disableRateLimit: true,
      corsOrigins: 'https://allowed.example.com',
    });

    const sameOrigin = await app.request('https://semantic-phrase-validator.harima.top/api/health', {
      headers: { Origin: 'https://semantic-phrase-validator.harima.top' },
    });
    expect(sameOrigin.headers.get('access-control-allow-origin')).toBe(
      'https://semantic-phrase-validator.harima.top'
    );

    const allowed = await app.request('https://semantic-phrase-validator.harima.top/api/health', {
      headers: { Origin: 'https://allowed.example.com' },
    });
    expect(allowed.headers.get('access-control-allow-origin')).toBe('https://allowed.example.com');

    const blocked = await app.request('https://semantic-phrase-validator.harima.top/api/health', {
      headers: { Origin: 'https://evil.example.com' },
    });
    expect(blocked.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('enforces rate limiting via Cloudflare binding and isolate-local fallback', async () => {
    const mockLimit = vi
      .fn()
      .mockResolvedValueOnce({ success: true })
      .mockResolvedValueOnce({ success: false });

    const bindingApp = createApp({
      phraseRepository: repository,
      embeddingProvider: mockProvider,
      embeddingCache: cache,
      inferenceRateLimitBinding: { limit: mockLimit },
    });

    const first = await bindingApp.request(jsonRequest('/api/phrases/validate', { text: 'Uno' }));
    expect(first.status).toBe(200);

    const second = await bindingApp.request(jsonRequest('/api/phrases/validate', { text: 'Dos' }));
    expect(second.status).toBe(429);
    expect(second.headers.get('retry-after')).toBeDefined();
    expect(((await second.json()) as { error: { code: string } }).error.code).toBe(
      'RATE_LIMIT_EXCEEDED'
    );

    // Isolate fallback when binding is omitted
    const fallbackApp = createApp({
      phraseRepository: repository,
      embeddingProvider: mockProvider,
      embeddingCache: cache,
      disableRateLimit: false,
    });

    let lastStatus = 200;
    let lastRetryAfter: string | null = null;
    for (let i = 0; i < 35; i++) {
      const res = await fallbackApp.request(
        jsonRequest('/api/phrases/validate', { text: `Ping ${i}` })
      );
      lastStatus = res.status;
      lastRetryAfter = res.headers.get('retry-after');
      if (lastStatus === 429) {
        break;
      }
    }
    expect(lastStatus).toBe(429);
    expect(lastRetryAfter).not.toBeNull();
  });

  it('Worker fetch handler delegates non-API routes to ASSETS and /api/health to Hono', async () => {
    const assetsFetch = vi.fn().mockResolvedValue(new Response('<html>SPA</html>', { status: 200 }));
    const mockEnv = {
      DATABASE_URL: 'postgresql://user:pass@ep-test.neon.tech/neondb',
      EMBEDDING_PROVIDER: 'cloudflare',
      CLOUDFLARE_MODEL: '@cf/baai/bge-m3',
      CLOUDFLARE_GATEWAY_ID: 'semantic-phrase-validator',
      HF_MODEL: 'sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2',
      SIMILARITY_THRESHOLD: '0.80',
      EMBEDDING_CACHE_TTL_SECONDS: '3600',
      RATE_LIMIT_WINDOW_MS: '60000',
      RATE_LIMIT_INFERENCE_MAX: '30',
      RATE_LIMIT_READ_MAX: '100',
      CORS_ORIGINS: 'https://semantic-phrase-validator.harima.top',
      AI: {
        run: vi.fn(),
      },
      ASSETS: {
        fetch: assetsFetch,
      },
      INFERENCE_RATE_LIMITER: {
        limit: vi.fn().mockResolvedValue({ success: true }),
      },
      READ_RATE_LIMITER: {
        limit: vi.fn().mockResolvedValue({ success: true }),
      },
    } as unknown as Env;

    const ctx = {
      waitUntil: vi.fn(),
      passThroughOnException: vi.fn(),
    } as unknown as ExecutionContext;

    const spaRes = await worker.fetch(
      new Request('https://semantic-phrase-validator.harima.top/catalogo'),
      mockEnv,
      ctx
    );
    expect(spaRes.status).toBe(200);
    expect(assetsFetch).toHaveBeenCalledTimes(1);

    const healthRes = await worker.fetch(
      new Request('https://semantic-phrase-validator.harima.top/api/health'),
      mockEnv,
      ctx
    );
    expect(healthRes.status).toBe(200);
    const healthBody = (await healthRes.json()) as { success: boolean; data: { status: string } };
    expect(healthBody.success).toBe(true);
    expect(healthBody.data.status).toBe('healthy');
  });
});
