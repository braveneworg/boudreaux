/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardTakePartWriteRefusal } from '@/lib/board/board-take-part';
import type { BoardViewer } from '@/lib/types/domain/board';
import { DataError } from '@/lib/types/domain/errors';

/**
 * Rules shared across the board (ADR-0032, ADR-0034): who may take part,
 * who may moderate, which message is held, and the errors a refusal is
 * raised as.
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
 * What a member wrote holds a word the language filter blocks. A broken rule
 * like any other, told apart so the page can warn them in a dialog.
 */
export class BoardLanguageError extends BoardRuleError {
  constructor(message: string, field: string) {
    super('INVALID_INPUT', message, field);
    this.name = 'BoardLanguageError';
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

/**
 * Refuse a signed-in user who may read the board and not write to it. Who
 * that is, and in what words, is `boardTakePartWriteRefusal`'s to say: the
 * page reads the same rule before they write.
 */
export const assertCanTakePart = (viewer: BoardViewer): void => {
  const refusal = boardTakePartWriteRefusal(viewer);
  if (refusal !== null) {
    throw new BoardRuleError('INVALID_INPUT', refusal);
  }
};

/** Refuse anyone who is not a moderator. */
export const assertModerator = ({ isModerator }: BoardViewer): void => {
  if (!isModerator) {
    throw new BoardForbiddenError();
  }
};

/**
 * Whether a message waits for a moderator: one with a link that no moderator
 * wrote, and one with an attachment or a picture whose author does not post
 * media freely.
 */
export const isBoardMessageHeld = (
  { isModerator, attaches }: BoardViewer,
  hasLink: boolean,
  hasMedia: boolean
): boolean => (hasLink && !isModerator) || (hasMedia && attaches !== 'freely');
