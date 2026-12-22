/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  FAKE_SESSION,
  NO_DOCUMENT,
  fakeModel,
  fakeQuery,
  useFakeModels,
} from '@/test-utils/fake-data-model';
import {
  DATE_ID,
  IMAGE_ID,
  IMAGE_UPLOAD,
  TOUR_ID,
  rowOf,
  storedTourImage,
} from '@/test-utils/tour-rows';

import { ImageRepository } from './image-repository';
import { TourDateImageRepository } from './tour-date-image-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const SECOND_ID = '507f1f77bcf86cd799439036';
const AFTER = { returnDocument: 'after' };

/** Both repositories follow the same rules, each with an owner of its own. */
const REPOSITORIES = [
  {
    name: 'ImageRepository',
    ownerId: TOUR_ID,
    owned: { tourId: TOUR_ID },
    keys: { image: 'tourImage', owner: 'tour' } as const,
    repository: ImageRepository,
    list: ImageRepository.findByTourId,
    deleteAll: ImageRepository.deleteByTourId,
    createWithinCap: (cap: number) =>
      ImageRepository.createWithinCap({ tourId: TOUR_ID, ...IMAGE_UPLOAD }, cap),
  },
  {
    name: 'TourDateImageRepository',
    ownerId: DATE_ID,
    owned: { tourDateId: DATE_ID },
    keys: { image: 'tourDateImage', owner: 'tourDate' } as const,
    repository: TourDateImageRepository,
    list: TourDateImageRepository.findByTourDateId,
    deleteAll: TourDateImageRepository.deleteByTourDateId,
    createWithinCap: (cap: number) =>
      TourDateImageRepository.createWithinCap({ tourDateId: DATE_ID, ...IMAGE_UPLOAD }, cap),
  },
];

describe.each(REPOSITORIES)('$name', (subject) => {
  const { ownerId, owned, keys, repository, list, deleteAll, createWithinCap } = subject;
  const images = fakeModel();
  const owners = fakeModel();
  const first = storedTourImage(owned);
  const second = storedTourImage(owned, { _id: SECOND_ID, displayOrder: 1 });

  beforeEach(() => {
    useFakeModels({ [keys.image]: images, [keys.owner]: owners });
  });

  describe('reads', () => {
    it('lists the images of the owner in display order', async () => {
      const reading = fakeQuery([first, second]);
      images.find.mockReturnValueOnce(reading);

      expect(await list(ownerId)).toEqual([rowOf(first), rowOf(second)]);
      expect([images.find.mock.calls, reading.chain]).toEqual([
        [[owned]],
        [['sort', { displayOrder: 1, _id: 1 }], ['lean']],
      ]);
    });

    it('lists nothing for an owner with no images', async () => {
      images.find.mockReturnValueOnce(fakeQuery([]));

      expect(await list(ownerId)).toEqual([]);
    });

    it('surfaces a failed read as a DataError', async () => {
      images.find.mockReturnValueOnce(fakeQuery(null, new Error('Database connection failed')));

      await expect(list(ownerId)).rejects.toMatchObject({ name: 'DataError' });
    });

    it('finds an image by its id', async () => {
      images.findById.mockReturnValueOnce(fakeQuery(first));

      expect(await repository.findById(IMAGE_ID)).toEqual(rowOf(first));
      expect(images.findById.mock.calls).toEqual([[IMAGE_ID]]);
    });

    it('answers null for an image that is not stored', async () => {
      images.findById.mockReturnValueOnce(fakeQuery(null));

      expect(await repository.findById(IMAGE_ID)).toBeNull();
    });

    it.each([5, 0])('counts the images of the owner: %i', async (count) => {
      images.countDocuments.mockReturnValueOnce(fakeQuery(count));

      expect(await repository.count(ownerId)).toBe(count);
      expect(images.countDocuments.mock.calls).toEqual([[owned]]);
    });
  });

  describe('createWithinCap', () => {
    /** Have the owner be written, then hold `count` images, logging the order. */
    const ownerHolding = (count: number, log: string[]): void => {
      owners.updateOne.mockImplementationOnce(() => {
        log.push('owner written');
        return fakeQuery({ matchedCount: 1 });
      });
      images.countDocuments.mockImplementationOnce(() => {
        log.push('images counted');
        return fakeQuery(count);
      });
    };

    it('writes the owner first, then counts, then stores the image as its last', async () => {
      const log: string[] = [];
      const stored = storedTourImage(owned, { displayOrder: 3 });
      ownerHolding(3, log);
      images.create.mockImplementationOnce(async () => {
        log.push('image stored');
        return [{ toObject: () => stored }];
      });

      expect(await createWithinCap(10)).toEqual(rowOf(stored));
      expect(log).toEqual(['owner written', 'images counted', 'image stored']);
      expect([owners.updateOne.mock.calls, images.create.mock.calls]).toEqual([
        [
          [
            { _id: ownerId },
            // Never the stored stamp again: MongoDB would skip that write.
            [{ $set: { updatedAt: { $max: [expect.any(Date), { $add: ['$updatedAt', 1] }] } } }],
            { timestamps: false, updatePipeline: true },
          ],
        ],
        [[[{ ...owned, ...IMAGE_UPLOAD, displayOrder: 3 }], { session: FAKE_SESSION }]],
      ]);
    });

    it('writes and counts in the transaction', async () => {
      const writing = fakeQuery({ matchedCount: 1 });
      const counting = fakeQuery(10);
      owners.updateOne.mockReturnValueOnce(writing);
      images.countDocuments.mockReturnValueOnce(counting);

      await createWithinCap(10);

      expect([writing.chain, counting.chain]).toEqual([
        [['session', FAKE_SESSION], ['orFail']],
        [['session', FAKE_SESSION]],
      ]);
    });

    it('stores nothing and answers null once the owner holds the cap', async () => {
      ownerHolding(10, []);

      expect(await createWithinCap(10)).toBeNull();
      expect(images.create).not.toHaveBeenCalled();
    });

    it('is NOT_FOUND for an owner that is not stored, counting nothing', async () => {
      owners.updateOne.mockReturnValueOnce(fakeQuery(null, NO_DOCUMENT));

      await expect(createWithinCap(10)).rejects.toMatchObject({ code: 'NOT_FOUND' });
      expect(images.countDocuments).not.toHaveBeenCalled();
    });
  });

  describe('deletes', () => {
    it('deletes an image by its id, answering it', async () => {
      const deleting = fakeQuery(first);
      images.findOneAndDelete.mockReturnValueOnce(deleting);

      expect(await repository.delete(IMAGE_ID)).toEqual(rowOf(first));
      expect([images.findOneAndDelete.mock.calls, deleting.chain]).toEqual([
        [[{ _id: IMAGE_ID }]],
        [['orFail'], ['lean']],
      ]);
    });

    it.each([5, 0])('deletes every image of the owner, answering how many: %i', async (count) => {
      images.deleteMany.mockReturnValueOnce(fakeQuery({ deletedCount: count }));

      expect(await deleteAll(ownerId)).toBe(count);
      expect(images.deleteMany.mock.calls).toEqual([[owned]]);
    });
  });

  describe('order', () => {
    it.each([2, -1])('moves one image to display order %i', async (displayOrder) => {
      const moving = fakeQuery({ ...first, displayOrder });
      images.findOneAndUpdate.mockReturnValueOnce(moving);

      expect(await repository.updateDisplayOrder(IMAGE_ID, displayOrder)).toEqual(
        rowOf({ ...first, displayOrder })
      );
      expect([images.findOneAndUpdate.mock.calls, moving.chain]).toEqual([
        [[{ _id: IMAGE_ID }, { $set: { displayOrder } }, AFTER]],
        [['session', null], ['orFail'], ['lean']],
      ]);
    });

    it('moves several in one transaction, answering them in the order given', async () => {
      const moves = [
        fakeQuery({ ...second, displayOrder: 0 }),
        fakeQuery({ ...first, displayOrder: 1 }),
      ];
      moves.forEach((moving) => images.findOneAndUpdate.mockReturnValueOnce(moving));

      const moved = await repository.reorderImages([
        { id: SECOND_ID, displayOrder: 0 },
        { id: IMAGE_ID, displayOrder: 1 },
      ]);

      expect(moved.map(({ id, displayOrder }) => [id, displayOrder])).toEqual([
        [SECOND_ID, 0],
        [IMAGE_ID, 1],
      ]);
      expect(images.findOneAndUpdate.mock.calls).toEqual([
        [{ _id: SECOND_ID }, { $set: { displayOrder: 0 } }, AFTER],
        [{ _id: IMAGE_ID }, { $set: { displayOrder: 1 } }, AFTER],
      ]);
      expect(moves.map(({ chain }) => chain[0])).toEqual([
        ['session', FAKE_SESSION],
        ['session', FAKE_SESSION],
      ]);
    });

    it('moves nothing when given nothing', async () => {
      expect(await repository.reorderImages([])).toEqual([]);
    });

    it('stops at the first image that is not stored', async () => {
      images.findOneAndUpdate.mockReturnValueOnce(fakeQuery(null, NO_DOCUMENT));

      await expect(
        repository.reorderImages([
          { id: IMAGE_ID, displayOrder: 0 },
          { id: SECOND_ID, displayOrder: 1 },
        ])
      ).rejects.toMatchObject({ code: 'NOT_FOUND' });
      expect(images.findOneAndUpdate).toHaveBeenCalledTimes(1);
    });
  });
});
