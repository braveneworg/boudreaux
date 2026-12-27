/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { boardCategoryLabel } from '@/lib/constants/board-categories';
import type { BoardCategory } from '@/lib/constants/board-categories';
import { BoardArchiveRepository } from '@/lib/repositories/board-archive-repository';

import { BoardRuleError } from './board-rules';

const tagRefusal = (tag: string): string =>
  `The tag “${tag}” can’t be used any more. Take it out, then try again.`;

const categoryRefusal = (category: BoardCategory): string =>
  `The category ${boardCategoryLabel(category)} can’t be used any more. Choose another.`;

/**
 * Refuse a new topic a tag or a category that a moderator archived.
 *
 * @param tags - The tags as they would be stored.
 * @throws BoardRuleError `INVALID_INPUT`, in words for the member, naming
 *   the first one that is archived and its field.
 */
export const assertPicksInUse = async (
  tags: readonly string[],
  category: BoardCategory
): Promise<void> => {
  const archived = await BoardArchiveRepository.findArchivedPicks();
  if (archived.categories.includes(category)) {
    throw new BoardRuleError('INVALID_INPUT', categoryRefusal(category), 'category');
  }

  const tag = tags.find((named) => archived.tags.includes(named));
  if (tag !== undefined) {
    throw new BoardRuleError('INVALID_INPUT', tagRefusal(tag), 'tags');
  }
};
