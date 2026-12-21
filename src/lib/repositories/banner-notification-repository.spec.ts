/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { NO_DOCUMENT, fakeModel, fakeQuery, useFakeModels } from '@/test-utils/fake-data-model';

import { containsText, isPresent } from './_internal/filter-kit';
import { BannerNotificationRepository } from './banner-notification-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const AT = new Date('2026-04-01T00:00:00.000Z');
const UNTIL = new Date('2026-04-30T23:59:59.000Z');
const STORED = {
  _id: 'a'.repeat(24),
  slotNumber: 1,
  content: 'Test banner content',
  textColor: '#ffffff',
  backgroundColor: '#000000',
  displayFrom: AT,
  displayUntil: UNTIL,
  repostedFromId: null,
  addedById: 'b'.repeat(24),
  createdAt: AT,
  updatedAt: AT,
};
const rowOf = ({ _id, ...fields }: typeof STORED): object => ({ id: _id, ...fields });
const SEARCHED = {
  _id: 1,
  content: 1,
  textColor: 1,
  backgroundColor: 1,
  slotNumber: 1,
  createdAt: 1,
};
const FOUND = {
  id: STORED._id,
  content: STORED.content,
  textColor: STORED.textColor,
  backgroundColor: STORED.backgroundColor,
  slotNumber: 1,
  createdAt: AT,
};

const banners = fakeModel();

describe('BannerNotificationRepository', () => {
  beforeEach(() => {
    useFakeModels({ bannerNotification: banners });
  });

  describe('findAllOrderedBySlot', () => {
    it('returns notifications ordered by slotNumber ascending', async () => {
      const reading = fakeQuery([STORED]);
      banners.find.mockReturnValueOnce(reading);

      expect(await BannerNotificationRepository.findAllOrderedBySlot()).toEqual([rowOf(STORED)]);
      expect(banners.find.mock.calls).toEqual([[]]);
      expect(reading.chain).toEqual([['sort', { slotNumber: 1 }], ['lean']]);
    });
  });

  describe('countActive', () => {
    it('counts the slots that have content', async () => {
      banners.countDocuments.mockReturnValueOnce(fakeQuery(3));

      expect(await BannerNotificationRepository.countActive()).toBe(3);
      expect(banners.countDocuments.mock.calls).toEqual([[isPresent('content')]]);
    });
  });

  describe('searchByContent', () => {
    it.each([
      [
        'a case-insensitive contains match when a query is given',
        'test',
        { content: containsText('test') },
      ],
      ['non-null content rows when the query is empty', '', isPresent('content')],
    ])('reads %s, newest first', async (_, query, filter) => {
      const reading = fakeQuery([STORED]);
      banners.find.mockReturnValueOnce(reading);

      expect(await BannerNotificationRepository.searchByContent(query, 20)).toEqual([FOUND]);
      expect(banners.find.mock.calls).toEqual([[filter, SEARCHED]]);
      expect(reading.chain).toEqual([['sort', { createdAt: -1 }], ['limit', 20], ['lean']]);
    });

    it('forwards the take parameter', async () => {
      const reading = fakeQuery([]);
      banners.find.mockReturnValueOnce(reading);

      expect(await BannerNotificationRepository.searchByContent('test', 5)).toEqual([]);
      expect(reading.chain).toContainEqual(['limit', 5]);
    });

    it('answers none to a take of 0, which MongoDB would read as no limit', async () => {
      expect(await BannerNotificationRepository.searchByContent('test', 0)).toEqual([]);
      expect(banners.find).not.toHaveBeenCalled();
    });
  });

  describe('upsertBySlot', () => {
    const data = {
      content: 'Updated content',
      textColor: '#ff0000',
      backgroundColor: '#00ff00',
      displayFrom: AT,
      displayUntil: UNTIL,
      repostedFromId: null,
      addedById: 'c'.repeat(24),
    };

    it('upserts the notification keyed by slotNumber', async () => {
      const upserted = { ...STORED, ...data };
      const writing = fakeQuery(upserted);
      banners.findOneAndUpdate.mockReturnValueOnce(writing);

      expect(await BannerNotificationRepository.upsertBySlot(1, data)).toEqual(rowOf(upserted));
      expect(banners.findOneAndUpdate.mock.calls).toEqual([
        [{ slotNumber: 1 }, { $set: data }, { upsert: true, returnDocument: 'after' }],
      ]);
      expect(writing.chain).toEqual([['orFail'], ['lean']]);
    });

    it('does not write a field it is not given', async () => {
      banners.findOneAndUpdate.mockReturnValueOnce(fakeQuery(STORED));

      await BannerNotificationRepository.upsertBySlot(1, {
        content: null,
        displayFrom: undefined,
        addedById: data.addedById,
      });

      expect(banners.findOneAndUpdate.mock.calls[0]?.[1]).toEqual({
        $set: { content: null, addedById: data.addedById },
      });
    });
  });

  describe('deleteBySlot', () => {
    it('deletes the notification by slotNumber', async () => {
      const deleting = fakeQuery(STORED);
      banners.findOneAndDelete.mockReturnValueOnce(deleting);

      expect(await BannerNotificationRepository.deleteBySlot(1)).toEqual(rowOf(STORED));
      expect(banners.findOneAndDelete.mock.calls).toEqual([[{ slotNumber: 1 }]]);
      expect(deleting.chain).toEqual([['orFail'], ['lean']]);
    });

    it('rejects as not found when the slot is empty', async () => {
      banners.findOneAndDelete.mockReturnValueOnce(fakeQuery(null, NO_DOCUMENT));

      await expect(BannerNotificationRepository.deleteBySlot(1)).rejects.toMatchObject({
        name: 'DataError',
        code: 'NOT_FOUND',
      });
    });
  });
});
