import type { Context } from 'hono';

export interface ModelInfo {
  provider: 'cloudflare' | 'huggingface';
  modelIdentifier: string;
  dimension: number;
  threshold: number;
  availableModels: string[];
}

/**
 * Controller providing active embedding model configuration and threshold to client applications.
 * Enables dynamic UI adaptation without hardcoded provider/model strings.
 */
export class ModelController {
  constructor(private readonly modelInfo: ModelInfo) {}

  public getModelInfo = (c: Context): Response => {
    return c.json(
      {
        success: true,
        data: this.modelInfo,
      },
      200
    );
  };
}
