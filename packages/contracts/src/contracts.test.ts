import {
  CardTokenInputSchema,
  CreateTransactionRequestSchema,
  CustomerInputSchema,
  CustomerResponseSchema,
  DeliveryInputSchema,
  DeliveryResponseSchema,
  ERROR_HTTP_STATUS,
  ErrorCodeSchema,
  ErrorEnvelopeSchema,
  FINAL_TRANSACTION_STATUSES,
  HealthResponseSchema,
  MAX_UNITS_PER_ORDER,
  ProductListResponseSchema,
  ProductSchema,
  TransactionResponseSchema,
  TransactionStatusSchema,
} from './index.js';

const customer = {
  email: 'ana@example.com',
  fullName: 'Ana Perez',
  phone: '+573001234567',
  documentType: 'CC',
  documentNumber: '12345678',
};
const delivery = {
  addressLine1: 'Calle 10 # 5-20',
  department: 'Antioquia',
  city: 'Medellin',
  postalCode: '050001',
  recipientName: 'Ana Perez',
  recipientPhone: '3001234567',
};
const card = { token: ['tok', 'sandbox', 'abc123'].join('_'), brand: 'VISA', last4: '4242' };
const request = { productId: 'p1', quantity: 1, customer, delivery, card, installments: 1 };
const now = '2026-01-01T00:00:00.000Z';

describe('delivery', () => {
  it('accepts a valid address', () => {
    expect(DeliveryInputSchema.safeParse(delivery).success).toBe(true);
  });
  it.each([
    ['empty city', { ...delivery, city: '' }],
    ['short address', { ...delivery, addressLine1: 'abc' }],
    ['bad postal code', { ...delivery, postalCode: '12' }],
    ['unknown key', { ...delivery, extra: 1 }],
  ])('rejects %s', (_name, value) => {
    expect(DeliveryInputSchema.safeParse(value).success).toBe(false);
  });
  it('parses a delivery response', () => {
    const res = {
      id: 'd1',
      transactionId: 't1',
      customerId: 'c1',
      address: delivery,
      createdAt: now,
    };
    expect(DeliveryResponseSchema.safeParse(res).success).toBe(true);
  });
});

describe('customer', () => {
  it('accepts a valid customer and a response with id', () => {
    expect(CustomerInputSchema.safeParse(customer).success).toBe(true);
    expect(CustomerResponseSchema.safeParse({ ...customer, id: 'c1' }).success).toBe(true);
  });
  it.each([
    ['invalid email', { ...customer, email: 'nope' }],
    ['bad phone', { ...customer, phone: '12' }],
    ['unknown document type', { ...customer, documentType: 'XX' }],
  ])('rejects %s', (_name, value) => {
    expect(CustomerInputSchema.safeParse(value).success).toBe(false);
  });
});

describe('card token', () => {
  it('accepts token, brand and last4', () => {
    expect(CardTokenInputSchema.safeParse(card).success).toBe(true);
  });
  it.each(['number', 'cvc', 'expiry'])('rejects an extra %s key', (key) => {
    expect(CardTokenInputSchema.safeParse({ ...card, [key]: '1' }).success).toBe(false);
  });
  it('rejects last4 with 3 digits', () => {
    expect(CardTokenInputSchema.safeParse({ ...card, last4: '424' }).success).toBe(false);
  });
});

describe('create transaction request', () => {
  it('accepts a full valid payload', () => {
    expect(CreateTransactionRequestSchema.safeParse(request).success).toBe(true);
  });
  it.each([
    ['quantity 0', { ...request, quantity: 0 }],
    ['quantity above cap', { ...request, quantity: MAX_UNITS_PER_ORDER + 1 }],
    ['installments 37', { ...request, installments: 37 }],
    ['unknown key', { ...request, admin: true }],
  ])('rejects %s', (_name, value) => {
    expect(CreateTransactionRequestSchema.safeParse(value).success).toBe(false);
  });
});

describe('transaction status', () => {
  it.each(['PENDING', 'APPROVED', 'DECLINED', 'ERROR', 'VOIDED'])('accepts %s', (s) => {
    expect(TransactionStatusSchema.safeParse(s).success).toBe(true);
  });
  it('rejects REFUNDED', () => {
    expect(TransactionStatusSchema.safeParse('REFUNDED').success).toBe(false);
  });
  it('final statuses exclude PENDING', () => {
    expect(FINAL_TRANSACTION_STATUSES).not.toContain('PENDING');
    expect(FINAL_TRANSACTION_STATUSES).toHaveLength(4);
  });
});

describe('error envelope', () => {
  const base = { code: 'NOT_FOUND', message: 'x', requestId: 'r' };
  it('accepts with and without details', () => {
    expect(ErrorEnvelopeSchema.safeParse({ error: base }).success).toBe(true);
    const withDetails = { error: { ...base, details: [{ path: 'a', message: 'b' }] } };
    expect(ErrorEnvelopeSchema.safeParse(withDetails).success).toBe(true);
  });
  it('rejects an unknown code', () => {
    expect(ErrorEnvelopeSchema.safeParse({ error: { ...base, code: 'BOOM' } }).success).toBe(false);
  });
  it('maps every error code to an HTTP status', () => {
    for (const code of ErrorCodeSchema.options) {
      expect(ERROR_HTTP_STATUS[code]).toBeGreaterThanOrEqual(400);
    }
    expect(Object.keys(ERROR_HTTP_STATUS)).toHaveLength(ErrorCodeSchema.options.length);
  });
});

describe('health', () => {
  it('accepts ok with timestamp and rejects other status', () => {
    expect(HealthResponseSchema.safeParse({ status: 'ok', timestamp: now }).success).toBe(true);
    expect(HealthResponseSchema.safeParse({ status: 'down', timestamp: now }).success).toBe(false);
  });
});

describe('product', () => {
  const product = {
    id: 'p1',
    name: 'Widget',
    description: 'A widget',
    priceInCents: 1000,
    currency: 'COP',
    stock: 3,
    imageUrl: '/img.png',
  };
  it('accepts a product and list', () => {
    expect(ProductSchema.safeParse(product).success).toBe(true);
    expect(ProductListResponseSchema.safeParse({ items: [product] }).success).toBe(true);
  });
  it('rejects negative stock', () => {
    expect(ProductSchema.safeParse({ ...product, stock: -1 }).success).toBe(false);
  });
});

describe('transaction response', () => {
  const res = {
    id: 't1',
    reference: 'ref-1',
    status: 'PENDING',
    productId: 'p1',
    quantity: 1,
    currency: 'COP',
    breakdown: { productInCents: 1, baseFeeInCents: 1, deliveryFeeInCents: 1, totalInCents: 3 },
    card: { brand: 'VISA', last4: '4242' },
    installments: 1,
    customerId: 'c1',
    deliveryId: null,
    failureReason: null,
    createdAt: now,
    updatedAt: now,
  };
  it('accepts a null deliveryId', () => {
    expect(TransactionResponseSchema.safeParse(res).success).toBe(true);
  });
});
