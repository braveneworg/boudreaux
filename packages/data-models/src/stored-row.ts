/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { EmbeddedSchema } from './fields';
import type { BigInt64, Double, Int64, Mixed, ModelDefinition, ObjectId } from './kit';

/** A value stored as JSON: what a `Mixed` field holds. */
export type JsonValue = string | number | boolean | JsonObject | JsonArray | null;
export type JsonArray = JsonValue[];
export interface JsonObject {
  [key: string]: JsonValue | undefined;
}

/**
 * The value one stored type is read as. The checks run in this order
 * because Mongoose's schema types are classes compared by shape.
 */
type Value<T> =
  T extends EmbeddedSchema<infer D>
    ? RowOf<D>
    : T extends typeof ObjectId
      ? string
      : T extends typeof Mixed
        ? JsonValue
        : T extends typeof BigInt64
          ? bigint
          : T extends typeof Double | typeof Int64
            ? number
            : T extends StringConstructor
              ? string
              : T extends BooleanConstructor
                ? boolean
                : T extends DateConstructor
                  ? Date
                  : never;

/** One element of a list: one of its words, or a value. */
type ListElement<E> = E extends { readonly enum: ReadonlyArray<infer W> } ? W : Value<E>;

/** A field that is not a list: `null` unless it is required. */
type Single<F, V> = F extends { readonly required: true } ? V : V | null;

/** One field, as `fields.ts` declares them: a list is always a list, read as `[]` when absent. */
type Field<F> = F extends { readonly type: readonly [infer E] }
  ? Array<ListElement<E>>
  : F extends { readonly enum: ReadonlyArray<infer W> }
    ? Single<F, W>
    : F extends { readonly type: infer T }
      ? Single<F, Value<T>>
      : never;

/** Every field of a definition, present. */
type RowOf<D> = { -readonly [K in keyof D]-?: Field<D[K]> };

/**
 * The row a model's documents are read as: the id as text, ids as text, an
 * absent optional field as `null` and an absent list as `[]`. It is what the
 * hand-written domain types and, while Prisma is present, Prisma's own rows
 * are held to.
 */
export type StoredRow<M extends ModelDefinition> = { id: string } & RowOf<
  Omit<M['definition'], '_id'>
>;
