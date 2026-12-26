/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import type { ServiceResponse } from '@/lib/services/service.types';
import type { FormState } from '@/lib/types/form-state';
import { coverArtUrl, isInlineCover } from '@/lib/validation/cover-art-schema';

import { applyServiceFailure, type FailureFieldTable } from './form-state-helpers';

interface StoredCover {
  coverArt?: string | null;
}

/** The cover an update writes; `undefined` leaves the stored one as it is. */
type CoverToWrite = { ok: true; coverArt: string | undefined } | { ok: false };

/**
 * Decide what an edit form's save does with its cover. An inline (`data:`)
 * cover is accepted only when it is the one the row already stores, so a row
 * from before #988 stays editable; that cover is then left out of the write.
 * Any other inline cover is refused, on the form's cover field. The row is
 * read only for an inline cover.
 *
 * @param cover - The submitted cover, parsed by an edit schema.
 * @param readStored - Reads the row being saved.
 * @param formState - Takes the errors when the cover is refused or the row
 *   cannot be read.
 * @param failures - Where the update action puts a service failure.
 */
export const coverToWrite = async (
  cover: string | undefined,
  readStored: () => Promise<ServiceResponse<StoredCover>>,
  formState: FormState,
  failures: FailureFieldTable
): Promise<CoverToWrite> => {
  if (!isInlineCover(cover)) return { ok: true, coverArt: cover };

  const stored = await readStored();
  if (!stored.success) {
    applyServiceFailure(formState, stored, failures);
    return { ok: false };
  }
  // The schema trimmed the submitted cover, so the stored one is trimmed too.
  if (stored.data.coverArt?.trim() === cover) return { ok: true, coverArt: undefined };

  const issues = coverArtUrl.safeParse(cover).error?.issues ?? [];
  formState.success = false;
  formState.errors = { coverArt: issues.map(({ message }) => message) };
  return { ok: false };
};
