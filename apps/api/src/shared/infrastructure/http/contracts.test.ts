import { DeliveryInputSchema, ERROR_HTTP_STATUS, ErrorEnvelopeSchema } from '@checkout/contracts';

describe('contracts consumption (api)', () => {
  it('rejects a delivery with an empty city', () => {
    const result = DeliveryInputSchema.safeParse({
      addressLine1: 'Calle 10 # 5-20',
      department: 'Antioquia',
      city: '',
      recipientName: 'Ana Perez',
      recipientPhone: '3001234567',
    });
    expect(result.success).toBe(false);
  });

  it('accepts an error envelope', () => {
    const envelope = { error: { code: 'NOT_FOUND', message: 'x', requestId: 'r' } };
    expect(ErrorEnvelopeSchema.safeParse(envelope).success).toBe(true);
  });

  it('maps insufficient stock to 409', () => {
    expect(ERROR_HTTP_STATUS.INSUFFICIENT_STOCK).toBe(409);
  });
});
