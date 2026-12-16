import { err, ok } from './result.js';
import type { Result } from './result.js';

type Awaitable<T> = T | PromiseLike<T>;

/**
 * Promise<Result> wrapper that chains like Result. Rejections are never swallowed:
 * a rejected promise stays a rejection (a bug); only Err values are expected failures.
 */
export class AsyncResult<T, E> implements PromiseLike<Result<T, E>> {
  private constructor(private readonly promise: Promise<Result<T, E>>) {}

  static of<T, E>(result: Awaitable<Result<T, E>>): AsyncResult<T, E> {
    return new AsyncResult<T, E>(Promise.resolve(result));
  }

  map<U>(f: (value: T) => Awaitable<U>): AsyncResult<U, E> {
    return new AsyncResult<U, E>(
      this.promise.then(async (r): Promise<Result<U, E>> => {
        if (r.isErr()) return err(r.error);
        return ok(await f(r.value));
      }),
    );
  }

  flatMap<U, E2>(
    f: (value: T) => Awaitable<Result<U, E2>> | AsyncResult<U, E2>,
  ): AsyncResult<U, E | E2> {
    return new AsyncResult<U, E | E2>(
      this.promise.then(async (r): Promise<Result<U, E | E2>> => {
        if (r.isErr()) return err(r.error);
        return await f(r.value);
      }),
    );
  }

  mapErr<F>(f: (error: E) => F): AsyncResult<T, F> {
    return new AsyncResult<T, F>(this.promise.then((r) => r.mapErr(f)));
  }

  tap(f: (value: T) => void | Promise<void>): AsyncResult<T, E> {
    return new AsyncResult<T, E>(
      this.promise.then(async (r) => {
        if (r.isOk()) await f(r.value);
        return r;
      }),
    );
  }

  recover<E2>(f: (error: E) => Awaitable<Result<T, E2>>): AsyncResult<T, E2> {
    return new AsyncResult<T, E2>(
      this.promise.then(async (r): Promise<Result<T, E2>> => {
        if (r.isErr()) return await f(r.error);
        return ok(r.value);
      }),
    );
  }

  async match<R>(handlers: { ok: (value: T) => R; err: (error: E) => R }): Promise<R> {
    return (await this.promise).match(handlers);
  }

  then<R1 = Result<T, E>, R2 = never>(
    onfulfilled?: ((value: Result<T, E>) => Awaitable<R1>) | null,
    onrejected?: ((reason: unknown) => Awaitable<R2>) | null,
  ): PromiseLike<R1 | R2> {
    return this.promise.then(onfulfilled, onrejected);
  }
}
