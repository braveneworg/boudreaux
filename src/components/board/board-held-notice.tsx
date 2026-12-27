/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { Clock } from 'lucide-react';

import { Button } from '@/components/ui/button';
import type { BoardMessageView, BoardViewer } from '@/lib/types/domain/board';

import { BOARD_ACTIONS } from './board-action-entries';
import { BoardApproveButton } from './board-approve-button';
import { BoardAttachmentPlayer } from './board-attachment-player';
import { BoardBody } from './board-body';
import { BoardConfirm } from './board-confirm';
import { useBoardAction } from './use-board-action';

interface BoardHeldNoticeProps {
  /** A message that is not public: awaiting approval, not approved, or archived. */
  message: BoardMessageView;
  viewer: BoardViewer | null;
}

/** "a link", "a link and a picture", "a link, a picture and an attachment". */
const inWords = new Intl.ListFormat('en-GB', { type: 'conjunction' });

/** What held a message, as its readers are told. */
const heldReason = ({ hasLink, attachment, pictures }: BoardMessageView): string =>
  `Has ${inWords.format([
    ...(hasLink ? ['a link'] : []),
    ...(pictures.length > 0 ? [pictures.length === 1 ? 'a picture' : 'pictures'] : []),
    ...(attachment === null ? [] : ['an attachment']),
  ])}.`;

/** What goes with a message that is removed, as the moderator is told; empty when nothing does. */
const deletedWith = ({ attachment, pictures }: BoardMessageView): string => {
  const files = [
    ...(pictures.length > 0 ? [pictures.length === 1 ? 'picture' : 'pictures'] : []),
    ...(attachment === null ? [] : ['attachment']),
  ];

  return files.length === 0 ? '' : ` Its ${inWords.format(files)} will be deleted.`;
};

/** The author a moderator may make a super user: someone else, whose message carries a file. */
const superUserFrom = (
  { author, attachment, pictures }: BoardMessageView,
  viewer: BoardViewer | null
): BoardMessageView['author'] =>
  (attachment !== null || pictures.length > 0) && author?.id !== viewer?.id ? author : null;

/** What a message is called where it is decided on: a topic's description is one too. */
const nameOf = ({ isDescription }: BoardMessageView): string =>
  isDescription ? 'description' : 'message';

/** What heads the box, by why the message is not public. */
const headingOf = ({ status }: BoardMessageView): string => {
  if (status === 'HELD') {
    return 'Awaiting approval';
  }

  return status === 'ARCHIVED' ? 'Removed by a moderator' : 'Not approved';
};

/** What the box says under a message that is not public. */
const explanationOf = (message: BoardMessageView, who: string): string => {
  if (message.status === 'HELD') {
    return `${heldReason(message)} Only ${who} and moderators can see this until a moderator approves it.`;
  }

  return message.status === 'ARCHIVED'
    ? `A moderator removed this ${nameOf(message)} from the board. Only ${who} can see it.`
    : `A moderator did not approve this ${nameOf(message)}. Only ${who} can see it.`;
};

/** Who can see a message that is not public, as its reader is told. */
const audience = ({ author }: BoardMessageView, viewer: BoardViewer | null): string =>
  author !== null && author.id === viewer?.id ? 'you' : (author?.username ?? 'its author');

/**
 * A message that is not public, in a dashed box that says who can see it.
 * One awaiting approval is seen by its author and the moderators, says what
 * held it, and shows the pictures and attachment it was posted with; a
 * moderator gets Approve and Remove under it, and each asks before it
 * decides. One a moderator did not approve, or archived, is seen by its
 * author alone, and says which.
 */
export const BoardHeldNotice = ({ message, viewer }: BoardHeldNoticeProps) => {
  const decide = useBoardAction(BOARD_ACTIONS.decide);
  const { id, status, bodyHtml, author, attachment, pictures } = message;
  const isHeld = status === 'HELD';
  const who = audience(message, viewer);

  /** Decide the message. Resolves to whether it was; a refusal has been said by then. */
  const settle = async (decision: 'APPROVED' | 'REMOVED'): Promise<boolean> =>
    (await decide.run({ messageId: id, status: decision })).success;

  return (
    <div className="bg-menu-item-yellow-100 mt-1 border-2 border-dashed border-black px-3 py-2.5">
      <p className="text-menu-item-yellow-300 m-0 inline-flex items-center gap-1.5 bg-black px-2 py-0.5 text-[13px] font-bold">
        <Clock aria-hidden="true" className="size-3.5" />
        {headingOf(message)}
      </p>
      <BoardBody html={bodyHtml} pictures={pictures} className="mt-1.5" />
      {attachment !== null && (
        <BoardAttachmentPlayer
          attachment={attachment}
          author={author?.username ?? null}
          className="mt-2"
        />
      )}
      <p className="mt-1.5 text-sm text-zinc-800">{explanationOf(message, who)}</p>
      {isHeld && viewer?.isModerator === true && (
        <div className="mt-2 flex flex-wrap gap-2">
          <BoardApproveButton
            question={`Approve this ${nameOf(message)}?`}
            disabled={decide.busy}
            messageId={id}
            superUserToBe={superUserFrom(message, viewer)}
            onApprove={() => settle('APPROVED')}
          />
          <BoardConfirm
            trigger={
              <Button
                type="button"
                variant="ghost"
                disabled={decide.busy}
                className="h-8.5 border-2 border-black bg-zinc-50 px-4 text-sm font-semibold text-zinc-950 hover:bg-zinc-200"
              >
                Remove
              </Button>
            }
            title={`Remove this ${nameOf(message)}?`}
            description={`Only ${who} will see it, marked as not approved.${deletedWith(message)}`}
            confirmLabel="Remove"
            onConfirm={async () => {
              await settle('REMOVED');
            }}
          />
        </div>
      )}
    </div>
  );
};
