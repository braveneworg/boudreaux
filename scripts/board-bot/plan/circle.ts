/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BOTS, type Bot } from './cast';
import { seededRandom } from './random';

/** How many of the bots take part in one topic. */
export const CIRCLE_SIZE = 12;

/**
 * The bots who write, answer and vote in a topic: always the same ones for
 * the same topic, the keenest first. They know each other, and a run opens
 * each topic for a dozen bots and not for all 44.
 */
export const circleOf = (topicId: string): Bot[] =>
  seededRandom(topicId).shuffled(BOTS).slice(0, CIRCLE_SIZE);
