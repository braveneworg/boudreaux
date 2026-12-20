/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { itUndoesEach, type RollbackCase } from '@/test-utils/contract-db/failing-write';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { ProducerRepository } from './producer-repository';
import { VideoArtistRepository } from './video-artist-repository';
import { VideoEnrichmentSuggestionRepository } from './video-enrichment-suggestion-repository';
import { VideoRepository } from './video-repository';

// Contract: a video write that fails at a late step leaves every row as it
// was, on a real MongoDB. Each case stores its own rows. Runs only under
// `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);

const CASES: RollbackCase[] = [
  {
    name: 'new producers that fail once the old ones are gone',
    prepare: async () => {
      const videoId = await seed('video');
      const producerId = await seed('producer');
      await seed('videoProducer', { videoId, producerId });
      return {
        step: { model: 'videoProducer', operation: 'createMany' },
        places: [{ model: 'videoProducer', match: { videoId } }],
        write: () => ProducerRepository.replaceForVideo(videoId, [producerId]),
      };
    },
  },
  {
    name: 'new artists that fail once the old ones are gone',
    prepare: async () => {
      const videoId = await seed('video');
      const artistId = await seed('artist');
      await seed('videoArtist', { videoId, artistId });
      return {
        step: { model: 'videoArtist', operation: 'createMany' },
        places: [{ model: 'videoArtist', match: { videoId } }],
        write: () =>
          VideoArtistRepository.replaceForVideo(videoId, [
            { artistId, role: 'PRIMARY', sortOrder: 0 },
          ]),
      };
    },
  },
  {
    name: 'new suggestions that fail once the pending ones are gone',
    prepare: async () => {
      const videoId = await seed('video');
      await seed('videoEnrichmentSuggestion', { videoId });
      return {
        step: { model: 'videoEnrichmentSuggestion', operation: 'createMany' },
        places: [{ model: 'videoEnrichmentSuggestion', match: { videoId } }],
        write: () =>
          VideoEnrichmentSuggestionRepository.replacePending(videoId, [
            {
              artistId: null,
              field: 'releasedOn',
              value: '2026-01-01',
              confidence: 'high',
              sources: [],
              note: null,
            },
          ]),
      };
    },
  },
  {
    name: 'a delete that fails at the video itself',
    prepare: async () => {
      const videoId = await seed('video');
      await seed('videoArtist', { videoId });
      await seed('videoProducer', { videoId });
      await seed('videoEnrichmentSuggestion', { videoId });
      return {
        step: { model: 'video', operation: 'delete' },
        places: [
          { model: 'video', match: { id: videoId } },
          { model: 'videoArtist', match: { videoId } },
          { model: 'videoProducer', match: { videoId } },
          { model: 'videoEnrichmentSuggestion', match: { videoId } },
        ],
        write: () => VideoRepository.delete(videoId),
      };
    },
  },
];

afterAll(removeSeeded);

describe('a video write that fails part-way (Docker Mongo contract)', () => {
  itUndoesEach(CASES);
});
