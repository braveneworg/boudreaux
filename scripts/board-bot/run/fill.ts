/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { TOPIC_WORDS } from '../phrases/words';
import { planDecisions } from '../plan/decisions';
import { seededRandom } from '../plan/random';
import { planReplies } from '../plan/replies';
import { targetsFor } from '../plan/targets';
import { planThreads, type Clip } from '../plan/threads';
import { planTopics, redateTopics } from '../plan/topics';
import { planVotes } from '../plan/votes';
import { readBoard, type BoardState } from './board-state';
import { answerAndVote, decideHeld, postThreads, startTopics, type Names } from './phases';

import type { Span } from '../plan/calendar';
import type { SeededRandom } from '../plan/random';
import type { Shift } from './shift';

/** A pass makes up for what failed in the one before; what fails three times will fail again. */
const PASSES = 3;

interface FillInput {
  /** How many threads the board is to have. */
  threads: number;
  span: Span;
  clips: readonly Clip[];
  clipsFolder: string;
}

const TITLES = new Set(TOPIC_WORDS.map(({ title }) => title));

const namesIn = ({ ids, topics }: BoardState): Names => ({
  ids,
  titles: new Map(topics.map(({ id, title }) => [id, title])),
});

/** A generator of its own for each step, and another one when the board has grown since. */
const randomFor = (step: string, { already }: BoardState): SeededRandom =>
  seededRandom(`${step} after ${already.length}`);

const fillTopics = async (shift: Shift, { span }: FillInput): Promise<void> => {
  for (let pass = 0; pass < PASSES; pass += 1) {
    const state = await readBoard(shift.database);
    const random = randomFor(`topics ${pass}`, state);
    for (const { id, at } of redateTopics(state.topics, { span, random })) {
      await shift.dates.topic(id, at);
    }
    const have = state.topics.filter(({ title }) => TITLES.has(title));
    const missing = planTopics({ have: have.map(({ category }) => category), span, random });
    if (missing.length === 0) return;
    shift.say(`Starting ${missing.length} topics`);
    await startTopics(shift, missing, namesIn(state));
  }
};

/** Decides whatever waits, and answers with the board as it is then. */
const settleHeld = async (shift: Shift, { span }: FillInput): Promise<BoardState> => {
  let state = await readBoard(shift.database);
  for (let pass = 0; pass < PASSES && state.held.length > 0; pass += 1) {
    shift.say(`Deciding on ${state.held.length} messages that wait`);
    const random = randomFor(`held ${pass}`, state);
    await decideHeld(shift, planDecisions({ held: state.held, span, random }), namesIn(state));
    state = await readBoard(shift.database);
  }
  return state;
};

const fillThreads = async (shift: Shift, input: FillInput): Promise<void> => {
  const { threads, span, clipsFolder } = input;
  const clips = input.clips.slice(0, threads);
  for (let pass = 0; pass < PASSES; pass += 1) {
    const state = await settleHeld(shift, input);
    const random = randomFor(`threads ${pass}`, state);
    const planned = planThreads({
      topics: state.topics.filter(({ title }) => TITLES.has(title)),
      targets: targetsFor(threads),
      have: state.have,
      clips: clips.filter(({ file }) => !state.clips.includes(file)),
      already: state.already,
      span,
      random,
    });
    if (planned.length === 0) return;
    shift.say(`Writing ${planned.length} threads`);
    await postThreads(shift, planned, { names: namesIn(state), clipsFolder, random });
  }
  await settleHeld(shift, input);
};

const fillAnswers = async (shift: Shift, { threads, span }: FillInput): Promise<void> => {
  const targets = targetsFor(threads);
  for (let pass = 0; pass < PASSES; pass += 1) {
    const state = await readBoard(shift.database);
    const random = randomFor(`answers ${pass}`, state);
    const replies = planReplies({
      threads: state.threads,
      target: targets.replies,
      already: state.already,
      span,
      random,
    });
    const votes = planVotes({
      messages: state.threads,
      target: targets.votes,
      cast: state.votes,
      span,
      random,
    });
    if (replies.length + votes.length === 0) return;
    shift.say(`Writing ${replies.length} replies and casting ${votes.length} votes`);
    await answerAndVote(shift, { replies, votes }, namesIn(state));
  }
};

/**
 * Brings the board up to what was asked for. Each step first reads what is
 * there and plans the rest, so it can stop anywhere and be started again.
 */
export const fillBoard = async (shift: Shift, input: FillInput): Promise<void> => {
  await fillTopics(shift, input);
  await fillThreads(shift, input);
  await fillAnswers(shift, input);
};
