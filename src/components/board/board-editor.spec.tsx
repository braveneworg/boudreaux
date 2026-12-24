/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ComponentProps, ReactNode } from 'react';

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { postBoardMessageAction } from '@/lib/actions/board-actions';
import { createBoardComposerWrapper } from '@/test-utils/board-composer-scene';

import { useBoardComposerField } from './board-composer';
import { BoardEditor } from './board-editor';
import { TOPIC_ID, boardMessageFixture } from './board-fixtures';

vi.mock('sonner', () => ({ toast: { error: vi.fn(), message: vi.fn() } }));
vi.mock('@/lib/actions/board-actions', () => ({ postBoardMessageAction: vi.fn() }));
vi.mock('@/lib/actions/board-moderation-actions', () => ({}));
vi.mock('@/lib/actions/board-attaching-actions', () => ({}));
vi.mock('@/lib/actions/board-attachment-actions', () => ({}));
vi.mock('@/lib/actions/submit-abuse-report-action', () => ({}));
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

const post = vi.mocked(postBoardMessageAction);

type EditorProps = ComponentProps<typeof BoardEditor>;

/** The editor on the composer's field for a topic, as the bar draws it. */
const Editor = (props: Partial<EditorProps>) => (
  <BoardEditor
    variant="composer"
    label="Message"
    placeholder="Write a message"
    sendLabel="Send"
    mentionNames={['ann', 'bo']}
    field={useBoardComposerField({ topicId: TOPIC_ID, parentId: null })}
    {...props}
  />
);

const renderEditor = async (props: Partial<EditorProps> = {}): Promise<HTMLElement> => {
  render(<Editor {...props} />, { wrapper: createBoardComposerWrapper() });

  return waitFor(() => screen.getByRole('textbox', { name: props.label ?? 'Message' }));
};

const writeEmoji = (): Promise<void> =>
  userEvent.click(screen.getByRole('button', { name: 'Emoji' }));

const send = (): Promise<void> => userEvent.click(screen.getByRole('button', { name: 'Send' }));

/** The bodies posted so far, oldest first. */
const posted = (): unknown[] =>
  post.mock.calls.map(([input]) => Reflect.get(input ?? {}, 'bodyHtml'));

beforeEach(() => {
  post.mockReset().mockResolvedValue({ success: true, data: boardMessageFixture() });
});

describe('BoardEditor', () => {
  it('shows what it is given under the field', async () => {
    await renderEditor({ below: <p>Attach a file</p> });

    expect(screen.getByText('Attach a file')).toBeInTheDocument();
  });

  it('offers bold, italic, emoji, a link and a mention', async () => {
    await renderEditor();

    expect(
      within(screen.getByRole('toolbar', { name: 'Formatting' }))
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label'))
    ).toEqual(['Bold', 'Italic', 'Emoji', 'Link', 'Mention someone']);
  });

  it('names the field and says it takes more than one line', async () => {
    const field = await renderEditor({ label: 'Reply to @ann', sendLabel: 'Reply' });

    expect(field).toHaveAttribute('aria-multiline', 'true');
    expect(screen.getByRole('button', { name: 'Reply' })).toBeInTheDocument();
  });

  it('shows what to write until something is written', async () => {
    await renderEditor();

    expect(screen.getByText('Write a message')).toBeInTheDocument();

    await writeEmoji();

    await waitFor(() => expect(screen.queryByText('Write a message')).not.toBeInTheDocument());
  });

  it('sends nothing while nothing is written', async () => {
    await renderEditor();

    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
  });

  it('sends what was written, then empties the field for the next message', async () => {
    const field = await renderEditor();

    await writeEmoji();
    await send();

    await waitFor(() => expect(field).toHaveTextContent(''));
    expect(posted()).toEqual(['<p>🎉</p>']);
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
  });

  it('writes a mention of someone in the topic from the list', async () => {
    await renderEditor();

    await userEvent.click(screen.getByRole('button', { name: 'Mention someone' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: '@bo' }));
    await send();

    await waitFor(() => expect(posted()).toEqual(['<p>@bo </p>']));
  });

  it('says how to mention someone when the topic has no names to offer', async () => {
    await renderEditor({ mentionNames: [] });

    await userEvent.click(screen.getByRole('button', { name: 'Mention someone' }));

    expect(await screen.findByText('Type @ and a username to mention someone.')).toBeVisible();
  });

  it('adds a link from the dialog, which says a moderator will look at it first', async () => {
    await renderEditor();

    await userEvent.click(screen.getByRole('button', { name: 'Link' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a link' });
    expect(dialog).toHaveTextContent(
      'A message with a link waits for a moderator before anyone else can see it.'
    );
    await userEvent.type(within(dialog).getByLabelText('Link address'), 'https://example.com/zine');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add link' }));
    await send();

    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    expect(posted()[0]).toContain('href="https://example.com/zine"');
  });

  it('refuses a link that is not an https address, and says why', async () => {
    await renderEditor();

    await userEvent.click(screen.getByRole('button', { name: 'Link' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a link' });
    await userEvent.type(within(dialog).getByLabelText('Link address'), 'http://example.com');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add link' }));

    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'Enter a full address that starts with https://'
    );
    expect(screen.getByRole('button', { name: 'Send', hidden: true })).toBeDisabled();
  });

  it('marks Bold as on once it is chosen', async () => {
    await renderEditor();

    await userEvent.click(screen.getByRole('button', { name: 'Bold' }));

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Bold' })).toHaveAttribute('aria-pressed', 'true')
    );
  });
});
