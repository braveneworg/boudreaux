/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import type { KeyboardEvent, ReactNode } from 'react';

import { EditorContent, useEditorState } from '@tiptap/react';
import { SendHorizontal } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

import { BoardEditorToolbar } from './board-editor-toolbar';
import { BoardLanguageWarning } from './board-language-warning';
import { useBoardFieldEditor } from './use-board-field-editor';

import type { BoardComposerField } from './board-composer';
import type { Editor } from '@tiptap/react';

export interface BoardEditorProps {
  /** `composer`: the field in the bar under the board. `reply`: the smaller one inside a thread. */
  variant: 'composer' | 'reply';
  /** The field's name for assistive technology: "Message", "Reply to @ann". */
  label: string;
  /** What the empty field says. */
  placeholder: string;
  /** What the button that posts says: "Send", "Reply". */
  sendLabel: string;
  /** The usernames the mention button offers. */
  mentionNames: string[];
  /**
   * The composer's field for the place this editor writes at: what is
   * written there, whether it is on its way, why it was refused, and the
   * way to send it.
   */
  field: BoardComposerField;
  /** What stands at the right end of the toolbar: the composer's button that attaches. */
  toolbarEnd?: ReactNode;
  /**
   * What sits under the field: the composer's attachment row. While one
   * column fits, its parts are cells of the composer's grid, placed with
   * {@link COMPOSER_CELL}.
   */
  below?: ReactNode;
}

const selectIsEmpty = ({ editor }: { editor: Editor | null }): boolean => editor?.isEmpty ?? true;

/**
 * Where `below` puts its parts in the composer while one column fits. The
 * composer is then a grid of two columns: the field across both, and Send
 * in the second column of the next row.
 */
export const COMPOSER_CELL = {
  /** Beside Send, in the row under the field. */
  besideSend: 'col-start-1 row-start-2',
  /** A row of its own, across both columns. */
  ownRow: 'col-span-2',
} as const;

/** How each size of the editor is set. */
const COMPOSER = {
  wrap: 'grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2 md:flex md:flex-wrap md:items-stretch md:gap-x-4.5',
  box: 'col-span-2 md:flex-[1_1_26rem]',
  sheet: 'shadow-zine-md',
  row: '',
  // As tall as what is written, up to a limit; lifted over the messages, the bar sets both.
  field:
    'min-h-(--board-field-least,0px) max-h-(--board-field-most,10rem) overflow-y-auto px-3 pt-2.25 pb-2.5 text-base leading-[1.4]',
  placeholder: 'top-2.25 left-3 text-base',
  // The label is in the cutout face, whose letters are all capitals: they
  // stand on the baseline and leave the room under it empty, so they are
  // above the middle of their line by 1px on a phone and 1.5px from `md` up.
  // The top padding is twice that and the bottom padding none (`Button`'s
  // own is 8px each), which puts the letters in the middle of the button.
  send: 'font-fake-four-cutout shadow-zine-ink col-start-2 row-start-2 h-8.5 gap-1.5 self-start border-2 border-black bg-(--card-accent) px-3 pt-0.5 pb-0 text-xl text-zinc-950 hover:bg-(--card-accent-soft) active:translate-x-0.5 active:translate-y-0.5 active:shadow-none md:h-14 md:-rotate-2 md:gap-2 md:self-center md:px-6 md:pt-0.75 md:text-3xl md:shadow-[4px_4px_0_0_#000] md:active:translate-x-1 md:active:translate-y-1',
} as const;

const REPLY = {
  wrap: '',
  box: '',
  sheet: '',
  row: 'flex items-end gap-2.5 py-1.5 pr-1.5 pl-3',
  field: 'max-h-32 overflow-y-auto py-1.5 text-[15px] leading-[1.4]',
  placeholder: 'top-1.5 left-0 text-[15px]',
  send: 'h-8.5 self-end border-2 border-black bg-black px-4 text-sm font-semibold text-zinc-50 hover:bg-zinc-800 hover:text-zinc-50',
} as const;

interface EditorRefusalProps {
  field: BoardComposerField;
  /** Where the caret goes back to once a warning is closed. */
  editor: Editor | null;
}

/** Why the last send was refused, under the field, with the warning when it was for its language. */
const EditorRefusal = ({ field, editor }: EditorRefusalProps) => {
  const { refusal, warnsOfLanguage, closeWarning } = field;
  // Leaving the board with the warning open closes it too, after the editor has gone.
  const focusEditor = (): void => {
    if (editor !== null && !editor.isDestroyed) {
      editor.commands.focus();
    }
  };

  return (
    <>
      {refusal !== null && (
        <p
          role="alert"
          data-board-flip="move"
          className={cn(
            COMPOSER_CELL.ownRow,
            'mt-1.5 basis-full text-sm font-semibold text-zinc-950'
          )}
        >
          {refusal}
        </p>
      )}
      <BoardLanguageWarning
        open={warnsOfLanguage}
        message={refusal ?? ''}
        onClose={closeWarning}
        restoreFocus={focusEditor}
      />
    </>
  );
};

/**
 * The board's rich-text editor: the field in the bar under the board and
 * the reply field inside a thread are the same editor at two sizes. Enter
 * starts a new paragraph; Command+Enter or Control+Enter sends, as the
 * button does.
 *
 * It holds nothing of its own: the words, whether they are on their way and
 * why they were refused are the composer's, handed in as `field`.
 */
export const BoardEditor = ({
  variant,
  label,
  placeholder,
  sendLabel,
  mentionNames,
  field,
  toolbarEnd,
  below,
}: BoardEditorProps) => {
  const isComposer = variant === 'composer';
  const style = isComposer ? COMPOSER : REPLY;
  const editor = useBoardFieldEditor(field, {
    label,
    className: cn(
      'text-zinc-950 focus:outline-none [&_a]:underline [&_a]:underline-offset-4 [&_p+p]:mt-2',
      style.field
    ),
  });
  const isEmpty = useEditorState({ editor, selector: selectIsEmpty }) ?? true;
  const { sending, send } = field;

  // Caught on the way down: the editor's own keymap would turn it into a line break.
  const sendOnModEnter = (event: KeyboardEvent): void => {
    if (event.key !== 'Enter' || !(event.metaKey || event.ctrlKey)) return;

    event.preventDefault();
    event.stopPropagation();
    void send();
  };

  const sendButton = (
    <Button
      type="button"
      variant="ghost"
      disabled={isEmpty || sending}
      aria-busy={sending}
      data-board-flip="move"
      className={style.send}
      onClick={() => void send()}
    >
      {isComposer && <SendHorizontal aria-hidden="true" className="size-4 md:size-4.5" />}
      {sendLabel}
    </Button>
  );

  return (
    <div className={style.wrap}>
      <div
        data-board-field-box=""
        className={cn(
          // The room its border takes: that is drawn on the sheet behind, which can stretch.
          'group/box relative min-w-0 p-0.5',
          style.box
        )}
      >
        <span
          aria-hidden="true"
          data-board-flip="stretch"
          className={cn(
            'absolute inset-0 border-2 border-black bg-zinc-50 group-focus-within/box:outline-2 group-focus-within/box:outline-offset-2 group-focus-within/box:outline-black',
            style.sheet
          )}
        />
        <div data-board-flip="move" className="relative">
          {editor ? (
            <BoardEditorToolbar
              editor={editor}
              variant={variant}
              mentionNames={mentionNames}
              picturesWait={field.picturesWait}
              end={toolbarEnd}
            />
          ) : (
            <div aria-hidden="true" className="h-9 border-b border-black" />
          )}
          <div className={style.row}>
            <div className="@container relative min-w-0 flex-1" onKeyDownCapture={sendOnModEnter}>
              {isEmpty && (
                <span
                  aria-hidden="true"
                  className={cn('pointer-events-none absolute text-zinc-600', style.placeholder)}
                >
                  {placeholder}
                </span>
              )}
              <EditorContent editor={editor} />
            </div>
            {!isComposer && sendButton}
          </div>
        </div>
      </div>
      {isComposer && sendButton}
      {below}
      <EditorRefusal field={field} editor={editor} />
    </div>
  );
};
