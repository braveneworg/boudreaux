/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { dataModel } from '@/lib/mongoose';
import type {
  AddPlaylistItemData,
  CreatePlaylistData,
  PlaylistItemRecord,
  PlaylistRecord,
  UpdatePlaylistData,
} from '@/lib/types/domain/playlist';

import { deleteRecord } from './_internal/delete-records';
import { containsText } from './_internal/filter-kit';
import { givenFields } from './_internal/given-fields';
import { playlistItems, toItemRecord } from './_internal/playlist-items';
import { repository } from './_internal/repository';
import { toRow, type Row } from './_internal/stored-rows';
import { runTransaction } from './_internal/transaction';

import type { AssertExact } from './_internal/drift';

export type { PlaylistItemAppend } from './_internal/playlist-items';

// Compile-time drift guard: fails `pnpm run typecheck` if the hand-written
// `PlaylistRecord` drifts from the stored row.
type _PlaylistDrift = AssertExact<PlaylistRecord, Row<'playlist'>>;
const _playlistDrift: _PlaylistDrift = true;

/** Sum the durations across an item batch (seconds). */
const sumDurations = (items: AddPlaylistItemData[]): number =>
  items.reduce((total, { duration }) => total + duration, 0);

/** One playlist by id, or `null` when none has it. */
const findPlaylist = async (id: string): Promise<PlaylistRecord | null> => {
  const stored = await dataModel('playlist').findOne({ _id: id }).lean();
  return stored && toRow('playlist', stored);
};

/**
 * Data access for playlists and their items. It keeps the denormalized
 * `itemCount`/`totalDuration` counters and the dense `sortOrder` consistent
 * inside transactions, and returns hand-written domain types. Declared
 * through `repository()` (ADR-0037), so every method's failure leaves as a
 * `DataError`.
 */
export const PlaylistRepository = repository({
  // The items; see `_internal/playlist-items.ts`.
  findDuplicateItem: playlistItems.findDuplicateItem,
  addItem: playlistItems.addItem,
  removeItem: playlistItems.removeItem,
  reorderItems: playlistItems.reorderItems,
  searchPublicTrackItems: playlistItems.searchPublicTrackItems,

  /** Create an empty playlist from domain create data. */
  create: async (data: CreatePlaylistData): Promise<PlaylistRecord> =>
    toRow('playlist', (await dataModel('playlist').create(data)).toObject()),

  /**
   * Create a playlist and seed its items in one transaction: insert the playlist,
   * bulk-insert the items with dense `sortOrder = index`, then set the
   * denormalized `itemCount`/`totalDuration` from the batch. Returns the
   * playlist as it was inserted, its counters still at zero.
   */
  createWithItems: async (
    data: CreatePlaylistData,
    items: AddPlaylistItemData[]
  ): Promise<PlaylistRecord> =>
    runTransaction(async (session) => {
      const [created] = await dataModel('playlist').create([data], { session });
      const playlist = toRow('playlist', created.toObject());
      if (items.length > 0) {
        await dataModel('playlistItem').insertMany(
          items.map((item, sortOrder) => ({ ...item, playlistId: playlist.id, sortOrder })),
          { session }
        );
      }
      await dataModel('playlist')
        .updateOne(
          { _id: playlist.id },
          { $set: { itemCount: items.length, totalDuration: sumDurations(items) } }
        )
        .session(session)
        .orFail();
      return playlist;
    }),

  /** Find a playlist by id. Returns `null` when not found. */
  findById: async (id: string): Promise<PlaylistRecord | null> => findPlaylist(id),

  /**
   * Find a playlist by id with its items eagerly loaded, ordered by dense
   * `sortOrder` ascending. Returns `null` when the playlist is not found.
   */
  findByIdWithItems: async (
    id: string
  ): Promise<(PlaylistRecord & { items: PlaylistItemRecord[] }) | null> => {
    const playlist = await findPlaylist(id);
    if (!playlist) return null;
    const items = await dataModel('playlistItem')
      .find({ playlistId: playlist.id })
      .sort({ sortOrder: 1 })
      .lean();
    return { ...playlist, items: items.map(toItemRecord) };
  },

  /**
   * List a page of an owner's playlists, newest-touched first (`updatedAt`
   * desc). An optional `search` narrows by case-insensitive title match.
   * Defaults: skip 0, take 24.
   */
  findManyByOwner: async (
    ownerId: string,
    { skip = 0, take = 24, search }: { skip?: number; take?: number; search?: string }
  ): Promise<PlaylistRecord[]> => {
    // MongoDB reads a limit of 0 as no limit.
    if (take === 0) return [];
    const stored = await dataModel('playlist')
      .find({ ownerId, ...(search ? { title: containsText(search) } : {}) })
      .sort({ updatedAt: -1 })
      .skip(skip)
      .limit(take)
      .lean();
    return stored.map((playlist) => toRow('playlist', playlist));
  },

  /** Update a playlist by id from domain update data. */
  update: async (id: string, data: UpdatePlaylistData): Promise<PlaylistRecord> =>
    toRow(
      'playlist',
      await dataModel('playlist')
        .findOneAndUpdate({ _id: id }, { $set: givenFields(data) }, { returnDocument: 'after' })
        .orFail()
        .lean()
    ),

  /** Hard-delete a playlist by id; its items cascade-delete with it. */
  delete: async (id: string): Promise<void> => {
    await deleteRecord('playlist', id);
  },
});
