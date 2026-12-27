/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';

import {
  decideBoardMessageAction,
  makeBoardSuperUserAction,
} from '@/lib/actions/board-moderation-actions';
import type { BoardMessageView } from '@/lib/types/domain/board';
import { createQueryWrapper } from '@/test-utils/create-query-wrapper';
import { boardQuestion } from '@/test-utils/press-and-confirm';

import { boardMessageFixture, boardPictureFixture, boardViewerFixture } from './board-fixtures';
import { BoardHeldNotice } from './board-held-notice';

// A held message with pictures, and the moderator's yes that makes its author a super user.

vi.mock('@/lib/actions/board-archive-actions', () => ({}));
vi.mock('@/lib/actions/board-moderation-actions', () => ({
  decideBoardMessageAction: vi.fn(),
  makeBoardSuperUserAction: vi.fn(),
}));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const decide = vi.mocked(decideBoardMessageAction);
const makeSuperUser = vi.mocked(makeBoardSuperUserAction);
const picture = boardPictureFixture();
const WITH_PICTURE = {
  pictures: [picture],
  bodyHtml: `<figure data-picture="${picture.id}" data-wrap="left"></figure><p>Look.</p>`,
};
const SWITCH = 'Make ann a super user';

const renderHeld = (
  message: Partial<BoardMessageView> = WITH_PICTURE,
  viewer = boardViewerFixture({ isModerator: true })
): void => {
  render(
    <BoardHeldNotice
      message={boardMessageFixture({ status: 'HELD', ...message })}
      viewer={viewer}
    />,
    { wrapper: createQueryWrapper() }
  );
};

const approve = async ({ asSuperUser }: { asSuperUser: boolean }): Promise<void> => {
  await userEvent.click(screen.getByRole('button', { name: 'Approve' }));
  if (asSuperUser) {
    await userEvent.click(within(boardQuestion()).getByRole('switch', { name: SWITCH }));
  }
  await userEvent.click(within(boardQuestion()).getByRole('button', { name: 'Approve' }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
};

beforeEach(() => {
  decide.mockReset().mockResolvedValue({ success: true, data: boardMessageFixture() });
  makeSuperUser
    .mockReset()
    .mockResolvedValue({ success: true, data: { messageId: 'm1' } } as never);
  vi.mocked(toast.success).mockReset();
});

describe('BoardHeldNotice, a message with pictures', () => {
  it.each([
    [1, 'Has a picture.'],
    [2, 'Has pictures.'],
  ])('says that %i held it', (count, reason) => {
    renderHeld({ pictures: Array.from({ length: count }, () => picture) });

    expect(
      screen.getByText(
        `${reason} Only ann and moderators can see this until a moderator approves it.`
      )
    ).toBeInTheDocument();
  });

  it('names everything that held it', () => {
    renderHeld({ ...WITH_PICTURE, hasLink: true });

    expect(screen.getByText(/^Has a link and a picture\./)).toBeInTheDocument();
  });

  it('shows the picture to the moderator who decides on it', () => {
    renderHeld();

    expect(screen.getByRole('img', { name: picture.alt })).toBeInTheDocument();
  });

  it('says before removing that the picture is deleted', async () => {
    renderHeld();

    await userEvent.click(screen.getByRole('button', { name: 'Remove' }));

    expect(boardQuestion()).toHaveAccessibleDescription(
      'Only ann will see it, marked as not approved. Its picture will be deleted.'
    );
  });
});

describe('BoardHeldNotice, a yes that makes the author a super user', () => {
  it('leaves the author as they are unless the moderator says so', async () => {
    renderHeld();

    await approve({ asSuperUser: false });

    expect(decide).toHaveBeenCalledOnce();
    expect(makeSuperUser).not.toHaveBeenCalled();
  });

  it('makes them one once the message is approved, and says so', async () => {
    renderHeld();

    await approve({ asSuperUser: true });

    expect(makeSuperUser.mock.calls).toEqual([[{ messageId: boardMessageFixture().id }]]);
    expect(decide.mock.invocationCallOrder[0]).toBeLessThan(
      makeSuperUser.mock.invocationCallOrder[0] ?? 0
    );
    expect(toast.success).toHaveBeenCalledWith(
      'ann is now a super user. What they upload no longer waits.'
    );
  });

  it('makes nobody one when the message was not approved', async () => {
    decide.mockResolvedValue({ success: false, error: 'It is gone.', code: 'NOT_FOUND' });
    renderHeld();

    await approve({ asSuperUser: true });

    expect(makeSuperUser).not.toHaveBeenCalled();
  });

  it.each([
    ['a message held for its link alone', { hasLink: true }],
    ['a message whose author is gone', { ...WITH_PICTURE, author: null }],
  ])('is not offered for %s', async (_what, message) => {
    renderHeld(message);

    await userEvent.click(screen.getByRole('button', { name: 'Approve' }));

    expect(within(boardQuestion()).queryByRole('switch')).not.toBeInTheDocument();
  });
});
