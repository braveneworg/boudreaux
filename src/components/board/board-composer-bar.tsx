/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import type { ReactNode } from 'react';

import { Skeleton } from '@/components/ui/skeleton';
import { boardTakePartRefusal } from '@/lib/board/board-take-part';
import type { BoardViewerState } from '@/lib/types/domain/board';
import { cn } from '@/lib/utils';

import { BoardAttachButton, boardAttachIsOffered } from './board-attach-button';
import { BoardAttachmentRow } from './board-attachment-row';
import { useBoardComposerAttachment, useBoardComposerField } from './board-composer';
import { BoardComposerLifted } from './board-composer-lift';
import { BoardEditor } from './board-editor';
import { BoardTakePartNotice } from './board-take-part-notice';

interface OpenTopic {
  id: string;
  title: string;
}

interface BoardComposerBarProps {
  /** Who is looking; `undefined` while that is loading. */
  viewerState: BoardViewerState | undefined;
  /** The topic on screen, which a message goes to; `null` when none is. */
  topic: OpenTopic | null;
  /** The usernames the mention button offers. */
  mentionNames: string[];
  className?: string;
}

type TopicFieldProps = Pick<BoardComposerBarProps, 'mentionNames'> & { topic: OpenTopic };

/**
 * The field for a message of the open topic's own. A member who can attach
 * video and audio (ADR-0034) has the button that picks a file at the right
 * end of its toolbar, and the attachment row under it once there is a file
 * or an error to speak of. All of them show what the composer holds: the
 * words written for this topic, and the member's draft attachment or the
 * file on its way to becoming one. On a desktop the whole of it lifts over
 * the messages while it is written in.
 */
const TopicField = ({ topic, mentionNames }: TopicFieldProps) => {
  const field = useBoardComposerField({ topicId: topic.id, parentId: null });
  const attachment = useBoardComposerAttachment();
  const label = `Message ${topic.title}`;
  // A member holds one draft at a time: the button gives way to whatever is attached.
  const attachButton =
    attachment !== null && boardAttachIsOffered(attachment) ? (
      <BoardAttachButton
        place="toolbar"
        needsAgreement={attachment.state?.agreed === false}
        disabled={attachment.state === undefined}
        onAttach={attachment.attach}
      />
    ) : undefined;

  return (
    <BoardComposerLifted field={field}>
      <BoardEditor
        variant="composer"
        label={label}
        placeholder={label}
        sendLabel="Send"
        mentionNames={mentionNames}
        field={field}
        toolbarEnd={attachButton}
        below={attachment === null ? undefined : <BoardAttachmentRow attachment={attachment} />}
      />
    </BoardComposerLifted>
  );
};

/**
 * The bar under the board where a message for the open topic is written.
 * A reader who cannot take part is told why in its place, with the link
 * that puts it right; a member with no topic open is told to open one.
 */
export const BoardComposerBar = ({
  viewerState,
  topic,
  mentionNames,
  className,
}: BoardComposerBarProps) => {
  const refusal = viewerState === undefined ? null : boardTakePartRefusal(viewerState.viewer);

  const content = (): ReactNode => {
    if (viewerState === undefined) {
      return <Skeleton aria-hidden="true" className="h-14 rounded-none bg-black/10" />;
    }

    if (refusal !== null) {
      return <BoardTakePartNotice refusal={refusal} className="py-3.5" />;
    }

    if (topic === null) {
      return <p className="m-0 py-3.5 text-base text-zinc-950">Open a topic to write in it.</p>;
    }

    // Keyed by the topic: each topic gets an editor of its own, which starts
    // with what the composer holds for it.
    return <TopicField key={topic.id} topic={topic} mentionNames={mentionNames} />;
  };

  return (
    <footer
      className={cn(
        'bg-menu-item-tan-200 border-t-2 border-black px-4 pt-3 pb-3.5 md:px-7',
        className
      )}
    >
      {content()}
    </footer>
  );
};
