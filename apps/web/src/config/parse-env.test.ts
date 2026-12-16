import { parseEnv } from './parse-env';

describe('parseEnv', () => {
  it('defaults to /api when absent', () => {
    expect(parseEnv({})).toEqual({ apiBaseUrl: '/api' });
  });

  it('defaults to /api when empty', () => {
    expect(parseEnv({ VITE_API_BASE_URL: '' })).toEqual({ apiBaseUrl: '/api' });
  });

  it('ignores non-string values', () => {
    expect(parseEnv({ VITE_API_BASE_URL: true })).toEqual({ apiBaseUrl: '/api' });
  });

  it('accepts a relative path', () => {
    expect(parseEnv({ VITE_API_BASE_URL: '/v1' }).apiBaseUrl).toBe('/v1');
  });

  it('accepts https URLs', () => {
    expect(parseEnv({ VITE_API_BASE_URL: 'https://api.example.com' }).apiBaseUrl).toBe(
      'https://api.example.com',
    );
  });

  it('accepts http on localhost and 127.0.0.1', () => {
    expect(parseEnv({ VITE_API_BASE_URL: 'http://localhost:3000' }).apiBaseUrl).toBe(
      'http://localhost:3000',
    );
    expect(parseEnv({ VITE_API_BASE_URL: 'http://127.0.0.1:3000/' }).apiBaseUrl).toBe(
      'http://127.0.0.1:3000',
    );
  });

  it('strips one trailing slash', () => {
    expect(parseEnv({ VITE_API_BASE_URL: 'https://api.example.com/' }).apiBaseUrl).toBe(
      'https://api.example.com',
    );
  });

  it('rejects plain http on remote hosts', () => {
    expect(() => parseEnv({ VITE_API_BASE_URL: 'http://example.com' })).toThrow(
      'Invalid VITE_API_BASE_URL',
    );
  });

  it('rejects other schemes', () => {
    expect(() => parseEnv({ VITE_API_BASE_URL: 'ftp://x' })).toThrow('Invalid VITE_API_BASE_URL');
  });
});
