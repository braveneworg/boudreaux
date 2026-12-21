/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { artistBioImage, artistBioLink } from './models/artist-media';
import {
  artist,
  artistFeaturedArtist,
  artistLabel,
  artistMember,
  artistRelease,
  artistUrl,
  featuredArtist,
  label,
} from './models/artists';
import { account, authenticator, session, user, verification } from './models/auth';
import { boardAttachment, boardMember, boardMessage, boardTopic, boardVote } from './models/board';
import {
  downloadEvent,
  guestDownloadCount,
  releaseDigitalFormat,
  releaseDigitalFormatFile,
  releaseDownload,
  releasePurchase,
  userDownloadQuota,
  visitorIdentity,
} from './models/downloads';
import {
  genre,
  image,
  instrument,
  release,
  releaseUrl,
  tag,
  url,
  variants,
} from './models/releases';
import {
  abuseReport,
  bannedIdentity,
  bannerNotification,
  playlist,
  playlistItem,
  siteSettings,
  smsBlast,
} from './models/site';
import { tour, tourDate, tourDateHeadliner, tourDateImage, tourImage, venue } from './models/tours';
import {
  producer,
  video,
  videoArtist,
  videoEnrichmentSuggestion,
  videoProducer,
} from './models/videos';

/** Every model, by the name the application calls it: the Prisma client's name for it. */
export const MODEL_DEFINITIONS = {
  user,
  account,
  session,
  verification,
  authenticator,
  image,
  url,
  genre,
  label,
  artist,
  featuredArtist,
  artistMember,
  artistLabel,
  artistRelease,
  artistFeaturedArtist,
  artistUrl,
  artistBioImage,
  artistBioLink,
  tag,
  variants,
  releaseUrl,
  release,
  instrument,
  tour,
  tourDate,
  venue,
  tourDateHeadliner,
  tourImage,
  tourDateImage,
  releasePurchase,
  releaseDownload,
  releaseDigitalFormat,
  releaseDigitalFormatFile,
  userDownloadQuota,
  guestDownloadCount,
  downloadEvent,
  visitorIdentity,
  bannerNotification,
  siteSettings,
  abuseReport,
  bannedIdentity,
  smsBlast,
  video,
  videoArtist,
  producer,
  videoProducer,
  videoEnrichmentSuggestion,
  playlist,
  playlistItem,
  boardMember,
  boardTopic,
  boardMessage,
  boardAttachment,
  boardVote,
} as const;

/** The name the application calls a model by. */
export type ModelKey = keyof typeof MODEL_DEFINITIONS;

const MODEL_NAMES = new Map<string, string>(
  Object.entries(MODEL_DEFINITIONS).map(([key, { name }]) => [key, name])
);

/** A model's name, which Prisma stored its collection under before ADR-0036. */
export const modelNameOf = (key: ModelKey): string => {
  const name = MODEL_NAMES.get(key);
  if (name === undefined) throw new Error(`No model is defined as ${key}`);
  return name;
};
