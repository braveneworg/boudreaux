/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardLoadingRows } from '@/app/components/board/board-states';
import { cn } from '@/lib/utils';

import { BOARD_FRAME_CLASS } from './board-frame';

const PANEL_CLASS = 'bg-menu-item-tan-100 shadow-zine border-2 border-black';

/**
 * Shown while the server reads the board's first screen: the board's two
 * panels, empty, in the frame the board fills, so nothing jumps when the
 * board takes their place. The second panel is for the eye only, and only
 * where two columns fit.
 */
export default function BoardLoading() {
  return (
    <div data-board="" className={cn('zine-accent-orchid flex flex-col', BOARD_FRAME_CLASS)}>
      <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] gap-7 px-3 pt-5 pb-4 md:grid-cols-[minmax(20rem,29%)_minmax(0,1fr)] md:px-7 md:pt-6 md:pb-5">
        <BoardLoadingRows
          label="Loading the message board"
          rows={8}
          className={cn(PANEL_CLASS, 'overflow-hidden')}
        />
        <div aria-hidden="true" className={cn(PANEL_CLASS, 'hidden md:block')} />
      </div>
    </div>
  );
}
