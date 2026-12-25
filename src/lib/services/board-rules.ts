/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardTakePartBar } from '@/lib/board/board-take-part';
import type { BoardTakePartBar } from '@/lib/board/board-take-part';
import { BOARD_MEMBER_REMOVED_MESSAGE } from '@/lib/constants/board';
import type { BoardViewer } from '@/lib/types/domain/board';
import { DataError } from '@/lib/types/domain/errors';

/**
 * The rules every board service shares (ADR-0032): who may take part, who
 * may moderate, and the two errors a refusal is raised as.
 */

/**
 * A board rule a write broke, naming the form field it belongs on when there
 * is one. Its message is written for the member and shown as is.
 */
export class BoardRuleError extends DataError {
  constructor(
    code: DataError['code'],
    message: string,
    public readonly field?: string
  ) {
    super(code, message);
    this.name = 'BoardRuleError';
  }
}

/**
 * Someone who is not a moderator asked for something only a moderator may
 * do. An access fact, not a data failure, so it is its own error: an action
 * answers it as `FORBIDDEN` and never says what was asked for.
 */
export class BoardForbiddenError extends Error {
  constructor() {
    super('Unauthorized');
    this.name = 'BoardForbiddenError';
  }
}

/** What a write is refused with, for what bars the member who asked for it. */
const refusedWriteMessage = (bar: BoardTakePartBar): string => {
  switch (bar) {
    case 'removed':
      return BOARD_MEMBER_REMOVED_MESSAGE;
    case 'nameless':
      return 'Choose a username on your profile before you post.';
  }
};

/**
 * Refuse a signed-in member who may read the board and not write to it.
 * Who that is has one statement, `boardTakePartBar`, which the page reads
 * too; only the words are a write's own.
 */
export const assertCanTakePart = (viewer: BoardViewer): void => {
  const bar = boardTakePartBar(viewer);
  if (bar !== null) {
    throw new BoardRuleError('INVALID_INPUT', refusedWriteMessage(bar));
  }
};

/** Refuse anyone who is not a moderator. */
export const assertModerator = ({ isModerator }: BoardViewer): void => {
  if (!isModerator) {
    throw new BoardForbiddenError();
  }
};
