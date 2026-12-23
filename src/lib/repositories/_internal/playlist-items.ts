/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { dataModel } from '@/lib/mongoose';
import { DataError } from '@/lib/types/domain/errors';
import type {
  AddPlaylistItemData,
  PlaylistItemRecord,
  PlaylistItemType,
} from '@/lib/types/domain/playlist';

import { containsText } from './filter-kit';
import { joinRows } from './join-rows';
import { runQuery } from './map-mongo-error';
import { projectionOf, toPartialRow, toRow, type Row } from './stored-rows';
import { runTransaction } from './transaction';

import type { AssertExtends } from './drift';

// `PlaylistItemRecord.itemType` deliberately narrows the stored text to the
// `'track' | 'video'` union. The guard is one-directional — every field of the
// record must remain assignable to the stored row — and `toItemRecord`
// re-narrows the text on read.
type _PlaylistItemDrift = AssertExtends<PlaylistItemRecord, Row<'playlistItem'>>;
const _playlistItemDrift: _PlaylistItemDrift = true;

/** A stored item as its record. */
export const toItemRecord = (stored: unknown): PlaylistItemRecord => {
  const row = toRow('playlistItem', stored);
  // Safe: `itemType` is only ever written from a `PlaylistItemType`, here.
  return { ...row, itemType: row.itemType as PlaylistItemType };
};

/**
 * What adding an item did: appended the item, or found the playlist already
 * at its cap and wrote nothing.
 */
export type PlaylistItemAppend = { status: 'added'; item: PlaylistItemRecord } | { status: 'full' };

const ITEM_NOT_IN_PLAYLIST_MESSAGE = 'An item to reorder is not in the playlist.';

/** An item with the id and title of its playlist, for attribution. */
type AttributedItem = PlaylistItemRecord & { playlist: { id: string; title: string } };

/**
 * Data access for the items of a playlist. `PlaylistRepository` offers each
 * of these as its own.
 *
 * A write of an item also writes the playlist's row, whose `itemCount` and
 * `totalDuration` count the items. So two such writes at once conflict on
 * that row: MongoDB aborts one, and its transaction runs again and reads the
 * count and the order the other left.
 */
export const playlistItems = {
  /**
   * Find an existing item in the playlist that references the same source track
   * or video. The lookup column is chosen from whichever id the `ref` carries.
   * Returns `null` when the ref carries neither id or no match exists.
   */
  findDuplicateItem: async (
    playlistId: string,
    { trackFileId, videoId }: { trackFileId?: string; videoId?: string }
  ): Promise<PlaylistItemRecord | null> => {
    if (!trackFileId && !videoId) return null;
    return runQuery(async () => {
      const stored = await dataModel('playlistItem')
        .findOne({ playlistId, ...(trackFileId ? { trackFileId } : { videoId }) })
        .sort({ _id: 1 })
        .lean();
      return stored && toItemRecord(stored);
    });
  },

  /**
   * Append an item to the tail of a playlist in one transaction: read the current
   * `itemCount`, answer `full` when it has reached `maxItems`, otherwise create
   * the item at `sortOrder = itemCount` and bump the denormalized counters.
   *
   * The cap is checked on the count this transaction read, not on one the
   * caller loaded earlier: two adds from two tabs can both have loaded a
   * playlist one under the cap, and only the transaction sees the other's
   * commit. Two that overlap run in turn, so the second may answer `full`.
   * A source is not checked for being in the playlist already: the caller
   * looks for a duplicate first, and two adds of one source at once are both
   * stored.
   * Throws `DataError('NOT_FOUND')` if the playlist is gone.
   */
  addItem: async (
    playlistId: string,
    data: AddPlaylistItemData,
    { maxItems }: { maxItems: number }
  ): Promise<PlaylistItemAppend> =>
    runTransaction(async (session) => {
      const stored = await dataModel('playlist')
        .findOne({ _id: playlistId }, { itemCount: 1 })
        .session(session)
        .lean();
      if (!stored) {
        throw new DataError('NOT_FOUND', 'Playlist not found');
      }
      const { itemCount } = toPartialRow('playlist', stored, ['itemCount']);
      if (itemCount >= maxItems) return { status: 'full' };
      const [created] = await dataModel('playlistItem').create(
        [{ ...data, playlistId, sortOrder: itemCount }],
        { session }
      );
      await dataModel('playlist')
        .updateOne({ _id: playlistId }, { $inc: { itemCount: 1, totalDuration: data.duration } })
        .session(session)
        .orFail();
      return { status: 'added', item: toItemRecord(created.toObject()) };
    }),

  /**
   * Remove an item in one transaction: delete it, decrement the denormalized
   * counters by the removed item's duration, then compact the dense `sortOrder`
   * of every following item down by one so the range stays gap-free. The delete
   * is scoped to the playlist (like `reorderItems`) so a stray item id can
   * never touch another playlist's items.
   * Removals that overlap run in turn.
   */
  removeItem: async (playlistId: string, itemId: string): Promise<void> =>
    runTransaction(async (session) => {
      const removed = toPartialRow(
        'playlistItem',
        await dataModel('playlistItem')
          .findOneAndDelete({ _id: itemId, playlistId })
          .session(session)
          .orFail()
          .lean(),
        ['duration', 'sortOrder']
      );
      await dataModel('playlist')
        .updateOne(
          { _id: playlistId },
          { $inc: { itemCount: -1, totalDuration: -removed.duration } }
        )
        .session(session)
        .orFail();
      await dataModel('playlistItem')
        .updateMany(
          { playlistId, sortOrder: { $gt: removed.sortOrder } },
          { $inc: { sortOrder: -1 } }
        )
        .session(session);
    }),

  /**
   * Rewrite the dense `sortOrder` of the playlist's items to match the given id
   * order (index position) in one transaction. Each update is scoped to the
   * playlist so a stray id can never touch another owner's items.
   *
   * The updates go as one batch, so a full playlist costs one round trip to
   * the database and not one for each item. Mongoose casts a batch to the
   * schema but runs no validator on it, unlike every other update here
   * (ADR-0036). The one value written is a position in the list given, which
   * is never missing, and the cast stores it as the schema does.
   *
   * @throws DataError `NOT_FOUND` when an id names no item of the playlist;
   *   no position is then kept.
   */
  reorderItems: async (playlistId: string, orderedItemIds: string[]): Promise<void> =>
    runTransaction(async (session) => {
      const { matchedCount } = await dataModel('playlistItem').bulkWrite(
        orderedItemIds.map((_id, sortOrder) => ({
          updateOne: { filter: { _id, playlistId }, update: { $set: { sortOrder } } },
        })),
        { session }
      );
      if (matchedCount !== orderedItemIds.length) {
        throw new DataError('NOT_FOUND', ITEM_NOT_IN_PLAYLIST_MESSAGE);
      }
    }),

  /**
   * Search public playlists' track items by case-insensitive title, excluding
   * the caller's own playlists. Each row carries its parent playlist's id/title
   * for attribution. Capped at `take`.
   */
  searchPublicTrackItems: async (
    q: string,
    excludeOwnerId: string,
    take: number
  ): Promise<AttributedItem[]> => {
    // MongoDB reads a limit of 0 as no limit.
    if (take === 0) return [];
    return runQuery(async () => {
      const playlists = await dataModel('playlist')
        .find({ isPublic: true, ownerId: { $ne: excludeOwnerId } }, projectionOf(['id', 'title']))
        .lean();
      const playlistById = new Map(
        playlists.map((playlist) => [
          String(playlist._id),
          toPartialRow('playlist', playlist, ['id', 'title']),
        ])
      );
      const stored = await dataModel('playlistItem')
        .find({
          playlistId: { $in: playlists.map(({ _id }) => _id) },
          itemType: 'track',
          title: containsText(q),
        })
        .sort({ _id: 1 })
        .limit(take)
        .lean();
      return joinRows(
        stored.map(toItemRecord),
        playlistById,
        ({ playlistId }) => playlistId,
        (item, playlist) => ({ ...item, playlist })
      );
    });
  },
};
