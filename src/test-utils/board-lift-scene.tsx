/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { useState } from 'react';

import { screen } from '@testing-library/react';
import { createPortal } from 'react-dom';

import type { BoardComposerField } from '@/components/board/board-composer';
import { BoardComposerLifted } from '@/components/board/board-composer-lift';

/**
 * The board around its composer, for the specs of how the composer lifts
 * and is dragged: a list with one message, and a field that is not the
 * editor.
 */

/** The window: whether the composer has room to lift in it, and who listens for that to change. */
export const boardLiftWindow = { matches: true, listeners: new Set<() => void>() };

const field = (over: Partial<BoardComposerField> = {}): BoardComposerField => ({
  written: () => '',
  write: vi.fn(),
  picturesWait: false,
  sending: false,
  refusal: null,
  warnsOfLanguage: false,
  closeWarning: () => undefined,
  send: vi.fn(async () => undefined),
  ...over,
});

/** The board around a composer: a message to press, and a send that can be ended. */
export const BoardLiftScene = ({
  written = '',
  refusal = null,
}: {
  written?: string;
  refusal?: string | null;
}) => {
  const [sending, setSending] = useState(false);

  return (
    <>
      <div data-board-frame="">
        <section data-board-panel="messages">
          <div data-board-scroller="" data-testid="messages">
            <div>
              <button type="button" data-board-message="m1">
                A message
              </button>
            </div>
          </div>
        </section>
        <BoardComposerLifted
          field={field({ written: () => written, sending, refusal: sending ? null : refusal })}
        >
          <div
            contentEditable
            suppressContentEditableWarning
            tabIndex={0}
            role="textbox"
            aria-label="Message"
            // As ProseMirror does with every Escape.
            onKeyDown={(event) => event.key === 'Escape' && event.preventDefault()}
          />
          <button type="button" onClick={() => setSending((now) => !now)}>
            Send
          </button>
          {createPortal(<input aria-label="In a dialog it opened" />, document.body)}
        </BoardComposerLifted>
      </div>
      <button type="button">Outside the board</button>
    </>
  );
};

export const liftField = (): HTMLElement => screen.getByRole('textbox', { name: 'Message' });
export const liftedBox = (): HTMLElement | null => liftField().closest('[data-board-composer]');
export const liftPlace = (): string | undefined => liftedBox()?.dataset.boardComposer;

/** Give the spec file that calls it a desktop window whose reader asked for less motion. */
export const installBoardLiftWindow = (): void => {
  beforeEach(() => {
    boardLiftWindow.matches = true;
    boardLiftWindow.listeners.clear();
    vi.mocked(globalThis.matchMedia).mockImplementation(
      (query) =>
        ({
          // Asked for less motion, so nothing here waits on an animation.
          get matches() {
            return query.includes('min-width') ? boardLiftWindow.matches : true;
          },
          addEventListener: (_event: string, listener: () => void) =>
            boardLiftWindow.listeners.add(listener),
          removeEventListener: (_: string, listener: () => void) =>
            boardLiftWindow.listeners.delete(listener),
        }) as unknown as MediaQueryList
    );
  });

  afterEach(() => {
    vi.mocked(globalThis.matchMedia).mockReturnValue({ matches: false } as MediaQueryList);
  });
};
