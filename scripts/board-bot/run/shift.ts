/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { topicPage, type TopicPage } from '../browser/topic-page';
import { inLanes } from './lanes';
import { safeMessage } from './safe-message';
import { toVisits, type Deed, type Visit } from './visits';

import type { ToolDatabase } from '../../database/open-database';
import type { Desk } from '../browser/desk';
import type { BoardDates } from './board-dates';
import type { BoardPace } from './pace';

/** What the bots work with during a run. */
export interface Shift {
  database: ToolDatabase;
  dates: BoardDates;
  desk: Desk;
  pace: BoardPace;
  /** How many of them are at work at once. */
  lanes: number;
  /** Tells whoever started the run how it goes. */
  say: (line: string) => void;
}

const TELL_EVERY_MS = 15_000;

/** Counts what is done, and says so now and then. */
export const progressOf = (
  say: Shift['say'],
  what: string,
  total: number
): { done: () => void } => {
  let count = 0;
  let toldAt = Date.now();
  return {
    done: () => {
      count += 1;
      if (count < total && Date.now() - toldAt < TELL_EVERY_MS) return;
      toldAt = Date.now();
      say(`  ${count} of ${total} ${what}`);
    },
  };
};

/** Tells of what failed, each reason once: a later pass, or a later run, makes up for it. */
export const tellOfFailures = (say: Shift['say'], failures: readonly Error[]): void => {
  const reasons = Map.groupBy(failures, safeMessage);
  for (const [reason, alike] of reasons) say(`  ${alike.length} not done: ${reason}`);
};

interface Work<D extends Deed> {
  what: string;
  deeds: readonly D[];
  /** The title of each topic, by its id. */
  titles: ReadonlyMap<string, string>;
  /** The message a deed is done to, when it is done to one. */
  target: (deed: D) => string | null;
  perform: (topic: TopicPage, deed: D) => Promise<void>;
}

/**
 * Has the bots do what is planned, each in a browser of its own: it opens
 * the topic, scrolls back to the messages it is there for, does one thing
 * after another as fast as the board lets a member, and leaves.
 */
export const doDeeds = async <D extends Deed>(
  { desk, pace, lanes, say }: Shift,
  { what, deeds, titles, target, perform }: Work<D>
): Promise<void> => {
  const progress = progressOf(say, what, deeds.length);

  const visit = async ({ topicId, username, deeds }: Visit<D>): Promise<void> => {
    const page = await desk.open(username, `/community?topic=${topicId}`);
    try {
      const topic = topicPage(page, titles.get(topicId) ?? '');
      // The newest first: each asks for no more of a long topic to be loaded than it needs.
      const newestFirst = deeds.toSorted((left, right) => right.at.getTime() - left.at.getTime());
      for (const deed of newestFirst) {
        await pace.turn(username);
        const id = target(deed);
        if (id !== null) await topic.reach([id]);
        await perform(topic, deed);
        progress.done();
      }
    } finally {
      await page.context().close();
    }
  };
  // Nobody is in two topics at once: the board keeps one waiting attachment for each member,
  // and a second one would throw the first away.
  const failures = await inLanes(toVisits(deeds), lanes, visit, ({ username }) => username);
  tellOfFailures(say, failures);
};
