/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
/** Something one bot does in one topic. */
export interface Deed {
  topicId: string;
  username: string;
  /** The day it is dated, soon after what it is done to. */
  at: Date;
}

/** One bot in one topic, and all it does there before it leaves. */
export interface Visit<D extends Deed> {
  topicId: string;
  username: string;
  deeds: D[];
}

/** Gathers deeds into visits, so that a page is opened once for each and not for every deed. */
export const toVisits = <D extends Deed>(deeds: readonly D[]): Array<Visit<D>> =>
  [...Map.groupBy(deeds, ({ topicId, username }) => `${topicId} ${username}`).values()].flatMap(
    (together) => {
      const [first] = together;
      return first ? [{ topicId: first.topicId, username: first.username, deeds: together }] : [];
    }
  );
