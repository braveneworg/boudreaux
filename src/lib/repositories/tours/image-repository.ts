/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import 'server-only';

import { dataModel } from '@/lib/mongoose';
import type { TourImageScalars } from '@/lib/types/tours';

import { claimRow } from '../_internal/claim-row';
import { repository } from '../_internal/repository';
import { toRow, type Row } from '../_internal/stored-rows';
import { runTransaction } from '../_internal/transaction';

import type { AssertExact } from '../_internal/drift';
import type { ClientSession } from 'mongoose';

export interface CreateImageInput {
  tourId: string;
  s3Key: string;
  s3Url: string;
  s3Bucket: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  altText?: string;
  uploadedBy?: string;
}

export interface ImageOrderUpdate {
  id: string;
  displayOrder: number;
}

// Compile-time drift guard: fail `pnpm run typecheck` if the hand-written
// `TourImageScalars` diverges from the stored row.
type _TourImageDrift = AssertExact<TourImageScalars, Row<'tourImage'>>;
const _tourImageDrift: _TourImageDrift = true;

/** Move one image, answering it; NOT_FOUND when no image has the id. */
const setDisplayOrder = async (
  { id, displayOrder }: ImageOrderUpdate,
  session: ClientSession | null = null
): Promise<TourImageScalars> =>
  toRow(
    'tourImage',
    await dataModel('tourImage')
      .findOneAndUpdate({ _id: id }, { $set: { displayOrder } }, { returnDocument: 'after' })
      .session(session)
      .orFail()
      .lean()
  );

/**
 * Data access for a tour's images. An image is no delete rule's parent, so
 * it is deleted directly. Declared through `repository()` (ADR-0037), so
 * every method's failure leaves as a `DataError`.
 */
export const ImageRepository = repository({
  /** The images of a tour, in display order. */
  findByTourId: async (tourId: string): Promise<TourImageScalars[]> =>
    (await dataModel('tourImage').find({ tourId }).sort({ displayOrder: 1, _id: 1 }).lean()).map(
      (image) => toRow('tourImage', image)
    ),

  /** Find a single image by id, or null. */
  findById: async (id: string): Promise<TourImageScalars | null> => {
    const stored = await dataModel('tourImage').findById(id).lean();
    return stored && toRow('tourImage', stored);
  },

  /**
   * Record a new image as the tour's last, unless it already holds
   * `maxImages`: null then, and nothing of it is kept but the tour's new
   * `updatedAt`. The count and the insert run in one transaction that first
   * writes the tour's own document, so two confirms for one tour cannot
   * both count under the cap: the second to write the document loses a write
   * conflict, and `runTransaction` runs it again to count the first one's
   * image. A tour that does not exist fails `NOT_FOUND` instead of gaining
   * an orphaned image.
   */
  createWithinCap: async (
    data: CreateImageInput,
    maxImages: number
  ): Promise<TourImageScalars | null> => {
    const { tourId } = data;
    return runTransaction(async (session) => {
      await claimRow('tour', { _id: tourId }, new Date(), session).orFail();
      const displayOrder = await dataModel('tourImage').countDocuments({ tourId }).session(session);
      if (displayOrder >= maxImages) return null;
      const [created] = await dataModel('tourImage').create([{ ...data, displayOrder }], {
        session,
      });
      return toRow('tourImage', created.toObject());
    });
  },

  /** Delete an image, answering it; NOT_FOUND when no image has the id. */
  delete: async (id: string): Promise<TourImageScalars> =>
    toRow('tourImage', await dataModel('tourImage').findOneAndDelete({ _id: id }).orFail().lean()),

  /** Delete every image of a tour, answering how many went. */
  deleteByTourId: async (tourId: string): Promise<number> => {
    const { deletedCount } = await dataModel('tourImage').deleteMany({ tourId }).exec();
    return deletedCount;
  },

  /** Move a single image. */
  updateDisplayOrder: async (id: string, displayOrder: number): Promise<TourImageScalars> =>
    setDisplayOrder({ id, displayOrder }),

  /** Move several images in one transaction, answering them in the order given. */
  reorderImages: async (imageOrders: ImageOrderUpdate[]): Promise<TourImageScalars[]> =>
    runTransaction(async (session) => {
      const moved: TourImageScalars[] = [];
      for (const order of imageOrders) {
        moved.push(await setDisplayOrder(order, session));
      }
      return moved;
    }),

  /** Count the images of a tour. */
  count: async (tourId: string): Promise<number> =>
    dataModel('tourImage').countDocuments({ tourId }),
});
