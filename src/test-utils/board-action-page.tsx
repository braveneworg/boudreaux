/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ReactNode } from 'react';

import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';

import { queryKeys } from '@/lib/query-keys';

import { createQueryClient } from './create-query-wrapper';

/**
 * What the specs of `useBoardAction` share: a page on the real query
 * client, with three reads on it that an action may leave out of date, and
 * a control that runs one action.
 */

/** How often each read on the page has been made again since it opened. */
export interface BoardPageReReads {
  /** A topic list: one of the board's reads. */
  topics: number;
  /** The draft attachment: the board's too, and read again alone by some. */
  draft: number;
  /** The admin's reported members: not the board's. */
  reported: number;
}

export interface BoardActionPage<Control> {
  /** The control, as `renderHook` holds it. */
  control: { current: Control };
  /** What has been read again since the page opened. */
  reReads: () => BoardPageReReads;
  /** Keeps every re-read from answering until the call it returns is made. */
  holdReReads: () => () => void;
}

/**
 * Open the page and mount a control on it.
 *
 * @param useControl - The control's hook: `useBoardAction` for one entry.
 */
export const openBoardActionPage = async <Control,>(
  useControl: () => Control
): Promise<BoardActionPage<Control>> => {
  const made = new Map<keyof BoardPageReReads, number>();
  const madeOf = (which: keyof BoardPageReReads): number => made.get(which) ?? 0;
  const page = { reReads: Promise.resolve() };
  /** A read that answers at once the first time, and when the page lets it from then on. */
  const read = (which: keyof BoardPageReReads) => async (): Promise<number> => {
    made.set(which, madeOf(which) + 1);
    if (madeOf(which) > 1) {
      await page.reReads;
    }

    return madeOf(which);
  };
  const client = createQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result: control } = renderHook(
    () => {
      useQuery({ queryKey: queryKeys.board.topics('recent'), queryFn: read('topics') });
      useQuery({ queryKey: queryKeys.board.draftAttachment(), queryFn: read('draft') });
      useQuery({ queryKey: queryKeys.abuseReports.reportedUsers(), queryFn: read('reported') });

      return useControl();
    },
    { wrapper }
  );
  await waitFor(() =>
    expect([madeOf('topics'), madeOf('draft'), madeOf('reported')]).toEqual([1, 1, 1])
  );

  return {
    control,
    reReads: () => ({
      topics: madeOf('topics') - 1,
      draft: madeOf('draft') - 1,
      reported: madeOf('reported') - 1,
    }),
    holdReReads: () => {
      const { promise, resolve } = Promise.withResolvers<void>();
      page.reReads = promise;

      return resolve;
    },
  };
};

/**
 * Start a run and leave it on its way.
 *
 * @returns The run's promise, and whether it has resolved.
 */
export const startBoardRun = (
  run: () => Promise<unknown>
): { ended: boolean; promise: Promise<void> } => {
  const started = { ended: false, promise: Promise.resolve() };
  act(() => {
    started.promise = run().then(() => {
      started.ended = true;
    });
  });

  return started;
};
