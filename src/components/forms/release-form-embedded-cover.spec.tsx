/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render as rtlRender, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';

import { ReleaseForm } from '@/components/forms/release-form';
import { useReleaseDetailQuery } from '@/hooks/queries/use-release-query';
import {
  CDN_URL,
  everyStepSucceeds,
  PUT_DONE,
  RELEASE_ID,
  s3,
} from '@/test-utils/cover-upload-boundary';
import { createQueryWrapper } from '@/test-utils/create-query-wrapper';
import { chosen, mp3, resetCoverScene } from '@/test-utils/release-form-cover-scene';

/** What the release form does with the picture of an MP3 that creates the
 * release (#988). S3 is stood in for at its boundary. */
const render = (ui: React.ReactElement) => rtlRender(ui, { wrapper: createQueryWrapper() });

const routerReplace = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: routerReplace }),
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

beforeEach(() => {
  resetCoverScene();
  vi.mocked(useReleaseDetailQuery).mockReturnValue({
    data: null,
    isPending: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  });
  everyStepSucceeds();
});

afterEach(() => {
  vi.resetAllMocks();
});

describe('ReleaseForm — an MP3 that creates the release', () => {
  it('opens the created release once its cover is stored', async () => {
    const user = userEvent.setup();
    let store: (result: { success: boolean }) => void = () => {};
    s3.store.mockReturnValue(new Promise((resolve) => (store = resolve)));
    render(<ReleaseForm />);

    await user.click(screen.getByRole('button', { name: 'Create the release' }));
    await waitFor(() => expect(s3.store.mock.calls).toEqual([[RELEASE_ID, CDN_URL]]));
    expect(routerReplace).not.toHaveBeenCalled();
    store({ success: true });

    await waitFor(() =>
      expect(routerReplace.mock.calls).toEqual([
        [`/admin/releases/${RELEASE_ID}`, { scroll: false }],
      ])
    );
  });

  it('opens the created release and says it has no cover when the upload fails', async () => {
    const user = userEvent.setup();
    s3.put.mockResolvedValue({ ...PUT_DONE, success: false, error: 'Refused' });
    render(<ReleaseForm />);

    await user.click(screen.getByRole('button', { name: 'Create the release' }));

    await waitFor(() =>
      expect(routerReplace.mock.calls).toEqual([
        [`/admin/releases/${RELEASE_ID}`, { scroll: false }],
      ])
    );
    expect(s3.store.mock.calls).toEqual([]);
    expect(vi.mocked(toast.warning).mock.calls.map(([title]) => title)).toEqual([
      'Release created without a cover',
    ]);
  });

  it('opens the created release at once when the MP3 carries no picture', async () => {
    const user = userEvent.setup();
    mp3.metadata = { album: 'My Album' };
    render(<ReleaseForm />);

    await user.click(screen.getByRole('button', { name: 'Create the release' }));

    await waitFor(() => expect(routerReplace).toHaveBeenCalledTimes(1));
    expect(s3.presign).not.toHaveBeenCalled();
  });

  it('uploads no cover before the release exists', async () => {
    const user = userEvent.setup();
    render(<ReleaseForm />);

    await user.click(screen.getByRole('button', { name: 'Read the MP3' }));

    await waitFor(() => expect(screen.getByLabelText(/title/i)).toHaveValue('My Album'));
    expect(s3.presign).not.toHaveBeenCalled();
    expect(screen.getByTestId('cover-value')).toBeEmptyDOMElement();
  });

  it('never takes a data: URL from the metadata as the cover', async () => {
    const user = userEvent.setup();
    const metadata = { album: 'My Album', coverArt: 'data:image/png;base64,abc' };
    mp3.metadata = metadata;
    render(<ReleaseForm />);

    await user.click(screen.getByRole('button', { name: 'Read the MP3' }));

    await waitFor(() => expect(screen.getByLabelText(/title/i)).toHaveValue('My Album'));
    expect(screen.getByTestId('cover-value')).toBeEmptyDOMElement();
  });
});

describe('ReleaseForm — while the cover of a created release is stored', () => {
  /** Hold the last step, so the cover is being stored until the case ends it. */
  const holdStore = () => {
    let end: (result: { success: boolean }) => void = () => {};
    s3.store.mockReturnValue(new Promise((resolve) => (end = resolve)));
    return () => end({ success: true });
  };

  it('says so and takes no second release', async () => {
    const user = userEvent.setup();
    holdStore();
    render(<ReleaseForm />);

    await user.click(screen.getByRole('button', { name: 'Create the release' }));

    expect(await screen.findByRole('button', { name: 'Creating...' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Create & Publish' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Choose a cover' })).toBeDisabled();
    expect(vi.mocked(toast.loading)).toHaveBeenCalledTimes(1);
  });

  it('stays closed to a submit while the release opens', async () => {
    const user = userEvent.setup();
    render(<ReleaseForm />);

    await user.click(screen.getByRole('button', { name: 'Create the release' }));
    await waitFor(() => expect(routerReplace).toHaveBeenCalledTimes(1));

    expect(screen.getByRole('button', { name: 'Creating...' })).toBeDisabled();
  });

  it('does not bring back an admin who has left the page', async () => {
    const user = userEvent.setup();
    const endStore = holdStore();
    const { unmount } = render(<ReleaseForm />);
    await user.click(screen.getByRole('button', { name: 'Create the release' }));
    await waitFor(() => expect(s3.store).toHaveBeenCalledTimes(1));

    unmount();
    endStore();
    await waitFor(() => expect(vi.mocked(toast.dismiss)).toHaveBeenCalledTimes(1));

    expect(routerReplace).not.toHaveBeenCalled();
  });

  it('stores the cover the admin was uploading, not the picture', async () => {
    const user = userEvent.setup();
    chosen.coverArt = 'https://cdn.example.com/chosen.webp';
    render(<ReleaseForm />);

    await user.click(screen.getByRole('button', { name: 'Choose a cover' }));
    await user.click(screen.getByRole('button', { name: 'Create the release' }));

    await waitFor(() => expect(routerReplace).toHaveBeenCalledTimes(1));
    expect(s3.store.mock.calls).toEqual([[RELEASE_ID, 'https://cdn.example.com/chosen.webp']]);
    expect(s3.put).not.toHaveBeenCalled();
  });
});
