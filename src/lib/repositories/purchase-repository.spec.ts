/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { fakeModel, fakeQuery, useFakeModels } from '@/test-utils/fake-data-model';
import {
  NOW,
  PURCHASE_ID,
  RELEASE_ID,
  USER_ID,
  purchaseRow,
  storedPurchase,
} from '@/test-utils/purchase-rows';

import { PurchaseRepository } from './purchase-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const purchases = fakeModel();
const downloads = fakeModel();
const users = fakeModel();
const AFTER = { returnDocument: 'after' };
const ACTIVE = { refundedAt: null };

describe('PurchaseRepository', () => {
  beforeEach(() =>
    useFakeModels({ releasePurchase: purchases, releaseDownload: downloads, user: users })
  );

  describe('create', () => {
    it('stores the purchase with no email sent and no refund, and returns it', async () => {
      purchases.create.mockResolvedValueOnce({ toObject: () => storedPurchase() });
      const data = {
        userId: USER_ID,
        releaseId: RELEASE_ID,
        amountPaid: 500,
        currency: 'usd',
        stripePaymentIntentId: 'pi_1',
        stripeSessionId: 'cs_1',
      };

      const result = await PurchaseRepository.create(data);

      expect(purchases.create.mock.calls).toEqual([
        [{ ...data, confirmationEmailSentAt: null, refundedAt: null }],
      ]);
      expect(result).toEqual(purchaseRow());
    });

    it('surfaces a duplicate payment intent as a DUPLICATE DataError', async () => {
      purchases.create.mockRejectedValueOnce(Object.assign(new Error('E11000'), { code: 11000 }));

      await expect(
        PurchaseRepository.create({
          userId: USER_ID,
          releaseId: RELEASE_ID,
          amountPaid: 500,
          currency: 'usd',
          stripePaymentIntentId: 'pi_1',
        })
      ).rejects.toMatchObject({ name: 'DataError', code: 'DUPLICATE' });
    });
  });

  describe.each([
    ['findByPaymentIntentId', PurchaseRepository.findByPaymentIntentId, 'stripePaymentIntentId'],
    ['findBySessionId', PurchaseRepository.findBySessionId, 'stripeSessionId'],
  ] as const)('%s', (_, read, key) => {
    it('reads the purchase by its key', async () => {
      const reading = fakeQuery(storedPurchase());
      purchases.findOne.mockReturnValueOnce(reading);

      expect(await read('key')).toEqual(purchaseRow());
      expect([purchases.findOne.mock.calls, reading.chain]).toEqual([
        [[{ [key]: 'key' }]],
        [['lean']],
      ]);
    });

    it('answers null when no purchase has the key', async () => {
      purchases.findOne.mockReturnValueOnce(fakeQuery(null));

      expect(await read('key')).toBeNull();
    });
  });

  describe('findByUserAndRelease', () => {
    it('reads the buyer’s active purchase of the release', async () => {
      purchases.findOne.mockReturnValueOnce(fakeQuery(storedPurchase()));

      expect(await PurchaseRepository.findByUserAndRelease(USER_ID, RELEASE_ID)).toEqual(
        purchaseRow()
      );
      expect(purchases.findOne.mock.calls).toEqual([
        [{ userId: USER_ID, releaseId: RELEASE_ID, ...ACTIVE }],
      ]);
    });

    it('answers null when the buyer has no active purchase', async () => {
      purchases.findOne.mockReturnValueOnce(fakeQuery(null));

      expect(await PurchaseRepository.findByUserAndRelease(USER_ID, RELEASE_ID)).toBeNull();
    });
  });

  describe('getDownloadRecord', () => {
    it('reads the throttle row of the buyer and release', async () => {
      const stored = { _id: PURCHASE_ID, userId: USER_ID, releaseId: RELEASE_ID };
      downloads.findOne.mockReturnValueOnce(
        fakeQuery({ ...stored, downloadCount: 2, lastDownloadedAt: NOW })
      );

      expect(await PurchaseRepository.getDownloadRecord(USER_ID, RELEASE_ID)).toEqual({
        id: PURCHASE_ID,
        userId: USER_ID,
        releaseId: RELEASE_ID,
        downloadCount: 2,
        lastDownloadedAt: NOW,
      });
      expect(downloads.findOne.mock.calls).toEqual([[{ userId: USER_ID, releaseId: RELEASE_ID }]]);
    });

    it('answers null when there is no throttle row', async () => {
      downloads.findOne.mockReturnValueOnce(fakeQuery(null));

      expect(await PurchaseRepository.getDownloadRecord(USER_ID, RELEASE_ID)).toBeNull();
    });
  });

  describe('recordPurchasedDownload', () => {
    beforeEach(() => {
      downloads.updateOne.mockReturnValueOnce(fakeQuery({ matchedCount: 1 }));
    });

    it('counts one more download and stamps it, starting a row at one', async () => {
      await PurchaseRepository.recordPurchasedDownload(USER_ID, RELEASE_ID, {
        restart: false,
        now: NOW,
      });

      expect(downloads.updateOne.mock.calls).toEqual([
        [
          { userId: USER_ID, releaseId: RELEASE_ID },
          { $inc: { downloadCount: 1 }, $set: { lastDownloadedAt: NOW } },
          { upsert: true },
        ],
      ]);
    });

    it('restarts the count at one when the idle window has elapsed', async () => {
      await PurchaseRepository.recordPurchasedDownload(USER_ID, RELEASE_ID, {
        restart: true,
        now: NOW,
      });

      expect(downloads.updateOne.mock.calls[0]?.[1]).toEqual({
        $set: { downloadCount: 1, lastDownloadedAt: NOW },
      });
    });
  });

  describe('markEmailSent', () => {
    it.each([
      [1, true],
      [0, false],
    ])('sets the flag only where none is set: %i set answers %s', async (modified, answer) => {
      purchases.updateOne.mockReturnValueOnce(fakeQuery({ modifiedCount: modified }));

      expect(await PurchaseRepository.markEmailSent(PURCHASE_ID)).toBe(answer);
      expect(purchases.updateOne.mock.calls).toEqual([
        [
          { _id: PURCHASE_ID, confirmationEmailSentAt: null },
          { $set: { confirmationEmailSentAt: expect.any(Date) } },
        ],
      ]);
    });
  });

  describe('resetEmailSent', () => {
    it('clears the flag so the email can be retried', async () => {
      purchases.updateOne.mockReturnValueOnce(fakeQuery({ modifiedCount: 1 }));

      await PurchaseRepository.resetEmailSent(PURCHASE_ID);

      expect(purchases.updateOne.mock.calls).toEqual([
        [{ _id: PURCHASE_ID }, { $set: { confirmationEmailSentAt: null } }],
      ]);
    });
  });

  describe('updateSessionId', () => {
    it('moves the purchase to the new session and returns it', async () => {
      const writing = fakeQuery(storedPurchase({ stripeSessionId: 'cs_2' }));
      purchases.findOneAndUpdate.mockReturnValueOnce(writing);

      expect(await PurchaseRepository.updateSessionId(PURCHASE_ID, 'cs_2')).toEqual(
        purchaseRow({ stripeSessionId: 'cs_2' })
      );
      expect(purchases.findOneAndUpdate.mock.calls).toEqual([
        [{ _id: PURCHASE_ID }, { $set: { stripeSessionId: 'cs_2' } }, AFTER],
      ]);
      expect(writing.chain).toEqual([['orFail'], ['lean']]);
    });
  });

  describe('deleteById', () => {
    it('deletes the purchase and returns it, failing when there is none', async () => {
      const deleting = fakeQuery(storedPurchase());
      purchases.findOneAndDelete.mockReturnValueOnce(deleting);

      expect(await PurchaseRepository.deleteById(PURCHASE_ID)).toEqual(purchaseRow());
      expect(purchases.findOneAndDelete.mock.calls).toEqual([[{ _id: PURCHASE_ID }]]);
      expect(deleting.chain).toEqual([['orFail'], ['lean']]);
    });
  });

  describe('findUserByEmail', () => {
    it('reads only the user’s id', async () => {
      users.findOne.mockReturnValueOnce(fakeQuery({ _id: USER_ID }));

      expect(await PurchaseRepository.findUserByEmail('a@example.com')).toEqual({ id: USER_ID });
      expect(users.findOne.mock.calls).toEqual([[{ email: 'a@example.com' }, { _id: 1 }]]);
    });

    it('answers null when no user has the email', async () => {
      users.findOne.mockReturnValueOnce(fakeQuery(null));

      expect(await PurchaseRepository.findUserByEmail('a@example.com')).toBeNull();
    });
  });

  describe('markRefunded', () => {
    it.each([
      [1, true],
      [0, false],
    ])('refunds only an active purchase: %i refunded answers %s', async (modified, answer) => {
      purchases.updateOne.mockReturnValueOnce(fakeQuery({ modifiedCount: modified }));

      expect(await PurchaseRepository.markRefunded('pi_1')).toBe(answer);
      expect(purchases.updateOne.mock.calls).toEqual([
        [{ stripePaymentIntentId: 'pi_1', ...ACTIVE }, { $set: { refundedAt: expect.any(Date) } }],
      ]);
    });
  });
});
