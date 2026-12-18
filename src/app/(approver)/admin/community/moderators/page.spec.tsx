/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { requireApprover } from '@/lib/community/community-session';
import { BoardMemberService } from '@/lib/services/board-member-service';
import type { BoardMemberRow } from '@/lib/types/domain/board';

import ModeratorsPage, { metadata } from './page';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/community/community-session', () => ({ requireApprover: vi.fn() }));
vi.mock('@/lib/services/board-member-service', () => ({ BoardMemberService: { list: vi.fn() } }));
vi.mock('@/app/components/ui/breadcrumb-menu', () => ({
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
vi.mock('@/app/components/board/board-moderator-controls', () => ({
  BoardModeratorControls: ({ members }: { members: BoardMemberRow[] }) => (
    <div
      data-testid="controls"
      data-members={members.map(({ username, role }) => `${username}:${role}`).join(',')}
    />
  ),
}));

const admin = { id: 'u1', role: 'admin' } as never;

const MEMBERS: BoardMemberRow[] = [
  { userId: 'u2', username: 'tapehiss', role: 'MODERATOR', removedAt: null },
  { userId: 'u3', username: 'rowdy', role: 'MEMBER', removedAt: '2026-12-10T18:30:00.000Z' },
];

beforeEach(() => {
  vi.mocked(requireApprover).mockReset();
  vi.mocked(requireApprover).mockResolvedValue(admin);
  vi.mocked(BoardMemberService.list).mockReset();
  vi.mocked(BoardMemberService.list).mockResolvedValue(MEMBERS);
});

describe('the board moderators page', () => {
  it('asks for admin access, which a manager does not hold', async () => {
    render(await ModeratorsPage());

    expect(vi.mocked(requireApprover).mock.calls).toEqual([['admin']]);
  });

  it('reads nobody for a visitor who is refused', async () => {
    vi.mocked(requireApprover).mockRejectedValueOnce(new Error('NEXT_REDIRECT'));

    await expect(ModeratorsPage()).rejects.toThrow('NEXT_REDIRECT');
    expect(BoardMemberService.list).not.toHaveBeenCalled();
  });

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
      await screen.findByText(/approves the messages held for a link or an image/)
    ).toBeInTheDocument();
  });

  it('leads back to the community queue and on to the board', async () => {
    render(await ModeratorsPage());

    expect(screen.getByRole('link', { name: 'Community' })).toHaveAttribute(
      'href',
      '/admin/community'
    );
    expect(screen.getByRole('link', { name: 'Open the message board' })).toHaveAttribute(
      'href',
      '/community'
    );
  });

  it('is titled for the browser tab', () => {
    expect(metadata.title).toBe('Board moderators');
  });
});
