/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ReactNode } from 'react';

import { BoardPageSheet } from '@/components/board/board-frame';

interface BoardLayoutProps {
  children: ReactNode;
}

/**
 * Around the board and its loading state alike: the sheet of the board's
 * page, which says that this page is the board's. `board-frame.tsx` says
 * what the root layout does with that.
 */
export default function BoardLayout({ children }: BoardLayoutProps) {
  return <BoardPageSheet>{children}</BoardPageSheet>;
}
