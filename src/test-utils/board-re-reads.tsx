/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ReactElement, ReactNode } from 'react';

import { QueryClientProvider } from '@tanstack/react-query';

import { createQueryClient } from './create-query-wrapper';

export interface BoardReReadsPage {
  /** The wrapper to render the control in. */
  wrapper: (props: { children: ReactNode }) => ReactElement;
  /** The keys of the queries the control has asked to have read again, oldest first. */
  reReads: () => unknown[];
  /**
   * Keeps the next of them from answering until the call it returns is
   * made, for a spec of what a control says before or after it.
   */
  holdNextReRead: () => () => void;
}

/**
 * A page on the real query client, for the spec of a control that runs a
 * board action: what the control asked to have read again is watched, not
 * faked. That a run waits for those reads is `useBoardAction`'s to prove.
 */
export const boardReReadsPage = (): BoardReReadsPage => {
  const client = createQueryClient();
  const invalidated = vi.spyOn(client, 'invalidateQueries');
  const wrapper = ({ children }: { children: ReactNode }): ReactElement => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );

  return {
    wrapper,
    reReads: () => invalidated.mock.calls.map(([filters]) => filters?.queryKey),
    holdNextReRead: () => {
      const { promise, resolve } = Promise.withResolvers<void>();
      invalidated.mockImplementationOnce(() => promise);

      return resolve;
    },
  };
};
