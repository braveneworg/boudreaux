/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { MODEL_DEFINITIONS } from '@fakefour/data-models';
import { getAuthTables, type BetterAuthDBSchema, type DBFieldAttribute } from 'better-auth/db';
import { Schema } from 'mongoose';

import type { auth as AuthInstance } from './auth';

// better-auth writes through its own MongoDB adapter, past the Mongoose schemas
// that refuse an unknown field, a wrong type or a missing value everywhere else.
// So its tables are held to them here, as the REAL instance declares them: an
// upgrade or a config edit that adds a column, or a schema edit that requires
// one, fails here instead of storing rows nothing else can read.

// setupTests.ts mocks '@/lib/auth' globally (see the note there); this spec
// exercises the real module, so lift that mock for this file.
vi.unmock('./auth');
vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataConnection: vi.fn() }));
vi.mock('@/lib/auth/ban-evasion-hook', () => ({ assertNotBanEvading: vi.fn() }));
vi.mock('@/lib/auth/apple-secret-expiry-monitor', () => ({
  startAppleSecretExpiryMonitor: vi.fn(),
}));
vi.mock('@/lib/auth/user-create-before-hook', () => ({ userCreateBeforeHook: vi.fn() }));
vi.mock('@/lib/email/send-magic-link-email', () => ({ sendMagicLinkEmail: vi.fn() }));
vi.mock('@/lib/repositories/user-repository', () => ({
  UserRepository: { findEmailById: vi.fn() },
}));

/** A stored field, as `packages/data-models` declares one. */
interface SchemaField {
  type: unknown;
  required?: boolean;
  default?: unknown;
}

/** The fields of a collection by name. */
type SchemaFields = Record<string, SchemaField>;

/** The fields each collection is stored with, by the collection's name. */
const SCHEMAS = new Map<string, SchemaFields>(
  Object.values(MODEL_DEFINITIONS).map(({ collection, definition }) => [collection, definition])
);

/** Defaults better-auth stores without declaring them: the admin plugin's create hook sets the role. */
const SET_BY_A_HOOK = ['users.role'];

const TYPES = new Map<unknown, unknown>([
  ['string', String],
  ['boolean', Boolean],
  ['date', Date],
]);

/** The Mongoose type a column has to be stored as. */
const storedType = ({ type, references }: DBFieldAttribute): unknown =>
  references?.field === 'id' ? Schema.Types.ObjectId : TYPES.get(type);

/** Why a column cannot be stored in this field, if it cannot. */
const columnProblem = (column: DBFieldAttribute, field: SchemaField | undefined): string | null => {
  if (!field) return 'is not in the schema';
  if (field.type !== storedType(column)) return 'has another type in the schema';
  if (field.required && !column.required && column.defaultValue === undefined) {
    return 'is required by the schema, and better-auth may leave it out';
  }
  return null;
};

/** Why better-auth would store a row without this field's value, if it would. */
const fieldProblem = (field: SchemaField, column: DBFieldAttribute | undefined): string | null => {
  if (field.required && field.default === undefined && !column) {
    return 'is required by the schema, and better-auth never writes it';
  }
  const isFixed = field.default !== undefined && typeof field.default !== 'function';
  return isFixed && column?.defaultValue !== field.default
    ? 'has a default better-auth does not store'
    : null;
};

/** Every way better-auth's tables and the schemas disagree. */
const problemsOf = (tables: BetterAuthDBSchema, schemas = SCHEMAS): string[] =>
  Object.values(tables).flatMap(({ modelName, fields }) => {
    const schema = schemas.get(modelName);
    if (!schema) return [`${modelName} is no collection of ours`];
    const columns = new Map(
      Object.entries(fields).map(([name, column]) => [column.fieldName ?? name, column])
    );
    const problems = [
      ...[...columns].map(([name, column]) => [
        name,
        columnProblem(column, new Map(Object.entries(schema)).get(name)),
      ]),
      ...Object.entries(schema).map(([name, field]) => [
        name,
        fieldProblem(field, columns.get(name)),
      ]),
    ];
    return problems
      .filter(([, problem]) => problem !== null)
      .map(([name, problem]) => [`${modelName}.${name}`, problem])
      .filter(([path]) => !SET_BY_A_HOOK.includes(String(path)))
      .map(([path, problem]) => `${path} ${problem}`);
  });

describe('better-auth’s tables', () => {
  let tables: BetterAuthDBSchema;

  beforeAll(async () => {
    vi.stubEnv('AUTH_SECRET', `test-secret-${'x'.repeat(32)}`);
    vi.stubEnv('AUTH_URL', 'http://localhost:3000');
    const { auth }: { auth: typeof AuthInstance } = await import('./auth');
    tables = getAuthTables(auth.options);
  });

  /** The tables, with one column added to the users. */
  const withUserColumn = (column: DBFieldAttribute): BetterAuthDBSchema => ({
    ...tables,
    user: { ...tables.user, fields: { ...tables.user.fields, column } },
  });

  /** The schemas, with one field added to the users. */
  const withUserField = (field: SchemaField): Map<string, SchemaFields> =>
    new Map([...SCHEMAS, ['users', { ...SCHEMAS.get('users'), added: field }]]);

  it('fit the schemas they are stored beside', () => {
    expect(problemsOf(tables)).toEqual([]);
  });

  it('are the four we have collections for', () => {
    expect(Object.keys(tables).sort()).toEqual(['account', 'session', 'user', 'verification']);
  });

  it('would not fit with a column the schema lacks', () => {
    expect(problemsOf(withUserColumn({ type: 'string' }))).toEqual([
      'users.column is not in the schema',
    ]);
  });

  it('would not fit with a column of another type', () => {
    expect(problemsOf(withUserColumn({ type: 'date', fieldName: 'phone' }))).toEqual([
      'users.phone has another type in the schema',
    ]);
  });

  it('would not fit a schema that requires what better-auth never writes', () => {
    expect(problemsOf(tables, withUserField({ type: String, required: true }))).toEqual([
      'users.added is required by the schema, and better-auth never writes it',
    ]);
  });

  it('would not fit a schema that requires what better-auth may leave out', () => {
    const schemas = withUserField({ type: String, required: true });

    expect(
      problemsOf(withUserColumn({ type: 'string', fieldName: 'added', required: false }), schemas)
    ).toEqual(['users.added is required by the schema, and better-auth may leave it out']);
  });

  it('would not fit a schema with a default better-auth does not store', () => {
    expect(problemsOf(tables, withUserField({ type: Boolean, default: false }))).toEqual([
      'users.added has a default better-auth does not store',
    ]);
  });

  it('would not fit a collection we do not have', () => {
    const renamed = { ...tables, user: { ...tables.user, modelName: 'user' } };

    expect(problemsOf(renamed)).toEqual(['user is no collection of ours']);
  });
});
