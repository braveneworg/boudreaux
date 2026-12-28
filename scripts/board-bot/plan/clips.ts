/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { Clip } from './threads';

export type Screen = 'desktop' | 'phone';

/** A clip the bots film of the board and then post on it. */
export interface PlannedClip extends Clip {
  screen: Screen;
}

const filmedOn =
  (screen: Screen) =>
  ([name, about]: readonly [string, string]): PlannedClip => ({
    file: `${screen}-${name}.mp4`,
    about,
    screen,
  });

const DESKTOP: ReadonlyArray<readonly [string, string]> = [
  // What every member can do.
  ['sign-in', 'signing in with a link by email'],
  ['browse', 'browsing the topics and sorting them'],
  ['start-topic', 'starting a topic'],
  ['topic-picture', 'starting a topic with a picture'],
  ['post', 'posting a message'],
  ['reply', 'answering in a thread'],
  ['vote', 'voting on a message'],
  ['formatting', 'bold, italics and mentions'],
  ['emoji', 'finding the right emoji'],
  ['search', 'searching the whole board'],
  ['filter', 'narrowing the list to a tag or a category'],
  // What the board's roles do.
  ['link-waits', 'why a post with a link waits'],
  ['moderator-approves', 'a moderator lets a post through'],
  ['moderator-removes', 'a moderator removes a post'],
  ['super-user-made', 'how somebody becomes a super user'],
  ['super-user-posts', 'a super user posts a picture at once'],
  ['admin-appoints', 'an admin appoints a moderator'],
  ['report', 'reporting abuse'],
  ['member-removed', 'a member is removed, and let back'],
  ['archive', 'a topic is archived, and restored'],
  ['delete-for-good', 'an admin deletes a message for good'],
  // The bots themselves.
  ['fill', 'how the bots filled the board'],
  ['clear', 'how the bots’ posts are cleared again'],
];

const PHONE: ReadonlyArray<readonly [string, string]> = [
  ['sign-in', 'signing in on a phone'],
  ['browse', 'browsing the board on a phone'],
  ['start-topic', 'starting a topic on a phone'],
  ['post', 'posting from a phone'],
  ['reply', 'answering from a phone'],
  ['vote', 'voting with a thumb'],
  ['picture', 'adding a picture on a phone'],
  ['search', 'searching on a phone'],
  ['filter', 'picking a tag on a phone'],
  ['moderator-approves', 'a moderator at work on a phone'],
];

/** The 33 clips the owner approved, in that order. */
export const CLIPS: readonly PlannedClip[] = [
  ...DESKTOP.map(filmedOn('desktop')),
  ...PHONE.map(filmedOn('phone')),
];
