/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ReactNode } from 'react';

import type { BoardTopicView, BoardViewer } from '@/lib/types/domain/board';

import { BoardMessageContent } from './board-message-content';

interface BoardTopicDescriptionProps {
  topic: Pick<BoardTopicView, 'description' | 'descriptionMessage'>;
  viewer: BoardViewer | null;
}

/**
 * What a topic is for, under its header (ADR-0039): what its creator wrote,
 * with the pictures and the video or audio that go with it, or the plain
 * text of a topic started before a description could hold them. It scrolls
 * away with the messages, so it covers none of them however tall it is, and
 * takes no room when nothing was said.
 */
export const BoardTopicDescription = ({
  topic: { description, descriptionMessage },
  viewer,
}: BoardTopicDescriptionProps) => {
  const said = (): ReactNode => {
    if (descriptionMessage !== null) {
      return <BoardMessageContent message={descriptionMessage} viewer={viewer} />;
    }

    return description === '' ? null : (
      <p className="m-0 max-w-[66ch] text-base leading-[1.45] text-zinc-950">{description}</p>
    );
  };
  const content = said();

  return content === null ? null : (
    <section
      aria-label="About this topic"
      // It grows as its pictures load: the list keeps its place by watching it.
      data-board-scroll-watch=""
      data-board-description=""
      className="border-b border-black bg-zinc-50 px-5 py-3.5"
    >
      {content}
    </section>
  );
};
