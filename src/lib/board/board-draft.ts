/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { BoardDraftState } from '@/lib/types/domain/board-attachment';

/**
 * The draft attachment that goes with what a member posts now: theirs, once
 * it is ready.
 *
 * @param state - What was last read of the member's draft; `undefined` when nothing was.
 * @returns Its id, or `null` when what they post goes without one.
 */
export const readyBoardDraftId = (state: BoardDraftState | undefined): string | null =>
  state?.draft?.state === 'ready' ? state.draft.id : null;
