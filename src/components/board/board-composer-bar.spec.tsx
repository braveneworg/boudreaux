/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ReactNode } from 'react';

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { BoardViewerState } from '@/lib/types/domain/board';

import { BoardComposerBar } from './board-composer-bar';
import {
  TOPIC_ID,
  boardMessageFixture,
  boardViewerFixture,
  boardViewerStateFixture,
} from './board-fixtures';

const post = vi.hoisted(() => vi.fn());

vi.mock('./use-board-actions', () => ({ useBoardActions: () => ({ post }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), message: vi.fn() } }));
// The composer that attaches has a spec of its own; here it says what it was given.
vi.mock('./board-attaching-composer', () => ({
  BoardAttachingComposer: ({ topic, isHeld }: { topic: { title: string }; isHeld: boolean }) => (
    <p>{`Attaching composer for ${topic.title}, ${isHeld ? 'held' : 'not held'}`}</p>
  ),
}));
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

const topic = { id: TOPIC_ID, title: 'Flexi discs' };
const onPosted = vi.fn();

const renderBar = (
  viewerState: BoardViewerState | undefined = boardViewerStateFixture(),
  openTopic: typeof topic | null = topic
) =>
  render(
    <BoardComposerBar
      viewerState={viewerState}
      topic={openTopic}
      mentionNames={['ann']}
      onPosted={onPosted}
    />
  );

beforeEach(() => {
  post.mockReset();
});

describe('BoardComposerBar', () => {
  it('offers a member the field for a message in the open topic', async () => {
    renderBar();

    expect(await screen.findByRole('textbox', { name: 'Message Flexi discs' })).toBeInTheDocument();
  });

  it('posts what was written to the open topic, and reports it', async () => {
    const posted = boardMessageFixture();
    post.mockResolvedValueOnce({ success: true, data: posted });
    renderBar();

    await screen.findByRole('textbox', { name: 'Message Flexi discs' });
    await userEvent.click(screen.getByRole('button', { name: 'Emoji' }));
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));

    await waitFor(() => expect(onPosted.mock.calls).toEqual([[posted]]));
    expect(post.mock.calls).toEqual([
      [{ topicId: TOPIC_ID, parentId: null, bodyHtml: '<p>🎉</p>' }],
    ]);
  });

  it.each([
    ['a member whose attachments are held', 'held' as const, 'held'],
    ['a member who attaches freely', 'freely' as const, 'not held'],
  ])('gives %s the composer that attaches', (_who, attaches, held) => {
    renderBar(boardViewerStateFixture({ viewer: boardViewerFixture({ attaches }) }));

    expect(screen.getByText(`Attaching composer for Flexi discs, ${held}`)).toBeInTheDocument();
  });

  it('gives a member who cannot attach no way to', async () => {
    renderBar();

    await screen.findByRole('textbox', { name: 'Message Flexi discs' });
    expect(screen.queryByText(/Attaching composer/)).not.toBeInTheDocument();
  });

  it('tells a member to open a topic when none is open', () => {
    renderBar(boardViewerStateFixture(), null);

    expect(screen.getByText('Open a topic to write in it.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('asks a guest to sign in', () => {
    renderBar(boardViewerStateFixture({ viewer: null }));

    expect(screen.getByText('Sign in to take part on the board.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('sends a member with no username to their profile', () => {
    renderBar(boardViewerStateFixture({ viewer: boardViewerFixture({ username: null }) }));

    expect(screen.getByRole('link', { name: 'Open your profile' })).toHaveAttribute(
      'href',
      '/profile'
    );
  });

  it('tells a removed member they can read and not write', () => {
    renderBar(boardViewerStateFixture({ viewer: boardViewerFixture({ isRemoved: true }) }));

    expect(
      screen.getByText('You were removed from the message board. You can still read it.')
    ).toBeInTheDocument();
  });

  it('offers nothing to press until it knows who is looking', () => {
    // Rendered directly: passing undefined to the helper would take its default.
    render(
      <BoardComposerBar
        viewerState={undefined}
        topic={topic}
        mentionNames={[]}
        onPosted={onPosted}
      />
    );

    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});
