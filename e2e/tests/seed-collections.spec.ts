/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { expect, test } from '../fixtures/base.fixture';
import { listCollectionNames, modelCollectionNames } from '../helpers/e2e-collections';

// A collection first created mid-suite aborts any transaction racing the
// write that creates it; see ensureModelCollections.
test('the seed creates every model collection', async () => {
  const existing = new Set(await listCollectionNames());
  expect(modelCollectionNames().filter((name) => !existing.has(name))).toEqual([]);
});
