/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { SelectGroup, SelectItem, SelectLabel } from '@/components/ui/select';
import { BOARD_CATEGORY_GROUPS, boardCategoryLabel } from '@/lib/constants/board-categories';
import type { BoardCategory } from '@/lib/constants/board-categories';

interface BoardCategoryOptionsProps {
  /** The categories a moderator archived, which are not offered. */
  archivedCategories: readonly BoardCategory[];
}

/**
 * What the category dropdown of a new topic lists: General, then the others
 * under their headings. A heading whose categories are all archived is left out.
 */
export const BoardCategoryOptions = ({ archivedCategories }: BoardCategoryOptionsProps) => (
  <>
    <SelectItem value="GENERAL">{boardCategoryLabel('GENERAL')}</SelectItem>
    {BOARD_CATEGORY_GROUPS.map(({ name, options }) => ({
      name,
      offered: options.filter(({ value }) => !archivedCategories.includes(value)),
    }))
      .filter(({ offered }) => offered.length > 0)
      .map(({ name, offered }) => (
        <SelectGroup key={name}>
          <SelectLabel className="font-bold">{name}</SelectLabel>
          {offered.map(({ value, label }) => (
            <SelectItem key={value} value={value}>
              {label}
            </SelectItem>
          ))}
        </SelectGroup>
      ))}
  </>
);
