/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Where an admin says who moderates the message board and lets a removed
 * member back, at `/admin/community/moderators` (ADR-0032). The admin
 * layout lets admins alone in.
 */
import Link from 'next/link';

import { ShieldCheck } from 'lucide-react';

import { BoardModeratorControls } from '@/components/board/board-moderator-controls';
import { SectionHeader } from '@/components/ui/section-header';
import { ZinePanel } from '@/components/ui/zine-panel';
import { BOARD_MODERATORS_PATH, BOARD_PATH } from '@/lib/board/board-paths';
import { BoardMemberService } from '@/lib/services/board-member-service';

import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Board moderators' };

export const dynamic = 'force-dynamic';

const BREADCRUMBS = [
  { anchorText: 'Admin', url: '/admin', isActive: false },
  { anchorText: 'Board moderators', url: BOARD_MODERATORS_PATH, isActive: true },
];

export default async function ModeratorsPage() {
  const members = await BoardMemberService.list();

  return (
    <ZinePanel accent="kraft" tape={false} contentClassName="space-y-6" breadcrumbs={BREADCRUMBS}>
      <SectionHeader
        icon={ShieldCheck}
        title="Board moderators"
        helpText="A moderator approves the messages held for a link, and can remove a member from the message board, which hides everything that member wrote, and let them back. Admins can do all of it without the role. Name a user by their email or their username to make them one. Granting or removing it takes effect on that person's next page load."
      />
      <Link href={BOARD_PATH} className="inline-block underline underline-offset-4">
        Open the message board
      </Link>
      <BoardModeratorControls members={members} />
    </ZinePanel>
  );
}
