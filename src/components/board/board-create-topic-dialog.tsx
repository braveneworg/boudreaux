/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useId, useState } from 'react';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Form } from '@/components/ui/form';
import { readyBoardDraftId } from '@/lib/board/board-draft';
import { boardTakePartRefusal } from '@/lib/board/board-take-part';
import type { BoardCategory } from '@/lib/constants/board-categories';
import type { BoardTopicRow, BoardViewer } from '@/lib/types/domain/board';
import { boardTopicFormSchema, splitBoardTags } from '@/lib/validation/board-schema';
import type { BoardTopicFormValues } from '@/lib/validation/board-schema';

import { BOARD_ACTIONS } from './board-action-entries';
import { useBoardComposerAttachment } from './board-composer';
import { BoardLanguageWarning } from './board-language-warning';
import { BoardTakePartNotice } from './board-take-part-notice';
import { BoardTopicFields } from './board-topic-fields';
import { useBoardAction } from './use-board-action';

interface BoardCreateTopicDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The reader as the board sees them; `null` for a guest. */
  viewer: BoardViewer | null;
  /** The categories a moderator archived, which the topic may not have. */
  archivedCategories?: readonly BoardCategory[];
  /** Called with the new topic's row once it is started. */
  onCreated: (topic: BoardTopicRow) => void;
}

const NONE_ARCHIVED: readonly BoardCategory[] = [];

const EMPTY_TOPIC: BoardTopicFormValues = {
  title: '',
  description: '',
  category: 'GENERAL',
  tags: '',
};

/** The form's own field names, to tell a server refusal's field from anything else. */
const FIELDS = ['title', 'description', 'category', 'tags'] as const;

const isTopicField = (name: string): name is (typeof FIELDS)[number] =>
  FIELDS.some((field) => field === name);

/** The server's refusals that name one of the form's fields, each with its first message. */
const namedRefusals = (
  fieldErrors: Record<string, string[]> = {}
): { field: (typeof FIELDS)[number]; message: string }[] =>
  Object.entries(fieldErrors).flatMap(([field, [message]]) =>
    isTopicField(field) && message !== undefined ? [{ field, message }] : []
  );

/** The warning about a word that is not allowed: whether it is open, what it says, and of which field. */
interface LanguageWarning {
  open: boolean;
  message: string;
  field: (typeof FIELDS)[number];
}

const NO_WARNING: LanguageWarning = { open: false, message: '', field: 'title' };

/**
 * The dialog that starts a topic. A reader who cannot take part is shown
 * why, and where to put it right, in place of the form. The form applies
 * the action's own rules before sending; whatever the server still refuses
 * is shown on the field it names, or above the buttons when it names none.
 * One refused for its language is warned of in a dialog too.
 * A video or audio file the member has ready goes with the topic, as one
 * goes with their next message.
 */
export const BoardCreateTopicDialog = ({
  open,
  onOpenChange,
  viewer,
  archivedCategories = NONE_ARCHIVED,
  onCreated,
}: BoardCreateTopicDialogProps) => {
  const formId = useId();
  const attachment = useBoardComposerAttachment();
  const createTopic = useBoardAction(BOARD_ACTIONS.createTopic);
  const form = useForm<BoardTopicFormValues>({
    resolver: zodResolver(boardTopicFormSchema),
    defaultValues: EMPTY_TOPIC,
  });
  const refusal = boardTakePartRefusal(viewer);
  const { isSubmitting, errors } = form.formState;
  const [warning, setWarning] = useState<LanguageWarning>(NO_WARNING);

  const submit = async (values: BoardTopicFormValues): Promise<void> => {
    const attachmentId = readyBoardDraftId(attachment?.state);
    const result = await createTopic.run({
      ...values,
      tags: splitBoardTags(values.tags),
      ...(attachmentId !== null && { attachmentId }),
    });
    if (result.success) {
      form.reset(EMPTY_TOPIC);
      onOpenChange(false);
      onCreated(result.data);
      return;
    }

    // The refusal may be that the draft that was to go with it is gone.
    attachment?.readAgain();

    const named = namedRefusals(result.fieldErrors);
    named.forEach(({ field, message }) => form.setError(field, { type: 'server', message }));
    if (named.length === 0) {
      form.setError('root', { type: 'server', message: result.error });
    }
    if (result.blockedLanguage) {
      setWarning({ open: true, message: result.error, field: named.at(0)?.field ?? 'title' });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Start a topic</DialogTitle>
          <DialogDescription>
            A topic is a place for one conversation. Anyone can read it.
          </DialogDescription>
        </DialogHeader>
        {refusal === null ? (
          <Form {...form}>
            {/* Beside its fields, not around them: the picture and link dialogs
                hold forms of their own, whose submit would reach it (React
                bubbles through portals). */}
            <form id={formId} noValidate onSubmit={form.handleSubmit(submit)} />
            <div className="flex min-w-0 flex-col gap-4">
              <BoardTopicFields
                control={form.control}
                formId={formId}
                archivedCategories={archivedCategories}
                disabled={isSubmitting}
                picturesWait={viewer?.attaches !== 'freely'}
                attachment={attachment}
              />
              {errors.root?.message !== undefined && (
                <p role="alert" className="text-destructive text-sm font-semibold">
                  {errors.root.message}
                </p>
              )}
              <BoardLanguageWarning
                open={warning.open}
                message={warning.message}
                onClose={() => setWarning((now) => ({ ...now, open: false }))}
                restoreFocus={() => form.setFocus(warning.field)}
              />
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                  Cancel
                </Button>
                <Button type="submit" form={formId} disabled={isSubmitting}>
                  {isSubmitting ? 'Creating…' : 'Create topic'}
                </Button>
              </DialogFooter>
            </div>
          </Form>
        ) : (
          <BoardTakePartNotice refusal={refusal} className="min-w-0" />
        )}
      </DialogContent>
    </Dialog>
  );
};
