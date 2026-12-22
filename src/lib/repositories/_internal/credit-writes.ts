/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The credit writes of a release save, each run in the save's transaction
 * (ADR-0015): storing the credits in order, and publishing the artists the
 * admin confirmed. They run one after another: a MongoDB transaction takes
 * no parallel operations.
 */

import { dataModel } from '@/lib/mongoose';
import { CreditDecisionError } from '@/lib/types/domain/errors';
import { checkCreditDecisions, type CreditDecisions } from '@/lib/utils/credit-confirmation';

import { awaitingConfirmationGate } from './artist-filter';
import { creditedArtistIds, readAwaitingConfirmationAmong } from './credit-reads';

import type { ClientSession } from 'mongoose';

/** What publishing a release decides for its credits (ADR-0015). */
export interface CreditPublication {
  /** The admin's decision for each credit awaiting confirmation. */
  decisions: CreditDecisions;
  /** The admin who made the decisions. */
  publishedBy: string;
  /** When the release is published; the confirmed artists get the same time. */
  now: Date;
}

/**
 * Credit the given artists on a new release, in the given order: the array
 * index is the stored credit position, so the first id is the album artist.
 */
export const addCredits = async (
  releaseId: string,
  artistIds: string[],
  session: ClientSession
): Promise<void> => {
  if (artistIds.length === 0) return;
  await dataModel('artistRelease').insertMany(
    artistIds.map((artistId, position) => ({ artistId, releaseId, position })),
    { session }
  );
};

/**
 * Make a release's credits match `artistIds` in that order: drop the credits
 * of artists no longer listed, and upsert every listed artist with its index
 * as position, so moving an artist to the front makes it the album artist.
 */
export const syncCredits = async (
  releaseId: string,
  artistIds: string[],
  session: ClientSession
): Promise<void> => {
  await dataModel('artistRelease')
    .deleteMany({ releaseId, artistId: { $nin: artistIds } })
    .session(session);
  for (const [position, artistId] of artistIds.entries()) {
    await dataModel('artistRelease')
      .updateOne({ artistId, releaseId }, { $set: { position } }, { upsert: true })
      .session(session);
  }
};

/**
 * Check the admin's decisions against the credits the release stores, then
 * publish the artists the admin chose to publish. Runs after the credits are
 * written in the same transaction, so a credit the write adds is checked too.
 * A failed check, such as an artist the release does not credit, throws a
 * {@link CreditDecisionError}, which rolls the whole write back. The update
 * repeats the awaiting-confirmation gate.
 *
 * @returns The number of artists published.
 */
export const publishConfirmedCredits = async (
  releaseId: string,
  { decisions, publishedBy, now }: CreditPublication,
  session: ClientSession
): Promise<number> => {
  const credited = await creditedArtistIds(releaseId, session);
  const outcome = checkCreditDecisions(
    await readAwaitingConfirmationAmong(credited, session),
    decisions
  );
  if (!outcome.ok) {
    throw new CreditDecisionError(outcome.error);
  }
  if (decisions.publishArtistIds.length === 0) return 0;
  const { modifiedCount } = await dataModel('artist')
    .updateMany(
      { _id: { $in: decisions.publishArtistIds }, ...awaitingConfirmationGate },
      { $set: { publishedOn: now, publishedBy } }
    )
    .session(session);
  return modifiedCount;
};
