/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { fakeModel, fakeQuery, useFakeModels } from '@/test-utils/fake-data-model';

import { containsText } from './_internal/filter-kit';
import { playableFormatFilter } from './_internal/playable-formats';
import { listedRelease } from './_internal/visibility';
import { ReleaseDigitalFormatFileRepository } from './release-digital-format-file-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const fakes = {
  releaseDigitalFormatFile: fakeModel(),
  releaseDigitalFormat: fakeModel(),
  release: fakeModel(),
  artistRelease: fakeModel(),
  artist: fakeModel(),
};
const { releaseDigitalFormatFile: files, releaseDigitalFormat: formats, release: releases } = fakes;
const hex = (n: number): string => n.toString(16).padStart(24, '0');
const [FILE, FORMAT, RELEASE, ARTIST] = [hex(1), hex(2), hex(3), hex(4)];
const AT = new Date('2026-04-01T00:00:00.000Z');
const TRACK_PROJECTION = {
  _id: 1,
  trackNumber: 1,
  title: 1,
  duration: 1,
  s3Key: 1,
  fileName: 1,
  mimeType: 1,
  formatId: 1,
};
const STORED_FILE = { _id: FILE, formatId: FORMAT, trackNumber: 1, title: 'Alpha', s3Key: 'k/1' };

/** The format, release and credit reads that join a file to its release. */
const releaseGraphStored = (): void => {
  formats.find.mockReturnValueOnce(
    fakeQuery([{ _id: FORMAT, formatType: 'MP3_320KBPS', releaseId: RELEASE }])
  );
  releases.find.mockReturnValueOnce(
    fakeQuery([{ _id: RELEASE, title: 'Bring Us', coverArt: 'c.jpg', publishedAt: AT }])
  );
  fakes.artistRelease.find.mockReturnValueOnce(
    fakeQuery([{ _id: hex(9), artistId: ARTIST, releaseId: RELEASE, position: 0 }])
  );
  fakes.artist.find.mockReturnValueOnce(fakeQuery([{ _id: ARTIST, displayName: 'Lead' }]));
};

const TRACK_WITH_RELEASE = {
  id: FILE,
  trackNumber: 1,
  title: 'Alpha',
  duration: null,
  s3Key: 'k/1',
  fileName: null,
  mimeType: null,
  format: {
    formatType: 'MP3_320KBPS',
    releaseId: RELEASE,
    release: {
      id: RELEASE,
      title: 'Bring Us',
      coverArt: 'c.jpg',
      publishedAt: AT,
      artistReleases: [
        {
          artist: {
            displayName: 'Lead',
            firstName: null,
            surname: null,
            publishedOn: null,
            deletedOn: null,
          },
        },
      ],
    },
  },
};

describe('ReleaseDigitalFormatFileRepository graph reads', () => {
  const repository = ReleaseDigitalFormatFileRepository;

  beforeEach(() => useFakeModels(fakes));

  describe('findManyByIdsWithRelease', () => {
    it('reads the files by id, never their size, joined to format, release and credits', async () => {
      const reading = fakeQuery([STORED_FILE]);
      files.find.mockReturnValueOnce(reading);
      releaseGraphStored();

      expect(await repository.findManyByIdsWithRelease([FILE, hex(8)])).toEqual([
        TRACK_WITH_RELEASE,
      ]);
      // BigInt breaks JSON serialisation, so the size is never read.
      expect(files.find.mock.calls).toEqual([[{ _id: { $in: [FILE, hex(8)] } }, TRACK_PROJECTION]]);
      expect(reading.chain).toEqual([['sort', { _id: 1 }], ['lean']]);
    });

    it('answers no files, reading nothing, for no ids', async () => {
      expect(await repository.findManyByIdsWithRelease([])).toEqual([]);
      expect(files.find.mock.calls).toEqual([]);
    });

    it('leaves out a file whose format or release is not stored', async () => {
      files.find.mockReturnValueOnce(fakeQuery([STORED_FILE]));
      formats.find.mockReturnValueOnce(fakeQuery([]));
      releases.find.mockReturnValueOnce(fakeQuery([]));
      fakes.artistRelease.find.mockReturnValueOnce(fakeQuery([]));
      fakes.artist.find.mockReturnValueOnce(fakeQuery([]));

      expect(await repository.findManyByIdsWithRelease([FILE])).toEqual([]);
    });
  });

  describe('searchTracksByTitle', () => {
    it('searches titles of the active MP3 formats on listed releases, in title order', async () => {
      formats.find.mockReturnValueOnce(fakeQuery([{ _id: FORMAT, releaseId: RELEASE }]));
      releases.distinct.mockReturnValueOnce(fakeQuery([RELEASE]));
      const searching = fakeQuery([STORED_FILE]);
      files.find.mockReturnValueOnce(searching);
      releaseGraphStored();

      expect(await repository.searchTracksByTitle('alp', 10)).toEqual([TRACK_WITH_RELEASE]);
      expect({
        formats: formats.find.mock.calls[0],
        releases: releases.distinct.mock.calls[0],
        files: files.find.mock.calls[0],
        chain: searching.chain,
      }).toEqual({
        formats: [playableFormatFilter, { _id: 1, releaseId: 1 }],
        releases: ['_id', { _id: { $in: [RELEASE] }, ...listedRelease.filter }],
        files: [{ title: containsText('alp'), formatId: { $in: [FORMAT] } }, TRACK_PROJECTION],
        chain: [['sort', { title: 1, _id: 1 }], ['limit', 10], ['lean']],
      });
    });

    it('drops the format of an unlisted release from the search', async () => {
      formats.find.mockReturnValueOnce(fakeQuery([{ _id: FORMAT, releaseId: RELEASE }]));
      releases.distinct.mockReturnValueOnce(fakeQuery([]));
      files.find.mockReturnValueOnce(fakeQuery([]));

      await repository.searchTracksByTitle('alp', 5);

      expect(files.find.mock.calls[0]?.[0]).toEqual({
        title: containsText('alp'),
        formatId: { $in: [] },
      });
    });
  });

  describe('findManyByReleaseIdsAndFormatType', () => {
    it('reads the files of the active format of that type on the listed releases asked for', async () => {
      releases.distinct.mockReturnValueOnce(fakeQuery([RELEASE]));
      formats.find.mockReturnValueOnce(
        fakeQuery([{ _id: FORMAT, formatType: 'FLAC', releaseId: RELEASE }])
      );
      files.find.mockReturnValueOnce(
        fakeQuery([{ _id: FILE, formatId: FORMAT, trackNumber: 1, s3Key: 'k/1', fileName: 'a' }])
      );

      const result = await repository.findManyByReleaseIdsAndFormatType([RELEASE, hex(7)], 'FLAC');

      expect(result).toEqual([
        {
          id: FILE,
          trackNumber: 1,
          s3Key: 'k/1',
          fileName: 'a',
          format: { formatType: 'FLAC', releaseId: RELEASE },
        },
      ]);
      expect({
        releases: releases.distinct.mock.calls[0],
        formats: formats.find.mock.calls[0]?.[0],
        files: files.find.mock.calls[0],
      }).toEqual({
        releases: ['_id', { _id: { $in: [RELEASE, hex(7)] }, ...listedRelease.filter }],
        formats: { releaseId: { $in: [RELEASE] }, formatType: 'FLAC', deletedAt: null },
        files: [
          { formatId: { $in: [FORMAT] } },
          { _id: 1, trackNumber: 1, s3Key: 1, fileName: 1, formatId: 1 },
        ],
      });
    });
  });

  it('asks nothing for the songs of no pictures', async () => {
    await expect(ReleaseDigitalFormatFileRepository.findPlayableByIds([])).resolves.toEqual([]);
    expect(files.find).not.toHaveBeenCalled();
  });
});
