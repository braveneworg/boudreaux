/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ComponentProps, ReactNode } from 'react';

import { render, screen, waitFor } from '@testing-library/react';

import { archiveBoardContentAction } from '@/lib/actions/board-archive-actions';
import { createQueryWrapper } from '@/test-utils/create-query-wrapper';
import { pressAndConfirm } from '@/test-utils/press-and-confirm';

import {
  ANN,
  BO,
  boardMessageFixture,
  boardTopicFixture,
  boardViewerFixture,
  TOPIC_ID,
} from './board-fixtures';
import { BoardMessage } from './board-message';
import { BoardTopicBrowser } from './board-topic-browser';
import { BoardTopicPane } from './board-topic-pane';

/**
 * Where a moderator finds the delete button: on a public message, in a
 * topic's header, and over a list narrowed to a tag or a category. What the
 * button asks and does is `board-delete-button.spec.tsx`'s.
 */

const searchParams = vi.hoisted(() => ({ current: new URLSearchParams() }));

vi.mock('next/navigation', () => ({
  useSearchParams: () => searchParams.current,
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('@/lib/actions/board-archive-actions', () => ({ archiveBoardContentAction: vi.fn() }));
vi.mock('@/lib/actions/board-moderation-actions', () => ({}));
vi.mock('./board-message-list', () => ({
  BoardMessageList: ({ header }: { header: ReactNode }) => header,
}));
vi.mock('./board-topic-list', () => ({ BoardTopicList: () => null }));

const moderator = boardViewerFixture({ isModerator: true });
const member = boardViewerFixture();
const pushState = vi.spyOn(globalThis.history, 'pushState');
const DELETE = /^Delete /;

const showMessage = (overrides = {}, viewer = moderator) =>
  render(
    <BoardMessage message={boardMessageFixture(overrides)} viewer={viewer} variant="message" />,
    { wrapper: createQueryWrapper() }
  );

const showTopic = (viewer = moderator) =>
  render(
    <BoardTopicPane
      topicQuery={{
        data: boardTopicFixture(),
        isError: false,
        isFetching: false,
        refetch: vi.fn(),
      }}
      viewer={viewer}
      mentionNames={[]}
    />,
    { wrapper: createQueryWrapper() }
  );

const showList = (pick: ComponentProps<typeof BoardTopicBrowser>['pick'], viewer = moderator) =>
  render(
    <BoardTopicBrowser
      pick={pick}
      sort="recent"
      onSortChange={vi.fn()}
      openTopicId={null}
      orderRef={{ current: null }}
      viewer={viewer}
    />,
    { wrapper: createQueryWrapper() }
  );

beforeEach(() => {
  searchParams.current = new URLSearchParams();
  pushState.mockReset();
  vi.mocked(archiveBoardContentAction).mockReset();
});

describe('a message', () => {
  it.each([
    ['someone else’s', ANN, 'Delete the message by ann'],
    ['the moderator’s own', BO, 'Delete the message by bo'],
  ])('can be deleted by a moderator: %s', (_whose, author, name) => {
    showMessage({ author });

    expect(screen.getByRole('button', { name })).toBeInTheDocument();
  });

  it('is a reply when it is under another', () => {
    showMessage({ parentId: 'e'.repeat(24) });

    expect(screen.getByRole('button', { name: 'Delete the reply by ann' })).toBeInTheDocument();
  });

  it.each([
    ['one that awaits approval, which is approved or removed', { status: 'HELD' }, moderator],
    ['a topic’s description, which goes with its topic', { isDescription: true }, moderator],
    ['anything, for a member', {}, member],
  ])('has no such button on %s', (_what, overrides, viewer) => {
    showMessage(overrides, viewer);

    expect(screen.queryByRole('button', { name: DELETE })).not.toBeInTheDocument();
  });
});

describe('a topic', () => {
  it('can be deleted from its header, which leads back to the list', async () => {
    searchParams.current = new URLSearchParams(`topic=${TOPIC_ID}&tag=flexi`);
    vi.mocked(archiveBoardContentAction).mockResolvedValueOnce({
      success: true,
      data: { kind: 'topic', id: TOPIC_ID },
    });
    showTopic();

    await pressAndConfirm('Delete this topic', 'Delete');

    await waitFor(() => expect(pushState.mock.calls).toEqual([[null, '', '/community?tag=flexi']]));
  });

  it('has no such button for a member', () => {
    showTopic(member);

    expect(screen.queryByRole('button', { name: DELETE })).not.toBeInTheDocument();
  });
});

describe('a tag or a category', () => {
  it('can be deleted over the list it narrows, which then shows every topic', async () => {
    searchParams.current = new URLSearchParams(`topic=${TOPIC_ID}&tag=flexi`);
    vi.mocked(archiveBoardContentAction).mockResolvedValueOnce({
      success: true,
      data: { kind: 'tag', value: 'flexi' },
    });
    showList({ kind: 'tag', value: 'flexi' });

    await pressAndConfirm('Delete the tag #flexi', 'Delete');

    await waitFor(() =>
      expect(pushState.mock.calls).toEqual([[null, '', `/community?topic=${TOPIC_ID}`]])
    );
  });

  it.each([
    ['for a member', { kind: 'tag', value: 'flexi' } as const, member],
    ['over every topic', null, moderator],
    ['for General', { kind: 'category', value: 'GENERAL' } as const, moderator],
  ])('has no such button %s', (_when, pick, viewer) => {
    showList(pick, viewer);

    expect(screen.queryByRole('button', { name: DELETE })).not.toBeInTheDocument();
  });
});
