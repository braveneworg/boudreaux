/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { MongoServerError } from 'mongodb';
import { Error as MongooseError } from 'mongoose';

import { DataError } from '@/lib/types/domain/errors';

import { repository } from './repository';

import type { ClientSession } from 'mongoose';

interface Row {
  id: string;
  name: string;
  hidden: boolean;
}

const ROW: Row = { id: 'a'.repeat(24), name: 'Ceschi', hidden: false };

const duplicateKey = (): MongoServerError =>
  new MongoServerError({ code: 11000, errmsg: 'E11000 index: Artist_slug_key dup key' });

/** The members of a sample repository, as an author would write them. */
const members = {
  findById: async (id: string): Promise<Row | null> => (id === ROW.id ? ROW : null),
  search: async (text: string, take?: number): Promise<Row[]> =>
    [ROW].filter(({ name }) => name.includes(text)).slice(0, take),
  pick: async <F extends keyof Row>(id: string, fields: readonly F[]): Promise<Pick<Row, F>> =>
    // Safe: the entries kept are exactly the fields asked for.
    Object.fromEntries(
      Object.entries({ ...ROW, id }).filter(([key]) => fields.some((field) => field === key))
    ) as Pick<Row, F>,
};

const declared = repository(members);

// ── Compile-time cases ──────────────────────────────────────────────────────
// `pnpm run typecheck` reads spec files too (`**/*.ts` in `tsconfig.json`),
// and each constant below fails it when its type is not the value it is
// given: the form the drift guards use (`@/lib/types/assert`), which needs no
// suppression comment. The refusals are asked of `repository` itself, through
// its parameter type.

/** `true` only for one and the same type, `readonly` and `?` marks included. */
type Same<A, B> =
  (<G>() => G extends A ? 1 : 2) extends <G>() => G extends B ? 1 : 2 ? true : false;

/** What `repository()` accepts when nothing is said about the members. */
type AnyMembers = Parameters<typeof repository>[0];

/** Whether `repository()` takes members of this type: whether a call with them compiles. */
type Takes<T extends AnyMembers> = [T] extends [Parameters<typeof repository<T>>[0]] ? true : false;

/** The sample repository's interface, written out by hand. */
interface Expected {
  readonly findById: (id: string) => Promise<Row | null>;
  readonly search: (text: string, take?: number) => Promise<Row[]>;
  readonly pick: <F extends keyof Row>(id: string, fields: readonly F[]) => Promise<Pick<Row, F>>;
}

const _keepsEveryMemberType: Same<typeof declared, Expected> = true;
const _keepsAGenericMember: Same<
  ReturnType<typeof declared.pick<'name'>>,
  Promise<Pick<Row, 'name'>>
> = true;
const _keepsAnOptionalParameter: Same<
  Parameters<typeof declared.search>,
  [text: string, take?: number]
> = true;
const _refusesAWrongArgument: [id: number] extends Parameters<typeof declared.findById>
  ? true
  : false = false;
const _membersAreReadOnly: Same<typeof declared, { -readonly [K in keyof Expected]: Expected[K] }> =
  false;

const _takesSessionFreeAsyncMembers: Takes<typeof members> = true;
const _refusesARequiredSession: Takes<{
  rename: (id: string, session: ClientSession) => Promise<void>;
}> = false;
const _refusesAnOptionalSession: Takes<{
  rename: (id: string, session?: ClientSession) => Promise<void>;
}> = false;
const _refusesASynchronousMember: [{ count: () => number }] extends [AnyMembers] ? true : false =
  false;

// ── Run-time cases ──────────────────────────────────────────────────────────

describe('repository', () => {
  it('keeps the member names', () => {
    expect(Object.keys(declared)).toEqual(['findById', 'search', 'pick']);
  });

  it('hands a member its arguments and answers what it answers, untouched', async () => {
    const received: unknown[][] = [];
    const { find } = repository({
      find: async (id: string, take?: number): Promise<Row> => {
        received.push([id, take]);
        return ROW;
      },
    });

    await expect(find(ROW.id, 3)).resolves.toBe(ROW);
    expect(received).toEqual([[ROW.id, 3]]);
  });

  it('has a driver’s error leave as a DataError with its code, the error as its cause', async () => {
    const duplicate = duplicateKey();
    const { create } = repository({ create: (): Promise<Row> => Promise.reject(duplicate) });

    await expect(create()).rejects.toMatchObject({
      name: 'DataError',
      code: 'DUPLICATE',
      message: 'Duplicate key on Artist_slug_key',
      cause: duplicate,
    });
  });

  it('translates every member, not only the first', async () => {
    const { first, second } = repository({
      first: (): Promise<void> => Promise.reject(duplicateKey()),
      second: (): Promise<void> =>
        Promise.reject(new MongooseError.DocumentNotFoundError('No document found')),
    });

    await expect(first()).rejects.toMatchObject({ name: 'DataError', code: 'DUPLICATE' });
    await expect(second()).rejects.toMatchObject({ name: 'DataError', code: 'NOT_FOUND' });
  });

  it('lets a DataError a member raises through as the same error', async () => {
    const refused = new DataError('VALIDATION', 'A release still links to this url');
    const { remove } = repository({ remove: (): Promise<void> => Promise.reject(refused) });

    await expect(remove()).rejects.toBe(refused);
  });

  it('has a rejection that is no Error leave as an UNKNOWN DataError', async () => {
    const { read } = repository({ read: (): Promise<void> => Promise.reject('gone') });

    await expect(read()).rejects.toMatchObject({
      name: 'DataError',
      code: 'UNKNOWN',
      cause: 'gone',
    });
  });

  it('translates an error thrown before the member answers a promise', async () => {
    const { read } = repository({
      read: (): Promise<void> => {
        throw duplicateKey();
      },
    });

    await expect(read()).rejects.toMatchObject({ name: 'DataError', code: 'DUPLICATE' });
  });
});
