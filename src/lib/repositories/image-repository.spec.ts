/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { Error as MongooseError, Types } from 'mongoose';

import { FAKE_SESSION, fakeModel, fakeQuery, useFakeModels } from '@/test-utils/fake-data-model';

import { ImageRepository } from './image-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const IMAGE = new Types.ObjectId('64b7f0c2a1b2c3d4e5f60719');
const OTHER_IMAGE = new Types.ObjectId('64b7f0c2a1b2c3d4e5f6071a');
const RELEASE = new Types.ObjectId('64b7f0c2a1b2c3d4e5f60718');
const IMAGE_ID = IMAGE.toHexString();
const RELEASE_ID = RELEASE.toHexString();
const CREATED = new Date('2026-01-02T03:04:05.000Z');

const images = fakeModel();

const notFound = (): Error => new MongooseError.DocumentNotFoundError('No document found');

describe('ImageRepository', () => {
  beforeEach(() => useFakeModels({ image: images }));

  describe('findManyByOwner', () => {
    it('finds the ids of the images of one release', async () => {
      const query = fakeQuery([{ _id: IMAGE }]);
      images.find.mockReturnValueOnce(query);

      const result = await ImageRepository.findManyByOwner({ releaseId: RELEASE_ID });

      expect(result).toEqual([{ id: IMAGE_ID }]);
      expect(images.find.mock.calls).toEqual([[{ releaseId: RELEASE_ID }, { _id: 1 }]]);
      expect(query.chain).toEqual([['lean']]);
    });
  });

  describe('create', () => {
    it('stores the data as given and answers the stored row', async () => {
      const data = {
        src: 'x',
        caption: 'cap',
        altText: 'alt',
        releaseId: RELEASE_ID,
        sortOrder: 0,
      };
      images.create.mockResolvedValueOnce({
        toObject: () => ({ _id: IMAGE, ...data, releaseId: RELEASE, createdAt: CREATED }),
      });

      const result = await ImageRepository.create(data);

      expect(result).toEqual({
        id: IMAGE_ID,
        ...data,
        urlId: null,
        createdAt: CREATED,
        updatedAt: null,
      });
      expect(images.create.mock.calls).toEqual([[data]]);
    });
  });

  describe('findSourceById', () => {
    it('reads only the id, src, and owner of one image', async () => {
      const query = fakeQuery({ _id: IMAGE, src: 'https://cdn/x.jpg', releaseId: RELEASE });
      images.findById.mockReturnValueOnce(query);

      const result = await ImageRepository.findSourceById(IMAGE_ID);

      expect(result).toEqual({ id: IMAGE_ID, src: 'https://cdn/x.jpg', releaseId: RELEASE_ID });
      expect(images.findById.mock.calls).toEqual([[IMAGE_ID, { _id: 1, src: 1, releaseId: 1 }]]);
      expect(query.chain).toEqual([['lean']]);
    });

    it('answers null when no image has the id', async () => {
      images.findById.mockReturnValueOnce(fakeQuery(null));

      await expect(ImageRepository.findSourceById(IMAGE_ID)).resolves.toBeNull();
    });
  });

  describe('delete', () => {
    it('deletes the image by id, failing when none went', async () => {
      const query = fakeQuery({ deletedCount: 1 });
      images.deleteOne.mockReturnValueOnce(query);

      await ImageRepository.delete(IMAGE_ID);

      expect(images.deleteOne.mock.calls).toEqual([[{ _id: IMAGE_ID }]]);
      expect(query.chain).toEqual([['orFail']]);
    });

    it('throws NOT_FOUND when no image has the id, as Prisma did', async () => {
      images.deleteOne.mockReturnValueOnce(fakeQuery(undefined, notFound()));

      await expect(ImageRepository.delete(IMAGE_ID)).rejects.toMatchObject({
        name: 'DataError',
        code: 'NOT_FOUND',
      });
    });
  });

  describe('findListingByRelease', () => {
    it("lists a release's images in sort order with the listing projection", async () => {
      const query = fakeQuery([{ _id: IMAGE, src: 'x', sortOrder: 0 }]);
      images.find.mockReturnValueOnce(query);

      const result = await ImageRepository.findListingByRelease(RELEASE_ID);

      expect(result).toEqual([
        { id: IMAGE_ID, src: 'x', caption: null, altText: null, sortOrder: 0 },
      ]);
      expect(images.find.mock.calls).toEqual([
        [{ releaseId: RELEASE_ID }, { _id: 1, src: 1, caption: 1, altText: 1, sortOrder: 1 }],
      ]);
      expect(query.chain).toEqual([['sort', { sortOrder: 1 }], ['lean']]);
    });
  });

  describe('updateMetadata', () => {
    it('writes caption and alt text to the image, failing when none matched', async () => {
      const query = fakeQuery({ matchedCount: 1 });
      images.updateOne.mockReturnValueOnce(query);

      await ImageRepository.updateMetadata(IMAGE_ID, { caption: 'Cap', altText: 'Alt' });

      expect(images.updateOne.mock.calls).toEqual([
        [{ _id: IMAGE_ID }, { $set: { caption: 'Cap', altText: 'Alt' } }],
      ]);
      expect(query.chain).toEqual([['orFail']]);
    });
  });

  describe('reorder', () => {
    it('assigns each image its index as sortOrder inside one transaction', async () => {
      const first = fakeQuery({ matchedCount: 1 });
      const second = fakeQuery({ matchedCount: 1 });
      images.updateOne.mockReturnValueOnce(first).mockReturnValueOnce(second);

      await ImageRepository.reorder([IMAGE_ID, OTHER_IMAGE.toHexString()]);

      expect(images.updateOne.mock.calls).toEqual([
        [{ _id: IMAGE_ID }, { $set: { sortOrder: 0 } }],
        [{ _id: OTHER_IMAGE.toHexString() }, { $set: { sortOrder: 1 } }],
      ]);
      expect([first.chain, second.chain]).toEqual([
        [['session', FAKE_SESSION], ['orFail']],
        [['session', FAKE_SESSION], ['orFail']],
      ]);
    });

    it('throws NOT_FOUND when an id names no image', async () => {
      images.updateOne.mockReturnValueOnce(fakeQuery(undefined, notFound()));

      await expect(ImageRepository.reorder([IMAGE_ID])).rejects.toMatchObject({
        name: 'DataError',
        code: 'NOT_FOUND',
      });
    });
  });
});
