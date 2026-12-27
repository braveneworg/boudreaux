/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useState } from 'react';
import type { ReactNode } from 'react';

import type {
  ArchivedContentRow,
  ArchivedMessageRow,
  ArchivedPickRow,
} from '@/lib/types/domain/board-archive';
import { cn } from '@/lib/utils';

import { BoardAvatar } from './board-avatar';
import { BoardRestoreButton } from './board-restore-button';
import { BoardTime } from './board-time';

/** The dashed box the board draws around what is not public. */
export const SLIP_CLASS = 'border-2 border-dashed border-black bg-zinc-50';

/** How much of a long message a slip starts with. */
const WORDS_SHOWN = 320;

/** Who deleted something and when. An account that is gone is not named. */
export const DeletedBy = ({
  archivedBy,
  archivedAt,
}: Pick<ArchivedPickRow, 'archivedBy' | 'archivedAt'>) => (
  <p className="m-0 text-[13px] text-zinc-700">
    Deleted{archivedBy !== null && ` by ${archivedBy}`} <BoardTime iso={archivedAt} />
  </p>
);

/** A message's own words: the start of a long one, until the rest is asked for. */
const Words = ({ text }: { text: string }) => {
  const [isWhole, setIsWhole] = useState(false);
  if (text === '') {
    return <p className="m-0 text-zinc-700 italic">No words, only a picture, video or audio.</p>;
  }

  const isCut = !isWhole && text.length > WORDS_SHOWN;

  return (
    <div>
      <p className="m-0 max-w-[70ch] break-words whitespace-pre-line text-zinc-950">
        {isCut ? `${text.slice(0, WORDS_SHOWN).trimEnd()}…` : text}
      </p>
      {isCut && (
        <button
          type="button"
          onClick={() => setIsWhole(true)}
          className="mt-1 min-h-8 font-semibold text-zinc-950 underline underline-offset-4"
        >
          Show all
        </button>
      )}
    </div>
  );
};

/** What else has to be restored before a message shows again. */
const AlsoDeleted = ({ archivedWithin }: Pick<ArchivedMessageRow, 'archivedWithin'>) =>
  archivedWithin && (
    <p className="bg-menu-item-yellow-100 m-0 border border-black px-2.5 py-1.5 text-sm text-zinc-950">
      {archivedWithin === 'topic' ? 'Its topic' : 'The message it replies to'} is deleted too. It
      shows again once both are restored.
    </p>
  );

/** What a slip shows of its row, and what its button is called. */
const partsOf = (
  row: ArchivedContentRow
): { heading: ReactNode; body: ReactNode; label: string } => {
  if (row.kind === 'topic') {
    return {
      heading: 'Topic',
      body: (
        <h3 className="font-fake-four-cutout m-0 text-2xl leading-none tracking-[0.02em] break-words text-zinc-950 uppercase">
          {row.title}
        </h3>
      ),
      label: `Restore the topic ${row.title}`,
    };
  }

  const name = row.isReply ? 'reply' : 'message';

  return {
    heading: (
      <>
        {row.isReply ? 'Reply' : 'Message'} in{' '}
        <strong className="text-zinc-950">{row.topicTitle}</strong>
      </>
    ),
    body: <Words text={row.bodyText} />,
    label: `Restore the ${name} by ${row.author.username ?? 'a member'} in ${row.topicTitle}`,
  };
};

interface BoardArchiveSlipProps {
  row: ArchivedContentRow;
  onSettled: () => void;
}

/**
 * One archived topic or message: what it is, what it said, who wrote it,
 * who deleted it and when, and the button that puts it back.
 */
export const BoardArchiveSlip = ({ row, onSettled }: BoardArchiveSlipProps) => {
  const { heading, body, label } = partsOf(row);
  const { author, kind, id } = row;

  return (
    <div className={cn(SLIP_CLASS, 'flex flex-col items-start gap-3 p-4')}>
      <p className="m-0 text-sm break-words text-zinc-700">{heading}</p>
      {body}
      {kind === 'message' && <AlsoDeleted archivedWithin={row.archivedWithin} />}
      <div className="flex w-full flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <BoardAvatar author={author} size={32} />
          <div className="min-w-0">
            <p className="m-0 text-sm break-words text-zinc-950">
              {kind === 'topic' ? 'Started' : 'Written'} by{' '}
              <strong>{author.username ?? 'a member'}</strong>
            </p>
            <DeletedBy {...row} />
          </div>
        </div>
        <BoardRestoreButton subject={{ kind, id }} label={label} onSettled={onSettled} />
      </div>
    </div>
  );
};
