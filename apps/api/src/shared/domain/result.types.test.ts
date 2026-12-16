import { err, ok } from './result.js';
import type { Result } from './result.js';

interface A {
  kind: 'A';
}
interface B {
  kind: 'B';
}

describe('Result types', () => {
  it('is checked at compile time by tsc --noEmit', () => {
    // @ts-expect-error number has no toUpperCase
    ok(1).map((x) => x.toUpperCase());

    const r: Result<number, A> = Math.random() > 2 ? ok(1) : err({ kind: 'A' });
    // @ts-expect-error value is not readable before narrowing
    void r.value;
    if (r.isOk()) expect(r.value).toBe(1);

    const widened: Result<number, A | B> = r.flatMap((n): Result<number, B> =>
      n > 0 ? ok(n) : err({ kind: 'B' }),
    );
    // @ts-expect-error error union was widened with B, so A alone is not enough
    const narrow: Result<number, A> = widened;
    expect(widened).toBeDefined();
    expect(narrow).toBeDefined();
  });
});
