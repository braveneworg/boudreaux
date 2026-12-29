/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useId, useState } from 'react';

import { ChevronDown } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { boardCategoryLabel } from '@/lib/constants/board-categories';
import type { BoardCategory } from '@/lib/constants/board-categories';
import type { BoardTopicFormValues } from '@/lib/validation/board-schema';

import { BoardCategoryList } from './board-category-list';

import type { Control } from 'react-hook-form';

interface BoardCategoryFieldProps {
  control: Control<BoardTopicFormValues>;
  /** The categories a moderator archived, which are not offered. */
  archivedCategories: readonly BoardCategory[];
  /** While the topic is being created. */
  disabled: boolean;
}

/**
 * The category of a new topic: a button that names the one chosen and opens
 * the list to choose another from (`BoardCategoryList`). Choosing closes the
 * list, and so does Escape, which leaves the category as it was. It is not
 * a `ComboboxField`, whose options are one flat list, all shown at once.
 */
export const BoardCategoryField = ({
  control,
  archivedCategories,
  disabled,
}: BoardCategoryFieldProps) => {
  const [open, setOpen] = useState(false);
  const listId = useId();

  return (
    <FormField
      control={control}
      name="category"
      render={({ field }) => (
        <FormItem>
          <FormLabel>Category</FormLabel>
          {/* `modal`: the list is drawn outside the dialog that starts a
              topic, which lets nothing outside itself scroll. */}
          <Popover modal open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
              <FormControl>
                <Button
                  type="button"
                  role="combobox"
                  variant="outline"
                  aria-expanded={open}
                  aria-controls={open ? listId : undefined}
                  disabled={disabled}
                  className="w-full justify-between font-normal"
                >
                  <span className="truncate">{boardCategoryLabel(field.value)}</span>
                  <ChevronDown aria-hidden="true" className="opacity-50" />
                </Button>
              </FormControl>
            </PopoverTrigger>
            <PopoverContent
              id={listId}
              align="start"
              className="w-(--radix-popover-trigger-width) p-0"
            >
              <BoardCategoryList
                archivedCategories={archivedCategories}
                chosen={field.value}
                onChoose={(category) => {
                  field.onChange(category);
                  setOpen(false);
                }}
              />
            </PopoverContent>
          </Popover>
          <FormMessage />
        </FormItem>
      )}
    />
  );
};
