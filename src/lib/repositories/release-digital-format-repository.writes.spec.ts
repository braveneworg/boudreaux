/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { Types } from 'mongoose';

import {
  FORMAT_ID,
  RELEASE_ID,
  STAMP,
  rowOf,
  storedFormat,
} from '@/test-utils/digital-format-rows';
import {
  FAKE_SESSION,
  NO_DOCUMENT,
  fakeModel,
  fakeQuery,
  useFakeModels,
} from '@/test-utils/fake-data-model';

import { ReleaseDigitalFormatRepository } from './release-digital-format-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const fakes = {
  releaseDigitalFormat: fakeModel(),
  releaseDigitalFormatFile: fakeModel(),
  featuredArtist: fakeModel(),
};
const { releaseDigitalFormat: formats, releaseDigitalFormatFile: files } = fakes;
const NOW = new Date('2026-05-01T00:00:00.000Z');
const KEY = { releaseId: RELEASE_ID, formatType: 'FLAC' };
const AFTER = { returnDocument: 'after' };

/** Have the next update answer the format stored with `fields`, and hand back its query. */
const updatedTo = (
  fields: Record<string, unknown>,
  failure?: Error
): ReturnType<typeof fakeQuery> => {
  const updating = fakeQuery(storedFormat(fields), failure);
  formats.findOneAndUpdate.mockReturnValueOnce(updating);
  return updating;
};

describe('ReleaseDigitalFormatRepository writes', () => {
  const repository = ReleaseDigitalFormatRepository;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    useFakeModels(fakes);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('softDelete', () => {
    it('withdraws the format by stamping deletedAt now', async () => {
      const updating = updatedTo({ deletedAt: NOW });

      expect(await repository.softDelete(RELEASE_ID, 'FLAC')).toEqual(
        rowOf(storedFormat({ deletedAt: NOW }))
      );
      expect([formats.findOneAndUpdate.mock.calls, updating.chain]).toEqual([
        [[KEY, { $set: { deletedAt: NOW } }, AFTER]],
        [['orFail'], ['lean']],
      ]);
    });

    it('keeps the S3 key for restoration within the grace period', async () => {
      updatedTo({ deletedAt: NOW });

      const withdrawn = await repository.softDelete(RELEASE_ID, 'FLAC');

      expect(withdrawn.s3Key).toBe(storedFormat().s3Key);
      expect(formats.findOneAndUpdate.mock.calls[0]?.[1]).toEqual({ $set: { deletedAt: NOW } });
    });
  });

  describe('updateS3Key', () => {
    it('moves the format’s key', async () => {
      updatedTo({ s3Key: 'moved' });

      expect((await repository.updateS3Key(RELEASE_ID, 'FLAC', 'moved')).s3Key).toBe('moved');
      expect(formats.findOneAndUpdate.mock.calls).toEqual([
        [KEY, { $set: { s3Key: 'moved' } }, AFTER],
      ]);
    });

    it('surfaces a format that does not exist as a NOT_FOUND DataError', async () => {
      updatedTo({}, NO_DOCUMENT);

      await expect(repository.updateS3Key(RELEASE_ID, 'WAV', 'moved')).rejects.toMatchObject({
        name: 'DataError',
        code: 'NOT_FOUND',
      });
    });
  });

  describe('restore', () => {
    it('restores a withdrawn format by setting deletedAt to null', async () => {
      updatedTo({ deletedAt: null });

      expect((await repository.restore(RELEASE_ID, 'FLAC')).deletedAt).toBeNull();
      expect(formats.findOneAndUpdate.mock.calls).toEqual([
        [KEY, { $set: { deletedAt: null } }, AFTER],
      ]);
    });
  });

  describe('hardDelete', () => {
    it('reads the format in the delete’s transaction, then deletes it by the delete rules', async () => {
      const formatId = new Types.ObjectId(FORMAT_ID);
      const reading = fakeQuery(storedFormat({ _id: formatId }));
      formats.findOne.mockReturnValueOnce(reading);
      formats.find.mockReturnValueOnce(fakeQuery([{ _id: formatId }]));
      files.find.mockReturnValueOnce(fakeQuery([]));
      files.deleteMany.mockReturnValueOnce(fakeQuery({ deletedCount: 0 }));
      fakes.featuredArtist.updateMany.mockReturnValueOnce(fakeQuery({ modifiedCount: 1 }));
      formats.deleteMany.mockReturnValueOnce(fakeQuery({ deletedCount: 1 }));

      const deleted = await repository.hardDelete(RELEASE_ID, 'FLAC');

      expect(deleted).toEqual(rowOf(storedFormat({ _id: FORMAT_ID })));
      expect([formats.findOne.mock.calls, reading.chain]).toEqual([
        [[KEY]],
        [['session', FAKE_SESSION], ['orFail'], ['lean']],
      ]);
      expect({
        rules: formats.find.mock.calls,
        tracks: files.find.mock.calls[0]?.[0],
        tracksDeleted: files.deleteMany.mock.calls,
        spotlights: fakes.featuredArtist.updateMany.mock.calls,
        deleted: formats.deleteMany.mock.calls,
      }).toEqual({
        rules: [[{ _id: formatId }, { _id: 1 }]],
        tracks: { formatId: { $in: [formatId] } },
        tracksDeleted: [[{ formatId: { $in: [formatId] } }]],
        spotlights: [
          [{ digitalFormatId: { $in: [formatId] } }, { $set: { digitalFormatId: null } }],
        ],
        deleted: [[{ _id: { $in: [formatId] } }]],
      });
    });
  });

  describe('findExpiredDeleted', () => {
    it('finds the formats withdrawn before the date, in stored order', async () => {
      const reading = fakeQuery([storedFormat({ deletedAt: STAMP })]);
      formats.find.mockReturnValueOnce(reading);

      expect(await repository.findExpiredDeleted(NOW)).toEqual([
        rowOf(storedFormat({ deletedAt: STAMP })),
      ]);
      expect([formats.find.mock.calls, reading.chain]).toEqual([
        [[{ deletedAt: { $lt: NOW } }]],
        [['sort', { _id: 1 }], ['lean']],
      ]);
    });
  });
});
