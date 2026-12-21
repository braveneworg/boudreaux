/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { FORMAT_ID, RELEASE_ID, rowOf, storedFormat } from '@/test-utils/digital-format-rows';
import { FAKE_SESSION, fakeModel, fakeQuery, useFakeModels } from '@/test-utils/fake-data-model';

import { ReleaseDigitalFormatRepository } from './release-digital-format-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const formats = fakeModel();
const files = fakeModel();
const releases = fakeModel();
const AFTER = { returnDocument: 'after' };
const KEY = { releaseId: RELEASE_ID, formatType: 'FLAC' };

/** Have the next size read of the format's tracks answer these sizes. */
const sizesStored = (sizes: bigint[]): ReturnType<typeof fakeQuery> => {
  const reading = fakeQuery(sizes.map((fileSize) => ({ fileSize })));
  files.find.mockReturnValueOnce(reading);
  return reading;
};

describe('ReleaseDigitalFormatRepository tracks', () => {
  const repository = new ReleaseDigitalFormatRepository();

  beforeEach(() =>
    useFakeModels({
      releaseDigitalFormat: formats,
      releaseDigitalFormatFile: files,
      release: releases,
    })
  );

  describe('updateTrackCounts', () => {
    it('recalculates trackCount and totalFileSize from the format’s tracks', async () => {
      const reading = sizesStored([BigInt(100), BigInt(2 ** 40)]);
      const updating = fakeQuery(storedFormat({ trackCount: 2 }));
      formats.findOneAndUpdate.mockReturnValueOnce(updating);

      expect(await repository.updateTrackCounts(FORMAT_ID)).toEqual(
        rowOf(storedFormat({ trackCount: 2 }))
      );
      expect([files.find.mock.calls, reading.chain]).toEqual([
        [[{ formatId: FORMAT_ID }, { fileSize: 1 }]],
        [['session', null], ['lean']],
      ]);
      expect([formats.findOneAndUpdate.mock.calls, updating.chain]).toEqual([
        [
          [
            { _id: FORMAT_ID },
            { $set: { trackCount: 2, totalFileSize: BigInt(100) + BigInt(2 ** 40) } },
            AFTER,
          ],
        ],
        [['session', null], ['orFail'], ['lean']],
      ]);
    });

    it('records a total size of 0 when the format has no tracks', async () => {
      sizesStored([]);
      formats.findOneAndUpdate.mockReturnValueOnce(fakeQuery(storedFormat()));

      await repository.updateTrackCounts(FORMAT_ID);

      expect(formats.findOneAndUpdate.mock.calls[0]?.[1]).toEqual({
        $set: { trackCount: 0, totalFileSize: BigInt(0) },
      });
    });
  });

  describe('replaceTracks', () => {
    const tracks = [
      {
        trackNumber: 1,
        s3Key: 'k/1-one.flac',
        fileName: 'one.flac',
        fileSize: BigInt(100),
        mimeType: 'audio/flac',
        title: 'One',
        duration: 61,
      },
      {
        trackNumber: 2,
        s3Key: 'k/2-two.flac',
        fileName: 'two.flac',
        fileSize: BigInt(200),
        mimeType: 'audio/flac',
      },
    ];

    /** A stored FLAC holding two old tracks, which the replacement restores. */
    const flacStored = (): void => {
      formats.findOneAndUpdate.mockReturnValueOnce(fakeQuery(storedFormat()));
      files.find.mockReturnValueOnce(
        fakeQuery([{ s3Key: 'k/old-1.flac' }, { s3Key: 'k/old-2.flac' }])
      );
      files.deleteMany.mockReturnValueOnce(fakeQuery({ deletedCount: 2 }));
      files.insertMany.mockResolvedValueOnce([{}, {}]);
      sizesStored([BigInt(100), BigInt(200)]);
      formats.findOneAndUpdate.mockReturnValueOnce(fakeQuery(storedFormat()));
    };

    it('returns the format id, the new file count and the keys it replaced', async () => {
      flacStored();

      expect(await repository.replaceTracks(RELEASE_ID, 'FLAC', tracks)).toEqual({
        formatId: FORMAT_ID,
        fileCount: 2,
        replacedKeys: ['k/old-1.flac', 'k/old-2.flac'],
      });
    });

    it('restores the parent, then writes the tracks and the counts in one transaction', async () => {
      flacStored();

      await repository.replaceTracks(RELEASE_ID, 'FLAC', tracks);

      expect({
        parent: formats.findOneAndUpdate.mock.calls,
        cleared: files.deleteMany.mock.calls,
        written: files.insertMany.mock.calls,
      }).toEqual({
        parent: [
          [KEY, { $set: { deletedAt: null } }, AFTER],
          [{ _id: FORMAT_ID }, { $set: { trackCount: 2, totalFileSize: BigInt(300) } }, AFTER],
        ],
        cleared: [[{ formatId: FORMAT_ID }]],
        written: [
          [
            [
              { formatId: FORMAT_ID, ...tracks[0] },
              { formatId: FORMAT_ID, ...tracks[1] },
            ],
            { session: FAKE_SESSION },
          ],
        ],
      });
      expect(formats.create).not.toHaveBeenCalled();
    });

    it('creates the parent with no tracks on a stored release when there is none', async () => {
      formats.findOneAndUpdate.mockReturnValueOnce(fakeQuery(null));
      releases.countDocuments.mockReturnValueOnce(fakeQuery(1));
      formats.create.mockResolvedValueOnce([{ _id: FORMAT_ID }]);
      files.find.mockReturnValueOnce(fakeQuery([]));
      files.deleteMany.mockReturnValueOnce(fakeQuery({ deletedCount: 0 }));
      files.insertMany.mockResolvedValueOnce([]);
      sizesStored([]);
      formats.findOneAndUpdate.mockReturnValueOnce(fakeQuery(storedFormat()));

      expect(await repository.replaceTracks(RELEASE_ID, 'FLAC', [])).toEqual({
        formatId: FORMAT_ID,
        fileCount: 0,
        replacedKeys: [],
      });
      expect(formats.create.mock.calls).toEqual([
        [[{ ...KEY, trackCount: 0 }], { session: FAKE_SESSION }],
      ]);
      expect(formats.findOneAndUpdate.mock.calls[1]?.[1]).toEqual({
        $set: { trackCount: 0, totalFileSize: BigInt(0) },
      });
    });

    it('surfaces a failed transaction as a DataError', async () => {
      formats.findOneAndUpdate.mockReturnValueOnce(
        fakeQuery(null, new Error('Transaction aborted'))
      );

      await expect(repository.replaceTracks(RELEASE_ID, 'FLAC', tracks)).rejects.toMatchObject({
        name: 'DataError',
      });
    });
  });

  describe('findReferencedS3Keys', () => {
    it('returns the keys that a format row or a track row references, once each', async () => {
      formats.distinct.mockReturnValueOnce(fakeQuery(['k-legacy', 'k-both']));
      files.distinct.mockReturnValueOnce(fakeQuery(['k-track', 'k-both']));

      const result = await repository.findReferencedS3Keys([
        'k-legacy',
        'k-track',
        'k-both',
        'k-free',
      ]);

      expect(result.sort()).toEqual(['k-both', 'k-legacy', 'k-track']);
    });

    it('reads both models for exactly the given keys, withdrawn formats included', async () => {
      formats.distinct.mockReturnValueOnce(fakeQuery([]));
      files.distinct.mockReturnValueOnce(fakeQuery([]));

      await repository.findReferencedS3Keys(['k1', 'k2']);

      const filter = { s3Key: { $in: ['k1', 'k2'] } };
      expect([formats.distinct.mock.calls, files.distinct.mock.calls]).toEqual([
        [['s3Key', filter]],
        [['s3Key', filter]],
      ]);
    });

    it('answers an empty list without a query', async () => {
      expect(await repository.findReferencedS3Keys([])).toEqual([]);
      expect(formats.distinct).not.toHaveBeenCalled();
    });
  });
});
