/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import 'server-only';

import { dataModel } from '@/lib/mongoose';

import { isUnset } from './_internal/filter-kit';
import { runQuery } from './_internal/map-mongo-error';
import { collectionOf, type CollectionPurchase } from './_internal/purchase-collection';
import { purchaseFilter } from './_internal/purchase-filter';
import { toRow, type Row } from './_internal/stored-rows';

/** A release bought through Stripe checkout. */
export type ReleasePurchase = Row<'releasePurchase'>;

/** The purchase throttle's row for one buyer and release (ADR-0018). */
export type ReleaseDownload = Row<'releaseDownload'>;

export type { CollectionPurchase };

interface CreatePurchaseData {
  userId: string;
  releaseId: string;
  amountPaid: number;
  currency: string;
  stripePaymentIntentId: string;
  stripeSessionId?: string;
}

/** A stored purchase as its row, or null when there is none. */
const purchaseOrNull = (stored: unknown): ReleasePurchase | null =>
  stored ? toRow('releasePurchase', stored) : null;

/**
 * Data access for release purchases and the purchase throttle, as the
 * Stripe webhook, the purchase status poll and the download gate use them.
 * Failures surface as a `DataError`.
 */
export class PurchaseRepository {
  /**
   * Create a new purchase record after webhook confirms payment. A
   * unique-constraint race surfaces as a vendor-neutral `DataError` (code
   * `DUPLICATE`) for the webhook's idempotency recovery.
   */
  static async create(data: CreatePurchaseData): Promise<ReleasePurchase> {
    return runQuery(async () => {
      const created = await dataModel('releasePurchase').create({
        ...data,
        confirmationEmailSentAt: null,
        refundedAt: null,
      });
      return toRow('releasePurchase', created.toObject());
    });
  }

  /** Find a purchase by its Stripe PaymentIntent ID (idempotency key). */
  static async findByPaymentIntentId(paymentIntentId: string): Promise<ReleasePurchase | null> {
    return runQuery(async () =>
      purchaseOrNull(
        await dataModel('releasePurchase')
          .findOne({ stripePaymentIntentId: paymentIntentId })
          .lean()
      )
    );
  }

  /** Find a purchase by its Stripe Checkout Session ID (polling key). */
  static async findBySessionId(sessionId: string): Promise<ReleasePurchase | null> {
    return runQuery(async () =>
      purchaseOrNull(
        await dataModel('releasePurchase').findOne({ stripeSessionId: sessionId }).lean()
      )
    );
  }

  /** Find an active (non-refunded) purchase by userId + releaseId composite key. */
  static async findByUserAndRelease(
    userId: string,
    releaseId: string
  ): Promise<ReleasePurchase | null> {
    return runQuery(async () =>
      purchaseOrNull(
        await dataModel('releasePurchase')
          .findOne({ userId, releaseId, ...purchaseFilter.active })
          .lean()
      )
    );
  }

  /** Get the download tracking record for a user+release pair. */
  static async getDownloadRecord(
    userId: string,
    releaseId: string
  ): Promise<ReleaseDownload | null> {
    return runQuery(async () => {
      const stored = await dataModel('releaseDownload').findOne({ userId, releaseId }).lean();
      return stored ? toRow('releaseDownload', stored) : null;
    });
  }

  /**
   * Charge the purchase throttle for one download (ADR-0018). `restart` is
   * true when the gate saw that the idle window had elapsed: the count starts
   * over at one instead of growing past the cap. A first download starts
   * the row at one.
   */
  static async recordPurchasedDownload(
    userId: string,
    releaseId: string,
    { restart, now }: { restart: boolean; now: Date }
  ): Promise<void> {
    await runQuery(() =>
      dataModel('releaseDownload')
        .updateOne(
          { userId, releaseId },
          restart
            ? { $set: { downloadCount: 1, lastDownloadedAt: now } }
            : { $inc: { downloadCount: 1 }, $set: { lastDownloadedAt: now } },
          { upsert: true }
        )
        .exec()
    );
  }

  /**
   * Atomically mark the purchase confirmation email as sent: the filter
   * names the unset flag, so two racing callers cannot both set it.
   *
   * @returns `true` if the flag was set (email should be sent now),
   *          `false` if already set (email already dispatched — skip).
   */
  static async markEmailSent(purchaseId: string): Promise<boolean> {
    const { modifiedCount } = await runQuery(() =>
      dataModel('releasePurchase')
        .updateOne(
          { _id: purchaseId, ...isUnset('confirmationEmailSentAt') },
          { $set: { confirmationEmailSentAt: new Date() } }
        )
        .exec()
    );
    return modifiedCount > 0;
  }

  /** Update the Stripe session ID on an existing purchase (e.g. re-purchase of same release). */
  static async updateSessionId(purchaseId: string, sessionId: string): Promise<ReleasePurchase> {
    return runQuery(async () =>
      toRow(
        'releasePurchase',
        await dataModel('releasePurchase')
          .findOneAndUpdate(
            { _id: purchaseId },
            { $set: { stripeSessionId: sessionId } },
            { returnDocument: 'after' }
          )
          .orFail()
          .lean()
      )
    );
  }

  /**
   * Reset the confirmation email flag so the email can be retried.
   * Called when SES dispatch fails after the flag was already set.
   */
  static async resetEmailSent(purchaseId: string): Promise<void> {
    await runQuery(() =>
      dataModel('releasePurchase')
        .updateOne({ _id: purchaseId }, { $set: { confirmationEmailSentAt: null } })
        .exec()
    );
  }

  /**
   * Fetch all purchases for a given user, including release details
   * (title, cover art, images, artists) and download info.
   * Ordered by most recent purchase first.
   */
  static async findAllByUser(userId: string): Promise<CollectionPurchase[]> {
    return runQuery(() => collectionOf(userId));
  }

  /**
   * Delete a purchase record by its ID, returning it. Admin-only operation
   * for testing. A purchase is no delete rule's parent, so nothing else goes.
   */
  static async deleteById(purchaseId: string): Promise<ReleasePurchase> {
    return runQuery(async () =>
      toRow(
        'releasePurchase',
        await dataModel('releasePurchase').findOneAndDelete({ _id: purchaseId }).orFail().lean()
      )
    );
  }

  /**
   * Look up a user by email address to retrieve their ID.
   * Used in the guest-returner flow where only email is available.
   */
  static async findUserByEmail(email: string): Promise<{ id: string } | null> {
    return runQuery(async () => {
      const user = await dataModel('user').findOne({ email }, { _id: 1 }).lean();
      return user ? { id: String(user._id) } : null;
    });
  }

  /**
   * Mark a purchase as refunded by its Stripe PaymentIntent ID. The filter
   * names an active purchase, so duplicate webhook deliveries for the same
   * charge are no-ops.
   */
  static async markRefunded(paymentIntentId: string): Promise<boolean> {
    const { modifiedCount } = await runQuery(() =>
      dataModel('releasePurchase')
        .updateOne(
          { stripePaymentIntentId: paymentIntentId, ...purchaseFilter.active },
          { $set: { refundedAt: new Date() } }
        )
        .exec()
    );
    return modifiedCount > 0;
  }
}
