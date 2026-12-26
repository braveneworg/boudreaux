/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { ImagePlus, Loader2 } from 'lucide-react';

import { cn } from '@/lib/utils';

import { VALID_IMAGE_TYPES } from './use-cover-art-upload';

interface CoverArtDropZoneProps {
  isUploading: boolean;
  isDragOver: boolean;
  disabled: boolean;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  onDrop: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragOver: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragLeave: (e: React.DragEvent<HTMLDivElement>) => void;
  onFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  /** From `FormControl`: the field's notice and error. */
  'aria-describedby'?: string;
}

/** Where the admin drops or picks a cover file. It takes none while it is closed. */
export const CoverArtDropZone = ({
  isUploading,
  isDragOver,
  disabled,
  fileInputRef,
  onDrop,
  onDragOver,
  onDragLeave,
  onFileChange,
  'aria-describedby': describedBy,
}: CoverArtDropZoneProps) => {
  const isClosed = disabled || isUploading;

  // A closed zone still cancels the drop, or the browser would open the file,
  // and ends the highlight of a drag that began over it.
  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    if (!isClosed) return onDrop(e);
    e.preventDefault();
    onDragLeave(e);
  };

  // A file picker that was open when the zone closed can still answer.
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!isClosed) return onFileChange(e);
    e.target.value = '';
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fileInputRef.current?.click();
    }
  };

  return (
    <div
      onDrop={handleDrop}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onClick={() => fileInputRef.current?.click()}
      onKeyDown={handleKeyDown}
      role="button"
      tabIndex={0}
      aria-disabled={isClosed}
      aria-describedby={describedBy}
      className={cn(
        'flex cursor-pointer flex-col items-center justify-center border-2 border-dashed p-4 transition-colors',
        isDragOver && 'border-primary bg-primary/5',
        !isDragOver && 'border-muted-foreground/25 hover:border-muted-foreground/50',
        isClosed && 'cursor-not-allowed opacity-50'
      )}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept={VALID_IMAGE_TYPES.join(',')}
        onChange={handleFileChange}
        disabled={isClosed}
        className="hidden"
        aria-label="Upload cover art"
      />
      {isUploading ? (
        <>
          <Loader2 className="mb-2 h-8 w-8 animate-spin text-zinc-950" />
          <p className="text-sm text-zinc-950">Uploading...</p>
        </>
      ) : (
        <>
          <ImagePlus className="mb-2 h-8 w-8 text-zinc-950" />
          <p className="text-center text-sm">
            <span className="text-foreground font-medium">Click to upload</span> or drag and drop
          </p>
          <p className="text-xs text-zinc-950">JPEG, PNG, WebP, GIF up to 50MB</p>
        </>
      )}
    </div>
  );
};
