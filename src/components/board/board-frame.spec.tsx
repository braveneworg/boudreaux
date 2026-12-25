/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen } from '@testing-library/react';

import { tailwindRuleOf } from '@/test-utils/tailwind-rule';
import type { TailwindRule } from '@/test-utils/tailwind-rule';

import { BoardPageSheet, UNDER_BOARD_PAGE_CLASS } from './board-frame';

// The DOM these run on has no stylesheet, so where two parts of the frame
// must agree the cases compile the classes and compare what Tailwind writes.
// Where the board sits on a real page is the end-to-end specs' to prove
// (`community-board-phone-window.spec.ts`).

/** The attribute a `has-data-*` class waits for, in the selector Tailwind writes for it. */
const WAITED_FOR = /:has\(\[([\w-]+)\]\)/;

/** What Tailwind writes for each class the body takes under the board's page. */
const underBoardPageRules = (): Promise<TailwindRule[]> =>
  Promise.all(UNDER_BOARD_PAGE_CLASS.split(' ').map(tailwindRuleOf));

const sheet = (): Element => {
  const { container } = render(
    <BoardPageSheet>
      <p>The board</p>
    </BoardPageSheet>
  );

  return container.firstElementChild ?? container;
};

describe('the sheet the board’s page lies on', () => {
  it('shows what it is given', () => {
    sheet();

    expect(screen.getByText('The board')).toBeInTheDocument();
  });

  it('takes the height main leaves and passes it on, as a column', () => {
    expect(sheet()).toHaveClass('flex', 'grow', 'flex-col');
  });

  it('is white below md, where the page behind it is the footer’s background colour', () => {
    expect(sheet()).toHaveClass('max-md:bg-background');
  });

  it('carries the mark every class the body takes under it waits for', async () => {
    const page = sheet();

    const waitedFor = (await underBoardPageRules()).map(
      ({ selector }) => WAITED_FOR.exec(selector)?.[1]
    );

    expect(waitedFor.map((name) => name !== undefined && page.hasAttribute(name))).toEqual([
      true,
      true,
    ]);
  });
});

describe('the body under the board’s page', () => {
  it('changes below md only', async () => {
    const rules = await underBoardPageRules();

    expect(rules.map(({ media }) => media)).toEqual(['(width < 48rem)', '(width < 48rem)']);
  });

  it('asks for the window with the toolbar showing, which the page always reaches', async () => {
    const [height] = await underBoardPageRules();

    expect([...(height?.declarations ?? [])]).toEqual([['min-height', '100svh']]);
  });

  it('is the footer’s background colour, which Safari shows under its toolbar past the page’s end', async () => {
    const [, colour] = await underBoardPageRules();

    expect([...(colour?.declarations ?? [])]).toEqual([
      ['background-color', 'var(--color-zinc-950)'],
    ]);
  });
});
