/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useEffect, useEffectEvent, useState } from 'react';
import type { ReactNode } from 'react';

import { useBoardAnnouncementsQuery } from '@/hooks/queries/use-board-announcements-query';
import { boardHref } from '@/lib/board/board-paths';
import type { BoardAnnouncement, BoardViewerState } from '@/lib/types/domain/board';

import { BoardEmptyState, BoardErrorState, BoardLoadingRows } from './board-states';
import { BoardTakePartNotice } from './board-take-part-notice';
import { BoardTime } from './board-time';
import { BoardViewFrame } from './board-view-frame';
import { useBoardActions } from './use-board-actions';

interface BoardAnnouncementsViewProps {
  /** Who is looking and their counts; `undefined` while that is loading. */
  viewerState: BoardViewerState | undefined;
  /** The topic that was open before, which the back link returns to. */
  topicId: string | null;
}

const SIGN_IN = {
  message: 'Sign in to read the announcements.',
  href: `/signin?callbackUrl=${encodeURIComponent(boardHref({ view: 'announcements' }))}`,
  linkLabel: 'Sign in',
};

interface AnnouncementListProps {
  announcements: BoardAnnouncement[];
  /** The ones that were new when the view was opened. */
  newIds: ReadonlySet<string>;
}

const AnnouncementList = ({ announcements, newIds }: AnnouncementListProps) => (
  <ol className="m-0 list-none p-0">
    {announcements.map(({ id, message, sentAt }) => (
      <li key={id} className="border-b border-black px-5 py-4">
        <p className="m-0 flex flex-wrap items-center gap-2 text-[13px] text-zinc-700">
          <BoardTime iso={sentAt} />
          {newIds.has(id) && (
            <span className="text-menu-item-yellow-300 bg-black px-1.5 py-px font-bold">New</span>
          )}
        </p>
        <p className="mt-1 mb-0 max-w-[66ch] text-base whitespace-pre-line text-zinc-950">
          {message}
        </p>
      </li>
    ))}
  </ol>
);

/**
 * What the label has announced, newest first, read-only: every announcement
 * an admin sends by text message is listed here too. Opening the view
 * records that the reader has seen them, which clears their unread count;
 * the ones that were new stay marked for as long as the view is open.
 */
export const BoardAnnouncementsView = ({ viewerState, topicId }: BoardAnnouncementsViewProps) => {
  const { markAnnouncementsRead } = useBoardActions();
  const isSignedIn = viewerState !== undefined && viewerState.viewer !== null;
  const { data, isPending, isError, refetch } = useBoardAnnouncementsQuery({ enabled: isSignedIn });
  // What was new when the view opened. Kept: recording the visit answers
  // every announcement as read, and the marks would vanish under the reader.
  const [newIds, setNewIds] = useState<ReadonlySet<string> | null>(null);
  if (newIds === null && data !== undefined) {
    setNewIds(new Set(data.filter(({ unread }) => unread).map(({ id }) => id)));
  }

  const recordVisit = useEffectEvent(() => void markAnnouncementsRead());
  const hasUnread = data !== undefined && (viewerState?.unreadAnnouncements ?? 0) > 0;
  useEffect(() => {
    if (hasUnread) {
      recordVisit();
    }
  }, [hasUnread]);

  const body = (): ReactNode => {
    if (viewerState === undefined || (isSignedIn && isPending)) {
      return <BoardLoadingRows label="Loading announcements" rows={3} />;
    }

    if (!isSignedIn) {
      return <BoardTakePartNotice refusal={SIGN_IN} className="px-5 py-6" />;
    }

    if (data === undefined || isError) {
      return (
        <BoardErrorState message="Announcements did not load." onRetry={() => void refetch()} />
      );
    }

    return data.length === 0 ? (
      <BoardEmptyState title="No announcements yet">
        When the label sends one, it shows up here.
      </BoardEmptyState>
    ) : (
      <AnnouncementList announcements={data} newIds={newIds ?? new Set()} />
    );
  };

  return (
    <BoardViewFrame title="Announcements" topicId={topicId} note="News from the label.">
      {body()}
    </BoardViewFrame>
  );
};
