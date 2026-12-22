/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { dataModel } from '@/lib/mongoose';
import { DataError } from '@/lib/types/domain/errors';
import type { ReleaseForDeletion } from '@/lib/types/domain/release';

import { deleteRecords } from './delete-records';
import { releaseForDeletion } from './release-detail';
import { runTransaction } from './transaction';

/**
 * Delete a release and every row keyed to it, in one transaction: its
 * download events, release URLs, images and credits here, then the release
 * by the delete rules, which take its formats with their files, its
 * purchases and its downloads. Featured artists that pointed at it are kept,
 * without the release. Artist rows are never deleted. A failure at any step
 * keeps every row as it was. Answers the S3-cleanup view read inside the
 * transaction (digital-format files and images), so it names exactly what
 * was removed; NOT_FOUND when no release has the id.
 */
export const deleteRelease = (id: string): Promise<ReleaseForDeletion> =>
  runTransaction(async (session) => {
    const stored = await dataModel('release').findOne({ _id: id }).session(session).lean();
    if (!stored) throw new DataError('NOT_FOUND', 'Release not found');
    const release = await releaseForDeletion(stored, session);
    const byRelease = { releaseId: id };
    await dataModel('downloadEvent').deleteMany(byRelease).session(session);
    await dataModel('releaseUrl').deleteMany(byRelease).session(session);
    await dataModel('image').deleteMany(byRelease).session(session);
    await dataModel('artistRelease').deleteMany(byRelease).session(session);
    await deleteRecords('release', { _id: id }, session);
    return release;
  });
