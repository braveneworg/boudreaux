/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ComponentProps } from 'react';

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { postBoardMessageAction } from '@/lib/actions/board-actions';
import { createBoardComposerWrapper } from '@/test-utils/board-composer-scene';

import { useBoardComposerField } from './board-composer';
import { BoardEditor } from './board-editor';
import { TOPIC_ID, boardMessageFixture } from './board-fixtures';

vi.mock('sonner', () => ({ toast: { error: vi.fn(), message: vi.fn() } }));
vi.mock('@/lib/actions/board-actions', () => ({ postBoardMessageAction: vi.fn() }));
vi.mock('@/lib/actions/board-archive-actions', () => ({}));
vi.mock('@/lib/actions/board-moderation-actions', () => ({}));
vi.mock('@/lib/actions/board-attaching-actions', () => ({}));
vi.mock('@/lib/actions/board-attachment-actions', () => ({}));
vi.mock('@/lib/actions/submit-abuse-report-action', () => ({}));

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

/** Write a mention with the toolbar: the body is then `<p>@bo </p>`. */
const writeMention = async (): Promise<void> => {
  await userEvent.click(screen.getByRole('button', { name: 'Mention someone' }));
  await userEvent.click(await screen.findByRole('menuitem', { name: '@bo' }));
};

const send = (): Promise<void> => userEvent.click(screen.getByRole('button', { name: 'Send' }));

/** A message of the topic's own with a body, as the action is handed it. */
const messageOf = (bodyHtml: unknown) => ({ topicId: TOPIC_ID, parentId: null, bodyHtml });

beforeEach(() => {
  post.mockReset().mockResolvedValue({ success: true, data: boardMessageFixture() });
});

describe('BoardEditor', () => {
  it('shows what it is given under the field', async () => {
    await renderEditor({ below: <p>Attach a file</p> });

    expect(screen.getByText('Attach a file')).toBeInTheDocument();
  });

  it('offers bold, italic, emoji, a link, a picture and a mention', async () => {
    await renderEditor();

    expect(
      within(screen.getByRole('toolbar', { name: 'Formatting' }))
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label'))
    ).toEqual(['Bold', 'Italic', 'Emoji', 'Link', 'Picture', 'Mention someone']);
  });

  it('names the field and says it takes more than one line', async () => {
    const field = await renderEditor({ label: 'Reply to @ann', sendLabel: 'Reply' });

    expect(field).toHaveAttribute('aria-multiline', 'true');
    expect(screen.getByRole('button', { name: 'Reply' })).toBeInTheDocument();
  });

  it('shows what to write until something is written', async () => {
    await renderEditor();

    expect(screen.getByText('Write a message')).toBeInTheDocument();

    await writeMention();

    await waitFor(() => expect(screen.queryByText('Write a message')).not.toBeInTheDocument());
  });

  it('sends nothing while nothing is written', async () => {
    await renderEditor();

    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
  });

  it('sends what was written, then empties the field for the next message', async () => {
    const field = await renderEditor();

    await writeMention();
    await send();

    await waitFor(() => expect(field).toHaveTextContent(''));
    expect(post.mock.calls).toEqual([[messageOf('<p>@bo </p>')]]);
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
  });

  it('writes a mention of someone in the topic from the list', async () => {
    await renderEditor();

    await writeMention();
    await send();

    await waitFor(() => expect(post.mock.calls).toEqual([[messageOf('<p>@bo </p>')]]));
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

    await waitFor(() =>
      expect(post.mock.calls).toEqual([
        [messageOf(expect.stringContaining('href="https://example.com/zine"'))],
      ])
    );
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

  it('empties a field whose editor was made while its words were on their way', async () => {
    // What the composer holds for the place: its words go once they are posted.
    const held = { words: '<p>Rain damage.</p>' };
    const field = (sending: boolean): EditorProps['field'] => ({
      written: () => held.words,
      write: vi.fn(),
      picturesWait: false,
      sending,
      refusal: null,
      warnsOfLanguage: false,
      closeWarning: vi.fn(),
      send: vi.fn(async () => undefined),
    });
    const { rerender } = render(<Editor field={field(true)} />, {
      wrapper: createBoardComposerWrapper(),
    });

    held.words = '';
    rerender(<Editor field={field(false)} />);

    const box = await screen.findByRole('textbox', { name: 'Message' });
    await waitFor(() => expect(box).toHaveTextContent(''));
    expect(box).toHaveAttribute('contenteditable', 'true');
  });

  it('keeps the words the composer still holds when a send ends without a refusal', async () => {
    const field = (sending: boolean): EditorProps['field'] => ({
      written: () => '<p>Rain damage.</p>',
      write: vi.fn(),
      picturesWait: false,
      sending,
      refusal: null,
      warnsOfLanguage: false,
      closeWarning: vi.fn(),
      send: vi.fn(async () => undefined),
    });
    const { rerender } = render(<Editor field={field(true)} />, {
      wrapper: createBoardComposerWrapper(),
    });
    const box = await screen.findByRole('textbox', { name: 'Message' });
    await waitFor(() => expect(box).toHaveAttribute('contenteditable', 'false'));

    rerender(<Editor field={field(false)} />);

    await waitFor(() => expect(box).toHaveAttribute('contenteditable', 'true'));
    expect(box).toHaveTextContent('Rain damage.');
  });

  it('marks Bold as on once it is chosen', async () => {
    await renderEditor();

    await userEvent.click(screen.getByRole('button', { name: 'Bold' }));

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Bold' })).toHaveAttribute('aria-pressed', 'true')
    );
  });
});
