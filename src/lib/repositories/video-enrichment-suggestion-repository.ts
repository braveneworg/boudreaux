/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { dataModel } from '@/lib/mongoose';
import type {
  CreateSuggestionRow,
  VideoEnrichmentSuggestionRecord,
} from '@/lib/types/domain/video-enrichment';

import { repository } from './_internal/repository';
import { projectionOf, toPartialRow, toRow, type Row } from './_internal/stored-rows';
import { runTransaction } from './_internal/transaction';

import type { AssertExact } from './_internal/drift';

// Compile-time drift guard: fails `pnpm run typecheck` if the hand-written
// domain record diverges from the stored row. If this errors, align the
// mirror in `@/lib/types/domain/video-enrichment` with the schema.
type _SuggestionDrift = AssertExact<
  VideoEnrichmentSuggestionRecord,
  Row<'videoEnrichmentSuggestion'>
>;
const _suggestionDrift: _SuggestionDrift = true;

const FACT_FIELDS = ['artistId', 'field', 'value'] as const;

/** What resolving a suggestion writes: its new status, and who applied it when. */
type Resolution = Pick<VideoEnrichmentSuggestionRecord, 'status'> &
  Partial<Pick<VideoEnrichmentSuggestionRecord, 'appliedAt' | 'appliedBy'>>;

/**
 * Resolve a suggestion with one conditional write, which matches only while
 * it is pending; true iff this caller's write matched it.
 */
const resolveIfPending = async (id: string, fields: Resolution): Promise<boolean> => {
  const { matchedCount } = await dataModel('videoEnrichmentSuggestion').updateOne(
    { _id: id, status: 'pending' },
    { $set: fields }
  );
  return matchedCount > 0;
};

/**
 * Data access for the facts found about a video. Re-runs replace only
 * PENDING rows — applied/dismissed rows survive as an audit trail and fence
 * re-discovered facts (see `findExistingFacts`). Declared through
 * `repository()` (ADR-0037), so every method's failure leaves as a
 * `DataError`.
 */
export const VideoEnrichmentSuggestionRepository = repository({
  /** Replace the video's pending rows with a fresh batch in one transaction. */
  replacePending: async (videoId: string, rows: CreateSuggestionRow[]): Promise<void> => {
    await runTransaction(async (session) => {
      await dataModel('videoEnrichmentSuggestion')
        .deleteMany({ videoId, status: 'pending' })
        .session(session);
      if (rows.length === 0) return;
      await dataModel('videoEnrichmentSuggestion').insertMany(
        rows.map((row) => ({ ...row, videoId, status: 'pending' })),
        { session }
      );
    });
  },

  /**
   * Insert a suggestion row already applied by the SYSTEM (no admin user):
   * auto-applied enrichment facts land resolved, so they fence re-runs (see
   * `findExistingFacts`) and surface as provenance in the panel. `appliedBy`
   * stays null — the field holds a user's id and no user acted here.
   */
  createApplied: async (videoId: string, row: CreateSuggestionRow): Promise<void> => {
    await dataModel('videoEnrichmentSuggestion').create({
      ...row,
      videoId,
      status: 'applied',
      appliedAt: new Date(),
      appliedBy: null,
    });
  },

  /** All suggestion rows for a video, oldest first. */
  findByVideoId: async (videoId: string): Promise<VideoEnrichmentSuggestionRecord[]> => {
    const stored = await dataModel('videoEnrichmentSuggestion')
      .find({ videoId })
      .sort({ createdAt: 1, _id: 1 })
      .lean();
    return stored.map((suggestion) => toRow('videoEnrichmentSuggestion', suggestion));
  },

  /** One suggestion row by id, or null. */
  findById: async (id: string): Promise<VideoEnrichmentSuggestionRecord | null> => {
    const stored = await dataModel('videoEnrichmentSuggestion').findById(id).lean();
    return stored && toRow('videoEnrichmentSuggestion', stored);
  },

  /**
   * Atomically flip a PENDING row to applied, stamping the audit fields.
   * Returns true iff THIS caller won — a concurrent apply/dismiss of the
   * same row loses.
   */
  markApplied: async (id: string, userId: string): Promise<boolean> =>
    resolveIfPending(id, { status: 'applied', appliedAt: new Date(), appliedBy: userId }),

  /** Atomically flip a PENDING row to dismissed. True iff this caller won. */
  markDismissed: async (id: string): Promise<boolean> =>
    resolveIfPending(id, { status: 'dismissed' }),

  /** Applied/dismissed facts that fence re-discovered suggestions on re-run. */
  findExistingFacts: async (
    videoId: string
  ): Promise<Array<{ artistId: string | null; field: string; value: string }>> => {
    const stored = await dataModel('videoEnrichmentSuggestion')
      .find({ videoId, status: { $in: ['applied', 'dismissed'] } }, projectionOf(FACT_FIELDS))
      .lean();
    return stored.map((fact) => toPartialRow('videoEnrichmentSuggestion', fact, FACT_FIELDS));
  },

  /** Drop pending rows for artists detached by an artist-string re-sync. */
  deletePendingForArtists: async (videoId: string, artistIds: string[]): Promise<void> => {
    if (artistIds.length === 0) return;
    await dataModel('videoEnrichmentSuggestion').deleteMany({
      videoId,
      status: 'pending',
      artistId: { $in: artistIds },
    });
  },
});
