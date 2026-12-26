/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useForm } from 'react-hook-form';

import { Form } from '@/components/ui/form';

import { CoverArtField } from './cover-art-field';

// The S3 boundary: the cover actions and the browser's PUT.
const s3 = vi.hoisted(() => ({ presign: vi.fn(), put: vi.fn() }));
vi.mock('@/lib/actions/presigned-upload-actions', () => ({
  getPresignedUploadUrlsAction: s3.presign,
}));
vi.mock('@/lib/utils/direct-upload', () => ({ uploadFileToS3: s3.put }));
vi.mock('@/lib/actions/generate-image-variants-action', () => ({
  generateImageVariantsAction: vi.fn(async () => ({ success: true })),
}));
vi.mock('@/lib/actions/finalize-cover-art-upload-action', () => ({
  finalizeCoverArtUploadAction: vi.fn(),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('./cover-art-image-combobox', () => ({ CoverArtImageCombobox: () => null }));

const INLINE_COVER = 'data:image/png;base64,iVBORw0KGgo=';
const CDN_URL = 'https://cdn.example.com/media/releases/1/cover.png';
const NOTICE = /stored inline instead of as an image file/i;

interface HarnessProps {
  coverArt?: string;
  disabled?: boolean;
  onUploadStart?: (upload: Promise<void>) => void;
}

const Harness = ({ coverArt = '', disabled, onUploadStart }: HarnessProps) => {
  const form = useForm({ defaultValues: { coverArt } });
  return (
    <Form {...form}>
      <CoverArtField
        control={form.control}
        name="coverArt"
        setValue={form.setValue}
        artistIds={[]}
        disabled={disabled}
        onUploadStart={onUploadStart}
      />
    </Form>
  );
};

const picture = (): File => new File(['art'], 'cover.png', { type: 'image/png' });
const dropZone = (): HTMLElement => screen.getByRole('button', { name: /click to upload/i });

beforeEach(() => {
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:preview');
  vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
  s3.presign.mockResolvedValue({
    success: true,
    data: [{ uploadUrl: 'https://s3.example.com/put', s3Key: 'k', cdnUrl: CDN_URL }],
  });
  s3.put.mockResolvedValue({ success: true, s3Key: 'k', cdnUrl: CDN_URL });
});

afterEach(() => {
  vi.restoreAllMocks();
  s3.presign.mockReset();
  s3.put.mockReset();
});

describe('CoverArtField with an inline cover', () => {
  it('asks for the cover to be uploaded again', () => {
    render(<Harness coverArt={INLINE_COVER} />);

    expect(screen.getByText(NOTICE)).toHaveTextContent('Please upload it again.');
  });

  it('describes the upload control with the notice', () => {
    render(<Harness coverArt={INLINE_COVER} />);

    expect(dropZone()).toHaveAccessibleDescription(NOTICE);
  });

  it('drops the notice once a new cover is uploaded', async () => {
    render(<Harness coverArt={INLINE_COVER} />);

    fireEvent.drop(dropZone(), { dataTransfer: { files: [picture()] } });

    await waitFor(() => expect(screen.queryByText(NOTICE)).not.toBeInTheDocument());
  });

  it.each(['', CDN_URL])('says nothing for the cover "%s"', (coverArt) => {
    render(<Harness coverArt={coverArt} />);

    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
  });
});

describe('CoverArtField upload', () => {
  it('hands over the upload the admin started, which ends with it', async () => {
    const uploads: Array<Promise<void>> = [];
    render(<Harness onUploadStart={(upload) => uploads.push(upload)} />);

    fireEvent.drop(dropZone(), { dataTransfer: { files: [picture()] } });
    expect(uploads).toHaveLength(1);
    await uploads[0];

    expect(s3.put).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('img', { name: 'Cover art' })).toHaveAttribute('src', CDN_URL);
  });

  it('does not stay highlighted after a drop while it is disabled', () => {
    render(<Harness disabled />);
    const atRest = dropZone().className;

    fireEvent.dragOver(dropZone());
    fireEvent.drop(dropZone(), { dataTransfer: { files: [picture()] } });

    expect(dropZone().className).toBe(atRest);
  });

  it('ignores a file from a picker that was open when it was disabled', () => {
    const onUploadStart = vi.fn();
    render(<Harness disabled onUploadStart={onUploadStart} />);

    fireEvent.change(screen.getByLabelText('Upload cover art'), { target: { files: [picture()] } });

    expect(onUploadStart).not.toHaveBeenCalled();
  });

  it('ignores a dropped file while it is disabled', () => {
    const onUploadStart = vi.fn();
    render(<Harness disabled onUploadStart={onUploadStart} />);

    const wasNotCancelled = fireEvent.drop(dropZone(), { dataTransfer: { files: [picture()] } });

    expect(onUploadStart).not.toHaveBeenCalled();
    // Uncancelled, the browser would leave the form to open the file.
    expect(wasNotCancelled).toBe(false);
    expect(dropZone()).toHaveAttribute('aria-disabled', 'true');
  });
});
