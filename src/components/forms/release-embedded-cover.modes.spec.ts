/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ReleaseFormData } from '@/lib/validation/create-release-schema';

import { coverCreatedRelease, fillEmptyCover } from './release-embedded-cover';

import type { UseFormReturn } from 'react-hook-form';

const toastSuccess = vi.hoisted(() => vi.fn());
const toastWarning = vi.hoisted(() => vi.fn());
vi.mock('sonner', () => ({
  toast: { success: toastSuccess, warning: toastWarning, error: vi.fn() },
}));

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

describe('coverCreatedRelease', () => {
  const created = (embeddedCover?: File) => ({
    releaseId: RELEASE_ID,
    releaseTitle: 'My Album',
    metadata: { album: 'My Album', ...(embeddedCover && { embeddedCover }) },
  });

  it("stores the MP3's picture as the new release's cover", async () => {
    await coverCreatedRelease(created(cover()));

    expect(s3.store.mock.calls).toEqual([[RELEASE_ID, CDN_URL]]);
    expect(toastWarning).not.toHaveBeenCalled();
  });

  it('uploads nothing for an MP3 that carries no picture', async () => {
    await coverCreatedRelease(created());

    expect(callOrder()).toEqual([]);
    expect(toastWarning).not.toHaveBeenCalled();
  });

  it('tells the admin the release has no cover when the upload fails', async () => {
    s3.put.mockResolvedValue({ success: false, s3Key: S3_KEY, cdnUrl: CDN_URL });

    await coverCreatedRelease(created(cover()));

    expect(toastWarning.mock.calls).toEqual([
      [
        'Release created without a cover',
        {
          description:
            "The MP3's picture could not be stored as the cover (Upload failed). Choose a cover image for the release.",
        },
      ],
    ]);
  });
});

describe('fillEmptyCover', () => {
  const formHolding = (coverArt: string) => {
    const setValue = vi.fn();
    const form = {
      getValues: () => coverArt,
      setValue,
    } as unknown as Pick<UseFormReturn<ReleaseFormData>, 'getValues' | 'setValue'>;
    return { form, setValue };
  };

  it("fills a release that has no cover with the MP3's picture", async () => {
    const { form, setValue } = formHolding('');

    await fillEmptyCover(RELEASE_ID, cover(), form);

    expect(s3.store.mock.calls).toEqual([[RELEASE_ID, CDN_URL]]);
    expect(setValue.mock.calls).toEqual([
      ['coverArt', CDN_URL, { shouldDirty: true, shouldValidate: true }],
    ]);
    expect(toastSuccess.mock.calls).toEqual([['Cover art uploaded']]);
  });

  it.each(['https://cdn.example.com/media/releases/x/cover.png', 'data:image/png;base64,abc'])(
    'leaves a release whose cover is %s as it is',
    async (coverArt) => {
      const { form, setValue } = formHolding(coverArt);

      await fillEmptyCover(RELEASE_ID, cover(), form);

      expect(callOrder()).toEqual([]);
      expect(setValue).not.toHaveBeenCalled();
    }
  );

  it('does nothing for an MP3 that carries no picture', async () => {
    const { form, setValue } = formHolding('');

    await fillEmptyCover(RELEASE_ID, undefined, form);

    expect(callOrder()).toEqual([]);
    expect(setValue).not.toHaveBeenCalled();
  });

  it('leaves the cover empty and tells the admin when the upload fails', async () => {
    s3.presign.mockResolvedValue({ success: false });
    const { form, setValue } = formHolding('');

    await fillEmptyCover(RELEASE_ID, cover(), form);

    expect(setValue).not.toHaveBeenCalled();
    expect(toastWarning.mock.calls).toEqual([
      [
        'The cover was not filled from the MP3',
        {
          description:
            "The MP3's picture could not be stored as the cover (Failed to get upload URL). Choose a cover image for the release.",
        },
      ],
    ]);
  });
});
