/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { MODEL_DEFINITIONS } from './registry';

/**
 * The collection each model is stored in, written out: production's data
 * sits under these names, so changing one is a data migration.
 */
const COLLECTIONS = {
  AbuseReport: 'abuseReports',
  Account: 'accounts',
  Artist: 'artists',
  ArtistBioImage: 'artistBioImages',
  ArtistBioLink: 'artistBioLinks',
  ArtistFeaturedArtist: 'artistFeaturedArtists',
  ArtistLabel: 'artistLabels',
  ArtistMember: 'artistMembers',
  ArtistRelease: 'artistReleases',
  ArtistUrl: 'artistUrls',
  Authenticator: 'authenticators',
  BannedIdentity: 'bannedIdentities',
  BannerNotification: 'bannerNotifications',
  BoardAttachment: 'boardAttachments',
  BoardMember: 'boardMembers',
  BoardMessage: 'boardMessages',
  BoardTopic: 'boardTopics',
  BoardVote: 'boardVotes',
  DownloadEvent: 'downloadEvents',
  FeaturedArtist: 'featuredArtists',
  Genre: 'genres',
  GuestDownloadCount: 'guestDownloadCounts',
  Image: 'images',
  Instrument: 'instruments',
  Label: 'labels',
  Playlist: 'playlists',
  PlaylistItem: 'playlistItems',
  Producer: 'producers',
  Release: 'releases',
  ReleaseDigitalFormat: 'releaseDigitalFormats',
  ReleaseDigitalFormatFile: 'releaseDigitalFormatFiles',
  ReleaseDownload: 'releaseDownloads',
  ReleasePurchase: 'releasePurchases',
  ReleaseUrl: 'releaseUrls',
  Session: 'sessions',
  SiteSettings: 'siteSettings',
  SmsBlast: 'smsBlasts',
  Tag: 'tags',
  Tour: 'tours',
  TourDate: 'tourDates',
  TourDateHeadliner: 'tourDateHeadliners',
  TourDateImage: 'tourDateImages',
  TourImage: 'tourImages',
  Url: 'urls',
  User: 'users',
  UserDownloadQuota: 'userDownloadQuotas',
  Variants: 'variants',
  Venue: 'venues',
  Verification: 'verifications',
  Video: 'videos',
  VideoArtist: 'videoArtists',
  VideoEnrichmentSuggestion: 'videoEnrichmentSuggestions',
  VideoProducer: 'videoProducers',
  VisitorIdentity: 'visitorIdentities',
};

describe('the collections', () => {
  it('are named in readable plurals', () => {
    const named = Object.values(MODEL_DEFINITIONS).map(({ name, collection }) => [
      name,
      collection,
    ]);

    expect(Object.fromEntries(named)).toEqual(COLLECTIONS);
  });

  it('are set on each schema itself, for Mongoose to use', () => {
    const onSchemas = Object.values(MODEL_DEFINITIONS).map(({ name, schema }) => [
      name,
      schema.get('collection'),
    ]);

    expect(Object.fromEntries(onSchemas)).toEqual(COLLECTIONS);
  });
});
