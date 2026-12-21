/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ContractModel } from './stored-rows';

/**
 * The MongoDB collection each model is stored in. The contract specs name a
 * model, never a collection, so renaming the collections (ADR-0036) changes
 * this file alone.
 */
export const COLLECTION_NAMES: Record<ContractModel, string> = {
  abuseReport: 'AbuseReport',
  account: 'Account',
  artist: 'Artist',
  artistBioImage: 'ArtistBioImage',
  artistBioLink: 'ArtistBioLink',
  artistFeaturedArtist: 'ArtistFeaturedArtist',
  artistLabel: 'ArtistLabel',
  artistMember: 'ArtistMember',
  artistRelease: 'ArtistRelease',
  artistUrl: 'ArtistUrl',
  authenticator: 'Authenticator',
  bannedIdentity: 'BannedIdentity',
  bannerNotification: 'BannerNotification',
  boardAttachment: 'BoardAttachment',
  boardMember: 'BoardMember',
  boardMessage: 'BoardMessage',
  boardTopic: 'BoardTopic',
  boardVote: 'BoardVote',
  downloadEvent: 'DownloadEvent',
  featuredArtist: 'FeaturedArtist',
  image: 'Image',
  label: 'Label',
  playlist: 'Playlist',
  playlistItem: 'PlaylistItem',
  producer: 'Producer',
  release: 'Release',
  releaseDigitalFormat: 'ReleaseDigitalFormat',
  releaseDigitalFormatFile: 'ReleaseDigitalFormatFile',
  releaseDownload: 'ReleaseDownload',
  releasePurchase: 'ReleasePurchase',
  releaseUrl: 'ReleaseUrl',
  session: 'Session',
  siteSettings: 'SiteSettings',
  smsBlast: 'SmsBlast',
  tag: 'Tag',
  tour: 'Tour',
  tourDate: 'TourDate',
  tourDateHeadliner: 'TourDateHeadliner',
  tourDateImage: 'TourDateImage',
  tourImage: 'TourImage',
  url: 'Url',
  user: 'User',
  userDownloadQuota: 'UserDownloadQuota',
  venue: 'Venue',
  video: 'Video',
  videoArtist: 'VideoArtist',
  videoEnrichmentSuggestion: 'VideoEnrichmentSuggestion',
  videoProducer: 'VideoProducer',
  visitorIdentity: 'VisitorIdentity',
};
