/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ComponentProps } from 'react';

import { render, screen } from '@testing-library/react';

import { createQueryWrapper } from '@/test-utils/create-query-wrapper';

import { ANN, boardMessageFixture, boardTopicFixture, boardViewerFixture } from './board-fixtures';
import { BoardTopicDescription } from './board-topic-description';

// What is said under a topic's header about it (ADR-0039): a message of its
// creator's, or the plain text of a topic started before that.

vi.mock('sonner', () => ({ toast: { error: vi.fn(), message: vi.fn() } }));
vi.mock('@/lib/actions/board-actions', () => ({}));
vi.mock('@/lib/actions/board-archive-actions', () => ({}));
vi.mock('@/lib/actions/board-moderation-actions', () => ({}));
vi.mock('@/lib/actions/board-attaching-actions', () => ({}));
vi.mock('@/lib/actions/board-attachment-actions', () => ({}));
vi.mock('@/lib/actions/submit-abuse-report-action', () => ({}));

const described = boardMessageFixture({
  isDescription: true,
  author: ANN,
  bodyHtml: '<p>Who still <strong>presses</strong> them?</p>',
});
const audio = {
  id: 'a1',
  kind: 'AUDIO' as const,
  url: '/demo.mp3',
  posterUrl: null,
  durationSeconds: 5,
};

const renderDescription = (
  topic: Parameters<typeof boardTopicFixture>[0],
  viewer: ComponentProps<typeof BoardTopicDescription>['viewer'] = null
): HTMLElement =>
  render(<BoardTopicDescription topic={boardTopicFixture(topic)} viewer={viewer} />, {
    wrapper: createQueryWrapper(),
  }).container;

describe('BoardTopicDescription', () => {
  it('shows what the creator wrote, as they set it', () => {
    renderDescription({ description: '', descriptionMessage: described });

    expect(screen.getByText('presses').tagName).toBe('STRONG');
  });

  it('plays the video or audio it was posted with', () => {
    renderDescription({
      description: '',
      descriptionMessage: { ...described, bodyHtml: '', attachment: audio },
    });

    expect(screen.getByLabelText('Audio from ann')).toBeInTheDocument();
  });

  it('has no votes and no way to reply: it is no message of the list', () => {
    renderDescription({ description: '', descriptionMessage: described }, boardViewerFixture());

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('tells its creator that it is awaiting approval', () => {
    renderDescription(
      {
        description: '',
        descriptionMessage: { ...described, status: 'HELD', attachment: audio },
      },
      boardViewerFixture({ id: ANN.id })
    );

    expect(screen.getByText('Awaiting approval')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
  });

  it('gives a moderator the decision on it', () => {
    renderDescription(
      {
        description: '',
        descriptionMessage: { ...described, status: 'HELD', attachment: audio },
      },
      boardViewerFixture({ isModerator: true })
    );

    expect(screen.getByRole('button', { name: 'Approve' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove' })).toBeInTheDocument();
  });

  it('shows the plain text of a topic started before descriptions were messages', () => {
    renderDescription({ description: 'Thin, bendy, loud.' });

    expect(screen.getByText('Thin, bendy, loud.')).toBeInTheDocument();
  });

  it('takes no room when nothing was said', () => {
    expect(renderDescription({ description: '' })).toBeEmptyDOMElement();
  });
});
