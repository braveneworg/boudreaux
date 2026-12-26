/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { ArrowDown } from 'lucide-react';

import { Button } from '@/components/ui/button';

interface BoardNewMessageButtonProps {
  /** Who wrote it; `null` when their account has no username, or is gone. */
  username: string | null;
  onPress: () => void;
}

/**
 * Over the messages, when one arrived below while the reader was busy with
 * another: says whose it is, and goes to it. Said aloud as it appears.
 */
export const BoardNewMessageButton = ({ username, onPress }: BoardNewMessageButtonProps) => (
  <div
    role="status"
    className="motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-center px-4"
  >
    <Button
      type="button"
      variant="ghost"
      onClick={onPress}
      className="bg-menu-item-yellow-200 shadow-zine-sm hover:bg-menu-item-yellow-100 pointer-events-auto h-10 max-w-full gap-1.5 border-2 border-black px-3.5 text-sm font-bold text-zinc-950"
    >
      <ArrowDown aria-hidden="true" className="size-4 shrink-0" strokeWidth={2.5} />
      <span className="truncate">New message from {username ?? 'a member'}</span>
    </Button>
  </div>
);
