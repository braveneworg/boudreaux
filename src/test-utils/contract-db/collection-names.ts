/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ContractModel } from './stored-rows';

/**
 * The MongoDB collection each model is stored in. The contract specs name a
 * model, never a collection. The names are written out rather than read off
 * the schemas, so a schema that names another collection fails the specs.
 */
export const COLLECTION_NAMES: Record<ContractModel, string> = {
  abuseReport: 'abuseReports',
  account: 'accounts',
  artist: 'artists',
  artistBioImage: 'artistBioImages',
  artistBioLink: 'artistBioLinks',
  artistFeaturedArtist: 'artistFeaturedArtists',
  artistLabel: 'artistLabels',
  artistMember: 'artistMembers',
  artistRelease: 'artistReleases',
  artistUrl: 'artistUrls',
  bannedIdentity: 'bannedIdentities',
  bannerNotification: 'bannerNotifications',
  boardAttachment: 'boardAttachments',
  boardArchivedPick: 'boardArchivedPicks',
  boardMember: 'boardMembers',
  boardMessage: 'boardMessages',
  boardPicture: 'boardPictures',
  boardTopic: 'boardTopics',
  boardVote: 'boardVotes',
  downloadEvent: 'downloadEvents',
  featuredArtist: 'featuredArtists',
  image: 'images',
  playlist: 'playlists',
  playlistItem: 'playlistItems',
  producer: 'producers',
  release: 'releases',
  releaseDigitalFormat: 'releaseDigitalFormats',
  releaseDigitalFormatFile: 'releaseDigitalFormatFiles',
  releaseDownload: 'releaseDownloads',
  releasePurchase: 'releasePurchases',
  releaseUrl: 'releaseUrls',
  session: 'sessions',
  siteSettings: 'siteSettings',
  smsBlast: 'smsBlasts',
  tour: 'tours',
  tourDate: 'tourDates',
  tourDateHeadliner: 'tourDateHeadliners',
  tourDateImage: 'tourDateImages',
  tourImage: 'tourImages',
  url: 'urls',
  user: 'users',
  userDownloadQuota: 'userDownloadQuotas',
  venue: 'venues',
  video: 'videos',
  videoArtist: 'videoArtists',
  videoEnrichmentSuggestion: 'videoEnrichmentSuggestions',
  videoProducer: 'videoProducers',
  visitorIdentity: 'visitorIdentities',
};
