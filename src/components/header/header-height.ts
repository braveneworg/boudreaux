/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * How tall the site header is: 58px, 122px from `md` (to meet the hamburger
 * sheet), 128px from `xl` (the desktop header). The header reads it for its
 * own height, and a frame that fills the window under the sticky header
 * reads it for what the header leaves.
 *
 * It is one height in two spellings, because Tailwind makes a class only
 * from a name written out whole in the source: neither can be worked out
 * from the other here. `header-height.spec.ts` compiles both and fails when
 * they part, so change them together.
 */
export const SITE_HEADER_HEIGHT = {
  /** The header's own height. */
  header: 'h-14.5 md:h-30.5 xl:h-32',
  /**
   * The window less the header, for a frame under it. `svh` is the window
   * with the browser's toolbar showing: `board-frame.tsx` says why a frame
   * is sized in it.
   */
  windowBelow: 'h-[calc(100svh-3.625rem)] md:h-[calc(100svh-7.625rem)] xl:h-[calc(100svh-8rem)]',
} as const;
