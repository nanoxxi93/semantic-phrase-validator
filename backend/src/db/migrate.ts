import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { z } from 'zod';
import { loadDotEnv } from '../config/loadDotEnv.js';

export async function runMigrations(): Promise<void> {
  loadDotEnv();
  const { DATABASE_URL } = z
    .object({ DATABASE_URL: z.string().min(1, 'DATABASE_URL is required') })
    .parse(process.env);

  const pool = new pg.Pool({ connectionString: DATABASE_URL });
  const db = drizzle(pool);

  try {
    await migrate(db, { migrationsFolder: './src/db/migrations' });
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && process.argv[1].includes('migrate')) {
  runMigrations()
    .then(() => {
      process.exit(0);
    })
    .catch((err: unknown) => {
      process.stderr.write(`Migration failed: ${err}\n`);
      process.exit(1);
    });
}
