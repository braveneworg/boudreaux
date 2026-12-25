/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { ATTACHMENT_LIMITS_NOTE } from '@/lib/constants/board-attachments';
import type { BoardDraftAttachment } from '@/lib/types/domain/board-attachment';
import { cn } from '@/lib/utils';

import { BoardAttachButton } from './board-attach-button';
import { COMPOSER_CELL } from './board-editor';

import type { BoardComposerAttachment } from './board-composer';
import type { BoardUploadInFlight } from './use-board-attachment-upload';

const HELD_NOTE = 'A moderator will look at the message before anyone else can see it.';
const GOES_WITHOUT = 'A message you post before it is ready goes without it.';
const READ_FAILED = 'Your attachment could not be read.';
const SMALL_BUTTON =
  'h-8.5 border-2 border-black bg-zinc-50 px-3 text-sm font-semibold text-zinc-950 hover:bg-zinc-200';
// Where one column fits, the row is no box of its own: its parts are cells
// of the composer's grid. A file name with no space in it breaks anywhere, so
// it never runs under Send.
const ROW =
  'contents text-sm text-zinc-950 md:flex md:basis-full md:flex-wrap md:items-center md:gap-x-3 md:gap-y-1.5';
const CONTROLS = cn(
  COMPOSER_CELL.besideSend,
  'flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 wrap-anywhere'
);

interface BoardAttachmentRowProps {
  /**
   * What the composer holds for the member: their draft attachment, the
   * file on its way, and what can be done with them.
   */
  attachment: BoardComposerAttachment;
}

/**
 * A file on its way: how much has been sent, and the way to stop it. One
 * the member cancelled says so until its steps have ended, which may be
 * after it was removed as a draft.
 */
const Uploading = ({
  upload: { fileName, fraction, cancelled },
  onCancel,
}: {
  upload: BoardUploadInFlight;
  onCancel: () => void;
}) =>
  cancelled ? (
    <span role="status">{`Cancelling the upload of ${fileName}.`}</span>
  ) : (
    <>
      <span>{`Uploading ${fileName}`}</span>
      <progress aria-label="Uploaded" max={1} value={fraction} className="h-2 w-32" />
      <span aria-hidden="true">{`${Math.round(fraction * 100)}%`}</span>
      <Button type="button" variant="ghost" className={SMALL_BUTTON} onClick={onCancel}>
        Cancel upload
      </Button>
      <span>{GOES_WITHOUT}</span>
    </>
  );

/** Where the member's draft stands, in words. A failed one says why, as an alert. */
const DraftStatus = ({ draft, isHeld }: { draft: BoardDraftAttachment; isHeld: boolean }) => {
  const { fileName, state, error, progress } = draft;
  if (state === 'failed') {
    return <span role="alert">{`${fileName}: ${error ?? 'It could not be processed.'}`}</span>;
  }

  if (state === 'processing') {
    const percent = progress?.percent;

    return (
      <span role="status">
        {percent === undefined ? `Processing ${fileName}.` : `Processing ${fileName}: ${percent}%.`}
        {` ${GOES_WITHOUT}`}
      </span>
    );
  }

  return (
    <span role="status">
      {`${fileName} will be posted with your next message.`}
      {isHeld && ` ${HELD_NOTE}`}
    </span>
  );
};

/**
 * The row under the composer of a member who can attach (ADR-0034): the
 * button that picks a file, the file on its way, or the draft that goes with
 * their next message. A member holds one draft at a time, so the button
 * gives way to whatever is attached.
 *
 * A file goes with a message only once it is ready, and the row says so
 * while it is not. A draft can be removed once its re-encode has settled.
 * A draft that could not be read is said to be, with a way to read it again:
 * nothing can be attached until the row knows whether one is waiting.
 *
 * It holds nothing of its own. The file on its way is the member's and not
 * the open topic's, so the composer hands it to whichever bar is on screen.
 */
export const BoardAttachmentRow = ({
  attachment: {
    state,
    readFailed,
    readAgain,
    onItsWay,
    error,
    isHeld,
    removing,
    attach,
    cancel,
    remove,
  },
}: BoardAttachmentRowProps) => {
  const draft = state?.draft ?? null;

  /** What stands in for the button that attaches, or `null` when it shows. */
  const status = (): ReactNode => {
    if (onItsWay !== null) {
      return <Uploading upload={onItsWay} onCancel={cancel} />;
    }

    if (draft !== null) {
      return (
        <>
          <DraftStatus draft={draft} isHeld={isHeld} />
          {draft.state !== 'processing' && (
            <Button
              type="button"
              variant="ghost"
              disabled={removing}
              aria-label={`Remove ${draft.fileName}`}
              className={SMALL_BUTTON}
              onClick={remove}
            >
              Remove
            </Button>
          )}
        </>
      );
    }

    if (state === undefined && readFailed) {
      return (
        <>
          <span role="alert">{READ_FAILED}</span>
          <Button type="button" variant="ghost" className={SMALL_BUTTON} onClick={readAgain}>
            Try again
          </Button>
        </>
      );
    }

    return null;
  };

  const shown = status();

  return (
    <div className={ROW}>
      <div className={CONTROLS}>
        {shown ?? (
          <BoardAttachButton
            needsAgreement={state?.agreed === false}
            disabled={state === undefined}
            onAttach={attach}
          />
        )}
      </div>
      {shown === null && (
        <span className={cn(COMPOSER_CELL.ownRow, 'text-zinc-800')}>{ATTACHMENT_LIMITS_NOTE}</span>
      )}
      {error !== null && (
        <p role="alert" className={cn(COMPOSER_CELL.ownRow, 'm-0 basis-full font-semibold')}>
          {error}
        </p>
      )}
    </div>
  );
};
