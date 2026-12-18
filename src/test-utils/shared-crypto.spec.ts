/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// `crypto` is one object under every spec file a worker runs, so what a test
// leaves on it reaches the files that run after. setupTests.ts removes it
// after each test; without that, whichever test of a pair runs second fails.
// See docs/lessons/testing/a-method-assigned-on-crypto-outlives-its-spec-file.md.

const LEFT_BEHIND = '11111111-1111-1111-1111-111111111111';

const leaveAnAssignment = (): void => {
  globalThis.crypto.randomUUID = () => LEFT_BEHIND;
};

const leaveASpy = (): void => {
  vi.spyOn(globalThis.crypto, 'randomUUID').mockReturnValue(LEFT_BEHIND);
};

describe.each([
  ['an assignment', leaveAnAssignment],
  ['a spy nobody restored', leaveASpy],
])('what %s leaves on the shared crypto object', (_form, leave) => {
  it.each(['one test', 'the other'])('is gone before %s starts', () => {
    expect(Object.hasOwn(globalThis.crypto, 'randomUUID')).toBe(false);

    leave();

    expect(globalThis.crypto.randomUUID()).toBe(LEFT_BEHIND);
  });
});
