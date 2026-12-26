/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import parse, { Element } from 'html-react-parser';

import { toBoardPictureWrap } from '@/lib/constants/board-pictures';
import type { BoardPictureView } from '@/lib/types/domain/board-picture';
import { cn } from '@/lib/utils';

import { BoardPicture } from './board-picture';

import type { DOMNode } from 'html-react-parser';

/**
 * How a message's stored markup is set: paragraphs close together, links
 * underlined, and a picture's text kept inside its own message.
 */
const BODY_CLASS = cn(
  '@container flow-root max-w-[66ch] text-base leading-[1.45] break-words text-zinc-950',
  '[&_p+p]:mt-2',
  '[&_a]:underline [&_a]:underline-offset-4 hover:[&_a]:text-zinc-600'
);

const NO_PICTURES: readonly BoardPictureView[] = [];

interface BoardBodyProps {
  /** A message's stored HTML: sanitized by the service when it was posted. */
  html: string;
  /** The pictures the message holds. Its HTML names each by id, and says where it goes. */
  pictures?: readonly BoardPictureView[];
  className?: string;
}

/**
 * A message's body. The markup was sanitized when it was stored (bold,
 * italic, https links, mentions in bold, pictures by id), so it is parsed
 * into elements and never set as raw HTML.
 */
export const BoardBody = ({ html, pictures = NO_PICTURES, className }: BoardBodyProps) => {
  if (html === '') {
    return null;
  }

  const pictureFor = (node: DOMNode) => {
    if (!(node instanceof Element) || node.name !== 'figure') {
      return undefined;
    }

    const pictureId = node.attribs['data-picture'];

    return (
      <BoardPicture
        picture={pictures.find(({ id }) => id === pictureId)}
        wrap={toBoardPictureWrap(node.attribs['data-wrap'])}
      />
    );
  };

  return <div className={cn(BODY_CLASS, className)}>{parse(html, { replace: pictureFor })}</div>;
};
