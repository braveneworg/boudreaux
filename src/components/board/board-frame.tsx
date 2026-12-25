/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ReactNode } from 'react';

/**
 * Where the message board sits on its page: the one module the board's
 * route, the root layout and the board read for it. Each fact is here once.
 *
 * The site footer is under the board, so the page scrolls by the footer's
 * height, and below `md` the page marks itself so that the body can change
 * under it (`BoardPageSheet`, `UNDER_BOARD_PAGE_CLASS`).
 *
 * Nothing in the DOM the unit specs run on can lay a page out, so
 * `board-frame.spec.tsx` compiles the classes that must agree, and
 * `community-board-phone-window.spec.ts` measures the real page.
 */

interface BoardPageSheetProps {
  children: ReactNode;
}

/**
 * Around the board and its loading state alike: says that this page is the
 * board's, which the body reads (`UNDER_BOARD_PAGE_CLASS`).
 *
 * It stands where the board stood in `main`, a column that takes the height
 * left over, and is the white sheet the board lies on where the page behind
 * it is not white.
 */
export const BoardPageSheet = ({ children }: BoardPageSheetProps) => (
  <div data-board-page="" className="max-md:bg-background flex grow flex-col">
    {children}
  </div>
);

/**
 * What the body is under the board's page, below `md`. The board's frame is
 * as tall as the window with the toolbar showing and the footer is under
 * it, so there:
 *
 * - the body's least height is that same window (`100svh`), which the page
 *   always reaches, in place of `min-h-screen`. That is `100vh`, on iOS the
 *   window with the toolbar folded away. Where it is taller than the header,
 *   the frame and the footer together, `main` grows under the board. On iOS
 *   18.5 the two windows are 82px apart and the footer is 92px, so this
 *   guards a margin of 10px and changes nothing that was measured;
 * - the body, and with it the page behind everything, is the footer's
 *   background colour. Safari (iOS 26 and later) shows the page past the
 *   window's bottom edge under its toolbar, and where the page has ended
 *   that was white under the footer.
 *
 * Both classes wait for the attribute `BoardPageSheet` carries.
 */
export const UNDER_BOARD_PAGE_CLASS =
  'max-md:has-data-board-page:min-h-svh max-md:has-data-board-page:bg-zinc-950';
