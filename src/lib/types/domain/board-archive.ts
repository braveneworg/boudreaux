/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { BoardCategory } from '@/lib/constants/board';

/** A topic tag or topic category a moderator archived, as it is stored. */
export interface BoardArchivedPickRecord {
  id: string;
  kind: 'tag' | 'category';
  value: string;
  archivedAt: Date;
  archivedBy: string;
}

/** The tags and categories no reader is shown, while a moderator has them archived. */
export interface ArchivedBoardPicks {
  tags: readonly string[];
  categories: readonly BoardCategory[];
}
