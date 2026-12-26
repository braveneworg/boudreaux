/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { fireEvent, render, screen } from '@testing-library/react';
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

const CDN_URL = 'https://cdn.example.com/media/releases/1/cover.png';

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
