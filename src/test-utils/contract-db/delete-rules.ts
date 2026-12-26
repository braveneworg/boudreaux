/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ContractModel, StoredRows } from './stored-rows';

/** What happens to the rows that point at a record when it is deleted: see "delete rule" in `CONTEXT.md`. */
export type DeleteRuleKind = 'cascade' | 'restrict' | 'set null';

/** One relation: the field of the child that names the parent, and what a delete of the parent does. */
export type DeleteRule = {
  [M in ContractModel]: {
    parent: ContractModel;
    child: M;
    field: keyof StoredRows[M] & string;
    rule: DeleteRuleKind;
  };
}[ContractModel];

/**
 * What the contract specs expect of every relation, written out rather than
 * read from the schema: a rule that changes there has to change here too.
 * `delete-rule-parity.spec.ts` holds it to the schemas package,
 * `delete-records.contract.spec.ts` holds the delete function to it, and
 * the package's `apply-delete-rules.contract.spec.ts` its own walk.
 */
export const DELETE_RULES: readonly DeleteRule[] = [
  { parent: 'artist', child: 'tourDateHeadliner', field: 'artistId', rule: 'cascade' },
  { parent: 'artist', child: 'artistBioImage', field: 'artistId', rule: 'restrict' },
  { parent: 'artist', child: 'artistBioLink', field: 'artistId', rule: 'restrict' },
  { parent: 'artist', child: 'artistFeaturedArtist', field: 'artistId', rule: 'restrict' },
  { parent: 'artist', child: 'artistLabel', field: 'artistId', rule: 'restrict' },
  { parent: 'artist', child: 'artistMember', field: 'artistId', rule: 'restrict' },
  { parent: 'artist', child: 'artistMember', field: 'memberId', rule: 'restrict' },
  { parent: 'artist', child: 'artistRelease', field: 'artistId', rule: 'restrict' },
  { parent: 'artist', child: 'artistUrl', field: 'artistId', rule: 'restrict' },
  { parent: 'artist', child: 'videoArtist', field: 'artistId', rule: 'restrict' },
  { parent: 'artist', child: 'url', field: 'artistId', rule: 'set null' },
  { parent: 'boardMessage', child: 'boardAttachment', field: 'messageId', rule: 'cascade' },
  { parent: 'boardMessage', child: 'boardPicture', field: 'messageId', rule: 'cascade' },
  { parent: 'boardMessage', child: 'boardVote', field: 'messageId', rule: 'cascade' },
  { parent: 'boardTopic', child: 'boardMessage', field: 'topicId', rule: 'cascade' },
  {
    parent: 'featuredArtist',
    child: 'artistFeaturedArtist',
    field: 'featuredArtistId',
    rule: 'restrict',
  },
  { parent: 'featuredArtist', child: 'artist', field: 'featuredArtistId', rule: 'set null' },
  { parent: 'playlist', child: 'playlistItem', field: 'playlistId', rule: 'cascade' },
  { parent: 'producer', child: 'videoProducer', field: 'producerId', rule: 'restrict' },
  { parent: 'release', child: 'releaseDigitalFormat', field: 'releaseId', rule: 'cascade' },
  { parent: 'release', child: 'releaseDownload', field: 'releaseId', rule: 'cascade' },
  { parent: 'release', child: 'releasePurchase', field: 'releaseId', rule: 'cascade' },
  { parent: 'release', child: 'artistRelease', field: 'releaseId', rule: 'restrict' },
  { parent: 'release', child: 'releaseUrl', field: 'releaseId', rule: 'restrict' },
  { parent: 'release', child: 'featuredArtist', field: 'releaseId', rule: 'set null' },
  { parent: 'release', child: 'image', field: 'releaseId', rule: 'set null' },
  { parent: 'release', child: 'url', field: 'releaseId', rule: 'set null' },
  {
    parent: 'releaseDigitalFormat',
    child: 'releaseDigitalFormatFile',
    field: 'formatId',
    rule: 'cascade',
  },
  {
    parent: 'releaseDigitalFormat',
    child: 'featuredArtist',
    field: 'digitalFormatId',
    rule: 'set null',
  },
  { parent: 'tour', child: 'tourDate', field: 'tourId', rule: 'cascade' },
  { parent: 'tour', child: 'tourImage', field: 'tourId', rule: 'cascade' },
  { parent: 'tourDate', child: 'tourDateHeadliner', field: 'tourDateId', rule: 'cascade' },
  { parent: 'tourDate', child: 'tourDateImage', field: 'tourDateId', rule: 'cascade' },
  { parent: 'url', child: 'releaseUrl', field: 'urlId', rule: 'restrict' },
  { parent: 'url', child: 'image', field: 'urlId', rule: 'set null' },
  { parent: 'user', child: 'abuseReport', field: 'reportedUserId', rule: 'cascade' },
  { parent: 'user', child: 'abuseReport', field: 'reporterId', rule: 'cascade' },
  { parent: 'user', child: 'account', field: 'userId', rule: 'cascade' },
  { parent: 'user', child: 'bannerNotification', field: 'addedById', rule: 'cascade' },
  { parent: 'user', child: 'boardAttachment', field: 'authorId', rule: 'cascade' },
  { parent: 'user', child: 'boardMember', field: 'userId', rule: 'cascade' },
  { parent: 'user', child: 'boardMessage', field: 'authorId', rule: 'cascade' },
  { parent: 'user', child: 'boardPicture', field: 'authorId', rule: 'cascade' },
  { parent: 'user', child: 'boardTopic', field: 'creatorId', rule: 'cascade' },
  { parent: 'user', child: 'boardVote', field: 'userId', rule: 'cascade' },
  { parent: 'user', child: 'playlist', field: 'ownerId', rule: 'cascade' },
  { parent: 'user', child: 'releaseDownload', field: 'userId', rule: 'cascade' },
  { parent: 'user', child: 'releasePurchase', field: 'userId', rule: 'cascade' },
  { parent: 'user', child: 'session', field: 'userId', rule: 'cascade' },
  { parent: 'user', child: 'userDownloadQuota', field: 'userId', rule: 'cascade' },
  { parent: 'user', child: 'bannedIdentity', field: 'bannedByAdminId', rule: 'restrict' },
  { parent: 'user', child: 'bannedIdentity', field: 'userId', rule: 'set null' },
  { parent: 'user', child: 'downloadEvent', field: 'userId', rule: 'set null' },
  { parent: 'venue', child: 'tourDate', field: 'venueId', rule: 'restrict' },
  { parent: 'video', child: 'videoArtist', field: 'videoId', rule: 'restrict' },
  { parent: 'video', child: 'videoEnrichmentSuggestion', field: 'videoId', rule: 'restrict' },
  { parent: 'video', child: 'videoProducer', field: 'videoId', rule: 'restrict' },
];
