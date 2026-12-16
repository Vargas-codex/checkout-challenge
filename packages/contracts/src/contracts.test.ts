import {
  CARD_NUMBER_MESSAGE,
  CardTokenInputSchema,
  CardTokenSchema,
  containsCardNumber,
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

  // Built at runtime so no PAN-shaped literal sits in the tree.
  const pan16 = '4242'.repeat(4);
  const pan13 = '4'.repeat(13);
  const pan19 = '5'.repeat(19);
  const groups = (sep: string) => ['4111', '1111', '1111', '1111'].join(sep);

  it.each([
    ['provider-style token', ['tok', 'stagtest', '5113', 'Ab9Cd8Ef7'].join('_')],
    ['token with dashes', 'tok-test-abc-123'],
    ['12-digit run', `tok_${'1'.repeat(12)}_x`],
    ['short numeric token', '123456'],
  ])('accepts a %s', (_name, token) => {
    expect(CardTokenSchema.safeParse(token).success).toBe(true);
  });

  it.each([
    ['16-digit PAN', pan16],
    ['13-digit PAN', pan13],
    ['19-digit PAN', pan19],
    ['PAN with dashes', groups('-')],
    ['PAN inside a token', `tok_${pan16}_x`],
    ['PAN with spaces', groups(' ')],
    ['other symbols', 'tok.abc'],
    ['empty', ''],
  ])('rejects a token that is a %s', (_name, token) => {
    expect(CardTokenSchema.safeParse(token).success).toBe(false);
  });

  it('reports the card-number message and is enforced through the input schema', () => {
    const r = CardTokenInputSchema.safeParse({ ...card, token: pan16 });
    expect(r.success).toBe(false);
    expect(r.error?.issues.map((i) => i.message)).toContain(CARD_NUMBER_MESSAGE);
  });

  it('containsCardNumber detects 13+ digit runs with single separators only', () => {
    expect(containsCardNumber(pan16)).toBe(true);
    expect(containsCardNumber(`${groups(' ')}-1`)).toBe(true);
    expect(containsCardNumber('1'.repeat(12))).toBe(false);
    expect(containsCardNumber(groups('  '))).toBe(false);
    expect(containsCardNumber('Calle 10 # 5-20')).toBe(false);
  });
});

describe('free text never carries a card number', () => {
  const pan = '4111'.repeat(4);
  it.each([
    ['customer fullName', () => CustomerInputSchema.safeParse({ ...customer, fullName: pan })],
    [
      'delivery addressLine1',
      () => DeliveryInputSchema.safeParse({ ...delivery, addressLine1: `Calle ${pan}` }),
    ],
    [
      'delivery addressLine2',
      () => DeliveryInputSchema.safeParse({ ...delivery, addressLine2: pan }),
    ],
    ['delivery department', () => DeliveryInputSchema.safeParse({ ...delivery, department: pan })],
    ['delivery city', () => DeliveryInputSchema.safeParse({ ...delivery, city: pan })],
    [
      'delivery recipientName',
      () => DeliveryInputSchema.safeParse({ ...delivery, recipientName: pan }),
    ],
  ])('rejects a PAN in %s', (_name, parse) => {
    expect(parse().success).toBe(false);
  });

  it('accepts an addressLine2 without card digits', () => {
    expect(DeliveryInputSchema.safeParse({ ...delivery, addressLine2: 'Apto 301' }).success).toBe(
      true,
    );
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
