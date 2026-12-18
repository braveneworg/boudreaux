/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// `crypto` is Node's one webcrypto object. The vmThreads pool gives each spec
// file its own globals, but hands every file of a worker this same object.
// Its methods live on its prototype, so an assignment (`crypto.randomUUID =
// …`) or a spy nobody restored leaves an own property on it, and the next
// spec file in the worker inherits that. Captured when the setup file loads,
// before a spec can `vi.stubGlobal('crypto', …)` its own in front of it.
const sharedCrypto = globalThis.crypto;
const pristineKeys = new Set(Reflect.ownKeys(sharedCrypto));

/** Removes whatever a test left on the `crypto` object spec files share. */
export const resetSharedCrypto = (): void => {
  for (const key of Reflect.ownKeys(sharedCrypto)) {
    if (!pristineKeys.has(key)) {
      Reflect.deleteProperty(sharedCrypto, key);
    }
  }
};
