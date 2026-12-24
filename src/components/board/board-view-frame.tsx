/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useId } from 'react';
import type { ReactNode } from 'react';

import { ArrowLeft } from 'lucide-react';

import { BoardLink } from './use-board-location';

interface BoardViewFrameProps {
  /** What the view is: "Announcements". */
  title: string;
  /** The topic that was open before the view, which the back link returns to. */
  topicId: string | null;
  /** A line under the title that says what the view holds. */
  note?: string;
  /**
   * What sits at the pane's foot, under the part that scrolls: the line a
   * read that failed leaves. It shows wherever the reader is in the content.
   */
  foot?: ReactNode;
  children: ReactNode;
}

/** Shared by the board's back links: a quiet line of text with an arrow. */
export const BOARD_BACK_LINK_CLASS =
  'inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-950 underline underline-offset-4 hover:text-zinc-600';

/**
 * The frame of a view that takes the place of a topic: a link back to where
 * the reader was, the view's heading, its content in a pane that scrolls on
 * its own, and whatever the view puts at the pane's foot.
 */
export const BoardViewFrame = ({ title, topicId, note, foot, children }: BoardViewFrameProps) => {
  const headingId = useId();

  return (
    <section aria-labelledby={headingId} className="flex min-h-0 flex-1 flex-col">
      <div className="border-b-2 border-black bg-zinc-50 px-5 pt-3 pb-3">
        <BoardLink to={{ topicId }} className={BOARD_BACK_LINK_CLASS}>
          <ArrowLeft aria-hidden="true" className="size-4" />
          {topicId === null ? 'Back to the board' : 'Back to the topic'}
        </BoardLink>
        <h2
          id={headingId}
          className="font-fake-four-cutout mt-2 mb-0 text-[1.75rem] leading-none tracking-[0.02em] text-balance text-zinc-950 uppercase md:text-[2.375rem]"
        >
          {title}
        </h2>
        {note !== undefined && <p className="mt-1.5 mb-0 text-sm text-zinc-800">{note}</p>}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      {foot}
    </section>
  );
};
