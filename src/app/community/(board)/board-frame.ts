/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { SITE_HEADER_HEIGHT } from '@/components/header/header-height';

/**
 * The board's frame: the window under the site's sticky header, at each of
 * the header's three heights (`SITE_HEADER_HEIGHT`). The board scrolls
 * inside it, so its composer stays along the bottom. Shared by the page and
 * its loading state, so the board does not jump when it arrives.
 *
 * `svh` is the window with the browser's toolbar showing. The site footer
 * is under the frame, so the page scrolls by the footer's height, and a
 * phone's browser folds its toolbar away as it does. A frame in `dvh` grew
 * with the window then, under the reader's finger; this one keeps its
 * height and the footer takes the room.
 */
export const BOARD_FRAME_CLASS = SITE_HEADER_HEIGHT.windowBelow;
