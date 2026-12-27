/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { toBoardAuthor } from '@/lib/board/board-views';
import { BoardArchiveSearchRepository } from '@/lib/repositories/board-archive-search-repository';
import type { BoardViewer } from '@/lib/types/domain/board';
import type {
  ArchivedContentRecord,
  ArchivedContentRow,
  ArchivedPickRow,
  BoardArchivePage,
  BoardArchiveSearch,
} from '@/lib/types/domain/board-archive';

import { assertModerator } from './board-rules';

const toContentRow = (record: ArchivedContentRecord): ArchivedContentRow => ({
  ...record,
  author: toBoardAuthor(record.author),
  archivedAt: record.archivedAt.toISOString(),
});

/**
 * What the archive page shows: everything moderators archived, which only a
 * moderator may read. `BoardArchiveService` is what archives and restores.
 */
export class BoardArchiveReads {
  /**
   * A page of the archived topics and messages a search finds, the last
   * archived first. It reads one row more than the page holds, which says
   * whether another page follows without a count.
   */
  static async page(viewer: BoardViewer, query: BoardArchiveSearch): Promise<BoardArchivePage> {
    assertModerator(viewer);

    const { skip, take } = query;
    const rows = await BoardArchiveSearchRepository.findPage({ ...query, take: take + 1 });

    return {
      rows: rows.slice(0, take).map(toContentRow),
      nextSkip: rows.length > take ? skip + take : null,
    };
  }

  /** The archived tags and categories that can be restored, the last archived first. */
  static async picks(viewer: BoardViewer): Promise<ArchivedPickRow[]> {
    assertModerator(viewer);

    const picks = await BoardArchiveSearchRepository.findPicks();

    return picks.map((pick) => ({ ...pick, archivedAt: pick.archivedAt.toISOString() }));
  }
}
