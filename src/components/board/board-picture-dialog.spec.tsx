/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { postBoardMessageAction } from '@/lib/actions/board-actions';
import {
  confirmBoardPictureAction,
  requestBoardPictureAction,
} from '@/lib/actions/board-picture-actions';
import { BOARD_PICTURE_TYPE_MESSAGE } from '@/lib/constants/board-pictures';
import { putWithProgress } from '@/lib/utils/put-with-progress';
import type * as PutWithProgress from '@/lib/utils/put-with-progress';
import {
  NO_DRAFT,
  composerField,
  fileOf,
  installBoardComposerServer,
  memberWhoAttaches,
  renderBoardComposer,
  sendButton,
  serveBoardRead,
  serveDraft,
} from '@/test-utils/board-composer-scene';

import { boardMessageFixture } from './board-fixtures';

// Adding a picture to a message, from the composer's toolbar to what is posted.

vi.mock('sonner', () => ({ toast: { error: vi.fn(), message: vi.fn() } }));
vi.mock('@/lib/actions/board-actions', () => ({ postBoardMessageAction: vi.fn() }));
vi.mock('@/lib/actions/board-archive-actions', () => ({}));
vi.mock('@/lib/actions/board-moderation-actions', () => ({}));
vi.mock('@/lib/actions/board-attaching-actions', () => ({}));
vi.mock('@/lib/actions/board-attachment-actions', () => ({}));
vi.mock('@/lib/actions/board-picture-actions', () => ({
  requestBoardPictureAction: vi.fn(),
  confirmBoardPictureAction: vi.fn(),
}));
vi.mock('@/lib/actions/submit-abuse-report-action', () => ({}));
vi.mock('@/lib/utils/put-with-progress', async (importActual) => ({
  ...(await importActual<typeof PutWithProgress>()),
  putWithProgress: vi.fn(),
}));

const post = vi.mocked(postBoardMessageAction);
const request = vi.mocked(requestBoardPictureAction);
const confirm = vi.mocked(confirmBoardPictureAction);
const put = vi.mocked(putWithProgress);

const PICTURE_ID = 'e'.repeat(24);
const SONG_ID = '5'.repeat(24);
const PICTURE_READ = `/api/board/pictures/${PICTURE_ID}`;
const PHOTO = fileOf('disc.jpg', 'image/jpeg');
const READY = { id: PICTURE_ID, state: 'ready', error: null };

const RUST = {
  key: 'track-1',
  itemType: 'track',
  title: 'Rust',
  artistName: 'Ceschi',
  coverArt: null,
  duration: 200,
  source: { trackFileId: SONG_ID, releaseId: 'a'.repeat(24) },
};
const FOUND = { groups: [{ key: 'songs', label: 'Songs', items: [RUST] }] };

const dialog = (): HTMLElement => screen.getByRole('dialog', { name: 'Add a picture' });
const insert = (): HTMLElement => within(dialog()).getByRole('button', { name: 'Insert picture' });

const chooser = (): HTMLElement =>
  within(dialog()).getByRole('button', { name: /Choose a picture/ });

const openDialog = async (): Promise<HTMLElement> => {
  await composerField();
  await userEvent.click(screen.getByRole('button', { name: 'Picture' }));

  return dialog();
};

const pick = async (file: File = PHOTO): Promise<void> => {
  await waitFor(() => expect(chooser()).toBeEnabled());
  await userEvent.upload(within(dialog()).getByLabelText('Picture to add'), file, {
    applyAccept: false,
  });
};

const insertOnceReady = async (): Promise<void> => {
  await waitFor(() => expect(insert()).toHaveAttribute('aria-disabled', 'false'));
  await userEvent.click(insert());
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
};

installBoardComposerServer();

beforeEach(() => {
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:disc');
  vi.spyOn(URL, 'revokeObjectURL').mockReturnValue();
  post.mockReset().mockResolvedValue({ success: true, data: boardMessageFixture() });
  request.mockReset().mockResolvedValue({
    success: true,
    data: { uploadUrl: 'https://uploads.example/put', uploadKey: 'uploads/e' },
  });
  confirm.mockReset().mockResolvedValue({ success: true, data: { pictureId: PICTURE_ID } });
  put.mockReset().mockResolvedValue(undefined);
  serveBoardRead(PICTURE_READ, READY);
});

describe('adding a picture to a message', () => {
  it('posts the message with the picture, what it shows and how the text goes', async () => {
    renderBoardComposer();
    await openDialog();
    await pick();
    await userEvent.type(within(dialog()).getByLabelText('What it shows'), 'A warped disc');
    await userEvent.click(within(dialog()).getByRole('radio', { name: 'Text on the left' }));
    await insertOnceReady();

    await userEvent.click(sendButton());

    expect(request.mock.calls).toEqual([
      [{ contentType: 'image/jpeg', fileSize: 1024, acceptAgreement: false }],
    ]);
    expect(confirm.mock.calls).toEqual([[{ uploadKey: 'uploads/e' }]]);
    expect(post.mock.calls[0]?.[0]).toMatchObject({
      bodyHtml: expect.stringContaining(
        `<figure data-picture="${PICTURE_ID}" data-wrap="right" data-alt="A warped disc"></figure>`
      ),
    });
  });

  it('goes with the song picked from the label’s own', async () => {
    serveBoardRead('/api/playlists/media-search', FOUND);
    renderBoardComposer();
    await openDialog();
    await pick();
    await userEvent.type(within(dialog()).getByRole('searchbox', { name: /Song/ }), 'rust');
    await userEvent.click(await within(dialog()).findByRole('button', { name: /Rust/ }));
    expect(within(dialog()).getByRole('button', { name: 'Remove the song Rust' })).toBeVisible();
    await insertOnceReady();

    await userEvent.click(sendButton());

    expect(post.mock.calls[0]?.[0]).toMatchObject({
      bodyHtml: expect.stringContaining(`data-song="${SONG_ID}"`),
    });
  });

  it('cannot be inserted while it is processing, and says so', async () => {
    serveBoardRead(PICTURE_READ, { ...READY, state: 'processing' });
    const { leave } = renderBoardComposer();
    await openDialog();
    await pick();

    expect(await within(dialog()).findByText(/^Getting it ready/)).toBeInTheDocument();
    await userEvent.click(insert());

    expect(dialog()).toBeInTheDocument();
    // Its timer would ask after the picture again once the server is gone.
    leave();
  });

  it('is stopped on its way when the dialog closes', async () => {
    put.mockReturnValue(new Promise(() => undefined));
    renderBoardComposer();
    await openDialog();
    await pick();
    await waitFor(() => expect(put).toHaveBeenCalled());

    await userEvent.click(within(dialog()).getByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(put.mock.calls[0]?.[2].signal?.aborted).toBe(true));
    expect(confirm).not.toHaveBeenCalled();
  });

  it('takes a picture that is dropped', async () => {
    renderBoardComposer();
    await openDialog();
    await waitFor(() => expect(chooser()).toBeEnabled());

    fireEvent.drop(chooser(), { dataTransfer: { files: [PHOTO] } });

    expect(await within(dialog()).findByText('disc.jpg')).toBeInTheDocument();
  });
});

describe('what the picture dialog tells the member', () => {
  it.each([
    ['held', 'A message with a picture waits for a moderator before anyone else can see it.'],
    ['never', 'A message with a picture waits for a moderator before anyone else can see it.'],
    ['freely', 'Everyone on the board sees it as soon as you post.'],
  ] as const)('says what posting does for one who attaches %s', async (attaches, words) => {
    renderBoardComposer({ viewerState: memberWhoAttaches(attaches) });

    expect(await openDialog()).toHaveAccessibleDescription(words);
  });

  it('asks a member who has not to accept the agreement before anything is picked', async () => {
    serveDraft({ ...NO_DRAFT, agreed: false });
    renderBoardComposer();
    await openDialog();
    const agreement = await within(dialog()).findByRole('switch');
    expect(chooser()).toBeDisabled();

    await userEvent.click(agreement);
    await pick();

    await waitFor(() =>
      expect(request.mock.calls[0]?.[0]).toMatchObject({ acceptAgreement: true })
    );
  });

  it('refuses a file that is no picture before anything is asked for', async () => {
    renderBoardComposer();
    await openDialog();

    await pick(fileOf('demo.mp3', 'audio/mpeg'));

    expect(within(dialog()).getByRole('alert')).toHaveTextContent(BOARD_PICTURE_TYPE_MESSAGE);
    expect(request).not.toHaveBeenCalled();
  });

  it.each([
    [
      'the server refused',
      (): unknown =>
        request.mockResolvedValue({ success: false, error: 'Too many.', code: 'LIMIT_EXCEEDED' }),
      'Too many.',
    ],
    [
      'did not get there',
      (): unknown => put.mockRejectedValue(new Error('dropped')),
      'The upload did not finish. Try the picture again.',
    ],
    [
      'could not be processed',
      (): void => serveBoardRead(PICTURE_READ, { ...READY, state: 'failed', error: 'Too large.' }),
      'Too large.',
    ],
  ])('says why a picture %s', async (_what, given, words) => {
    given();
    renderBoardComposer();
    await openDialog();
    await pick();

    expect(await within(dialog()).findByRole('alert')).toHaveTextContent(words);
  });
});
