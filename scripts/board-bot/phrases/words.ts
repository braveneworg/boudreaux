/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { LABEL_WORDS } from './label';
import { LIVE_WORDS } from './live';
import { MAKING_WORDS } from './making';
import { RECORDS_WORDS } from './records';
import { OTHER_SOUND_WORDS } from './sound-other';
import { RAP_WORDS } from './sound-rap';
import { TALK_WORDS } from './talk';
import { VIDEO_AND_ART_WORDS } from './video-and-art';

import type { TopicWords } from './topic-words';

/** The 44 topics the bots keep, one for each category, in the board's order. */
export const TOPIC_WORDS: readonly TopicWords[] = [
  ...RECORDS_WORDS,
  ...LABEL_WORDS,
  ...RAP_WORDS,
  ...OTHER_SOUND_WORDS,
  ...MAKING_WORDS,
  ...LIVE_WORDS,
  ...VIDEO_AND_ART_WORDS,
  ...TALK_WORDS,
];
