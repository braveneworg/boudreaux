/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { storeEmbeddedCover } from './release-embedded-cover';

vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));

// The S3 boundary: the cover actions and the browser's PUT.
const s3 = vi.hoisted(() => ({
  presign: vi.fn(),
  put: vi.fn(),
  variants: vi.fn(),
  finalize: vi.fn(),
  store: vi.fn(),
}));
vi.mock('@/lib/actions/presigned-upload-actions', () => ({
  getPresignedUploadUrlsAction: s3.presign,
}));
vi.mock('@/lib/utils/direct-upload', () => ({ uploadFileToS3: s3.put }));
vi.mock('@/lib/actions/generate-image-variants-action', () => ({
  generateImageVariantsAction: s3.variants,
}));
vi.mock('@/lib/actions/finalize-cover-art-upload-action', () => ({
  finalizeCoverArtUploadAction: s3.finalize,
}));
vi.mock('@/lib/actions/update-release-cover-art-action', () => ({
  updateReleaseCoverArtAction: s3.store,
}));

const RELEASE_ID = '507f1f77bcf86cd799439011';
const S3_KEY = `media/releases/${RELEASE_ID}/cover.jpg`;
const CDN_URL = `https://cdn.example.com/${S3_KEY}`;
const PRESIGNED = { uploadUrl: 'https://s3.example.com/put', s3Key: S3_KEY, cdnUrl: CDN_URL };

const cover = (type = 'image/jpeg', name = 'cover.jpg'): File => new File(['art'], name, { type });

/** The order the boundary was called in, by name. */
const callOrder = (): string[] =>
  Object.entries(s3)
    .flatMap(([name, mock]) => mock.mock.invocationCallOrder.map((order) => ({ name, order })))
    .toSorted((a, b) => a.order - b.order)
    .map(({ name }) => name);

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  s3.presign.mockResolvedValue({ success: true, data: [PRESIGNED] });
  s3.put.mockResolvedValue({ success: true, s3Key: S3_KEY, cdnUrl: CDN_URL });
  s3.variants.mockResolvedValue({ success: true, variantsGenerated: 3 });
  s3.finalize.mockResolvedValue({ success: true });
  s3.store.mockResolvedValue({ success: true });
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

  it('returns a failure instead of throwing when a step throws', async () => {
    s3.store.mockRejectedValue(new Error('network down'));

    await expect(storeEmbeddedCover(RELEASE_ID, cover())).resolves.toEqual({
      success: false,
      error: 'network down',
    });
  });
});
