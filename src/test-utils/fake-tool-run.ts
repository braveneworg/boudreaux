/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { EventEmitter } from 'events';

/**
 * A spawned MongoDB Database Tools process for specs that mock `spawn`: it
 * writes its log to stderr in the given pieces, then exits with the code.
 */
export const fakeToolRun = (pieces: readonly string[], code: number | null = 0): EventEmitter => {
  const child = Object.assign(new EventEmitter(), { stderr: new EventEmitter() });
  queueMicrotask(() => {
    pieces.forEach((piece) => child.stderr.emit('data', Buffer.from(piece)));
    child.emit('close', code);
  });
  return child;
};

/** A tool that cannot be started, as when it is not installed. */
export const unstartableToolRun = (message: string): EventEmitter => {
  const child = Object.assign(new EventEmitter(), { stderr: new EventEmitter() });
  queueMicrotask(() => child.emit('error', new Error(message)));
  return child;
};
