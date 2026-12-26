/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { z } from 'zod';

import { isHttpUrl } from '@/lib/utils/is-http-url';

/** The longest cover URL a release or a featured artist stores. */
export const COVER_ART_URL_MAX = 2048;

const COVER_ART_REQUIRED = 'Cover art URL is required';

/**
 * A cover: the http(s) URL of an image file, never the image itself. An
 * inline cover is written into every page that shows it (#988), so every
 * write of a cover goes through this rule. The length is checked first, so
 * an oversized value is never parsed as a URL.
 */
export const coverArtUrl = z
  .string({ error: COVER_ART_REQUIRED })
  .trim()
  .min(1, { error: COVER_ART_REQUIRED, abort: true })
  .max(COVER_ART_URL_MAX, {
    error: `Cover art URL must be at most ${COVER_ART_URL_MAX} characters`,
    abort: true,
  })
  .refine(isHttpUrl, 'Cover art must be an HTTP(S) URL');

/** Whether `cover` is an inline cover: a `data:` URL, which is the image itself. */
export const isInlineCover = (cover: unknown): cover is string =>
  typeof cover === 'string' && /^\s*data:/i.test(cover);

const isBlank = (cover: string): boolean => cover === '';

/**
 * {@link coverArtUrl} for every value `isExempt` does not let through, with
 * its messages. A Zod union would answer "Invalid input" in their place.
 */
const coverArtUrlUnless = (isExempt: (cover: string) => boolean): z.ZodString =>
  z
    .string({ error: COVER_ART_REQUIRED })
    .trim()
    .superRefine((cover, ctx) => {
      if (isExempt(cover)) return;
      const issues = coverArtUrl.safeParse(cover).error?.issues ?? [];
      issues.forEach(({ message }) => ctx.addIssue({ code: 'custom', message }));
    });

/** A cover that may be left out or blank. */
export const optionalCoverArtUrl = coverArtUrlUnless(isBlank).optional();

/**
 * A cover in a form that edits a stored row. A row from before #988 may hold
 * an inline cover, and the form cannot say whether the one it sends is that
 * one, so it lets any through. The update action compares it with the row
 * (`coverToWrite`) and refuses every other.
 */
export const editedCoverArtUrl = coverArtUrlUnless(isInlineCover);

/** {@link editedCoverArtUrl}, for a cover that may be left out or blank. */
export const editedOptionalCoverArtUrl = coverArtUrlUnless(
  (cover) => isBlank(cover) || isInlineCover(cover)
).optional();
