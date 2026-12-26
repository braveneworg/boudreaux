/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type React from 'react';

import { render as rtlRender, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';

import { ReleaseForm } from '@/components/forms/release-form';
import { type ReleaseDetail, useReleaseDetailQuery } from '@/hooks/queries/use-release-query';
import { createQueryWrapper } from '@/test-utils/create-query-wrapper';
import { releaseDetail } from '@/test-utils/release-detail';

import type { DigitalFormatsAccordionProps, ExtractedAudioMetadata } from './digital-formats/types';
import type * as ReactHookForm from 'react-hook-form';

/**
 * What the release form does with the picture an MP3 carries (#988). The
 * accordion stand-in reports an MP3 the way the real one does; the cover
 * field stand-in shows the value the form holds; S3 is stood in for at its
 * boundary.
 */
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
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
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
vi.mock('@/lib/utils/direct-upload', () => ({ uploadFileToS3: s3.put, uploadFilesToS3: vi.fn() }));
vi.mock('@/lib/actions/generate-image-variants-action', () => ({
  generateImageVariantsAction: s3.variants,
}));
vi.mock('@/lib/actions/finalize-cover-art-upload-action', () => ({
  finalizeCoverArtUploadAction: s3.finalize,
}));
vi.mock('@/lib/actions/update-release-cover-art-action', () => ({
  updateReleaseCoverArtAction: s3.store,
}));
vi.mock('@/hooks/queries/use-release-query', () => ({ useReleaseDetailQuery: vi.fn() }));

const RELEASE_ID = '507f1f77bcf86cd799439011';
const S3_KEY = `media/releases/${RELEASE_ID}/cover.png`;
const CDN_URL = `https://cdn.example.com/${S3_KEY}`;

/** What the stand-in accordion reports; each case sets it before it renders. */
const mp3 = vi.hoisted(() => ({ metadata: {} as Record<string, unknown> }));

vi.mock('@/components/forms/digital-formats-accordion', () => ({
  DigitalFormatsAccordion: ({
    onMetadataExtracted,
    onReleaseAutoCreated,
  }: DigitalFormatsAccordionProps) => (
    <div>
      <button
        type="button"
        onClick={() => onMetadataExtracted?.(mp3.metadata as ExtractedAudioMetadata)}
      >
        Read the MP3
      </button>
      <button
        type="button"
        onClick={() =>
          onReleaseAutoCreated?.({
            releaseId: RELEASE_ID,
            releaseTitle: 'My Album',
            metadata: mp3.metadata as ExtractedAudioMetadata,
          })
        }
      >
        Create the release
      </button>
    </div>
  ),
}));
vi.mock('@/components/forms/fields/artist-multi-select', () => ({
  ArtistMultiSelect: () => <div data-testid="artist-multi-select" />,
}));
vi.mock('@/components/forms/fields/cover-art-field', async () => {
  const { useWatch } = await vi.importActual<typeof ReactHookForm>('react-hook-form');
  const CoverArtField = ({ control, name }: { control: never; name: string }) => (
    <output data-testid="cover-value">{useWatch({ control, name })}</output>
  );
  return { CoverArtField };
});
// Edit mode draws the download figures, which would fetch over the network.
vi.mock('@/components/download-analytics-dashboard', () => ({
  DownloadAnalyticsDashboard: () => <div data-testid="download-analytics" />,
}));
vi.mock('@/components/ui/image-uploader', () => ({
  ImageUploader: () => <div data-testid="image-uploader" />,
}));

const embeddedCover = (): File => new File(['art'], 'cover.png', { type: 'image/png' });

const serveRelease = (data: ReleaseDetail | null): void => {
  vi.mocked(useReleaseDetailQuery).mockReturnValue({
    data,
    isPending: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  });
};

beforeEach(() => {
  mp3.metadata = { album: 'My Album', embeddedCover: embeddedCover() };
  serveRelease(null);
  s3.presign.mockResolvedValue({
    success: true,
    data: [{ uploadUrl: 'https://s3.example.com/put', s3Key: S3_KEY, cdnUrl: CDN_URL }],
  });
  s3.put.mockResolvedValue({ success: true, s3Key: S3_KEY, cdnUrl: CDN_URL });
  s3.variants.mockResolvedValue({ success: true, variantsGenerated: 2 });
  s3.finalize.mockResolvedValue({ success: true, deletedKeys: [] });
  s3.store.mockResolvedValue({ success: true });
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
    s3.put.mockResolvedValue({ success: false, s3Key: S3_KEY, cdnUrl: CDN_URL, error: 'Refused' });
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
    mp3.metadata = { album: 'My Album', coverArt: 'data:image/png;base64,abc' };
    render(<ReleaseForm />);

    await user.click(screen.getByRole('button', { name: 'Read the MP3' }));

    await waitFor(() => expect(screen.getByLabelText(/title/i)).toHaveValue('My Album'));
    expect(screen.getByTestId('cover-value')).toBeEmptyDOMElement();
  });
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
});
