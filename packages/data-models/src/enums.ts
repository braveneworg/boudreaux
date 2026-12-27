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

/**
 * What a stored topic's category may be. The nine after General are retired:
 * the board has taken them out, and a topic may still be stored with one, so
 * they stay (ADR-0041).
 */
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
  'NEW_RELEASES',
  'REISSUES',
  'VINYL',
  'TAPES_AND_CDS',
  'DOWNLOADS',
  'RECORD_STORES',
  'CRATE_DIGGING',
  'ARTIST_NEWS',
  'COLLABORATIONS',
  'SIDE_PROJECTS',
  'LABEL_NEWS',
  'LABEL_HISTORY',
  'NEW_HAVEN',
  'MERCH',
  'PROGRESSIVE_HIP_HOP',
  'INDIE_RAP',
  'UNDERGROUND_HIP_HOP',
  'INSTRUMENTALS',
  'EXPERIMENTAL',
  'FOLK_PUNK',
  'PUNK_ROCK',
  'ART_POP',
  'ELECTRONIC',
  'SONGWRITING',
  'LYRICS',
  'BEATS',
  'SAMPLING',
  'DRUMS',
  'HOME_RECORDING',
  'INSTRUMENTS',
  'LIVE_SHOWS',
  'TOUR_DATES',
  'HOUSE_SHOWS',
  'FESTIVALS',
  'MUSIC_VIDEOS',
  'LIVE_VIDEOS',
  'ALBUM_ART',
  'POSTERS_AND_FLYERS',
  'PHOTOGRAPHY',
  'ZINES_AND_PRINT',
  'REVIEWS',
  'INTERVIEWS',
  'RADIO_AND_CHARTS',
] as const;

export const BOARD_MESSAGE_STATUSES = ['HELD', 'APPROVED', 'REMOVED'] as const;
export const BOARD_MEMBER_ROLES = ['MEMBER', 'MODERATOR'] as const;
export const BOARD_ATTACHMENT_KINDS = ['AUDIO', 'VIDEO'] as const;
export const BOARD_PICK_KINDS = ['tag', 'category'] as const;
