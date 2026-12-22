/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { tracingChannel } from 'node:diagnostics_channel';

import { loggers } from './logger';

import type { TracingContext } from 'mongoose';

/**
 * Application-side timing of the database calls. A call slower than the
 * threshold logs a warning with its collection, operation and duration, never
 * what it was called with (no personal data, no query content). It adds no
 * load to the database, which matters on the Atlas M0 free tier: when Atlas
 * throttles, these warnings are the visible symptom.
 *
 * Mongoose reports each call on the channels below. better-auth's own calls
 * go through the driver, not Mongoose, and are not timed. The driver can
 * report every command, but it decodes each reply a second time to do so.
 */
const CHANNELS = [
  'mongoose:query',
  'mongoose:aggregate',
  'mongoose:model:save',
  'mongoose:model:insertMany',
  'mongoose:model:bulkWrite',
] as const;

const DEFAULT_SLOW_QUERY_MS = 200;

/** Threshold from SLOW_QUERY_MS (positive integer), else 200ms. */
export const resolveSlowQueryThresholdMs = (): number => {
  const parsed = Number.parseInt(process.env.SLOW_QUERY_MS ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_SLOW_QUERY_MS;
};

/**
 * Warn about every database call of this process that takes `thresholdMs` or
 * longer, failed ones included. The channels are the process's, so this is
 * called once for it. Answers the function that stops it.
 */
export const logSlowOperations = (
  thresholdMs: number = resolveSlowQueryThresholdMs()
): (() => void) => {
  const startedAt = new WeakMap<TracingContext, number>();
  // Safe, in both: Mongoose publishes every call on these channels as one
  // object, a `TracingContext`, first when it starts and last when it settles.
  const onStart = (call: unknown): void => {
    startedAt.set(call as TracingContext, performance.now());
  };
  const onSettled = (settled: unknown): void => {
    const call = settled as TracingContext;
    const start = startedAt.get(call);
    // It began before anyone listened.
    if (start === undefined) return;
    const durationMs = Math.round(performance.now() - start);
    if (durationMs < thresholdMs) return;
    const { collection, operation } = call;
    loggers.database.warn('Slow query', { collection, operation, durationMs, thresholdMs });
  };
  const channels = CHANNELS.map((name) => tracingChannel(name));
  for (const { start, asyncEnd } of channels) {
    start.subscribe(onStart);
    asyncEnd.subscribe(onSettled);
  }
  return () => {
    for (const { start, asyncEnd } of channels) {
      start.unsubscribe(onStart);
      asyncEnd.unsubscribe(onSettled);
    }
  };
};
