/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { BOARD_TAGS_MAX, BOARD_TITLE_MAX } from '@/lib/constants/board';
import type { BoardCategory } from '@/lib/constants/board-categories';
import type { BoardTopicFormValues } from '@/lib/validation/board-schema';

import { BoardCategoryField } from './board-category-field';
import { BoardDescriptionField } from './board-description-field';

import type { BoardComposerAttachment } from './board-composer';
import type { Control } from 'react-hook-form';

interface BoardTopicFieldsProps {
  control: Control<BoardTopicFormValues>;
  /** The id of the form they belong to, which does not contain them. */
  formId: string;
  /** The categories a moderator archived, which are not offered. */
  archivedCategories: readonly BoardCategory[];
  /** While the topic is being created. */
  disabled: boolean;
  /** Whether a description with a picture in it waits for a moderator. */
  picturesWait: boolean;
  /** What a member who can attach goes on with; `null` for one who cannot. */
  attachment: BoardComposerAttachment | null;
}

/** The four fields of a new topic: its title, description, category and tags. */
export const BoardTopicFields = ({
  control,
  formId,
  archivedCategories,
  disabled,
  picturesWait,
  attachment,
}: BoardTopicFieldsProps) => (
  <>
    <FormField
      control={control}
      name="title"
      render={({ field }) => (
        <FormItem>
          <FormLabel>Title</FormLabel>
          <FormControl>
            <Input
              {...field}
              form={formId}
              maxLength={BOARD_TITLE_MAX}
              disabled={disabled}
              autoComplete="off"
            />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
    <BoardDescriptionField
      control={control}
      disabled={disabled}
      picturesWait={picturesWait}
      attachment={attachment}
    />
    <BoardCategoryField
      control={control}
      archivedCategories={archivedCategories}
      disabled={disabled}
    />
    <FormField
      control={control}
      name="tags"
      render={({ field }) => (
        <FormItem>
          <FormLabel>Tags</FormLabel>
          <FormControl>
            <Input
              {...field}
              form={formId}
              disabled={disabled}
              autoComplete="off"
              placeholder="vinyl, merch-table"
            />
          </FormControl>
          <FormDescription>Optional. Up to {BOARD_TAGS_MAX}, separated by commas.</FormDescription>
          <FormMessage />
        </FormItem>
      )}
    />
  </>
);
