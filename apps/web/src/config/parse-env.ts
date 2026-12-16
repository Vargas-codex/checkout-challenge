export type AppEnv = { apiBaseUrl: string };

type RawEnv = Record<string, string | boolean | undefined>;

const DEFAULT_API_BASE_URL = '/api';
const LOCAL_HTTP = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/;
// Same-origin path: one leading slash not followed by another slash or a backslash, because
// browsers resolve `//host` and `/\host` as a different (protocol-relative) origin.
const SAME_ORIGIN_PATH = /^\/(?![/\\])/;

function isAllowed(url: string): boolean {
  return SAME_ORIGIN_PATH.test(url) || url.startsWith('https://') || LOCAL_HTTP.test(url);
}

/** Pure parsing of the build-time environment. Config errors are bugs: fail fast. */
export function parseEnv(raw: RawEnv): AppEnv {
  const value = raw.VITE_API_BASE_URL;
  if (typeof value !== 'string' || value === '') {
    return { apiBaseUrl: DEFAULT_API_BASE_URL };
  }
  if (!isAllowed(value)) {
    throw new Error('Invalid VITE_API_BASE_URL');
  }
  // '/' becomes '' on purpose: the API at the site root, so calls go to `/health`.
  return { apiBaseUrl: value.endsWith('/') ? value.slice(0, -1) : value };
}
