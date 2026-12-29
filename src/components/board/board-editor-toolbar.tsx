/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useState } from 'react';
import type { ReactNode } from 'react';

import { useEditorState } from '@tiptap/react';
import { AtSign, Bold, ImagePlus, Italic, Link2, Smile } from 'lucide-react';

import { BoardEmojiPicker } from '@/components/board/board-emoji-picker';
import { Button } from '@/components/ui/button';
import { BOARD_PICTURES_PER_MESSAGE } from '@/lib/constants/board-pictures';
import { cn } from '@/lib/utils';

import { BoardLinkDialog } from './board-link-dialog';
import { BoardMentionMenu } from './board-mention-menu';
import { BoardPictureDialog } from './board-picture-dialog';
import { boardPictureCount, insertBoardPicture } from './board-picture-extension';

import type { BoardWriting } from './board-writing';
import type { Editor } from '@tiptap/react';

interface BoardEditorToolbarProps {
  editor: Editor;
  /** What is written in it; a message unless said. */
  writing?: BoardWriting;
  /** The composer's buttons are a little larger than a thread reply's. */
  variant: 'composer' | 'reply';
  /** The usernames the mention button offers. */
  mentionNames: string[];
  /** Whether what is written waits for a moderator when it holds a picture. */
  picturesWait: boolean;
  /** What stands at the right end, apart from the tools: the composer's button that attaches. */
  end?: ReactNode;
}

interface ToolbarState {
  isBold: boolean;
  isItalic: boolean;
  isLink: boolean;
  pictures: number;
}

const selectToolbarState = ({ editor }: { editor: Editor }): ToolbarState => ({
  isBold: editor.isActive('bold'),
  isItalic: editor.isActive('italic'),
  isLink: editor.isActive('link'),
  pictures: boardPictureCount(editor),
});

/** Put `url` on the selection, or insert it as its own text when nothing is selected. */
const applyLink = (editor: Editor, url: string): void => {
  if (editor.state.selection.empty) {
    editor
      .chain()
      .focus()
      .insertContent({ type: 'text', text: url, marks: [{ type: 'link', attrs: { href: url } }] })
      .run();
    return;
  }

  editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
};

/**
 * The editor's buttons: bold, italic, an emoji, a link, a picture and a
 * mention, and `end` at the right. It is a container, so what is in it can
 * be set by the room the toolbar has.
 */
export const BoardEditorToolbar = ({
  editor,
  writing = 'message',
  variant,
  mentionNames,
  picturesWait,
  end,
}: BoardEditorToolbarProps) => {
  const [linkOpen, setLinkOpen] = useState(false);
  const { isBold, isItalic, isLink, pictures } = useEditorState({
    editor,
    selector: selectToolbarState,
  });
  const tool = cn(
    'rounded-none p-0 text-zinc-950 hover:bg-black/10 aria-pressed:bg-black aria-pressed:text-zinc-50',
    variant === 'composer' ? 'h-7.5 w-8.5' : 'h-7 w-7.5'
  );
  const icon = variant === 'composer' ? 'size-[17px]' : 'size-[15px]';

  return (
    <div
      role="toolbar"
      aria-label="Formatting"
      className="@container flex gap-0.5 border-b border-black px-1.5 py-0.75"
    >
      <Button
        type="button"
        variant="ghost"
        aria-label="Bold"
        aria-pressed={isBold}
        className={tool}
        onClick={() => editor.chain().focus().toggleBold().run()}
      >
        <Bold aria-hidden="true" className={icon} />
      </Button>
      <Button
        type="button"
        variant="ghost"
        aria-label="Italic"
        aria-pressed={isItalic}
        className={tool}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      >
        <Italic aria-hidden="true" className={icon} />
      </Button>
      <BoardEmojiPicker
        trigger={
          <Button type="button" variant="ghost" aria-label="Emoji" className={tool}>
            <Smile aria-hidden="true" className={icon} />
          </Button>
        }
        onSelect={(emoji) => editor.chain().focus().insertContent(emoji).run()}
      />
      <Button
        type="button"
        variant="ghost"
        aria-label="Link"
        aria-pressed={isLink}
        className={tool}
        onClick={() => setLinkOpen(true)}
      >
        <Link2 aria-hidden="true" className={icon} />
      </Button>
      <BoardPictureDialog
        writing={writing}
        trigger={
          <Button type="button" variant="ghost" aria-label="Picture" className={tool}>
            <ImagePlus aria-hidden="true" className={icon} />
          </Button>
        }
        isHeld={picturesWait}
        isFull={pictures >= BOARD_PICTURES_PER_MESSAGE}
        onInsert={(picture) => insertBoardPicture(editor, picture)}
      />
      <BoardMentionMenu
        trigger={
          <Button type="button" variant="ghost" aria-label="Mention someone" className={tool}>
            <AtSign aria-hidden="true" className={icon} />
          </Button>
        }
        names={mentionNames}
        onChoose={(name) => editor.chain().focus().insertContent(`@${name} `).run()}
      />
      <BoardLinkDialog
        writing={writing}
        open={linkOpen}
        onOpenChange={setLinkOpen}
        onApply={(url) => applyLink(editor, url)}
      />
      {end !== undefined && <div className="ml-auto flex">{end}</div>}
    </div>
  );
};
