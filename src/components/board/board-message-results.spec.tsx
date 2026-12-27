/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen } from '@testing-library/react';

import { createQueryWrapper } from '@/test-utils/create-query-wrapper';

import { boardMessageFixture } from './board-fixtures';
import { BoardMessageResults } from './board-message-results';

vi.mock('@/lib/actions/board-archive-actions', () => ({}));
vi.mock('@/lib/actions/board-moderation-actions', () => ({}));

describe('BoardMessageResults', () => {
  it.each([
    ['a message', false, 'In Zine swap'],
    ['a topic’s description', true, 'The description of Zine swap'],
  ])('says where %s is', (_what, isDescription, words) => {
    const message = { ...boardMessageFixture({ isDescription }), topicTitle: 'Zine swap' };

    render(<BoardMessageResults messages={[message]} viewer={null} label="Results" />, {
      wrapper: createQueryWrapper(),
    });

    expect(screen.getByRole('link', { name: 'Zine swap' }).parentElement).toHaveTextContent(words);
  });
});
