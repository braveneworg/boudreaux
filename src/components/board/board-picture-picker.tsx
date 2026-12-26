/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useId, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent } from 'react';

import { ImagePlus } from 'lucide-react';

import { Switch } from '@/components/ui/switch';
import { UPLOAD_AGREEMENT_WORDING } from '@/lib/constants/board-attachments';
import { BOARD_PICTURE_LIMIT_NOTE } from '@/lib/constants/board-pictures';
import { cn } from '@/lib/utils';

interface BoardPicturePickerProps {
  /** Whether the member has yet to accept the upload agreement; `undefined` until that is read. */
  needsAgreement: boolean | undefined;
  /**
   * Called with the picture the member picked or dropped, and whether they
   * accepted the upload agreement for it just now.
   */
  onPick: (file: File, acceptAgreement: boolean) => void;
}

/**
 * Where a picture is picked, or dropped. A member who has not accepted the
 * upload agreement accepts it here first: nothing can be picked until then.
 */
export const BoardPicturePicker = ({ needsAgreement, onPick }: BoardPicturePickerProps) => {
  const agreementId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [hasAccepted, setHasAccepted] = useState(false);
  const [isOver, setIsOver] = useState(false);
  const isOff = needsAgreement === undefined || (needsAgreement && !hasAccepted);

  const take = (file: File | undefined): void => {
    if (file !== undefined && !isOff) {
      onPick(file, needsAgreement);
    }
  };

  const choose = ({ target }: ChangeEvent<HTMLInputElement>): void => {
    const file = target.files?.[0];
    // Emptied so that picking the same file again is a change.
    target.value = '';
    take(file);
  };

  const drop = (event: DragEvent): void => {
    // Without this the browser leaves the board and opens the file.
    event.preventDefault();
    setIsOver(false);
    take(event.dataTransfer.files[0]);
  };

  return (
    <div className="space-y-3">
      {needsAgreement === true && (
        <div className="flex items-start gap-3">
          <Switch
            id={agreementId}
            checked={hasAccepted}
            onCheckedChange={setHasAccepted}
            className="mt-0.5"
          />
          <label htmlFor={agreementId} className="text-sm leading-snug">
            {UPLOAD_AGREEMENT_WORDING}
          </label>
        </div>
      )}
      <input
        ref={input}
        type="file"
        hidden
        tabIndex={-1}
        accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
        aria-label="Picture to add"
        onChange={choose}
      />
      <button
        type="button"
        disabled={isOff}
        onClick={() => input.current?.click()}
        onDragOver={(event) => {
          event.preventDefault();
          setIsOver(true);
        }}
        onDragLeave={() => setIsOver(false)}
        onDrop={drop}
        className={cn(
          'flex w-full cursor-pointer flex-col items-center gap-1 border-2 border-dashed border-black bg-zinc-50 px-4 py-8 text-center text-zinc-950 hover:bg-zinc-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black disabled:cursor-not-allowed disabled:opacity-50',
          isOver && 'bg-menu-item-yellow-200 border-solid'
        )}
      >
        <ImagePlus aria-hidden="true" className="size-7" strokeWidth={1.75} />
        <span className="text-base font-semibold">Choose a picture</span>
        <span className="text-sm text-zinc-700">Or drop one here. {BOARD_PICTURE_LIMIT_NOTE}</span>
      </button>
    </div>
  );
};
