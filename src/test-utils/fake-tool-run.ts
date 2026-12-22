/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { EventEmitter } from 'events';

const toolProcess = (): EventEmitter & { stderr: EventEmitter } =>
  Object.assign(new EventEmitter(), { stderr: new EventEmitter() });

/**
 * A spawned MongoDB Database Tools process for specs that mock `spawn`: it
 * writes its log to stderr in the given pieces, then closes with the exit
 * code, or with no code and the signal that stopped it.
 */
export const fakeToolRun = (
  pieces: readonly string[],
  code: number | null = 0,
  signal: string | null = null
): EventEmitter => {
  const child = toolProcess();
  queueMicrotask(() => {
    pieces.forEach((piece) => child.stderr.emit('data', Buffer.from(piece)));
    child.emit('close', code, signal);
  });
  return child;
};

/** A tool that cannot be started, as when it is not installed. */
export const unstartableToolRun = (message: string): EventEmitter => {
  const child = toolProcess();
  queueMicrotask(() => child.emit('error', new Error(message)));
  return child;
};
