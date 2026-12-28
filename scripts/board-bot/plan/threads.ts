/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { BoardCategory } from '@/lib/constants/board-categories';

import { TOPIC_WORDS } from '../phrases/words';
import { bodyText, plainWords, type Body } from './body';
import { busyMoment, minuteBook, type Span, type Written } from './calendar';
import { botsWith, type Bot } from './cast';
import { circleOf } from './circle';
import { composeThread, composeUnwanted, composeWithClip, composeWithPicture } from './compose';
import { composeLinkPost, linkSubjects, type DatedSubject } from './link-posts';
import { shares, type Targets } from './targets';

import type { SeededRandom } from './random';

const HOUR_MS = 60 * 60 * 1000;
/** Over 1, the first of a topic's circle write more than the last. */
const EAGERNESS = 1.5;
/** How often a message that was said before is written again. */
const REWRITES = 40;

/** A topic as it stands: how many of the bots' threads its readers see. */
export interface TopicState {
  id: string;
  category: BoardCategory;
  at: Date;
  have: number;
}

/** A clip of the board that is not on it yet. */
export interface Clip {
  file: string;
  /** What it shows, as the end of a sentence. */
  about: string;
}

/** What a thread carries besides its words. */
export type ThreadContent =
  | { kind: 'words' }
  | { kind: 'link'; subject: DatedSubject }
  | { kind: 'picture' }
  | { kind: 'clip'; clip: Clip }
  | { kind: 'unwanted' };

export interface PlannedThread {
  topicId: string;
  author: string;
  /** When it is to be dated. A clip keeps the moment it is posted instead: it shows a full board. */
  at: Date;
  body: Body;
  content: ThreadContent;
}

interface ThreadsInput {
  topics: readonly TopicState[];
  targets: Targets;
  /** How much of each kind the board holds. */
  have: Pick<Targets, 'links' | 'pictures' | 'unwanted'>;
  /** The clips that are not on the board. */
  clips: readonly Clip[];
  /** What the bots wrote before. */
  already: ReadonlyArray<Written & { text: string }>;
  span: Span;
  random: SeededRandom;
}

/** What to carry, thread by thread, for the ones still missing. The rest are words alone. */
const contentsFor = ({ targets, have, clips, already, random }: ThreadsInput): ThreadContent[] => [
  ...clips.map((clip): ThreadContent => ({ kind: 'clip', clip })),
  ...linkSubjects({ count: targets.links - have.links, already, random }).map(
    (subject): ThreadContent => ({
      kind: 'link',
      subject,
    })
  ),
  ...Array.from({ length: Math.max(0, targets.pictures - have.pictures) }, (): ThreadContent => ({
    kind: 'picture',
  })),
];

/**
 * The topic of each missing thread, in turns: every topic comes by before
 * one comes by again, so what is handed out first lands in as many topics
 * as there are.
 */
const placesFor = ({ topics, targets, random }: ThreadsInput): TopicState[] => {
  const heights = shares(targets.threads, topics.length);
  const missing = random
    .shuffled(
      topics.map((topic, index) => ({ topic, count: (heights.at(index) ?? 0) - topic.have }))
    )
    .filter(({ count }) => count > 0);
  const tallest = Math.max(0, ...missing.map(({ count }) => count));

  return Array.from({ length: tallest }, (_, turn) =>
    missing.filter(({ count }) => count > turn).map(({ topic }) => topic)
  ).flat();
};

/** The members whose links and pictures wait for a moderator, or who attach at once. */
const isPoster = ({ role }: Bot): boolean => role === 'member' || role === 'super';

/**
 * Every thread that is missing from the board, oldest first: each topic is
 * filled to the same height, and what the moderators will remove comes on
 * top of that.
 */
export const planThreads = (input: ThreadsInput): PlannedThread[] => {
  const { topics, targets, have, already, span, random } = input;
  const book = minuteBook(already);
  const said = new Set(already.map(({ text }) => plainWords(text)));

  const authorOf = (topicId: string, { kind }: ThreadContent): string => {
    if (kind === 'clip') return random.pick(botsWith('super')).username;
    const here = circleOf(topicId).filter((bot) => kind === 'words' || isPoster(bot));
    return here[Math.floor(here.length * random.fraction() ** EAGERNESS)]?.username ?? '';
  };

  const dateOf = (topic: TopicState, content: ThreadContent, author: string): Date => {
    const from = Math.max(
      topic.at.getTime() + HOUR_MS,
      content.kind === 'link' ? content.subject.from.getTime() : 0
    );
    const to = Math.max(from, span.to.getTime() - HOUR_MS);
    return book.claim(author, busyMoment({ from: new Date(from), to: new Date(to) }, random));
  };

  const wordsOf = (topic: TopicState, at: Date, author: string): Body => {
    const words = TOPIC_WORDS.find(({ category }) => category === topic.category);
    if (!words) throw new Error(`No words for ${topic.category}`);
    const others = circleOf(topic.id)
      .map(({ username }) => username)
      .filter((username) => username !== author);
    for (let tries = 0; tries < REWRITES; tries += 1) {
      const body = composeThread({ words, at, others, random });
      if (!said.has(plainWords(bodyText(body)))) return body;
    }
    throw new Error(`Nothing new to say in ${topic.category}`);
  };

  const bodyOf = (topic: TopicState, content: ThreadContent, at: Date, author: string): Body => {
    switch (content.kind) {
      case 'words':
        return wordsOf(topic, at, author);
      case 'link':
        return composeLinkPost(content.subject, random);
      case 'picture':
        return composeWithPicture(random);
      case 'clip':
        return composeWithClip(content.clip.about, random);
      case 'unwanted':
        return composeUnwanted(random);
    }
  };

  const threadIn = (topic: TopicState, content: ThreadContent): PlannedThread => {
    const author = authorOf(topic.id, content);
    const at = dateOf(topic, content, author);
    const body = bodyOf(topic, content, at, author);
    said.add(plainWords(bodyText(body)));
    return { topicId: topic.id, author, at, body, content };
  };

  const contents = contentsFor(input);
  const missing = placesFor(input);
  // Clips filmed on a board that is full are posted on top of it, each in a topic of its own.
  const onTop = random.shuffled(topics).slice(0, Math.max(0, input.clips.length - missing.length));
  const unwanted = Math.max(0, targets.unwanted - have.unwanted);

  return [
    ...[...missing, ...onTop].map((topic, index) =>
      threadIn(topic, contents.at(index) ?? { kind: 'words' })
    ),
    ...Array.from({ length: unwanted }, () => threadIn(random.pick(topics), { kind: 'unwanted' })),
  ].sort((left, right) => left.at.getTime() - right.at.getTime());
};
