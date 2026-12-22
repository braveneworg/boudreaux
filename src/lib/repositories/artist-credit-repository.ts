/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import 'server-only';

import { dataModel } from '@/lib/mongoose';
import type { ArtistReleaseScalars } from '@/lib/types/domain/release';
import type {
  CreditAwaitingConfirmation,
  CreditThatStaysHidden,
  PublishedWorkCreditedTo,
} from '@/lib/utils/credit-confirmation';

import {
  albumArtistsOf,
  creditedArtistIds,
  readAwaitingConfirmationAmong,
  readThatStayHiddenAmong,
} from './_internal/credit-reads';
import { runQuery } from './_internal/map-mongo-error';
import { projectionOf, toPartialRow } from './_internal/stored-rows';
import { listedRelease } from './_internal/visibility';

/** A release the artist is credited on, with the artist of its first credit. */
interface CreditedRelease {
  id: string;
  title: string;
  albumArtistId: string | undefined;
}

/**
 * The releases the artist is credited on that `releaseFilter` matches, in
 * stored credit order, each with its album artist.
 */
const creditedReleases = async (
  artistId: string,
  releaseFilter: object
): Promise<CreditedRelease[]> => {
  const credits = await dataModel('artistRelease')
    .find({ artistId }, projectionOf(['id', 'releaseId']))
    .lean();
  const releaseIds = credits.map(
    (credit) => toPartialRow('artistRelease', credit, ['releaseId']).releaseId
  );
  const [releases, albumArtists] = await Promise.all([
    dataModel('release')
      .find({ _id: { $in: releaseIds }, ...releaseFilter }, projectionOf(['id', 'title']))
      .lean(),
    albumArtistsOf(releaseIds),
  ]);
  const titles = new Map(
    releases.map((release) => {
      const { id, title } = toPartialRow('release', release, ['id', 'title']);
      return [id, title];
    })
  );
  return releaseIds.flatMap((id) => {
    const title = titles.get(id);
    return title === undefined ? [] : [{ id, title, albumArtistId: albumArtists.get(id) }];
  });
};

const TOUR_DATE_FIELDS = ['id', 'startDate', 'tourId'] as const;

/** The tour dates the artist headlines, in stored order, each with its tour's title. */
const headlinedTourDates = async (
  artistId: string
): Promise<PublishedWorkCreditedTo['tourDates']> => {
  const headliners = await dataModel('tourDateHeadliner')
    .find({ artistId }, projectionOf(['id', 'tourDateId']))
    .lean();
  const tourDateIds = headliners.map(
    (headliner) => toPartialRow('tourDateHeadliner', headliner, ['tourDateId']).tourDateId
  );
  const dates = (
    await dataModel('tourDate')
      .find({ _id: { $in: tourDateIds } }, projectionOf(TOUR_DATE_FIELDS))
      .lean()
  ).map((date) => toPartialRow('tourDate', date, TOUR_DATE_FIELDS));
  const tours = await dataModel('tour')
    .find({ _id: { $in: dates.map(({ tourId }) => tourId) } }, projectionOf(['id', 'title']))
    .lean();
  const tourTitles = new Map(
    tours.map((tour) => {
      const { id, title } = toPartialRow('tour', tour, ['id', 'title']);
      return [id, title];
    })
  );
  const datesById = new Map(dates.map((date) => [date.id, date]));
  return tourDateIds.flatMap((id) => {
    const date = datesById.get(id);
    const tourTitle = date && tourTitles.get(date.tourId);
    return date && tourTitle !== undefined
      ? [{ id, startDate: date.startDate, tourId: date.tourId, tourTitle }]
      : [];
  });
};

/**
 * Reads for a release's credited artists as publication sees them (ADR-0015):
 * which credits await an admin's confirmation and which stay hidden whatever
 * is confirmed. A release write stores its credits and publishes the confirmed
 * artists in its own transaction (`ReleaseRepository`).
 */
export class ArtistCreditRepository {
  /**
   * Of the given artists, those that publishing would make public. For a
   * write whose credits are not stored yet.
   */
  static async findAwaitingConfirmationAmong(
    artistIds: string[]
  ): Promise<CreditAwaitingConfirmation[]> {
    return runQuery(() => readAwaitingConfirmationAmong(artistIds));
  }

  /** Of the given artists, those that stay hidden even when published. */
  static async findThatStayHiddenAmong(artistIds: string[]): Promise<CreditThatStaysHidden[]> {
    return runQuery(() => readThatStayHiddenAmong(artistIds));
  }

  /**
   * The artists credited on a release that publishing would make public,
   * each described by what would go live. The bio text itself is read only to
   * classify it and never leaves the repository.
   */
  static async findAwaitingConfirmation(releaseId: string): Promise<CreditAwaitingConfirmation[]> {
    return runQuery(async () => readAwaitingConfirmationAmong(await creditedArtistIds(releaseId)));
  }

  /**
   * The artists credited on a release that stay hidden even when published:
   * soft-deleted.
   */
  static async findThatStayHidden(releaseId: string): Promise<CreditThatStaysHidden[]> {
    return runQuery(async () => readThatStayHiddenAmong(await creditedArtistIds(releaseId)));
  }

  /**
   * The releases an artist is the album artist of: those whose first credit
   * in stored order is the artist (ADR-0015). Every release, draft or
   * published, since a draft's byline goes public with it.
   */
  static async findReleasesLedBy(artistId: string): Promise<Array<{ id: string; title: string }>> {
    return runQuery(async () =>
      (await creditedReleases(artistId, {}))
        .filter(({ albumArtistId }) => albumArtistId === artistId)
        .map(({ id, title }) => ({ id, title }))
    );
  }

  /**
   * Credit one artist on an existing release, after every credit it already
   * has, so the stored order stays dense and the album artist (position 0)
   * is untouched; a repeat is a no-op. The metadata-driven find-or-create
   * path credits one artist at a time this way — through here, not through
   * an upsert of its own, so no writer stores a credit without a position.
   */
  static async creditOnRelease({
    artistId,
    releaseId,
  }: Pick<ArtistReleaseScalars, 'artistId' | 'releaseId'>): Promise<void> {
    await runQuery(async () => {
      const credits = dataModel('artistRelease');
      if (await credits.exists({ artistId, releaseId })) {
        return;
      }
      const position = await credits.countDocuments({ releaseId });
      await credits.create({ artistId, releaseId, position });
    });
  }

  /**
   * The public work that carries an artist's name: the listed releases the
   * artist is credited on and the tour dates the artist headlines. Hiding the
   * artist removes the name from all of it, and leaves each release whose
   * first credit it is (its album artist) with no byline.
   */
  static async findPublishedWorkCreditedTo(artistId: string): Promise<PublishedWorkCreditedTo> {
    return runQuery(async () => {
      const [releases, tourDates] = await Promise.all([
        creditedReleases(artistId, listedRelease.filter),
        headlinedTourDates(artistId),
      ]);
      return {
        releases: releases.map(({ id, title, albumArtistId }) => ({
          id,
          title,
          leavesNoByline: albumArtistId === artistId,
        })),
        tourDates,
      };
    });
  }
}
