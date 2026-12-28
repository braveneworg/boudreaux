/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { VIDEOS } from '../phrases/catalogue';
import { bodyText } from './body';
import { yearBefore } from './calendar';
import { BOTS } from './cast';
import { seededRandom } from './random';
import { targetsFor } from './targets';
import { planThreads, type PlannedThread, type TopicState } from './threads';
import { planTopics } from './topics';

const YEAR = yearBefore(new Date('2026-12-27T18:00:00Z'));
const NOTHING = { links: 0, pictures: 0, unwanted: 0 };
const CLIPS = [{ file: 'desktop-reply.mp4', about: 'writing a reply' }];

const topicsWith = (have: number): TopicState[] =>
  planTopics({ have: [], span: YEAR, random: seededRandom('t') }).map(({ category, at }) => ({
    id: category,
    category,
    at,
    have,
  }));

const plan = (threads: number, have = 0, kinds = NOTHING, clips = CLIPS): PlannedThread[] =>
  planThreads({
    topics: topicsWith(have),
    targets: targetsFor(threads),
    have: kinds,
    clips,
    already: [],
    span: YEAR,
    random: seededRandom('threads'),
  });

const roleOf = (username: string) => BOTS.find((bot) => bot.username === username)?.role;
const full = plan(10_000);
const ofKind = (kind: PlannedThread['content']['kind']): PlannedThread[] =>
  full.filter(({ content }) => content.kind === kind);

describe('planThreads', () => {
  it('fills every topic to the same height, unwanted posts on top', () => {
    const wanted = full.filter(({ content }) => content.kind !== 'unwanted');
    const perTopic = topicsWith(0).map(
      ({ id }) => wanted.filter(({ topicId }) => topicId === id).length
    );

    expect(wanted).toHaveLength(10_000);
    expect([Math.min(...perTopic), Math.max(...perTopic)]).toEqual([227, 228]);
  });

  it('holds the links, pictures, clips and unwanted posts asked for', () => {
    expect([
      ofKind('link').length,
      ofKind('picture').length,
      ofKind('clip').length,
      ofKind('unwanted').length,
    ]).toEqual([475, 200, 1, 25]);
  });

  it('shares each of the label’s 31 videos as a link', () => {
    const texts = ofKind('link').map(({ body }) => bodyText(body));

    expect(
      VIDEOS.filter(({ name }) => !texts.some((text) => text.includes(name))).map(
        ({ name }) => name
      )
    ).toEqual([]);
  });

  it('dates everything after its topic and inside the year', () => {
    const started = new Map(topicsWith(0).map(({ id, at }) => [id, at.getTime()]));
    const early = full.filter(({ topicId, at }) => at.getTime() <= (started.get(topicId) ?? 0));

    expect(early).toEqual([]);
    expect(full.filter(({ at }) => at > YEAR.to)).toEqual([]);
  });

  it('dates no post about a video before the video was out', () => {
    const early = full.filter(
      ({ body, at }) => bodyText(body).includes('Nyquil') && at < new Date('2026-09-18T00:00:00Z')
    );

    expect(early).toEqual([]);
  });

  it('never has one member post twice in a minute', () => {
    const minutes = full.map(({ author, at }) => `${author} ${Math.floor(at.getTime() / 60_000)}`);

    expect(new Set(minutes).size).toBe(minutes.length);
  });

  it('says nothing twice', () => {
    const texts = full
      .filter(({ content }) => content.kind === 'words')
      .map(({ body }) => bodyText(body));

    expect(new Set(texts).size).toBe(texts.length);
  });

  it('gives clips to super users, and links to those whose links wait', () => {
    expect(ofKind('clip').map(({ author }) => roleOf(author))).toEqual(['super']);
    expect(
      [...ofKind('link'), ...ofKind('unwanted')].filter(({ author }) =>
        ['admin', 'moderator'].includes(roleOf(author) ?? '')
      )
    ).toEqual([]);
  });

  it('plans only what is missing', () => {
    const topUp = plan(10_000, 200, { links: 470, pictures: 200, unwanted: 25 }, []);

    expect(topUp).toHaveLength(10_000 - 44 * 200);
    expect(topUp.filter(({ content }) => content.kind === 'link')).toHaveLength(5);
    expect(topUp.filter(({ content }) => content.kind === 'picture')).toEqual([]);
  });

  it('repeats nothing that is on the board already', () => {
    const [first] = full.filter(({ content }) => content.kind === 'words');
    if (!first) throw new Error('Nothing was planned');
    const again = planThreads({
      topics: topicsWith(0),
      targets: targetsFor(10_000),
      have: NOTHING,
      clips: CLIPS,
      already: [{ author: first.author, at: first.at, text: bodyText(first.body) }],
      span: YEAR,
      random: seededRandom('threads'),
    });

    expect(again.map(({ body }) => bodyText(body))).not.toContain(bodyText(first.body));
  });

  it('plans nothing for a board that is full', () => {
    expect(plan(44, 1, { links: 9, pictures: 9, unwanted: 9 }, [])).toEqual([]);
  });

  it('finds a topic for each clip even when the board is full', () => {
    const clips = Array.from({ length: 33 }, (_, index) => ({
      file: `desktop-${index}.mp4`,
      about: 'writing a reply',
    }));

    const late = plan(10_000, 1000, { links: 500, pictures: 200, unwanted: 25 }, clips);

    expect(late.map(({ content }) => content.kind)).toEqual(clips.map(() => 'clip'));
    expect(new Set(late.map(({ topicId }) => topicId)).size).toBe(33);
  });
});
