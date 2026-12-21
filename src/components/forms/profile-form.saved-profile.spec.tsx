/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { ProfileFormData } from '@/lib/types/form-data';

import { ProfileForm } from './profile-form';

// The real form library, unlike `profile-form.spec.tsx`: these tests are about
// what the form loads and what it sends back.

const updateProfileAction = vi.hoisted(() => vi.fn());
const changeEmailAction = vi.hoisted(() => vi.fn());

// The session holds no phone and no address.
vi.mock('@/hooks/use-session', () => ({
  useSession: () => ({
    data: { user: { id: 'u1', email: 'sam@example.com', name: 'Sam Reed', username: 'sam' } },
    status: 'authenticated',
    update: vi.fn(),
  }),
}));
vi.mock('@/lib/actions/update-profile-action', () => ({ updateProfileAction }));
vi.mock('@/lib/actions/change-email-action', () => ({ changeEmailAction }));
vi.mock('@/lib/actions/change-username-action', () => ({ changeUsernameAction: vi.fn() }));
vi.mock('@/components/forms/connected-accounts-section', () => ({
  ConnectedAccountsSection: () => null,
}));

const SAVED: ProfileFormData = {
  firstName: 'Sam',
  lastName: 'Reed',
  phone: '555-123-4567',
  addressLine1: '1 Main St',
  addressLine2: 'Apt 2',
  city: 'Austin',
  state: 'TX',
  zipCode: '78701',
  country: 'US',
  allowSmsNotifications: true,
  allowEmailNotifications: true,
};

/** What the last call of an action was sent. */
const sentTo = (action: typeof updateProfileAction): Record<string, FormDataEntryValue> => {
  const [, formData] = action.mock.lastCall ?? [];
  return Object.fromEntries(formData instanceof FormData ? formData.entries() : []);
};

beforeEach(() => {
  updateProfileAction.mockResolvedValue({ success: true, fields: {} });
  changeEmailAction.mockResolvedValue({ success: true, fields: {} });
});

describe('ProfileForm with a saved profile', () => {
  it('sends back everything saved when one field changes', async () => {
    render(<ProfileForm socialProviders={[]} savedProfile={SAVED} />);
    const firstName = screen.getByLabelText(/first name/i);

    await userEvent.clear(firstName);
    await userEvent.type(firstName, 'Alex');
    await userEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    await waitFor(() => expect(updateProfileAction).toHaveBeenCalled());
    expect(sentTo(updateProfileAction)).toEqual({
      ...SAVED,
      firstName: 'Alex',
      allowSmsNotifications: 'true',
      allowEmailNotifications: 'true',
    });
  });

  it('keeps the email opt-in when the email changes', async () => {
    render(<ProfileForm socialProviders={[]} savedProfile={SAVED} />);

    await userEvent.click(screen.getByRole('button', { name: 'Edit Email' }));
    const email = screen.getByLabelText('Email');
    await userEvent.clear(email);
    await userEvent.type(email, 'new@example.com');
    await userEvent.type(screen.getByLabelText(/confirm email/i), 'new@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Save Email' }));

    await waitFor(() => expect(changeEmailAction).toHaveBeenCalled());
    expect(sentTo(changeEmailAction)).toMatchObject({ allowEmailNotifications: 'true' });
  });

  it('offers nothing to save before a change', () => {
    render(<ProfileForm socialProviders={[]} savedProfile={SAVED} />);

    expect(screen.getByRole('button', { name: 'Save Changes' })).toBeDisabled();
  });
});
