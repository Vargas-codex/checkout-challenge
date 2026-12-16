import { err, ok } from './result.js';
import type { Result } from './result.js';

interface A {
  kind: 'A';
}
interface B {
  kind: 'B';
}

// The bodies below are never called: they only exist so `tsc --noEmit` checks them.
function typeLevelChecks(r: Result<number, A>): Result<number, A | B> {
  // @ts-expect-error number has no toUpperCase
  ok(1).map((x) => x.toUpperCase);

  // @ts-expect-error value is not readable before narrowing
  void r.value;

  const widened: Result<number, A | B> = r.flatMap((n): Result<number, B> =>
    n > 0 ? ok(n) : err({ kind: 'B' }),
  );
  // @ts-expect-error error union was widened with B, so A alone is not enough
  const narrow: Result<number, A> = widened;
  void narrow;
  return widened;
}

describe('Result types', () => {
  it('is checked at compile time by tsc --noEmit and still composes at runtime', () => {
    const widened = typeLevelChecks(ok(1));
    expect(widened.isOk()).toBe(true);
    expect(typeLevelChecks(err({ kind: 'A' })).isErr()).toBe(true);
  });
});
