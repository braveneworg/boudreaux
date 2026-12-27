/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ContractModel, StoredRows } from './stored-rows';

/** A unique index: its model and fields, and its name in the schema. */
export type UniqueIndex = {
  [M in ContractModel]: {
    model: M;
    fields: ReadonlyArray<keyof StoredRows[M] & string>;
    name: string;
  };
}[ContractModel];

/** The unique indexes a contract spec needs MongoDB to enforce. Add one here when a spec does. */
export const UNIQUE_INDEXES: readonly UniqueIndex[] = [
  {
    model: 'account',
    fields: ['providerId', 'accountId'],
    name: 'Account_providerId_accountId_key',
  },
  {
    model: 'boardArchivedPick',
    fields: ['kind', 'value'],
    name: 'BoardArchivedPick_kind_value_key',
  },
  { model: 'boardAttachment', fields: ['uploadKey'], name: 'BoardAttachment_uploadKey_key' },
  { model: 'boardMember', fields: ['userId'], name: 'BoardMember_userId_key' },
  { model: 'boardPicture', fields: ['uploadKey'], name: 'BoardPicture_uploadKey_key' },
  {
    model: 'playlist',
    fields: ['ownerId', 'title'],
    name: 'Playlist_ownerId_title_key',
  },
  { model: 'producer', fields: ['name'], name: 'Producer_name_key' },
  { model: 'release', fields: ['title'], name: 'Release_title_key' },
  {
    model: 'releaseDigitalFormat',
    fields: ['releaseId', 'formatType'],
    name: 'ReleaseDigitalFormat_releaseId_formatType_key',
  },
  {
    model: 'releaseDigitalFormatFile',
    fields: ['formatId', 'trackNumber'],
    name: 'ReleaseDigitalFormatFile_formatId_trackNumber_key',
  },
  {
    model: 'releasePurchase',
    fields: ['stripePaymentIntentId'],
    name: 'ReleasePurchase_stripePaymentIntentId_key',
  },
  {
    model: 'releasePurchase',
    fields: ['userId', 'releaseId'],
    name: 'ReleasePurchase_userId_releaseId_key',
  },
  { model: 'session', fields: ['token'], name: 'Session_token_key' },
  { model: 'siteSettings', fields: ['key'], name: 'SiteSettings_key_key' },
  { model: 'user', fields: ['email'], name: 'User_email_key' },
  {
    model: 'videoArtist',
    fields: ['videoId', 'artistId'],
    name: 'VideoArtist_videoId_artistId_key',
  },
];
