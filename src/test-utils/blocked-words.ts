/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { decodeText } from '@/lib/language-filter/encoded-text';

/**
 * Words for a spec that needs one the language filter blocks, or lets
 * through as swearing. They are encoded so that no spec has to spell one
 * out: `scripts/check-blocked-words-encoded.spec.ts` fails on a spec that does.
 */

/** Blocked as hateful, in a name and inside a username too. */
export const SLUR = decodeText('c2x1dA==');
/** Blocked as sexual. */
export const SEXUAL_WORD = decodeText('ZGljaw==');
/** Swearing, which the board lets through. */
export const SWEAR_WORD = decodeText('ZnVjaw==');
