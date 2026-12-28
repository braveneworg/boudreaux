/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { SeededRandom } from '../plan/random';

/** What can stand in each named slot of a phrase, such as `<record>`. */
export type Slots = Readonly<Record<string, readonly string[]>>;

/** `{one|two|}`: choose one, or nothing where a side is empty. */
const CHOICE = /\{([^{}]*)\}/;
/** `<record>`: something from the list of that name. */
const SLOT = /<([a-z]+)>/;

const fillingOf = (slots: Slots, name: string): readonly string[] => {
  const filling = new Map(Object.entries(slots)).get(name);
  if (!filling) throw new Error(`Nothing fills <${name}>`);
  return filling;
};

/**
 * One reading of a phrase. Each `{a|b}` becomes one of its sides and each
 * `<slot>` one entry of its list. Choices do not nest.
 *
 * @throws When a slot has no list.
 */
export const expandPhrase = (phrase: string, slots: Slots, random: SeededRandom): string => {
  let text = phrase;
  for (let choice = CHOICE.exec(text); choice; choice = CHOICE.exec(text)) {
    text = text.replace(choice[0], () => random.pick(choice?.[1]?.split('|') ?? ['']));
  }
  for (let slot = SLOT.exec(text); slot; slot = SLOT.exec(text)) {
    const filling = fillingOf(slots, slot[1] ?? '');
    text = text.replace(slot[0], () => random.pick(filling));
  }
  return text;
};

/** How many readings a phrase has, its slots aside. */
export const countVariants = (phrase: string): number =>
  [...phrase.matchAll(new RegExp(CHOICE, 'g'))].reduce(
    (count, [, sides = '']) => count * sides.split('|').length,
    1
  );
