/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
/**
 * The S3 boundary of a cover upload, for specs: the four Server Actions and
 * the browser's PUT. Mock each module with its entry of `coverUploadModules`:
 *
 *   vi.mock('@/lib/utils/direct-upload', async () =>
 *     (await import('@/test-utils/cover-upload-boundary')).coverUploadModules.directUpload
 *   );
 */
export const s3 = {
  presign: vi.fn(),
  put: vi.fn(),
  variants: vi.fn(),
  finalize: vi.fn(),
  store: vi.fn(),
};

export const coverUploadModules = {
  presign: { getPresignedUploadUrlsAction: s3.presign },
  directUpload: { uploadFileToS3: s3.put, uploadFilesToS3: vi.fn() },
  variants: { generateImageVariantsAction: s3.variants },
  finalize: { finalizeCoverArtUploadAction: s3.finalize },
  store: { updateReleaseCoverArtAction: s3.store },
};

export const RELEASE_ID = '507f1f77bcf86cd799439011';
export const S3_KEY = `media/releases/${RELEASE_ID}/cover.jpg`;
export const CDN_URL = `https://cdn.example.com/${S3_KEY}`;
export const PRESIGNED = {
  uploadUrl: 'https://s3.example.com/put',
  s3Key: S3_KEY,
  cdnUrl: CDN_URL,
};
export const PUT_DONE = { success: true, s3Key: S3_KEY, cdnUrl: CDN_URL };

export const cover = (type = 'image/jpeg', name = 'cover.jpg'): File =>
  new File(['art'], name, { type });

/** Every step succeeds. Undo it with `vi.resetAllMocks()` after each case. */
export const everyStepSucceeds = (): void => {
  s3.presign.mockResolvedValue({ success: true, data: [PRESIGNED] });
  s3.put.mockResolvedValue(PUT_DONE);
  s3.variants.mockResolvedValue({ success: true, variantsGenerated: 3 });
  s3.finalize.mockResolvedValue({ success: true, deletedKeys: [] });
  s3.store.mockResolvedValue({ success: true });
};

/** The order the boundary was called in, by step. */
export const callOrder = (): string[] =>
  Object.entries(s3)
    .flatMap(([name, mock]) => mock.mock.invocationCallOrder.map((order) => ({ name, order })))
    .toSorted((a, b) => a.order - b.order)
    .map(({ name }) => name);
