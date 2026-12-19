/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import parse from 'html-react-parser';

import { cn } from '@/lib/utils';

/** How a message's stored markup is set: paragraphs close together, links underlined. */
const BODY_CLASS = cn(
  'max-w-[66ch] text-base leading-[1.45] break-words text-zinc-950',
  '[&_p+p]:mt-2',
  '[&_a]:underline [&_a]:underline-offset-4 hover:[&_a]:text-zinc-600'
);

interface BoardBodyProps {
  /** A message's stored HTML: sanitized by the service when it was posted. */
  html: string;
  className?: string;
}

/**
 * A message's body. The markup was sanitized when it was stored (bold,
 * italic, https links, mentions in bold), so it is parsed into elements and
 * never set as raw HTML.
 */
export const BoardBody = ({ html, className }: BoardBodyProps) =>
  html === '' ? null : <div className={cn(BODY_CLASS, className)}>{parse(html)}</div>;
