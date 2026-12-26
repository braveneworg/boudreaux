/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { toast } from 'sonner';

import {
  callOrder,
  CDN_URL,
  cover,
  everyStepSucceeds,
  PRESIGNED,
  RELEASE_ID,
  s3,
  S3_KEY,
} from '@/test-utils/cover-upload-boundary';
import { reloadToastCall, staleActionError } from '@/test-utils/stale-action-error';

import { storeEmbeddedCover } from './release-embedded-cover';

vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));

vi.mock(
  '@/lib/actions/presigned-upload-actions',
  async () => (await import('@/test-utils/cover-upload-boundary')).coverUploadModules.presign
);
vi.mock(
  '@/lib/utils/direct-upload',
  async () => (await import('@/test-utils/cover-upload-boundary')).coverUploadModules.directUpload
);
vi.mock(
  '@/lib/actions/generate-image-variants-action',
  async () => (await import('@/test-utils/cover-upload-boundary')).coverUploadModules.variants
);
vi.mock(
  '@/lib/actions/finalize-cover-art-upload-action',
  async () => (await import('@/test-utils/cover-upload-boundary')).coverUploadModules.finalize
);
vi.mock(
  '@/lib/actions/update-release-cover-art-action',
  async () => (await import('@/test-utils/cover-upload-boundary')).coverUploadModules.store
);

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  everyStepSucceeds();
});

afterEach(() => {
  vi.resetAllMocks();
});

describe('storeEmbeddedCover', () => {
  it("presigns the release's stable cover key for the picture", async () => {
    await storeEmbeddedCover(RELEASE_ID, cover());

    expect(s3.presign.mock.calls).toEqual([
      [
        'releases',
        RELEASE_ID,
        [{ fileName: 'cover.jpg', contentType: 'image/jpeg', fileSize: 3, existingS3Key: S3_KEY }],
      ],
    ]);
  });

  it('uploads, generates variants, finalizes and then stores the URL, in that order', async () => {
    await storeEmbeddedCover(RELEASE_ID, cover());

    expect(callOrder()).toEqual(['presign', 'put', 'variants', 'finalize', 'store']);
  });

  it("stores the uploaded picture's URL on the release and returns it", async () => {
    const result = await storeEmbeddedCover(RELEASE_ID, cover());

    expect(s3.store.mock.calls).toEqual([[RELEASE_ID, CDN_URL]]);
    expect(result).toEqual({ success: true, cdnUrl: CDN_URL });
  });

  it.each(['image/bmp', 'image/tiff', 'image/svg+xml', 'text/html', ''])(
    'refuses a %s picture without uploading anything',
    async (type) => {
      const result = await storeEmbeddedCover(RELEASE_ID, cover(type, 'cover'));

      expect(result).toEqual({
        success: false,
        error: 'it is not a JPEG, PNG, WebP or GIF image',
      });
      expect(callOrder()).toEqual([]);
    }
  );

  it('stores nothing when the presign is refused', async () => {
    s3.presign.mockResolvedValue({ success: false, error: 'Unauthorized' });

    const result = await storeEmbeddedCover(RELEASE_ID, cover());

    expect(result).toEqual({ success: false, error: 'Unauthorized' });
    expect(callOrder()).toEqual(['presign']);
  });

  it('stores nothing when the PUT fails', async () => {
    s3.put.mockResolvedValue({ success: false, s3Key: S3_KEY, cdnUrl: CDN_URL });

    const result = await storeEmbeddedCover(RELEASE_ID, cover());

    expect(result).toEqual({ success: false, error: 'Upload failed' });
    expect(s3.store).not.toHaveBeenCalled();
  });

  it('stores nothing when the upload names no URL', async () => {
    s3.put.mockResolvedValue({ success: true, s3Key: S3_KEY, cdnUrl: '' });

    const result = await storeEmbeddedCover(RELEASE_ID, cover());

    expect(result).toEqual({ success: false, error: 'the upload returned no address' });
    expect(s3.store).not.toHaveBeenCalled();
  });

  it('still stores the URL when variant generation fails', async () => {
    s3.variants.mockResolvedValue({
      success: false,
      variantsGenerated: 0,
      error: 'sharp failed',
    });

    const result = await storeEmbeddedCover(RELEASE_ID, cover());

    expect(result).toEqual({ success: true, cdnUrl: CDN_URL });
  });

  it('still stores the URL when the finalize step throws', async () => {
    s3.finalize.mockRejectedValue(new Error('CloudFront down'));

    const result = await storeEmbeddedCover(RELEASE_ID, cover());

    expect(result).toEqual({ success: true, cdnUrl: CDN_URL });
  });

  it("returns the release's refusal when it does not take the URL", async () => {
    s3.store.mockResolvedValue({ success: false, error: 'Release not found' });

    const result = await storeEmbeddedCover(RELEASE_ID, cover());

    expect(result).toEqual({ success: false, error: 'Release not found' });
  });

  it('hands the signal to the PUT', async () => {
    const { signal } = new AbortController();

    await storeEmbeddedCover(RELEASE_ID, cover(), signal);

    expect(s3.put.mock.calls).toEqual([[expect.any(File), PRESIGNED, signal]]);
  });

  it.each(Object.entries(s3).filter(([step]) => step !== 'store'))(
    'stores nothing when it is aborted during the %s step',
    async (step, mock) => {
      const controller = new AbortController();
      const answer = await mock.getMockImplementation()?.();
      mock.mockImplementation(async () => {
        controller.abort();
        return answer;
      });

      const result = await storeEmbeddedCover(RELEASE_ID, cover(), controller.signal);

      expect(result.success).toBe(false);
      expect(s3.store).not.toHaveBeenCalled();
      expect(callOrder().at(-1)).toBe(step);
    }
  );

  it('raises the reload toast when the page is older than the deploy', async () => {
    s3.presign.mockRejectedValue(staleActionError());

    const result = await storeEmbeddedCover(RELEASE_ID, cover());

    expect(result).toEqual({ success: false, error: 'the page is out of date' });
    expect(vi.mocked(toast.error).mock.calls).toEqual([reloadToastCall()]);
  });

  it('returns a failure instead of throwing when a step throws', async () => {
    s3.store.mockRejectedValue(new Error('network down'));

    await expect(storeEmbeddedCover(RELEASE_ID, cover())).resolves.toEqual({
      success: false,
      error: 'network down',
    });
  });
});
