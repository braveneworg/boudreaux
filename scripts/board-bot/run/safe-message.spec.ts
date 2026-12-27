/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { safeMessage } from './safe-message';

describe('safeMessage', () => {
  it('says what went wrong', () => {
    expect(safeMessage(new Error('The post was not stored'))).toBe('The post was not stored');
  });

  it.each([
    [
      'a database address',
      'cannot reach mongodb+srv://name:placeholder@host.example.net/x now',
      'placeholder',
    ],
    [
      'a sign-in token',
      'navigating to http://localhost:3199/verify?token=abc123&callbackURL=x',
      'abc123',
    ],
    [
      'a signed upload',
      'PUT https://b.s3.amazonaws.com/uploads/k?X-Amz-Signature=beef&x=1',
      'beef',
    ],
  ])('leaves out %s', (_what, message, secret) => {
    expect(safeMessage(new Error(message))).not.toContain(secret);
    expect(safeMessage(new Error(message))).toContain('***');
  });

  it('keeps to the first line: the rest is the browser’s log of its calls', () => {
    expect(safeMessage(new Error('Timed out\nCall log:\n - waiting'))).toBe('Timed out');
  });

  it('knows nothing of what is no error', () => {
    expect(safeMessage('text')).toBe('unknown');
  });
});
