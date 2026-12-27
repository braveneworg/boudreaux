/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import {
  BOARD_DESCRIPTION_MAX,
  BOARD_DESCRIPTION_TOO_LONG,
  BOARD_MESSAGE_MAX,
} from '@/lib/constants/board';
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { boardBodyText } from '@/lib/utils/board-body-text';
import {
  boardBodyHasLink,
  boardMentionCandidates,
  sanitizeBoardBody,
} from '@/lib/utils/sanitize-board-html';

import { BoardRuleError } from './board-rules';

/** How many typed `@names` one message has looked up; the rest stay plain text. */
const MENTION_LOOKUPS = 20;

/** What one kind of body may be, and what its author is told when it is not. */
export interface BoardBodyRules {
  /** What it is, as its author is told when a word of it is blocked. */
  name: string;
  /** The form field a refusal is shown on. */
  field: string;
  /** The longest its text may be. */
  max: number;
  tooLong: string;
  /** Said when it has neither words nor a picture; `null` where it may have neither. */
  empty: string | null;
}

/** A message in a topic, or a reply. */
export const MESSAGE_BODY: BoardBodyRules = {
  name: 'Your message',
  field: 'bodyHtml',
  max: BOARD_MESSAGE_MAX,
  tooLong: `Keep a message to ${BOARD_MESSAGE_MAX.toLocaleString('en-US')} characters.`,
  empty: 'Write a message first.',
};

/** What a topic is started with: optional, so it may be a file and no words. */
export const DESCRIPTION_BODY: BoardBodyRules = {
  name: 'The description',
  field: 'description',
  max: BOARD_DESCRIPTION_MAX,
  tooLong: BOARD_DESCRIPTION_TOO_LONG,
  empty: null,
};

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
 * @param rules - What a body of its kind may be.
 * @throws BoardRuleError `INVALID_INPUT` on the body's field when it breaks
 *   one of its rules.
 */
export const storedBoardBodyOf = async (
  rawHtml: string,
  hasPictures: boolean,
  { field, max, tooLong, empty }: BoardBodyRules
): Promise<StoredBoardBody> => {
  const candidates = boardMentionCandidates(rawHtml).slice(0, MENTION_LOOKUPS);
  const authors = await BoardMemberRepository.findAuthorsByUsernames(candidates);
  const known = new Set(authors.flatMap(({ username }) => username?.toLowerCase() ?? []));
  const bodyHtml = sanitizeBoardBody(rawHtml, known);
  const bodyText = boardBodyText(bodyHtml);

  if (empty !== null && bodyText === '' && !hasPictures) {
    throw new BoardRuleError('INVALID_INPUT', empty, field);
  }

  if (bodyText.length > max) {
    throw new BoardRuleError('INVALID_INPUT', tooLong, field);
  }

  return { bodyHtml, bodyText, hasLink: boardBodyHasLink(bodyHtml) };
};
