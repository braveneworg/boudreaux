/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  FILE_ID,
  FORMAT_ID,
  RELEASE_ID,
  STAMP,
  rowOf,
  storedFile,
  storedFormat,
} from '@/test-utils/digital-format-rows';
import { FAKE_SESSION, fakeModel, fakeQuery, useFakeModels } from '@/test-utils/fake-data-model';

import { ReleaseDigitalFormatRepository } from './release-digital-format-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const formats = fakeModel();
const files = fakeModel();
const releases = fakeModel();
const ACTIVE = { deletedAt: null };
const SECOND_FILE = '507f1f77bcf86cd799439014';

/** Have the next file read answer these stored files. */
const filesStored = (stored: Array<Record<string, unknown>>): ReturnType<typeof fakeQuery> => {
  const reading = fakeQuery(stored);
  files.find.mockReturnValueOnce(reading);
  return reading;
};

describe('ReleaseDigitalFormatRepository reads and create', () => {
  const repository = new ReleaseDigitalFormatRepository();

  beforeEach(() =>
    useFakeModels({
      releaseDigitalFormat: formats,
      releaseDigitalFormatFile: files,
      release: releases,
    })
  );

  describe('create', () => {
    const data = {
      release: { connect: { id: RELEASE_ID } },
      formatType: 'FLAC',
      s3Key: 'k',
      fileSize: BigInt(1_048_576),
      uploadedAt: STAMP,
    };

    it('creates the format on its stored release, in one transaction', async () => {
      const checking = fakeQuery(1);
      releases.countDocuments.mockReturnValueOnce(checking);
      formats.create.mockResolvedValueOnce([{ toObject: () => storedFormat() }]);

      expect(await repository.create(data)).toEqual(rowOf(storedFormat()));
      expect(releases.countDocuments.mock.calls).toEqual([[{ _id: { $in: [RELEASE_ID] } }]]);
      expect(checking.chain).toEqual([['session', FAKE_SESSION]]);
      expect(formats.create.mock.calls).toEqual([
        [
          [
            {
              releaseId: RELEASE_ID,
              formatType: 'FLAC',
              s3Key: 'k',
              fileSize: BigInt(1_048_576),
              uploadedAt: STAMP,
            },
          ],
          { session: FAKE_SESSION },
        ],
      ]);
    });

    it('refuses a second format of the type as a DUPLICATE DataError', async () => {
      releases.countDocuments.mockReturnValueOnce(fakeQuery(1));
      formats.create.mockRejectedValueOnce(Object.assign(new Error('dup'), { code: 11000 }));

      await expect(repository.create(data)).rejects.toMatchObject({
        name: 'DataError',
        code: 'DUPLICATE',
      });
    });

    it('refuses a release that is not stored as NOT_FOUND, creating nothing', async () => {
      releases.countDocuments.mockReturnValueOnce(fakeQuery(0));

      await expect(repository.create(data)).rejects.toMatchObject({
        name: 'DataError',
        code: 'NOT_FOUND',
      });
      expect(formats.create).not.toHaveBeenCalled();
    });
  });

  describe('findByReleaseAndFormat', () => {
    it('reads the active format of the type with its files in track order', async () => {
      formats.findOne.mockReturnValueOnce(fakeQuery(storedFormat()));
      const reading = filesStored([storedFile(), storedFile({ _id: SECOND_FILE, trackNumber: 2 })]);

      expect(await repository.findByReleaseAndFormat(RELEASE_ID, 'FLAC')).toEqual({
        ...rowOf(storedFormat()),
        files: [rowOf(storedFile()), rowOf(storedFile({ _id: SECOND_FILE, trackNumber: 2 }))],
      });
      expect(formats.findOne.mock.calls).toEqual([
        [{ releaseId: RELEASE_ID, formatType: 'FLAC', ...ACTIVE }],
      ]);
      expect([files.find.mock.calls, reading.chain]).toEqual([
        [[{ formatId: { $in: [FORMAT_ID] } }]],
        [['sort', { trackNumber: 1 }], ['session', null], ['lean']],
      ]);
    });

    it('answers null, reading no files, when the release has no such format', async () => {
      formats.findOne.mockReturnValueOnce(fakeQuery(null));

      expect(await repository.findByReleaseAndFormat(RELEASE_ID, 'WAV')).toBeNull();
      expect(files.find).not.toHaveBeenCalled();
    });

    it('leaves a withdrawn format out by its filter', async () => {
      formats.findOne.mockReturnValueOnce(fakeQuery(null));

      await repository.findByReleaseAndFormat(RELEASE_ID, 'FLAC');

      expect(formats.findOne.mock.calls[0]?.[0]).toMatchObject(ACTIVE);
    });
  });

  describe('findAllByRelease', () => {
    it('reads the release’s active formats in stored order, each with its files', async () => {
      const reading = fakeQuery([
        storedFormat(),
        storedFormat({ _id: SECOND_FILE, formatType: 'WAV' }),
      ]);
      formats.find.mockReturnValueOnce(reading);
      filesStored([storedFile()]);

      const found = await repository.findAllByRelease(RELEASE_ID);

      expect(
        found.map(({ id, files: owned }) => [id, owned.map(({ id: fileId }) => fileId)])
      ).toEqual([
        [FORMAT_ID, [FILE_ID]],
        [SECOND_FILE, []],
      ]);
      expect([formats.find.mock.calls, reading.chain]).toEqual([
        [[{ releaseId: RELEASE_ID, ...ACTIVE }]],
        [['sort', { _id: 1 }], ['lean']],
      ]);
    });

    it('answers no formats, reading no files, when the release has none', async () => {
      formats.find.mockReturnValueOnce(fakeQuery([]));

      expect(await repository.findAllByRelease(RELEASE_ID)).toEqual([]);
      expect(files.find).not.toHaveBeenCalled();
    });
  });

  describe('findAllByReleaseIncludingWithdrawn', () => {
    it('reads every format of the release, withdrawn ones included, with files', async () => {
      formats.find.mockReturnValueOnce(fakeQuery([storedFormat({ deletedAt: STAMP })]));
      filesStored([storedFile()]);

      expect(await repository.findAllByReleaseIncludingWithdrawn(RELEASE_ID)).toEqual([
        { ...rowOf(storedFormat({ deletedAt: STAMP })), files: [rowOf(storedFile())] },
      ]);
      expect(formats.find.mock.calls).toEqual([[{ releaseId: RELEASE_ID }]]);
    });
  });

  describe('findActiveByReleaseAndFormat', () => {
    it('filters with the active filter and returns the bare format', async () => {
      formats.findOne.mockReturnValueOnce(fakeQuery(storedFormat()));

      expect(await repository.findActiveByReleaseAndFormat(RELEASE_ID, 'FLAC')).toEqual(
        rowOf(storedFormat())
      );
      expect(formats.findOne.mock.calls).toEqual([
        [{ releaseId: RELEASE_ID, formatType: 'FLAC', ...ACTIVE }],
      ]);
      expect(files.find).not.toHaveBeenCalled();
    });

    it('returns null when no active format matches', async () => {
      formats.findOne.mockReturnValueOnce(fakeQuery(null));

      expect(await repository.findActiveByReleaseAndFormat(RELEASE_ID, 'FLAC')).toBeNull();
    });
  });
});
