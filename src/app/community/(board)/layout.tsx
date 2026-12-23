/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ReactNode } from 'react';

interface BoardLayoutProps {
  children: ReactNode;
}

/**
 * Around the board and its loading state alike: says that this page is the
 * board's. The root layout reads `data-board-page` and, below `md`, keeps
 * the body from asking for height of its own and turns it the footer's
 * background colour (`UNDER_BOARD_PAGE_CLASS` there says why).
 *
 * It stands where the board stood in `main`, a column that takes the height
 * left over, and is the white sheet the board lies on where the page behind
 * it is not white.
 */
export default function BoardLayout({ children }: BoardLayoutProps) {
  return (
    <div data-board-page="" className="max-md:bg-background flex grow flex-col">
      {children}
    </div>
  );
}
