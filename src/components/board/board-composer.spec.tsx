/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen } from '@testing-library/react';
import { toast } from 'sonner';

import {
  confirmBoardUploadAction,
  requestBoardUploadAction,
} from '@/lib/actions/board-attachment-actions';
import type * as PutWithProgress from '@/lib/utils/put-with-progress';
import { putWithProgress } from '@/lib/utils/put-with-progress';
import {
  FLEXI,
  ZINES,
  attachButton,
  composerField,
  installBoardComposerServer,
  memberWhoAttaches,
  mention,
  pickFileThatStaysOnItsWay,
  putSignal,
  renderBoardComposer,
} from '@/test-utils/board-composer-scene';

import {
  useBoardComposerAttachment,
  useBoardComposerField,
  useBoardPostedCount,
} from './board-composer';
import { MESSAGE_ID } from './board-fixtures';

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

installBoardComposerServer();

beforeEach(() => {
  vi.mocked(putWithProgress).mockReset();
  vi.mocked(toast.message).mockReset();
  vi.mocked(requestBoardUploadAction)
    .mockReset()
    .mockResolvedValue({
      success: true,
      data: { uploadUrl: 'https://uploads.example/put', uploadKey: 'uploads/u1/key' },
    });
  vi.mocked(confirmBoardUploadAction).mockReset();
});

/** What the composer holds for the thread under one of the open topic's messages. */
const ThreadWords = () => (
  <output>{useBoardComposerField({ topicId: FLEXI.id, parentId: MESSAGE_ID }).written()}</output>
);

describe('what is written in the composer', () => {
  it('stays with its topic while the member reads another', async () => {
    const { show } = renderBoardComposer();
    await composerField(FLEXI);
    await mention('bo');

    show({ topic: ZINES });
    await composerField(ZINES);
    show({ topic: FLEXI });

    expect(await composerField(FLEXI)).toHaveTextContent('@bo');
  });

  it('is not carried into another topic', async () => {
    const { show } = renderBoardComposer();
    await composerField(FLEXI);
    await mention('bo');

    show({ topic: ZINES });

    expect(await composerField(ZINES)).toHaveTextContent('');
  });

  it('is not carried into a thread under one of the topic’s messages', async () => {
    const { show } = renderBoardComposer({ beside: <ThreadWords /> });
    await composerField(FLEXI);
    await mention('bo');

    // Drawn again, so the thread's words are read as they are now.
    show({});

    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('stays with its topic while a view takes the topic’s place', async () => {
    const { show } = renderBoardComposer();
    await composerField(FLEXI);
    await mention('ann');

    show({ topic: null });
    show({ topic: FLEXI });

    expect(await composerField(FLEXI)).toHaveTextContent('@ann');
  });

  it('comes back as it was left, to the space the member stopped on', async () => {
    const { show } = renderBoardComposer();
    await composerField(FLEXI);
    await mention('bo');

    show({ topic: null });
    show({ topic: FLEXI });

    expect((await composerField(FLEXI)).textContent).toBe('@bo ');
  });
});

describe('a file on its way', () => {
  it('still shows, with the way to cancel it, after the member opens another topic', async () => {
    const { show } = renderBoardComposer();
    await pickFileThatStaysOnItsWay();

    show({ topic: ZINES });

    expect(screen.getByText('Uploading demo.mp3')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel upload' })).toBeInTheDocument();
  });

  it('leaves no second file to attach in the topic opened meanwhile', async () => {
    const { show } = renderBoardComposer();
    await pickFileThatStaysOnItsWay();

    show({ topic: ZINES });
    await composerField(ZINES);

    expect(attachButton()).not.toBeInTheDocument();
  });

  it('goes on being sent while a view hides the bar, and shows again after it', async () => {
    const { show } = renderBoardComposer();
    await pickFileThatStaysOnItsWay();

    show({ topic: null });
    show({ topic: FLEXI });

    expect(screen.getByText('Uploading demo.mp3')).toBeInTheDocument();
    expect(putSignal()?.aborted).toBe(false);
  });

  it('is cancelled when the member leaves the board', async () => {
    const { leave } = renderBoardComposer();
    await pickFileThatStaysOnItsWay();

    leave();

    expect(putSignal()?.aborted).toBe(true);
  });

  it('is cancelled when the member can no longer attach, and they are told', async () => {
    const { show } = renderBoardComposer();
    await pickFileThatStaysOnItsWay();

    show({ viewerState: memberWhoAttaches('never') });

    expect(putSignal()?.aborted).toBe(true);
    expect(vi.mocked(toast.message).mock.calls).toEqual([
      ['You can no longer attach video and audio, so the upload of demo.mp3 was cancelled.'],
    ]);
  });

  it('tells them once, however often they stop and start being able to attach meanwhile', async () => {
    const { show } = renderBoardComposer();
    await pickFileThatStaysOnItsWay();

    show({ viewerState: memberWhoAttaches('never') });
    show({ viewerState: memberWhoAttaches('held') });
    show({ viewerState: memberWhoAttaches('never') });

    expect(toast.message).toHaveBeenCalledTimes(1);
  });

  it('tells a member who can no longer attach nothing when no file was on its way', async () => {
    const { show } = renderBoardComposer();
    await composerField(FLEXI);

    show({ viewerState: memberWhoAttaches('never') });

    expect(toast.message).not.toHaveBeenCalled();
  });
});

describe('the composer, read where the board has not mounted it', () => {
  const NOT_MOUNTED = 'The board’s composer is read outside BoardComposerProvider.';
  const Field = () => <>{useBoardComposerField({ topicId: FLEXI.id, parentId: null }).refusal}</>;
  const Attachment = () => <>{useBoardComposerAttachment()?.error}</>;
  const Posted = () => <>{useBoardPostedCount(FLEXI.id)}</>;

  it.each([
    ['a field', Field],
    ['the attachment', Attachment],
    ['what was posted', Posted],
  ])('refuses to hand out %s', (_what, Reader) => {
    // React reports the throw on the console as well as to the caller.
    const reported = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(() => render(<Reader />)).toThrow(NOT_MOUNTED);
    reported.mockRestore();
  });
});
