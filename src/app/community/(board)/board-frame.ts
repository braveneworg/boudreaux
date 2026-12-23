/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The board's frame: the window under the site's sticky header, at each of
 * the header's three heights (`header-content.tsx`). The board scrolls
 * inside it, so its composer stays along the bottom. Shared by the page and
 * its loading state, so the board does not jump when it arrives.
 *
 * Below `md` the frame and the header are the whole page: `layout.tsx` here
 * marks the page, and the root layout leaves nothing under it.
 */
export const BOARD_FRAME_CLASS =
  'h-[calc(100dvh-3.625rem)] md:h-[calc(100dvh-7.625rem)] xl:h-[calc(100dvh-8rem)]';
