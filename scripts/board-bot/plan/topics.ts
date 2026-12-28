/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { BoardCategory } from '@/lib/constants/board-categories';

import { TOPIC_WORDS } from '../phrases/words';
import { BOTS } from './cast';

import type { TopicWords } from '../phrases/topic-words';
import type { Span } from './calendar';
import type { SeededRandom } from './random';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Every account is made in the first days, and every topic started soon after. */
const ACCOUNT_DAYS = 3;
const TOPIC_DAYS = 58;

/** A topic to start. */
export interface PlannedTopic extends Pick<
  TopicWords,
  'category' | 'title' | 'description' | 'tags'
> {
  /** The username of the bot that starts it. */
  creator: string;
  at: Date;
}

/** The moment every bot has an account by. */
export const accountsBy = ({ from }: Span): Date =>
  new Date(from.getTime() + ACCOUNT_DAYS * DAY_MS);

/** The moment every topic is started by. */
const topicsBy = (span: Span): Date => new Date(accountsBy(span).getTime() + TOPIC_DAYS * DAY_MS);

/** The year the dates are in, and what draws them. */
interface Dating {
  span: Span;
  random: SeededRandom;
}

/**
 * New dates for the topics that carry the date they were really started
 * on: a run that stopped between the two left them so, and every message
 * would have to be dated after them.
 */
export const redateTopics = <T extends { at: Date }>(
  topics: readonly T[],
  { span, random }: Dating
): T[] => {
  const from = accountsBy(span).getTime();
  const length = topicsBy(span).getTime() - from;
  return topics
    .filter(({ at }) => at > topicsBy(span))
    .map((topic) => ({ ...topic, at: new Date(from + Math.floor(length * random.fraction())) }));
};

interface TopicsInput {
  /** The categories in which a bot's topic is on the board already. */
  have: readonly BoardCategory[];
  span: Span;
  random: SeededRandom;
}

/**
 * The topics that are missing, in the order they are dated: General first,
 * the rest in any order. Each bot starts one, so none comes near the
 * board's limit of five a day.
 */
export const planTopics = ({ have, span, random }: TopicsInput): PlannedTopic[] => {
  const [general, ...others] = TOPIC_WORDS;
  const creators = random.shuffled(BOTS);
  const step = (TOPIC_DAYS * DAY_MS) / TOPIC_WORDS.length;
  const start = accountsBy(span).getTime();

  return [general, ...random.shuffled(others)]
    .filter((words) => words !== undefined)
    .map(({ category, title, description, tags }, index) => ({
      category,
      title,
      description,
      tags,
      creator: creators.at(index)?.username ?? '',
      at: new Date(start + Math.floor(step * (index + 0.1 + 0.8 * random.fraction()))),
    }))
    .filter(({ category }) => !have.includes(category));
};
