/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import type { useBoardRepliesQuery } from '@/hooks/queries/use-board-replies-query';
import { boardTakePartRefusal } from '@/lib/board/board-take-part';
import { BOARD_REPLY_LIMIT } from '@/lib/constants/board';
import type { BoardMessageView, BoardViewer } from '@/lib/types/domain/board';

import { useBoardComposerField } from './board-composer';
import { BoardEditor } from './board-editor';
import { BoardMessage } from './board-message';
import { boardReadOnScreen } from './board-read';
import { BoardTakePartNotice } from './board-take-part-notice';
import { useBoardReplyArrivals } from './use-board-reply-arrivals';

interface BoardThreadProps {
  /** The message the thread is under. */
  parent: BoardMessageView;
  viewer: BoardViewer | null;
  /** The usernames the reply field's mention button offers. */
  mentionNames: string[];
  /**
   * The read of the thread's replies. The message makes it, since it opens
   * the thread once they are read.
   */
  repliesQuery: Pick<
    ReturnType<typeof useBoardRepliesQuery>,
    'data' | 'isPending' | 'isError' | 'isFetching' | 'refetch'
  >;
}

type ReplyFieldProps = Omit<BoardThreadProps, 'repliesQuery'> & { replyCount: number };

/** Who a thread answers, as its labels name them. */
const answered = ({ author }: BoardMessageView): string => `@${author?.username ?? 'member'}`;

/**
 * Where a reply is written, or the reason one cannot be. What is written is
 * the composer's, and stays with the thread while it is shut.
 */
const ReplyField = ({ parent, viewer, mentionNames, replyCount }: ReplyFieldProps) => {
  const field = useBoardComposerField({ topicId: parent.topicId, parentId: parent.id });
  const refusal = boardTakePartRefusal(viewer);
  const to = `Reply to ${answered(parent)}`;

  if (replyCount >= BOARD_REPLY_LIMIT) {
    return (
      <p className="m-0 text-[15px] text-zinc-800">
        This thread is full. Post a new message to keep the conversation going.
      </p>
    );
  }

  return refusal === null ? (
    <BoardEditor
      variant="reply"
      label={to}
      placeholder={to}
      sendLabel="Reply"
      mentionNames={mentionNames}
      field={field}
    />
  ) : (
    <BoardTakePartNotice refusal={refusal} className="text-[15px]" />
  );
};

/**
 * The replies under one message, oldest first, with the field for a new
 * one. Threads are one level deep: a reply is answered by another reply in
 * the same thread. It opens with its replies read, or failed to load. What
 * their read shows while they are asked for again, when it failed, and when
 * a later read fails is `boardReadOnScreen`'s to decide. A thread is not a
 * pane and does not scroll on its own, so its line sits in it, between the
 * replies and the field.
 */
export const BoardThread = ({ parent, viewer, mentionNames, repliesQuery }: BoardThreadProps) => {
  const { data, isPending } = repliesQuery;
  const threadRef = useBoardReplyArrivals(parent.id, data);
  // Only a public message takes replies: one hidden with its author keeps the ones it has.
  const takesReplies = parent.status === 'APPROVED' && !parent.hidden;
  const { inPlace, line } = boardReadOnScreen({
    read: repliesQuery,
    loading: { label: 'Loading replies', rows: 1 },
    failed: 'Replies did not load.',
    newOnes: 'replies',
    // Polled every ten seconds while the thread is open, and read again when the board's stream says so.
    asksAgain: 'by itself',
    className: 'p-0',
    // Boxed: it has no pane's edge to sit against.
    lineClassName: 'border px-3',
    // A thread nobody has answered shows the field alone.
    rows: (replies) =>
      replies.length > 0 && (
        <ol className="list-none space-y-3 p-0">
          {replies.map((reply) => (
            <li key={reply.id} data-board-reply={reply.id}>
              <BoardMessage message={reply} viewer={viewer} variant="reply" />
            </li>
          ))}
        </ol>
      ),
  });

  return (
    // Named: its Reply button sends, the one above it opened the thread.
    <div
      ref={threadRef}
      role="group"
      aria-label={`Replies to ${answered(parent)}`}
      className="mt-2.5 space-y-3 border-l-4 border-black pl-3.5"
    >
      {inPlace}
      {line}
      {/* A reply can be written whether or not the replies loaded, but not while they are asked for. */}
      {takesReplies && !isPending && (
        <ReplyField
          parent={parent}
          viewer={viewer}
          mentionNames={mentionNames}
          replyCount={data?.length ?? 0}
        />
      )}
    </div>
  );
};
