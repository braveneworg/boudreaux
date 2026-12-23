/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';

import { Paperclip } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { UPLOAD_AGREEMENT_WORDING } from '@/lib/constants/board-attachments';

import { BoardConfirm } from './board-confirm';

interface BoardAttachButtonProps {
  /** Whether the member has yet to accept the upload agreement. */
  needsAgreement: boolean;
  disabled: boolean;
  /**
   * Called with the file the member picked, and whether they accepted the
   * upload agreement for it just now.
   */
  onAttach: (file: File, acceptAgreement: boolean) => void;
}

/**
 * The button that picks the one file a message carries. A member who has
 * not accepted the upload agreement is asked to once they have picked a
 * file, and nothing is uploaded unless they agree.
 */
export const BoardAttachButton = ({
  needsAgreement,
  disabled,
  onAttach,
}: BoardAttachButtonProps) => {
  const input = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [asked, setAsked] = useState<File | null>(null);

  const choose = ({ target }: ChangeEvent<HTMLInputElement>): void => {
    const file = target.files?.[0];
    // Emptied so that picking the same file again is a change.
    target.value = '';
    if (file === undefined) {
      return;
    }

    if (needsAgreement) {
      setAsked(file);
    } else {
      onAttach(file, false);
    }
  };

  return (
    <>
      <input
        ref={input}
        type="file"
        hidden
        tabIndex={-1}
        accept="video/*,audio/*"
        aria-label="File to attach"
        onChange={choose}
      />
      <Button
        ref={button}
        type="button"
        variant="ghost"
        disabled={disabled}
        className="h-8.5 gap-1.5 border-2 border-black bg-zinc-50 px-3 text-sm font-semibold text-zinc-950 hover:bg-zinc-200"
        onClick={() => input.current?.click()}
      >
        <Paperclip aria-hidden="true" className="size-4" />
        {/* Beside Send on the narrowest phones, only the first word fits. */}
        <span>
          Attach<span className="max-[22rem]:sr-only"> video or audio</span>
        </span>
      </Button>
      <BoardConfirm
        open={asked !== null}
        onOpenChange={(open) => {
          if (!open) {
            setAsked(null);
          }
        }}
        restoreFocus={() => button.current?.focus()}
        title="Before you attach a file"
        description={UPLOAD_AGREEMENT_WORDING}
        confirmLabel="Agree and attach"
        // Not awaited: the question closes on the answer, not when the upload ends.
        onConfirm={async () => {
          if (asked !== null) {
            onAttach(asked, true);
          }
        }}
      />
    </>
  );
};
