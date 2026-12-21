/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { MODEL_DEFINITIONS, type ModelKey } from '@fakefour/data-models';

import { closeDataConnection, dataModel } from '@/lib/mongoose';
import { shapeOf } from '@/test-utils/contract-db/documents';
import { readRowsThroughLibrary } from '@/test-utils/contract-db/library-transactions';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';
import { STORED_SHAPES } from '@/test-utils/contract-db/stored-shapes';

import { toRow } from './stored-rows';

// Contract: a document read with `lean()` and `toRow` is the row Prisma reads
// for it, for every model, so the repositories can switch without their
// callers seeing a difference. Each sample leaves out every field it may, so
// absent fields are read as Prisma reads them. The models the contract
// helpers have no sample of (verification, smsBlast, siteSettings, …) are
// held to the same rows at compile time only (`stored-row-drift.ts`). Runs
// only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);

/** Every model with a sample, but the one keyed by text, which has a case of its own. */
const MODELS = Object.keys(STORED_SHAPES).filter(
  (key): key is ModelKey & keyof typeof STORED_SHAPES =>
    key in MODEL_DEFINITIONS && key !== 'authenticator'
);

afterAll(async () => {
  await removeSeeded();
  await closeDataConnection();
});

describe('a stored row (Docker Mongo contract)', () => {
  it.each(MODELS)('reads as Prisma reads it: %s', async (model) => {
    const id = await seed(model);

    const [throughPrisma] = await readRowsThroughLibrary(model, { id });
    const stored: unknown = await dataModel(model).findById(id).lean();

    expect(toRow(model, stored)).toEqual({ ...throughPrisma });
  });

  // A document written before the schema gave a field its default has none.
  it.each(MODELS)('reads as Prisma reads it with no defaulted field stored: %s', async (model) => {
    const defaulted = Object.keys(shapeOf(model).defaults ?? {});
    const absent = Object.fromEntries(defaulted.map((field) => [field, undefined]));
    const id = await seed(model, absent);

    const [throughPrisma] = await readRowsThroughLibrary(model, { id });
    const stored: unknown = await dataModel(model).findById(id).lean();

    expect(toRow(model, stored)).toEqual({ ...throughPrisma });
  });

  it('reads as Prisma reads it, with its text id as the id: authenticator', async () => {
    const id = await seed('authenticator');

    const [throughPrisma] = await readRowsThroughLibrary('authenticator', { credentialID: id });
    // Prisma's row has no `id`, only `credentialID`; its declared type says otherwise.
    const { credentialID, ...rest }: Record<string, unknown> = { ...throughPrisma };
    const stored: unknown = await dataModel('authenticator').findById(id).lean();

    expect(toRow('authenticator', stored)).toEqual({ ...rest, id: credentialID });
  });
});
