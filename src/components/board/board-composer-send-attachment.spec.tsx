/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { postBoardMessageAction } from '@/lib/actions/board-actions';
import { requestBoardUploadAction } from '@/lib/actions/board-attachment-actions';
import type * as PutWithProgress from '@/lib/utils/put-with-progress';
import {
  DRAFT_ID,
  FLEXI,
  NO_DRAFT,
  attachButton,
  draftOf,
  draftReads,
  installBoardComposerServer,
  memberWhoAttaches,
  pickFileThatStaysOnItsWay,
  renderBoardComposer,
  serveDraft,
  writeAndSend,
} from '@/test-utils/board-composer-scene';

import { useBoardComposerField } from './board-composer';
import { MESSAGE_ID, boardMessageFixture } from './board-fixtures';

vi.mock('sonner', () => ({ toast: { error: vi.fn(), message: vi.fn() } }));
vi.mock('@/lib/actions/board-actions', () => ({ postBoardMessageAction: vi.fn() }));
vi.mock('@/lib/actions/board-archive-actions', () => ({}));
vi.mock('@/lib/actions/board-moderation-actions', () => ({}));
vi.mock('@/lib/actions/board-attaching-actions', () => ({}));
vi.mock('@/lib/actions/board-attachment-actions', () => ({
  requestBoardUploadAction: vi.fn(),
  confirmBoardUploadAction: vi.fn(),
  removeBoardDraftAction: vi.fn(),
}));
vi.mock('@/lib/actions/submit-abuse-report-action', () => ({}));
// The one request that is not `fetch`: the file itself, sent with its progress.
vi.mock('@/lib/utils/put-with-progress', async (importActual) => ({
  ...(await importActual<typeof PutWithProgress>()),
  putWithProgress: vi.fn(),
}));

const post = vi.mocked(postBoardMessageAction);
const WITHOUT_A_FILE = [[{ topicId: FLEXI.id, parentId: null, bodyHtml: '<p>@bo </p>' }]];
const GOES_WITH = 'demo.mp3 will be posted with your next message.';
const GONE = 'That attachment is no longer waiting.';
const refused = (error: string) => ({ success: false as const, error, code: 'NOT_FOUND' as const });

/** Open the board on a member who attaches, once the bar shows what the server answered. */
const openWith = async (answer: Parameters<typeof serveDraft>[0], shows: string | null = null) => {
  serveDraft(answer);
  renderBoardComposer();
  await (shows === null
    ? waitFor(() => expect(attachButton()).toBeEnabled())
    : screen.findByText(shows, { exact: false }));
};

/** A reply written and sent through the composer's interface, as a thread's reply field does. */
const Reply = () => {
  const field = useBoardComposerField({ topicId: FLEXI.id, parentId: MESSAGE_ID });

  return (
    <button
      type="button"
      onClick={() => {
        field.write('<p>Same here.</p>');
        void field.send();
      }}
    >
      Reply
    </button>
  );
};

installBoardComposerServer();

beforeEach(() => {
  post.mockReset().mockResolvedValue({ success: true, data: boardMessageFixture() });
  vi.mocked(requestBoardUploadAction).mockReset();
});

describe('sending from the composer of a member who attaches', () => {
  it('posts the message with the draft attachment that is waiting', async () => {
    await openWith(draftOf(), GOES_WITH);

    await writeAndSend();

    await waitFor(() =>
      expect(post.mock.calls).toEqual([
        [{ topicId: FLEXI.id, parentId: null, bodyHtml: '<p>@bo </p>', attachmentId: DRAFT_ID }],
      ])
    );
  });

  it('offers a file again once the draft attachment has gone with a message', async () => {
    await openWith(draftOf(), GOES_WITH);
    serveDraft(NO_DRAFT);

    await writeAndSend();

    await waitFor(() => expect(attachButton()).toBeEnabled());
    expect(screen.queryByText(GOES_WITH)).not.toBeInTheDocument();
  });

  it('posts a message with no attachment as any member’s is posted', async () => {
    await openWith(NO_DRAFT);

    await writeAndSend();

    await waitFor(() => expect(post.mock.calls).toStrictEqual(WITHOUT_A_FILE));
  });

  it('posts a message without the file that is still on its way', async () => {
    vi.mocked(requestBoardUploadAction).mockResolvedValueOnce({
      success: true,
      data: { uploadUrl: 'https://uploads.example/put', uploadKey: 'uploads/u1/key' },
    });
    await openWith(NO_DRAFT);
    await pickFileThatStaysOnItsWay();

    await writeAndSend();

    await waitFor(() => expect(post.mock.calls).toStrictEqual(WITHOUT_A_FILE));
  });

  it.each([
    ['is still being processed', 'processing', 'Processing demo.mp3.'],
    ['could not be processed', 'failed', 'It could not be processed.'],
  ] as const)('posts a message without a draft attachment that %s', async (_what, state, shows) => {
    await openWith(draftOf({ state }), shows);

    await writeAndSend();

    await waitFor(() => expect(post.mock.calls).toStrictEqual(WITHOUT_A_FILE));
  });

  it('posts a reply without the draft attachment, which goes with a message of the topic’s own', async () => {
    serveDraft(draftOf());
    renderBoardComposer({ beside: <Reply /> });
    await screen.findByText(GOES_WITH, { exact: false });

    await userEvent.click(screen.getByRole('button', { name: 'Reply' }));

    await waitFor(() =>
      expect(post.mock.calls).toStrictEqual([
        [{ topicId: FLEXI.id, parentId: MESSAGE_ID, bodyHtml: '<p>Same here.</p>' }],
      ])
    );
  });

  it('posts a message without the draft attachment of a member who can no longer attach', async () => {
    serveDraft(draftOf());
    const { show } = renderBoardComposer();
    await screen.findByText(GOES_WITH, { exact: false });

    show({ viewerState: memberWhoAttaches('never') });
    await writeAndSend();

    await waitFor(() => expect(post.mock.calls).toStrictEqual(WITHOUT_A_FILE));
  });

  it('reads the draft attachment again when a message that carried it is refused', async () => {
    post.mockResolvedValueOnce(refused(GONE));
    await openWith(draftOf(), GOES_WITH);
    serveDraft(NO_DRAFT);

    await writeAndSend();

    expect(await screen.findByRole('alert')).toHaveTextContent(GONE);
    await waitFor(() => expect(attachButton()).toBeEnabled());
    expect(draftReads()).toBe(2);
  });

  it('reads no draft attachment again when a refused message carried none', async () => {
    post.mockResolvedValueOnce(refused('Write a message first.'));
    await openWith(NO_DRAFT);

    await writeAndSend();

    expect(await screen.findByRole('alert')).toHaveTextContent('Write a message first.');
    expect(draftReads()).toBe(1);
  });
});
