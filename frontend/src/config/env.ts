/**
 * Resolves the backend API base path/URL from VITE_API_BASE_URL.
 * When empty ("") or unset, defaults to same-origin "/api" so requests hit /api/* on the unified Worker.
 */
export function resolveApiBaseUrl(rawValue: string | undefined): string {
  if (rawValue === undefined) {
    return '/api';
  }
  const trimmed = rawValue.trim().replace(/\/+$/, '');
  return trimmed === '' ? '/api' : trimmed;
}

export const API_BASE_URL = resolveApiBaseUrl(import.meta.env.VITE_API_BASE_URL);
