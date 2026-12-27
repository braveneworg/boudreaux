/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  BOARD_ATTACHMENT_KINDS,
  BOARD_CATEGORIES,
  BOARD_MEMBER_ROLES,
  BOARD_MESSAGE_STATUSES,
} from '../enums';
import {
  list,
  oneOf,
  oneOfWithDefault,
  optional,
  required,
  stampedNow,
  withDefault,
} from '../fields';
import {
  CREATED,
  CREATED_AND_UPDATED,
  Int64,
  Mixed,
  ObjectId,
  defineModel,
  index,
  unique,
} from '../kit';

/** The message board (ADR-0032): a user's standing, topics, messages, attachments and votes. */

export const boardMember = defineModel(
  'BoardMember',
  'boardMembers',
  {
    userId: required(ObjectId),
    role: oneOfWithDefault(BOARD_MEMBER_ROLES, 'MEMBER'),
    removedAt: optional(Date),
    removedBy: optional(ObjectId),
    announcementsReadAt: optional(Date),
    attachAllowedAt: optional(Date),
    attachAllowedBy: optional(ObjectId),
    attachExemptAt: optional(Date),
    attachExemptBy: optional(ObjectId),
    createdAt: stampedNow,
    updatedAt: stampedNow,
  },
  {
    timestamps: CREATED_AND_UPDATED,
    indexes: [
      unique({ userId: 1 }),
      index({ role: 1 }),
      index({ removedAt: 1 }),
      index({ attachAllowedAt: 1 }),
    ],
  }
);

export const boardTopic = defineModel(
  'BoardTopic',
  'boardTopics',
  {
    creatorId: required(ObjectId),
    title: required(String),
    description: required(String),
    category: oneOfWithDefault(BOARD_CATEGORIES, 'GENERAL'),
    tags: list(String),
    accent: required(String),
    replyCount: withDefault(Int64, 0),
    creatorRemovedAt: optional(Date),
    archivedAt: optional(Date),
    archivedBy: optional(ObjectId),
    createdAt: stampedNow,
    updatedAt: stampedNow,
  },
  { timestamps: CREATED_AND_UPDATED, indexes: [index({ createdAt: 1 }), index({ creatorId: 1 })] }
);

/**
 * A message in a topic. One with `isDescription` is what the topic's creator
 * wrote about it (ADR-0039): it is shown under the topic's title, and no list or
 * count of messages does. A row without the field is a message like any
 * other.
 *
 * `archivedAt` marks one a moderator archived by itself, `threadArchivedAt` a
 * reply that went with its thread, and `topicArchivedAt` one that went with
 * its topic. Each is cleared only by restoring what set it.
 */
export const boardMessage = defineModel(
  'BoardMessage',
  'boardMessages',
  {
    topicId: required(ObjectId),
    authorId: required(ObjectId),
    parentId: optional(ObjectId),
    bodyHtml: required(String),
    bodyText: required(String),
    hasLink: withDefault(Boolean, false),
    status: oneOfWithDefault(BOARD_MESSAGE_STATUSES, 'APPROVED'),
    decidedAt: optional(Date),
    decidedBy: optional(ObjectId),
    hiddenAt: optional(Date),
    archivedAt: optional(Date),
    archivedBy: optional(ObjectId),
    threadArchivedAt: optional(Date),
    topicArchivedAt: optional(Date),
    upCount: withDefault(Int64, 0),
    downCount: withDefault(Int64, 0),
    replyCount: withDefault(Int64, 0),
    isDescription: withDefault(Boolean, false),
    createdAt: stampedNow,
    updatedAt: stampedNow,
  },
  {
    timestamps: CREATED_AND_UPDATED,
    indexes: [
      index({ topicId: 1, parentId: 1, createdAt: 1 }),
      index({ parentId: 1, createdAt: 1 }),
      index({ authorId: 1, createdAt: 1 }),
      index({ status: 1, createdAt: 1 }),
    ],
  }
);

/**
 * A video or audio file attached to a message, and the re-encode job that
 * copies it (ADR-0034). `discardedAt` marks a draft its member removed while
 * it was re-encoding: the row is no draft from then on, and is deleted with
 * its files once that re-encode settles. A row without the field is not
 * marked.
 */
export const boardAttachment = defineModel(
  'BoardAttachment',
  'boardAttachments',
  {
    authorId: required(ObjectId),
    messageId: optional(ObjectId),
    kind: oneOf(BOARD_ATTACHMENT_KINDS),
    fileName: required(String),
    uploadKey: required(String),
    uploadBytes: required(Int64),
    uploadType: required(String),
    copyKey: optional(String),
    cardKey: optional(String),
    posterKey: optional(String),
    copyBytes: optional(Int64),
    width: optional(Int64),
    height: optional(Int64),
    durationSeconds: optional(Int64),
    reencodeStatus: optional(String),
    reencodeError: optional(String),
    reencodeStartedAt: optional(Date),
    reencodeJobToken: optional(String),
    reencodeProgress: optional(Mixed),
    discardedAt: optional(Date),
    createdAt: stampedNow,
  },
  {
    timestamps: CREATED,
    indexes: [
      unique({ uploadKey: 1 }),
      index({ authorId: 1, messageId: 1 }),
      index({ messageId: 1 }),
    ],
  }
);

/**
 * A picture uploaded for a message's body, and the re-encode job that copies
 * it (ADR-0039). It has a collection of its own, apart from
 * `boardAttachments`: a version that predates pictures reads every row there
 * as video or audio. `songFileId` names a track file and, as a playlist
 * item's does, may outlive it.
 */
export const boardPicture = defineModel(
  'BoardPicture',
  'boardPictures',
  {
    authorId: required(ObjectId),
    messageId: optional(ObjectId),
    alt: withDefault(String, ''),
    songFileId: optional(ObjectId),
    uploadKey: required(String),
    uploadBytes: required(Int64),
    uploadType: required(String),
    copyKey: optional(String),
    cardKey: optional(String),
    copyBytes: optional(Int64),
    width: optional(Int64),
    height: optional(Int64),
    reencodeStatus: optional(String),
    reencodeError: optional(String),
    reencodeStartedAt: optional(Date),
    reencodeJobToken: optional(String),
    reencodeProgress: optional(Mixed),
    createdAt: stampedNow,
  },
  {
    timestamps: CREATED,
    indexes: [
      unique({ uploadKey: 1 }),
      index({ authorId: 1, messageId: 1 }),
      index({ messageId: 1 }),
    ],
  }
);

/**
 * One user's thumbs up (1) or down (-1) on one message; `topicId` kept for
 * Trending. Trending counts the votes since a moment in every topic, and
 * every open board asks for it again as it polls: the index that leads with
 * `createdAt` holds both fields the count reads, so it never loads a vote.
 */
export const boardVote = defineModel(
  'BoardVote',
  'boardVotes',
  {
    messageId: required(ObjectId),
    topicId: required(ObjectId),
    userId: required(ObjectId),
    value: required(Int64),
    createdAt: stampedNow,
  },
  {
    timestamps: CREATED,
    indexes: [
      unique({ messageId: 1, userId: 1 }),
      index({ topicId: 1, createdAt: 1 }),
      index({ createdAt: 1, topicId: 1 }),
    ],
  }
);
