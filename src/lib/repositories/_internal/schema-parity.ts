/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { Prisma } from '@prisma/client';
import { Schema, SchemaType } from 'mongoose';

/**
 * One stored field, in words both libraries can be described in: what is
 * stored under `path`, whether it is a list, whether a write must give it,
 * and what is stored when a write does not (`now`, `updatedAt`, `auto` or a
 * value). An embedded document lists its own `fields`.
 */
export interface FieldDescription {
  path: string;
  type: string;
  list: boolean;
  required: boolean;
  default?: unknown;
  values?: string[];
  fields?: FieldDescription[];
}

type PrismaField = Prisma.DMMF.Field;

const byPath = (left: FieldDescription, right: FieldDescription): number =>
  left.path.localeCompare(right.path);

/** The Mongoose type a Prisma scalar is stored as. */
const SCALAR_TYPE = new Map<string, string>([
  ['String', 'String'],
  ['Boolean', 'Boolean'],
  ['Int', 'Int64'],
  ['BigInt', 'BigInt'],
  ['Float', 'Double'],
  ['DateTime', 'Date'],
  ['Json', 'Mixed'],
]);

const prismaDefault = ({ isUpdatedAt, default: given }: PrismaField): unknown => {
  if (isUpdatedAt) return 'updatedAt';
  if (typeof given === 'object' && given !== null && 'name' in given) return given.name;
  return given;
};

const prismaType = ({ kind, type, nativeType }: PrismaField): string => {
  if (kind === 'enum') return 'String';
  if (kind === 'object') return 'Embedded';
  if (nativeType?.[0] === 'ObjectId') return 'ObjectId';
  return SCALAR_TYPE.get(type) ?? `unknown Prisma type ${type}`;
};

const describePrismaField = (field: PrismaField): FieldDescription => {
  const { datamodel } = Prisma.dmmf;
  const values = datamodel.enums
    .find(({ name }) => field.kind === 'enum' && name === field.type)
    ?.values.map(({ name }) => name)
    .sort();
  const composite = datamodel.types.find(
    ({ name }) => field.kind === 'object' && name === field.type
  );
  const fallback = prismaDefault(field);
  return {
    path: field.dbName ?? field.name,
    type: prismaType(field),
    list: field.isList,
    required: field.isRequired && !field.isList,
    ...(fallback === undefined ? {} : { default: fallback }),
    ...(values ? { values } : {}),
    ...(composite ? { fields: composite.fields.map(describePrismaField).sort(byPath) } : {}),
  };
};

/** How Prisma stores one model: its scalar, enum and embedded fields, relations left out. */
export const describePrismaFields = (model: string): FieldDescription[] =>
  (Prisma.dmmf.datamodel.models.find(({ name }) => name === model)?.fields ?? [])
    .filter(({ kind, relationName }) => kind !== 'object' || relationName === undefined)
    .map(describePrismaField)
    .sort(byPath);

/**
 * The name Mongoose gives a schema type's class: `String`, `Int64`,
 * `DocumentArray`… An embedded document's class has none, only the
 * `instance` it gives its paths: `Embedded`.
 */
const schemaName = (type: SchemaType): string => {
  const name: unknown = Reflect.get(type.constructor, 'schemaName');
  return typeof name === 'string' ? name : type.instance;
};

/** The paths the schema's timestamps fill, each with what fills it. */
const timestampPaths = (schema: Schema): Map<string, string> => {
  const option: unknown = schema.get('timestamps');
  const paths = new Map<string, string>();
  if (typeof option !== 'object' || option === null) return paths;
  for (const kind of ['createdAt', 'updatedAt'] as const) {
    const named: unknown = Reflect.get(option, kind);
    if (named === true) paths.set(kind, kind === 'createdAt' ? 'now' : 'updatedAt');
    if (typeof named === 'string') paths.set(named, kind === 'createdAt' ? 'now' : 'updatedAt');
  }
  return paths;
};

const mongooseDefault = (
  path: string,
  type: SchemaType,
  timestamps: Map<string, string>
): unknown => {
  const stamped = timestamps.get(path);
  if (stamped) return stamped;
  if (path === '_id' && Reflect.get(type.options, 'auto') === true) return 'auto';
  const given: unknown = Reflect.get(type, 'defaultValue');
  if (given === Date.now) return 'now';
  return given;
};

/** A list's element: its schema type, or the schema of the documents it holds. */
const elementOf = (type: SchemaType): SchemaType | undefined => {
  const element: unknown = Reflect.get(type, 'embeddedSchemaType');
  return element instanceof SchemaType ? element : undefined;
};

const enumValues = (type: SchemaType | undefined): string[] | undefined => {
  const values: unknown = type ? Reflect.get(type, 'enumValues') : undefined;
  return Array.isArray(values) && values.length > 0 ? values.map(String).sort() : undefined;
};

/** The type a path stores: `Embedded` for documents, else its own or its element's. */
const storedType = (path: string, element: SchemaType | undefined, embedded: boolean): string => {
  if (embedded) return 'Embedded';
  return element ? schemaName(element) : `unknown element of ${path}`;
};

const describeMongoosePath = (
  path: string,
  type: SchemaType,
  timestamps: Map<string, string>
): FieldDescription => {
  const name = schemaName(type);
  const list = name === 'Array' || name === 'DocumentArray';
  const element = list ? elementOf(type) : type;
  const nested: unknown = Reflect.get(type, 'schema');
  const embedded = name === 'DocumentArray' || name === 'Embedded';
  const fallback = mongooseDefault(path, type, timestamps);
  const values = enumValues(element);
  return {
    path,
    type: storedType(path, element, embedded),
    list,
    // Mongoose gives every document an `_id`, without marking the path required.
    required: path === '_id' || type.isRequired === true,
    ...(fallback === undefined ? {} : { default: fallback }),
    ...(values ? { values } : {}),
    ...(embedded && nested instanceof Schema ? { fields: describeMongoosePaths(nested) } : {}),
  };
};

/** How a Mongoose schema stores its documents, in the same words as {@link describePrismaFields}. */
export const describeMongoosePaths = (schema: Schema | undefined): FieldDescription[] => {
  if (!schema) return [];
  const timestamps = timestampPaths(schema);
  const fields: FieldDescription[] = [];
  schema.eachPath((path, type) => {
    fields.push(describeMongoosePath(path, type, timestamps));
  });
  return fields.sort(byPath);
};
