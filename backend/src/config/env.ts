import { z } from 'zod';

export const envSchema = z
  .object({
    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
    EMBEDDING_PROVIDER: z.enum(['huggingface', 'cloudflare']).default('huggingface'),
    HF_TOKEN: z.string().optional(),
    HF_MODEL: z.string().default('sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2'),
    CLOUDFLARE_ACCOUNT_ID: z.string().optional(),
    CLOUDFLARE_API_TOKEN: z.string().optional(),
    CLOUDFLARE_MODEL: z.string().default('@cf/baai/bge-m3'),
    CLOUDFLARE_GATEWAY_ID: z.string().optional(),
    PORT: z.coerce.number().int().positive().default(3000),
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    SIMILARITY_THRESHOLD: z.coerce.number().gt(0).lte(1).default(0.80),
    TRUST_PROXY: z.coerce.number().int().min(0).default(1),
    EMBEDDING_CACHE_TTL_SECONDS: z.coerce.number().int().positive().default(3600),
    RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60000),
    RATE_LIMIT_INFERENCE_MAX: z.coerce.number().int().positive().default(30),
    RATE_LIMIT_READ_MAX: z.coerce.number().int().positive().default(100),
    CORS_ORIGINS: z
      .string()
      .default('https://semantic-phrase-validator.harima.top,http://localhost:5173,http://localhost:8787'),
  });

export type EnvConfig = z.infer<typeof envSchema>;
export type Env = EnvConfig;

export interface ValidateEnvOptions {
  hasAiBinding?: boolean;
}

/**
 * Validates raw environment bindings/variables with Zod without reading process.env or filesystem.
 * When `hasAiBinding` is true (Cloudflare Worker with `env.AI`), REST credentials are optional.
 */
export function validateEnv(
  rawEnv: object,
  options?: ValidateEnvOptions
): EnvConfig {
  const parsed = envSchema.safeParse(rawEnv);

  if (!parsed.success) {
    const errorDetails = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Environment validation failed:\n${errorDetails}`);
  }

  const data = parsed.data;
  const issues: string[] = [];

  if (data.EMBEDDING_PROVIDER === 'cloudflare') {
    if (!options?.hasAiBinding) {
      if (!data.CLOUDFLARE_ACCOUNT_ID || data.CLOUDFLARE_ACCOUNT_ID.trim().length === 0) {
        issues.push(
          '  - CLOUDFLARE_ACCOUNT_ID: CLOUDFLARE_ACCOUNT_ID is required when EMBEDDING_PROVIDER is "cloudflare"'
        );
      }
      if (!data.CLOUDFLARE_API_TOKEN || data.CLOUDFLARE_API_TOKEN.trim().length === 0) {
        issues.push(
          '  - CLOUDFLARE_API_TOKEN: CLOUDFLARE_API_TOKEN is required when EMBEDDING_PROVIDER is "cloudflare"'
        );
      }
    }
  } else if (!data.HF_TOKEN || data.HF_TOKEN.trim().length === 0) {
    issues.push('  - HF_TOKEN: HF_TOKEN is required when EMBEDDING_PROVIDER is "huggingface"');
  }

  if (issues.length > 0) {
    throw new Error(`Environment validation failed:\n${issues.join('\n')}`);
  }

  return data;
}
