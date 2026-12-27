/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The words a field of each kind may hold. */

export const PLATFORMS = [
  'SPOTIFY',
  'APPLE_MUSIC',
  'BANDCAMP',
  'YOUTUBE',
  'SOUNDCLOUD',
  'AMAZON_MUSIC',
  'FACEBOOK',
  'TWITTER',
  'INSTAGRAM',
  'BLUESKY',
  'TIKTOK',
  'WEBSITE',
  'PATREON',
  'DISCOGS',
] as const;

export const FORMATS = [
  'DIGITAL',
  'MP3_320KBPS',
  'MP3_256KBPS',
  'MP3_192KBPS',
  'MP3_128KBPS',
  'FLAC',
  'ALAC',
  'WAV',
  'AIFF',
  'AAC',
  'OGG_VORBIS',
  'WMA',
  'CD',
  'VINYL',
  'VINYL_7_INCH',
  'VINYL_10_INCH',
  'VINYL_12_INCH',
  'VINYL_180G',
  'VINYL_COLORED',
  'VINYL_PICTURE_DISC',
  'VINYL_GATEFOLD',
  'VINYL_SPLATTERED',
  'VINYL_ETCHED',
  'VINYL_45RPM',
  'VINYL_33RPM',
  'VINYL_TRANSPARENT',
  'VINYL_DOUBLE_LP',
  'VINYL_TRIPLE_LP',
  'VINYL_QUAD_LP',
  'CASSETTE',
  'VIDEO',
  'OTHER',
] as const;

export const VIDEO_CATEGORIES = ['MUSIC', 'INFORMATIONAL'] as const;
export const VIDEO_ARTIST_ROLES = ['PRIMARY', 'FEATURED'] as const;

export const BOARD_CATEGORIES = [
  'GENERAL',
  'RECORDS',
  'RELEASES',
  'SHOWS',
  'GEAR',
  'WRITING',
  'ZINES',
  'ART',
  'TRADES',
  'LABEL',
] as const;

export const BOARD_MESSAGE_STATUSES = ['HELD', 'APPROVED', 'REMOVED'] as const;
export const BOARD_MEMBER_ROLES = ['MEMBER', 'MODERATOR'] as const;
export const BOARD_ATTACHMENT_KINDS = ['AUDIO', 'VIDEO'] as const;
export const BOARD_PICK_KINDS = ['tag', 'category'] as const;
