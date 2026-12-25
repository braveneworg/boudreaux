/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardFrameSkeleton } from '@/components/board/board-frame';

/**
 * Shown while the server reads the board's first screen: the board's frame
 * with its two panels empty, so nothing jumps when the board takes their
 * place.
 */
export default function BoardLoading() {
  return <BoardFrameSkeleton label="Loading the message board" />;
}
