/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { PLAYABLE_FORMAT_TYPE } from '@/lib/utils/playable-format';

import { digitalFormatFilter } from './digital-format-filter';

/**
 * The playable format, not withdrawn (`deletedAt` null or absent): the only
 * one a public read may load. Until 2026-10-04 the release page and the
 * artist page loaded every format with every file, and every non-MP3 file
 * was signed into a 24-hour CloudFront URL in an anonymous, shared-cached
 * payload — paid content around the download gate. Reads that legitimately
 * load every format (admin, deletion, the buyer's own collection) are listed
 * with their reasons in `playable-formats.spec.ts`, which fails on any other
 * full load. Proved by `playable-formats.contract.spec.ts` and
 * `public-formats.contract.spec.ts`.
 */
export const playableFormatFilter = {
  formatType: PLAYABLE_FORMAT_TYPE,
  ...digitalFormatFilter.active,
};
