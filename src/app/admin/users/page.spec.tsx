/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import UsersPage, { metadata } from './page';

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
vi.mock('./admin-users-list', () => ({ AdminUsersList: () => <div data-testid="users-list" /> }));

describe('the admin users page', () => {
  it('shows the list of users', () => {
    render(<UsersPage />);

    expect(screen.getByTestId('users-list')).toBeInTheDocument();
  });

  it('is headed Users, and says what making a user an admin does', async () => {
    render(<UsersPage />);

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Users');
    await userEvent.click(screen.getByRole('button', { name: 'About Users' }));
    expect(
      await screen.findByText(/An admin can change everything in the admin area/)
    ).toBeInTheDocument();
  });

  it('leads back to the admin area and on to the board’s own roles', () => {
    render(<UsersPage />);

    expect(screen.getByRole('link', { name: 'Admin' })).toHaveAttribute('href', '/admin');
    expect(screen.getByRole('link', { name: 'Board moderators' })).toHaveAttribute(
      'href',
      '/admin/community/moderators'
    );
  });

  it('is titled for the browser tab', () => {
    expect(metadata.title).toBe('Users');
  });
});
