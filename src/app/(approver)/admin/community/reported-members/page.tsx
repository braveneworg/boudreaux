/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Where an admin sees who has been reported for abuse and removes them from
 * the message board or lets them back, at `/admin/community/reported-members`
 * (ADR-0032). It shares the approver section's shell, which a manager
 * reaches, so the page asks for admin access itself.
 */
import Link from 'next/link';

import { Flag } from 'lucide-react';

import { BoardReportedMembers } from '@/components/board/board-reported-members';
import { SectionHeader } from '@/components/ui/section-header';
import { ZinePanel } from '@/components/ui/zine-panel';
import { BOARD_MODERATORS_PATH } from '@/lib/actions/board-action-helpers';
import { BOARD_PATH, BOARD_REPORTED_MEMBERS_PATH } from '@/lib/board/board-paths';
import { requireApprover } from '@/lib/community/community-session';

import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Reported members' };

export const dynamic = 'force-dynamic';

const BREADCRUMBS = [
  { anchorText: 'Community', url: '/admin/community', isActive: false },
  { anchorText: 'Reported members', url: BOARD_REPORTED_MEMBERS_PATH, isActive: true },
];

const LINK_CLASS = 'underline underline-offset-4';

export default async function ReportedMembersPage() {
  await requireApprover('admin');

  return (
    <ZinePanel accent="kraft" tape={false} contentClassName="space-y-6" breadcrumbs={BREADCRUMBS}>
      <SectionHeader
        icon={Flag}
        title="Reported members"
        helpText="Everyone a member has reported for abuse, the most recently reported first. Removing someone from the message board hides everything they posted and stops them posting; letting them back shows it all again. Who reported them is never shown."
      />
      <p className="flex flex-wrap gap-x-4 gap-y-2">
        <Link href={BOARD_MODERATORS_PATH} className={LINK_CLASS}>
          Board moderators
        </Link>
        <Link href={BOARD_PATH} className={LINK_CLASS}>
          Open the message board
        </Link>
      </p>
      <BoardReportedMembers />
    </ZinePanel>
  );
}
