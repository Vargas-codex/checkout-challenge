import { HealthResponseSchema } from '@checkout/contracts';
import type { HealthResponse } from '@checkout/contracts';
import { parseApiError } from './parse-api-error';

export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

export async function fetchHealth(fetchFn: FetchFn, apiBaseUrl: string): Promise<HealthResponse> {
  const res = await fetchFn(`${apiBaseUrl}/health`);
  if (!res.ok) {
    throw parseApiError(res.status, await res.json().catch(() => undefined));
  }
  return HealthResponseSchema.parse(await res.json());
}
