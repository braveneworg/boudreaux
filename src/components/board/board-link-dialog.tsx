/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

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
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { boardLinkFormSchema } from '@/lib/validation/board-form-schema';
import type { BoardLinkFormValues } from '@/lib/validation/board-form-schema';

import type { BoardWriting } from './board-writing';

interface BoardLinkDialogProps {
  /** What the link goes in. */
  writing: BoardWriting;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called with the address once it is a full https one. */
  onApply: (url: string) => void;
}

/**
 * Asks for one address and hands it back only when it is an https URL: the
 * only kind a message keeps. It says up front that a message with a link is
 * held for a moderator, so the wait is no surprise after sending.
 */
export const BoardLinkDialog = ({ writing, open, onOpenChange, onApply }: BoardLinkDialogProps) => {
  const form = useForm<BoardLinkFormValues>({
    resolver: zodResolver(boardLinkFormSchema),
    defaultValues: { url: '' },
  });

  const handleOpenChange = (next: boolean): void => {
    if (!next) {
      form.reset();
    }
    onOpenChange(next);
  };

  const apply = ({ url }: BoardLinkFormValues): void => {
    onApply(url);
    handleOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add a link</DialogTitle>
          <DialogDescription>
            A {writing} with a link waits for a moderator before anyone else can see it.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form noValidate onSubmit={form.handleSubmit(apply)} className="min-w-0 space-y-4">
            <FormField
              control={form.control}
              name="url"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Link address</FormLabel>
                  <FormControl>
                    <Input type="url" inputMode="url" placeholder="https://" {...field} />
                  </FormControl>
                  <FormMessage role="alert" />
                </FormItem>
              )}
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit">Add link</Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};
