/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { ObjectId } from 'mongodb';

import { deleteRows, findRows } from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { ImageRepository } from './image-repository';
import { TourDateImageRepository } from './tour-date-image-repository';

// Contract: a tour's images and a tour date's on a real MongoDB, which
// follow the same rules. Each test stores rows of its own, under an owner of
// its own. What a failed write leaves behind is `tour-rollback`'s and
// `reorder-rollback`'s. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const missing = new ObjectId().toHexString();

const FILE = {
  s3Key: `${prefix}key`,
  s3Url: `${prefix}url`,
  s3Bucket: 'bucket',
  fileName: 'a.jpg',
  fileSize: 10,
  mimeType: 'image/jpeg',
};
const ROW = {
  ...FILE,
  id: expect.any(String),
  altText: null,
  uploadedBy: null,
  createdAt: expect.any(Date),
};

const OWNERS = [
  {
    owner: 'tour',
    ownerField: 'tourId',
    newOwner: (updatedAt?: Date) => seed('tour', { updatedAt }),
    seedAt: (tourId: string, displayOrder: number) => seed('tourImage', { tourId, displayOrder }),
    stampOf: async (id: string) => (await findRows('tour', { id }, ['updatedAt']))[0]?.updatedAt,
    create: (tourId: string, cap: number) =>
      ImageRepository.createWithinCap({ tourId, ...FILE }, cap),
    list: ImageRepository.findByTourId,
    count: ImageRepository.count,
    deleteAll: ImageRepository.deleteByTourId,
    repository: ImageRepository,
  },
  {
    owner: 'tour date',
    ownerField: 'tourDateId',
    newOwner: (updatedAt?: Date) => seed('tourDate', { updatedAt }),
    seedAt: (tourDateId: string, displayOrder: number) =>
      seed('tourDateImage', { tourDateId, displayOrder }),
    stampOf: async (id: string) =>
      (await findRows('tourDate', { id }, ['updatedAt']))[0]?.updatedAt,
    create: (tourDateId: string, cap: number) =>
      TourDateImageRepository.createWithinCap({ tourDateId, ...FILE }, cap),
    list: TourDateImageRepository.findByTourDateId,
    count: TourDateImageRepository.count,
    deleteAll: TourDateImageRepository.deleteByTourDateId,
    repository: TourDateImageRepository,
  },
];

afterAll(async () => {
  await deleteRows('tourImage', { s3Key: { startsWith: prefix } });
  await deleteRows('tourDateImage', { s3Key: { startsWith: prefix } });
  await removeSeeded();
});

describe.each(OWNERS)('the images of a $owner (Docker Mongo contract)', (images) => {
  it('lists them in display order, and finds one by id', async () => {
    const ownerId = await images.newOwner();
    const last = await images.seedAt(ownerId, 1);
    const first = await images.seedAt(ownerId, 0);

    const listed = await images.list(ownerId);

    expect(listed.map(({ id }) => id)).toEqual([first, last]);
    expect(await images.repository.findById(first)).toEqual(listed[0]);
    expect(await images.repository.findById(missing)).toBeNull();
  });

  it('records an image as the last, stamping its owner, until the cap is reached', async () => {
    const ownerId = await images.newOwner();
    const before = await images.stampOf(ownerId);

    const created = [await images.create(ownerId, 2), await images.create(ownerId, 2)];
    const refused = await images.create(ownerId, 2);

    expect(created).toEqual([
      { ...ROW, [images.ownerField]: ownerId, displayOrder: 0 },
      { ...ROW, [images.ownerField]: ownerId, displayOrder: 1 },
    ]);
    expect([refused, await images.count(ownerId)]).toEqual([null, 2]);
    expect(Number(await images.stampOf(ownerId))).toBeGreaterThan(Number(before));
  });

  it('records no more than the cap when confirms race', async () => {
    const ownerId = await images.newOwner();

    const raced = await Promise.all([1, 2, 3].map(() => images.create(ownerId, 2)));

    expect(raced.filter((image) => image === null)).toHaveLength(1);
    expect((await images.list(ownerId)).map(({ displayOrder }) => displayOrder)).toEqual([0, 1]);
  });

  // The guard write sets the owner's `updatedAt` to now. Within the millisecond
  // the owner was last stamped, that changes nothing, MongoDB skips the write,
  // and the racing confirms no longer conflict (CI run 50930469582).
  it('records no more than the cap when confirms race in the millisecond the owner was stamped', async () => {
    const refusals: number[] = [];
    for (let round = 0; round < 3; round++) {
      const stamp = new Date();
      const ownerId = await images.newOwner(stamp);
      vi.useFakeTimers({ now: stamp, toFake: ['Date'] });
      const raced = await Promise.all([1, 2, 3].map(() => images.create(ownerId, 2))).finally(() =>
        vi.useRealTimers()
      );
      refusals.push(raced.filter((image) => image === null).length, await images.count(ownerId));
    }

    expect(refusals).toEqual([1, 2, 1, 2, 1, 2]);
  });

  it('refuses an image for an owner that is not stored', async () => {
    await expect(images.create(missing, 9)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(await images.count(missing)).toBe(0);
  });

  it('moves one image, and answers a reorder in the order asked', async () => {
    const ownerId = await images.newOwner();
    const a = await images.seedAt(ownerId, 0);
    const b = await images.seedAt(ownerId, 1);

    const moved = await images.repository.updateDisplayOrder(a, 7);
    const reordered = await images.repository.reorderImages([
      { id: b, displayOrder: 0 },
      { id: a, displayOrder: 1 },
    ]);

    expect([moved.id, moved.displayOrder]).toEqual([a, 7]);
    expect(reordered.map(({ id, displayOrder }) => [id, displayOrder])).toEqual([
      [b, 0],
      [a, 1],
    ]);
    expect(await images.list(ownerId)).toEqual(reordered);
  });

  it('deletes one image, answering it, then all of an owner’s', async () => {
    const ownerId = await images.newOwner();
    const ids = [await images.seedAt(ownerId, 0), await images.seedAt(ownerId, 1)];
    await images.seedAt(ownerId, 2);

    expect((await images.repository.delete(ids[0])).id).toBe(ids[0]);
    expect([await images.deleteAll(ownerId), await images.count(ownerId)]).toEqual([2, 0]);
    await expect(images.repository.delete(ids[0])).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(images.repository.updateDisplayOrder(ids[0], 1)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});
