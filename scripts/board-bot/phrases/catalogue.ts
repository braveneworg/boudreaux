/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What the site showed of the label on 2026-12-27, read from its public
 * pages: the only facts about real artists a bot's words may hold. Each has
 * the day it was out by, so that no message is dated before what it is about.
 */

const SITE = 'https://fakefourrecords.com';
const DAY_MS = 24 * 60 * 60 * 1000;

interface Artist {
  name: string;
  slug: string;
}

/** A record or a video. */
export interface CatalogueEntry {
  name: string;
  /** Whose it is, as the site credits it. */
  by: string;
  /** The page of the site that shows it. */
  link: string;
  /** The day it was out by, `YYYY-MM-DD`. */
  outBy: string;
}

export const ARTISTS: readonly Artist[] = [
  { name: 'Ceschi', slug: 'ceschi' },
  { name: 'Chris Conde', slug: 'chris-conde' },
  { name: 'David Ramos', slug: 'david-ramos' },
  { name: 'Factor Chandelier', slug: 'factor-chandelier' },
  { name: 'Gregory Pepper & His Problems', slug: 'gregory-pepper-his-problems' },
  { name: 'Myles Bullen', slug: 'myles-bullen' },
  { name: 'Onry Ozzborn', slug: 'onry-ozzborn' },
  { name: 'Oscar Goldman', slug: 'oscar-goldman' },
  { name: 'Sixo', slug: 'sixo' },
];

export const artistLink = (slug: string): string => `${SITE}/artists/${slug}`;

const releasesOf = (slug: string, id?: string): string =>
  `${SITE}/releases?artist=${slug}${id ? `&release=${id}` : ''}`;

/**
 * The site stores only the year of a record. The two of 2026 are dated by
 * something later that shows them out: "Such A High Horse" by its video of
 * June 26, which calls the album out, and "Afterlife" by the day it was put
 * on the site.
 */
export const RECORDS: readonly CatalogueEntry[] = [
  {
    name: 'Such A High Horse',
    by: 'Oscar Goldman',
    link: releasesOf('oscar-goldman', '6ace2a3f5879f3e3f51f7c07'),
    outBy: '2026-06-26',
  },
  {
    name: 'Afterlife',
    by: 'Myles Bullen',
    link: releasesOf('myles-bullen', '69d473d0aed0e7b1d16243ac'),
    outBy: '2026-04-07',
  },
  {
    name: 'As Dark As Today',
    by: 'Factor Chandelier',
    link: releasesOf('factor-chandelier', '69d478efadb409fd2a070c64'),
    outBy: '2025-12-31',
  },
  {
    name: 'Bring Us The Head Of Francisco False, Part 2',
    by: 'Ceschi',
    link: releasesOf('ceschi', '69e976f47e30a99b7fbf2b12'),
    outBy: '2024-11-04',
  },
  {
    name: 'Bring Us The Head Of Francisco False, Part 1',
    by: 'Ceschi',
    link: releasesOf('ceschi', '69e96e7812be18c9afb363d0'),
    outBy: '2024-12-31',
  },
  {
    name: 'The Odds of Free Will',
    by: 'Sixo',
    link: releasesOf('sixo', '69e760a7a8b7f158e442f7fa'),
    outBy: '2017-12-31',
  },
  {
    name: 'That Down There',
    by: 'David Ramos',
    link: releasesOf('david-ramos', '69e4606f95bdd6e68621acca'),
    outBy: '2011-12-31',
  },
];

/** A video. One by an artist the site lists is found among theirs; no video has a page of its own. */
const video = (name: string, by: string, outBy: string, slug?: string): CatalogueEntry => ({
  name,
  by,
  link: `${SITE}/videos${slug ? `?artist=${slug}` : ''}`,
  outBy,
});

export const VIDEOS: readonly CatalogueEntry[] = [
  video('Nyquil', 'Oscar Goldman', '2026-09-17', 'oscar-goldman'),
  video('Black Crown', 'Oscar Goldman', '2026-06-26', 'oscar-goldman'),
  video('Gold Tooth', 'Oscar Goldman ft. Codefendants', '2026-06-01', 'oscar-goldman'),
  video('Appointments', 'Oscar Goldman', '2026-05-06', 'oscar-goldman'),
  video('For the Head', 'Myles Bullen ft. Codefendants', '2026-01-01', 'myles-bullen'),
  video('Crystal Clear', 'Heir Max & Height Keech', '2025-12-06'),
  video('Smell-O-Vision', 'Oscar Goldman', '2025-08-05', 'oscar-goldman'),
  video('Burn Marks', 'Tsoh Tso', '2025-01-23'),
  video('Cherry Blossom Trees', 'Myles Bullen ft. Chris Conde', '2024-02-27', 'myles-bullen'),
  video('Santa Lucia', 'Ceschi', '2024-01-31', 'ceschi'),
  video('Hand-Tossed Pies', 'P.T. Burnem', '2023-11-13'),
  video('To My Friends', 'Moodie Black', '2023-07-09'),
  video('Sky High', 'Factor Chandelier ft. Ceschi', '2023-05-05', 'factor-chandelier'),
  video('Hypothermic Anvil', 'Myles Bullen', '2022-09-07', 'myles-bullen'),
  video('Garbage Island', 'Factor Chandelier ft. Ceschi', '2022-03-28', 'factor-chandelier'),
  video(
    'This Lyric Movie Was Stolen Along With Years of Our Lives',
    'Ceschi',
    '2022-01-11',
    'ceschi'
  ),
  video('2020 BC', 'Ceschi', '2021-12-01', 'ceschi'),
  video('Lore / Hell Nah', 'Dark Time Sunshine', '2021-04-10'),
  video('The Summer of Our Discontent', 'Chris Conde ft. Ceschi', '2021-03-31', 'chris-conde'),
  video('Sorry', 'Deadpan Darling', '2021-03-05'),
  video('Everyday', 'Chris Conde', '2021-02-12', 'chris-conde'),
  video('Ritalin', 'Dark Time Sunshine', '2021-02-04'),
  video('Poltergeist', 'Ceschi and Siul Hughes', '2020-12-28', 'ceschi'),
  video('My Bad', 'Ceschi', '2019-08-02', 'ceschi'),
  video('Middle Earth', 'Ceschi ft. Sammus', '2019-04-04', 'ceschi'),
  video('John Connor', 'Sixo with Gregory Pepper', '2017-04-11', 'sixo'),
  video('Barely Alive', 'Ceschi & Sage Francis', '2015-02-26', 'ceschi'),
  video(
    'Don’t Give Up',
    'Factor Chandelier ft. Paranoid Castle',
    '2013-06-03',
    'factor-chandelier'
  ),
  video('Bling Coats', 'Sixo ft. Ceschi', '2013-04-12', 'sixo'),
  video('Feeling Inside', 'Paranoid Castle', '2011-08-30'),
  video('The Great Depression', 'Common Grackle ft. Ceschi', '2010-07-28'),
];

/** The records and videos a message of this moment may be about: out for a day or more. */
export const cataloguedBy = (
  moment: Date
): { records: CatalogueEntry[]; videos: CatalogueEntry[] } => {
  const wasOut = ({ outBy }: CatalogueEntry): boolean =>
    Date.parse(outBy) + DAY_MS <= moment.getTime();

  return { records: RECORDS.filter(wasOut), videos: VIDEOS.filter(wasOut) };
};
