/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useRef } from 'react';
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react';

import { ArrowDownToLine, GripHorizontal } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

import { useBoardComposerLift } from './use-board-composer-lift';

import type { BoardComposerField } from './board-composer';
import type { BoardComposerFloat } from './board-composer-float';
import type { BoardOffset } from './board-composer-place';

const STEP_PX = 16;
/** With Shift held. */
const LONG_STEP_PX = 64;

/** Which way an arrow key moves the composer; `null` for any other key. */
const arrowOf = (key: string): BoardOffset | null => {
  switch (key) {
    case 'ArrowLeft':
      return { x: -1, y: 0 };
    case 'ArrowRight':
      return { x: 1, y: 0 };
    case 'ArrowUp':
      return { x: 0, y: -1 };
    case 'ArrowDown':
      return { x: 0, y: 1 };
    default:
      return null;
  }
};

/**
 * The strip along the top of the lifted composer that moves it: dragged, or
 * with the arrow keys. The tape on it is the board's own, which its panels
 * hang by; here it is what the reader takes hold of. It shows once the
 * composer has arrived under it.
 */
const Handle = ({ float }: { float: () => BoardComposerFloat | null }) => {
  const grip = useRef<ReturnType<BoardComposerFloat['grab']> | null>(null);

  const letGo = (): void => {
    grip.current?.release();
    grip.current = null;
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    const arrow = arrowOf(event.key);
    if (arrow !== null) {
      const step = event.shiftKey ? LONG_STEP_PX : STEP_PX;
      event.preventDefault();
      float()?.moveBy({ x: arrow.x * step, y: arrow.y * step });
    } else if (event.key === 'Home') {
      event.preventDefault();
      float()?.recentre();
    }
  };

  return (
    <button
      type="button"
      aria-label="Move the message box"
      title="Drag to move. Arrow keys work too, and Home puts it back over the last message."
      className="group/handle motion-safe:animate-in motion-safe:fade-in-0 fill-mode-backwards absolute inset-x-0 top-0 h-10 cursor-grab touch-none delay-200 duration-200 select-none focus-visible:outline-none active:cursor-grabbing"
      onPointerDown={(event: PointerEvent<HTMLButtonElement>) => {
        if (event.button === 0) {
          event.currentTarget.setPointerCapture(event.pointerId);
          grip.current = float()?.grab({ x: event.clientX, y: event.clientY }) ?? null;
        }
      }}
      onPointerMove={({ clientX, clientY }) => grip.current?.move({ x: clientX, y: clientY })}
      onPointerUp={letGo}
      onPointerCancel={letGo}
      onDoubleClick={() => float()?.recentre()}
      onKeyDown={onKeyDown}
    >
      <span className="bg-menu-item-yellow-200 group-hover/handle:bg-menu-item-yellow-300 absolute -top-3 left-1/2 flex h-7 w-32 -translate-x-1/2 -rotate-1 items-center justify-center border border-black/40 text-zinc-950 shadow-[1px_1px_0_0_rgba(0,0,0,0.25)] group-focus-visible/handle:outline-2 group-focus-visible/handle:outline-offset-2 group-focus-visible/handle:outline-black">
        <GripHorizontal aria-hidden="true" className="size-5" />
      </span>
    </button>
  );
};

interface BoardComposerLiftedProps {
  /** The composer's field for the open topic. */
  field: BoardComposerField;
  /** The composer's editor, whose parts carry `data-board-flip`. */
  children: ReactNode;
}

/**
 * Holds the composer on the bar under the board, and lifts it over the
 * messages while something is written in it: larger, just above the last
 * message, and free to be dragged. It is the same editor all along, so the
 * caret and the words stay as they are. When is `BoardComposerLifter`'s to
 * say, and where is `boardComposerPlace`'s.
 */
export const BoardComposerLifted = ({ field, children }: BoardComposerLiftedProps) => {
  const { isLifted, slotRef, boxRef, float, putBack, handlers } = useBoardComposerLift(field);

  return (
    <div ref={slotRef}>
      {isLifted && (
        <p className="motion-safe:animate-in motion-safe:fade-in-0 m-0 flex h-full items-center justify-center border-2 border-dashed border-black/30 px-4 text-center text-sm text-zinc-700 duration-500">
          Press Escape to put the message box back here.
        </p>
      )}
      <div
        ref={boxRef}
        data-board-composer={isLifted ? 'lifted' : 'docked'}
        className={cn('z-30', isLifted ? 'absolute px-4 pt-10 pb-4' : 'relative')}
        {...handlers}
      >
        <span
          aria-hidden="true"
          data-board-flip="stretch"
          className={cn(
            'bg-menu-item-tan-200 shadow-zine pointer-events-none absolute border-2 border-black',
            // Docked it is as large as the bar it goes back to, and fades out over it.
            isLifted
              ? 'inset-0'
              : '-inset-x-3 -inset-y-2 opacity-0 transition-opacity delay-200 duration-150 motion-reduce:transition-none'
          )}
        />
        {isLifted && (
          <>
            <Handle float={float} />
            <Button
              type="button"
              variant="ghost"
              aria-label="Put the message box back"
              className="motion-safe:animate-in motion-safe:fade-in-0 fill-mode-backwards absolute top-1 right-3 z-10 size-8 rounded-none p-0 text-zinc-950 delay-200 duration-200 hover:bg-black/10"
              onClick={putBack}
            >
              <ArrowDownToLine aria-hidden="true" className="size-4.5" />
            </Button>
          </>
        )}
        <div className="relative">{children}</div>
      </div>
    </div>
  );
};
