/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { Types } from 'mongoose';

import {
  claimConfirmationEmail,
  createPurchase,
  heldPurchaseOf,
  markRefunded,
  purchaseIdOfPayment,
  releaseTitleOf,
  replacePayment,
} from './purchases.js';
import { dataModel } from '../lib/database.js';

// What these store in MongoDB is pinned by the app's
// `src/lib/stripe-webhook.contract.spec.ts`; here are the paths a database
// that works cannot be made to take.

vi.mock('../lib/database.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  dataModel: vi.fn(),
}));
vi.mock('../lib/secrets.js', () => ({ getSecrets: vi.fn() }));

const PAYMENT = {
  userId: 'f6e5d4c3b2a1f6e5d4c3b2a1',
  releaseId: 'a1b2c3d4e5f6a1b2c3d4e5f6',
  amountTotal: 500,
  currency: 'usd',
  paymentIntentId: 'pi_1',
  sessionId: 'cs_1',
};
const STORED_ID = '64b7f0c2a1b2c3d4e5f60718';
const duplicate = Object.assign(new Error('E11000'), { code: 11000 });

const findOne = vi.fn();
const create = vi.fn();
const updateOne = vi.fn();

/** Answer the next search with this document. */
const finding = (document: object | null): void => {
  findOne.mockReturnValueOnce({ lean: async () => document });
};

beforeEach(() => {
  // Safe: only these methods are called.
  vi.mocked(dataModel).mockResolvedValue({ findOne, create, updateOne } as unknown as Awaited<
    ReturnType<typeof dataModel>
  >);
  updateOne.mockResolvedValue({ modifiedCount: 1 });
});

describe('createPurchase', () => {
  it('stores what Stripe confirmed, not yet emailed or refunded', async () => {
    create.mockResolvedValueOnce({ _id: 'new' });

    expect(await createPurchase(PAYMENT)).toBe('new');
    expect(create).toHaveBeenCalledWith({
      userId: PAYMENT.userId,
      releaseId: PAYMENT.releaseId,
      amountPaid: 500,
      currency: 'usd',
      stripePaymentIntentId: 'pi_1',
      stripeSessionId: 'cs_1',
      confirmationEmailSentAt: null,
      refundedAt: null,
    });
  });

  it('answers the purchase another delivery stored in between, by its payment', async () => {
    create.mockRejectedValueOnce(duplicate);
    finding({ _id: 'raced' });

    expect(await createPurchase(PAYMENT)).toBe('raced');
    expect(updateOne).toHaveBeenCalledWith({ _id: 'raced' }, { $set: { stripeSessionId: 'cs_1' } });
  });

  it('answers the purchase another checkout stored in between, by its buyer', async () => {
    create.mockRejectedValueOnce(duplicate);
    finding(null);
    finding({ _id: 'held', stripePaymentIntentId: 'pi_0' });

    expect(await createPurchase(PAYMENT)).toBe('held');
    expect(updateOne).toHaveBeenCalledWith({ _id: 'held' }, { $set: { stripeSessionId: 'cs_1' } });
  });

  it.each([
    ['none is there', null],
    ['the one there was refunded', { _id: 'held', refundedAt: new Date() }],
  ])('fails when a duplicate is refused and %s', async (_why, held) => {
    create.mockRejectedValueOnce(duplicate);
    finding(null);
    finding(held);

    await expect(createPurchase(PAYMENT)).rejects.toBe(duplicate);
    expect(updateOne).not.toHaveBeenCalled();
  });

  it('fails on any other error of the write, without looking again', async () => {
    create.mockRejectedValueOnce(new Error('connection lost'));

    await expect(createPurchase(PAYMENT)).rejects.toThrow('connection lost');
    expect(findOne).not.toHaveBeenCalled();
  });
});

describe('heldPurchaseOf', () => {
  it.each([
    ['null', { refundedAt: null }, false],
    ['no field', {}, false],
    ['a date', { refundedAt: new Date() }, true],
  ])('reads %s as the refund date', async (_name, fields, isRefunded) => {
    finding({ _id: 'held', stripePaymentIntentId: 'pi_0', ...fields });

    expect(await heldPurchaseOf(PAYMENT)).toEqual({
      id: 'held',
      paymentIntentId: 'pi_0',
      isRefunded,
    });
  });
});

describe('a purchase’s id, which MongoDB stores as an ObjectId', () => {
  const id = new Types.ObjectId(STORED_ID);

  it('is answered as text for a purchase just stored', async () => {
    create.mockResolvedValueOnce({ _id: id });

    expect(await createPurchase(PAYMENT)).toBe(STORED_ID);
  });

  it('is answered as text for the purchase a buyer holds', async () => {
    finding({ _id: id, stripePaymentIntentId: 'pi_0' });

    expect((await heldPurchaseOf(PAYMENT))?.id).toBe(STORED_ID);
  });

  it('is answered as text for the purchase of a payment', async () => {
    finding({ _id: id });

    expect(await purchaseIdOfPayment('pi_1')).toBe(STORED_ID);
  });
});

describe('replacePayment', () => {
  it.each([
    [1, true],
    [0, false],
  ])('with %i purchase changed, answers %s', async (modifiedCount, replaced) => {
    updateOne.mockResolvedValueOnce({ modifiedCount });

    expect(await replacePayment({ id: 'held', paymentIntentId: 'pi_0' }, PAYMENT)).toBe(replaced);
    expect(updateOne).toHaveBeenCalledWith(
      { _id: 'held', stripePaymentIntentId: 'pi_0' },
      {
        $set: {
          amountPaid: 500,
          currency: 'usd',
          stripePaymentIntentId: 'pi_1',
          stripeSessionId: 'cs_1',
          confirmationEmailSentAt: null,
          refundedAt: null,
          purchasedAt: expect.any(Date),
        },
      }
    );
  });
});

describe('claimConfirmationEmail', () => {
  it.each([
    [1, true],
    [0, false],
  ])('with %i purchase changed, answers %s', async (modifiedCount, claimed) => {
    updateOne.mockResolvedValueOnce({ modifiedCount });

    expect(await claimConfirmationEmail('id')).toBe(claimed);
  });
});

describe('markRefunded', () => {
  it('marks only a purchase that is not refunded yet', async () => {
    expect(await markRefunded('pi_1')).toBe(true);
    expect(updateOne).toHaveBeenCalledWith(
      { stripePaymentIntentId: 'pi_1', refundedAt: null },
      { $set: { refundedAt: expect.any(Date) } }
    );
  });
});

describe('releaseTitleOf', () => {
  it('names a release that is gone', async () => {
    finding(null);

    expect(await releaseTitleOf(PAYMENT.releaseId)).toBe('Unknown Release');
  });
});
