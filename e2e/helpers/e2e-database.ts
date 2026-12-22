/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { requireE2eDatabaseUrl } from '../../scripts/database/e2e-url';
import { openDatabase } from '../../scripts/database/open-database';

/**
 * The end-to-end database, for a spec to store and check rows of its own. It
 * is the Docker container's, and nothing else: importing this throws when
 * `E2E_DATABASE_URL` names another host. It connects on first use, and the
 * base fixture closes it when the worker is done, so a spec never does.
 */
export const database = openDatabase(requireE2eDatabaseUrl());
