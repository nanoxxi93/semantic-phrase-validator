import { describe, it, expect } from 'vitest';
import { resolveApiBaseUrl } from '../../../src/config/env.js';

describe('resolveApiBaseUrl', () => {
  it('defaults to same-origin /api when VITE_API_BASE_URL is undefined', () => {
    expect(resolveApiBaseUrl(undefined)).toBe('/api');
  });

  it('resolves empty string VITE_API_BASE_URL="" to same-origin /api', () => {
    expect(resolveApiBaseUrl('')).toBe('/api');
    expect(resolveApiBaseUrl('   ')).toBe('/api');
  });

  it('trims trailing slashes on explicit URLs or paths', () => {
    expect(resolveApiBaseUrl('/api/')).toBe('/api');
    expect(resolveApiBaseUrl('http://localhost:8787/api/')).toBe('http://localhost:8787/api');
  });
});
