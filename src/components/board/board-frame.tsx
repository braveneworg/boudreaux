/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ComponentProps, ReactNode } from 'react';

import { SITE_HEADER_HEIGHT } from '@/components/header/header-height';
import { cn } from '@/lib/utils';

import { BoardLoadingRows } from './board-states';

/**
 * The message board's frame: where the board sits on its page and how its
 * two panels are drawn in it. It is the one module the board's route, its
 * loading state, the root layout and the board read for that. Each fact is
 * here once.
 *
 * - The frame is the window under the site's sticky header, and no taller:
 *   the board scrolls inside it, so its composer stays along the bottom
 *   (`BoardFrame`). While the board loads the same frame stands empty, so
 *   nothing jumps when the board arrives (`BoardFrameSkeleton`).
 * - The frame holds two panels, the topics and the messages, side by side
 *   from `md` and one at a time below it (`BoardPanel`).
 * - The site footer is under the frame, so the page scrolls by the footer's
 *   height, and below `md` the page marks itself so that the body can
 *   change under it (`BoardPageSheet`, `UNDER_BOARD_PAGE_CLASS`).
 *
 * Nothing in the DOM the unit specs run on can lay a page out, so
 * `board-frame.spec.tsx` compiles the classes that must agree, and
 * `community-board-phone-window.spec.ts` measures the real page.
 */

/**
 * The grid of the frame's panels: one column, and two from `md`, the
 * topics' no narrower than 20rem. Its one row and its second column may be
 * smaller than what they hold (`minmax(0, …)`), and so may the grid in the
 * frame (`min-h-0`): a panel then scrolls inside itself, where it would
 * have pushed the frame past the window.
 */
const PANELS_CLASS =
  'grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] gap-7 px-3 pt-5 pb-4 md:grid-cols-[minmax(20rem,29%)_minmax(0,1fr)] md:px-7 md:pt-6 md:pb-5';

/** What makes a box a panel of the board: its paper, border and shadow. */
const PANEL_CHROME_CLASS = 'bg-menu-item-tan-100 shadow-zine border-2 border-black';

/**
 * A panel in the grid: a column that may be shorter than what it holds
 * (`min-h-0`), so the list in it scrolls and the panel keeps to its row.
 * The tape is placed against it (`relative`).
 */
const PANEL_BOX_CLASS = 'relative flex min-h-0 flex-col';

/** The strip of tape a panel hangs by, half over its top edge. */
const TAPE_CLASS =
  'bg-menu-item-yellow-200/85 absolute -top-3.25 left-1/2 z-10 h-6 w-28 -translate-x-1/2 border border-black/25 shadow-[1px_1px_0_0_rgba(0,0,0,0.2)]';

/**
 * The topics' panel: beside the messages, so an `aside`. It names the
 * board's accent a second time, as it did before the frame drew it.
 */
const TOPICS_PANEL = {
  landmark: 'aside',
  label: 'Topics',
  sideClass: 'zine-accent-orchid',
  tapeTilt: '-rotate-2',
} as const;

/**
 * The messages' panel. Its column is `minmax(0, 1fr)`, so it may be
 * narrower than what it holds (`min-w-0`): a long line wraps or scrolls in
 * it, where it would have widened the board.
 */
const MESSAGES_PANEL = {
  landmark: 'section',
  label: 'Messages',
  sideClass: 'min-w-0',
  tapeTilt: 'rotate-1',
} as const;

/** How many rows stand in for the topics while the board loads. */
const SKELETON_ROWS = 8;

interface FrameProps extends ComponentProps<'div'> {
  foot?: ReactNode;
}

/**
 * The frame's box, the grid of its panels in it, and its foot under them.
 * The composer in the foot is placed against it (`relative`) when it is
 * lifted over the messages, and is never dragged out of it.
 *
 * It is as tall as the window less the site header (`SITE_HEADER_HEIGHT`),
 * in `svh`: the window with the browser's toolbar showing. The site footer
 * is under the frame, so the page scrolls by the footer's height, and a
 * phone's browser folds its toolbar away as it does. A frame in `dvh` grew
 * with the window then, under the reader's finger; this one keeps its
 * height and the footer takes the room.
 */
const Frame = ({ foot, className, children, ...props }: FrameProps) => (
  <div
    data-board-frame=""
    {...props}
    className={cn(
      'zine-accent-orchid relative flex flex-col',
      SITE_HEADER_HEIGHT.windowBelow,
      className
    )}
  >
    <div className={PANELS_CLASS}>{children}</div>
    {foot}
  </div>
);

interface BoardFrameProps extends Omit<ComponentProps<'div'>, 'className'> {
  /** What lies under the panels, as wide as the frame: the bar where a message is written. */
  foot: ReactNode;
}

/**
 * The board's frame, around its panels. Whatever else it is handed goes on
 * the frame's own box: the board marks it for the end-to-end tests.
 *
 * Its box may also be shorter than what it holds (`min-h-0`), which the
 * skeleton's may not. With a height given to both, that is not known to
 * show; they are kept apart because that is how they were.
 */
export const BoardFrame = ({ foot, children, ...marks }: BoardFrameProps) => (
  <Frame {...marks} foot={foot} className="min-h-0">
    {children}
  </Frame>
);

interface BoardFrameSkeletonProps {
  /** What is loading, for a screen reader: "Loading the message board". */
  label: string;
}

/**
 * The frame while the board loads: the board's two panels, empty, in the
 * frame and the grid the board fills. The second panel is for the eye only,
 * and only where two columns fit.
 */
export const BoardFrameSkeleton = ({ label }: BoardFrameSkeletonProps) => (
  <Frame>
    <BoardLoadingRows
      label={label}
      rows={SKELETON_ROWS}
      className={cn(PANEL_CHROME_CLASS, 'overflow-hidden')}
    />
    <div aria-hidden="true" className={cn(PANEL_CHROME_CLASS, 'hidden md:block')} />
  </Frame>
);

interface BoardPanelProps {
  /** Which of the board's two panels this is: its landmark, its name and its tape. */
  side: 'topics' | 'messages';
  /**
   * Whether this is the panel shown where the frame has one column, below
   * `md`. The other is not drawn there. From `md` both show.
   */
  shownInOneColumn: boolean;
  children: ReactNode;
}

/**
 * One of the frame's two panels: a landmark a screen reader can name,
 * drawn as paper taped to the board, around what it holds.
 */
export const BoardPanel = ({ side, shownInOneColumn, children }: BoardPanelProps) => {
  const {
    landmark: Landmark,
    label,
    sideClass,
    tapeTilt,
  } = side === 'topics' ? TOPICS_PANEL : MESSAGES_PANEL;

  return (
    <Landmark
      aria-label={label}
      data-board-panel={side}
      className={cn(
        PANEL_CHROME_CLASS,
        PANEL_BOX_CLASS,
        sideClass,
        !shownInOneColumn && 'hidden md:flex'
      )}
    >
      <span aria-hidden="true" className={cn(TAPE_CLASS, tapeTilt)} />
      {children}
    </Landmark>
  );
};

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
