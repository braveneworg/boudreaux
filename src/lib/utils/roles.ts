/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { CONSTANTS } from '@/lib/constants';

/**
 * What a role admits, in one client-safe place: the action gate, the admin
 * layout and the navigation all ask here, so the server and the menu never
 * disagree about who an admin is.
 */

/** Whether a role is the admin role. */
export const isAdminRole = (role: string | null | undefined): boolean =>
  role === CONSTANTS.ROLES.ADMIN;
