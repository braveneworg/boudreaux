/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { formatBoardAge, formatBoardMoment } from '@/lib/board/board-time';

import { useBoardNow } from './use-board-now';

interface BoardTimeProps {
  /** The moment, as an ISO string. */
  iso: string;
  /** `moment`: "Today at 10:02 AM". `age`: "12 min ago". */
  as?: 'moment' | 'age';
  className?: string;
}

/**
 * When something on the board happened, in the reader's time zone. Empty in
 * the server's markup and filled in once the page is in a browser, where the
 * reader's time zone is known.
 */
export const BoardTime = ({ iso, as = 'moment', className }: BoardTimeProps) => {
  const now = useBoardNow();
  const format = as === 'age' ? formatBoardAge : formatBoardMoment;

  return (
    <time dateTime={iso} className={className}>
      {now === null ? '' : format(iso, new Date(now))}
    </time>
  );
};
