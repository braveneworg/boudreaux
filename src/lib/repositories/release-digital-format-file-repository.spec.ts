/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { fakeModel, fakeQuery, useFakeModels } from '@/test-utils/fake-data-model';

import { ReleaseDigitalFormatFileRepository } from './release-digital-format-file-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const files = fakeModel();
const FILE_ID = '507f1f77bcf86cd799439011';
const FORMAT_ID = '507f1f77bcf86cd799439012';
const STAMP = new Date('2026-04-01T00:00:00.000Z');

/** A track file document as `lean()` reads it. */
const storedFile = (fields: Record<string, unknown> = {}): Record<string, unknown> => ({
  _id: FILE_ID,
  formatId: FORMAT_ID,
  trackNumber: 1,
  title: 'Track 1',
  duration: 180,
  s3Key: 'releases/r/digital-formats/MP3_320KBPS/tracks/01.mp3',
  fileName: '01.mp3',
  fileSize: BigInt(5_000_000),
  mimeType: 'audio/mpeg',
  checksum: null,
  uploadedAt: STAMP,
  createdAt: STAMP,
  updatedAt: STAMP,
  ...fields,
});

/** The row `storedFile` reads as. */
const fileRow = (fields: Record<string, unknown> = {}): Record<string, unknown> => {
  const { _id, ...rest } = storedFile(fields);
  return { id: _id, ...rest };
};

describe('ReleaseDigitalFormatFileRepository', () => {
  const repository = new ReleaseDigitalFormatFileRepository();

  beforeEach(() => useFakeModels({ releaseDigitalFormatFile: files }));

  describe('create', () => {
    it('stores a single track file and returns it', async () => {
      files.create.mockResolvedValueOnce({ toObject: () => storedFile() });
      const data = {
        formatId: FORMAT_ID,
        trackNumber: 1,
        s3Key: 'releases/r/digital-formats/MP3_320KBPS/tracks/01.mp3',
        fileName: '01.mp3',
        fileSize: BigInt(5_000_000),
        mimeType: 'audio/mpeg',
      };

      expect(await repository.create(data)).toEqual(fileRow());
      expect(files.create.mock.calls).toEqual([[data]]);
    });
  });

  describe('findAllByFormatId', () => {
    it('reads a format’s files in track order', async () => {
      const reading = fakeQuery([storedFile(), storedFile({ _id: FORMAT_ID, trackNumber: 2 })]);
      files.find.mockReturnValueOnce(reading);

      const result = await repository.findAllByFormatId(FORMAT_ID);

      expect(result.map(({ trackNumber }) => trackNumber)).toEqual([1, 2]);
      expect([files.find.mock.calls, reading.chain]).toEqual([
        [[{ formatId: FORMAT_ID }]],
        [['sort', { trackNumber: 1 }], ['lean']],
      ]);
    });
  });

  describe('findByFormatAndTrack', () => {
    it('reads one track of a format', async () => {
      files.findOne.mockReturnValueOnce(fakeQuery(storedFile()));

      expect(await repository.findByFormatAndTrack(FORMAT_ID, 1)).toEqual(fileRow());
      expect(files.findOne.mock.calls).toEqual([[{ formatId: FORMAT_ID, trackNumber: 1 }]]);
    });

    it('answers null when the format has no such track', async () => {
      files.findOne.mockReturnValueOnce(fakeQuery(null));

      expect(await repository.findByFormatAndTrack(FORMAT_ID, 99)).toBeNull();
    });
  });

  describe('deleteAllByFormatId', () => {
    it('deletes every file of a format and answers how many went', async () => {
      files.deleteMany.mockReturnValueOnce(fakeQuery({ deletedCount: 3 }));

      expect(await repository.deleteAllByFormatId(FORMAT_ID)).toBe(3);
      expect(files.deleteMany.mock.calls).toEqual([[{ formatId: FORMAT_ID }]]);
    });
  });

  describe('deleteById', () => {
    it('deletes one file and returns it, failing when there is none', async () => {
      const deleting = fakeQuery(storedFile());
      files.findOneAndDelete.mockReturnValueOnce(deleting);

      expect(await repository.deleteById(FILE_ID)).toEqual(fileRow());
      expect([files.findOneAndDelete.mock.calls, deleting.chain]).toEqual([
        [[{ _id: FILE_ID }]],
        [['orFail'], ['lean']],
      ]);
    });

    it('surfaces no such file as a NOT_FOUND DataError', async () => {
      files.findOneAndDelete.mockReturnValueOnce(
        fakeQuery(null, Object.assign(new Error('none'), { name: 'DocumentNotFoundError' }))
      );

      await expect(repository.deleteById(FILE_ID)).rejects.toMatchObject({
        name: 'DataError',
        code: 'NOT_FOUND',
      });
    });
  });

  describe('getFileCount', () => {
    it('counts a format’s files', async () => {
      files.countDocuments.mockReturnValueOnce(fakeQuery(5));

      expect(await repository.getFileCount(FORMAT_ID)).toBe(5);
      expect(files.countDocuments.mock.calls).toEqual([[{ formatId: FORMAT_ID }]]);
    });
  });
});
