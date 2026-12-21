/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { ObjectId } from 'mongodb';

import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { VideoRepository } from './video-repository';

// Contract: a video's enrichment job on a real MongoDB: its status and
// progress, the run only one runner begins and the token only one callback
// claims. Each test stores a video of its own. Runs only under
// `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const missing = new ObjectId().toHexString();
const PAST = new Date('2026-01-01T00:00:00.000Z');
const LAST_RUN = {
  enrichmentStatus: 'failed',
  enrichmentError: 'boom',
  enrichmentProgress: { stage: 'old' },
  enrichmentStartedAt: PAST,
};

const stateOf = VideoRepository.getEnrichmentState;
const winners = (results: boolean[]): number => results.filter(Boolean).length;

afterAll(removeSeeded);

describe('a video enrichment job (Docker Mongo contract)', () => {
  it('reads the state of a video that never ran one, unset fields as null', async () => {
    const id = await seed('video', { title: `${prefix}v`, artist: 'Ceschi', s3Key: 'k' });

    expect(await stateOf(id)).toEqual({
      id,
      enrichmentStatus: null,
      enrichmentError: null,
      enrichmentStartedAt: null,
      enrichmentJobToken: null,
      enrichmentProgress: null,
      enrichedAt: null,
      category: 'MUSIC',
      artist: 'Ceschi',
      title: `${prefix}v`,
      releasedOn: null,
      description: null,
      s3Key: 'k',
    });
    expect(await stateOf(missing)).toBeNull();
  });

  it('goes pending with a new start, clearing the last run', async () => {
    const id = await seed('video', LAST_RUN);

    await VideoRepository.setEnrichmentStatus(id, 'pending');

    const state = await stateOf(id);
    expect(state).toMatchObject({
      enrichmentStatus: 'pending',
      enrichmentError: null,
      enrichmentProgress: null,
    });
    expect(state?.enrichmentStartedAt?.getTime()).toBeGreaterThan(PAST.getTime());
  });

  it('fails with the error given, keeping the progress and the start', async () => {
    const id = await seed('video', { ...LAST_RUN, enrichmentStatus: 'processing' });

    await VideoRepository.setEnrichmentStatus(id, 'failed', { error: 'timed out' });

    expect(await stateOf(id)).toMatchObject({
      ...LAST_RUN,
      enrichmentError: 'timed out',
      enrichedAt: null,
    });
  });

  it('succeeds with a stamp, clearing the error', async () => {
    const id = await seed('video', LAST_RUN);

    await VideoRepository.setEnrichmentStatus(id, 'succeeded', { error: null });

    expect(await stateOf(id)).toMatchObject({
      enrichmentStatus: 'succeeded',
      enrichmentError: null,
      enrichedAt: expect.any(Date),
    });
  });

  it('stores the progress and the token as given', async () => {
    const id = await seed('video');
    const progress = { stage: 'search', found: 3, detail: {}, note: null };

    await VideoRepository.setEnrichmentProgress(id, progress);
    await VideoRepository.setEnrichmentJobToken(id, 'token');

    expect(await stateOf(id)).toMatchObject({
      enrichmentProgress: progress,
      enrichmentJobToken: 'token',
    });
  });

  it('is begun by one of the runners racing for it', async () => {
    const id = await seed('video', {
      ...LAST_RUN,
      enrichmentStatus: 'pending',
      updatedAt: PAST,
    });
    const now = new Date();

    const began = await Promise.all(
      [1, 2, 3].map(() => VideoRepository.beginEnrichmentRun(id, now))
    );

    expect(winners(began)).toBe(1);
    expect(await stateOf(id)).toMatchObject({
      enrichmentStatus: 'processing',
      enrichmentStartedAt: now,
      enrichmentError: null,
    });
    const begun = await VideoRepository.findById(id);
    expect(begun?.updatedAt.getTime()).toBeGreaterThan(PAST.getTime());
  });

  it('is claimed by one of the callbacks racing with its token, while processing', async () => {
    const id = await seed('video', { enrichmentStatus: 'processing', enrichmentJobToken: 'token' });
    const claim = (token: string): Promise<boolean> =>
      VideoRepository.claimEnrichmentJobToken(id, token);

    expect(await claim('other')).toBe(false);
    expect(winners(await Promise.all([1, 2, 3].map(() => claim('token'))))).toBe(1);
    expect((await stateOf(id))?.enrichmentJobToken).toBeNull();
  });

  it('is not claimed once it is no longer processing', async () => {
    const id = await seed('video', { enrichmentStatus: 'failed', enrichmentJobToken: 'token' });

    expect(await VideoRepository.claimEnrichmentJobToken(id, 'token')).toBe(false);
  });

  it('is NOT_FOUND to write for a video that is not stored', async () => {
    const writes = [
      VideoRepository.setEnrichmentStatus(missing, 'pending'),
      VideoRepository.setEnrichmentProgress(missing, {}),
      VideoRepository.setEnrichmentJobToken(missing, null),
    ];

    for (const write of await Promise.allSettled(writes)) {
      expect(write).toMatchObject({ status: 'rejected', reason: { code: 'NOT_FOUND' } });
    }
  });
});
