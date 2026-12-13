import { neon } from '@neondatabase/serverless';
import { drizzle, type NeonHttpDatabase } from 'drizzle-orm/neon-http';
import * as schema from './schema.js';

export type AppDatabase = NeonHttpDatabase<typeof schema>;

/**
 * Creates a stateless Neon HTTP Drizzle client for a specific connection string.
 * Designed for Cloudflare Workers per-request / per-env binding without top-level process.env access.
 */
export function createDb(databaseUrl: string): AppDatabase {
  const sql = neon(databaseUrl);
  return drizzle(sql, { schema });
}
