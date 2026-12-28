/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** How much the board should hold of the bots’ own when a run is over. */
export interface Targets {
  /** Messages that start a thread and that every reader can see. */
  threads: number;
  /** Replies, on about one thread in ten. */
  replies: number;
  votes: number;
  /** Of the threads, those with a link. */
  links: number;
  /** Of the threads, those with a picture. */
  pictures: number;
  /** Posts the moderators removed: these come on top of the threads. */
  unwanted: number;
}

/** What goes with each thread. */
const REPLIES = 0.3;
const VOTES = 0.8;
const LINKS = 0.0475;
const PICTURES = 0.02;
const UNWANTED = 0.0025;

const some = (count: number, each: number): number => Math.max(1, Math.floor(count * each));

export const targetsFor = (threads: number): Targets => ({
  threads,
  replies: some(threads, REPLIES),
  votes: some(threads, VOTES),
  links: some(threads, LINKS),
  pictures: some(threads, PICTURES),
  unwanted: some(threads, UNWANTED),
});

/** What a run has to work with. */
interface Means {
  /** How many threads are old enough to have been answered. */
  open: number;
  /** How many clips there are to post. */
  clips: number;
}

/**
 * The targets a run can meet. A clip is posted as a thread and dated today,
 * so a small board may be all clips, with nobody to have answered yet.
 */
export const withinReach = (
  targets: Targets,
  { open, clips }: Means
): Targets & Pick<Means, 'clips'> => ({
  ...targets,
  clips: Math.min(clips, targets.threads),
  // One reply for each thread is the least the bots write, and one vote the least of theirs.
  replies: Math.min(targets.replies, open),
  votes: Math.min(targets.votes, open),
});

/** A number split into parts that differ by one at most, the larger ones first. */
export const shares = (total: number, parts: number): number[] =>
  Array.from(
    { length: parts },
    (_, index) => Math.floor(total / parts) + (index < total % parts ? 1 : 0)
  );
