// Local-dev wiring for the Vite server (`pnpm dev` / `vite preview`), imported by vite.config.ts.
// The SPA calls the API under the same-origin `/api` base by default (see parse-env.ts). The API
// itself has no global prefix, so the dev proxy strips `/api` before forwarding. The browser sees
// one origin, so no CORS is needed. The deploy phase must map `/api/*` the same way.

export const API_PREFIX = '/api/';
export const DEFAULT_API_TARGET = 'http://localhost:3000';

export interface ApiProxyEntry {
  target: string;
  changeOrigin: boolean;
  rewrite: (path: string) => string;
}

/** `/api/health` -> `/health`. Paths outside the prefix are returned unchanged. */
export function stripApiPrefix(path: string): string {
  return path.startsWith(API_PREFIX) ? path.slice(API_PREFIX.length - 1) : path;
}

export function devApiProxy(target: string = DEFAULT_API_TARGET): Record<string, ApiProxyEntry> {
  return { [API_PREFIX]: { target, changeOrigin: true, rewrite: stripApiPrefix } };
}
