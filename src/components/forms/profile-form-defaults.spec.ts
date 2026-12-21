/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { profileFormDefaults } from './profile-form-defaults';

const EMPTY = {
  name: null,
  firstName: null,
  lastName: null,
  phone: null,
  addressLine1: null,
  addressLine2: null,
  city: null,
  state: null,
  zipCode: null,
  country: null,
  allowSmsNotifications: null,
  allowEmailNotifications: null,
};

describe('profileFormDefaults', () => {
  it('opens a field never filled in as empty, and an opt-in never made as off', () => {
    expect(profileFormDefaults(EMPTY)).toEqual({
      firstName: '',
      lastName: '',
      phone: '',
      addressLine1: '',
      addressLine2: '',
      city: '',
      state: '',
      zipCode: '',
      country: '',
      allowSmsNotifications: false,
      allowEmailNotifications: false,
    });
  });

  it('splits the full name of a user who has no first and last name', () => {
    expect(profileFormDefaults({ ...EMPTY, name: 'Jane Smith' })).toMatchObject({
      firstName: 'Jane',
      lastName: 'Smith',
    });
  });

  it('prefers the stored first and last name to the full name', () => {
    const saved = { ...EMPTY, name: 'Jane Smith', firstName: 'Janet', lastName: 'Smythe' };

    expect(profileFormDefaults(saved)).toMatchObject({ firstName: 'Janet', lastName: 'Smythe' });
  });

  it.each([
    ['first', { firstName: '', lastName: 'Reed', name: 'Reed' }],
    ['last', { firstName: 'Mary Ann', lastName: '', name: 'Mary Ann' }],
  ])('leaves a %s name that was cleared empty', (_which, { firstName, lastName, name }) => {
    const stored = { ...EMPTY, firstName, lastName, name };

    expect(profileFormDefaults(stored)).toMatchObject({ firstName, lastName });
  });

  it('answers none of the tokens a whole user carries', () => {
    const user = { ...EMPTY, id: 'u1', accounts: [{ accessToken: 'a' }], sessions: [{}] };

    expect(profileFormDefaults(user)).toEqual(profileFormDefaults(EMPTY));
  });
});
