/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The edge of a repository (ADR-0037): the one seam where what Mongoose and
 * the MongoDB driver throw is translated into a `DataError`. A repository is
 * declared through {@link repository}, so its interface is its methods and
 * every one of them is translated. Behind the edge no query is wrapped, and
 * `runTransaction` lets a failure through as it was thrown. A method that
 * acts on a failure's code before it leaves reads the code through
 * `toDataError` itself. The edge hands on a `DataError` a method raised as
 * it is.
 */

import { toDataError } from './map-mongo-error';

import type { ClientSession } from 'mongoose';

/** A method of a repository: asynchronous, whatever it takes and answers. */
type Method = (...args: never[]) => Promise<unknown>;

/**
 * A method's own type, or the reason it is refused. A method that takes a
 * session would run inside its caller's transaction, where a translated
 * error hides the label the transaction's retry reads
 * (`docs/lessons/mongo/an-aborted-commit-is-a-write-conflict-too.md`).
 */
type SessionFree<F extends Method> = [Extract<Parameters<F>[number], ClientSession>] extends [never]
  ? F
  : 'A repository method takes no session: its transaction starts and ends inside it';

/** The methods as given, each one checked by {@link SessionFree}. */
type Declared<T extends Record<string, Method>> = { readonly [K in keyof T]: SessionFree<T[K]> };

/** The method, with whatever it throws or rejects with translated. */
const translated =
  (method: Method): Method =>
  async (...args) => {
    try {
      return await method(...args);
    } catch (error) {
      throw toDataError(error);
    }
  };

/**
 * Declare a repository: the object the layers above call.
 *
 * @param methods - The repository's methods, by name. Each is
 *   asynchronous and takes no Mongoose session, required or optional: a
 *   method's transaction starts and ends inside it. Either mistake fails
 *   `pnpm run typecheck`.
 * @returns The same methods under the same names and types, read-only to
 *   the type checker: the object is not frozen. Each answers what the
 *   method answers. A failure leaves as a
 *   `DataError`: the driver's or Mongoose's error translated by
 *   `toDataError`, and a `DataError` the method raised as it is.
 */
export const repository = <T extends Record<string, Method>>(
  methods: T & Declared<T>
): Readonly<T> =>
  // Safe: each entry keeps its name, and `translated` keeps a method's
  // parameters and its answer.
  Object.fromEntries(
    Object.entries<Method>(methods).map(([name, method]) => [name, translated(method)])
  ) as unknown as Readonly<T>;
