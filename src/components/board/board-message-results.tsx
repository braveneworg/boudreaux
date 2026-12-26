/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import type { BoardMessageInTopicView, BoardViewer } from '@/lib/types/domain/board';

import { BoardMessage } from './board-message';
import { BoardLink } from './use-board-location';

interface BoardMessageResultsProps {
  /** Messages from anywhere on the board, each with its topic's title. */
  messages: BoardMessageInTopicView[];
  viewer: BoardViewer | null;
  /** What the list is, for assistive technology: "Search results". */
  label: string;
}

/**
 * Messages out of their topics: search results, or the moderators' queue.
 * Each row names the topic the message is in, as a link that opens it.
 */
export const BoardMessageResults = ({ messages, viewer, label }: BoardMessageResultsProps) => (
  <ol aria-label={label} className="m-0 list-none p-0">
    {messages.map((message) => (
      <li key={message.id} className="border-b border-black px-5 py-4">
        <p className="mt-0 mb-2 text-[13px] text-zinc-700">
          {message.isDescription ? 'The description of' : 'In'}{' '}
          <BoardLink
            to={{ topicId: message.topicId }}
            className="font-semibold text-zinc-950 underline underline-offset-4 hover:text-zinc-600"
          >
            {message.topicTitle}
          </BoardLink>
        </p>
        <BoardMessage message={message} viewer={viewer} variant="message" />
      </li>
    ))}
  </ol>
);
