/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The filters of the release listings. A related record is filtered by a
 * query of its own (ADR-0036): the ids of the releases its credits name.
 */

import { dataModel } from '@/lib/mongoose';
import type { PublishedReleaseFilters, ReleaseListFilters } from '@/lib/types/domain/release';

import { containsText } from './filter-kit';
import { publicationFilter, releaseFilter } from './release-filter';
import { listedRelease, publicArtist } from './visibility';

/** The ids `ids` hold, as text. */
const asIds = (ids: unknown[]): string[] => ids.map(String);

/** The releases that credit any of these artists. */
export const releaseIdsCrediting = async (artistIds: readonly string[]): Promise<string[]> =>
  asIds(await dataModel('artistRelease').distinct('releaseId', { artistId: { $in: artistIds } }));

/** The public artists `filter` matches. */
const publicArtistIds = async (filter: object): Promise<string[]> =>
  asIds(await dataModel('artist').distinct('_id', { ...filter, ...publicArtist.filter }));

/**
 * The releases the public artist with this slug holds a release credit on
 * (ADR-0006): a direct credit (primary or featured), or a credit by a public
 * band they are a member of. A hidden artist's slug matches nothing, and
 * neither does a hidden band's release.
 */
export const releaseIdsCreditedTo = async (slug: string): Promise<string[]> => {
  const own = await publicArtistIds({ slug });
  const bands = asIds(
    await dataModel('artistMember').distinct('artistId', { memberId: { $in: own } })
  );
  return releaseIdsCrediting([...own, ...(await publicArtistIds({ _id: { $in: bands } }))]);
};

/** A release text field holding `term`. */
const textClauses = (term: string): object[] => {
  const contains = containsText(term);
  return [{ title: contains }, { catalogNumber: contains }, { description: contains }];
};

/** The ids an admin listing is limited to, by id and by credited artist, or null for no limit. */
const limitedIds = async ({
  ids,
  artistIds = [],
}: ReleaseListFilters): Promise<string[] | null> => {
  if (artistIds.length === 0) return ids ?? null;
  const crediting = await releaseIdsCrediting(artistIds);
  if (!ids) return crediting;
  const credited = new Set(crediting);
  return ids.filter((id) => credited.has(id.toLowerCase()));
};

/** The admin listing's filter. */
export const adminListingFilter = async (filters: ReleaseListFilters): Promise<object> => {
  const { search, published, deleted } = filters;
  const ids = await limitedIds(filters);
  return {
    ...(!deleted && releaseFilter.notDeleted),
    ...publicationFilter(published),
    ...(search && { $or: textClauses(search) }),
    ...(ids && { _id: { $in: ids } }),
  };
};

/**
 * The search on a public listing: the release's own text, or the name of an
 * artist it credits. Names match on public artists only, so a search cannot
 * confirm that a hidden artist exists.
 */
const publicSearch = async (term: string): Promise<{ $or: object[] }> => {
  const contains = containsText(term);
  const named = await publicArtistIds({
    $or: [{ firstName: contains }, { surname: contains }, { displayName: contains }],
  });
  return { $or: [...textClauses(term), { _id: { $in: await releaseIdsCrediting(named) } }] };
};

/** The public listing's filter: listed releases, by search term and by artist slug. */
export const publicListingFilter = async ({
  search,
  artist,
}: Pick<PublishedReleaseFilters, 'search' | 'artist'>): Promise<object> => ({
  ...listedRelease.filter,
  ...(search && (await publicSearch(search))),
  ...(artist && { _id: { $in: await releaseIdsCreditedTo(artist) } }),
});
