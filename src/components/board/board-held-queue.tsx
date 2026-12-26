/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useBoardHeldQuery } from '@/hooks/queries/use-board-held-query';
import type { BoardViewerState } from '@/lib/types/domain/board';

import { BoardMessageResults } from './board-message-results';
import { boardReadOnScreen } from './board-read';
import { BoardEmptyState } from './board-states';
import { BoardViewFrame } from './board-view-frame';

interface BoardHeldQueueProps {
  /** Who is looking and their counts; `undefined` while that is loading. */
  viewerState: BoardViewerState | undefined;
  /** The topic that was open before, which the back link returns to. */
  topicId: string | null;
}

/**
 * The moderators' queue: every message held for approval, oldest first,
 * each with the topic it waits in and Approve and Remove under it. Anyone
 * else is told it is not theirs to see, and nothing is read for them.
 */
export const BoardHeldQueue = ({ viewerState, topicId }: BoardHeldQueueProps) => {
  const viewer = viewerState?.viewer ?? null;
  const isModerator = viewer?.isModerator === true;
  const read = useBoardHeldQuery({ enabled: isModerator });

  const { inPlace, line } = boardReadOnScreen({
    read,
    loading: { label: 'Loading held messages', rows: 3 },
    failed: 'Held messages did not load.',
    newOnes: 'held messages',
    // Polled every ten seconds, and read again when the board's stream says so.
    asksAgain: 'by itself',
    viewerKnown: viewerState !== undefined,
    // Nothing is read for anyone but a moderator.
    notAsked: isModerator ? undefined : (
      <p className="m-0 px-5 py-6 text-base text-zinc-950">
        Only moderators can see the messages awaiting approval.
      </p>
    ),
    rows: (messages) =>
      messages.length === 0 ? (
        <BoardEmptyState title="Nothing is awaiting approval">
          A message with a link, a picture or an attachment waits here until a moderator approves
          it.
        </BoardEmptyState>
      ) : (
        <BoardMessageResults
          messages={messages}
          viewer={viewer}
          label="Messages awaiting approval"
        />
      ),
  });

  return (
    <BoardViewFrame
      title="Awaiting approval"
      topicId={topicId}
      note="Only moderators can see these until one is approved."
      foot={line}
    >
      {inPlace}
    </BoardViewFrame>
  );
};
