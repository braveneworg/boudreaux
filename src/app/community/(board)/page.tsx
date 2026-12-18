/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The message board at `/community` (ADR-0031): topics on the left, the
 * open topic's messages on the right, and the composer along the bottom.
 * One page: what is open on it lives in the query string (`?topic=`,
 * `?view=`, `&q=`), and the board moves between them without a navigation.
 *
 * Server Component, open to anyone to read. It reads the board's first
 * screen for this reader, so the board arrives filled in; from there the
 * board keeps itself up to date. A suspended account is refused here as on
 * the board's routes.
 *
 * In a route group of its own so that its loading state is the board's
 * alone, and not that of the submissions pages under `/community`.
 */
import { notFound } from 'next/navigation';

import { dehydrate, HydrationBoundary } from '@tanstack/react-query';

import { Board } from '@/app/components/board/board';
import { seedBoardPage } from '@/lib/board/board-page-data';
import { readBoardLocation } from '@/lib/board/board-paths';
import { boardCaller } from '@/lib/board/board-route';
import { getQueryClient } from '@/lib/utils/get-query-client';

import { BOARD_FRAME_CLASS } from './board-frame';

import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Community',
  description:
    'The Fake Four message board: topics started by the community, with announcements from the label.',
};

interface BoardPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function BoardPage({ searchParams }: BoardPageProps) {
  const caller = await boardCaller();
  if (caller.banned) {
    notFound();
  }

  const given = new Map(Object.entries(await searchParams));
  const location = readBoardLocation({
    get: (name) => [given.get(name)].flat().at(0) ?? null,
  });

  const queryClient = getQueryClient();
  const defaultTopicId = await seedBoardPage(queryClient, caller.user, location);

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <Board defaultTopicId={defaultTopicId} className={BOARD_FRAME_CLASS} />
    </HydrationBoundary>
  );
}
