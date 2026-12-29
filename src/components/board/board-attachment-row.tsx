/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { Button } from '@/components/ui/button';
import { ATTACHMENT_LIMITS_NOTE } from '@/lib/constants/board-attachments';
import type { BoardDraftAttachment } from '@/lib/types/domain/board-attachment';
import { cn } from '@/lib/utils';

import { BoardAttachButton, boardAttachIsOffered } from './board-attach-button';
import { COMPOSER_CELL } from './board-editor';

import type { BoardComposerAttachment } from './board-composer';
import type { BoardWriting } from './board-writing';
import type { BoardUploadInFlight } from './use-board-attachment-upload';

const READ_FAILED = 'Your attachment could not be read.';
const SMALL_BUTTON =
  'h-8.5 border-2 border-black bg-zinc-50 px-3 text-sm font-semibold text-zinc-950 hover:bg-zinc-200';
// A file name with no space in it breaks anywhere, so it never runs under Send.
const CONTROLS = 'flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 wrap-anywhere';

/** How the row says what the file goes with. */
interface RowWords {
  goesWith: string;
  held: string;
  goesWithout: string;
}

/** What the row says, and the classes of its parts. */
interface RowKind extends RowWords {
  /** Whether the row has the button that attaches; a message's is in its editor's toolbar. */
  hasButton: boolean;
  row: string;
  controls: string;
  line: string;
}

/** The row under a message. */
const WITH_A_MESSAGE: RowKind = {
  goesWith: 'your next message',
  held: 'A moderator will look at the message before anyone else can see it.',
  goesWithout: 'A message you post before it is ready goes without it.',
  // Where one column fits, the row is no box of its own: its parts are cells
  // of the composer's grid.
  row: 'contents text-sm text-zinc-950 md:flex md:basis-full md:flex-wrap md:items-center md:gap-x-3 md:gap-y-1.5',
  hasButton: false,
  controls: cn(COMPOSER_CELL.besideSend, CONTROLS),
  line: COMPOSER_CELL.ownRow,
};

/** The row under the description of a topic being started, in its dialog: one part under another. */
const WITH_A_TOPIC: RowKind = {
  goesWith: 'this topic',
  held: 'A moderator will look at the description before anyone else can see it.',
  goesWithout: 'A topic you create before it is ready starts without it.',
  hasButton: true,
  row: 'grid gap-y-1.5 text-sm text-zinc-950',
  controls: CONTROLS,
  line: '',
};

interface BoardAttachmentRowProps {
  /** What the file is posted with; a message unless said. */
  writing?: BoardWriting;
  /**
   * What the composer holds for the member: their draft attachment, the
   * file on its way, and what can be done with them.
   */
  attachment: BoardComposerAttachment;
}

/**
 * A file on its way: how much has been sent, and the way to stop it. One
 * the member cancelled says so until the composer has finished with it,
 * which may be after its removal as a draft attachment.
 */
const Uploading = ({
  upload: { fileName, fraction, cancelled },
  words,
  onCancel,
}: {
  words: RowWords;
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
      <span>{words.goesWithout}</span>
    </>
  );

interface DraftStatusProps {
  draft: BoardDraftAttachment;
  isHeld: boolean;
  words: RowWords;
}

/** Where the member's draft stands, in words. A failed one says why, as an alert. */
const DraftStatus = ({ draft, isHeld, words }: DraftStatusProps) => {
  const { fileName, state, error, progress } = draft;
  if (state === 'failed') {
    return <span role="alert">{`${fileName}: ${error ?? 'It could not be processed.'}`}</span>;
  }

  if (state === 'processing') {
    const percent = progress?.percent;

    return (
      <span role="status">
        {percent === undefined ? `Processing ${fileName}.` : `Processing ${fileName}: ${percent}%.`}
        {` ${words.goesWithout}`}
      </span>
    );
  }

  return (
    <span role="status">
      {`${fileName} will be posted with ${words.goesWith}.`}
      {isHeld && ` ${words.held}`}
    </span>
  );
};

interface AttachStandInProps {
  /** One no file can be picked for: `boardAttachIsOffered` says no of it. */
  attachment: BoardComposerAttachment;
  words: RowWords;
}

/**
 * What stands in for the button that attaches, while no file can be picked:
 * the file on its way, the draft with the way to remove it, or that the
 * draft could not be read, with the way to read it again.
 */
const AttachStandIn = ({
  attachment: { state, readAgain, onItsWay, isHeld, removing, cancel, remove },
  words,
}: AttachStandInProps) => {
  const draft = state?.draft ?? null;
  if (onItsWay !== null) {
    return <Uploading words={words} upload={onItsWay} onCancel={cancel} />;
  }

  if (draft !== null) {
    return (
      <>
        <DraftStatus draft={draft} isHeld={isHeld} words={words} />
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
      </>
    );
  }

  return (
    <>
      <span role="alert">{READ_FAILED}</span>
      <Button type="button" variant="ghost" className={SMALL_BUTTON} onClick={readAgain}>
        Try again
      </Button>
    </>
  );
};

interface RowControlsProps {
  kind: RowKind;
  attachment: BoardComposerAttachment;
}

/** The button that picks a file, with how large one can be, or what stands in for it. */
const RowControls = ({ kind, attachment }: RowControlsProps) => {
  const { state, attach } = attachment;
  const isOffered = boardAttachIsOffered(attachment);

  return (
    <>
      <div className={kind.controls}>
        {isOffered ? (
          <BoardAttachButton
            needsAgreement={state?.agreed === false}
            disabled={state === undefined}
            onAttach={attach}
          />
        ) : (
          <AttachStandIn attachment={attachment} words={kind} />
        )}
      </div>
      {isOffered && <span className="text-zinc-800">{ATTACHMENT_LIMITS_NOTE}</span>}
    </>
  );
};

/**
 * The row under the composer of a member who can attach (ADR-0034), and
 * under the description of a topic they start: the file on its way, or the
 * draft that goes with what they post next. With neither, a description's
 * row has the button that picks one and says how large a file can be. A
 * message's button is in its editor's toolbar and says that itself, so its
 * row is then drawn only for an error. A member holds one draft at a time,
 * so the button gives way to whatever is attached.
 *
 * A file goes with a message only once it is ready, and the row says so
 * while it is not. A draft can be removed at any time, while it is still
 * being re-encoded too. One that could not be read is said to be, with a
 * way to read it again: nothing can be attached until the row knows whether
 * one is waiting.
 *
 * It holds nothing of its own. The file on its way is the member's and not
 * the open topic's, so the composer hands it to whichever bar is on screen.
 */
export const BoardAttachmentRow = ({
  writing = 'message',
  attachment,
}: BoardAttachmentRowProps) => {
  const { error } = attachment;
  const kind = writing === 'description' ? WITH_A_TOPIC : WITH_A_MESSAGE;
  const hasControls = kind.hasButton || !boardAttachIsOffered(attachment);
  // From `md` up the row is a box, and an empty one would still take a line and the gap over it.
  if (!hasControls && error === null) {
    return null;
  }

  return (
    <div data-board-flip="move" className={kind.row}>
      {hasControls && <RowControls kind={kind} attachment={attachment} />}
      {error !== null && (
        <p role="alert" className={cn(kind.line, 'm-0 basis-full font-semibold')}>
          {error}
        </p>
      )}
    </div>
  );
};
