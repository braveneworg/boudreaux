/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { CreateSuggestionRow } from '@/lib/types/domain/video-enrichment';
import {
  FAKE_SESSION,
  fakeModel,
  fakeQuery,
  NO_SERVER,
  useFakeModels,
} from '@/test-utils/fake-data-model';

import { VideoEnrichmentSuggestionRepository } from './video-enrichment-suggestion-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const VIDEO_ID = 'f'.repeat(24);
const ARTIST_ID = 'a'.repeat(24);
const SUGGESTION_ID = 'c'.repeat(24);
const ADMIN_ID = 'e'.repeat(24);

const row: CreateSuggestionRow = {
  artistId: ARTIST_ID,
  field: 'bornOn',
  value: '1985-03-15',
  confidence: 'high',
  sources: [{ url: 'https://musicbrainz.org/artist/x' }],
  note: null,
};
const { note: _note, ...withoutNote } = row;
const stored = { ...withoutNote, _id: SUGGESTION_ID, videoId: VIDEO_ID, status: 'pending' };
const { _id, ...storedFields } = stored;
/** The stored row as it is read: unset fields are null. */
const read = {
  ...storedFields,
  id: SUGGESTION_ID,
  note: null,
  appliedAt: null,
  appliedBy: null,
  createdAt: null,
};

const suggestions = fakeModel();

describe('VideoEnrichmentSuggestionRepository', () => {
  beforeEach(() => {
    useFakeModels({ videoEnrichmentSuggestion: suggestions });
  });

  describe('replacePending', () => {
    it('deletes only the pending rows then stores the batch as pending, in one transaction', async () => {
      const deleting = fakeQuery({ deletedCount: 1 });
      suggestions.deleteMany.mockReturnValueOnce(deleting);

      await VideoEnrichmentSuggestionRepository.replacePending(VIDEO_ID, [row]);

      expect(suggestions.deleteMany.mock.calls).toEqual([
        [{ videoId: VIDEO_ID, status: 'pending' }],
      ]);
      expect(deleting.chain).toEqual([['session', FAKE_SESSION]]);
      expect(suggestions.insertMany.mock.calls).toEqual([
        [[{ ...row, videoId: VIDEO_ID, status: 'pending' }], { session: FAKE_SESSION }],
      ]);
      expect(suggestions.deleteMany).toHaveBeenCalledBefore(suggestions.insertMany);
    });

    it('stores nothing for an empty batch', async () => {
      suggestions.deleteMany.mockReturnValueOnce(fakeQuery({ deletedCount: 0 }));

      await VideoEnrichmentSuggestionRepository.replacePending(VIDEO_ID, []);

      expect(suggestions.deleteMany).toHaveBeenCalledTimes(1);
      expect(suggestions.insertMany).not.toHaveBeenCalled();
    });
  });

  describe('findByVideoId', () => {
    it('lists the video rows ordered by createdAt asc', async () => {
      const reading = fakeQuery([stored]);
      suggestions.find.mockReturnValueOnce(reading);

      expect(await VideoEnrichmentSuggestionRepository.findByVideoId(VIDEO_ID)).toEqual([read]);
      expect(suggestions.find.mock.calls).toEqual([[{ videoId: VIDEO_ID }]]);
      expect(reading.chain).toEqual([['sort', { createdAt: 1, _id: 1 }], ['lean']]);
    });
  });

  describe('findById', () => {
    it('returns the row when found', async () => {
      suggestions.findById.mockReturnValueOnce(fakeQuery(stored));

      expect(await VideoEnrichmentSuggestionRepository.findById(SUGGESTION_ID)).toEqual(read);
      expect(suggestions.findById.mock.calls).toEqual([[SUGGESTION_ID]]);
    });

    it('returns null when missing', async () => {
      suggestions.findById.mockReturnValueOnce(fakeQuery(null));

      expect(await VideoEnrichmentSuggestionRepository.findById(SUGGESTION_ID)).toBeNull();
    });
  });

  describe('createApplied', () => {
    it('inserts the row already applied with a system audit stamp (no user)', async () => {
      const fact = { ...row, artistId: null, field: 'description', value: 'Prose.' };

      await VideoEnrichmentSuggestionRepository.createApplied(VIDEO_ID, fact);

      expect(suggestions.create.mock.calls).toEqual([
        [
          {
            ...fact,
            videoId: VIDEO_ID,
            status: 'applied',
            appliedAt: expect.any(Date),
            appliedBy: null,
          },
        ],
      ]);
    });
  });

  describe('markApplied', () => {
    it('conditionally flips a pending row to applied with the audit fields', async () => {
      suggestions.updateOne.mockResolvedValueOnce({ matchedCount: 1 });

      expect(await VideoEnrichmentSuggestionRepository.markApplied(SUGGESTION_ID, ADMIN_ID)).toBe(
        true
      );
      expect(suggestions.updateOne.mock.calls).toEqual([
        [
          { _id: SUGGESTION_ID, status: 'pending' },
          { $set: { status: 'applied', appliedAt: expect.any(Date), appliedBy: ADMIN_ID } },
        ],
      ]);
    });

    it('returns false when the row was already resolved', async () => {
      suggestions.updateOne.mockResolvedValueOnce({ matchedCount: 0 });

      expect(await VideoEnrichmentSuggestionRepository.markApplied(SUGGESTION_ID, ADMIN_ID)).toBe(
        false
      );
    });

    it('fails as an UNAVAILABLE DataError when no database server can be reached', async () => {
      suggestions.updateOne.mockReturnValueOnce(fakeQuery(null, NO_SERVER));

      await expect(
        VideoEnrichmentSuggestionRepository.markApplied(SUGGESTION_ID, ADMIN_ID)
      ).rejects.toMatchObject({ name: 'DataError', code: 'UNAVAILABLE' });
    });
  });

  describe('markDismissed', () => {
    it('conditionally flips a pending row to dismissed', async () => {
      suggestions.updateOne.mockResolvedValueOnce({ matchedCount: 1 });

      expect(await VideoEnrichmentSuggestionRepository.markDismissed(SUGGESTION_ID)).toBe(true);
      expect(suggestions.updateOne.mock.calls).toEqual([
        [{ _id: SUGGESTION_ID, status: 'pending' }, { $set: { status: 'dismissed' } }],
      ]);
    });

    it('returns false when the row was already resolved', async () => {
      suggestions.updateOne.mockResolvedValueOnce({ matchedCount: 0 });

      expect(await VideoEnrichmentSuggestionRepository.markDismissed(SUGGESTION_ID)).toBe(false);
    });
  });

  describe('findExistingFacts', () => {
    it('projects applied and dismissed facts only', async () => {
      suggestions.find.mockReturnValueOnce(
        fakeQuery([{ _id: SUGGESTION_ID, field: 'releasedOn', value: '2026-01-01' }])
      );

      expect(await VideoEnrichmentSuggestionRepository.findExistingFacts(VIDEO_ID)).toEqual([
        { artistId: null, field: 'releasedOn', value: '2026-01-01' },
      ]);
      expect(suggestions.find.mock.calls).toEqual([
        [
          { videoId: VIDEO_ID, status: { $in: ['applied', 'dismissed'] } },
          { artistId: 1, field: 1, value: 1 },
        ],
      ]);
    });
  });

  describe('deletePendingForArtists', () => {
    it('deletes pending rows scoped to the detached artist ids', async () => {
      suggestions.deleteMany.mockReturnValueOnce(fakeQuery({ deletedCount: 1 }));

      await VideoEnrichmentSuggestionRepository.deletePendingForArtists(VIDEO_ID, [ARTIST_ID]);

      expect(suggestions.deleteMany.mock.calls).toEqual([
        [{ videoId: VIDEO_ID, status: 'pending', artistId: { $in: [ARTIST_ID] } }],
      ]);
    });

    it('is a no-op for an empty artist list', async () => {
      await VideoEnrichmentSuggestionRepository.deletePendingForArtists(VIDEO_ID, []);

      expect(suggestions.deleteMany).not.toHaveBeenCalled();
    });
  });
});
