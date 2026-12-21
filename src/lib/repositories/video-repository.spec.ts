/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { CreateVideoData, SaveProbeResultData } from '@/lib/types/domain/video';
import {
  FAKE_SESSION,
  NO_DOCUMENT,
  fakeModel,
  fakeQuery,
  useFakeModels,
} from '@/test-utils/fake-data-model';

import { VideoRepository } from './video-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const VIDEO_ID = 'f'.repeat(24);
const NOT_FOUND = { name: 'DataError', code: 'NOT_FOUND' };

const createData: CreateVideoData = {
  title: 'Test Video',
  artist: 'Test Artist',
  category: 'MUSIC',
  releasedOn: new Date('2024-01-15'),
  s3Key: 'videos/test.mp4',
  fileName: 'test.mp4',
  mimeType: 'video/mp4',
};
const stored = { ...createData, _id: VIDEO_ID };
/** The stored video as it is read, in part: its id as `id`, an unset field as null. */
const read = { ...createData, id: VIDEO_ID, description: null, posterCandidates: [] };

const videos = fakeModel();
const videoArtists = fakeModel();
const videoProducers = fakeModel();
const suggestions = fakeModel();

describe('VideoRepository', () => {
  beforeEach(() => {
    useFakeModels({
      video: videos,
      videoArtist: videoArtists,
      videoProducer: videoProducers,
      videoEnrichmentSuggestion: suggestions,
    });
  });

  describe('create', () => {
    beforeEach(() => {
      videos.create.mockResolvedValue({ toObject: () => stored });
    });

    it('creates a video from the create data', async () => {
      expect(await VideoRepository.create(createData)).toMatchObject(read);
      expect(videos.create.mock.calls).toEqual([[createData]]);
    });

    it('stores it under the id given', async () => {
      await VideoRepository.create({ ...createData, id: VIDEO_ID });

      expect(videos.create.mock.calls).toEqual([[{ ...createData, _id: VIDEO_ID }]]);
    });
  });

  describe('findById', () => {
    it('finds a video by id', async () => {
      videos.findById.mockReturnValueOnce(fakeQuery(stored));

      expect(await VideoRepository.findById(VIDEO_ID)).toMatchObject(read);
      expect(videos.findById.mock.calls).toEqual([[VIDEO_ID]]);
    });

    it('returns null when the video is not found', async () => {
      videos.findById.mockReturnValueOnce(fakeQuery(null));

      expect(await VideoRepository.findById(VIDEO_ID)).toBeNull();
    });
  });

  describe('update', () => {
    it('writes only the fields given and answers the updated video', async () => {
      const updating = fakeQuery(stored);
      videos.findOneAndUpdate.mockReturnValueOnce(updating);

      const updated = await VideoRepository.update(VIDEO_ID, {
        title: 'New',
        publishedAt: null,
        description: undefined,
      });

      expect(updated).toMatchObject(read);
      expect(videos.findOneAndUpdate.mock.calls).toEqual([
        [
          { _id: VIDEO_ID },
          { $set: { title: 'New', publishedAt: null } },
          { returnDocument: 'after' },
        ],
      ]);
      expect(Object.keys(videos.findOneAndUpdate.mock.calls[0][1].$set)).toEqual([
        'title',
        'publishedAt',
      ]);
      expect(updating.chain).toEqual([['orFail'], ['lean']]);
    });

    it('is NOT_FOUND when no video has the id', async () => {
      videos.findOneAndUpdate.mockReturnValueOnce(fakeQuery(null, NO_DOCUMENT));

      await expect(VideoRepository.update(VIDEO_ID, {})).rejects.toMatchObject(NOT_FOUND);
    });
  });

  describe('delete', () => {
    const joins = [videoArtists, videoProducers, suggestions];

    /** Have the transaction find the video, and every delete match. */
    const videoStored = (): ReturnType<typeof fakeQuery> => {
      const reading = fakeQuery(stored);
      videos.findOne.mockReturnValueOnce(reading);
      videos.find.mockReturnValueOnce(fakeQuery([{ _id: VIDEO_ID }]));
      videos.deleteMany.mockReturnValueOnce(fakeQuery({ deletedCount: 1 }));
      for (const join of joins) {
        join.deleteMany.mockReturnValueOnce(fakeQuery({ deletedCount: 1 }));
        join.exists.mockReturnValueOnce(fakeQuery(null));
      }
      return reading;
    };

    it('hard-deletes the video by id, answering it as it was', async () => {
      const reading = videoStored();

      expect(await VideoRepository.delete(VIDEO_ID)).toMatchObject(read);
      expect(videos.findOne.mock.calls).toEqual([[{ _id: VIDEO_ID }]]);
      expect(reading.chain).toEqual([['session', FAKE_SESSION], ['orFail'], ['lean']]);
      expect(videos.deleteMany.mock.calls).toEqual([[{ _id: { $in: [VIDEO_ID] } }]]);
    });

    it('deletes the join rows of the video, in the same transaction', async () => {
      videoStored();

      await VideoRepository.delete(VIDEO_ID);

      for (const { deleteMany } of joins) {
        expect(deleteMany.mock.calls).toEqual([[{ videoId: VIDEO_ID }]]);
        expect(deleteMany.mock.results[0].value.chain).toEqual([['session', FAKE_SESSION]]);
      }
    });

    it('removes every join row before the video row', async () => {
      videoStored();

      await VideoRepository.delete(VIDEO_ID);

      for (const { deleteMany } of joins) {
        expect(deleteMany).toHaveBeenCalledBefore(videos.deleteMany);
      }
    });

    it('is NOT_FOUND, and deletes nothing, when no video has the id', async () => {
      videos.findOne.mockReturnValueOnce(fakeQuery(null, NO_DOCUMENT));

      await expect(VideoRepository.delete(VIDEO_ID)).rejects.toMatchObject(NOT_FOUND);
      expect(videoArtists.deleteMany).not.toHaveBeenCalled();
    });
  });

  describe('saveProbeResult', () => {
    const probedAt = new Date('2026-07-11T00:00:00.000Z');
    const probeData = { format: { filename: 'videos/test.mp4' } };
    const saveData: SaveProbeResultData = {
      probedAt,
      probeError: null,
      probeData,
      width: 1920,
      height: 1080,
    };
    const save = (data: SaveProbeResultData): Promise<boolean> =>
      VideoRepository.saveProbeResult(VIDEO_ID, 'videos/test.mp4', data);

    it('returns true when the s3Key-conditional update writes a row', async () => {
      videos.updateOne.mockResolvedValueOnce({ matchedCount: 1 });

      expect(await save(saveData)).toBe(true);
    });

    it('returns false when the file was replaced during the probe (zero rows)', async () => {
      videos.updateOne.mockResolvedValueOnce({ matchedCount: 0 });

      expect(await save(saveData)).toBe(false);
    });

    it('conditions the update on BOTH id and the probed s3Key (race guard)', async () => {
      videos.updateOne.mockResolvedValueOnce({ matchedCount: 1 });

      await save(saveData);

      expect(videos.updateOne.mock.calls[0][0]).toEqual({
        _id: VIDEO_ID,
        s3Key: 'videos/test.mp4',
      });
    });

    it.each<[string, SaveProbeResultData]>([
      ['the scalar fields and the probe JSON', saveData],
      ['no probeData when not supplied (failure-only persist)', { probedAt, probeError: 'exit 1' }],
      ['a null probeData as a DB null', { probedAt, probeData: null }],
    ])('writes %s', async (_case, data) => {
      videos.updateOne.mockResolvedValueOnce({ matchedCount: 1 });

      await save(data);

      expect(videos.updateOne.mock.calls[0][1]).toStrictEqual({ $set: data });
    });
  });
});
