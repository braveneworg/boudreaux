/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { dataModel } from '@/lib/mongoose';
import { DataError } from '@/lib/types/domain/errors';
import type {
  CreateProducerData,
  Producer,
  ProducerSummary,
  VideoProducer,
} from '@/lib/types/domain/producer';

import { containsText, equalsText } from './_internal/filter-kit';
import { toDataError } from './_internal/map-mongo-error';
import { repository } from './_internal/repository';
import { projectionOf, toPartialRow, type Row } from './_internal/stored-rows';
import { runTransaction } from './_internal/transaction';

import type { AssertExact } from './_internal/drift';

// Compile-time drift guards: fail `pnpm run typecheck` if a hand-written
// domain type diverges from its stored row.
type _ProducerDrift = AssertExact<Producer, Row<'producer'>>;
type _VideoProducerDrift = AssertExact<VideoProducer, Row<'videoProducer'>>;
const _producerDrift: _ProducerDrift = true;
const _videoProducerDrift: _VideoProducerDrift = true;

const SUMMARY_FIELDS = ['id', 'name'] as const;

const toSummary = (stored: unknown): ProducerSummary =>
  toPartialRow('producer', stored, SUMMARY_FIELDS);

/** The producer with this whole name, whatever the case: the first stored of several. */
const findByName = async (name: string): Promise<ProducerSummary | null> => {
  const stored = await dataModel('producer')
    .findOne({ name: equalsText(name) }, projectionOf(SUMMARY_FIELDS))
    .sort({ _id: 1 })
    .lean();
  return stored && toSummary(stored);
};

/**
 * Data access for producers and the videos they are credited on. Returns
 * hand-written domain types; failures surface as a `DataError`, translated
 * at the repository's edge (ADR-0037).
 */
export const ProducerRepository = repository({
  /**
   * Case-insensitive name search for the admin producers combobox.
   * Results ordered by name ascending, capped at `take`.
   */
  search: async (q: string, take: number): Promise<ProducerSummary[]> => {
    // MongoDB reads a limit of 0 as no limit.
    if (take === 0) return [];
    const stored = await dataModel('producer')
      .find({ name: containsText(q) }, projectionOf(SUMMARY_FIELDS))
      .sort({ name: 1 })
      .limit(take)
      .lean();
    return stored.map(toSummary);
  },

  /**
   * Find a producer by exact (case-insensitive) name, or create it.
   * Recovers from a duplicate-name race by re-finding the winner. Throws a
   * `DataError` with the failed create's code when nobody else stored the
   * name.
   */
  findOrCreateByName: async (name: string, createdBy?: string): Promise<ProducerSummary> => {
    const trimmed = name.trim();
    const existing = await findByName(trimmed);
    if (existing) return existing;

    const data: CreateProducerData = { name: trimmed, createdBy: createdBy ?? null };
    try {
      return toSummary((await dataModel('producer').create(data)).toObject());
    } catch (error) {
      // Unique-name race: another request created the same name first — re-find.
      const recovered = await findByName(trimmed);
      if (recovered) return recovered;
      // No race: the create's own failure leaves with its code, so that a
      // timeout is not read as an unexpected error. What is caught here is
      // the driver's error, so its code is read through `toDataError`; the
      // edge then lets this error through as it is.
      throw new DataError(toDataError(error).code, `Failed to create producer "${trimmed}"`, error);
    }
  },

  /**
   * Replace a video's producers in one transaction: the old rows go, then
   * the new ones are stored in the order given.
   */
  replaceForVideo: async (videoId: string, producerIds: string[]): Promise<void> => {
    await runTransaction(async (session) => {
      await dataModel('videoProducer').deleteMany({ videoId }).session(session);
      if (producerIds.length === 0) return;
      await dataModel('videoProducer').insertMany(
        producerIds.map((producerId, sortOrder) => ({ videoId, producerId, sortOrder })),
        { session }
      );
    });
  },

  /**
   * Producers credited on a video, ordered by `sortOrder` asc.
   * Returns lightweight `ProducerSummary` objects for display. A credit whose
   * producer is not stored is left out.
   */
  findByVideoId: async (videoId: string): Promise<ProducerSummary[]> => {
    const credits = await dataModel('videoProducer')
      .find({ videoId }, { producerId: 1 })
      .sort({ sortOrder: 1 })
      .lean();
    const producers = await dataModel('producer')
      .find(
        { _id: { $in: credits.map(({ producerId }) => producerId) } },
        projectionOf(SUMMARY_FIELDS)
      )
      .lean();
    const byId = new Map(producers.map((producer) => [String(producer._id), toSummary(producer)]));
    return credits.flatMap(({ producerId }) => byId.get(String(producerId)) ?? []);
  },
});
