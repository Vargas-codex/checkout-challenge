import { ErrorEnvelopeSchema } from '@checkout/contracts';
import type { ErrorCode } from '@checkout/contracts';

export type ApiError = { code: ErrorCode; message: string; requestId?: string; status: number };

export function parseApiError(status: number, body: unknown): ApiError {
  const parsed = ErrorEnvelopeSchema.safeParse(body);
  if (!parsed.success) {
    return { code: 'INTERNAL_ERROR', message: 'Unexpected response', status };
  }
  const { code, message, requestId } = parsed.data.error;
  return { code, message, requestId, status };
}
