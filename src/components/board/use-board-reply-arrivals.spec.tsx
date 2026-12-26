/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { fireEvent, render, screen } from '@testing-library/react';

import type { BoardMessageView } from '@/lib/types/domain/board';

import { boardMessageFixture } from './board-fixtures';
import { revealIn } from './board-glide';
import { watchListInHand } from './board-list-in-hand';
import { enterFromTheRight } from './board-motion';
import { useBoardReplyArrivals } from './use-board-reply-arrivals';

vi.mock('./board-glide', () => ({ revealIn: vi.fn() }));
vi.mock('./board-motion', () => ({ enterFromTheRight: vi.fn() }));

const reply = (id: string): BoardMessageView => boardMessageFixture({ id, parentId: 'm1' });

const editor = (name: string) => (
  <div
    contentEditable
    suppressContentEditableWarning
    tabIndex={0}
    role="textbox"
    aria-label={name}
  />
);

const Thread = ({ replies }: { replies: BoardMessageView[] }) => {
  const threadRef = useBoardReplyArrivals('m1', replies);

  return (
    <>
      <div data-board-scroller="" data-testid="list">
        <div ref={threadRef}>
          {replies.map(({ id }) => (
            <p key={id} data-board-reply={id}>
              {id}
            </p>
          ))}
          {editor('Reply')}
        </div>
      </div>
      {editor('Message')}
    </>
  );
};

/** Open a thread on one reply, do something, and have a second reply arrive. */
const arriveAfter = (work: () => void): void => {
  const { rerender } = render(<Thread replies={[reply('r1')]} />);
  work();
  rerender(<Thread replies={[reply('r1'), reply('r2')]} />);
};

const list = (): HTMLElement => screen.getByTestId('list');

describe('useBoardReplyArrivals', () => {
  it.each([
    ['is only reading', () => undefined],
    ['is writing in the composer', () => screen.getByRole('textbox', { name: 'Message' }).focus()],
  ])('scrolls to a new reply for a reader who %s', (_what, work) => {
    arriveAfter(work);

    const row = screen.getByText('r2');
    expect(vi.mocked(revealIn).mock.calls).toEqual([[list(), row]]);
    expect(vi.mocked(enterFromTheRight).mock.calls).toEqual([[row]]);
  });

  it.each([
    ['is writing a reply', () => screen.getByRole('textbox', { name: 'Reply' }).focus()],
    [
      'has hold of the list',
      () => {
        watchListInHand(list());
        fireEvent.touchStart(list());
      },
    ],
  ])('brings it in without scrolling for a reader who %s', (_what, work) => {
    arriveAfter(work);

    expect(revealIn).not.toHaveBeenCalled();
    expect(vi.mocked(enterFromTheRight).mock.calls).toEqual([[screen.getByText('r2')]]);
  });
});
