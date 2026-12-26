/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { Double, Long } from 'mongodb';
import { Schema, SchemaType, Types } from 'mongoose';

import { MODEL_DEFINITIONS, modelNameOf, type ModelKey } from './registry';

import type { StoredRow } from './stored-row';

/**
 * The row a model's documents are read as (ADR-0036), and what the
 * hand-written domain types are held to. `lean()` hands back what is
 * stored; these turn it into that row. An id reads as text, a 64-bit
 * integer or a decimal as a number, a big integer as a `bigint`, an absent
 * optional field as `null` and an absent list as `[]`. A stored field the
 * schema no longer names is left out.
 */
export type Row<K extends ModelKey> = StoredRow<(typeof MODEL_DEFINITIONS)[K]>;

type Decode = (stored: unknown) => unknown;

/** How one field of a row is read: the name it is stored under, and how. */
interface FieldReader {
  stored: string;
  decode: Decode;
}

const isAbsent = (stored: unknown): stored is null | undefined =>
  stored === null || stored === undefined;

const asText: Decode = (stored) =>
  stored instanceof Types.ObjectId ? stored.toHexString() : stored;

const asNumber: Decode = (stored) => {
  if (stored instanceof Long) return stored.toNumber();
  if (typeof stored === 'bigint') return Number(stored);
  return stored instanceof Double ? stored.valueOf() : stored;
};

const asBigInt: Decode = (stored) => {
  if (stored instanceof Long) return BigInt(stored.toString());
  return typeof stored === 'number' ? BigInt(stored) : stored;
};

const asStored: Decode = (stored) => stored;

/** The name of a schema type's class; an embedded document's has none, only its `instance`. */
const schemaNameOf = (type: SchemaType): string => {
  const name: unknown = Reflect.get(type.constructor, 'schemaName');
  return typeof name === 'string' ? name : type.instance;
};

const SCALAR_DECODERS = new Map<string, Decode>([
  ['ObjectId', asText],
  ['BigInt', asBigInt],
  ['Int64', asNumber],
  ['Double', asNumber],
  ['Number', asNumber],
]);

const scalarDecoder = (type: SchemaType | undefined): Decode =>
  (type && SCALAR_DECODERS.get(schemaNameOf(type))) ?? asStored;

const nullable =
  (decode: Decode): Decode =>
  (stored) =>
    isAbsent(stored) ? null : decode(stored);

const listOf =
  (decode: Decode): Decode =>
  (stored) =>
    Array.isArray(stored) ? stored.map(decode) : [];

/**
 * A field read as its schema's fixed default when a required field has none
 * in the document: one written before the field existed. An
 * absent optional field stays null, whatever its default. A default made at
 * the write, such as the time, is not a reading.
 */
const filledIn = (type: SchemaType, decode: Decode): Decode => {
  const { required, default: value }: { required?: unknown; default?: unknown } = type.options;
  if (!required || value === undefined || typeof value === 'function') return decode;
  return (stored) => (stored === undefined ? value : decode(stored));
};

const readers = new WeakMap<Schema, Map<string, FieldReader>>();

/** The schema a path holds documents of, when it holds any. */
const nestedSchema = (type: SchemaType): Schema | undefined => {
  const nested: unknown = Reflect.get(type, 'schema');
  return nested instanceof Schema ? nested : undefined;
};

/** A list's element type. */
const elementOf = (type: SchemaType): SchemaType | undefined => {
  const element: unknown = Reflect.get(type, 'embeddedSchemaType');
  return element instanceof SchemaType ? element : undefined;
};

/** How an embedded document is read: each of its fields, by its own schema. */
const documentDecoder =
  (schema: Schema): Decode =>
  (stored) =>
    typeof stored === 'object' && stored !== null ? readFields(stored, readersOf(schema)) : stored;

const decoderOf = (type: SchemaType): Decode => {
  const name = schemaNameOf(type);
  const nested = nestedSchema(type);
  if (name === 'DocumentArray' && nested) return listOf(documentDecoder(nested));
  if (name === 'Embedded' && nested) return nullable(documentDecoder(nested));
  if (name === 'Array') return listOf(scalarDecoder(elementOf(type)));
  return nullable(scalarDecoder(type));
};

/** How each field of a schema's row is read, by the name the row gives it. */
const readersOf = (schema: Schema): Map<string, FieldReader> => {
  const known = readers.get(schema);
  if (known) return known;
  const made = new Map<string, FieldReader>();
  schema.eachPath((path, type) => {
    made.set(path === '_id' ? 'id' : path, {
      stored: path,
      decode: filledIn(type, decoderOf(type)),
    });
  });
  readers.set(schema, made);
  return made;
};

const readFields = (
  document: object,
  fields: Iterable<[string, FieldReader]>
): Record<string, unknown> =>
  Object.fromEntries(
    [...fields].map(([name, { stored, decode }]) => [name, decode(Reflect.get(document, stored))])
  );

const storedDocument = (model: ModelKey, document: unknown): object => {
  if (typeof document !== 'object' || document === null) {
    throw new TypeError(`Not a stored ${modelNameOf(model)}`);
  }
  return document;
};

const schemaOf = (model: ModelKey): Schema => Reflect.get(MODEL_DEFINITIONS, model).schema;

/**
 * A document `lean()` read, as its model's row. It needs no connection:
 * the schema it reads by is the model's own.
 *
 * @throws TypeError when `document` is not an object.
 */
export const toRow = <K extends ModelKey>(model: K, document: unknown): Row<K> =>
  // Safe: every field is read through its own schema path, and `Row<K>` is
  // worked out from that same schema.
  readFields(storedDocument(model, document), readersOf(schemaOf(model))) as Row<K>;

/**
 * A document `lean()` read with a projection, as the fields of its row
 * asked for. A field the schema does not name is left out.
 *
 * @throws TypeError when `document` is not an object.
 */
export const toPartialRow = <K extends ModelKey, F extends keyof Row<K> & string>(
  model: K,
  document: unknown,
  fields: readonly F[]
): Pick<Row<K>, F> => {
  const all = readersOf(schemaOf(model));
  const asked = fields.flatMap((field): Array<[string, FieldReader]> => {
    const reader = all.get(field);
    return reader ? [[field, reader]] : [];
  });
  // Safe: as in `toRow`, for the fields named.
  return readFields(storedDocument(model, document), asked) as Pick<Row<K>, F>;
};

/** The projection that reads these fields of a row: each by the name it is stored under. */
export const projectionOf = (fields: readonly string[]): Record<string, 1> =>
  Object.fromEntries(fields.map((field) => [field === 'id' ? '_id' : field, 1]));
