import { all, err, fromThrowable, ok } from './result.js';
import type { Result } from './result.js';
import { assertNever } from './assert-never.js';
import type { InvalidEmail } from './email.js';
import type { InvalidMoney } from './money.js';
import type { QuantityNotInteger, QuantityOutOfRange } from './quantity.js';

describe('Result', () => {
  it('map transforms Ok and skips Err', () => {
    expect(ok(2).map((x) => x + 1)).toEqual(ok(3));
    const f = jest.fn();
    const failed = err('boom').map(f);
    expect(f).not.toHaveBeenCalled();
    expect(failed).toEqual(err('boom'));
  });

  it('flatMap chains Ok and short-circuits on the first Err', () => {
    const double = (x: number): Result<number, string> => ok(x * 2);
    const fail = (): Result<number, string> => err('first');
    const never = jest.fn();
    expect(ok(2).flatMap(double).flatMap(double)).toEqual(ok(8));
    expect(ok(2).flatMap(fail).flatMap(never)).toEqual(err('first'));
    expect(err<string>('e').flatMap(never)).toEqual(err('e'));
    expect(never).not.toHaveBeenCalled();
  });

  it('mapErr transforms only Err', () => {
    expect(err('a').mapErr((e) => `${e}!`)).toEqual(err('a!'));
    const f = jest.fn();
    expect(ok(1).mapErr(f)).toEqual(ok(1));
    expect(f).not.toHaveBeenCalled();
  });

  it('tap runs the side effect only on Ok and returns the same result', () => {
    const spy = jest.fn();
    const good = ok(1);
    expect(good.tap(spy)).toBe(good);
    expect(spy).toHaveBeenCalledWith(1);
    spy.mockClear();
    const bad = err('x');
    expect(bad.tap(spy)).toBe(bad);
    expect(spy).not.toHaveBeenCalled();
  });

  it('match returns the branch value and isOk/isErr narrow', () => {
    const handlers = { ok: (v: number) => `ok:${v}`, err: (e: string) => `err:${e}` };
    expect(ok(1).match(handlers)).toBe('ok:1');
    expect(err('e').match(handlers)).toBe('err:e');
    const r: Result<number, string> = ok(5);
    if (r.isOk()) expect(r.value).toBe(5);
    expect(r.isErr()).toBe(false);
    const e: Result<number, string> = err('bad');
    if (e.isErr()) expect(e.error).toBe('bad');
    expect(e.isOk()).toBe(false);
  });

  it('all collects Ok values and returns the first Err', () => {
    expect(all([ok(1), ok(2)])).toEqual(ok([1, 2]));
    expect(all([ok(1), err('a'), err('b')])).toEqual(err('a'));
    expect(all([])).toEqual(ok([]));
  });

  it('fromThrowable wraps throwing and non-throwing functions', () => {
    const toErr = (cause: unknown) => ({ kind: 'Parse' as const, cause });
    const bad = fromThrowable(() => JSON.parse('x'), toErr);
    expect(bad.isErr()).toBe(true);
    if (bad.isErr()) expect(bad.error.kind).toBe('Parse');
    expect(fromThrowable(() => JSON.parse('1'), toErr)).toEqual(ok(1));
  });
});

describe('assertNever', () => {
  type DomainError = InvalidMoney | InvalidEmail | QuantityOutOfRange | QuantityNotInteger;

  function describeError(e: DomainError): string {
    switch (e.kind) {
      case 'InvalidMoney':
        return 'money';
      case 'InvalidEmail':
        return 'email';
      case 'QuantityOutOfRange':
        return 'range';
      case 'QuantityNotInteger':
        return 'integer';
      default:
        return assertNever(e);
    }
  }

  it('covers every error kind in an exhaustive switch', () => {
    expect(describeError({ kind: 'InvalidMoney', reason: 'Negative' })).toBe('money');
    expect(describeError({ kind: 'InvalidEmail', reason: 'Empty' })).toBe('email');
    expect(describeError({ kind: 'QuantityOutOfRange', min: 1, max: 2 })).toBe('range');
    expect(describeError({ kind: 'QuantityNotInteger' })).toBe('integer');
  });

  it('throws when reached at runtime', () => {
    expect(() => describeError({ kind: 'Other' } as never)).toThrow('Unexpected variant');
  });
});
