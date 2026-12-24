/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ReactElement, ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

import { BoardLoadingRows } from './board-states';

/**
 * What this module reads of a read. A TanStack query result has all of it,
 * so a view hands its query over whole.
 */
export interface BoardReadResult<Data> {
  /**
   * What the last read that answered held, and `undefined` until one has.
   * `null` and an empty list are answers.
   */
  data: Data | undefined;
  /** Whether the last read failed. */
  isError: boolean;
  /** Whether a read is in flight. */
  isFetching: boolean;
  /** Asks again. */
  refetch: () => unknown;
}

/** The loading rows a view asks for. */
interface BoardReadLoadingRows {
  /** What they say to a screen reader: "Loading topics". */
  label: string;
  /** How many to draw. */
  rows: number;
}

/** A view's side of the interface: its read, its rows and its words. */
export interface BoardReadView<Data> {
  read: BoardReadResult<Data>;
  loading: BoardReadLoadingRows;
  /** Said in the view's place when nothing was ever read: "Topics did not load." */
  failed: string;
  /** The new ones the line says are not loading: "messages", for "New messages are not loading right now." */
  newOnes: string;
  /**
   * Whether anything asks for this read again with nobody pressing: a poll,
   * or the board's stream. The line promises another try only then. A read
   * asked for only on request gets a button in the line instead.
   * `board-read-asks-again.spec.ts` holds each view to what its hook does.
   */
  asksAgain: 'by itself' | 'on request';
  /** What the view shows for what was read, its empty state included. */
  rows: (data: Data) => ReactNode;
  /**
   * `false` while who is reading is still being read, for a read that is
   * not every reader's to make: the loading rows show until it is known.
   */
  viewerKnown?: boolean;
  /**
   * What the view says in the read's place when the read is not asked for:
   * it is not this reader's to make, or there is nothing to ask for.
   */
  notAsked?: ReactElement;
  /** For the loading rows and the failure, where the view's own padding will not do. */
  className?: string;
  /** For the line, where it does not sit at the foot of a pane. */
  lineClassName?: string;
}

/** What a read puts on screen, in the two places a view puts it. */
interface BoardReadOnScreen {
  /** What stands in the view's place: the loading rows, the failure, or the view's own rows. */
  inPlace: ReactNode;
  /**
   * The line that says new things are not loading, or `null`. It goes at the
   * foot of the pane, outside the part that scrolls, so it shows wherever
   * the reader is in the rows.
   */
  line: ReactNode;
}

interface TryAgainProps {
  read: Pick<BoardReadResult<unknown>, 'isFetching' | 'refetch'>;
}

/**
 * Asks for the read again. Busy, and deaf to a second press, for as long as
 * a read is in flight: the board's convention for a button whose work is on
 * its way, as the composer's Send is.
 */
const TryAgain = ({ read }: TryAgainProps) => (
  <Button
    type="button"
    variant="outline"
    size="sm"
    disabled={read.isFetching}
    aria-busy={read.isFetching}
    onClick={() => void read.refetch()}
  >
    Try again
  </Button>
);

/**
 * What one read of the board puts on screen. This is the one place that
 * decides it, for every view that hands it a read:
 *
 * 1. Nothing read yet: the loading rows.
 * 2. Failed with nothing ever read: the failure stands in the view's place,
 *    with a button that asks again.
 * 3. Read, and a later read failed: what was read stays, an empty state
 *    included, and a line says new things are not loading. It says it is
 *    trying again only where the read asks again by itself, and has a button
 *    where it does not.
 * 4. Not asked for: the loading rows while who is reading is not known,
 *    else what the view says in the read's place. Either way, no line.
 *
 * The line is there for as long as the last read failed, and no longer. A
 * further failure leaves it as it is, so a screen reader hears it once and
 * not on every poll; its button is outside the status for the same reason.
 *
 * A view supplies its read, its rows and its words, and places the two
 * results. Whether its read is pending, failed or stale is not its business.
 *
 * @param view - The view's read, rows and words.
 * @returns What stands in the view's place, and the line for the pane's foot.
 */
export const boardReadOnScreen = <Data,>({
  read,
  loading,
  failed,
  newOnes,
  asksAgain,
  rows,
  viewerKnown = true,
  notAsked,
  className,
  lineClassName,
}: BoardReadView<Data>): BoardReadOnScreen => {
  const loadingRows = (
    <BoardLoadingRows label={loading.label} rows={loading.rows} className={className} />
  );

  if (!viewerKnown || notAsked !== undefined) {
    return { inPlace: viewerKnown ? notAsked : loadingRows, line: null };
  }

  if (read.data === undefined) {
    return {
      inPlace: read.isError ? (
        <div className={cn('flex flex-wrap items-center gap-3 px-5 py-6', className)}>
          <p role="alert" className="text-base font-semibold text-zinc-950">
            {failed}
          </p>
          <TryAgain read={read} />
        </div>
      ) : (
        loadingRows
      ),
      line: null,
    };
  }

  return {
    inPlace: rows(read.data),
    line: read.isError ? (
      <div
        className={cn(
          'flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-black bg-amber-100 px-5 py-1.5',
          lineClassName
        )}
      >
        <p role="status" className="m-0 text-sm">
          New {newOnes} are not loading right now.{asksAgain === 'by itself' && ' Trying again.'}
        </p>
        {asksAgain === 'on request' && <TryAgain read={read} />}
      </div>
    ) : null,
  };
};
