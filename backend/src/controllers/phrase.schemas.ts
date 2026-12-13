import { z } from 'zod';

/**
 * Allowed embedding model identifiers permitted for validation, persistence, and catalog filtering.
 */
export const ALLOWED_MODELS = [
  '@cf/baai/bge-m3',
  'sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2',
] as const;

export type AllowedModel = (typeof ALLOWED_MODELS)[number];

const phraseTextSchema = z
  .string({
    required_error: 'Phrase text is required',
    invalid_type_error: 'Phrase text must be a string',
  })
  .trim()
  .min(1, 'Phrase cannot be empty')
  .max(280, 'Phrase cannot exceed 280 characters');

function buildAllowedModels(extraModels: Array<string | undefined>): [string, ...string[]] {
  const unique = Array.from(
    new Set([
      ...ALLOWED_MODELS,
      ...extraModels.map((model) => model?.trim()).filter((model): model is string => Boolean(model)),
    ])
  );
  return unique as [string, ...string[]];
}

/**
 * Builds Zod request validation schemas parameterized by configured embedding models.
 * Avoids reading process.env at module evaluation time so Workers bindings remain isolated.
 */
export function createPhraseSchemas(extraModels: Array<string | undefined> = []) {
  const configuredModels = buildAllowedModels(extraModels);

  const optionalModelSchema = z
    .enum(configuredModels, {
      errorMap: () => ({ message: `Model must be one of: ${configuredModels.join(', ')}` }),
    })
    .optional();

  const validatePhraseSchema = z.object({
    text: phraseTextSchema,
    model: optionalModelSchema,
  });

  const createPhraseSchema = z.object({
    text: phraseTextSchema,
    confirmDuplicate: z.boolean().optional().default(false),
    model: optionalModelSchema,
  });

  const listPhrasesQuerySchema = z.object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(100).default(10),
    status: z.enum(['UNIQUE', 'CONFIRMED_DUPLICATE']).optional(),
    model: optionalModelSchema,
  });

  return {
    validatePhraseSchema,
    createPhraseSchema,
    listPhrasesQuerySchema,
  };
}

export type PhraseSchemas = ReturnType<typeof createPhraseSchemas>;

const defaultSchemas = createPhraseSchemas();
export const validatePhraseSchema = defaultSchemas.validatePhraseSchema;
export const createPhraseSchema = defaultSchemas.createPhraseSchema;
export const listPhrasesQuerySchema = defaultSchemas.listPhrasesQuerySchema;

export type ValidatePhraseInput = z.infer<typeof validatePhraseSchema>;
export type CreatePhraseInput = z.infer<typeof createPhraseSchema>;
export type ListPhrasesQueryInput = z.infer<typeof listPhrasesQuerySchema>;
