/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

export const colors = {
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
  dim: '\x1b[2m',
  reset: '\x1b[0m',
};

/** Print one line of the run, tagged and coloured by how it went. */
export const log = (
  message: string,
  type: 'info' | 'success' | 'warning' | 'error' = 'info'
): void => {
  const tag = new Map([
    ['info', colors.blue],
    ['success', colors.green],
    ['warning', colors.yellow],
    ['error', colors.red],
  ]).get(type);
  const line = `${tag}[CLEANUP-ORPHANS]${colors.reset} ${message}`;
  if (type === 'error') console.error(line);
  else if (type === 'warning') console.warn(line);
  else console.info(line);
};
