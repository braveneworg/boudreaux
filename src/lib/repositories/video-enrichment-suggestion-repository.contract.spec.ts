/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { ObjectId } from 'mongodb';

import type { CreateSuggestionRow } from '@/lib/types/domain/video-enrichment';
import { deleteRows } from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { VideoEnrichmentSuggestionRepository as Suggestions } from './video-enrichment-suggestion-repository';

// Contract: the facts found about a video, on a real MongoDB: a new run
// replaces only what is still pending, and one admin resolves each. Each
// test stores a video of its own. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const admin = new ObjectId().toHexString();
const artistId = new ObjectId().toHexString();
const otherArtistId = new ObjectId().toHexString();
const missing = new ObjectId().toHexString();
const videoIds: string[] = [];

/** A video to hold facts; the ones the repository stored go by its id. */
const storeVideo = async (): Promise<string> => {
  const id = await seed('video');
  videoIds.push(id);
  return id;
};

const day = (n: number): Date => new Date(Date.UTC(2026, 0, n));

const fact = (fields: Partial<CreateSuggestionRow> = {}): CreateSuggestionRow => ({
  artistId,
  field: 'bornOn',
  value: '1985-03-15',
  confidence: 'high',
  sources: [{ url: 'https://musicbrainz.org/artist/x', extra: {} }],
  note: null,
  ...fields,
});

const valuesOf = async (videoId: string): Promise<string[]> =>
  (await Suggestions.findByVideoId(videoId)).map(({ value }) => value);

/** A stored suggestion in this state, on a video of its own unless one is given. */
const suggest = async (fields: {
  videoId?: string;
  status?: string;
  value?: string;
  artistId?: string | null;
  createdAt?: Date;
}): Promise<{ id: string; videoId: string }> => {
  const videoId = fields.videoId ?? (await storeVideo());
  return { id: await seed('videoEnrichmentSuggestion', { ...fields, videoId }), videoId };
};

afterAll(async () => {
  await deleteRows('videoEnrichmentSuggestion', { videoId: videoIds });
  await removeSeeded();
});

describe('VideoEnrichmentSuggestionRepository (Docker Mongo contract)', () => {
  it('replaces only the pending facts, storing the new ones as pending', async () => {
    const { videoId } = await suggest({ status: 'pending', value: 'old', createdAt: day(1) });
    await suggest({ videoId, status: 'applied', value: 'applied', createdAt: day(2) });
    await suggest({ videoId, status: 'dismissed', value: 'dismissed', createdAt: day(3) });

    await Suggestions.replacePending(videoId, [fact()]);

    const stored = await Suggestions.findByVideoId(videoId);
    expect(stored.map(({ value }) => value)).toEqual(['applied', 'dismissed', '1985-03-15']);
    expect(stored[2]).toEqual({
      ...fact(),
      id: expect.any(String),
      videoId,
      status: 'pending',
      appliedAt: null,
      appliedBy: null,
      createdAt: expect.any(Date),
    });

    await Suggestions.replacePending(videoId, []);
    expect(await valuesOf(videoId)).toEqual(['applied', 'dismissed']);
  });

  it('stores a fact the system applied, with no admin', async () => {
    const videoId = await storeVideo();

    await Suggestions.createApplied(videoId, fact({ artistId: null, field: 'releasedOn' }));

    const [stored] = await Suggestions.findByVideoId(videoId);
    expect(stored).toMatchObject({
      artistId: null,
      status: 'applied',
      appliedAt: expect.any(Date),
      appliedBy: null,
    });
    expect(await Suggestions.findById(stored.id)).toEqual(stored);
    expect(await Suggestions.findById(missing)).toBeNull();
  });

  it('is applied by one of the admins racing for it', async () => {
    const { id } = await suggest({ status: 'pending' });

    const applied = await Promise.all([1, 2, 3].map(() => Suggestions.markApplied(id, admin)));

    expect(applied.filter(Boolean)).toHaveLength(1);
    expect(await Suggestions.markDismissed(id)).toBe(false);
    expect(await Suggestions.findById(id)).toMatchObject({
      status: 'applied',
      appliedAt: expect.any(Date),
      appliedBy: admin,
    });
  });

  it('is dismissed once', async () => {
    const { id } = await suggest({ status: 'pending' });

    expect([await Suggestions.markDismissed(id), await Suggestions.markDismissed(id)]).toEqual([
      true,
      false,
    ]);
    expect((await Suggestions.findById(id))?.status).toBe('dismissed');
  });

  it('answers the resolved facts, and none still pending', async () => {
    const { videoId } = await suggest({ status: 'applied', value: 'a', artistId });
    await suggest({ videoId, status: 'dismissed', value: 'd', artistId: undefined });
    await suggest({ videoId, status: 'pending', value: 'p' });

    const facts = await Suggestions.findExistingFacts(videoId);

    expect(facts.sort((one, other) => one.value.localeCompare(other.value))).toEqual([
      { artistId, field: expect.any(String), value: 'a' },
      { artistId: null, field: expect.any(String), value: 'd' },
    ]);
  });

  it('drops the pending facts of the artists given', async () => {
    const { videoId } = await suggest({ status: 'pending', value: 'gone', artistId });
    await suggest({ videoId, status: 'pending', value: 'other', artistId: otherArtistId });
    await suggest({ videoId, status: 'pending', value: 'video', artistId: null });
    await suggest({ videoId, status: 'applied', value: 'applied', artistId });

    await Suggestions.deletePendingForArtists(videoId, []);
    await Suggestions.deletePendingForArtists(videoId, [artistId]);

    expect((await valuesOf(videoId)).sort()).toEqual(['applied', 'other', 'video']);
  });
});
