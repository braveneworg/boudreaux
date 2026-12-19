/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { STALE_PAGE_MESSAGE } from '@/lib/utils/stale-server-action';

/**
 * What Next throws in the browser when the page was loaded before a deploy:
 * the running build never had the Server Action id the page asks for, and
 * the server answers 409. A spec rejects an action's mock with it.
 */
export const staleActionError = (): Error => {
  const error = new Error('Server Action "abc" was not found on the server.');
  error.name = 'UnrecognizedActionError';
  return error;
};

/**
 * What `toast.error` is called with to tell the reader the page is out of
 * date: the sentence, and a button that reloads. A spec whose mocked
 * `toast.error` was called with exactly this, once, showed the one toast a
 * stale page gets.
 */
export const reloadToastCall = (): unknown[] => [
  STALE_PAGE_MESSAGE,
  expect.objectContaining({ action: expect.objectContaining({ label: 'Reload' }) }),
];
