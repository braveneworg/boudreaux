/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { projectionOf } from '@fakefour/data-models';

import { dataModel } from '@/lib/mongoose';
import { deriveArtistDisplayName } from '@/lib/utils/artist-display-name';

import { containsText } from './_internal/filter-kit';
import { repository } from './_internal/repository';
import { listedRelease, publicArtist } from './_internal/visibility';

/** The most names read of each kind: a word is in few of them. */
const NAMES_READ = 100;

/** Data access for the names the label itself publishes: its artists' and its releases'. */
export const LabelNameRepository = repository({
  /**
   * The titles of listed releases that hold a word, and what each public
   * artist is called whose display name, first name or surname holds it,
   * whatever its case.
   */
  findContaining: async (word: string): Promise<string[]> => {
    const holds = containsText(word);
    const [artists, releases] = await Promise.all([
      dataModel('artist')
        .find(
          {
            ...publicArtist.filter,
            $or: [{ displayName: holds }, { firstName: holds }, { surname: holds }],
          },
          projectionOf(['displayName', 'firstName', 'surname'])
        )
        .limit(NAMES_READ)
        .lean(),
      dataModel('release')
        .find({ ...listedRelease.filter, title: holds }, projectionOf(['title']))
        .limit(NAMES_READ)
        .lean(),
    ]);

    return [
      ...artists.map(({ displayName, firstName, surname }) =>
        deriveArtistDisplayName({ displayName: displayName ?? null, firstName, surname })
      ),
      ...releases.map(({ title }) => title),
    ];
  },
});
