/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { ARTISTS, cataloguedBy } from '../phrases/catalogue';
import { expandPhrase, type Slots } from '../phrases/expand';
import {
  ABOUT_AN_ARTIST,
  ABOUT_A_RECORD,
  ABOUT_A_VIDEO,
  EMOJI,
  REPLIES,
  TO_ONE_MEMBER,
  UNWANTED,
  WITH_A_CLIP,
  WITH_A_PICTURE,
} from '../phrases/small-talk';

import type { TopicWords } from '../phrases/topic-words';
import type { Body, Segment } from './body';
import type { SeededRandom } from './random';

/** How often a message has each of these. */
const ODDS = { second: 0.55, ask: 0.6, mention: 0.08, emoji: 0.14, mark: 0.12, paragraph: 0.2 };
const REPLY_ODDS = { second: 0.35, mention: 0.25, emoji: 0.12 };

/** The records, videos and artists a message of this moment may name. */
const slotsAt = (at: Date): Slots => {
  const { records, videos } = cataloguedBy(at);
  return {
    record: records.map(({ name }) => name),
    video: videos.map(({ name }) => name),
    artist: ARTISTS.map(({ name }) => name),
  };
};

const said = (text: string, mark?: 'bold' | 'italic'): Segment => ({
  kind: 'text',
  text,
  ...(mark && { mark }),
});
const SPACE = said(' ');

/** Sentences one after another, some on a new line, one of them perhaps in bold or italics. */
const written = (sentences: readonly string[], random: SeededRandom): Body => {
  const marked = random.chance(ODDS.mark) ? random.below(sentences.length) : -1;
  const mark = random.pick(['bold', 'italic'] as const);

  return sentences.flatMap((sentence, index): Segment[] => {
    const words = said(sentence, index === marked ? mark : undefined);
    if (index === 0) return [words];
    return [random.chance(ODDS.paragraph) ? { kind: 'paragraph' } : SPACE, words];
  });
};

interface ThreadInput {
  words: Pick<TopicWords, 'lines' | 'asks'>;
  /** When it will be dated: it names nothing that was not out by then. */
  at: Date;
  /** The usernames it may mention. */
  others: readonly string[];
  random: SeededRandom;
}

/** A message that starts a thread. */
export const composeThread = ({ words, at, others, random }: ThreadInput): Body => {
  const slots = slotsAt(at);
  const [first = '', second = ''] = random.shuffled(words.lines);
  const phrases = [
    first,
    ...(random.chance(ODDS.second) ? [second] : []),
    ...(random.chance(ODDS.ask) ? [random.pick(words.asks)] : []),
    ...(random.chance(ODDS.mention) ? [random.pick(TO_ONE_MEMBER)] : []),
  ];
  const sentences = phrases.map((phrase) =>
    expandPhrase(phrase, { ...slots, name: others }, random)
  );
  const body = written(sentences, random);

  return random.chance(ODDS.emoji) ? [...body, said(` ${random.pick(EMOJI)}`)] : body;
};

/** What a reply is made of. */
interface ReplyInput {
  /** The username of whoever it answers. */
  to: string;
  random: SeededRandom;
}

/** An answer to a message `to` wrote. */
export const composeReply = ({ to, random }: ReplyInput): Body => {
  const [first = '', second = ''] = random.shuffled(REPLIES);
  const sentences = [first, ...(random.chance(REPLY_ODDS.second) ? [second] : [])].map((phrase) =>
    expandPhrase(phrase, {}, random)
  );

  return [
    ...(random.chance(REPLY_ODDS.mention) ? [said(`@${to} `)] : []),
    said(sentences.join(' ')),
    ...(random.chance(REPLY_ODDS.emoji) ? [said(` ${random.pick(EMOJI)}`)] : []),
  ];
};

/** What a post with a link points at. */
export interface LinkSubject {
  kind: 'record' | 'video' | 'artist';
  name: string;
  by: string;
  link: string;
}

const phrasesAbout = (kind: LinkSubject['kind']): readonly string[] => {
  if (kind === 'artist') return ABOUT_AN_ARTIST;
  return kind === 'record' ? ABOUT_A_RECORD : ABOUT_A_VIDEO;
};

/** What a message with a link is made of. */
interface LinkInput {
  subject: LinkSubject;
  random: SeededRandom;
}

/** A message about one thing on the site, which ends with its address. */
export const composeWithLink = ({ subject: { kind, name, by, link }, random }: LinkInput): Body => [
  said(
    `${expandPhrase(random.pick(phrasesAbout(kind)), { [kind]: [name], artist: [by] }, random)} `
  ),
  { kind: 'link', url: link },
];

/** What an unwanted post links to: a site kept for examples, which belongs to nobody. */
export const UNWANTED_ADDRESS = 'https://example.com/offer/';

/** A message the moderators will remove. */
export const composeUnwanted = (random: SeededRandom): Body => [
  said(`${expandPhrase(random.pick(UNWANTED), {}, random)} `),
  { kind: 'link', url: `${UNWANTED_ADDRESS}${random.below(9000) + 1000}` },
];

/** The words over a picture a bot drew. */
export const composeWithPicture = (random: SeededRandom): Body => [
  said(expandPhrase(random.pick(WITH_A_PICTURE), {}, random)),
];

/** The words over a clip of the board. */
export const composeWithClip = (clip: string, random: SeededRandom): Body => [
  said(expandPhrase(random.pick(WITH_A_CLIP), { clip: [clip] }, random)),
];
