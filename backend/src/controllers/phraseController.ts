import type { Context } from 'hono';
import type { PhraseService } from '../services/phraseService.js';
import { MalformedJsonError } from '../middlewares/errorHandler.js';
import {
  createPhraseSchemas,
  type PhraseSchemas,
} from './phrase.schemas.js';

async function parseJsonBody(c: Context): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    throw new MalformedJsonError();
  }
}

/**
 * Controller handling HTTP requests for phrase validation, creation, and listing.
 * Strictly adheres to constitutional separation of concerns: delegates domain logic to PhraseService.
 */
export class PhraseController {
  private readonly schemas: PhraseSchemas;

  constructor(
    private readonly phraseService: PhraseService,
    schemas?: PhraseSchemas
  ) {
    this.schemas = schemas ?? createPhraseSchemas();
  }

  /**
   * POST /api/phrases/validate
   * Validates phrase for semantic duplicate without persisting.
   */
  public validate = async (c: Context): Promise<Response> => {
    const rawBody = await parseJsonBody(c);
    const { text, model } = this.schemas.validatePhraseSchema.parse(rawBody);
    const result = await this.phraseService.validatePhrase(text, model);

    return c.json(
      {
        success: true,
        data: result,
      },
      200
    );
  };

  /**
   * POST /api/phrases
   * Persists phrase as UNIQUE or CONFIRMED_DUPLICATE.
   */
  public create = async (c: Context): Promise<Response> => {
    const rawBody = await parseJsonBody(c);
    const { text, confirmDuplicate, model } = this.schemas.createPhraseSchema.parse(rawBody);
    const result = await this.phraseService.createPhrase(text, confirmDuplicate, model);

    return c.json(
      {
        success: true,
        data: result,
      },
      201
    );
  };

  /**
   * GET /api/phrases
   * Retrieves paginated list of catalog phrases with optional validation status filter.
   */
  public list = async (c: Context): Promise<Response> => {
    const query = c.req.query();
    const { page, limit, status, model } = this.schemas.listPhrasesQuerySchema.parse(query);
    const result = await this.phraseService.listPhrases(page, limit, status, model);

    return c.json(
      {
        success: true,
        data: result,
      },
      200
    );
  };
}
