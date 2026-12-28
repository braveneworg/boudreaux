/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { ARTISTS, RECORDS, VIDEOS, artistLink } from '../phrases/catalogue';
import { composeWithLink, type LinkSubject } from './compose';

import type { CatalogueEntry } from '../phrases/catalogue';
import type { Body } from './body';
import type { SeededRandom } from './random';

const DAY_MS = 24 * 60 * 60 * 1000;
const EPOCH = new Date(0);

/** Something to link to, and the first moment a post may be about it. */
export interface DatedSubject extends LinkSubject {
  from: Date;
}

const dated = (kind: 'record' | 'video', entry: CatalogueEntry): DatedSubject => ({
  kind,
  name: entry.name,
  by: entry.by,
  link: entry.link,
  from: new Date(Date.parse(entry.outBy) + DAY_MS),
});

const VIDEO_SUBJECTS = VIDEOS.map((entry) => dated('video', entry));
const OTHER_SUBJECTS: readonly DatedSubject[] = [
  ...RECORDS.map((entry) => dated('record', entry)),
  ...ARTISTS.map(({ name, slug }): DatedSubject => ({
    kind: 'artist',
    name,
    by: name,
    link: artistLink(slug),
    from: EPOCH,
  })),
];

interface SubjectsInput {
  /** How many link posts are missing. */
  count: number;
  /** What the bots wrote before. */
  already: ReadonlyArray<{ text: string }>;
  random: SeededRandom;
}

/**
 * What the missing link posts are about: first each of the label's videos
 * nobody has shared yet, and then anything on the site.
 */
export const linkSubjects = ({ count, already, random }: SubjectsInput): DatedSubject[] => {
  // An artist's videos share one address, so it takes the name as well to tell one.
  const unshared = VIDEO_SUBJECTS.filter(
    ({ name, link }) => !already.some(({ text }) => text.includes(name) && text.includes(link))
  );
  return Array.from(
    { length: Math.max(0, count) },
    (_, index) => unshared.at(index) ?? random.pick([...OTHER_SUBJECTS, ...VIDEO_SUBJECTS])
  );
};

export const composeLinkPost = (subject: DatedSubject, random: SeededRandom): Body =>
  composeWithLink({ subject, random });
