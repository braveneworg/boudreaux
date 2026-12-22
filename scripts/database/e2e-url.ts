/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
const DOCKER_MONGO = 'mongodb://localhost:27018/';
const DEFAULT_URL = `${DOCKER_MONGO}boudreaux-e2e?replicaSet=rs0`;

/**
 * The end-to-end database's URL: `E2E_DATABASE_URL`, else the Docker one.
 * `DATABASE_URL` and the `.env*` files are never read, as they name live
 * databases.
 *
 * @throws When the URL is not the Docker Mongo's. There is no way around it.
 */
export const requireE2eDatabaseUrl = (url = process.env.E2E_DATABASE_URL): string => {
  const chosen = url || DEFAULT_URL;
  if (!chosen.startsWith(DOCKER_MONGO)) {
    throw new Error(
      `Refusing to run: E2E_DATABASE_URL must start with ${DOCKER_MONGO} ` +
        '(the Docker Mongo from `pnpm run e2e:docker:up`)'
    );
  }
  return chosen;
};
