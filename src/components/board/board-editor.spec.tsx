/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ReactNode } from 'react';

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { BoardEditor } from './board-editor';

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

const onSend = vi.fn<(bodyHtml: string) => Promise<string | null>>();

const renderEditor = async (
  props: Partial<Parameters<typeof BoardEditor>[0]> = {}
): Promise<HTMLElement> => {
  render(
    <BoardEditor
      variant="composer"
      label="Message"
      placeholder="Write a message"
      sendLabel="Send"
      mentionNames={['ann', 'bo']}
      onSend={onSend}
      {...props}
    />
  );

  return waitFor(() => screen.getByRole('textbox', { name: props.label ?? 'Message' }));
};

const writeEmoji = (): Promise<void> =>
  userEvent.click(screen.getByRole('button', { name: 'Emoji' }));

const send = (): Promise<void> => userEvent.click(screen.getByRole('button', { name: 'Send' }));

beforeEach(() => {
  onSend.mockReset();
  onSend.mockResolvedValue(null);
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
    expect(onSend.mock.calls).toEqual([['<p>🎉</p>']]);
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
  });

  it('keeps what was written when it is refused, and says why', async () => {
    onSend.mockResolvedValueOnce('You are posting too fast. Wait a minute and try again.');
    const field = await renderEditor();

    await writeEmoji();
    await send();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You are posting too fast. Wait a minute and try again.'
    );
    expect(field).toHaveTextContent('🎉');
  });

  it('sends once however many times Send is pressed while it is on its way', async () => {
    const answers: Array<(refusal: string | null) => void> = [];
    onSend.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
    await renderEditor();

    await writeEmoji();
    await send();
    await send();
    answers.forEach((answer) => answer(null));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled());
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it('sends on Command+Enter or Control+Enter from the field', async () => {
    const field = await renderEditor();

    await writeEmoji();
    field.focus();
    await userEvent.keyboard('{Control>}{Enter}{/Control}');

    await waitFor(() => expect(onSend.mock.calls).toEqual([['<p>🎉</p>']]));
  });

  it('writes a mention of someone in the topic from the list', async () => {
    await renderEditor();

    await userEvent.click(screen.getByRole('button', { name: 'Mention someone' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: '@bo' }));
    await send();

    await waitFor(() => expect(onSend.mock.calls).toEqual([['<p>@bo </p>']]));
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

    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
    expect(onSend.mock.calls[0]?.[0]).toContain('href="https://example.com/zine"');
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
