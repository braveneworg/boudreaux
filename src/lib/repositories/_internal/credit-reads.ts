/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The Mongoose reads of credited artists as publication sees them
 * (ADR-0015): who awaits confirmation, who stays hidden, and which artist
 * leads each release. Related records come in a second query, by id.
 */

import { projectionOf, toPartialRow } from '@fakefour/data-models';

import { dataModel } from '@/lib/mongoose';
import {
  toCreditAwaitingConfirmation,
  toCreditThatStaysHidden,
  type CreditAwaitingConfirmation,
  type CreditThatStaysHidden,
} from '@/lib/utils/credit-confirmation';
import type { DisplayImageCandidate } from '@/lib/utils/display-images';

import { awaitingConfirmationGate, staysHiddenGate } from './artist-filter';
import { creditSort } from './credit-order';

import type { ClientSession } from 'mongoose';

/** The caller's transaction, or null outside one. */
type Session = ClientSession | null;

/** Orders described credits by displayed name, ignoring case and accents. */
const byDisplayedName = (a: { name: string }, b: { name: string }): number =>
  a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });

/** The name parts every credit description composes its displayed name from. */
const NAME_FIELDS = [
  'id',
  'slug',
  'displayName',
  'firstName',
  'middleName',
  'surname',
  'title',
  'suffix',
] as const;

/** What a credit awaiting confirmation reads: the name and what would go live. */
const CONFIRMATION_FIELDS = [
  ...NAME_FIELDS,
  'bio',
  'shortBio',
  'altBio',
  'bioGeneratedAt',
] as const;

/** What a credit that stays hidden reads: the name and the field that hides it. */
const HIDDEN_FIELDS = [...NAME_FIELDS, 'deletedOn'] as const;

/** What the display-image count reads off each bio image. */
const IMAGE_FIELDS = ['id', 'artistId', 'isPrimary', 'displayOrder', 'alt'] as const;

/** The artists' bio images, each artist's in `sortOrder`. */
const bioImagesOf = async (
  artistIds: string[],
  session: Session
): Promise<Map<string, DisplayImageCandidate[]>> => {
  const stored = await dataModel('artistBioImage')
    .find({ artistId: { $in: artistIds } }, projectionOf(IMAGE_FIELDS))
    .sort({ sortOrder: 1 })
    .session(session)
    .lean();
  const byArtist = new Map<string, DisplayImageCandidate[]>();
  for (const document of stored) {
    const { artistId, isPrimary, displayOrder, alt } = toPartialRow(
      'artistBioImage',
      document,
      IMAGE_FIELDS
    );
    byArtist.set(artistId, [...(byArtist.get(artistId) ?? []), { isPrimary, displayOrder, alt }]);
  }
  return byArtist;
};

/**
 * Of the given artists, those that publishing would make public, each
 * described by what would go live, in displayed-name order. The bio text is
 * read only to classify it and never leaves here.
 */
export const readAwaitingConfirmationAmong = async (
  artistIds: string[],
  session: Session = null
): Promise<CreditAwaitingConfirmation[]> => {
  if (artistIds.length === 0) return [];
  const stored = await dataModel('artist')
    .find(
      { _id: { $in: artistIds }, ...awaitingConfirmationGate },
      projectionOf(CONFIRMATION_FIELDS)
    )
    .session(session)
    .lean();
  const artists = stored.map((artist) => toPartialRow('artist', artist, CONFIRMATION_FIELDS));
  const images = await bioImagesOf(
    artists.map(({ id }) => id),
    session
  );
  return artists
    .map((artist) =>
      toCreditAwaitingConfirmation({ ...artist, bioImages: images.get(artist.id) ?? [] })
    )
    .sort(byDisplayedName);
};

/** Of the given artists, those that stay hidden even when published, in displayed-name order. */
export const readThatStayHiddenAmong = async (
  artistIds: string[]
): Promise<CreditThatStaysHidden[]> => {
  if (artistIds.length === 0) return [];
  const stored = await dataModel('artist')
    .find({ _id: { $in: artistIds }, ...staysHiddenGate }, projectionOf(HIDDEN_FIELDS))
    .lean();
  return stored
    .map((artist) => toCreditThatStaysHidden(toPartialRow('artist', artist, HIDDEN_FIELDS)))
    .sort(byDisplayedName);
};

/** The ids of the artists a release credits. */
export const creditedArtistIds = async (
  releaseId: string,
  session: Session = null
): Promise<string[]> => {
  const ids: unknown[] = await dataModel('artistRelease')
    .distinct('artistId', { releaseId })
    .session(session);
  return ids.map(String);
};

const CREDIT_FIELDS = ['id', 'releaseId', 'artistId'] as const;

/** Each release's album artist: the artist of its first credit in stored order. */
export const albumArtistsOf = async (releaseIds: string[]): Promise<Map<string, string>> => {
  const stored = await dataModel('artistRelease')
    .find({ releaseId: { $in: releaseIds } }, projectionOf(CREDIT_FIELDS))
    .sort(creditSort)
    .lean();
  const albumArtists = new Map<string, string>();
  for (const document of stored) {
    const { releaseId, artistId } = toPartialRow('artistRelease', document, CREDIT_FIELDS);
    if (!albumArtists.has(releaseId)) albumArtists.set(releaseId, artistId);
  }
  return albumArtists;
};
