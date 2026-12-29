/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';

import { Paperclip } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import {
  ATTACHMENT_LIMITS_NOTE,
  UPLOAD_AGREEMENT_WORDING,
} from '@/lib/constants/board-attachments';
import { cn } from '@/lib/utils';

import { BoardConfirm } from './board-confirm';

import type { BoardComposerAttachment } from './board-composer';

/**
 * Whether a file can be picked: the member has no draft attachment, none is
 * on its way, and the read that says so has not failed.
 */
export const boardAttachIsOffered = ({
  state,
  readFailed,
  onItsWay,
}: Pick<BoardComposerAttachment, 'state' | 'readFailed' | 'onItsWay'>): boolean =>
  onItsWay === null && (state?.draft ?? null) === null && !(state === undefined && readFailed);

/** How the button is set in each place it is drawn. */
const PLACES = {
  /**
   * A box of its own, in the row under a topic's description, which says
   * beside it how large a file can be.
   */
  row: {
    button:
      'h-8.5 border-2 border-black bg-zinc-50 px-3 text-sm font-semibold text-zinc-950 hover:bg-zinc-200',
    label: '',
    rest: '',
    hint: null,
  },
  /**
   * A tool of the editor's toolbar, which is the container: it says all of
   * its name where that fits beside the other tools, its first word in less
   * room, and on the narrowest phones is the paperclip alone. Nothing under
   * the field says how large a file can be, so the button does, while it is
   * pointed at or has focus.
   */
  toolbar: {
    button: 'h-7.5 px-3 py-0 text-sm font-semibold text-zinc-950 hover:bg-black/10',
    label: '@max-[20rem]:sr-only',
    rest: '@max-[28rem]:sr-only',
    hint: ATTACHMENT_LIMITS_NOTE,
  },
} as const;

interface BoardAttachButtonProps {
  /** Where it is drawn; the row under a description unless said. */
  place?: keyof typeof PLACES;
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
  place = 'row',
  needsAgreement,
  disabled,
  onAttach,
}: BoardAttachButtonProps) => {
  const input = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [asked, setAsked] = useState<File | null>(null);
  const style = place === 'toolbar' ? PLACES.toolbar : PLACES.row;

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

  const control = (
    <Button
      ref={button}
      type="button"
      variant="ghost"
      disabled={disabled}
      className={cn('gap-1.5', style.button)}
      onClick={() => input.current?.click()}
    >
      <Paperclip aria-hidden="true" className="size-4" />
      <span className={style.label}>
        Attach<span className={style.rest}> video or audio</span>
      </span>
    </Button>
  );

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
      {style.hint === null ? (
        control
      ) : (
        <Tooltip>
          <TooltipTrigger asChild>{control}</TooltipTrigger>
          <TooltipContent>{style.hint}</TooltipContent>
        </Tooltip>
      )}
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
