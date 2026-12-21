/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { deleteRows, ensureUniqueIndex, readRow } from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { SiteSettingsRepository } from './site-settings-repository';

// Contract: a setting on a real MongoDB, and the claim that lets one of many
// callers run a daily job. Each case has a key of its own. Runs only under
// `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const LONG_AGO = new Date('2020-01-01T00:00:00.000Z');
const TODAY = '2026-11-11';
const keyOf = (name: string): string => `${prefix}made:${name}`;

const { claimValue, findByKey, upsertByKey } = SiteSettingsRepository;

beforeAll(async () => {
  await ensureUniqueIndex('siteSettings', ['key'], 'SiteSettings_key_key');
});

afterAll(async () => {
  await deleteRows('siteSettings', { key: { startsWith: `${prefix}made:` } });
  await removeSeeded();
});

describe('SiteSettingsRepository (Docker Mongo contract)', () => {
  it('stores a setting nobody has written, and reads it back', async () => {
    const key = keyOf('new');

    const created = await upsertByKey(key, '8');

    expect(created).toEqual({
      id: expect.stringMatching(/^[0-9a-f]{24}$/),
      key,
      value: '8',
      updatedAt: expect.any(Date),
    });
    expect(await findByKey(key)).toEqual(created);
  });

  it('writes over a stored setting and moves its update stamp', async () => {
    const key = keyOf('stored');
    const id = await seed('siteSettings', { key, value: '8', updatedAt: LONG_AGO });

    const updated = await upsertByKey(key, '10');

    expect(updated).toMatchObject({ id, key, value: '10' });
    expect(updated.updatedAt > LONG_AGO).toBe(true);
  });

  it('answers null for a key nobody has written', async () => {
    expect(await findByKey(keyOf('nobody'))).toBeNull();
  });

  it('gives a key that holds another value to one caller', async () => {
    const key = keyOf('moved');
    const id = await seed('siteSettings', { key, value: '2026-11-10', updatedAt: LONG_AGO });

    expect([await claimValue(key, TODAY), await claimValue(key, TODAY)]).toEqual([true, false]);
    const stored = await readRow('siteSettings', id, ['value', 'updatedAt']);
    expect(stored.value).toBe(TODAY);
    expect(stored.updatedAt > LONG_AGO).toBe(true);
  });

  it.each([
    ['nobody has written', undefined],
    ['holds another value', '2026-11-10'],
  ])('gives a key that %s to one of several callers at once', async (state, value) => {
    const key = keyOf(`raced:${state}`);
    if (value !== undefined) await seed('siteSettings', { key, value });

    const claims = await Promise.all(Array.from({ length: 5 }, () => claimValue(key, TODAY)));

    expect(claims.filter(Boolean)).toHaveLength(1);
  });
});
