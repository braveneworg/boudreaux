/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { BoardMemberService } from '@/lib/services/board-member-service';
import type { BoardMemberRow } from '@/lib/types/domain/board';

import ModeratorsPage, { metadata } from './page';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/services/board-member-service', () => ({ BoardMemberService: { list: vi.fn() } }));
vi.mock('@/components/ui/breadcrumb-menu', () => ({
  BreadcrumbMenu: ({ items }: { items: Array<{ anchorText: string; url: string }> }) => (
    <nav aria-label="breadcrumb">
      {items.map(({ anchorText, url }) => (
        <a key={url} href={url}>
          {anchorText}
        </a>
      ))}
    </nav>
  ),
}));
vi.mock('@/components/board/board-moderator-controls', () => ({
  BoardModeratorControls: ({ members }: { members: BoardMemberRow[] }) => (
    <div
      data-testid="controls"
      data-members={members.map(({ username, role }) => `${username}:${role}`).join(',')}
    />
  ),
}));

const MEMBERS: BoardMemberRow[] = [
  { userId: 'u2', username: 'tapehiss', role: 'MODERATOR', removedAt: null },
  { userId: 'u3', username: 'rowdy', role: 'MEMBER', removedAt: '2026-12-10T18:30:00.000Z' },
];

beforeEach(() => {
  vi.mocked(BoardMemberService.list).mockReset();
  vi.mocked(BoardMemberService.list).mockResolvedValue(MEMBERS);
});

describe('the board moderators page', () => {
  it('hands the moderators and the removed members to the controls', async () => {
    render(await ModeratorsPage());

    expect(screen.getByTestId('controls')).toHaveAttribute(
      'data-members',
      'tapehiss:MODERATOR,rowdy:MEMBER'
    );
  });

  it('is headed Board moderators, and says what a moderator can do', async () => {
    render(await ModeratorsPage());

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Board moderators');
    await userEvent.click(screen.getByRole('button', { name: 'About Board moderators' }));
    expect(
      await screen.findByText(/approves the messages held for a link, and can/)
    ).toBeInTheDocument();
  });

  it('leads back to the admin area and on to the board', async () => {
    render(await ModeratorsPage());

    expect(screen.getByRole('link', { name: 'Admin' })).toHaveAttribute('href', '/admin');
    expect(screen.getByRole('link', { name: 'Open the message board' })).toHaveAttribute(
      'href',
      '/community'
    );
  });

  it('is titled for the browser tab', () => {
    expect(metadata.title).toBe('Board moderators');
  });
});
