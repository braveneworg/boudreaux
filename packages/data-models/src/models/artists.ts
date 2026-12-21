/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { PLATFORMS } from '../enums';
import { embedded, list, oneOf, optional, required, stampedNow, withDefault } from '../fields';
import { CREATED_AND_UPDATED, Int64, Mixed, ObjectId, defineModel, index, unique } from '../kit';

/** One curated link in an artist's Websites or Social Media section (ADR-0020). */
const artistLink = embedded({ label: optional(String), url: required(String) });

/** One link in the Contact & Misc section: a link with an optional description. */
const artistContactLink = embedded({
  label: optional(String),
  description: optional(String),
  url: required(String),
});

/** An admin-defined heading over its contact links. */
const artistLinkGroup = embedded({ heading: required(String), links: list(artistContactLink) });

/** An artist's curated links in their three sections, absent when the artist has none. */
const artistLinks = embedded({
  websites: list(artistLink),
  social: list(artistLink),
  contact: list(artistLinkGroup),
});

export const artist = defineModel(
  'Artist',
  'artists',
  {
    firstName: required(String),
    middleName: optional(String),
    surname: required(String),
    akaNames: optional(String),
    displayName: optional(String),
    title: optional(String),
    suffix: optional(String),
    phone: optional(String),
    email: optional(String),
    address1: optional(String),
    address2: optional(String),
    city: optional(String),
    state: optional(String),
    postalCode: optional(String),
    country: optional(String),
    bio: optional(String),
    shortBio: optional(String),
    altBio: optional(String),
    bioGeneratedAt: optional(Date),
    bioModel: optional(String),
    bioStatus: optional(String),
    bioError: optional(String),
    bioStartedAt: optional(Date),
    bioJobToken: optional(String),
    bioProgress: optional(Mixed),
    imageLinksStatus: optional(String),
    imageLinksError: optional(String),
    imageLinksStartedAt: optional(Date),
    imageLinksJobToken: optional(String),
    imageLinksAddedCount: optional(Int64),
    slug: required(String),
    genres: optional(String),
    bornOn: optional(Date),
    diedOn: optional(Date),
    formedOn: optional(Date),
    publishedOn: optional(Date),
    publishedBy: optional(String),
    createdAt: stampedNow,
    createdBy: optional(String),
    updatedAt: optional(Date),
    updatedBy: optional(String),
    deletedOn: optional(Date),
    deletedBy: optional(String),
    deactivatedAt: optional(Date),
    deactivatedBy: optional(String),
    reactivatedAt: optional(Date),
    reactivatedBy: optional(String),
    notes: list(String),
    tags: optional(String),
    isPseudonymous: withDefault(Boolean, false),
    instruments: optional(String),
    featuredArtistId: optional(ObjectId),
    links: optional(artistLinks),
  },
  {
    timestamps: CREATED_AND_UPDATED,
    indexes: [
      unique({ slug: 1 }),
      index({ firstName: 1, surname: 1 }),
      index({ displayName: 1 }),
      index({ createdAt: 1 }),
    ],
  }
);

export const featuredArtist = defineModel(
  'FeaturedArtist',
  'featuredArtists',
  {
    displayName: optional(String),
    featuredOn: stampedNow,
    featuredUntil: optional(Date),
    digitalFormatId: optional(ObjectId),
    createdAt: stampedNow,
    updatedAt: stampedNow,
    publishedOn: optional(Date),
    position: withDefault(Int64, 0),
    description: optional(String),
    coverArt: optional(String),
    featuredTrackNumber: optional(Int64),
    releaseId: optional(ObjectId),
  },
  {
    timestamps: CREATED_AND_UPDATED,
    indexes: [
      index({ featuredOn: 1 }),
      index({ featuredUntil: 1 }),
      index({ digitalFormatId: 1 }),
      index({ position: 1, featuredOn: -1 }),
    ],
  }
);

export const label = defineModel(
  'Label',
  'labels',
  {
    name: required(String),
    signedOn: optional(Date),
    createdAt: stampedNow,
    updatedAt: stampedNow,
  },
  { timestamps: CREATED_AND_UPDATED, indexes: [unique({ name: 1 })] }
);

export const artistMember = defineModel(
  'ArtistMember',
  'artistMembers',
  { artistId: required(ObjectId), memberId: required(ObjectId) },
  {
    indexes: [unique({ artistId: 1, memberId: 1 }), index({ artistId: 1 }), index({ memberId: 1 })],
  }
);

export const artistLabel = defineModel(
  'ArtistLabel',
  'artistLabels',
  { artistId: required(ObjectId), labelId: required(ObjectId) },
  {
    indexes: [unique({ artistId: 1, labelId: 1 }), index({ artistId: 1 }), index({ labelId: 1 })],
  }
);

/** A credit: dense `position` per release, 0 the album artist. */
export const artistRelease = defineModel(
  'ArtistRelease',
  'artistReleases',
  { artistId: required(ObjectId), releaseId: required(ObjectId), position: withDefault(Int64, 0) },
  {
    indexes: [
      unique({ artistId: 1, releaseId: 1 }),
      index({ artistId: 1 }),
      index({ releaseId: 1, position: 1 }),
    ],
  }
);

export const artistFeaturedArtist = defineModel('ArtistFeaturedArtist', 'artistFeaturedArtists', {
  artistId: required(ObjectId),
  featuredArtistId: required(ObjectId),
});

export const artistUrl = defineModel(
  'ArtistUrl',
  'artistUrls',
  { artistId: required(ObjectId), platform: oneOf(PLATFORMS), url: required(String) },
  {
    indexes: [unique({ artistId: 1, platform: 1 }), index({ artistId: 1 }), index({ platform: 1 })],
  }
);
