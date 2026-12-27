/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ReactNode } from 'react';

import { getZineAccentClass } from '@/components/ui/zine-panel';
import type { BoardTopicView } from '@/lib/types/domain/board';
import { cn } from '@/lib/utils';

import { BoardAvatar } from './board-avatar';
import { BoardPickLink } from './board-pick-link';
import { BoardTime } from './board-time';

interface BoardTopicHeaderProps {
  topic: BoardTopicView;
  /** What the topic is for, when it is brief enough to go here. */
  about?: ReactNode;
  /** What a moderator can do to the topic, beside who started it. */
  action?: ReactNode;
  className?: string;
}

type ParticipantsProps = Pick<BoardTopicView, 'participants' | 'participantCount'>;

/** The first few people who posted, as overlapping avatars, and how many more there are. */
const Participants = ({ participants, participantCount }: ParticipantsProps) => {
  const more = participantCount - participants.length;

  return (
    <div className="col-start-2 row-start-4 mt-2.5 flex shrink-0 items-center self-end pl-5 md:row-start-1 md:mt-0 md:self-start">
      <p className="sr-only">
        {participantCount} {participantCount === 1 ? 'person has' : 'people have'} posted here
      </p>
      {participants.map((participant) => (
        <BoardAvatar key={participant.id} author={participant} size={32} className="-ml-2.5" />
      ))}
      {more > 0 && (
        <span aria-hidden="true" className="ml-1.5 text-sm font-semibold text-zinc-950">
          +{more}
        </span>
      )}
    </div>
  );
};

/**
 * What heads an open topic: its title, who started it and when, its
 * category and tags, each a way to the topics that share it, and the people who have posted in it. What it is for
 * goes over the tags when it is brief (`isBriefBoardDescription`).
 */
export const BoardTopicHeader = ({ topic, about, action, className }: BoardTopicHeaderProps) => {
  const { title, creator, createdAt, category, tags, accent } = topic;

  return (
    // Two columns: everything in the first, the participants in the second,
    // beside the tags where one column fits and beside the title from there
    // up. The scroll hook watches its size (`data-board-scroll-watch`).
    <div
      data-board-scroll-watch=""
      data-board-heads=""
      className={cn(
        'grid grid-cols-[minmax(0,1fr)_auto] border-b-2 border-black bg-zinc-50 px-5 pt-3.5 pb-3',
        getZineAccentClass(accent),
        className
      )}
    >
      <h2 className="font-fake-four-cutout col-span-2 m-0 text-[1.75rem] leading-none tracking-[0.02em] text-balance text-zinc-950 uppercase md:col-span-1 md:text-[2.375rem]">
        {title}
      </h2>
      <div className="col-span-2 row-start-2 mt-2 flex items-center gap-x-2 text-sm text-zinc-800">
        <BoardAvatar author={creator} size={28} />
        <span>
          {creator?.username ? (
            <strong className="text-zinc-950">@{creator.username}</strong>
          ) : (
            'A removed member'
          )}{' '}
          started this <BoardTime iso={createdAt} />
        </span>
        {action}
      </div>
      <div className="col-span-2 row-start-3 mt-2 empty:hidden">{about}</div>
      <div className="col-start-1 row-start-4 mt-2.5 flex flex-wrap items-center gap-1.5 text-[13px]">
        <BoardPickLink
          pick={{ kind: 'category', value: category }}
          className="bg-black px-2 font-semibold text-zinc-50 hover:bg-zinc-800 hover:text-zinc-50"
        />
        {tags.map((tag) => (
          <BoardPickLink
            key={tag}
            pick={{ kind: 'tag', value: tag }}
            className="border border-black bg-(--card-accent-soft) px-2 hover:bg-zinc-50"
          />
        ))}
      </div>
      {topic.participantCount > 0 && (
        <Participants participants={topic.participants} participantCount={topic.participantCount} />
      )}
    </div>
  );
};
