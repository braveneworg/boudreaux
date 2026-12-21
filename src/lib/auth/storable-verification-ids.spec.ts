/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { schemaCheckFor, registerSchemaCheck } from '@better-auth/core/db/internal';

import { withStorableVerificationIds } from './storable-verification-ids';

vi.mock('server-only', () => ({}));

const LONG_ID = 'd2UOCMmQa98hfmXdxb92C8l4EdZa1E2OgnlD5lInFZ0';
const OBJECT_ID = '65a1b2c3d4e5f6a7b8c9d0e1';

type Builder = Parameters<typeof withStorableVerificationIds>[0];
type Adapter = ReturnType<Builder>;

const create = vi.fn();
const findOne = vi.fn();
let inner: Adapter;
let adapter: Adapter;

beforeEach(() => {
  // Safe: only the methods under test are called.
  inner = { create, findOne } as unknown as Adapter;
  adapter = withStorableVerificationIds(() => inner)({});
});

/** The id the adapter below was asked to store a row under. */
const storedUnder = async (model: string, id: string): Promise<unknown> => {
  await adapter.create({ model, data: { id, value: 'v' }, forceAllowId: true });
  return create.mock.lastCall?.[0].data.id;
};

/** The id the adapter below was asked to find a row by. */
const soughtBy = async (model: string, value: string): Promise<unknown> => {
  await adapter.findOne({ model, where: [{ field: 'id', value }] });
  return findOne.mock.lastCall?.[0].where[0].value;
};

describe('withStorableVerificationIds', () => {
  it('stores a verification under an id MongoDB can hold', async () => {
    expect(await storedUnder('verification', LONG_ID)).toMatch(/^[0-9a-f]{24}$/);
  });

  it('finds it by the same id, so a second reservation meets the first', async () => {
    expect(await soughtBy('verification', LONG_ID)).toBe(
      await storedUnder('verification', LONG_ID)
    );
  });

  it('gives two ids two stored ids', async () => {
    expect(await storedUnder('verification', LONG_ID)).not.toBe(
      await storedUnder('verification', `${LONG_ID}x`)
    );
  });

  it('keeps an id that is already an ObjectId', async () => {
    expect(await storedUnder('verification', OBJECT_ID)).toBe(OBJECT_ID);
    expect(await soughtBy('verification', OBJECT_ID)).toBe(OBJECT_ID);
  });

  it('adds no id to a verification that names none', async () => {
    const data = { identifier: 'i', value: 'v' };

    await adapter.create({ model: 'verification', data });

    expect(create).toHaveBeenLastCalledWith({ model: 'verification', data });
  });

  it('leaves a verification sought by another field as it was', async () => {
    const query = { model: 'verification', where: [{ field: 'identifier', value: LONG_ID }] };

    await adapter.findOne(query);

    expect(findOne).toHaveBeenLastCalledWith(query);
  });

  it('leaves the ids of every other model alone', async () => {
    expect(await storedUnder('user', LONG_ID)).toBe(LONG_ID);
    expect(await soughtBy('user', LONG_ID)).toBe(LONG_ID);
  });

  it('answers the same adapter, which the startup schema check is keyed by', () => {
    const check = vi.fn();
    registerSchemaCheck(inner, check);

    expect(schemaCheckFor(adapter)).toBe(check);
  });
});
