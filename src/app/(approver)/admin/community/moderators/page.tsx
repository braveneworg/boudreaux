/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Where an admin says who moderates the message board and lets a removed
 * member back, at `/admin/community/moderators` (ADR-0031). It shares the
 * approver section's shell, which a manager reaches, so the page asks for
 * admin access itself.
 */
import Link from 'next/link';

import { ShieldCheck } from 'lucide-react';

import { BoardModeratorControls } from '@/app/components/board/board-moderator-controls';
import { SectionHeader } from '@/app/components/ui/section-header';
import { ZinePanel } from '@/app/components/ui/zine-panel';
import { BOARD_MODERATORS_PATH } from '@/lib/actions/board-action-helpers';
import { BOARD_PATH } from '@/lib/board/board-paths';
import { requireApprover } from '@/lib/community/community-session';
import { BoardMemberService } from '@/lib/services/board-member-service';

import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Board moderators' };

export const dynamic = 'force-dynamic';

const BREADCRUMBS = [
  { anchorText: 'Community', url: '/admin/community', isActive: false },
  { anchorText: 'Board moderators', url: BOARD_MODERATORS_PATH, isActive: true },
];

export default async function ModeratorsPage() {
  await requireApprover('admin');
  const members = await BoardMemberService.list();

  return (
    <ZinePanel accent="kraft" tape={false} contentClassName="space-y-6" breadcrumbs={BREADCRUMBS}>
      <SectionHeader
        icon={ShieldCheck}
        title="Board moderators"
        helpText="A moderator approves the messages held for a link or an image, and can remove a member from the message board, which hides everything that member wrote. Admins can do both without the role. Granting or removing it takes effect on that person's next page load."
      />
      <Link href={BOARD_PATH} className="inline-block underline underline-offset-4">
        Open the message board
      </Link>
      <BoardModeratorControls members={members} />
    </ZinePanel>
  );
}
