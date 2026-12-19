/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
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

const REMOVED_MESSAGE = 'You were removed from the message board. You can still read it.';
const NAMELESS_MESSAGE = 'Choose a username on your profile before you post.';

/**
 * Refuse a signed-in member who may read the board and not write to it:
 * one a moderator removed, or one with no username for their messages to
 * carry.
 */
export const assertCanTakePart = ({ isRemoved, username }: BoardViewer): void => {
  if (isRemoved) {
    throw new BoardRuleError('INVALID_INPUT', REMOVED_MESSAGE);
  }

  if (username === null) {
    throw new BoardRuleError('INVALID_INPUT', NAMELESS_MESSAGE);
  }
};

/** Refuse anyone who is not a moderator. */
export const assertModerator = ({ isModerator }: BoardViewer): void => {
  if (!isModerator) {
    throw new BoardForbiddenError();
  }
};
