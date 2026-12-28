/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { TOPIC_WORDS } from '../phrases/words';
import { auditBoard } from '../plan/audit';
import { shortfalls } from '../plan/shortfalls';
import { targetsFor, withinReach } from '../plan/targets';
import { readAuditedRows } from './audited-rows';
import { readBoard } from './board-state';

import type { ToolDatabase } from '../../database/open-database';

/** Nobody is planned to answer a thread sooner. */
const HOUR_MS = 60 * 60 * 1000;

/** What a run was to leave on the board. */
interface Wanted {
  threads: number;
  clips: number;
}

/** What a run left on the board. */
export interface Report {
  /** What the bots have there, in a sentence or two. */
  summary: string;
  /** What is missing or breaks a rule: nothing, when the run did all it was to do. */
  problems: string[];
}

/** Reads what the bots have on the board, and holds it against what was asked for. */
export const reportOn = async (database: ToolDatabase, wanted: Wanted): Promise<Report> => {
  const { topics, threads, votes, have, held, clips } = await readBoard(database);
  const replies = threads.reduce((sum, thread) => sum + thread.replies, 0);
  const answerable = threads.filter(({ at }) => at.getTime() < Date.now() - HOUR_MS);
  const within = withinReach(targetsFor(wanted.threads), {
    open: answerable.length,
    clips: wanted.clips,
  });
  const missing = shortfalls([
    { what: 'topics', have: topics.length, wanted: TOPIC_WORDS.length },
    { what: 'threads', have: threads.length, wanted: within.threads },
    { what: 'clips', have: clips.length, wanted: within.clips },
    { what: 'replies', have: replies, wanted: within.replies },
    { what: 'votes', have: votes.length, wanted: within.votes },
    {
      what: 'messages for the moderators to remove',
      have: have.unwanted,
      wanted: within.unwanted,
    },
  ]);

  return {
    summary:
      `The bots have ${topics.length} topics, ${threads.length} threads (${have.links} with a link, ` +
      `${have.pictures} with a picture, ${clips.length} with a clip), ${replies} replies and ` +
      `${votes.length} votes. ${have.unwanted} messages were removed, and ${held.length} wait.`,
    problems: [
      ...missing.map((what) => `Missing: ${what}. Run it again: it does the rest.`),
      ...(held.length > 0
        ? [`Waiting for a moderator: ${held.length} messages. Run it again: it decides on them.`]
        : []),
      ...auditBoard(await readAuditedRows(database), new Date()).map((what) => `Wrong: ${what}`),
    ],
  };
};
