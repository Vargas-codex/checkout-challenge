import { AsyncResult } from './async-result.js';
import { err, ok } from './result.js';
import type { Result } from './result.js';

describe('AsyncResult', () => {
  it('of accepts a Result or a Promise<Result>', async () => {
    expect(await AsyncResult.of(ok(1))).toEqual(ok(1));
    expect(await AsyncResult.of(Promise.resolve(err('e')))).toEqual(err('e'));
  });

  it('map awaits async mappers and skips Err', async () => {
    expect(await AsyncResult.of(ok(1)).map(async (x) => x * 2)).toEqual(ok(2));
    const f = jest.fn();
    expect(await AsyncResult.of(err('e')).map(f)).toEqual(err('e'));
    expect(f).not.toHaveBeenCalled();
  });

  it('flatMap accepts Result, Promise<Result> and AsyncResult', async () => {
    const start = (): AsyncResult<number, string> => AsyncResult.of(ok(1));
    expect(await start().flatMap((x) => ok(x + 1))).toEqual(ok(2));
    expect(await start().flatMap((x) => Promise.resolve(ok(x + 2)))).toEqual(ok(3));
    expect(await start().flatMap((x) => AsyncResult.of(ok(x + 3)))).toEqual(ok(4));
    expect(await start().flatMap((): Result<number, string> => err('stop'))).toEqual(err('stop'));
    const never = jest.fn();
    expect(await AsyncResult.of(err<string>('e')).flatMap(never)).toEqual(err('e'));
    expect(never).not.toHaveBeenCalled();
  });

  it('mapErr transforms only Err', async () => {
    expect(await AsyncResult.of(err('a')).mapErr((e) => `${e}!`)).toEqual(err('a!'));
    expect(await AsyncResult.of(ok(1)).mapErr(() => 'x')).toEqual(ok(1));
  });

  it('tap runs only on Ok', async () => {
    const spy = jest.fn();
    expect(await AsyncResult.of(ok(1)).tap(spy)).toEqual(ok(1));
    expect(spy).toHaveBeenCalledWith(1);
    spy.mockClear();
    expect(await AsyncResult.of(err('e')).tap(spy)).toEqual(err('e'));
    expect(spy).not.toHaveBeenCalled();
  });

  it('recover turns an Err into Ok or a new Err and leaves Ok alone', async () => {
    const recovered = AsyncResult.of<number, string>(err('e')).recover(() => ok(0));
    expect(await recovered).toEqual(ok(0));
    const rewrapped = AsyncResult.of<number, string>(err('e')).recover(() =>
      Promise.resolve(err(42)),
    );
    expect(await rewrapped).toEqual(err(42));
    const f = jest.fn();
    expect(await AsyncResult.of<number, string>(ok(7)).recover(f)).toEqual(ok(7));
    expect(f).not.toHaveBeenCalled();
  });

  it('match resolves to the branch value', async () => {
    const handlers = { ok: (v: number) => `ok:${v}`, err: (e: string) => `err:${e}` };
    expect(await AsyncResult.of(ok(1)).match(handlers)).toBe('ok:1');
    expect(await AsyncResult.of(err('e')).match(handlers)).toBe('err:e');
  });

  it('does not swallow rejections: bugs stay exceptions', async () => {
    await expect(AsyncResult.of(Promise.reject(new Error('bug')))).rejects.toThrow('bug');
  });
});
