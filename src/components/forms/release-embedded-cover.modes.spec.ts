/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ReleaseFormData } from '@/lib/validation/create-release-schema';
import {
  callOrder,
  CDN_URL,
  cover,
  everyStepSucceeds,
  RELEASE_ID,
  s3,
  S3_KEY,
} from '@/test-utils/cover-upload-boundary';
import { reloadToastCall, staleActionError } from '@/test-utils/stale-action-error';

import { coverCreatedRelease, fillEmptyCover } from './release-embedded-cover';

import type { UseFormReturn } from 'react-hook-form';

const toastSuccess = vi.hoisted(() => vi.fn());
const toastError = vi.hoisted(() => vi.fn());
const toastWarning = vi.hoisted(() => vi.fn());
vi.mock('sonner', () => ({
  toast: {
    success: toastSuccess,
    warning: toastWarning,
    error: toastError,
    loading: vi.fn(),
    dismiss: vi.fn(),
  },
}));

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

const CHOSEN = 'https://cdn.example.com/media/artists/9/chosen.webp';

/** A form whose cover each case can change while an upload runs. */
const formHolding = (coverArt: string) => {
  let held = coverArt;
  const setValue = vi.fn();
  const form = { getValues: () => held, setValue } as unknown as Pick<
    UseFormReturn<ReleaseFormData>,
    'getValues' | 'setValue'
  >;
  return { form, setValue, choose: (chosen: string) => (held = chosen) };
};

describe('coverCreatedRelease', () => {
  const created = (embeddedCover?: File) => ({
    releaseId: RELEASE_ID,
    releaseTitle: 'My Album',
    metadata: { album: 'My Album', ...(embeddedCover && { embeddedCover }) },
  });

  it("stores the MP3's picture as the new release's cover", async () => {
    await coverCreatedRelease(created(cover()), formHolding('').form);

    expect(s3.store.mock.calls).toEqual([[RELEASE_ID, CDN_URL]]);
    expect(toastWarning).not.toHaveBeenCalled();
  });

  it('uploads nothing for an MP3 that carries no picture', async () => {
    await coverCreatedRelease(created(), formHolding('').form);

    expect(callOrder()).toEqual([]);
    expect(toastWarning).not.toHaveBeenCalled();
  });

  it('tells the admin the release has no cover when the upload fails', async () => {
    s3.put.mockResolvedValue({ success: false, s3Key: S3_KEY, cdnUrl: CDN_URL });

    await coverCreatedRelease(created(cover()), formHolding('').form);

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

describe('coverCreatedRelease with a cover the admin chose', () => {
  const created = {
    releaseId: RELEASE_ID,
    releaseTitle: 'My Album',
    metadata: { album: 'My Album', embeddedCover: cover() },
  };

  it("stores the chosen cover and never uploads the MP3's picture", async () => {
    await coverCreatedRelease(created, formHolding(CHOSEN).form);

    expect(s3.store.mock.calls).toEqual([[RELEASE_ID, CHOSEN]]);
    expect(callOrder()).toEqual(['store']);
  });

  it('waits for a cover that is still uploading', async () => {
    const { form, choose } = formHolding('');
    const upload = Promise.resolve().then(() => void choose(CHOSEN));

    await coverCreatedRelease(created, form, upload);

    expect(callOrder()).toEqual(['store']);
    expect(s3.store.mock.calls).toEqual([[RELEASE_ID, CHOSEN]]);
  });

  it("uses the MP3's picture when that upload ends without a cover", async () => {
    await coverCreatedRelease(created, formHolding('').form, Promise.resolve());

    expect(s3.store.mock.calls).toEqual([[RELEASE_ID, CDN_URL]]);
  });

  it('raises the reload toast when the page is older than the deploy', async () => {
    s3.store.mockRejectedValue(staleActionError());

    await coverCreatedRelease(created, formHolding(CHOSEN).form);

    expect(toastError.mock.calls).toEqual([reloadToastCall()]);
  });

  it('names the chosen cover when the release does not take it', async () => {
    s3.store.mockResolvedValue({ success: false, error: 'Release not found' });

    await coverCreatedRelease(created, formHolding(CHOSEN).form);

    expect(toastWarning.mock.calls).toEqual([
      [
        'Release created without a cover',
        {
          description:
            'The cover you chose could not be stored (Release not found). Choose it again for the release.',
        },
      ],
    ]);
  });
});

describe('fillEmptyCover', () => {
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

    expect([callOrder(), setValue.mock.calls]).toEqual([[], []]);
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

  it('leaves the cover the admin is uploading when the MP3 is read', async () => {
    const { form, setValue, choose } = formHolding('');
    const upload = Promise.resolve().then(() => void choose(CHOSEN));

    await fillEmptyCover(RELEASE_ID, cover(), form, upload);

    expect(callOrder()).toEqual([]);
    expect(setValue).not.toHaveBeenCalled();
    expect(toastWarning).not.toHaveBeenCalled();
  });

  it("fills the cover when the admin's upload fails", async () => {
    const { form, setValue } = formHolding('');

    await fillEmptyCover(RELEASE_ID, cover(), form, Promise.resolve());

    expect(setValue).toHaveBeenCalledTimes(1);
  });

  it("keeps a cover that reached the form while the MP3's picture uploaded", async () => {
    const { form, setValue, choose } = formHolding('');
    s3.store.mockImplementation(async () => {
      choose(CHOSEN);
      return { success: true };
    });

    await fillEmptyCover(RELEASE_ID, cover(), form);

    expect(setValue).not.toHaveBeenCalled();
  });
});
