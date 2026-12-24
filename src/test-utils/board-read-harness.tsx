/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ReactElement } from 'react';

import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';

import { boardReadOnScreen } from '@/components/board/board-read';
import type { BoardReadView } from '@/components/board/board-read';

import { createQueryClient } from './create-query-wrapper';

import type { QueryClient } from '@tanstack/react-query';
import type { RenderResult } from '@testing-library/react';

/**
 * What the specs of `boardReadOnScreen` share: a real query whose read each
 * case answers, and a view as small as one can be over it.
 */

export type Things = string[] | null;

export const LOADING_THINGS = 'Loading things';
export const THINGS_FAILED = 'Things did not load.';
export const THINGS_NOT_LOADING = 'New things are not loading right now.';
export const OFFLINE = new Error('offline');

/** The read, standing in for the route: each case queues what it answers. */
export const readThings = vi.fn<() => Promise<Things>>();

/** What a case can say of the pane: the rest of the view's side is the same in every case. */
export type BoardReadPaneProps = Partial<
  Pick<
    BoardReadView<Things>,
    'asksAgain' | 'viewerKnown' | 'notAsked' | 'className' | 'lineClassName'
  >
>;

/** Its rows in the part that scrolls, the line under it. */
const Pane = ({
  asksAgain = 'by itself',
  viewerKnown,
  notAsked,
  className,
  lineClassName,
}: BoardReadPaneProps) => {
  const query = useQuery({
    queryKey: ['things'],
    queryFn: () => readThings(),
    enabled: viewerKnown !== false && notAsked === undefined,
  });
  const { inPlace, line } = boardReadOnScreen({
    read: query,
    loading: { label: LOADING_THINGS, rows: 2 },
    failed: THINGS_FAILED,
    newOnes: 'things',
    asksAgain,
    viewerKnown,
    notAsked,
    className,
    lineClassName,
    rows: (things) => {
      if (things === null) return <p>The thing is gone</p>;

      return things.length === 0 ? (
        <p>No things yet</p>
      ) : (
        <ul>
          {things.map((thing) => (
            <li key={thing}>{thing}</li>
          ))}
        </ul>
      );
    },
  });

  return (
    <>
      <div data-testid="scrolls">{inPlace}</div>
      {line}
    </>
  );
};

let client: QueryClient;

/** A read that has answered nothing, and a query with nothing read. Call before each case. */
export const startBoardRead = (): void => {
  readThings.mockReset();
  client = createQueryClient();
};

const paneOverTheQuery = (props: BoardReadPaneProps): ReactElement => (
  <QueryClientProvider client={client}>
    <Pane {...props} />
  </QueryClientProvider>
);

interface RenderedBoardReadPane extends RenderResult {
  /** The same pane, over the same query, with other props. */
  rerenderPane: (props: BoardReadPaneProps) => void;
}

export const renderBoardReadPane = (props: BoardReadPaneProps = {}): RenderedBoardReadPane => {
  const rendered = render(paneOverTheQuery(props));

  return { ...rendered, rerenderPane: (next) => rendered.rerender(paneOverTheQuery(next)) };
};

/** Read again, as a poll or the board's stream would have it done. Resolves once the read settled. */
export const readThingsAgain = (): Promise<void> => act(() => client.refetchQueries());

/** Start a read with nobody pressing, and leave it in flight. */
export const startReadingThingsAgain = (): void => {
  act(() => void client.refetchQueries());
};

/** A pane that read `things`, and whose next read then failed: it waits for the line that says so. */
export const renderReadThenFailed = async (
  things: Things,
  props: BoardReadPaneProps = {}
): Promise<void> => {
  readThings.mockResolvedValueOnce(things).mockRejectedValueOnce(OFFLINE);
  renderBoardReadPane(props);
  // `null` is an answer too: only a read that has not answered holds `undefined`.
  await waitFor(() => expect(client.getQueryData(['things'])).not.toBeUndefined());
  await readThingsAgain();
  expect(readThings).toHaveBeenCalledTimes(2);
  await screen.findByRole('status');
};

export const tryAgainButton = (): HTMLElement => screen.getByRole('button', { name: 'Try again' });
