/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import Link from 'next/link';

import type { BoardTakePartRefusal } from '@/lib/board/board-take-part';
import { cn } from '@/lib/utils';

interface BoardTakePartNoticeProps {
  /** Why the reader cannot take part, and where that is put right. */
  refusal: BoardTakePartRefusal;
  className?: string;
}

/** Tells a reader why they cannot post, with the link that puts it right when there is one. */
export const BoardTakePartNotice = ({ refusal, className }: BoardTakePartNoticeProps) => (
  <p className={cn('text-base text-zinc-950', className)}>
    {refusal.message}
    {refusal.href !== undefined && (
      <>
        {' '}
        <Link href={refusal.href} className="font-semibold underline underline-offset-4">
          {refusal.linkLabel}
        </Link>
      </>
    )}
  </p>
);
