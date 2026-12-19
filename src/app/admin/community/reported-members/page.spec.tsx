/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import ReportedMembersPage, { metadata } from './page';

vi.mock('server-only', () => ({}));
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
vi.mock('@/components/board/board-reported-members', () => ({
  BoardReportedMembers: () => <div data-testid="reported-members" />,
}));

describe('the reported members page', () => {
  it('shows the reported members', async () => {
    render(await ReportedMembersPage());

    expect(screen.getByTestId('reported-members')).toBeInTheDocument();
  });

  it('is headed Reported members, and says what removing one does', async () => {
    render(await ReportedMembersPage());

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Reported members');
    await userEvent.click(screen.getByRole('button', { name: 'About Reported members' }));
    expect(await screen.findByText(/hides everything they posted/)).toBeInTheDocument();
  });

  it('leads back to the admin area', async () => {
    render(await ReportedMembersPage());

    expect(screen.getByRole('link', { name: 'Admin' })).toHaveAttribute('href', '/admin');
  });

  it('leads on to the moderators and to the board', async () => {
    render(await ReportedMembersPage());

    expect(
      ['Board moderators', 'Open the message board'].map((name) =>
        screen.getByRole('link', { name }).getAttribute('href')
      )
    ).toEqual(['/admin/community/moderators', '/community']);
  });

  it('is titled for the browser tab', () => {
    expect(metadata.title).toBe('Reported members');
  });
});
