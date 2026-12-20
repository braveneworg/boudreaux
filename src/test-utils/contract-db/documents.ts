/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { Double, Long, ObjectId, type Document, type Filter, type WithId } from 'mongodb';

import { STORED_SHAPES } from './stored-shapes';

import type { ContractModel, StoredRows } from './stored-rows';

type Shapes = typeof STORED_SHAPES;

type ListField<T> = {
  [K in keyof T]-?: T[K] extends readonly unknown[] ? K : never;
}[keyof T];

type NullableField<T> = { [K in keyof T]-?: null extends T[K] ? K : never }[keyof T];

type StampedField<M extends ContractModel> =
  | (Shapes[M] extends { defaults: infer D } ? keyof D : never)
  | (Shapes[M] extends { timestamps: ReadonlyArray<infer F extends string> } ? F : never);

/**
 * The fields of a row to seed. A field the model stamps, or that may be
 * absent, can be left out. One named as `undefined` is not stored at all,
 * even where the model has a default: that is how a document written before
 * the field existed is seeded.
 */
export type SeedRow<M extends ContractModel> = Partial<Omit<StoredRows[M], 'id'>> &
  Omit<
    StoredRows[M],
    'id' | ListField<StoredRows[M]> | NullableField<StoredRows[M]> | StampedField<M>
  >;

/** Which rows to reach: each named field equals a value, one of several, or starts with a text. */
export type RowMatch<M extends ContractModel> = {
  [K in keyof StoredRows[M]]?:
    StoredRows[M][K] | ReadonlyArray<StoredRows[M][K]> | { startsWith: string };
};

/** A field a read can ask for. A list may be absent, which its row type cannot say. */
export type ReadableField<M extends ContractModel> = Exclude<
  keyof StoredRows[M],
  ListField<StoredRows[M]>
>;

/** A shape with its field names widened, to look a name up in. */
interface FieldLists {
  objectIds: readonly string[];
  textId?: string;
  timestamps?: readonly string[];
  defaults?: object;
  doubles?: readonly string[];
  bigints?: readonly string[];
}

/** How a model is stored, its field names widened. */
export const shapeOf = (model: ContractModel): FieldLists => Reflect.get(STORED_SHAPES, model);

const REGEX_SYNTAX = /[.*+?^${}()|[\]\\]/g;

/** The name a field is stored under: an id is `_id`, by either of its names. */
const storedNameOf = (model: ContractModel, field: string): string =>
  field === 'id' || field === shapeOf(model).textId ? '_id' : field;

/** A field's value as the database holds it. */
const encode = (model: ContractModel, field: string, value: unknown): unknown => {
  const { objectIds, textId, doubles } = shapeOf(model);
  const isObjectId = field === 'id' ? !textId : objectIds.includes(field);
  if (typeof value === 'string' && isObjectId) {
    return new ObjectId(value);
  }
  if (typeof value === 'number') {
    return doubles?.includes(field) ? new Double(value) : Long.fromNumber(value);
  }
  return value;
};

/** A stored value as the application reads it: absent is null. */
const decode = (model: ContractModel, field: string, value: unknown): unknown => {
  if (value instanceof ObjectId) return value.toHexString();
  if (value instanceof Long) {
    return shapeOf(model).bigints?.includes(field) ? value.toBigInt() : value.toNumber();
  }
  return value ?? null;
};

/** The document a row is stored as, stamped at `now`. */
export const toDocument = <M extends ContractModel>(
  model: M,
  row: SeedRow<M>,
  now: Date
): Document => {
  const { timestamps = [], defaults } = shapeOf(model);
  const named = {
    ...Object.fromEntries(timestamps.map((field) => [field, now])),
    ...defaults,
    ...row,
  };
  return Object.fromEntries(
    Object.entries(named)
      .filter(([, value]) => value !== undefined)
      .map(([field, value]) => [storedNameOf(model, field), encode(model, field, value)])
  );
};

/** The named fields of a stored document, as the application reads them. */
export const toRow = <M extends ContractModel, F extends ReadableField<M>>(
  model: M,
  document: WithId<Document>,
  fields: readonly F[]
): Pick<StoredRows[M], F> => {
  const stored = new Map<string, unknown>(Object.entries(document));
  // Safe: one entry per field asked for, decoded to what its row type says.
  return Object.fromEntries(
    fields.map((field) => [
      field,
      decode(model, String(field), stored.get(storedNameOf(model, String(field)))),
    ])
  ) as Pick<StoredRows[M], F>;
};

/**
 * The fields a match names, with their values.
 *
 * @throws When it names none, or names one without a value: either would
 * reach rows of other specs.
 */
export const namedFields = <M extends ContractModel>(
  model: M,
  match: RowMatch<M>
): Array<[field: string, value: unknown]> => {
  const named = Object.entries(match);
  if (named.length === 0) {
    throw new Error(`A row match on ${model} names no field, so it would reach every row`);
  }
  const unset = named.find(([, value]) => value === undefined);
  if (unset) {
    throw new Error(`A row match names ${model}.${unset[0]} without a value`);
  }
  return named;
};

const toCondition = (model: ContractModel, field: string, value: unknown): unknown => {
  if (Array.isArray(value)) {
    return { $in: value.map((each) => encode(model, field, each)) };
  }
  if (typeof value === 'object' && value !== null && 'startsWith' in value) {
    return { $regex: `^${String(value.startsWith).replace(REGEX_SYNTAX, '\\$&')}` };
  }
  return encode(model, field, value);
};

/** The filter that reaches the rows a match names. */
export const toFilter = <M extends ContractModel>(model: M, match: RowMatch<M>): Filter<Document> =>
  Object.fromEntries(
    namedFields(model, match).map(([field, value]) => [
      storedNameOf(model, field),
      toCondition(model, field, value),
    ])
  );
