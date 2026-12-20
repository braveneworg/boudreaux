/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import 'server-only';

import { dataModel } from '@/lib/mongoose';
import type {
  CreateImageData,
  ImageListingRecord,
  ImageOwnerWhere,
  ImageRecord,
  ImageSourceRecord,
  UpdateImageMetadataData,
} from '@/lib/types/domain/image';

import { runQuery } from './_internal/map-mongo-error';
import { projectionOf, toPartialRow, toRow, type Row } from './_internal/stored-rows';
import { runTransaction } from './_internal/transaction';

import type { AssertExact } from './_internal/drift';

export type { ImageOwnerWhere } from '@/lib/types/domain/image';

// Drift guard: fail typecheck if ImageRecord diverges from the stored row.
type _ImageDrift = AssertExact<ImageRecord, Row<'image'>>;
const _imageDrift: _ImageDrift = true;

const SOURCE_FIELDS = ['id', 'src', 'releaseId'] as const;
const LISTING_FIELDS = ['id', 'src', 'caption', 'altText', 'sortOrder'] as const;

/**
 * Data-access layer for the general Image model. The only layer that touches
 * the database for images: it owns the query shapes, translates domain input,
 * and returns hand-written domain types; failures surface as vendor-neutral
 * `DataError`s. Sort-order computation stays in the calling service.
 */
export class ImageRepository {
  /** Find the (id-only) images for a single owner. Used to seed sortOrder. */
  static async findManyByOwner(owner: ImageOwnerWhere): Promise<Array<{ id: string }>> {
    return runQuery(async () => {
      const found = await dataModel('image')
        .find(owner, projectionOf(['id']))
        .lean();
      return found.map((image) => toPartialRow('image', image, ['id']));
    });
  }

  /** Create a single image row from the supplied create data. */
  static async create(data: CreateImageData): Promise<ImageRecord> {
    return runQuery(async () => toRow('image', (await dataModel('image').create(data)).toObject()));
  }

  /** The id, source URL, and owning release of one image — what a delete needs. */
  static async findSourceById(id: string): Promise<ImageSourceRecord | null> {
    return runQuery(async () => {
      const found = await dataModel('image').findById(id, projectionOf(SOURCE_FIELDS)).lean();
      return found ? toPartialRow('image', found, SOURCE_FIELDS) : null;
    });
  }

  /** Delete one image row by id; NOT_FOUND when none has it. Images are no rule's parent. */
  static async delete(id: string): Promise<void> {
    await runQuery(() => dataModel('image').deleteOne({ _id: id }).orFail());
  }

  /** A release's images in display order, projected for listing. */
  static async findListingByRelease(releaseId: string): Promise<ImageListingRecord[]> {
    return runQuery(async () => {
      const found = await dataModel('image')
        .find({ releaseId }, projectionOf(LISTING_FIELDS))
        .sort({ sortOrder: 1 })
        .lean();
      return found.map((image) => toPartialRow('image', image, LISTING_FIELDS));
    });
  }

  /** Update an image's caption and alt text; NOT_FOUND when no image has the id. */
  static async updateMetadata(id: string, data: UpdateImageMetadataData): Promise<void> {
    await runQuery(() =>
      dataModel('image')
        .updateOne({ _id: id }, { $set: { ...data } })
        .orFail()
    );
  }

  /**
   * Set each image's `sortOrder` to its index in `imageIds`, in one transaction
   * so a failure — an id that names no image among them — leaves the previous
   * order intact.
   */
  static async reorder(imageIds: string[]): Promise<void> {
    await runTransaction(async (session) => {
      for (const [index, id] of imageIds.entries()) {
        await dataModel('image')
          .updateOne({ _id: id }, { $set: { sortOrder: index } })
          .session(session)
          .orFail();
      }
    });
  }
}
