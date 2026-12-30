/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  BOARD_CATEGORY_GROUPS,
  boardCategoriesMatching,
  boardCategoryLabel,
} from '@/lib/constants/board-categories';
import type { BoardCategory } from '@/lib/constants/board-categories';

/** One category as the list of a new topic shows it. */
interface BoardCategoryOption {
  value: BoardCategory;
  label: string;
}

/** A heading of the list and the categories under it; General stands under none. */
interface BoardCategoryGroup {
  heading: string | null;
  options: BoardCategoryOption[];
}

/** What the list of a new topic shows. */
export interface BoardCategoryOffer {
  /** General first, then the others under their headings, in the board's order. */
  groups: BoardCategoryGroup[];
  /** Whether categories that would be listed too are past the limit. */
  hasMore: boolean;
}

interface BoardCategoryOfferQuery {
  /** The categories a moderator archived, which are not offered. */
  archivedCategories: readonly BoardCategory[];
  /** What the member typed to find a category; empty for all of them. */
  term: string;
  /** The most categories to list. */
  limit: number;
}

/** A category with the heading it is listed under; `null` for General, which has none. */
interface CategoryUnderHeading extends BoardCategoryOption {
  heading: string | null;
}

/** Every category the board has, in the order the list shows them. */
const CATEGORIES_UNDER_HEADINGS: readonly CategoryUnderHeading[] = [
  { heading: null, value: 'GENERAL', label: boardCategoryLabel('GENERAL') },
  ...BOARD_CATEGORY_GROUPS.flatMap(({ name, options }) =>
    options.map(({ value, label }) => ({ heading: name, value, label }))
  ),
];

/** Categories in the list's order, each run of them under the heading they share. */
const underHeadings = (listed: readonly CategoryUnderHeading[]): BoardCategoryGroup[] =>
  [...new Set(listed.map(({ heading }) => heading))].map((heading) => ({
    heading,
    options: listed
      .filter((category) => category.heading === heading)
      .map(({ value, label }) => ({ value, label })),
  }));

/**
 * The categories a new topic may be given, as its list shows them: the ones
 * no moderator archived, narrowed to those a typed term finds, and no more
 * of them than the limit. The term is read as the board's search reads one
 * (`boardCategoriesMatching`), so `tapes and cds` finds Tapes & CDs.
 */
export const boardCategoryOffer = ({
  archivedCategories,
  term,
  limit,
}: BoardCategoryOfferQuery): BoardCategoryOffer => {
  const found = term.trim() === '' ? null : boardCategoriesMatching(term);
  const offered = CATEGORIES_UNDER_HEADINGS.filter(
    ({ value }) => !archivedCategories.includes(value) && (found === null || found.includes(value))
  );

  return { groups: underHeadings(offered.slice(0, limit)), hasMore: offered.length > limit };
};

interface BoardCategoryPlaceQuery {
  /** The categories a moderator archived, which are not offered. */
  archivedCategories: readonly BoardCategory[];
  /** The category to find in the list. */
  category: BoardCategory;
}

/**
 * Where a category stands in the list while nothing is typed, counted from
 * one at General; zero for a category the list does not offer. A list
 * opened on the category a topic has shows that many at the least.
 */
export const boardCategoryPlace = ({
  archivedCategories,
  category,
}: BoardCategoryPlaceQuery): number =>
  CATEGORIES_UNDER_HEADINGS.filter(({ value }) => !archivedCategories.includes(value)).findIndex(
    ({ value }) => value === category
  ) + 1;
