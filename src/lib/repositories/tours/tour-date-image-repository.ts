/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import 'server-only';

import { dataModel } from '@/lib/mongoose';
import type { TourDateImageScalars } from '@/lib/types/tours';

import { runQuery } from '../_internal/map-mongo-error';
import { toRow, type Row } from '../_internal/stored-rows';
import { runTransaction } from '../_internal/transaction';

import type { AssertExact } from '../_internal/drift';
import type { ClientSession } from 'mongoose';

export interface CreateTourDateImageInput {
  tourDateId: string;
  s3Key: string;
  s3Url: string;
  s3Bucket: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  altText?: string;
  uploadedBy?: string;
}

export interface TourDateImageOrderUpdate {
  id: string;
  displayOrder: number;
}

// Compile-time drift guard: fail `pnpm run typecheck` if the hand-written
// `TourDateImageScalars` diverges from the stored row.
type _TourDateImageDrift = AssertExact<TourDateImageScalars, Row<'tourDateImage'>>;
const _tourDateImageDrift: _TourDateImageDrift = true;

/** Move one image, answering it; NOT_FOUND when no image has the id. */
const setDisplayOrder = async (
  { id, displayOrder }: TourDateImageOrderUpdate,
  session: ClientSession | null = null
): Promise<TourDateImageScalars> =>
  toRow(
    'tourDateImage',
    await dataModel('tourDateImage')
      .findOneAndUpdate({ _id: id }, { $set: { displayOrder } }, { returnDocument: 'after' })
      .session(session)
      .orFail()
      .lean()
  );

/**
 * Data access for a tour date's images. An image is no delete rule's parent, so
 * it is deleted directly. Failures surface as a `DataError`.
 */
export class TourDateImageRepository {
  /** The images of a tour date, in display order. */
  static async findByTourDateId(tourDateId: string): Promise<TourDateImageScalars[]> {
    return runQuery(async () =>
      (
        await dataModel('tourDateImage')
          .find({ tourDateId })
          .sort({ displayOrder: 1, _id: 1 })
          .lean()
      ).map((image) => toRow('tourDateImage', image))
    );
  }

  /** Find a single image by id, or null. */
  static async findById(id: string): Promise<TourDateImageScalars | null> {
    return runQuery(async () => {
      const stored = await dataModel('tourDateImage').findById(id).lean();
      return stored && toRow('tourDateImage', stored);
    });
  }

  /**
   * Record a new image as the tour date's last, unless it already holds
   * `maxImages`: null then, and nothing of it is kept but the tour date's new
   * `updatedAt`. The count and the insert run in one transaction that first
   * writes the tour date's own document, so two confirms for one tour date cannot
   * both count under the cap: the second to write the document loses a write
   * conflict, and `runTransaction` runs it again to count the first one's
   * image. A tour date that does not exist fails `NOT_FOUND` instead of gaining
   * an orphaned image.
   */
  static async createWithinCap(
    data: CreateTourDateImageInput,
    maxImages: number
  ): Promise<TourDateImageScalars | null> {
    const { tourDateId } = data;
    return runTransaction(async (session) => {
      await dataModel('tourDate')
        .updateOne({ _id: tourDateId }, { $set: { updatedAt: new Date() } })
        .session(session)
        .orFail();
      const displayOrder = await dataModel('tourDateImage')
        .countDocuments({ tourDateId })
        .session(session);
      if (displayOrder >= maxImages) return null;
      const [created] = await dataModel('tourDateImage').create([{ ...data, displayOrder }], {
        session,
      });
      return toRow('tourDateImage', created.toObject());
    });
  }

  /** Delete an image, answering it; NOT_FOUND when no image has the id. */
  static async delete(id: string): Promise<TourDateImageScalars> {
    return runQuery(async () =>
      toRow(
        'tourDateImage',
        await dataModel('tourDateImage').findOneAndDelete({ _id: id }).orFail().lean()
      )
    );
  }

  /** Delete every image of a tour date, answering how many went. */
  static async deleteByTourDateId(tourDateId: string): Promise<number> {
    const { deletedCount } = await runQuery(() =>
      dataModel('tourDateImage').deleteMany({ tourDateId }).exec()
    );
    return deletedCount;
  }

  /** Move a single image. */
  static async updateDisplayOrder(id: string, displayOrder: number): Promise<TourDateImageScalars> {
    return runQuery(() => setDisplayOrder({ id, displayOrder }));
  }

  /** Move several images in one transaction, answering them in the order given. */
  static async reorderImages(
    imageOrders: TourDateImageOrderUpdate[]
  ): Promise<TourDateImageScalars[]> {
    return runTransaction(async (session) => {
      const moved: TourDateImageScalars[] = [];
      for (const order of imageOrders) {
        moved.push(await setDisplayOrder(order, session));
      }
      return moved;
    });
  }

  /** Count the images of a tour date. */
  static async count(tourDateId: string): Promise<number> {
    return runQuery(async () => dataModel('tourDateImage').countDocuments({ tourDateId }));
  }
}
