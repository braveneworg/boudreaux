/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render as rtlRender, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ReleaseForm } from '@/components/forms/release-form';
import { type ReleaseDetail, useReleaseDetailQuery } from '@/hooks/queries/use-release-query';
import { updateReleaseAction } from '@/lib/actions/update-release-action';
import {
  CDN_URL,
  everyStepSucceeds,
  PUT_DONE,
  RELEASE_ID,
  s3,
} from '@/test-utils/cover-upload-boundary';
import { createQueryWrapper } from '@/test-utils/create-query-wrapper';
import { releaseDetail } from '@/test-utils/release-detail';
import { resetCoverScene } from '@/test-utils/release-form-cover-scene';

/** What the edit form does with the picture of an MP3 added to a release, and
 * with a stored inline cover (#988). S3 is stood in for at its boundary. */
const render = (ui: React.ReactElement) => rtlRender(ui, { wrapper: createQueryWrapper() });

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/admin/releases/new',
}));
vi.mock('@/hooks/use-session', () => ({
  useSession: () => ({
    data: { user: { id: 'b'.repeat(24), name: 'Admin', role: 'admin' } },
    status: 'authenticated',
  }),
}));
vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
    loading: vi.fn(),
    dismiss: vi.fn(),
  },
}));

vi.mock('@/lib/actions/create-release-action', () => ({ createReleaseAction: vi.fn() }));
vi.mock('@/lib/actions/update-release-action', () => ({ updateReleaseAction: vi.fn() }));
vi.mock('@/lib/actions/delete-release-action', () => ({ deleteReleaseAction: vi.fn() }));
vi.mock('@/lib/actions/register-image-actions', () => ({ registerReleaseImagesAction: vi.fn() }));
vi.mock('@/lib/actions/release-image-actions', () => ({
  deleteReleaseImageAction: vi.fn(),
  reorderReleaseImagesAction: vi.fn(),
}));
vi.mock('@/lib/utils/console-logger', () => ({ error: vi.fn() }));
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
vi.mock('@/hooks/queries/use-release-query', () => ({ useReleaseDetailQuery: vi.fn() }));
vi.mock(
  '@/components/forms/digital-formats-accordion',
  async () =>
    (await import('@/test-utils/release-form-cover-scene')).releaseFormStandIns.digitalFormats
);
vi.mock(
  '@/components/forms/fields/cover-art-field',
  async () =>
    (await import('@/test-utils/release-form-cover-scene')).releaseFormStandIns.coverArtField
);
vi.mock('@/components/forms/fields/artist-multi-select', () => ({
  ArtistMultiSelect: () => <div data-testid="artist-multi-select" />,
}));
vi.mock('@/components/ui/image-uploader', () => ({
  ImageUploader: () => <div data-testid="image-uploader" />,
}));
// Edit mode draws the download figures, which would fetch over the network.
vi.mock('@/components/download-analytics-dashboard', () => ({
  DownloadAnalyticsDashboard: () => <div data-testid="download-analytics" />,
}));

const serveRelease = (data: ReleaseDetail): void => {
  vi.mocked(useReleaseDetailQuery).mockReturnValue({
    data,
    isPending: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  });
};

beforeEach(() => {
  resetCoverScene();
  everyStepSucceeds();
});

afterEach(() => {
  vi.resetAllMocks();
});

describe('ReleaseForm — an MP3 added to a release that exists', () => {
  it("fills a release that has no cover with the MP3's picture", async () => {
    const user = userEvent.setup();
    serveRelease(releaseDetail({ id: RELEASE_ID, coverArt: '' }));
    render(<ReleaseForm releaseId={RELEASE_ID} />);

    await user.click(await screen.findByRole('button', { name: 'Read the MP3' }));

    await waitFor(() => expect(screen.getByTestId('cover-value')).toHaveTextContent(CDN_URL));
    expect(s3.store.mock.calls).toEqual([[RELEASE_ID, CDN_URL]]);
  });

  it('leaves the cover the release already has', async () => {
    const user = userEvent.setup();
    const stored = 'https://cdn.example.com/media/releases/x/cover.webp';
    serveRelease(releaseDetail({ id: RELEASE_ID, coverArt: stored }));
    render(<ReleaseForm releaseId={RELEASE_ID} />);

    await user.click(await screen.findByRole('button', { name: 'Read the MP3' }));

    await waitFor(() => expect(screen.getByLabelText(/title/i)).toHaveValue('My Album'));
    expect(s3.presign).not.toHaveBeenCalled();
    expect(screen.getByTestId('cover-value')).toHaveTextContent(stored);
  });

  it('takes no other cover while the picture uploads, then takes one again', async () => {
    const user = userEvent.setup();
    let endPut: (result: object) => void = () => {};
    s3.put.mockReturnValue(new Promise((resolve) => (endPut = resolve)));
    serveRelease(releaseDetail({ id: RELEASE_ID, coverArt: '' }));
    render(<ReleaseForm releaseId={RELEASE_ID} />);

    await user.click(await screen.findByRole('button', { name: 'Read the MP3' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Choose a cover' })).toBeDisabled()
    );
    endPut(PUT_DONE);

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Choose a cover' })).toBeEnabled()
    );
    expect(screen.getByTestId('cover-value')).toHaveTextContent(CDN_URL);
  });

  it('uploads one picture when two MP3s are read at once', async () => {
    const user = userEvent.setup();
    s3.put.mockReturnValue(new Promise(() => {}));
    serveRelease(releaseDetail({ id: RELEASE_ID, coverArt: '' }));
    render(<ReleaseForm releaseId={RELEASE_ID} />);

    await user.dblClick(await screen.findByRole('button', { name: 'Read the MP3' }));

    await waitFor(() => expect(s3.put).toHaveBeenCalledTimes(1));
    expect(s3.presign).toHaveBeenCalledTimes(1);
  });
});

describe('ReleaseForm — a release that stores an inline cover', () => {
  const INLINE_COVER = 'data:image/png;base64,iVBORw0KGgo=';
  const CREDITED = [
    { id: 'ar-1', artistId: 'a'.repeat(24), releaseId: RELEASE_ID },
  ] as ReleaseDetail['artistReleases'];

  it('sends its other fields to the server, with the stored cover as it is', async () => {
    const user = userEvent.setup();
    vi.mocked(updateReleaseAction).mockResolvedValue({ fields: {}, success: true });
    serveRelease(
      releaseDetail({
        id: RELEASE_ID,
        title: 'Old',
        coverArt: INLINE_COVER,
        artistReleases: CREDITED,
      })
    );
    render(<ReleaseForm releaseId={RELEASE_ID} />);

    await user.type(await screen.findByLabelText(/title/i), 'er');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(updateReleaseAction).toHaveBeenCalledTimes(1));
    expect(vi.mocked(updateReleaseAction).mock.calls[0]).toMatchObject([
      RELEASE_ID,
      { title: 'Older', coverArt: INLINE_COVER },
    ]);
  });
});
