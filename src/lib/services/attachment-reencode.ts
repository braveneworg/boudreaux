/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { isLocalUpload } from '@/lib/actions/upload-local-adapter';
import { getSubmissionReencoderLambdaName } from '@/lib/config/runtime-config';
import type { JobDispatch } from '@/lib/services/job-runner/types';
import { attachmentStore } from '@/lib/services/submission-attachment-store';

import type { SubmissionReencodeData, SubmissionReencodeInput } from '@fakefour/job-contract';

/**
 * What every re-encode job shares, whatever its attachment belongs to
 * (ADR-0026): whether attachments can be taken, the request the Lambda is
 * sent, and the result the local adapter stands in for it with.
 */

/** The invoke payload without the runner's dispatch fields. */
export type ReencodeRequest = Omit<SubmissionReencodeInput, keyof JobDispatch>;

/**
 * Whether attachments can be taken at all: the private bucket and the
 * re-encode Lambda are both configured. Under E2E both are stood in for.
 */
export const attachmentsAvailable = (): boolean =>
  attachmentStore.isConfigured() &&
  (isLocalUpload() || getSubmissionReencoderLambdaName() !== undefined);

/**
 * Fake-path dwell between the checkpoint and the callback, long enough for
 * a poll to show the attachment as processing before it is ready.
 */
export const FAKE_REENCODE_DELAY_MS = 1500;

/** What a real run would have measured, for the local adapter's fake result. */
export const fakeReencodeData = ({ kind, copyPrefix }: ReencodeRequest): SubmissionReencodeData => {
  switch (kind) {
    case 'IMAGE':
      return {
        kind,
        copyKey: `${copyPrefix}copy.jpg`,
        cardKey: `${copyPrefix}card.webp`,
        posterKey: null,
        copyBytes: 1024,
        width: 1200,
        height: 800,
        durationSeconds: null,
      };
    case 'AUDIO':
      return {
        kind,
        copyKey: `${copyPrefix}copy.mp3`,
        cardKey: null,
        posterKey: null,
        copyBytes: 1024,
        width: null,
        height: null,
        durationSeconds: 5,
      };
    default:
      return {
        kind,
        copyKey: `${copyPrefix}copy.mp4`,
        cardKey: `${copyPrefix}card.webp`,
        posterKey: `${copyPrefix}poster.jpg`,
        copyBytes: 1024,
        width: 1280,
        height: 720,
        durationSeconds: 5,
      };
  }
};
