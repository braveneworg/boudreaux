/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ReactNode } from 'react';

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { BoardDraftAttachment, BoardDraftState } from '@/lib/types/domain/board-attachment';

import { BoardAttachingComposer } from './board-attaching-composer';
import { TOPIC_ID, boardMessageFixture } from './board-fixtures';

import type { BoardAttachmentUpload } from './use-board-attachment-upload';

const hooks = vi.hoisted(() => ({
  post: vi.fn(),
  refetch: vi.fn(),
  draftState: { current: undefined as unknown },
  upload: { current: null as unknown },
}));

vi.mock('./use-board-actions', () => ({ useBoardActions: () => ({ post: hooks.post }) }));
vi.mock('./use-board-attachment-upload', () => ({
  useBoardAttachmentUpload: () => hooks.upload.current,
}));
vi.mock('@/hooks/queries/use-board-draft-attachment-query', () => ({
  useBoardDraftAttachmentQuery: () => ({
    data: hooks.draftState.current,
    isError: hooks.draftState.current === undefined,
    refetch: hooks.refetch,
  }),
}));
vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), message: vi.fn() } }));
// The real picker loads its emoji on demand; one emoji is enough to write with.
vi.mock('@/components/board/board-emoji-picker', () => ({
  BoardEmojiPicker: ({
    trigger,
    onSelect,
  }: {
    trigger: ReactNode;
    onSelect: (emoji: string) => void;
  }) => <span onClickCapture={() => onSelect('🎉')}>{trigger}</span>,
}));

const DRAFT_ID = 'c'.repeat(24);
const DRAFT: BoardDraftAttachment = {
  id: DRAFT_ID,
  kind: 'AUDIO',
  fileName: 'demo.mp3',
  state: 'ready',
  error: null,
  progress: null,
};
const READY: BoardDraftState = { agreed: true, draft: DRAFT };
const NOTHING: BoardDraftState = { agreed: true, draft: null };
const draftIn = (state: 'processing' | 'failed'): BoardDraftState => ({
  agreed: true,
  draft: { ...DRAFT, state },
});
const WITHOUT_A_FILE = [[{ topicId: TOPIC_ID, parentId: null, bodyHtml: '<p>🎉</p>' }]];
const idle: BoardAttachmentUpload = {
  upload: null,
  error: null,
  start: vi.fn(async () => undefined),
  dismiss: vi.fn(),
};
const POSTED = { success: true, data: boardMessageFixture() };
const REFUSED = {
  success: false,
  error: 'That attachment is no longer waiting.',
  code: 'NOT_FOUND',
};

const onPosted = vi.fn();

const renderComposer = (
  // `'unread'` and not `undefined`, which would take the default.
  state: BoardDraftState | 'unread' = NOTHING,
  upload: Partial<BoardAttachmentUpload> = {},
  isHeld = false
) => {
  hooks.draftState.current = state === 'unread' ? undefined : state;
  hooks.upload.current = { ...idle, ...upload };

  return render(
    <BoardAttachingComposer
      topic={{ id: TOPIC_ID, title: 'Flexi discs' }}
      mentionNames={['ann']}
      onPosted={onPosted}
      isHeld={isHeld}
    />
  );
};

const writeAndSend = async (): Promise<void> => {
  await screen.findByRole('textbox', { name: 'Message Flexi discs' });
  await userEvent.click(screen.getByRole('button', { name: 'Emoji' }));
  await userEvent.click(screen.getByRole('button', { name: 'Send' }));
};

beforeEach(() => {
  hooks.post.mockReset().mockResolvedValue(POSTED);
  hooks.refetch.mockReset();
  onPosted.mockReset();
});

describe('BoardAttachingComposer', () => {
  it('offers to attach a file under the field', async () => {
    renderComposer();

    expect(
      await screen.findByRole('button', { name: 'Attach video or audio' })
    ).toBeInTheDocument();
  });

  it('posts the message with the draft that is waiting', async () => {
    renderComposer(READY);

    await writeAndSend();

    await waitFor(() =>
      expect(hooks.post.mock.calls).toEqual([
        [{ topicId: TOPIC_ID, parentId: null, bodyHtml: '<p>🎉</p>', attachmentId: DRAFT_ID }],
      ])
    );
  });

  it('posts a message with no attachment as any member’s is posted', async () => {
    renderComposer();

    await writeAndSend();

    await waitFor(() => expect(hooks.post.mock.calls).toEqual(WITHOUT_A_FILE));
  });

  it('reports the message once it is posted', async () => {
    renderComposer(READY);

    await writeAndSend();

    await waitFor(() => expect(onPosted.mock.calls).toEqual([[POSTED.data]]));
  });

  it('posts a message without the file that is still on its way', async () => {
    renderComposer(NOTHING, { upload: { fileName: 'demo.mp3', fraction: 0.5 } });

    await writeAndSend();

    await waitFor(() => expect(hooks.post.mock.calls).toEqual(WITHOUT_A_FILE));
  });

  it.each([
    ['is still being processed', 'processing'],
    ['could not be processed', 'failed'],
  ] as const)('posts a message without a draft that %s', async (_what, state) => {
    renderComposer(draftIn(state));

    await writeAndSend();

    await waitFor(() => expect(hooks.post.mock.calls).toEqual(WITHOUT_A_FILE));
  });

  it('says the draft could not be read, and reads it again on request', async () => {
    renderComposer('unread');

    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));

    expect(hooks.refetch).toHaveBeenCalledTimes(1);
  });

  it('reads the draft again when a message that carried it is refused', async () => {
    hooks.post.mockResolvedValueOnce(REFUSED);
    renderComposer(READY);

    await writeAndSend();

    expect(await screen.findByText('That attachment is no longer waiting.')).toBeInTheDocument();
    expect(hooks.refetch).toHaveBeenCalledTimes(1);
  });

  it('reads no draft again when a refused message carried none', async () => {
    hooks.post.mockResolvedValueOnce({ ...REFUSED, error: 'Write a message first.' });
    renderComposer();

    await writeAndSend();

    expect(await screen.findByText('Write a message first.')).toBeInTheDocument();
    expect(hooks.refetch).not.toHaveBeenCalled();
  });

  it('tells a member whose attachments are held that a moderator looks first', async () => {
    renderComposer(READY, {}, true);

    expect(
      await screen.findByText(
        /A moderator will look at the message before anyone else can see it\./
      )
    ).toBeInTheDocument();
  });
});
