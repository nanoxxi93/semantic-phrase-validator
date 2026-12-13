import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';

/**
 * Loads the first existing .env file across standard monorepo execution directories.
 */
export function loadDotEnv(): void {
  const candidatePaths = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), 'backend', '.env'),
    path.resolve(process.cwd(), '..', '.env'),
  ];

  for (const envPath of candidatePaths) {
    if (fs.existsSync(envPath)) {
      dotenv.config({ path: envPath });
      break;
    }
  }
}
