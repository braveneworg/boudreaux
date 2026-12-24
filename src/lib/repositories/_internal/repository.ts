/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { toDataError } from './map-mongo-error';

import type { ClientSession } from 'mongoose';

/**
 * The edge of a repository (ADR-0037): the one seam where what Mongoose and
 * the MongoDB driver throw is translated into a `DataError`. A repository is
 * declared through {@link repository}, so its interface is its members and
 * every one of them is translated; the implementation below them translates
 * nothing, inside a transaction or outside one.
 */

/** A member of a repository: asynchronous, whatever it takes and answers. */
type Member = (...args: never[]) => Promise<unknown>;

/**
 * A member's own type, or the reason it is refused. A member that takes a
 * session would run inside its caller's transaction, where a translated
 * error hides the label the transaction's retry reads
 * (`docs/lessons/mongo/an-aborted-commit-is-a-write-conflict-too.md`).
 */
type SessionFree<F extends Member> = [Extract<Parameters<F>[number], ClientSession>] extends [never]
  ? F
  : 'A repository member takes no session: its transaction starts and ends inside it';

/** The members as given, each one checked by {@link SessionFree}. */
type Declared<T extends Record<string, Member>> = { readonly [K in keyof T]: SessionFree<T[K]> };

/** The member, with whatever it throws or rejects with translated. */
const translated =
  (member: Member): Member =>
  async (...args) => {
    try {
      return await member(...args);
    } catch (error) {
      throw toDataError(error);
    }
  };

/**
 * Declare a repository: the object the layers above call.
 *
 * @param members - The repository's entry points, by name. Each is
 *   asynchronous and takes no Mongoose session, required or optional: a
 *   member's transaction starts and ends inside it. Either mistake fails
 *   `pnpm run typecheck`.
 * @returns The same members under the same names and types, read-only.
 *   Each answers what the member answers. A failure leaves as a
 *   `DataError`: the driver's or Mongoose's error translated by
 *   `toDataError`, and a `DataError` the member raised as it is.
 */
export const repository = <T extends Record<string, Member>>(
  members: T & Declared<T>
): Readonly<T> =>
  // Safe: each entry keeps its name, and `translated` keeps a member's
  // parameters and its answer.
  Object.fromEntries(
    Object.entries<Member>(members).map(([name, member]) => [name, translated(member)])
  ) as unknown as Readonly<T>;
