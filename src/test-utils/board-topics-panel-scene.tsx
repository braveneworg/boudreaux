/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { BoardComposerProvider } from '@/components/board/board-composer';
import {
  TOPIC_ID,
  boardViewerFixture,
  boardViewerStateFixture,
} from '@/components/board/board-fixtures';
import { BoardTopicsPanel } from '@/components/board/board-topics-panel';
import type { BoardView } from '@/lib/board/board-paths';
import type { BoardViewerState } from '@/lib/types/domain/board';

import { createQueryWrapper } from './create-query-wrapper';

/**
 * What the specs of the moderator's menu share: the topics column as a
 * moderator and an admin have it, and a reader's hand on the menu's button.
 *
 * Each spec file mocks `next/navigation`, the read of the topics and the
 * board's clock itself, since a mock is the file's own.
 */

/** What the read of the topics answers when there are none. */
export const NO_BOARD_TOPICS = {
  data: { pages: [{ rows: [], nextSkip: null }] },
  isError: false,
  hasNextPage: false,
  isFetchingNextPage: false,
  fetchNextPage: () => undefined,
  refetch: () => undefined,
};

/** A moderator who is not an admin, with the counts they are shown. */
export const moderatorOnBoard = (counts: Partial<BoardViewerState> = {}): BoardViewerState =>
  boardViewerStateFixture({ viewer: boardViewerFixture({ isModerator: true }), ...counts });

/** An admin, who moderates too. */
export const adminOnBoard = (): BoardViewerState =>
  boardViewerStateFixture({ viewer: boardViewerFixture({ isAdmin: true, isModerator: true }) });

/** The topics column for this reader, with one topic open and, when named, a view. */
export const renderBoardTopicsPanel = (
  viewerState: BoardViewerState | undefined,
  view: BoardView | null = null
) =>
  render(
    <BoardComposerProvider viewerState={viewerState}>
      <BoardTopicsPanel
        viewerState={viewerState}
        topicId={TOPIC_ID}
        openTopicId={TOPIC_ID}
        view={view}
        shownInOneColumn
      />
    </BoardComposerProvider>,
    { wrapper: createQueryWrapper() }
  );

/** The button that opens the moderator's menu and shuts it. */
export const boardModeratorMenuButton = (): HTMLElement =>
  screen.getByRole('button', { name: /^Moderator menu/ });

/** Press the menu's button, and answer the menu it opened. */
export const openBoardModeratorMenu = async (): Promise<HTMLElement> => {
  await userEvent.click(boardModeratorMenuButton());

  return screen.getByRole('navigation', { name: 'Moderator menu' });
};
