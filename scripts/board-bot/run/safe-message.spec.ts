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

  it('says what a page was waited on for, and whose id it was does not matter', () => {
    const error = new Error(
      'locator.click: Timeout 20000ms exceeded.\nCall log:\n' +
        '  - waiting for locator(\'[data-board-message="6b31ab15616e653aa4646642"]\')\n' +
        '    - locator resolved to <button>…</button>'
    );

    expect(safeMessage(error)).toBe(
      'locator.click: Timeout 20000ms exceeded, waiting for locator(\'[data-board-message="…"]\')'
    );
  });

  it('reads the browser’s log through the colours it is printed in', () => {
    const error = new Error(
      'locator.waitFor: Timeout 20000ms exceeded.\nCall log:\n' +
        "\u001B[2m  - waiting for getByRole('button') to be visible\u001B[22m\n"
    );

    expect(safeMessage(error)).toBe(
      "locator.waitFor: Timeout 20000ms exceeded, waiting for getByRole('button') to be visible"
    );
  });
});
