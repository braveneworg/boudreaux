/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ReleaseFormData } from '@/lib/validation/create-release-schema';
import {
  callOrder,
  cover,
  everyStepSucceeds,
  PUT_DONE,
  RELEASE_ID,
  s3,
} from '@/test-utils/cover-upload-boundary';

import { COVER_TIME_LIMIT_MS, coverCreatedRelease } from './release-embedded-cover';

import type { UseFormReturn } from 'react-hook-form';

const toastWarning = vi.hoisted(() => vi.fn());
const toastLoading = vi.hoisted(() => vi.fn());
const toastDismiss = vi.hoisted(() => vi.fn());
vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    warning: toastWarning,
    error: vi.fn(),
    loading: toastLoading,
    dismiss: toastDismiss,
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

/** A form with no cover. */
const form = { getValues: () => '', setValue: vi.fn() } as unknown as Pick<
  UseFormReturn<ReleaseFormData>,
  'getValues' | 'setValue'
>;

const never = (): Promise<never> => new Promise(() => {});

describe('the time a cover may take', () => {
  const created = {
    releaseId: RELEASE_ID,
    releaseTitle: 'My Album',
    metadata: { album: 'My Album', embeddedCover: cover() },
  };

  beforeEach(() => {
    vi.useFakeTimers();
    toastLoading.mockReturnValue('progress');
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each(Object.entries(s3))(
    'gives up on a hung %s step, and tells the admin',
    async (_step, mock) => {
      mock.mockImplementation(never);

      const covered = coverCreatedRelease(created, form);
      await vi.advanceTimersByTimeAsync(COVER_TIME_LIMIT_MS);
      await covered;

      expect(toastWarning.mock.calls).toEqual([
        [
          'Release created without a cover',
          { description: expect.stringContaining('(it took too long)') },
        ],
      ]);
    }
  );

  it('gives up on a hung upload of the cover the admin chose', async () => {
    const covered = coverCreatedRelease(created, form, never());
    await vi.advanceTimersByTimeAsync(COVER_TIME_LIMIT_MS);
    await covered;

    expect(callOrder()).toEqual([]);
    expect(toastWarning.mock.calls).toEqual([
      [
        'Release created without a cover',
        {
          description:
            'The cover you chose could not be stored (it took too long). Choose it again for the release.',
        },
      ],
    ]);
  });

  it('stores nothing when a step ends after the limit', async () => {
    let endPut: (result: object) => void = () => {};
    s3.put.mockReturnValue(new Promise((resolve) => (endPut = resolve)));
    const covered = coverCreatedRelease(created, form);
    await vi.advanceTimersByTimeAsync(COVER_TIME_LIMIT_MS);
    await covered;

    endPut(PUT_DONE);
    await vi.runAllTimersAsync();

    expect(callOrder()).toEqual(['presign', 'put']);
  });

  it('shows progress until the cover is stored', async () => {
    await coverCreatedRelease(created, form);

    expect(toastLoading.mock.calls).toEqual([['Storing the cover of the release…']]);
    expect(toastDismiss.mock.calls).toEqual([['progress']]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('shows no progress when there is no cover to store', async () => {
    await coverCreatedRelease({ ...created, metadata: { album: 'My Album' } }, form);

    expect(toastLoading).not.toHaveBeenCalled();
  });
});
