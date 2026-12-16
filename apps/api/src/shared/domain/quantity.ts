import { err, ok } from './result.js';
import type { Result } from './result.js';

export interface QuantityOutOfRange {
  kind: 'QuantityOutOfRange';
  min: number;
  max: number;
}

export interface QuantityNotInteger {
  kind: 'QuantityNotInteger';
}

const MIN = 1;

export class Quantity {
  private constructor(readonly value: number) {}

  static create(
    n: number,
    options: { max: number },
  ): Result<Quantity, QuantityOutOfRange | QuantityNotInteger> {
    if (!Number.isInteger(n)) return err({ kind: 'QuantityNotInteger' });
    if (n < MIN || n > options.max) {
      return err({ kind: 'QuantityOutOfRange', min: MIN, max: options.max });
    }
    return ok(new Quantity(n));
  }
}
