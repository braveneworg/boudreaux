/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { Types } from 'mongoose';

import { fakeModel, fakeQuery, useFakeModels } from '@/test-utils/fake-data-model';

import { PurchaseRepository } from './purchase-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const fakes = {
  releasePurchase: fakeModel(),
  release: fakeModel(),
  image: fakeModel(),
  artistRelease: fakeModel(),
  artist: fakeModel(),
  releaseDigitalFormat: fakeModel(),
  releaseDigitalFormatFile: fakeModel(),
  releaseDownload: fakeModel(),
};
const hex = (n: number): string => n.toString(16).padStart(24, '0');
const oid = (n: number): Types.ObjectId => new Types.ObjectId(hex(n));
const [BUYER, RELEASE, ARTIST, MP3, WAV, SILENT] = [1, 2, 3, 4, 5, 6];
const AT = new Date('2026-03-01T00:00:00.000Z');

/** Each fake answers `rows` to the read the collection makes of it. */
const stored = (): void => {
  fakes.releasePurchase.find.mockReturnValue(
    fakeQuery([{ _id: oid(10), userId: oid(BUYER), releaseId: oid(RELEASE), purchasedAt: AT }])
  );
  fakes.release.find.mockReturnValue(fakeQuery([{ _id: oid(RELEASE), title: 'Bring Us' }]));
  fakes.image.find.mockReturnValue(fakeQuery([{ _id: oid(20), releaseId: oid(RELEASE) }]));
  fakes.artistRelease.find.mockReturnValue(
    fakeQuery([{ _id: oid(30), artistId: oid(ARTIST), releaseId: oid(RELEASE), position: 0 }])
  );
  fakes.artist.find.mockReturnValue(
    fakeQuery([{ _id: oid(ARTIST), displayName: 'Lead', slug: 'lead', publishedOn: AT }])
  );
  fakes.releaseDigitalFormat.find.mockReturnValue(
    fakeQuery([
      { _id: oid(MP3), releaseId: oid(RELEASE), formatType: 'MP3_320KBPS' },
      { _id: oid(WAV), releaseId: oid(RELEASE), formatType: 'WAV', fileName: 'all.zip' },
      { _id: oid(SILENT), releaseId: oid(RELEASE), formatType: 'AAC' },
    ])
  );
  fakes.releaseDigitalFormatFile.aggregate.mockReturnValue(
    fakeQuery([{ first: { _id: oid(40), formatId: oid(MP3), fileName: 'a.mp3', s3Key: 'k/a' } }])
  );
  fakes.releaseDownload.find.mockReturnValue(
    fakeQuery([{ releaseId: oid(RELEASE), downloadCount: 3, lastDownloadedAt: AT }])
  );
};

describe('PurchaseRepository.findAllByUser', () => {
  beforeEach(() => {
    useFakeModels(fakes);
    stored();
  });

  it('reads the buyer’s purchases newest first', async () => {
    await PurchaseRepository.findAllByUser(hex(BUYER));

    expect(fakes.releasePurchase.find.mock.calls).toEqual([[{ userId: hex(BUYER) }]]);
    expect(fakes.releasePurchase.find.mock.results[0]?.value.chain).toEqual([
      ['sort', { purchasedAt: -1, _id: -1 }],
      ['lean'],
    ]);
  });

  it('reads the full credit order with the gate fields the byline rule needs (ADR-0015)', async () => {
    const [{ release }] = await PurchaseRepository.findAllByUser(hex(BUYER));

    expect(fakes.artist.find.mock.calls[0]?.[1]).toEqual({
      _id: 1,
      firstName: 1,
      surname: 1,
      displayName: 1,
      slug: 1,
      publishedOn: 1,
      deletedOn: 1,
    });
    expect(release.artistReleases).toEqual([
      {
        artist: {
          id: hex(ARTIST),
          firstName: null,
          surname: null,
          displayName: 'Lead',
          slug: 'lead',
          publishedOn: AT,
          deletedOn: null,
        },
      },
    ]);
  });

  it('reads every active format holding a file, each with its first track and key', async () => {
    const [{ release }] = await PurchaseRepository.findAllByUser(hex(BUYER));

    expect(fakes.releaseDigitalFormat.find.mock.calls[0]?.[0]).toEqual({
      releaseId: { $in: [hex(RELEASE)] },
      deletedAt: null,
    });
    expect(release.digitalFormats).toEqual([
      { formatType: 'MP3_320KBPS', fileName: null, files: [{ fileName: 'a.mp3', s3Key: 'k/a' }] },
      { formatType: 'WAV', fileName: 'all.zip', files: [] },
    ]);
  });

  it('carries the release with its images and the buyer’s own downloads', async () => {
    const [purchase] = await PurchaseRepository.findAllByUser(hex(BUYER));

    expect(fakes.releaseDownload.find.mock.calls[0]?.[0]).toEqual({
      userId: hex(BUYER),
      releaseId: { $in: [hex(RELEASE)] },
    });
    expect({
      id: purchase?.id,
      title: purchase?.release.title,
      images: purchase?.release.images.map(({ id }) => id),
      downloads: purchase?.release.releaseDownloads,
    }).toEqual({
      id: hex(10),
      title: 'Bring Us',
      images: [hex(20)],
      downloads: [{ downloadCount: 3, lastDownloadedAt: AT }],
    });
  });

  it('leaves out a purchase whose release is not stored', async () => {
    fakes.release.find.mockReturnValue(fakeQuery([]));

    expect(await PurchaseRepository.findAllByUser(hex(BUYER))).toEqual([]);
  });

  it('answers an empty collection, reading nothing more, for a buyer with no purchases', async () => {
    fakes.releasePurchase.find.mockReturnValue(fakeQuery([]));

    expect(await PurchaseRepository.findAllByUser(hex(BUYER))).toEqual([]);
    expect(fakes.release.find.mock.calls).toEqual([]);
  });
});
