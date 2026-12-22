/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomInt, randomUUID } from 'node:crypto';

import { deleteRows, readDocument, readRow } from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { BannerNotificationRepository } from './banner-notification-repository';

// Contract: the homepage banner's slots on a real MongoDB. No listing here
// has a scope, so each case looks only at the rows it stored, in slots no
// other spec uses. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const SLOT = randomInt(1000, 2_000_000_000);
const ADMIN_ID = 'c3'.repeat(12);
const ABSENT_SLOT = SLOT + 99;
const LONG_AGO = new Date('2020-01-01T00:00:00.000Z');
const AT = new Date('2026-01-01T00:00:00.000Z');
const LATER = new Date('2026-02-01T00:00:00.000Z');
/** The slots each write below has to itself. */
const NEW_SLOT = SLOT + 10;
const KEPT_SLOT = SLOT + 11;
const DELETED_SLOT = SLOT + 12;

const { deleteBySlot, findAllOrderedBySlot, searchByContent, upsertBySlot } =
  BannerNotificationRepository;

let second = '';
let first = '';
let blank = '';
let kept = '';
let deleted = '';

beforeAll(async () => {
  second = await seed('bannerNotification', {
    slotNumber: SLOT + 2,
    content: `${prefix}Sale (50% off)`,
    createdAt: LATER,
  });
  first = await seed('bannerNotification', {
    slotNumber: SLOT + 1,
    content: `${prefix}SALE today`,
    textColor: '#fff',
    createdAt: AT,
  });
  blank = await seed('bannerNotification', { slotNumber: SLOT + 3, content: undefined });
  kept = await seed('bannerNotification', {
    slotNumber: KEPT_SLOT,
    textColor: '#111',
    backgroundColor: '#222',
    createdAt: LONG_AGO,
    updatedAt: LONG_AGO,
  });
  deleted = await seed('bannerNotification', { slotNumber: DELETED_SLOT });
});

afterAll(async () => {
  await deleteRows('bannerNotification', { slotNumber: NEW_SLOT });
  await removeSeeded();
});

describe('BannerNotificationRepository (Docker Mongo contract)', () => {
  it('lists every banner by its slot, the ones with no content too', async () => {
    const mine = new Set([first, second, blank]);
    const all = await findAllOrderedBySlot();

    expect(all.map(({ id }) => id).filter((id) => mine.has(id))).toEqual([first, second, blank]);
  });

  it('counts at least the banners it stored that have content', async () => {
    expect(await BannerNotificationRepository.countActive()).toBeGreaterThanOrEqual(2);
  });

  it('finds content whatever its case, the newest first, with the search’s fields', async () => {
    const found = await searchByContent(`${prefix}sale`, 10);

    expect(found.map(({ id }) => id)).toEqual([second, first]);
    expect(found[1]).toEqual({
      id: first,
      content: `${prefix}SALE today`,
      textColor: '#fff',
      backgroundColor: null,
      slotNumber: SLOT + 1,
      createdAt: AT,
    });
  });

  it('reads the search’s punctuation as text, and answers no more than asked', async () => {
    expect((await searchByContent(`${prefix}sale (50% off)`, 10)).map(({ id }) => id)).toEqual([
      second,
    ]);
    expect((await searchByContent(`${prefix}sale`, 1)).map(({ id }) => id)).toEqual([second]);
    expect(await searchByContent(`${prefix}sale`, 0)).toEqual([]);
  });

  it('leaves a banner with no content out of a search for nothing', async () => {
    const found = (await searchByContent('', 100_000)).map(({ id }) => id);

    expect([found.includes(first), found.includes(blank)]).toEqual([true, false]);
  });

  it('stores a banner in an empty slot, a field not given left absent', async () => {
    const created = await upsertBySlot(NEW_SLOT, {
      content: 'New',
      displayFrom: AT,
      repostedFromId: first,
      addedById: ADMIN_ID,
      textColor: null,
    });

    expect(created).toEqual({
      id: expect.stringMatching(/^[0-9a-f]{24}$/),
      slotNumber: NEW_SLOT,
      content: 'New',
      textColor: null,
      backgroundColor: null,
      displayFrom: AT,
      displayUntil: null,
      repostedFromId: first,
      addedById: ADMIN_ID,
      createdAt: expect.any(Date),
      updatedAt: expect.any(Date),
    });
    const stored = Object.keys((await readDocument('bannerNotification', created.id)) ?? {});
    expect([stored.includes('textColor'), stored.includes('backgroundColor')]).toEqual([
      true,
      false,
    ]);
  });

  it('writes over the banner in a slot, leaving a field not given', async () => {
    const updated = await upsertBySlot(KEPT_SLOT, {
      content: null,
      textColor: null,
      addedById: ADMIN_ID,
    });

    expect(updated).toMatchObject({
      id: kept,
      content: null,
      textColor: null,
      backgroundColor: '#222',
      addedById: ADMIN_ID,
      createdAt: LONG_AGO,
    });
    expect(updated.updatedAt > LONG_AGO).toBe(true);
  });

  it('deletes the banner in a slot and answers what was there', async () => {
    expect(await deleteBySlot(DELETED_SLOT)).toMatchObject({
      id: deleted,
      slotNumber: DELETED_SLOT,
    });
    await expect(readRow('bannerNotification', deleted, ['content'])).rejects.toThrow(deleted);
  });

  it('rejects the delete of an empty slot as not found', async () => {
    await expect(deleteBySlot(ABSENT_SLOT)).rejects.toMatchObject({
      name: 'DataError',
      code: 'NOT_FOUND',
    });
  });
});
