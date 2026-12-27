/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { archivedAndRestored, deletedForGood } from './archive';
import { answer, browse, filter, postMessage, signIn, startTopic, vote } from './basics';
import {
  appoints,
  approves,
  linkWaits,
  memberRemoved,
  removes,
  reports,
  superUserMade,
  superUserPosts,
} from './staff';
import {
  emoji,
  formatting,
  pictureOnPhone,
  searchOnDesktop,
  searchOnPhone,
  topicWithPicture,
} from './writing';

import type { Scene } from '../stage';

const ADMIN = 'label-desk-bot';
const MODERATOR = 'house-lights-bot';
const PHONE_MODERATOR = 'stage-left-bot';

const DESKTOP: ReadonlyArray<readonly [string, Scene]> = [
  ['sign-in', signIn('side-b-bot')],
  ['browse', browse('crate-dust-bot')],
  [
    'start-topic',
    startTopic('liner-notes-bot', {
      title: 'Thank-yous in the liner notes',
      description: 'Who gets thanked, and who gets thanked twice? Post the best ones.',
      category: 'Vinyl',
      tags: 'liner-notes, vinyl, community',
    }),
  ],
  ['topic-picture', topicWithPicture('poster-press-bot')],
  ['post', postMessage('tape-hiss-bot', 0, 'Played this twice before my coffee was ready.')],
  ['reply', answer('low-end-bot', 1, 'Same here, and louder the second time.')],
  ['vote', vote('front-row-bot', 2)],
  ['formatting', formatting('late-snare-bot')],
  ['emoji', emoji('ear-plugs-bot')],
  ['search', searchOnDesktop('dollar-bin-bot')],
  ['filter', filter('paper-flyer-bot')],
  ['link-waits', linkWaits('merch-table-bot')],
  ['moderator-approves', approves(MODERATOR, 'van-window-bot')],
  ['moderator-removes', removes(MODERATOR, 'back-row-bot')],
  ['super-user-made', superUserMade(ADMIN, 'mono-mix-bot')],
  ['super-user-posts', superUserPosts('film-crew-bot')],
  ['admin-appoints', appoints(ADMIN, 'gate-fold-bot')],
  ['report', reports('room-tone-bot', 'back-row-bot')],
  ['member-removed', memberRemoved(ADMIN, 'last-train-bot')],
  ['archive', archivedAndRestored(MODERATOR, 'ghost-note-bot')],
  ['delete-for-good', deletedForGood(ADMIN, 'spare-verse-bot')],
];

const PHONE: ReadonlyArray<readonly [string, Scene]> = [
  ['sign-in', signIn('two-am-radio-bot')],
  ['browse', browse('elm-city-bot')],
  [
    'start-topic',
    startTopic('porch-singer-bot', {
      title: 'Songs for the walk home',
      description: 'What do you put on after a show?',
      category: 'Songwriting',
      tags: 'songwriting, live',
    }),
  ],
  ['post', postMessage('load-in-bot', 1, 'Heard it in the van. Had to pull over.')],
  ['reply', answer('kitchen-gig-bot', 0, 'You are not the only one.')],
  ['vote', vote('red-light-bot', 1)],
  ['picture', pictureOnPhone('half-chorus-bot')],
  ['search', searchOnPhone('second-verse-bot')],
  ['filter', filter('long-stapler-bot')],
  ['moderator-approves', approves(PHONE_MODERATOR, 'slow-fader-bot')],
];

/** What is played in each clip, by the clip's file. */
export const SCENES: ReadonlyMap<string, Scene> = new Map([
  ...DESKTOP.map(([name, scene]) => [`desktop-${name}.mp4`, scene] as const),
  ...PHONE.map(([name, scene]) => [`phone-${name}.mp4`, scene] as const),
]);
