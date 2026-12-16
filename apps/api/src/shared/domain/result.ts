/** Railway-oriented result kernel. Expected failures are values, bugs stay exceptions. */

export class Ok<T, E = never> {
  constructor(readonly value: T) {}

  isOk(): this is Ok<T, E> {
    return true;
  }

  isErr(): this is Err<E, T> {
    return false;
  }

  map<U>(f: (value: T) => U): Result<U, E> {
    return new Ok<U, E>(f(this.value));
  }

  flatMap<U, E2>(f: (value: T) => Result<U, E2>): Result<U, E | E2> {
    return f(this.value);
  }

  mapErr<F>(_f: (error: E) => F): Result<T, F> {
    return new Ok<T, F>(this.value);
  }

  tap(f: (value: T) => void): Result<T, E> {
    f(this.value);
    return this;
  }

  match<R>(handlers: { ok: (value: T) => R; err: (error: E) => R }): R {
    return handlers.ok(this.value);
  }
}

export class Err<E, T = never> {
  constructor(readonly error: E) {}

  isOk(): this is Ok<T, E> {
    return false;
  }

  isErr(): this is Err<E, T> {
    return true;
  }

  map<U>(_f: (value: T) => U): Result<U, E> {
    return new Err<E, U>(this.error);
  }

  flatMap<U, E2>(_f: (value: T) => Result<U, E2>): Result<U, E | E2> {
    return new Err<E | E2, U>(this.error);
  }

  mapErr<F>(f: (error: E) => F): Result<T, F> {
    return new Err<F, T>(f(this.error));
  }

  tap(_f: (value: T) => void): Result<T, E> {
    return this;
  }

  match<R>(handlers: { ok: (value: T) => R; err: (error: E) => R }): R {
    return handlers.err(this.error);
  }
}

export type Result<T, E> = Ok<T, E> | Err<E, T>;

export function ok<T, E = never>(value: T): Result<T, E> & Ok<T, E> {
  return new Ok<T, E>(value);
}

export function err<E, T = never>(error: E): Result<T, E> & Err<E, T> {
  return new Err<E, T>(error);
}

/** Collects every Ok value, or returns the first Err. */
export function all<T, E>(results: readonly Result<T, E>[]): Result<T[], E> {
  const values: T[] = [];
  for (const result of results) {
    if (result.isErr()) return new Err<E, T[]>(result.error);
    values.push(result.value);
  }
  return new Ok<T[], E>(values);
}

/** Bridges code that throws into the Result world. */
export function fromThrowable<T, E>(fn: () => T, mapError: (cause: unknown) => E): Result<T, E> {
  try {
    return new Ok<T, E>(fn());
  } catch (cause) {
    return new Err<E, T>(mapError(cause));
  }
}
