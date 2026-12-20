/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { AssertExact } from './drift';
import type { MODEL_DEFINITIONS, ModelKey, StoredRow } from '@fakefour/data-models';
import type { Prisma } from '@prisma/client';
import type { Types } from '@prisma/client/runtime/library';

/**
 * Binds every Mongoose schema to the row Prisma reads for the same model, at
 * compile time. The hand-written domain types are already held to Prisma's
 * rows by the repositories' drift guards, so through this a schema that
 * drifts from them fails `pnpm run typecheck` until Prisma is removed (#985);
 * each repository's guard moves onto `StoredRow` as its group switches.
 */

/** The row Prisma reads for a model, embedded documents included. */
type DefaultRow<K extends ModelKey> = Types.Result.DefaultSelection<
  Prisma.TypeMap['model'][Capitalize<K>]['payload']
>;

/**
 * The row Prisma reads for a model, by the name the application calls it.
 * Prisma reads an Authenticator's `_id` as `credentialID`; a `StoredRow`
 * reads every `_id` as `id`. No application code reads the model.
 */
type PrismaRow<K extends ModelKey> = K extends 'authenticator'
  ? Omit<DefaultRow<'authenticator'>, 'credentialID'> & {
      id: DefaultRow<'authenticator'>['credentialID'];
    }
  : DefaultRow<K>;

/** The models whose schema does not give Prisma's row. */
type Drifted = {
  [K in ModelKey]: [AssertExact<StoredRow<(typeof MODEL_DEFINITIONS)[K]>, PrismaRow<K>>] extends [
    never,
  ]
    ? K
    : never;
}[ModelKey];

/** Names each drifted model in the error when one exists. */
export const noSchemaDrift: [Drifted] extends [never] ? true : Drifted = true;
