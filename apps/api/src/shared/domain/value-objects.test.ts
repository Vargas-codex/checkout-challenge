import { Email } from './email.js';
import { Money } from './money.js';
import { Quantity } from './quantity.js';
import type { Result } from './result.js';

function unwrap<T, E>(r: Result<T, E>): T {
  if (r.isErr()) throw new Error(`unexpected Err: ${JSON.stringify(r.error)}`);
  return r.value;
}

describe('Money', () => {
  it('accepts non-negative safe integers in COP', () => {
    const m = unwrap(Money.of(150000, 'COP'));
    expect(m.cents).toBe(150000);
    expect(m.currency).toBe('COP');
    expect(unwrap(Money.of(5)).currency).toBe('COP');
    expect(Money.zero().cents).toBe(0);
  });

  it('rejects invalid amounts and currencies with plain error objects', () => {
    expect(Money.of(1.5)).toEqual({
      error: { kind: 'InvalidMoney', reason: 'NotSafeInteger' },
    });
    expect(Money.of(Number.MAX_SAFE_INTEGER + 1).isErr()).toBe(true);
    expect(Money.of(-1)).toEqual({ error: { kind: 'InvalidMoney', reason: 'Negative' } });
    expect(Money.of(1, 'USD' as never)).toEqual({
      error: { kind: 'InvalidMoney', reason: 'UnsupportedCurrency' },
    });
  });

  it('adds and multiplies, flagging overflow', () => {
    const a = unwrap(Money.of(100));
    const b = unwrap(Money.of(50));
    expect(unwrap(a.add(b)).cents).toBe(150);
    const q = unwrap(Quantity.create(3, { max: 5 }));
    expect(unwrap(a.multiply(q)).cents).toBe(300);
    const big = unwrap(Money.of(Number.MAX_SAFE_INTEGER));
    expect(big.add(a)).toEqual({ error: { kind: 'InvalidMoney', reason: 'Overflow' } });
    expect(big.multiply(q)).toEqual({ error: { kind: 'InvalidMoney', reason: 'Overflow' } });
  });

  it('compares cents and currency', () => {
    expect(unwrap(Money.of(5)).equals(unwrap(Money.of(5)))).toBe(true);
    expect(unwrap(Money.of(5)).equals(unwrap(Money.of(6)))).toBe(false);
  });
});

describe('Email', () => {
  it('trims and lowercases', () => {
    const e = unwrap(Email.create('  Ana@Example.COM '));
    expect(e.value).toBe('ana@example.com');
    expect(e.equals(unwrap(Email.create('ana@example.com')))).toBe(true);
    expect(e.equals(unwrap(Email.create('bob@example.com')))).toBe(false);
  });

  it('rejects empty, too long and malformed values', () => {
    expect(Email.create('')).toEqual({ error: { kind: 'InvalidEmail', reason: 'Empty' } });
    expect(Email.create('   ')).toEqual({ error: { kind: 'InvalidEmail', reason: 'Empty' } });
    expect(Email.create(`${'a'.repeat(250)}@x.co`)).toEqual({
      error: { kind: 'InvalidEmail', reason: 'TooLong' },
    });
    for (const bad of [
      'no-at-sign',
      'a@b@c.com',
      '@example.com',
      'a@nodot',
      'a@exa mple.com',
      'a@.com',
      'a@com.',
    ]) {
      expect(Email.create(bad)).toEqual({ error: { kind: 'InvalidEmail', reason: 'Malformed' } });
    }
  });
});

describe('Quantity', () => {
  it('accepts integers within 1..max', () => {
    expect(unwrap(Quantity.create(3, { max: 5 })).value).toBe(3);
    expect(unwrap(Quantity.create(1, { max: 5 })).value).toBe(1);
    expect(unwrap(Quantity.create(5, { max: 5 })).value).toBe(5);
  });

  it('rejects out of range and non-integers', () => {
    const range = { error: { kind: 'QuantityOutOfRange', min: 1, max: 5 } };
    expect(Quantity.create(0, { max: 5 })).toEqual(range);
    expect(Quantity.create(6, { max: 5 })).toEqual(range);
    expect(Quantity.create(2.5, { max: 5 })).toEqual({ error: { kind: 'QuantityNotInteger' } });
    expect(Quantity.create(Number.NaN, { max: 5 })).toEqual({
      error: { kind: 'QuantityNotInteger' },
    });
  });
});
