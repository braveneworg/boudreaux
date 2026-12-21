/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import mongoose, { Schema, type Document, type SchemaDefinition } from 'mongoose';

/**
 * Text in any bundle that holds this package; CI fails when the browser
 * bundle holds it (`scripts/check-browser-bundle.ts`). It sits in the error
 * the Int64 type throws: registering that type with Mongoose is a side
 * effect, so no bundler drops it from a chunk that holds the package.
 */
export const SERVER_ONLY_MARKER = '@fakefour/data-models is server-only';

/**
 * A whole number stored as a 64-bit integer, which is how Prisma stores an
 * `Int`; Mongoose's `Number` would store a small one as a 32-bit integer.
 * It casts to a `bigint`, which the driver stores as one, refuses a fraction,
 * and reads back as a `number` through `lean()`. A hydrated document holds
 * the `bigint`, so repositories read with `lean()`. The driver's own `Long`
 * would not do: it is an object, and Mongoose's update validation takes it
 * apart and finds the number missing.
 */
class Int64Type extends Schema.Types.Number {
  cast(value: unknown, doc?: Document, init?: boolean): unknown {
    const cast: unknown = super.cast(value, doc, init);
    if (typeof cast !== 'number') return cast;
    if (!Number.isSafeInteger(cast)) {
      throw new TypeError(`Not a whole number: ${String(value)} (${SERVER_ONLY_MARKER})`);
    }
    return BigInt(cast);
  }

  checkRequired(value: unknown): boolean {
    return typeof value === 'bigint';
  }
}
Reflect.set(Int64Type, 'schemaName', 'Int64');
Reflect.set(Schema.Types, 'Int64', Int64Type);

/**
 * Mongoose's own `required` refuses an empty string, which Prisma stores. A
 * required string here only has to be present.
 */
Schema.Types.String.checkRequired((value: unknown) => typeof value === 'string');

/**
 * An update is held to the schema as a create is: a word outside a field's
 * list, or nothing for a required field, is refused. Mongoose checks only new
 * documents unless told otherwise, and takes this setting for all models at
 * once, not on a schema. Whoever defines a model loads this file, so there is
 * no connection it misses.
 */
mongoose.set('runValidators', true);

// Safe: `Int64Type` extends `Schema.Types.Number`, and casting it to that
// class is what makes Mongoose infer `number` for its paths.
export const Int64 = Int64Type as typeof Schema.Types.Number;
export const { BigInt: BigInt64, Double, Mixed, ObjectId } = Schema.Types;

/** One index: its name, its keys in order, and whether it is unique. */
export interface IndexSpec {
  name: string;
  key: Readonly<Record<string, 1 | -1>>;
  unique: boolean;
}

/** An index to declare: its keys in order, and whether it is unique. */
type IndexEntry = Omit<IndexSpec, 'name'>;

/** An index on these keys, in this order. */
export const index = (key: IndexEntry['key']): IndexEntry => ({ key, unique: false });

/** A unique index on these keys, in this order. */
export const unique = (key: IndexEntry['key']): IndexEntry => ({ key, unique: true });

/** Which of `createdAt` and `updatedAt` the model stamps on its own. */
interface Timestamps {
  createdAt: boolean;
  updatedAt: boolean;
}

/** A model: its name, the collection it is stored in, its schema and its indexes. */
export interface ModelDefinition<D extends SchemaDefinition = SchemaDefinition> {
  name: string;
  collection: string;
  definition: D;
  schema: Schema;
  indexes: readonly IndexSpec[];
}

/** What a model stamps on its own, and its indexes; neither by default. */
interface ModelOptions {
  timestamps?: Timestamps;
  indexes?: readonly IndexEntry[];
}

/**
 * Define a model the way every one is defined (ADR-0036): stored in
 * `collection`, a readable plural, no `__v`, an unknown field in a filter or a
 * write refused (`id` too: a chosen id is written as `_id`), and no index or
 * collection made on connect, which is the index script's job. Each index is
 * named after the model and its stored keys: `<Model>_<keys>_idx`, or `_key`
 * when unique.
 */
export const defineModel = <const D extends SchemaDefinition>(
  name: string,
  collection: string,
  definition: D,
  { timestamps = { createdAt: false, updatedAt: false }, indexes = [] }: ModelOptions = {}
): ModelDefinition<D> => {
  const schema = new Schema(definition, {
    collection,
    // Without this, Mongoose's `id` getter lets a write of `id` through and drops it.
    id: false,
    versionKey: false,
    // Mongoose drops an empty object from a JSON field otherwise; Prisma stored it.
    minimize: false,
    autoIndex: false,
    autoCreate: false,
    strict: 'throw',
    strictQuery: 'throw',
    timestamps,
  });
  const specs = indexes.map(({ key, unique: isUnique }) => ({
    name: `${name}_${Object.keys(key).join('_')}_${isUnique ? 'key' : 'idx'}`,
    key,
    unique: isUnique,
  }));
  for (const { name: indexName, key, unique: isUnique } of specs) {
    schema.index(key, { name: indexName, ...(isUnique ? { unique: true } : {}) });
  }
  return { name, collection, definition, schema, indexes: specs };
};

/** Both timestamps stamped, as Prisma's `@default(now())` and `@updatedAt` do. */
export const CREATED_AND_UPDATED: Timestamps = { createdAt: true, updatedAt: true };
/** Only `createdAt` stamped. */
export const CREATED: Timestamps = { createdAt: true, updatedAt: false };
/** Only `updatedAt` stamped. */
export const UPDATED: Timestamps = { createdAt: false, updatedAt: true };
