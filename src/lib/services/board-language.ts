/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { findBlockedWord } from '@/lib/language-filter/language-filter';
import type { BlockedWord } from '@/lib/language-filter/language-filter';
import { LabelNameRepository } from '@/lib/repositories/label-name-repository';
import { boardBodyLinks, boardBodyText, withoutMentions } from '@/lib/utils/board-body-text';

import { BoardLanguageError } from './board-rules';

/** One thing a member wrote, as the language filter is given it. */
export interface BoardWriting {
  /** What it is, as its writer is told: "The title". */
  name: string;
  /** The form field a refusal is shown on. */
  field: string;
  /** What it says, without markup. */
  text: string;
}

/**
 * The first word in a text that the board does not allow. The label's own
 * artists and releases may be named whatever they are called, and are read
 * only once a word is found, which is seldom.
 */
const blockedWordIn = async (text: string): Promise<BlockedWord | null> => {
  const names = new Set<string>();

  for (;;) {
    const blocked = findBlockedWord(text, [...names]);
    if (blocked === null) {
      return null;
    }

    const known = names.size;
    (await LabelNameRepository.findContaining(blocked.word)).forEach((name) => names.add(name));
    if (names.size === known) {
      return blocked;
    }
  }
};

const refusalOf = (name: string, { kind, word }: BlockedWord): string =>
  kind === 'hateful'
    ? `${name} contains “${word}”, which we don’t allow here because it can be abusive, harmful or hateful.`
    : `${name} contains “${word}”. Sexual language isn’t allowed here.`;

/**
 * Refuse what a member wrote when the language filter blocks a word of it.
 * It holds for everyone, moderators and admins included.
 *
 * @param writings - Each thing they wrote, read on its own and in order.
 * @throws BoardLanguageError for the first blocked word, naming it and
 *   where it stands, on that writing's field.
 */
export const assertAllowedLanguage = async (writings: readonly BoardWriting[]): Promise<void> => {
  for (const { name, field, text } of writings) {
    const blocked = await blockedWordIn(text);
    if (blocked !== null) {
      throw new BoardLanguageError(refusalOf(name, blocked), field);
    }
  }
};

/** What a body says that its reader sees or hears: its words, its links' addresses, its files. */
interface BodyWritings {
  /** The body as it is stored. */
  bodyHtml: string;
  /** What each of its pictures is described as. */
  descriptions: readonly string[];
  /** The name of the file attached; `null` for none. */
  fileName: string | null;
}

/**
 * A body as the language filter reads it. A mention of a member who is there
 * is left out: a name that was allowed is not refused for being called.
 *
 * @param name - What the body is, as its writer is told.
 */
export const bodyWritings = (
  { name, field }: Pick<BoardWriting, 'name' | 'field'>,
  { bodyHtml, descriptions, fileName }: BodyWritings
): BoardWriting[] => [
  { name, field, text: boardBodyText(withoutMentions(bodyHtml)) },
  ...boardBodyLinks(bodyHtml).map((text) => ({ name: 'A link’s address', field, text })),
  ...descriptions.map((text) => ({ name: 'The description of a picture', field, text })),
  ...(fileName === null ? [] : [{ name: 'The name of the file', field, text: fileName }]),
];
