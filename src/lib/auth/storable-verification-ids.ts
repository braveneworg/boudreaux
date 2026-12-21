/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { createHash } from 'node:crypto';

import type { prismaAdapter } from 'better-auth/adapters/prisma';

/** What `prismaAdapter` answers: given the options, the adapter. */
type AdapterBuilder = ReturnType<typeof prismaAdapter>;

const OBJECT_ID = /^[0-9a-f]{24}$/i;

/** The id itself when MongoDB can hold it as an ObjectId, else the start of its SHA-256. */
const storableId = (id: string): string =>
  OBJECT_ID.test(id) ? id : createHash('sha256').update(id).digest('hex').slice(0, 24);

/** The row's own id, storable; nothing for a row that names none. */
const storableIdOf = (row: object): { id?: string } =>
  'id' in row && typeof row.id === 'string' ? { id: storableId(row.id) } : {};

/**
 * Make a Prisma adapter accept the ids better-auth gives a verification.
 *
 * Before it signs in someone whose email is not verified yet, better-auth
 * stores a verification under an id of its own, 43 characters long, so that
 * only one request at a time does the work. `Verification.id` is an ObjectId,
 * and Prisma refuses anything else, so every such magic link failed: each
 * signup by email, and each guest buyer. The same id always gives the same
 * stored id, so two requests at once still meet on one row.
 *
 * The adapter is changed in place, not copied: better-auth keeps its startup
 * schema check in a map keyed by the adapter object.
 */
export const withStorableVerificationIds =
  (build: AdapterBuilder): AdapterBuilder =>
  (options) => {
    const adapter = build(options);
    const { create, findOne } = adapter;
    const storable: Pick<typeof adapter, 'create' | 'findOne'> = {
      create: async (input) =>
        create(
          input.model === 'verification'
            ? { ...input, data: { ...input.data, ...storableIdOf(input.data) } }
            : input
        ),
      findOne: async (query) =>
        findOne(
          query.model === 'verification'
            ? {
                ...query,
                where: query.where.map((clause) =>
                  clause.field === 'id' && typeof clause.value === 'string'
                    ? { ...clause, value: storableId(clause.value) }
                    : clause
                ),
              }
            : query
        ),
    };
    return Object.assign(adapter, storable);
  };
