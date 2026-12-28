/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Where a moderator sees who was removed from the message board and lets
 * them back, at `/community/removed-members`. Not under `/admin`, which lets
 * admins alone in. Anyone who is not a moderator is answered not found, as
 * a suspended account is.
 */
import { notFound } from 'next/navigation';

import { UserX } from 'lucide-react';

import { BoardRemovedMembers } from '@/components/board/board-removed-members';
import { ContentContainer } from '@/components/ui/content-container';
import { PageContainer } from '@/components/ui/page-container';
import { SectionHeader } from '@/components/ui/section-header';
import { ZinePanel } from '@/components/ui/zine-panel';
import { BOARD_PATH, BOARD_REMOVED_MEMBERS_PATH } from '@/lib/board/board-paths';
import { boardCaller } from '@/lib/board/board-route';
import { BoardMemberService } from '@/lib/services/board-member-service';
import { BoardViewerService } from '@/lib/services/board-viewer-service';

import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Removed members' };

export const dynamic = 'force-dynamic';

const BREADCRUMBS = [
  { anchorText: 'Community', url: BOARD_PATH, isActive: false },
  { anchorText: 'Removed members', url: BOARD_REMOVED_MEMBERS_PATH, isActive: true },
];

export default async function BoardRemovedMembersPage() {
  const caller = await boardCaller();
  const user = caller.banned ? null : caller.user;
  const viewer = user && (await BoardViewerService.resolve(user));
  if (viewer?.isModerator !== true) {
    notFound();
  }

  const removed = await BoardMemberService.listRemoved(viewer);

  return (
    <PageContainer>
      <ContentContainer>
        <ZinePanel accent="orchid" contentClassName="space-y-6" breadcrumbs={BREADCRUMBS}>
          <SectionHeader
            icon={UserX}
            title="Removed members"
            helpText="The members a moderator removed from the message board. They can still read it; they cannot take part, and what they wrote is hidden from everyone else. Letting one back shows it all again."
          />
          <BoardRemovedMembers removed={removed} />
        </ZinePanel>
      </ContentContainer>
    </PageContainer>
  );
}
