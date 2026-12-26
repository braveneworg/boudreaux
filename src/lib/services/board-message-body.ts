/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { BOARD_MESSAGE_MAX } from '@/lib/constants/board';
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import {
  boardBodyHasLink,
  boardBodyText,
  boardMentionCandidates,
  sanitizeBoardBody,
} from '@/lib/utils/sanitize-board-html';

import { BoardRuleError } from './board-rules';

/** How many typed `@names` one message has looked up; the rest stay plain text. */
const MENTION_LOOKUPS = 20;

const BODY_FIELD = 'bodyHtml';
const EMPTY_MESSAGE = 'Write a message first.';
const TOO_LONG_MESSAGE = `Keep a message to ${BOARD_MESSAGE_MAX.toLocaleString('en-US')} characters.`;

/** What is kept of a message's body when it is posted. */
export interface StoredBoardBody {
  bodyHtml: string;
  bodyText: string;
  hasLink: boolean;
}

/**
 * What is stored of a body a member wrote (ADR-0032): sanitized, with the
 * mentions of usernames that exist set in bold, its text, and whether it
 * holds a link.
 *
 * @param hasPictures - Whether it holds a picture, which needs no words beside it.
 * @throws BoardRuleError `INVALID_INPUT` on the body's field when nothing is
 *   left to read, or when the text is longer than a message may be.
 */
export const storedBoardBodyOf = async (
  rawHtml: string,
  hasPictures = false
): Promise<StoredBoardBody> => {
  const candidates = boardMentionCandidates(rawHtml).slice(0, MENTION_LOOKUPS);
  const authors = await BoardMemberRepository.findAuthorsByUsernames(candidates);
  const known = new Set(authors.flatMap(({ username }) => username?.toLowerCase() ?? []));
  const bodyHtml = sanitizeBoardBody(rawHtml, known);
  const bodyText = boardBodyText(bodyHtml);

  if (bodyText === '' && !hasPictures) {
    throw new BoardRuleError('INVALID_INPUT', EMPTY_MESSAGE, BODY_FIELD);
  }

  if (bodyText.length > BOARD_MESSAGE_MAX) {
    throw new BoardRuleError('INVALID_INPUT', TOO_LONG_MESSAGE, BODY_FIELD);
  }

  return { bodyHtml, bodyText, hasLink: boardBodyHasLink(bodyHtml) };
};
