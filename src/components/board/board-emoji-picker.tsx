/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useState, type ReactNode } from 'react';

import dynamic from 'next/dynamic';

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

// Lazy-load the frimousse picker so members who never open it don't pay
// for it; the emoji dataset itself loads on demand from /api/emoji-data. SSR
// is disabled because the picker is keyboard/touch-driven and has no
// useful server output.
const EmojiPicker = dynamic(
  () => import('./board-emoji-picker-inner').then((mod) => mod.BoardEmojiPickerInner),
  {
    ssr: false,
    loading: () => <div className="text-muted-foreground p-4 text-xs">Loading emoji…</div>,
  }
);

interface BoardEmojiPickerProps {
  trigger: ReactNode;
  onSelect: (emoji: string) => void;
}

export const BoardEmojiPicker = ({ trigger, onSelect }: BoardEmojiPickerProps) => {
  const [open, setOpen] = useState(false);

  return (
    // `modal` keeps a click outside the open picker from reaching what is
    // behind it: the click closes the picker and does nothing else.
    <Popover modal open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="end">
        <EmojiPicker
          onSelect={(emoji) => {
            onSelect(emoji);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
};
