/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The categories a topic of the message board can have, and the ones it
 * could have before. Client-safe, like `./board`: shared by the page, the
 * validation schemas and the services, so it carries no `'server-only'`
 * marker.
 */

/** Every category but General, under the heading the new topic form lists it by. */
export const BOARD_CATEGORY_GROUPS = [
  {
    name: 'Records',
    options: [
      { value: 'NEW_RELEASES', label: 'New Releases' },
      { value: 'REISSUES', label: 'Reissues' },
      { value: 'VINYL', label: 'Vinyl' },
      { value: 'TAPES_AND_CDS', label: 'Tapes & CDs' },
      { value: 'DOWNLOADS', label: 'Downloads' },
      { value: 'RECORD_STORES', label: 'Record Stores' },
      { value: 'CRATE_DIGGING', label: 'Crate Digging' },
    ],
  },
  {
    name: 'Label',
    options: [
      { value: 'ARTIST_NEWS', label: 'Artist News' },
      { value: 'COLLABORATIONS', label: 'Collaborations' },
      { value: 'SIDE_PROJECTS', label: 'Side Projects' },
      { value: 'LABEL_NEWS', label: 'Label News' },
      { value: 'LABEL_HISTORY', label: 'Label History' },
      { value: 'NEW_HAVEN', label: 'New Haven' },
      { value: 'MERCH', label: 'Merch' },
    ],
  },
  {
    name: 'Sound',
    options: [
      { value: 'PROGRESSIVE_HIP_HOP', label: 'Progressive Hip-Hop' },
      { value: 'INDIE_RAP', label: 'Indie Rap' },
      { value: 'UNDERGROUND_HIP_HOP', label: 'Underground Hip-Hop' },
      { value: 'INSTRUMENTALS', label: 'Instrumentals' },
      { value: 'EXPERIMENTAL', label: 'Experimental' },
      { value: 'FOLK_PUNK', label: 'Folk Punk' },
      { value: 'PUNK_ROCK', label: 'Punk Rock' },
      { value: 'ART_POP', label: 'Art Pop' },
      { value: 'ELECTRONIC', label: 'Electronic' },
    ],
  },
  {
    name: 'Making',
    options: [
      { value: 'SONGWRITING', label: 'Songwriting' },
      { value: 'LYRICS', label: 'Lyrics' },
      { value: 'BEATS', label: 'Beats' },
      { value: 'SAMPLING', label: 'Sampling' },
      { value: 'DRUMS', label: 'Drums' },
      { value: 'HOME_RECORDING', label: 'Home Recording' },
      { value: 'INSTRUMENTS', label: 'Instruments' },
    ],
  },
  {
    name: 'Live',
    options: [
      { value: 'LIVE_SHOWS', label: 'Live Shows' },
      { value: 'TOUR_DATES', label: 'Tour Dates' },
      { value: 'HOUSE_SHOWS', label: 'House Shows' },
      { value: 'FESTIVALS', label: 'Festivals' },
    ],
  },
  {
    name: 'Video and art',
    options: [
      { value: 'MUSIC_VIDEOS', label: 'Music Videos' },
      { value: 'LIVE_VIDEOS', label: 'Live Videos' },
      { value: 'ALBUM_ART', label: 'Album Art' },
      { value: 'POSTERS_AND_FLYERS', label: 'Posters & Flyers' },
      { value: 'PHOTOGRAPHY', label: 'Photography' },
      { value: 'ZINES_AND_PRINT', label: 'Zines & Print' },
    ],
  },
  {
    name: 'Talk',
    options: [
      { value: 'REVIEWS', label: 'Reviews' },
      { value: 'INTERVIEWS', label: 'Interviews' },
      { value: 'RADIO_AND_CHARTS', label: 'Radio & Charts' },
    ],
  },
] as const;

export type BoardCategory =
  'GENERAL' | (typeof BOARD_CATEGORY_GROUPS)[number]['options'][number]['value'];

/** Each category with the label its chip and its option in a new topic's list show, in display order. */
export const BOARD_CATEGORY_OPTIONS: ReadonlyArray<{ value: BoardCategory; label: string }> = [
  { value: 'GENERAL', label: 'General' },
  ...BOARD_CATEGORY_GROUPS.flatMap(({ options }) => [...options]),
];

/** Every category a topic can have. */
export const BOARD_CATEGORIES: readonly BoardCategory[] = BOARD_CATEGORY_OPTIONS.map(
  ({ value }) => value
);

/**
 * The categories taken out of the list above. A topic may still be stored
 * with one and is shown under General, so none of these names may be used
 * again (ADR-0041).
 */
export const BOARD_RETIRED_CATEGORIES = [
  'RECORDS',
  'RELEASES',
  'SHOWS',
  'GEAR',
  'WRITING',
  'ZINES',
  'ART',
  'TRADES',
  'LABEL',
] as const;

/** What a topic's category may be as it is stored, mirroring the schema's list. */
export type StoredBoardCategory = BoardCategory | (typeof BOARD_RETIRED_CATEGORIES)[number];

/** Every category a stored topic may have, which an address or an open page may still name. */
export const STORED_BOARD_CATEGORIES: readonly StoredBoardCategory[] = [
  ...BOARD_CATEGORIES,
  ...BOARD_RETIRED_CATEGORIES,
];

/** A stored or sent category read back as one of the board's, or General when it is none of them. */
export const toBoardCategory = (value: string): BoardCategory =>
  BOARD_CATEGORIES.find((category) => category === value) ?? 'GENERAL';

/** The label a category's chip shows. */
export const boardCategoryLabel = (category: BoardCategory): string =>
  BOARD_CATEGORY_OPTIONS.find(({ value }) => value === category)?.label ?? category;

/** A label or a typed term as the words it says: `Tapes & CDs` and `tapes and cds` are the same. */
const wordsOf = (text: string): string =>
  text
    .toLowerCase()
    .replaceAll('&', ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** The categories whose label contains a term someone typed, whatever its case, hyphens or `&`. */
export const boardCategoriesMatching = (term: string): BoardCategory[] => {
  const needle = wordsOf(term);

  return needle === ''
    ? []
    : BOARD_CATEGORY_OPTIONS.filter(({ label }) => wordsOf(label).includes(needle)).map(
        ({ value }) => value
      );
};
