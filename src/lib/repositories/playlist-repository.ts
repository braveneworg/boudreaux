/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { prisma } from '@/lib/prisma';
import { DataError } from '@/lib/types/domain/errors';
import type {
  AddPlaylistItemData,
  CreatePlaylistData,
  PlaylistItemRecord,
  PlaylistItemType,
  PlaylistRecord,
  UpdatePlaylistData,
} from '@/lib/types/domain/playlist';

import { runQuery } from './_internal/map-prisma-error';
import { containsText } from './_internal/where-kit';
import { retryOnWriteConflict } from './_internal/write-conflict';

import type { AssertExact, AssertExtends } from './_internal/drift';
import type { Prisma } from '@prisma/client';

// =============================================================================
// Drift guards (hand-written domain types vs the Prisma scalar payloads)
// =============================================================================

// Fails `pnpm run typecheck` if the hand-written `PlaylistRecord` drifts from
// the Prisma `Playlist` scalar payload (no relations).
type _PlaylistDrift = AssertExact<PlaylistRecord, Prisma.PlaylistGetPayload<Record<string, never>>>;
const _playlistDrift: _PlaylistDrift = true;

// `PlaylistItemRecord.itemType` deliberately narrows Prisma's `string` column to
// the `'track' | 'video'` union (the schema stores it as a bare string). The
// guard is one-directional — every field of the record must remain assignable
// to the Prisma payload — and `toItemRecord` re-narrows the string on read.
type _PlaylistItemDrift = AssertExtends<
  PlaylistItemRecord,
  Prisma.PlaylistItemGetPayload<Record<string, never>>
>;
const _playlistItemDrift: _PlaylistItemDrift = true;

// =============================================================================
// Translators (domain input -> Prisma input; the return type is the drift guard)
// =============================================================================

/**
 * Build a Prisma create payload from domain create data. Uses the unchecked
 * input so the `ownerId` foreign key passes through as a scalar (the domain
 * type carries the id, not a nested relation).
 */
const toPrismaCreate = (data: CreatePlaylistData): Prisma.PlaylistUncheckedCreateInput => ({
  ...data,
});

/** Build a Prisma update payload from domain update data. */
const toPrismaUpdate = (data: UpdatePlaylistData): Prisma.PlaylistUpdateInput => ({ ...data });

/**
 * Narrow a raw Prisma item row (whose `itemType` is a bare `string`) back to the
 * domain record whose `itemType` is the `'track' | 'video'` union. The value is
 * only ever written by this repository, so the cast is sound by construction.
 */
const toItemRecord = (
  row: Prisma.PlaylistItemGetPayload<Record<string, never>>
): PlaylistItemRecord => ({
  ...row,
  itemType: row.itemType as PlaylistItemType,
});

/**
 * What {@link PlaylistRepository.addItem} did: appended the item, or found the
 * playlist already at its cap and wrote nothing.
 */
export type PlaylistItemAppend = { status: 'added'; item: PlaylistItemRecord } | { status: 'full' };

/**
 * How many times an item's write is tried, the first included, before it is
 * refused with the conflict it lost to another write on the playlist. One
 * listener in two tabs is the case that happens; the margin covers more.
 */
const ITEM_WRITE_ATTEMPTS = 5;

/**
 * The models an item's write touches. Both the client and the client a
 * transaction hands its callback satisfy it.
 */
type PlaylistItemClient = Pick<typeof prisma, 'playlist' | 'playlistItem'>;

/**
 * Run an item's write in a transaction, again when it loses a write conflict.
 * Two such writes at once both write the playlist row, and MongoDB aborts one
 * of them, sometimes both. An aborted one wrote nothing, so it runs again and
 * reads the count and the order the other left.
 */
const serialised = <T>(work: (tx: PlaylistItemClient) => Promise<T>): Promise<T> =>
  retryOnWriteConflict(
    () => runQuery(() => prisma.$transaction((tx) => work(tx))),
    ITEM_WRITE_ATTEMPTS
  );

/** Sum the durations across an item batch (seconds). */
const sumDurations = (items: AddPlaylistItemData[]): number =>
  items.reduce((total, { duration }) => total + duration, 0);

/**
 * Data-access layer for the `Playlist` and `PlaylistItem` models. The only layer
 * that touches Prisma for playlists: it owns the where DSL, keeps the
 * denormalized `itemCount`/`totalDuration` counters and dense `sortOrder`
 * consistent inside `$transaction`s, and returns hand-written domain types;
 * failures surface as vendor-neutral `DataError`s.
 */
export class PlaylistRepository {
  /** Create an empty playlist from domain create data. */
  static async create(data: CreatePlaylistData): Promise<PlaylistRecord> {
    return prisma.playlist.create({ data: toPrismaCreate(data) });
  }

  /**
   * Create a playlist and seed its items in one transaction: insert the playlist,
   * bulk-insert the items with dense `sortOrder = index`, then set the
   * denormalized `itemCount`/`totalDuration` from the batch. Returns the playlist.
   */
  static async createWithItems(
    data: CreatePlaylistData,
    items: AddPlaylistItemData[]
  ): Promise<PlaylistRecord> {
    return runQuery(() =>
      prisma.$transaction(async (tx) => {
        const playlist = await tx.playlist.create({ data: toPrismaCreate(data) });
        if (items.length > 0) {
          await tx.playlistItem.createMany({
            data: items.map((item, index) => ({
              ...item,
              playlistId: playlist.id,
              sortOrder: index,
            })),
          });
        }
        await tx.playlist.update({
          where: { id: playlist.id },
          data: { itemCount: items.length, totalDuration: sumDurations(items) },
        });
        return playlist;
      })
    );
  }

  /** Find a playlist by id. Returns `null` when not found. */
  static async findById(id: string): Promise<PlaylistRecord | null> {
    return prisma.playlist.findUnique({ where: { id } });
  }

  /**
   * Find a playlist by id with its items eagerly loaded, ordered by dense
   * `sortOrder` ascending. Returns `null` when the playlist is not found.
   */
  static async findByIdWithItems(
    id: string
  ): Promise<(PlaylistRecord & { items: PlaylistItemRecord[] }) | null> {
    const playlist = await prisma.playlist.findUnique({
      where: { id },
      include: { items: { orderBy: { sortOrder: 'asc' } } },
    });
    if (!playlist) return null;
    const { items, ...scalars } = playlist;
    return { ...scalars, items: items.map(toItemRecord) };
  }

  /**
   * List a page of an owner's playlists, newest-touched first (`updatedAt`
   * desc). An optional `search` narrows by case-insensitive title match.
   * Defaults: skip 0, take 24.
   */
  static async findManyByOwner(
    ownerId: string,
    { skip = 0, take = 24, search }: { skip?: number; take?: number; search?: string }
  ): Promise<PlaylistRecord[]> {
    const where: Prisma.PlaylistWhereInput = {
      ownerId,
      ...(search ? { title: containsText(search) } : {}),
    };
    return prisma.playlist.findMany({ where, orderBy: { updatedAt: 'desc' }, skip, take });
  }

  /** Update a playlist by id from domain update data. */
  static async update(id: string, data: UpdatePlaylistData): Promise<PlaylistRecord> {
    return prisma.playlist.update({ where: { id }, data: toPrismaUpdate(data) });
  }

  /** Hard-delete a playlist by id; its items cascade-delete with it. */
  static async delete(id: string): Promise<void> {
    await prisma.playlist.delete({ where: { id } });
  }

  /**
   * Find an existing item in the playlist that references the same source track
   * or video. The lookup column is chosen from whichever id the `ref` carries.
   * Returns `null` when the ref carries neither id or no match exists.
   */
  static async findDuplicateItem(
    playlistId: string,
    ref: { trackFileId?: string; videoId?: string }
  ): Promise<PlaylistItemRecord | null> {
    const sourceFilter: Prisma.PlaylistItemWhereInput | null = ref.trackFileId
      ? { trackFileId: ref.trackFileId }
      : ref.videoId
        ? { videoId: ref.videoId }
        : null;
    if (!sourceFilter) return null;
    const row = await prisma.playlistItem.findFirst({ where: { playlistId, ...sourceFilter } });
    return row ? toItemRecord(row) : null;
  }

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
   * asks {@link findDuplicateItem} first, and two adds of one source at once
   * are both stored.
   * Throws `DataError('NOT_FOUND')` if the playlist is gone.
   */
  static async addItem(
    playlistId: string,
    data: AddPlaylistItemData,
    { maxItems }: { maxItems: number }
  ): Promise<PlaylistItemAppend> {
    const row = await serialised(async (tx) => {
      const playlist = await tx.playlist.findUnique({
        where: { id: playlistId },
        select: { itemCount: true },
      });
      if (!playlist) {
        throw new DataError('NOT_FOUND', 'Playlist not found');
      }
      if (playlist.itemCount >= maxItems) return null;
      const created = await tx.playlistItem.create({
        data: { ...data, playlistId, sortOrder: playlist.itemCount },
      });
      await tx.playlist.update({
        where: { id: playlistId },
        data: { itemCount: { increment: 1 }, totalDuration: { increment: data.duration } },
      });
      return created;
    });
    return row ? { status: 'added', item: toItemRecord(row) } : { status: 'full' };
  }

  /**
   * Remove an item in one transaction: delete it, decrement the denormalized
   * counters by the removed item's duration, then compact the dense `sortOrder`
   * of every following item down by one so the range stays gap-free. The delete
   * is scoped to the playlist (like `reorderItems`) so a stray item id can
   * never touch another playlist's items.
   * Removals that overlap run in turn.
   */
  static async removeItem(playlistId: string, itemId: string): Promise<void> {
    await serialised(async (tx) => {
      const removed = await tx.playlistItem.delete({ where: { id: itemId, playlistId } });
      await tx.playlist.update({
        where: { id: playlistId },
        data: { itemCount: { decrement: 1 }, totalDuration: { decrement: removed.duration } },
      });
      await tx.playlistItem.updateMany({
        where: { playlistId, sortOrder: { gt: removed.sortOrder } },
        data: { sortOrder: { decrement: 1 } },
      });
    });
  }

  /**
   * Rewrite the dense `sortOrder` of the playlist's items to match the given id
   * order (index position) in one transaction. Each update is scoped to the
   * playlist so a stray id can never touch another owner's items.
   */
  static async reorderItems(playlistId: string, orderedItemIds: string[]): Promise<void> {
    await runQuery(() =>
      prisma.$transaction(async (tx) => {
        for (const [index, id] of orderedItemIds.entries()) {
          await tx.playlistItem.update({
            where: { id, playlistId },
            data: { sortOrder: index },
          });
        }
      })
    );
  }

  /**
   * Search public playlists' track items by case-insensitive title, excluding
   * the caller's own playlists. Each row carries its parent playlist's id/title
   * for attribution. Capped at `take`.
   */
  static async searchPublicTrackItems(
    q: string,
    excludeOwnerId: string,
    take: number
  ): Promise<Array<PlaylistItemRecord & { playlist: { id: string; title: string } }>> {
    const rows = await prisma.playlistItem.findMany({
      where: {
        itemType: 'track',
        title: containsText(q),
        playlist: { is: { isPublic: true, ownerId: { not: excludeOwnerId } } },
      },
      include: { playlist: { select: { id: true, title: true } } },
      take,
    });
    return rows.map(({ playlist, ...item }) => ({ ...toItemRecord(item), playlist }));
  }
}
