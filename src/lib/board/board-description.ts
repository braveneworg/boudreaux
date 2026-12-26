/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { BoardTopicView } from '@/lib/types/domain/board';

/** As many lines of words as fit in a header that stays over the messages. */
const BRIEF_LINES = 4;

/**
 * Whether what a topic is for is brief enough to be read in its header,
 * which stays over the messages in a roomy window: public words alone, in a
 * few paragraphs. One with pictures, with video or audio, or that waits for a
 * moderator goes under the header, or it would cover them.
 */
export const isBriefBoardDescription = ({
  descriptionMessage,
}: Pick<BoardTopicView, 'descriptionMessage'>): boolean => {
  if (descriptionMessage === null) {
    return true;
  }

  const { status, pictures, attachment, bodyHtml } = descriptionMessage;
  const lines = bodyHtml.match(/<(?:p|br)\b/g) ?? [];

  return (
    status === 'APPROVED' &&
    pictures.length === 0 &&
    attachment === null &&
    lines.length <= BRIEF_LINES
  );
};
