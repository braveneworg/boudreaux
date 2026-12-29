/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { createBoardTopicAction } from '@/lib/actions/board-actions';
import type { BoardAttaches } from '@/lib/constants/board-attachments';
import {
  DRAFT_ID,
  draftOf,
  draftReads,
  installBoardComposerServer,
  memberWhoAttaches,
  serveDraft,
} from '@/test-utils/board-composer-scene';
import { createQueryWrapper } from '@/test-utils/create-query-wrapper';
import { fakeAction } from '@/test-utils/fake-action';
import { pendingAction } from '@/test-utils/press-and-confirm';

import { BoardComposerProvider } from './board-composer';
import { BoardCreateTopicDialog } from './board-create-topic-dialog';

// The description of a new topic: the message editor's tools and its
// attachment row, in a dialog that is a form of its own (ADR-0039).

vi.mock('sonner', () => ({ toast: { error: vi.fn(), message: vi.fn() } }));
vi.mock('@/lib/actions/board-actions', () => ({ createBoardTopicAction: vi.fn() }));
vi.mock('@/lib/actions/board-archive-actions', () => ({}));
vi.mock('@/lib/actions/board-moderation-actions', () => ({}));
vi.mock('@/lib/actions/board-attaching-actions', () => ({}));
vi.mock('@/lib/actions/board-attachment-actions', () => ({}));
vi.mock('@/lib/actions/submit-abuse-report-action', () => ({}));

const createTopic = fakeAction(createBoardTopicAction);
const REFUSED = { success: false, error: 'No.', code: 'UNKNOWN' };
const LIMITS = 'Video up to 500 MB. Audio up to 50 MB.';

const renderDialog = async (attaches: BoardAttaches = 'freely'): Promise<HTMLElement> => {
  const viewerState = memberWhoAttaches(attaches);
  render(
    <BoardComposerProvider viewerState={viewerState}>
      <BoardCreateTopicDialog
        open
        viewer={viewerState.viewer}
        onOpenChange={vi.fn()}
        onCreated={vi.fn()}
      />
    </BoardComposerProvider>,
    { wrapper: createQueryWrapper() }
  );
  await userEvent.type(screen.getByLabelText('Title'), 'Flexi discs');

  return screen.findByRole('textbox', { name: 'Description' });
};

/** Write a link with the toolbar: happy-dom types nothing into an editor. */
const writeLink = async (): Promise<void> => {
  await userEvent.click(screen.getByRole('button', { name: 'Link' }));
  const asked = screen.getByRole('dialog', { name: 'Add a link' });
  await userEvent.type(within(asked).getByLabelText('Link address'), 'https://a.example{Enter}');
  await waitFor(() => expect(asked).not.toBeInTheDocument());
};

const submit = (): Promise<void> =>
  userEvent.click(screen.getByRole('button', { name: 'Create topic' }));
const sent = (): unknown => createTopic.mock.calls[0]?.[0];

installBoardComposerServer();

beforeEach(() => {
  createTopic.mockReset().mockResolvedValue(REFUSED);
});

describe('the description of a new topic', () => {
  it('offers the tools a message has', async () => {
    await renderDialog();

    const tools = within(screen.getByRole('toolbar', { name: 'Formatting' }));

    expect(tools.getAllByRole('button').map((tool) => tool.getAttribute('aria-label'))).toEqual([
      'Bold',
      'Italic',
      'Emoji',
      'Link',
      'Picture',
      'Mention someone',
    ]);
  });

  it('is gone to from its label', async () => {
    const field = await renderDialog();

    await userEvent.click(screen.getByText('Description'));

    await waitFor(() => expect(field).toHaveFocus());
  });

  it('sends what was written as it was set', async () => {
    await renderDialog();
    await writeLink();

    await submit();

    await waitFor(() =>
      expect(sent()).toMatchObject({
        description: expect.stringContaining('href="https://a.example"'),
      })
    );
  });

  it('starts no topic when a dialog of its tools is answered', async () => {
    await renderDialog();

    await writeLink();

    expect(createTopic).not.toHaveBeenCalled();
  });

  it('says that a description with a picture waits, to a member whose pictures do', async () => {
    await renderDialog('never');

    await userEvent.click(screen.getByRole('button', { name: 'Picture' }));

    expect(screen.getByRole('dialog', { name: 'Add a picture' })).toHaveAccessibleDescription(
      'A description with a picture waits for a moderator before anyone else can see it.'
    );
  });

  it('cannot be written in while the topic is on its way, and can when it was refused', async () => {
    const { running, settle } = pendingAction();
    createTopic.mockReturnValueOnce(running.then(() => REFUSED));
    const field = await renderDialog();

    await submit();
    await waitFor(() => expect(field).toHaveAttribute('contenteditable', 'false'));
    expect(screen.getByRole('toolbar', { name: 'Formatting' }).parentElement).toHaveAttribute(
      'inert'
    );
    settle();

    await waitFor(() => expect(field).toHaveAttribute('contenteditable', 'true'));
  });

  it('puts the server’s refusal of it under it', async () => {
    createTopic.mockResolvedValueOnce({
      ...REFUSED,
      fieldErrors: { description: ['Keep the description to 600 characters.'] },
    });
    const field = await renderDialog();

    await submit();

    await waitFor(() =>
      expect(field).toHaveAccessibleDescription(/Keep the description to 600 characters\.$/)
    );
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent('Keep the description to 600 characters.');
  });
});

describe('the video or audio of a new topic', () => {
  it('goes with the topic once it is ready', async () => {
    serveDraft(draftOf());
    await renderDialog();
    expect(await screen.findByText('demo.mp3 will be posted with this topic.')).toBeInTheDocument();

    await submit();

    await waitFor(() => expect(sent()).toMatchObject({ attachmentId: DRAFT_ID }));
  });

  it('is left out while it is processing, and the row says so', async () => {
    serveDraft(draftOf({ state: 'processing' }));
    await renderDialog();
    expect(
      await screen.findByText(/A topic you create before it is ready starts without it\./)
    ).toBeInTheDocument();

    await submit();

    await waitFor(() => expect(sent()).toBeDefined());
    expect(sent()).not.toHaveProperty('attachmentId');
  });

  it('is read again when the topic it was to go with was refused', async () => {
    serveDraft(draftOf());
    await renderDialog();
    await screen.findByText('demo.mp3 will be posted with this topic.');
    const before = draftReads();

    await submit();

    await waitFor(() => expect(draftReads()).toBeGreaterThan(before));
  });

  it('offers to attach under the description, outside its toolbar', async () => {
    await renderDialog();

    const attach = await screen.findByRole('button', { name: 'Attach video or audio' });

    expect(screen.getByRole('toolbar', { name: 'Formatting' })).not.toContainElement(attach);
  });

  it('says how large a file can be in the dialog itself, and nothing more when that button is pointed at', async () => {
    await renderDialog();
    const attach = await screen.findByRole('button', { name: 'Attach video or audio' });
    await waitFor(() => expect(attach).toBeEnabled());

    await userEvent.hover(attach);

    expect(within(screen.getByRole('dialog')).getByText(LIMITS)).toBeInTheDocument();
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('has no row for a member no moderator let attach', async () => {
    await renderDialog('never');

    expect(screen.queryByRole('button', { name: /^Attach/ })).not.toBeInTheDocument();
  });
});
