/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useRef } from 'react';
import type { ReactNode } from 'react';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

interface BoardMentionMenuProps {
  /** The button that opens the menu. */
  trigger: ReactNode;
  /** The usernames on offer: the people in the open topic. */
  names: string[];
  /** Called with the chosen username once the menu has closed. */
  onChoose: (name: string) => void;
}

/**
 * The list of people a message can mention. Any username can be typed by
 * hand after an @; this offers the ones in the open topic so nobody has to
 * remember a spelling.
 */
export const BoardMentionMenu = ({ trigger, names, onChoose }: BoardMentionMenuProps) => {
  // The name is handed over after the menu has closed: the menu gives the
  // focus back as it closes, and the caller wants it in the editor.
  const chosen = useRef<string | null>(null);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="max-h-64 overflow-y-auto"
        onCloseAutoFocus={(event) => {
          const name = chosen.current;
          if (name === null) return;

          chosen.current = null;
          event.preventDefault();
          onChoose(name);
        }}
      >
        {names.length === 0 ? (
          <p className="max-w-56 px-2 py-1.5 text-sm">Type @ and a username to mention someone.</p>
        ) : (
          names.map((name) => (
            <DropdownMenuItem
              key={name}
              onSelect={() => {
                chosen.current = name;
              }}
            >
              @{name}
            </DropdownMenuItem>
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
