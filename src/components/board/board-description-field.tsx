/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { EditorContent } from '@tiptap/react';
import { useController } from 'react-hook-form';

import {
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  useFormField,
} from '@/components/ui/form';
import { BOARD_DESCRIPTION_MAX } from '@/lib/constants/board';
import type { BoardTopicFormValues } from '@/lib/validation/board-schema';

import { BoardAttachmentRow } from './board-attachment-row';
import { BoardEditorToolbar } from './board-editor-toolbar';
import { useBoardRichText } from './use-board-rich-text';

import type { BoardComposerAttachment } from './board-composer';
import type { Control } from 'react-hook-form';

interface BoardDescriptionFieldProps {
  control: Control<BoardTopicFormValues>;
  /** While the topic is being created. */
  disabled: boolean;
  /** Whether a description with a picture in it waits for a moderator. */
  picturesWait: boolean;
  /** What a member who can attach goes on with; `null` for one who cannot. */
  attachment: BoardComposerAttachment | null;
}

/** Nobody has posted in a topic that is not started: any username can be typed. */
const NO_NAMES: string[] = [];

/** The label and the editor, bound to the form's field: its value is the HTML that is sent. */
const DescriptionEditor = ({
  control,
  disabled,
  picturesWait,
}: Omit<BoardDescriptionFieldProps, 'attachment'>) => {
  const { field } = useController({ control, name: 'description' });
  const { error, formItemId, formDescriptionId, formMessageId } = useFormField();
  const editor = useBoardRichText({
    startsWith: () => field.value,
    onWrite: field.onChange,
    isEditable: !disabled,
    attributes: {
      id: formItemId,
      'aria-label': 'Description',
      'aria-describedby': error ? `${formDescriptionId} ${formMessageId}` : formDescriptionId,
      'aria-invalid': String(error !== undefined),
      class:
        'min-h-24 max-h-[38dvh] overflow-y-auto px-3 pt-2.25 pb-2.5 text-base leading-[1.45] text-zinc-950 focus:outline-none [&_a]:underline [&_a]:underline-offset-4 [&_p+p]:mt-2',
    },
  });

  return (
    <>
      {/* A label's own click finds only a form control, and the editor is none. */}
      <FormLabel onClick={() => editor?.commands.focus()}>Description</FormLabel>
      <div className="border-2 border-black bg-zinc-50 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-black">
        {editor === null ? (
          <div aria-hidden="true" className="h-9 border-b border-black" />
        ) : (
          // A tool writes in an editor that cannot be typed in, and what it wrote would be lost.
          <div inert={disabled}>
            <BoardEditorToolbar
              editor={editor}
              writing="description"
              variant="composer"
              mentionNames={NO_NAMES}
              picturesWait={picturesWait}
            />
          </div>
        )}
        <div className="@container min-w-0">
          <EditorContent editor={editor} />
        </div>
      </div>
    </>
  );
};

/**
 * What a new topic is for, written as a message is (ADR-0039): the same
 * editor and tools, pictures among them, and for a member who can attach
 * the same row for one video or audio file.
 */
export const BoardDescriptionField = ({ attachment, ...editing }: BoardDescriptionFieldProps) => (
  <FormField
    control={editing.control}
    name="description"
    render={() => (
      <FormItem className="min-w-0">
        <DescriptionEditor {...editing} />
        <FormMessage role="alert" />
        <FormDescription>
          Optional. What the topic is for, in up to {BOARD_DESCRIPTION_MAX} characters.
        </FormDescription>
        {attachment !== null && (
          <BoardAttachmentRow writing="description" attachment={attachment} />
        )}
      </FormItem>
    )}
  />
);
