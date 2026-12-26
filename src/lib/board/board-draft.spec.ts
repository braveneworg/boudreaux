/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { BoardDraftState } from '@/lib/types/domain/board-attachment';

import { readyBoardDraftId } from './board-draft';

const draftIn = (state: 'processing' | 'ready' | 'failed'): BoardDraftState => ({
  agreed: true,
  draft: { id: 'd1', kind: 'AUDIO', fileName: 'demo.mp3', state, error: null, progress: null },
});

describe('readyBoardDraftId', () => {
  it('is the draft that is ready', () => {
    expect(readyBoardDraftId(draftIn('ready'))).toBe('d1');
  });

  it.each<[string, BoardDraftState | undefined]>([
    ['is processing', draftIn('processing')],
    ['failed', draftIn('failed')],
    ['is not there', { agreed: true, draft: null }],
    ['was not read', undefined],
  ])('is none when the draft %s', (_what, state) => {
    expect(readyBoardDraftId(state)).toBeNull();
  });
});
