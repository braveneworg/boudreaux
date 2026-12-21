/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import type { AddPlaylistItemData } from '@/lib/types/domain/playlist';
import { deleteRows, findRows, readRow } from '@/test-utils/contract-db/contract-database';
import { itUndoesEach, type RollbackCase } from '@/test-utils/contract-db/failing-write';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { PlaylistRepository } from './playlist-repository';

// Contract: a playlist write that fails at a late step leaves the items and
// the counters as they were, on a real MongoDB, and two that race leave them
// agreeing. The cap on adds that race is in
// `playlist-item-cap.contract.spec.ts`. Each case stores its own rows. Runs
// only under `pnpm run test:db`.
//
// The races were proved on 2026-12-20, five runs out of five: all three fail
// without the retry (now the driver's, through `runTransaction`), and the two removals and the two
// adds fail without its transaction. The add beside a removal does not fail
// without the transaction, so it stands for the retry only.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);

const itemNamed = (title: string): AddPlaylistItemData => ({
  itemType: 'video',
  trackFileId: null,
  releaseId: null,
  videoId: null,
  title,
  artistName: prefix,
  duration: 60,
});

/** A playlist of 60-second items, its counters right, and the items' ids in order. */
const seedPlaylist = async (length: number): Promise<{ id: string; itemIds: string[] }> => {
  const id = await seed('playlist', { itemCount: length, totalDuration: length * 60 });
  const itemIds: string[] = [];
  for (let sortOrder = 0; sortOrder < length; sortOrder++) {
    itemIds.push(await seed('playlistItem', { playlistId: id, sortOrder, duration: 60 }));
  }
  return { id, itemIds };
};

/** How often each race is run. */
const RACE_ROUNDS = 12;

/** The playlist holds this many 60-second items, in order, and its counters say so. */
const expectInStep = async (id: string, length: number): Promise<void> => {
  await expect(
    findRows('playlistItem', { playlistId: id }, ['sortOrder'], 'sortOrder')
  ).resolves.toEqual(Array.from({ length }, (_, sortOrder) => ({ sortOrder })));
  await expect(readRow('playlist', id, ['itemCount', 'totalDuration'])).resolves.toEqual({
    itemCount: length,
    totalDuration: length * 60,
  });
};

const CASES: RollbackCase[] = [
  {
    name: 'a new playlist with items that fails at its counters',
    prepare: async () => {
      const ownerId = await seed('user');
      const title = `${prefix}created`;
      return {
        step: { model: 'playlist', operation: 'update' },
        places: [
          { model: 'playlist', match: { ownerId } },
          { model: 'playlistItem', match: { title } },
        ],
        write: () =>
          PlaylistRepository.createWithItems({ ownerId, title, isPublic: false, coverImages: [] }, [
            itemNamed(title),
          ]),
      };
    },
  },
  {
    name: 'an added item that fails at the counters',
    prepare: async () => {
      const { id } = await seedPlaylist(1);
      return {
        step: { model: 'playlist', operation: 'update' },
        places: [
          { model: 'playlist', match: { id } },
          { model: 'playlistItem', match: { playlistId: id } },
        ],
        write: () => PlaylistRepository.addItem(id, itemNamed(`${prefix}added`), { maxItems: 9 }),
      };
    },
  },
  {
    name: 'a removed item that fails while the rest close up',
    prepare: async () => {
      const { id, itemIds } = await seedPlaylist(3);
      return {
        step: { model: 'playlistItem', operation: 'updateMany' },
        places: [
          { model: 'playlist', match: { id } },
          { model: 'playlistItem', match: { playlistId: id } },
        ],
        write: () => PlaylistRepository.removeItem(id, itemIds[0] ?? ''),
      };
    },
  },
];

// The seeder knows nothing of the items `addItem` stored.
afterAll(async () => {
  await deleteRows('playlistItem', { artistName: prefix });
  await removeSeeded();
});

describe('a playlist write that fails part-way (Docker Mongo contract)', () => {
  itUndoesEach(CASES);
});

describe('items removed from a playlist', () => {
  it('close the order up behind one that is removed', async () => {
    const { id, itemIds } = await seedPlaylist(3);

    await PlaylistRepository.removeItem(id, itemIds[0] ?? '');

    await expect(
      findRows('playlistItem', { playlistId: id }, ['id', 'sortOrder'], 'sortOrder')
    ).resolves.toEqual([
      { id: itemIds[1], sortOrder: 0 },
      { id: itemIds[2], sortOrder: 1 },
    ]);
  });

  it('both go when two are removed at once, the counters and the order right', async () => {
    for (let round = 0; round < RACE_ROUNDS; round++) {
      const { id, itemIds } = await seedPlaylist(5);

      const removals = await Promise.allSettled(
        itemIds.slice(0, 2).map((itemId) => PlaylistRepository.removeItem(id, itemId))
      );

      // Both write the playlist's row, so at least one is aborted and runs again.
      expect(removals.map(({ status }) => status)).toEqual(['fulfilled', 'fulfilled']);
      await expect(
        findRows('playlistItem', { playlistId: id }, ['id', 'sortOrder'], 'sortOrder')
      ).resolves.toEqual(itemIds.slice(2).map((itemId, sortOrder) => ({ id: itemId, sortOrder })));
      await expectInStep(id, 3);
    }
  });
});

describe('items added to a playlist', () => {
  const add = (id: string, name: string) =>
    PlaylistRepository.addItem(id, itemNamed(`${prefix}${name}`), { maxItems: 9 });

  it('both go when two are added at once, the counters and the order right', async () => {
    for (let round = 0; round < RACE_ROUNDS; round++) {
      const { id } = await seedPlaylist(2);

      const adds = await Promise.allSettled([add(id, 'one'), add(id, 'two')]);

      expect(adds.map(({ status }) => status)).toEqual(['fulfilled', 'fulfilled']);
      await expectInStep(id, 4);
    }
  });

  it('go in beside one that is removed at once, the counters and the order right', async () => {
    for (let round = 0; round < RACE_ROUNDS; round++) {
      const { id, itemIds } = await seedPlaylist(3);

      const writes = await Promise.allSettled([
        add(id, 'beside'),
        PlaylistRepository.removeItem(id, itemIds[0] ?? ''),
      ]);

      expect(writes.map(({ status }) => status)).toEqual(['fulfilled', 'fulfilled']);
      await expectInStep(id, 3);
    }
  });
});
