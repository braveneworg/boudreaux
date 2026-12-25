/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen } from '@testing-library/react';

import { SITE_HEADER_HEIGHT } from '@/components/header/header-height';
import { requireElement } from '@/test-utils/require-element';
import { tailwindRuleOf } from '@/test-utils/tailwind-rule';
import type { TailwindRule } from '@/test-utils/tailwind-rule';

import {
  BoardFrame,
  BoardFrameSkeleton,
  BoardPageSheet,
  UNDER_BOARD_PAGE_CLASS,
} from './board-frame';

// The DOM these run on has no stylesheet, so where two parts of the frame
// must agree the cases compile the classes and compare what Tailwind writes.
// Where the board sits on a real page is the end-to-end specs' to prove
// (`community-board-phone-window.spec.ts`).

/** The attribute a `has-data-*` class waits for, in the selector Tailwind writes for it. */
const WAITED_FOR = /:has\(\[([\w-]+)\]\)/;

/** What Tailwind writes for each class the body takes under the board's page. */
const underBoardPageRules = (): Promise<TailwindRule[]> =>
  Promise.all(UNDER_BOARD_PAGE_CLASS.split(' ').map(tailwindRuleOf));

const sheet = (): Element =>
  requireElement(
    render(
      <BoardPageSheet>
        <p>The board</p>
      </BoardPageSheet>
    ).container.firstElementChild
  );

/** The board's frame, marked as the board marks it, around one panel and the bar under the panels. */
const frame = (): Element =>
  requireElement(
    render(
      <BoardFrame data-board="" foot={<footer>The bar</footer>}>
        <p>A panel</p>
      </BoardFrame>
    ).container.firstElementChild
  );

const skeleton = (): Element =>
  requireElement(
    render(<BoardFrameSkeleton label="Loading the message board" />).container.firstElementChild
  );

/** The grid a frame lays its panels in: the first thing in it. */
const gridOf = (framed: Element): Element => requireElement(framed.firstElementChild);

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

describe('the board’s frame', () => {
  // That the classes take the header's own heights off the window is
  // `header-height.spec.ts`'s to prove.
  it('is as tall as the window below the site header, at each of the header’s heights', () => {
    expect(frame()).toHaveClass(...SITE_HEADER_HEIGHT.windowBelow.split(' '));
  });

  it('lays its panels in a grid', () => {
    const grid = gridOf(frame());

    expect(grid).toHaveClass('grid');
    expect(screen.getByText('A panel').parentElement).toBe(grid);
  });

  it('puts its foot under the grid, as wide as the frame', () => {
    const framed = frame();

    expect(framed.lastElementChild).toBe(screen.getByText('The bar'));
    expect(framed.lastElementChild?.previousElementSibling).toBe(gridOf(framed));
  });

  it('carries what the board marks it with', () => {
    expect(frame()).toHaveAttribute('data-board');
  });
});

describe('the frame while the board loads', () => {
  it('says what is loading', () => {
    skeleton();

    expect(screen.getByRole('status', { name: 'Loading the message board' })).toBeInTheDocument();
  });

  it('is as tall as the board’s frame, so the board does not jump when it arrives', () => {
    expect(skeleton()).toHaveClass(...SITE_HEADER_HEIGHT.windowBelow.split(' '));
  });

  it('lays its empty panels in the grid the board’s panels lie in', () => {
    expect(gridOf(skeleton()).className).toBe(gridOf(frame()).className);
  });

  it('draws its second panel for the eye only', () => {
    expect(gridOf(skeleton()).lastElementChild).toHaveAttribute('aria-hidden', 'true');
  });

  it('draws its second panel only where two columns fit', () => {
    expect(gridOf(skeleton()).lastElementChild).toHaveClass('hidden', 'md:block');
  });
});
