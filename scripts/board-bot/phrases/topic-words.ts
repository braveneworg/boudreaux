/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { BoardCategory } from '@/lib/constants/board-categories';

/**
 * What the bots have to say in one topic. Phrases are read by
 * `expandPhrase`: `{a|b}` is a choice, and these slots are filled:
 * `<record>` and `<video>` with one that was out by then, `<artist>` with
 * one of the label's. A phrase that names one of them holds an opinion or a
 * question, never something it says happened: nothing here is made up about
 * a real person.
 */
export interface TopicWords {
  category: BoardCategory;
  title: string;
  description: string;
  /** One to five of the board's tags. */
  tags: readonly string[];
  /** Whole sentences, each of which can stand alone. */
  lines: readonly string[];
  /** Questions to the others in the topic. */
  asks: readonly string[];
}
