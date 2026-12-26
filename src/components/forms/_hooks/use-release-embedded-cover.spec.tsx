/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ReactNode } from 'react';

import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useForm } from 'react-hook-form';

import { queryKeys } from '@/lib/query-keys';
import type { ReleaseFormData } from '@/lib/validation/create-release-schema';
import { cover, everyStepSucceeds, RELEASE_ID, s3 } from '@/test-utils/cover-upload-boundary';
import { createQueryClient } from '@/test-utils/create-query-wrapper';

import { useReleaseEmbeddedCover } from './use-release-embedded-cover';

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), loading: vi.fn(), dismiss: vi.fn() },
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

const DETAIL = [...queryKeys.releases.all, 'open-form'];

/** The hook beside the release query its form keeps open. */
const renderBesideOpenRelease = () => {
  const client = createQueryClient();
  const readRelease = vi.fn(async () => ({ coverArt: '' }));
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(
    () => {
      useQuery({ queryKey: DETAIL, queryFn: readRelease });
      const form = useForm<ReleaseFormData>({ defaultValues: { coverArt: '' } });
      return { form, ...useReleaseEmbeddedCover({ form, openRelease: vi.fn() }) };
    },
    { wrapper }
  );
  return { client, readRelease, result };
};

beforeEach(() => {
  everyStepSucceeds();
});

afterEach(() => {
  vi.resetAllMocks();
});

describe('useReleaseEmbeddedCover', () => {
  it('marks the open release stale without reading it again, which would reset the form', async () => {
    const { client, readRelease, result } = renderBesideOpenRelease();
    await waitFor(() => expect(client.getQueryState(DETAIL)?.status).toBe('success'));

    await act(() => result.current.fillCover(RELEASE_ID, cover()));

    expect(s3.store).toHaveBeenCalledTimes(1);
    expect(client.getQueryState(DETAIL)?.isInvalidated).toBe(true);
    expect(readRelease).toHaveBeenCalledTimes(1);
  });

  it('is open again when the fill throws', async () => {
    const { result } = renderBesideOpenRelease();
    vi.spyOn(result.current.form, 'setValue').mockImplementation(() => {
      throw new Error('boom');
    });

    await act(async () => {
      await expect(result.current.fillCover(RELEASE_ID, cover())).rejects.toThrow('boom');
    });

    expect(result.current.isStoringCover).toBe(false);
  });
});
