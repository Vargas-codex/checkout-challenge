import { err, ok } from './result.js';
import type { Result } from './result.js';
import type { Quantity } from './quantity.js';

export interface InvalidMoney {
  kind: 'InvalidMoney';
  reason: 'NotSafeInteger' | 'Negative' | 'UnsupportedCurrency' | 'Overflow';
}

export type Currency = 'COP';

/** Integer cents only: floats never enter the domain. */
export class Money {
  private constructor(
    readonly cents: number,
    readonly currency: Currency,
  ) {}

  static of(cents: number, currency: Currency = 'COP'): Result<Money, InvalidMoney> {
    if (currency !== 'COP') return err({ kind: 'InvalidMoney', reason: 'UnsupportedCurrency' });
    if (!Number.isSafeInteger(cents))
      return err({ kind: 'InvalidMoney', reason: 'NotSafeInteger' });
    if (cents < 0) return err({ kind: 'InvalidMoney', reason: 'Negative' });
    return ok(new Money(cents, currency));
  }

  static zero(): Money {
    return new Money(0, 'COP');
  }

  add(other: Money): Result<Money, InvalidMoney> {
    return Money.checked(this.cents + other.cents);
  }

  multiply(quantity: Quantity): Result<Money, InvalidMoney> {
    return Money.checked(this.cents * quantity.value);
  }

  equals(other: Money): boolean {
    return this.cents === other.cents && this.currency === other.currency;
  }

  private static checked(cents: number): Result<Money, InvalidMoney> {
    if (cents > Number.MAX_SAFE_INTEGER) return err({ kind: 'InvalidMoney', reason: 'Overflow' });
    return ok(new Money(cents, 'COP'));
  }
}
