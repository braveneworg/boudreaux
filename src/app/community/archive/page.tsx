/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Where a moderator finds what was deleted from the message board and puts
 * it back, at `/community/archive`. Not under `/admin`, which lets admins
 * alone in. Anyone who is not a moderator is answered not found, as a
 * suspended account is.
 */
import { notFound } from 'next/navigation';

import { Archive } from 'lucide-react';

import { BoardArchive } from '@/components/board/board-archive';
import { ContentContainer } from '@/components/ui/content-container';
import { PageContainer } from '@/components/ui/page-container';
import { SectionHeader } from '@/components/ui/section-header';
import { ZinePanel } from '@/components/ui/zine-panel';
import { BOARD_ARCHIVE_PATH, BOARD_PATH } from '@/lib/board/board-paths';
import { boardCaller } from '@/lib/board/board-route';
import { BoardViewerService } from '@/lib/services/board-viewer-service';

import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Board archive' };

export const dynamic = 'force-dynamic';

const BREADCRUMBS = [
  { anchorText: 'Community', url: BOARD_PATH, isActive: false },
  { anchorText: 'Archive', url: BOARD_ARCHIVE_PATH, isActive: true },
];

export default async function BoardArchivePage() {
  const caller = await boardCaller();
  const user = caller.banned ? null : caller.user;
  const viewer = user && (await BoardViewerService.resolve(user));
  if (viewer?.isModerator !== true) {
    notFound();
  }

  return (
    <PageContainer>
      <ContentContainer>
        <ZinePanel accent="orchid" contentClassName="space-y-6" breadcrumbs={BREADCRUMBS}>
          <SectionHeader
            icon={Archive}
            title="Archive"
            helpText="What moderators deleted from the message board. Nobody else sees it, except that whoever wrote a deleted message still sees that one. Restore puts it back where it was. What an admin deleted for good is not here."
          />
          <BoardArchive />
        </ZinePanel>
      </ContentContainer>
    </PageContainer>
  );
}
